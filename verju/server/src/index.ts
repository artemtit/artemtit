import { createApp } from './app';
import { loadConfig } from './config';

const config = loadConfig();
const app = await createApp(config);
const port = await app.listen();
console.log(`[server] «ВЕРЮ — НЕ ВЕРЮ» слушает http://${config.host}:${port}`);
if (config.clientDist) console.log(`[server] статика клиента: ${config.clientDist}`);

let stopping = false;
const shutdown = async (signal: string): Promise<void> => {
  if (stopping) return;
  stopping = true;
  console.log(`[server] ${signal}: сохраняю комнаты и завершаюсь`);
  await app.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
