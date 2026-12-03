import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { join } from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@vnv/shared';
import type { AppConfig } from './config';
import { RoomManager } from './rooms/RoomManager';
import { RoomStore } from './rooms/persistence';
import { GameServer, type SocketData } from './socket/GameServer';
import type { RandomInt } from './game/deck';

export interface App {
  httpServer: HttpServer;
  io: Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
  manager: RoomManager;
  store: RoomStore | null;
  listen(): Promise<number>;
  close(): Promise<void>;
}

export async function createApp(config: AppConfig, opts: { rand?: RandomInt } = {}): Promise<App> {
  const manager = new RoomManager({
    maxRooms: config.maxRooms,
    lobbyDisconnectTimeoutMs: config.lobbyDisconnectTimeoutMs,
    idleRoomTtlMs: config.idleRoomTtlMs,
    ...(opts.rand ? { rand: opts.rand } : {}),
  });

  const store = config.dataDir ? new RoomStore(config.dataDir, () => manager.allRooms()) : null;
  if (store) {
    const rooms = await store.load();
    manager.restore(rooms);
    if (rooms.length) console.log(`[store] восстановлено комнат: ${rooms.length}`);
    manager.addListener({
      roomChanged: () => store.schedule(),
      playerRemoved: () => store.schedule(),
      roomDeleted: () => store.schedule(),
    });
  }

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    // Без X-Frame-Options: хостинги вроде Hugging Face Spaces показывают приложение во фрейме.
    next();
  });
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: manager.size, uptime: Math.round(process.uptime()) });
  });

  const dist = config.clientDist;
  if (dist && existsSync(join(dist, 'index.html'))) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.use('/assets', express.static(join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
    // SPA-fallback: ссылки-приглашения /join/CODE открывают клиент.
    app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(join(dist, 'index.html'));
    });
  }

  const httpServer = createServer(app);
  const io: App['io'] = new Server(httpServer, {
    cors: config.corsOrigins.length ? { origin: config.corsOrigins } : undefined,
    pingInterval: 10_000,
    pingTimeout: 8_000,
    maxHttpBufferSize: 16 * 1024,
    connectionStateRecovery: undefined,
  });

  new GameServer(io, manager);

  const sweep = setInterval(() => manager.sweep(), config.sweepIntervalMs);
  sweep.unref();

  return {
    httpServer,
    io,
    manager,
    store,
    listen: () =>
      new Promise((resolveListen) => {
        httpServer.listen(config.port, config.host, () => {
          const addr = httpServer.address();
          resolveListen(typeof addr === 'object' && addr ? addr.port : config.port);
        });
      }),
    close: async () => {
      clearInterval(sweep);
      await new Promise<void>((r) => io.close(() => r()));
      if (store) await store.flush();
    },
  };
}
