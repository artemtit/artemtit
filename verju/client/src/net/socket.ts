import { io, type Socket } from 'socket.io-client';
import type { AckResponse, ClientToServerEvents, ServerToClientEvents } from '@vnv/shared';

export type GameClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const SERVER_URL = (import.meta.env.VITE_SERVER_URL as string | undefined) || undefined;

export const socket: GameClientSocket = io(SERVER_URL ?? '/', {
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionDelay: 500,
  reconnectionDelayMax: 4000,
  timeout: 10_000,
  autoConnect: true,
});

type EventName = keyof ClientToServerEvents;
type PayloadOf<E extends EventName> = Parameters<ClientToServerEvents[E]>[0];
type DataOf<E extends EventName> =
  Parameters<ClientToServerEvents[E]>[1] extends (r: infer R) => void
    ? R extends { ok: true; data: infer D }
      ? D
      : never
    : never;

/** Запрос с подтверждением и таймаутом. Никогда не бросает — ошибка приходит в ответе. */
export function request<E extends EventName>(
  event: E,
  payload: PayloadOf<E>,
  timeoutMs = 8000,
): Promise<AckResponse<DataOf<E>>> {
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({ ok: false, error: { code: 'INTERNAL', message: 'Нет соединения с сервером' } });
      return;
    }
    const timed = socket.timeout(timeoutMs) as unknown as {
      emit: (e: string, p: unknown, cb: (err: Error | null, res: unknown) => void) => void;
    };
    timed.emit(event, payload, (err, res) => {
      if (err) resolve({ ok: false, error: { code: 'INTERNAL', message: 'Сервер не ответил вовремя' } });
      else resolve(res as AckResponse<DataOf<E>>);
    });
  });
}

export const newActionId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
