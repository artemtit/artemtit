import { AnimatePresence, motion } from 'framer-motion';
import { pluralCards } from '@vnv/shared';

interface PileProps {
  layers: number;
  count: number;
  /** Направление прилёта последнего хода (от места выложившего). */
  fromDir: { x: number; y: number };
  /** Куда улетает стопка при сборе. */
  exitDir: { x: number; y: number };
}

const MAX_LAYERS = 8;

const jitter = (i: number) => ({
  rotate: ((i * 47) % 34) - 17,
  x: ((i * 31) % 18) - 9,
  y: ((i * 17) % 12) - 6,
});

export function Pile({ layers, count, fromDir, exitDir }: PileProps) {
  const start = Math.max(0, layers - MAX_LAYERS);
  const shown = Array.from({ length: layers - start }, (_, k) => start + k);

  return (
    <div className="pile">
      <div className="pile__felt-mark" />
      <AnimatePresence custom={exitDir}>
        {shown.map((i) => {
          const j = jitter(i);
          return (
            <motion.div
              key={i}
              className="pile__layer"
              custom={exitDir}
              initial={{ x: fromDir.x * 260, y: fromDir.y * 240, rotate: j.rotate - 40, scale: 0.85, opacity: 0 }}
              animate={{ x: j.x, y: j.y, rotate: j.rotate, scale: 1, opacity: 1 }}
              variants={{
                gone: (d: { x: number; y: number }) => ({
                  x: d.x * 320,
                  y: d.y * 300,
                  rotate: j.rotate + 60,
                  scale: 0.6,
                  opacity: 0,
                  transition: { duration: 0.55, delay: (i - start) * 0.03, ease: 'easeIn' },
                }),
              }}
              exit="gone"
              transition={{ type: 'spring', stiffness: 220, damping: 22 }}
            >
              <span className="pile__card" />
              <span className="pile__card pile__card--offset" />
            </motion.div>
          );
        })}
      </AnimatePresence>
      {count > 0 && (
        <motion.span key={count} className="pile__count" initial={{ scale: 1.4 }} animate={{ scale: 1 }}>
          {count} {pluralCards(count)}
        </motion.span>
      )}
    </div>
  );
}
