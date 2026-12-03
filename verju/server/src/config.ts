import { resolve } from 'node:path';

export interface AppConfig {
  port: number;
  host: string;
  /** Папка со сборкой клиента; null — не раздавать статику. */
  clientDist: string | null;
  /** Папка для снапшота комнат; null — без персистентности. */
  dataDir: string | null;
  corsOrigins: string[];
  maxRooms: number;
  lobbyDisconnectTimeoutMs: number;
  idleRoomTtlMs: number;
  sweepIntervalMs: number;
}

const int = (v: string | undefined, def: number): number => {
  const n = v ? Number.parseInt(v, 10) : Number.NaN;
  return Number.isFinite(n) && n >= 0 ? n : def;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    port: int(env.PORT, 3001),
    host: env.HOST ?? '0.0.0.0',
    clientDist: env.CLIENT_DIST === '' ? null : resolve(env.CLIENT_DIST ?? resolve(import.meta.dirname, '../../client/dist')),
    dataDir: env.DATA_DIR === '' ? null : resolve(env.DATA_DIR ?? resolve(process.cwd(), 'data')),
    corsOrigins: (env.CORS_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    maxRooms: int(env.MAX_ROOMS, 2000),
    lobbyDisconnectTimeoutMs: int(env.LOBBY_DISCONNECT_TIMEOUT_SEC, 120) * 1000,
    idleRoomTtlMs: int(env.ROOM_IDLE_TTL_MIN, 180) * 60_000,
    sweepIntervalMs: 15_000,
  };
}
