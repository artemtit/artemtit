import type { AvatarId, LogEntry, RoomStatus } from '@vnv/shared';
import type { GameState } from '../game/engine';

export interface PlayerRecord {
  id: string;
  /** sha256 от токена; сам токен на сервере не хранится. */
  tokenHash: string;
  name: string;
  avatar: AvatarId;
  seat: number;
  ready: boolean;
  connected: boolean;
  joinedAt: number;
  disconnectedAt: number | null;
  /** Последние обработанные actionId — защита от повторной отправки. */
  recentActions: string[];
}

export interface RoomRecord {
  code: string;
  status: RoomStatus;
  ownerId: string;
  players: PlayerRecord[];
  game: GameState | null;
  log: LogEntry[];
  logSeq: number;
  createdAt: number;
  lastActivityAt: number;
}
