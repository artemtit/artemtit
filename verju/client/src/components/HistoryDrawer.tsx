import { AnimatePresence, motion } from 'framer-motion';
import type { LogEntry } from '@vnv/shared';

const ICON: Record<LogEntry['kind'], string> = {
  join: '👋',
  leave: '🚪',
  kick: '🚫',
  owner: '👑',
  start: '🃏',
  play: '🂠',
  believe: '🤝',
  challenge: '🔍',
  win: '🏆',
  disconnect: '📡',
  reconnect: '✅',
  restart: '🔄',
};

const time = (ts: number) => new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

export function HistoryDrawer({ open, log, onClose }: { open: boolean; log: LogEntry[]; onClose: () => void }) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="drawer-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside
            className="drawer"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            aria-label="История действий"
          >
            <div className="drawer__head">
              <h2>История</h2>
              <button className="icon-btn" onClick={onClose} aria-label="Закрыть">
                ✕
              </button>
            </div>
            <ul className="history">
              {[...log].reverse().map((e) => (
                <li key={e.id} className={`history__item history__item--${e.kind}`}>
                  <span className="history__icon">{ICON[e.kind]}</span>
                  <span className="history__text">{e.text}</span>
                  <span className="history__time">{time(e.at)}</span>
                </li>
              ))}
              {log.length === 0 && <li className="history__empty">Пока ничего не произошло</li>}
            </ul>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
