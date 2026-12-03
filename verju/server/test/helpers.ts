import { randomUUID } from 'node:crypto';
import { io as ioc, type Socket } from 'socket.io-client';
import type {
  AckResponse,
  AvatarId,
  ClientToServerEvents,
  RoomView,
  ServerToClientEvents,
  SessionInfo,
} from '@vnv/shared';
import { createApp, type App } from '../src/app';
import type { AppConfig } from '../src/config';

export function testConfig(over: Partial<AppConfig> = {}): AppConfig {
  return {
    port: 0,
    host: '127.0.0.1',
    clientDist: null,
    dataDir: null,
    corsOrigins: [],
    maxRooms: 100,
    lobbyDisconnectTimeoutMs: 60_000,
    idleRoomTtlMs: 60_000,
    sweepIntervalMs: 60_000,
    ...over,
  };
}

export async function startServer(over: Partial<AppConfig> = {}): Promise<{ app: App; url: string }> {
  const app = await createApp(testConfig(over));
  const port = await app.listen();
  return { app, url: `http://127.0.0.1:${port}` };
}

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type EventName = keyof ClientToServerEvents;
type PayloadOf<E extends EventName> = Parameters<ClientToServerEvents[E]>[0];
type DataOf<E extends EventName> =
  Parameters<ClientToServerEvents[E]>[1] extends (r: infer R) => void
    ? R extends { ok: true; data: infer D }
      ? D
      : never
    : never;

/** Тестовый клиент: хранит последнее состояние и все полученные «сырые» сообщения. */
export class TestClient {
  readonly socket: ClientSocket;
  view: RoomView | null = null;
  /** JSON всех входящих событий — для проверки утечек скрытых карт. */
  readonly rawInbox: string[] = [];
  session: SessionInfo | null = null;
  replaced = false;
  kicked = false;

  constructor(
    url: string,
    readonly name: string,
  ) {
    this.socket = ioc(url, { transports: ['websocket'], forceNew: true, reconnection: false });
    this.socket.on('room:state', (v) => {
      this.view = v;
    });
    this.socket.on('session:replaced', () => {
      this.replaced = true;
    });
    this.socket.on('room:kicked', () => {
      this.kicked = true;
    });
    this.socket.onAny((event: string, ...args: unknown[]) => {
      this.rawInbox.push(JSON.stringify({ event, args }));
    });
  }

  async connected(): Promise<void> {
    if (this.socket.connected) return;
    await new Promise<void>((resolve, reject) => {
      this.socket.once('connect', () => resolve());
      this.socket.once('connect_error', reject);
    });
  }

  request<E extends EventName>(event: E, payload: PayloadOf<E>): Promise<AckResponse<DataOf<E>>> {
    return new Promise((resolve) => {
      // типы socket.io для generic-события сложно вывести — приводим явно
      (this.socket.emit as (e: string, p: unknown, ack: (r: unknown) => void) => void)(event, payload, (r) =>
        resolve(r as AckResponse<DataOf<E>>),
      );
    });
  }

  async ok<E extends EventName>(event: E, payload: PayloadOf<E>): Promise<DataOf<E>> {
    const r = await this.request(event, payload);
    if (!r.ok) throw new Error(`${this.name}: ${event} → ${r.error.code} ${r.error.message}`);
    return r.data;
  }

  async create(avatar: AvatarId = 'fox'): Promise<SessionInfo> {
    await this.connected();
    this.session = await this.ok('room:create', { name: this.name, avatar });
    await this.waitFor((v) => v.code === this.session?.code);
    return this.session;
  }

  async join(code: string, avatar: AvatarId = 'bear'): Promise<SessionInfo> {
    await this.connected();
    this.session = await this.ok('room:join', { code, name: this.name, avatar });
    await this.waitFor((v) => v.code === this.session?.code);
    return this.session;
  }

  waitFor(pred: (v: RoomView) => boolean, timeoutMs = 3000): Promise<RoomView> {
    return new Promise((resolve, reject) => {
      if (this.view && pred(this.view)) return resolve(this.view);
      const timer = setTimeout(() => {
        this.socket.off('room:state', on);
        reject(new Error(`${this.name}: таймаут ожидания состояния`));
      }, timeoutMs);
      const on = (v: RoomView): void => {
        if (pred(v)) {
          clearTimeout(timer);
          this.socket.off('room:state', on);
          resolve(v);
        }
      };
      this.socket.on('room:state', on);
    });
  }

  get me(): string {
    if (!this.session) throw new Error('нет сессии');
    return this.session.playerId;
  }

  get turnSeq(): number {
    return this.view?.game?.turnSeq ?? 0;
  }

  play(cardIds: string[], rank: PayloadOf<'game:play'>['rank'], actionId: string = randomUUID()) {
    return this.request('game:play', { actionId, turnSeq: this.turnSeq, cardIds, rank });
  }

  believe(actionId: string = randomUUID()) {
    return this.request('game:believe', { actionId, turnSeq: this.turnSeq });
  }

  challenge(actionId: string = randomUUID()) {
    return this.request('game:challenge', { actionId, turnSeq: this.turnSeq });
  }

  close(): void {
    this.socket.disconnect();
  }
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
