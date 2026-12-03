import type { Server, Socket } from 'socket.io';
import type { ZodType } from 'zod';
import type {
  Ack,
  ActionError,
  ClientToServerEvents,
  ServerToClientEvents,
  SessionInfo,
} from '@vnv/shared';
import { GameError } from '../game/errors';
import { buildRoomView } from '../game/views';
import type { RemovalReason, RoomManager } from '../rooms/RoomManager';
import type { PlayerRecord, RoomRecord } from '../rooms/types';
import { RateLimiter } from './rateLimit';
import {
  checkSchema,
  emptySchema,
  gameActionSchema,
  joinSchema,
  kickSchema,
  playSchema,
  profileSchema,
  readySchema,
  resumeSchema,
} from './schemas';

export interface SocketData {
  code?: string;
  playerId?: string;
  limiter: RateLimiter;
}

type IO = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const channel = (code: string): string => `room:${code}`;

/**
 * Транспортный слой: валидирует входящие события, вызывает RoomManager
 * и рассылает каждому игроку его персональное представление комнаты.
 */
export class GameServer {
  /** playerId → socket.id. Один активный сокет на игрока. */
  private readonly sockets = new Map<string, string>();

  constructor(
    private readonly io: IO,
    private readonly manager: RoomManager,
  ) {
    manager.addListener({
      roomChanged: (room) => this.broadcast(room),
      playerRemoved: (room, playerId, reason) => this.onPlayerRemoved(room, playerId, reason),
      roomDeleted: () => undefined,
    });
    io.on('connection', (socket) => this.onConnection(socket));
  }

  private onConnection(socket: GameSocket): void {
    socket.data.limiter = new RateLimiter(30, 10);

    this.on(socket, 'room:check', checkSchema, ({ code }) => this.manager.check(code));

    this.on(socket, 'room:create', profileSchema, (p) => {
      this.unbind(socket);
      const { room, player, token } = this.manager.create(p);
      return this.bind(socket, room, player, token);
    });

    this.on(socket, 'room:join', joinSchema, (p) => {
      const { room, player, token } = this.manager.join(p.code, { name: p.name, avatar: p.avatar }, p.token);
      return this.bind(socket, room, player, token);
    });

    this.on(socket, 'room:resume', resumeSchema, (p) => {
      const { room, player } = this.manager.resume(p.code, p.token);
      return this.bind(socket, room, player, p.token);
    });

    this.on(socket, 'room:leave', emptySchema, () => {
      const { code, playerId } = this.requireBound(socket);
      this.manager.leave(code, playerId);
      this.unbind(socket);
      return undefined;
    });

    this.on(socket, 'room:restart', emptySchema, () => {
      const { code, playerId } = this.requireBound(socket);
      this.manager.restart(code, playerId);
      return undefined;
    });

    this.on(socket, 'lobby:ready', readySchema, ({ ready }) => {
      const { code, playerId } = this.requireBound(socket);
      this.manager.setReady(code, playerId, ready);
      return undefined;
    });

    this.on(socket, 'lobby:profile', profileSchema, (p) => {
      const { code, playerId } = this.requireBound(socket);
      this.manager.setProfile(code, playerId, p);
      return undefined;
    });

    this.on(socket, 'lobby:kick', kickSchema, ({ playerId: target }) => {
      const { code, playerId } = this.requireBound(socket);
      this.manager.kick(code, playerId, target);
      return undefined;
    });

    this.on(socket, 'lobby:start', emptySchema, () => {
      const { code, playerId } = this.requireBound(socket);
      this.manager.start(code, playerId);
      return undefined;
    });

    this.on(socket, 'game:play', playSchema, (p) => {
      const { code, playerId } = this.requireBound(socket);
      this.manager.play(code, playerId, p.actionId, p.turnSeq, p.cardIds, p.rank);
      return undefined;
    });

    this.on(socket, 'game:believe', gameActionSchema, (p) => {
      const { code, playerId } = this.requireBound(socket);
      this.manager.believe(code, playerId, p.actionId, p.turnSeq);
      return undefined;
    });

    this.on(socket, 'game:challenge', gameActionSchema, (p) => {
      const { code, playerId } = this.requireBound(socket);
      this.manager.challenge(code, playerId, p.actionId, p.turnSeq);
      return undefined;
    });

    socket.on('disconnect', () => this.unbind(socket));
  }

  /** Обёртка: rate-limit → zod → обработчик → ack. Ошибки не роняют сервер. */
  private on<E extends keyof ClientToServerEvents, S extends ZodType, R>(
    socket: GameSocket,
    event: E,
    schema: S,
    handler: (payload: S['_output']) => R,
  ): void {
    const listener = (payload: unknown, ack: unknown): void => {
      const reply = (typeof ack === 'function' ? ack : () => undefined) as Ack<R>;
      if (!socket.data.limiter.take()) {
        reply({ ok: false, error: { code: 'RATE_LIMITED', message: 'Слишком много действий, подождите секунду' } });
        return;
      }
      const parsed = schema.safeParse(payload ?? {});
      if (!parsed.success) {
        const message = parsed.error.issues[0]?.message ?? 'Некорректный запрос';
        reply({ ok: false, error: { code: 'BAD_REQUEST', message } });
        return;
      }
      try {
        reply({ ok: true, data: handler(parsed.data) });
      } catch (err) {
        reply({ ok: false, error: toActionError(err) });
      }
    };
    socket.on(event, listener as never);
  }

  private requireBound(socket: GameSocket): { code: string; playerId: string } {
    const { code, playerId } = socket.data;
    if (!code || !playerId || this.sockets.get(playerId) !== socket.id) {
      throw new GameError('NOT_IN_ROOM', 'Вы не подключены к комнате');
    }
    return { code, playerId };
  }

  private bind(socket: GameSocket, room: RoomRecord, player: PlayerRecord, token: string): SessionInfo {
    if (socket.data.playerId !== player.id) this.unbind(socket);

    const previous = this.sockets.get(player.id);
    if (previous && previous !== socket.id) {
      const old = this.io.sockets.sockets.get(previous);
      if (old) {
        old.data.code = undefined;
        old.data.playerId = undefined;
        old.emit('session:replaced');
        void old.leave(channel(room.code));
        old.disconnect(true);
      }
    }

    this.sockets.set(player.id, socket.id);
    socket.data.code = room.code;
    socket.data.playerId = player.id;
    void socket.join(channel(room.code));

    if (player.connected) this.sendView(socket, room, player.id);
    else this.manager.setConnected(room.code, player.id, true); // вызовет broadcast

    return { code: room.code, playerId: player.id, token };
  }

  private unbind(socket: GameSocket): void {
    const { code, playerId } = socket.data;
    socket.data.code = undefined;
    socket.data.playerId = undefined;
    if (!code || !playerId) return;
    void socket.leave(channel(code));
    if (this.sockets.get(playerId) === socket.id) {
      this.sockets.delete(playerId);
      this.manager.setConnected(code, playerId, false);
    }
  }

  private onPlayerRemoved(room: RoomRecord, playerId: string, reason: RemovalReason): void {
    const socketId = this.sockets.get(playerId);
    this.sockets.delete(playerId);
    if (!socketId) return;
    const socket = this.io.sockets.sockets.get(socketId);
    if (!socket) return;
    socket.data.code = undefined;
    socket.data.playerId = undefined;
    void socket.leave(channel(room.code));
    if (reason === 'kicked') socket.emit('room:kicked', { code: room.code });
  }

  private broadcast(room: RoomRecord): void {
    for (const p of room.players) {
      const sid = this.sockets.get(p.id);
      const socket = sid ? this.io.sockets.sockets.get(sid) : undefined;
      if (socket) this.sendView(socket, room, p.id);
    }
  }

  private sendView(socket: GameSocket, room: RoomRecord, playerId: string): void {
    socket.emit('room:state', buildRoomView(room, playerId));
  }
}

function toActionError(err: unknown): ActionError {
  if (err instanceof GameError) return { code: err.code, message: err.message };
  console.error('[socket] необработанная ошибка', err);
  return { code: 'INTERNAL', message: 'Внутренняя ошибка сервера' };
}
