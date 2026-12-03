import { AnimatePresence, motion } from 'framer-motion';
import { useMemo } from 'react';
import type { Card } from '@vnv/shared';
import { useElementWidth } from '../lib/useElementWidth';
import { PlayingCard } from './PlayingCard';

interface HandProps {
  cards: Card[];
  selected: ReadonlySet<string>;
  selectable: boolean;
  onToggle: (id: string) => void;
}

interface Slot {
  card: Card;
  x: number;
  y: number;
  z: number;
}

/**
 * Рука игрока. Раскладка считается от ширины контейнера: карты перекрываются,
 * а если их слишком много — переносятся в несколько рядов. Горизонтального скролла нет.
 */
export function Hand({ cards, selected, selectable, onToggle }: HandProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();

  const layout = useMemo(() => {
    const W = Math.max(width, 240);
    const cw = Math.round(Math.min(96, Math.max(58, W * 0.16)));
    const ch = Math.round(cw * 1.4);
    const minStep = cw * 0.4;
    const maxStep = cw * 0.78;
    const perRowMax = Math.max(1, Math.floor((W - cw) / minStep) + 1);
    const rows = Math.max(1, Math.ceil(cards.length / perRowMax));
    const perRow = Math.ceil(cards.length / rows);
    const rowGap = Math.round(ch * 0.46);
    const slots: Slot[] = [];
    for (let r = 0; r < rows; r++) {
      const rowCards = cards.slice(r * perRow, (r + 1) * perRow);
      const n = rowCards.length;
      const step = n > 1 ? Math.min(maxStep, (W - cw) / (n - 1)) : 0;
      const rowWidth = cw + step * (n - 1);
      const x0 = (W - rowWidth) / 2;
      rowCards.forEach((card, i) => slots.push({ card, x: x0 + i * step, y: r * rowGap, z: r * 100 + i }));
    }
    const lift = Math.round(ch * 0.2);
    return { cw, ch, slots, lift, height: ch + (rows - 1) * rowGap + lift };
  }, [cards, width]);

  return (
    <div className="hand" ref={ref} style={{ height: layout.height }}>
      <AnimatePresence>
      {layout.slots.map((s, i) => {
        const isSel = selected.has(s.card.id);
        return (
          <motion.button
            key={s.card.id}
            type="button"
            className={`hand__card ${selectable ? 'hand__card--selectable' : ''}`}
            style={{ zIndex: s.z, width: layout.cw, height: layout.ch }}
            initial={{ x: s.x, y: s.y + layout.lift + 160, opacity: 0, rotate: -8 }}
            animate={{ x: s.x, y: s.y + layout.lift - (isSel ? layout.lift : 0), opacity: 1, rotate: 0 }}
            exit={{ y: -220, opacity: 0, scale: 0.7, transition: { duration: 0.35 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 34, delay: i * 0.012 }}
            onClick={() => selectable && onToggle(s.card.id)}
            aria-pressed={isSel}
            disabled={!selectable}
          >
            <PlayingCard card={s.card} width={layout.cw} selected={isSel} />
          </motion.button>
        );
      })}
      </AnimatePresence>
    </div>
  );
}
