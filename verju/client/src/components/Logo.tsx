import { motion } from 'framer-motion';
import { PlayingCard } from './PlayingCard';

const FAN = [
  { card: { id: 'a', rank: 'Q', suit: 'hearts' }, rot: -22, x: -64 },
  { card: undefined, rot: -7, x: -22 },
  { card: { id: 'b', rank: 'A', suit: 'spades' }, rot: 8, x: 22 },
  { card: undefined, rot: 23, x: 64 },
] as const;

export function Logo({ small = false }: { small?: boolean }) {
  if (small) {
    return (
      <div className="logo logo--small">
        <span className="logo__word">ВЕРЮ</span>
        <span className="logo__dash">—</span>
        <span className="logo__word logo__word--red">НЕ ВЕРЮ</span>
      </div>
    );
  }
  return (
    <div className="logo">
      <div className="logo__fan" aria-hidden="true">
        {FAN.map((f, i) => (
          <motion.div
            key={i}
            className="logo__fan-card"
            initial={{ y: 60, rotate: 0, x: 0, opacity: 0 }}
            animate={{ y: Math.abs(f.rot) * 0.6, rotate: f.rot, x: f.x, opacity: 1 }}
            transition={{ delay: 0.15 + i * 0.08, type: 'spring', stiffness: 160, damping: 16 }}
          >
            <PlayingCard card={f.card} faceDown={!f.card} width={78} />
          </motion.div>
        ))}
      </div>
      <motion.h1 className="logo__title" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}>
        <span className="logo__word">ВЕРЮ</span>
        <span className="logo__dash">—</span>
        <span className="logo__word logo__word--red">НЕ ВЕРЮ</span>
      </motion.h1>
    </div>
  );
}
