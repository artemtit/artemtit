import type { Card, Rank } from './cards';
import type { AvatarId } from './constants';

export type RoomStatus = 'lobby' | 'playing' | 'finished';
export type GamePhase = 'lead' | 'respond' | 'finished';

/** Публичная информация об игроке — видна всем в комнате. */
export interface PublicPlayer {
  id: string;
  name: string;
  avatar: AvatarId;
  seat: number;
  isOwner: boolean;
  ready: boolean;
  connected: boolean;
  /** Игрок покинул идущую партию. */
  left: boolean;
  /** Количество карт в руке (только во время игры). */
  cardCount: number;
}

export interface PublicMove {
  playerId: string;
  rank: Rank;
  count: number;
}

export interface RevealInfo {
  /** Монотонный номер раскрытия: клиент по нему запускает анимацию один раз. */
  seq: number;
  challengerId: string;
  placerId: string;
  claim: PublicMove;
  /** Открытые карты последнего хода — они становятся видны всем. */
  cards: Card[];
  truthful: boolean;
  takerId: string;
  pileSize: number;
}

export interface FinalStanding {
  playerId: string;
  place: number;
  cardsLeft: number;
}

export interface PublicGameState {
  phase: GamePhase;
  /** Чьё сейчас действие. */
  currentPlayerId: string | null;
  /** Достоинство текущего круга (фиксируется первым ходом круга). */
  roundRank: Rank | null;
  /** Количество карт в стопке. Содержимое не раскрывается. */
  pileCount: number;
  /** Количество ходов в текущей стопке (для рендера слоёв). */
  pileMoves: number;
  /** Последнее объявление, которое можно оспорить. */
  pendingClaim: PublicMove | null;
  /** Последний ход (для отображения, в т.ч. после «верю»). */
  lastMove: PublicMove | null;
  lastReveal: RevealInfo | null;
  turnSeq: number;
  winnerId: string | null;
  standings: FinalStanding[] | null;
  /** Ход заблокирован: активный игрок отключён. */
  pausedFor: string | null;
  finishReason: 'win' | 'forfeit' | null;
}

export type LogKind =
  | 'join'
  | 'leave'
  | 'kick'
  | 'owner'
  | 'start'
  | 'play'
  | 'believe'
  | 'challenge'
  | 'win'
  | 'disconnect'
  | 'reconnect'
  | 'restart';

export interface LogEntry {
  id: number;
  at: number;
  kind: LogKind;
  text: string;
  playerId?: string;
}

/** Персональное представление комнаты для конкретного игрока. */
export interface RoomView {
  code: string;
  status: RoomStatus;
  ownerId: string;
  you: {
    id: string;
    /** Только собственные карты. */
    hand: Card[];
  };
  players: PublicPlayer[];
  game: PublicGameState | null;
  log: LogEntry[];
  serverTime: number;
}

export interface SessionInfo {
  code: string;
  playerId: string;
  token: string;
}

export type ErrorCode =
  | 'BAD_REQUEST'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'GAME_IN_PROGRESS'
  | 'INVALID_TOKEN'
  | 'NOT_IN_ROOM'
  | 'NOT_OWNER'
  | 'NOT_ENOUGH_PLAYERS'
  | 'PLAYERS_NOT_READY'
  | 'NOT_YOUR_TURN'
  | 'INVALID_PHASE'
  | 'INVALID_CARDS'
  | 'INVALID_RANK'
  | 'STALE_ACTION'
  | 'DUPLICATE_ACTION'
  | 'RATE_LIMITED'
  | 'GAME_PAUSED'
  | 'SERVER_BUSY'
  | 'INTERNAL';

export interface ActionError {
  code: ErrorCode;
  message: string;
}

export type Ack<T = undefined> = (
  response: { ok: true; data: T } | { ok: false; error: ActionError },
) => void;

export type AckResponse<T = undefined> = Parameters<Ack<T>>[0];

export interface ProfilePayload {
  name: string;
  avatar: AvatarId;
}

export interface JoinPayload extends ProfilePayload {
  code: string;
  /** Если у клиента уже есть токен для этой комнаты — повторный вход без дубля. */
  token?: string;
}

export interface ResumePayload {
  code: string;
  token: string;
}

export interface GameActionBase {
  /** Уникальный id действия (защита от повторной отправки). */
  actionId: string;
  /** turnSeq, на который рассчитано действие (защита от гонок). */
  turnSeq: number;
}

export interface PlayPayload extends GameActionBase {
  cardIds: string[];
  rank: Rank;
}

export interface RoomCheckResult {
  exists: boolean;
  joinable: boolean;
  status: RoomStatus | null;
  playerCount: number;
  maxPlayers: number;
}

export interface ClientToServerEvents {
  'room:check': (payload: { code: string }, ack: Ack<RoomCheckResult>) => void;
  'room:create': (payload: ProfilePayload, ack: Ack<SessionInfo>) => void;
  'room:join': (payload: JoinPayload, ack: Ack<SessionInfo>) => void;
  'room:resume': (payload: ResumePayload, ack: Ack<SessionInfo>) => void;
  'room:leave': (payload: Record<string, never>, ack: Ack) => void;
  'room:restart': (payload: Record<string, never>, ack: Ack) => void;
  'lobby:ready': (payload: { ready: boolean }, ack: Ack) => void;
  'lobby:profile': (payload: ProfilePayload, ack: Ack) => void;
  'lobby:kick': (payload: { playerId: string }, ack: Ack) => void;
  'lobby:start': (payload: Record<string, never>, ack: Ack) => void;
  'game:play': (payload: PlayPayload, ack: Ack) => void;
  'game:believe': (payload: GameActionBase, ack: Ack) => void;
  'game:challenge': (payload: GameActionBase, ack: Ack) => void;
}

export interface ServerToClientEvents {
  'room:state': (view: RoomView) => void;
  'room:kicked': (payload: { code: string }) => void;
  'session:replaced': () => void;
}
