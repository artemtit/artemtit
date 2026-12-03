import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  formatClaim,
  pluralCards,
  sanitizeName,
  type LogKind,
  type ProfilePayload,
  type Rank,
  type RoomCheckResult,
} from '@vnv/shared';
import * as engine from '../game/engine';
import type { GameEvent } from '../game/engine';
import { fail } from '../game/errors';
import type { RandomInt } from '../game/deck';
import { generatePlayerId, generateRoomCode, generateToken, hashToken, tokenMatches } from '../utils/ids';
import type { PlayerRecord, RoomRecord } from './types';

export type RemovalReason = 'left' | 'kicked' | 'timeout';

export interface RoomManagerOptions {
  maxRooms: number;
  /** Сколько ждать отключившегося игрока в лобби, прежде чем освободить место. */
  lobbyDisconnectTimeoutMs: number;
  /** Сколько хранить комнату, в которой никого нет онлайн. */
  idleRoomTtlMs: number;
  rand?: RandomInt;
  now?: () => number;
}

export interface RoomManagerListener {
  roomChanged(room: RoomRecord): void;
  playerRemoved(room: RoomRecord, playerId: string, reason: RemovalReason): void;
  roomDeleted(code: string): void;
}

export interface JoinResult {
  room: RoomRecord;
  player: PlayerRecord;
  token: string;
}

const MAX_LOG = 60;
const MAX_RECENT_ACTIONS = 32;

export class RoomManager {
  private readonly rooms = new Map<string, RoomRecord>();
  private readonly listeners: RoomManagerListener[] = [];
  private readonly now: () => number;

  constructor(private readonly opts: RoomManagerOptions) {
    this.now = opts.now ?? Date.now;
  }

  addListener(l: RoomManagerListener): void {
    this.listeners.push(l);
  }

  get size(): number {
    return this.rooms.size;
  }

  getRoom(code: string): RoomRecord | undefined {
    return this.rooms.get(code);
  }

  allRooms(): RoomRecord[] {
    return [...this.rooms.values()];
  }

  /** Загрузка из снапшота: после перезапуска все считаются отключёнными. */
  restore(rooms: RoomRecord[]): void {
    const now = this.now();
    for (const room of rooms) {
      for (const p of room.players) {
        if (p.connected) {
          p.connected = false;
          p.disconnectedAt = now;
        }
      }
      this.rooms.set(room.code, room);
    }
  }

  // ───────────────────────── комнаты ─────────────────────────

  check(code: string): RoomCheckResult {
    const room = this.rooms.get(code);
    if (!room) return { exists: false, joinable: false, status: null, playerCount: 0, maxPlayers: MAX_PLAYERS };
    return {
      exists: true,
      joinable: room.status === 'lobby' && room.players.length < MAX_PLAYERS,
      status: room.status,
      playerCount: room.players.length,
      maxPlayers: MAX_PLAYERS,
    };
  }

  create(profile: ProfilePayload): JoinResult {
    if (this.rooms.size >= this.opts.maxRooms) fail('SERVER_BUSY', 'Сервер перегружен, попробуйте позже');
    let code = generateRoomCode();
    for (let i = 0; this.rooms.has(code); i++) {
      if (i > 50) fail('SERVER_BUSY', 'Не удалось создать комнату');
      code = generateRoomCode();
    }
    const now = this.now();
    const room: RoomRecord = {
      code,
      status: 'lobby',
      ownerId: '',
      players: [],
      game: null,
      log: [],
      logSeq: 0,
      createdAt: now,
      lastActivityAt: now,
    };
    const { player, token } = this.addPlayer(room, profile);
    room.ownerId = player.id;
    this.rooms.set(code, room);
    this.log(room, 'join', `${player.name} создаёт комнату`, player.id);
    this.changed(room);
    return { room, player, token };
  }

  join(code: string, profile: ProfilePayload, token?: string): JoinResult {
    const room = this.requireRoom(code);
    if (token) {
      const existing = this.findByToken(room, token);
      if (existing) {
        // Повторный вход тем же пользователем — без дубля места.
        if (room.status === 'lobby') this.applyProfile(room, existing, profile);
        return { room, player: existing, token };
      }
    }
    if (room.status === 'playing') fail('GAME_IN_PROGRESS', 'Игра уже началась — подключиться нельзя');
    if (room.status === 'finished') {
      fail('GAME_IN_PROGRESS', 'Партия только что закончилась. Подождите, пока владелец откроет новое лобби');
    }
    if (room.players.length >= MAX_PLAYERS) fail('ROOM_FULL', 'Комната заполнена');
    const res = this.addPlayer(room, profile);
    this.log(room, 'join', `${res.player.name} присоединяется`, res.player.id);
    this.changed(room);
    return { room, player: res.player, token: res.token };
  }

  resume(code: string, token: string): { room: RoomRecord; player: PlayerRecord } {
    const room = this.requireRoom(code);
    const player = this.findByToken(room, token);
    if (!player) fail('INVALID_TOKEN', 'Сессия недействительна');
    return { room, player: player as PlayerRecord };
  }

  setConnected(code: string, playerId: string, connected: boolean): void {
    const room = this.rooms.get(code);
    const player = room?.players.find((p) => p.id === playerId);
    if (!room || !player || player.connected === connected) return;
    player.connected = connected;
    player.disconnectedAt = connected ? null : this.now();
    if (this.isActiveInGame(room, playerId)) {
      this.log(
        room,
        connected ? 'reconnect' : 'disconnect',
        connected ? `${player.name} снова в игре` : `${player.name} теряет соединение`,
        playerId,
      );
    }
    this.changed(room);
  }

  leave(code: string, playerId: string): void {
    const room = this.requireRoom(code);
    const player = this.requirePlayer(room, playerId);
    this.removePlayer(room, player, 'left');
  }

  // ───────────────────────── лобби ─────────────────────────

  setReady(code: string, playerId: string, ready: boolean): void {
    const room = this.requireRoom(code);
    const player = this.requirePlayer(room, playerId);
    if (room.status !== 'lobby') fail('INVALID_PHASE', 'Готовность меняется только в лобби');
    player.ready = ready;
    this.changed(room);
  }

  setProfile(code: string, playerId: string, profile: ProfilePayload): void {
    const room = this.requireRoom(code);
    const player = this.requirePlayer(room, playerId);
    if (room.status !== 'lobby') fail('INVALID_PHASE', 'Профиль меняется только до начала игры');
    this.applyProfile(room, player, profile);
    this.changed(room);
  }

  kick(code: string, ownerId: string, targetId: string): void {
    const room = this.requireRoom(code);
    this.requireOwner(room, ownerId);
    if (room.status === 'playing') fail('INVALID_PHASE', 'Исключать можно только в лобби');
    if (ownerId === targetId) fail('BAD_REQUEST', 'Нельзя исключить себя');
    const target = this.requirePlayer(room, targetId);
    this.removePlayer(room, target, 'kicked');
  }

  start(code: string, ownerId: string): void {
    const room = this.requireRoom(code);
    this.requireOwner(room, ownerId);
    if (room.status !== 'lobby') fail('INVALID_PHASE', 'Игра уже идёт');
    if (room.players.length < MIN_PLAYERS) fail('NOT_ENOUGH_PLAYERS', 'Нужно минимум два игрока');
    if (room.players.some((p) => !p.ready)) fail('PLAYERS_NOT_READY', 'Не все игроки готовы');
    if (room.players.some((p) => !p.connected)) fail('PLAYERS_NOT_READY', 'Не все игроки на связи');
    const order = [...room.players].sort((a, b) => a.seat - b.seat).map((p) => p.id);
    room.game = engine.startGame(order, this.opts.rand, this.now());
    room.status = 'playing';
    for (const p of room.players) p.recentActions = [];
    const first = room.players.find((p) => p.id === room.game?.currentPlayerId);
    this.log(room, 'start', `Карты розданы. Первым ходит ${first?.name ?? '—'}`);
    this.changed(room);
  }

  restart(code: string, ownerId: string): void {
    const room = this.requireRoom(code);
    this.requireOwner(room, ownerId);
    if (room.status !== 'finished') fail('INVALID_PHASE', 'Партия ещё не завершена');
    this.resetToLobby(room);
    this.log(room, 'restart', 'Новая партия — все в лобби');
    this.changed(room);
  }

  // ───────────────────────── игра ─────────────────────────

  play(code: string, playerId: string, actionId: string, turnSeq: number, cardIds: string[], rank: Rank): void {
    this.gameAction(code, playerId, actionId, turnSeq, (g) => engine.play(g, playerId, cardIds, rank));
  }

  believe(code: string, playerId: string, actionId: string, turnSeq: number): void {
    this.gameAction(code, playerId, actionId, turnSeq, (g) => engine.believe(g, playerId, this.now()));
  }

  challenge(code: string, playerId: string, actionId: string, turnSeq: number): void {
    this.gameAction(code, playerId, actionId, turnSeq, (g) => engine.challenge(g, playerId, this.now()));
  }

  private gameAction(
    code: string,
    playerId: string,
    actionId: string,
    turnSeq: number,
    run: (g: engine.GameState) => GameEvent[],
  ): void {
    const room = this.requireRoom(code);
    const player = this.requirePlayer(room, playerId);
    const g = room.game;
    if (room.status !== 'playing' || !g) return fail('INVALID_PHASE', 'Игра не идёт');
    // Повтор того же действия (например, после обрыва связи) — идемпотентен.
    if (player.recentActions.includes(actionId)) return;
    if (turnSeq !== g.turnSeq) fail('STALE_ACTION', 'Состояние игры изменилось — действие отменено');

    const events = run(g);

    player.recentActions.push(actionId);
    if (player.recentActions.length > MAX_RECENT_ACTIONS) player.recentActions.shift();
    this.logGameEvents(room, events);
    if (g.phase === 'finished') room.status = 'finished';
    this.changed(room);
  }

  // ───────────────────────── обслуживание ─────────────────────────

  /** Периодическая уборка: таймауты в лобби и удаление брошенных комнат. */
  sweep(): void {
    const now = this.now();
    for (const room of [...this.rooms.values()]) {
      if (room.status !== 'playing') {
        for (const p of [...room.players]) {
          if (!p.connected && p.disconnectedAt !== null && now - p.disconnectedAt > this.opts.lobbyDisconnectTimeoutMs) {
            this.removePlayer(room, p, 'timeout');
          }
        }
      }
      if (!this.rooms.has(room.code)) continue;
      const anyoneOnline = room.players.some((p) => p.connected);
      if (!anyoneOnline && now - room.lastActivityAt > this.opts.idleRoomTtlMs) {
        this.deleteRoom(room.code);
      }
    }
  }

  // ───────────────────────── внутреннее ─────────────────────────

  private requireRoom(code: string): RoomRecord {
    const room = this.rooms.get(code);
    if (!room) return fail('ROOM_NOT_FOUND', 'Комната не найдена');
    return room;
  }

  private requirePlayer(room: RoomRecord, playerId: string): PlayerRecord {
    const p = room.players.find((x) => x.id === playerId);
    if (!p) return fail('NOT_IN_ROOM', 'Вы не в этой комнате');
    return p;
  }

  private requireOwner(room: RoomRecord, playerId: string): void {
    this.requirePlayer(room, playerId);
    if (room.ownerId !== playerId) fail('NOT_OWNER', 'Это может сделать только владелец комнаты');
  }

  private findByToken(room: RoomRecord, token: string): PlayerRecord | undefined {
    return room.players.find((p) => p.tokenHash !== '' && tokenMatches(token, p.tokenHash));
  }

  private isActiveInGame(room: RoomRecord, playerId: string): boolean {
    const g = room.game;
    return !!g && room.status === 'playing' && g.order.includes(playerId) && !g.out.includes(playerId);
  }

  private addPlayer(room: RoomRecord, profile: ProfilePayload): { player: PlayerRecord; token: string } {
    const used = new Set(room.players.map((p) => p.seat));
    let seat = 0;
    while (used.has(seat)) seat++;
    const token = generateToken();
    const player: PlayerRecord = {
      id: generatePlayerId(),
      tokenHash: hashToken(token),
      name: this.uniqueName(room, sanitizeName(profile.name) || 'Игрок'),
      avatar: profile.avatar,
      seat,
      ready: false,
      connected: false,
      joinedAt: this.now(),
      disconnectedAt: null,
      recentActions: [],
    };
    room.players.push(player);
    return { player, token };
  }

  private applyProfile(room: RoomRecord, player: PlayerRecord, profile: ProfilePayload): void {
    const name = sanitizeName(profile.name);
    if (name && name !== player.name) player.name = this.uniqueName(room, name, player.id);
    player.avatar = profile.avatar;
  }

  /** Одинаковые имена в комнате путают игроков — добавляем номер. */
  private uniqueName(room: RoomRecord, name: string, selfId?: string): string {
    const taken = new Set(room.players.filter((p) => p.id !== selfId).map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; i < 10; i++) {
      const candidate = `${name.slice(0, 14)} ${i}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return name;
  }

  private removePlayer(room: RoomRecord, player: PlayerRecord, reason: RemovalReason): void {
    if (room.status === 'playing' && room.game) {
      const g = room.game;
      // Игрок остаётся в записи, чтобы история и места были понятны, но токен аннулируется.
      const events = engine.removePlayer(g, player.id, this.now());
      player.tokenHash = '';
      player.connected = false;
      player.disconnectedAt = player.disconnectedAt ?? this.now();
      this.log(room, 'leave', `${player.name} покидает партию`, player.id);
      this.logGameEvents(room, events);
      if (g.phase === 'finished') room.status = 'finished';
    } else {
      room.players = room.players.filter((p) => p.id !== player.id);
      const text =
        reason === 'kicked'
          ? `${player.name} покидает комнату (исключение)`
          : reason === 'timeout'
            ? `${player.name} не возвращается — место освобождено`
            : `${player.name} выходит из комнаты`;
      this.log(room, reason === 'kicked' ? 'kick' : 'leave', text, player.id);
    }

    for (const l of this.listeners) l.playerRemoved(room, player.id, reason);

    const remaining = room.players.filter((p) => p.tokenHash !== '');
    if (remaining.length === 0) {
      this.deleteRoom(room.code);
      return;
    }
    if (room.ownerId === player.id) {
      const next = [...remaining].sort(
        (a, b) => Number(b.connected) - Number(a.connected) || a.joinedAt - b.joinedAt,
      )[0];
      if (next) {
        room.ownerId = next.id;
        this.log(room, 'owner', `${next.name} теперь владелец комнаты`, next.id);
      }
    }
    this.changed(room);
  }

  private resetToLobby(room: RoomRecord): void {
    room.players = room.players.filter((p) => p.tokenHash !== '');
    room.status = 'lobby';
    room.game = null;
    for (const p of room.players) {
      p.ready = false;
      p.recentActions = [];
    }
    if (!room.players.some((p) => p.id === room.ownerId) && room.players[0]) room.ownerId = room.players[0].id;
  }

  private deleteRoom(code: string): void {
    if (!this.rooms.delete(code)) return;
    for (const l of this.listeners) l.roomDeleted(code);
  }

  private nameOf(room: RoomRecord, id: string): string {
    return room.players.find((p) => p.id === id)?.name ?? 'Игрок';
  }

  private logGameEvents(room: RoomRecord, events: GameEvent[]): void {
    for (const e of events) {
      switch (e.type) {
        case 'play':
          this.log(room, 'play', `${this.nameOf(room, e.playerId)}: «${formatClaim(e.count, e.rank)}»`, e.playerId);
          break;
        case 'believe':
          this.log(room, 'believe', `${this.nameOf(room, e.playerId)} верит`, e.playerId);
          break;
        case 'challenge': {
          const r = e.reveal;
          const who = this.nameOf(room, r.challengerId);
          const placer = this.nameOf(room, r.placerId);
          const taker = this.nameOf(room, r.takerId);
          const verdict = r.truthful ? 'правда' : 'блеф';
          this.log(
            room,
            'challenge',
            `${who}: «Не верю!» Ход игрока ${placer} — ${verdict}. ${taker} забирает ${r.pileSize} ${pluralCards(r.pileSize)}`,
            r.challengerId,
          );
          break;
        }
        case 'win':
          this.log(
            room,
            'win',
            e.reason === 'win'
              ? `${this.nameOf(room, e.playerId)} избавляется от всех карт и побеждает!`
              : `${this.nameOf(room, e.playerId)} побеждает — соперники покинули игру`,
            e.playerId,
          );
          break;
        case 'claimVoided':
          this.log(room, 'leave', `Ход ушедшего игрока аннулирован, стопка (${e.discarded}) сброшена`);
          break;
      }
    }
  }

  private log(room: RoomRecord, kind: LogKind, text: string, playerId?: string): void {
    room.logSeq++;
    room.log.push({ id: room.logSeq, at: this.now(), kind, text, ...(playerId ? { playerId } : {}) });
    if (room.log.length > MAX_LOG) room.log.splice(0, room.log.length - MAX_LOG);
  }

  private changed(room: RoomRecord): void {
    room.lastActivityAt = this.now();
    if (!this.rooms.has(room.code)) return;
    for (const l of this.listeners) l.roomChanged(room);
  }
}
