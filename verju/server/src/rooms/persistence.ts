import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RoomRecord } from './types';

const SNAPSHOT_VERSION = 1;

interface Snapshot {
  version: number;
  savedAt: number;
  rooms: RoomRecord[];
}

/**
 * Простое файловое хранилище активных комнат: атомарная запись JSON (tmp + rename)
 * с дебаунсом. Позволяет пережить перезапуск сервера без потери партий.
 */
export class RoomStore {
  private timer: NodeJS.Timeout | null = null;
  private writing: Promise<void> = Promise.resolve();
  private readonly file: string;

  constructor(
    private readonly dir: string,
    private readonly getRooms: () => RoomRecord[],
    private readonly debounceMs = 400,
  ) {
    this.file = join(dir, 'rooms.json');
  }

  async load(): Promise<RoomRecord[]> {
    try {
      const raw = await readFile(this.file, 'utf8');
      const snap = JSON.parse(raw) as Snapshot;
      if (snap.version !== SNAPSHOT_VERSION || !Array.isArray(snap.rooms)) return [];
      return snap.rooms;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('[store] не удалось прочитать снапшот', err);
      return [];
    }
  }

  schedule(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.debounceMs);
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const snapshot: Snapshot = { version: SNAPSHOT_VERSION, savedAt: Date.now(), rooms: this.getRooms() };
    const data = JSON.stringify(snapshot);
    this.writing = this.writing.then(async () => {
      try {
        await mkdir(this.dir, { recursive: true });
        const tmp = `${this.file}.${process.pid}.tmp`;
        await writeFile(tmp, data, 'utf8');
        await rename(tmp, this.file);
      } catch (err) {
        console.error('[store] не удалось сохранить снапшот', err);
      }
    });
    return this.writing;
  }
}
