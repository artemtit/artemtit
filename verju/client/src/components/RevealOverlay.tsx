import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { formatClaim, pluralCards, type PublicPlayer, type RevealInfo } from '@vnv/shared';
import { useSettings } from '../store/settings';
import { PlayingCard } from './PlayingCard';

interface Props {
  reveal: RevealInfo | null;
  players: PublicPlayer[];
  meId: string;
  onDone: (seq: number) => void;
}

export function RevealOverlay({ reveal, players, meId, onDone }: Props) {
  const animations = useSettings((s) => s.animations);
  useEffect(() => {
    if (!reveal) return;
    const t = window.setTimeout(() => onDone(reveal.seq), animations ? 2900 : 1800);
    return () => window.clearTimeout(t);
  }, [reveal, onDone, animations]);

  const name = (id: string) => (id === meId ? 'Вы' : (players.find((p) => p.id === id)?.name ?? 'Игрок'));

  return (
    <AnimatePresence>
      {reveal && (
        <motion.div
          className="reveal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.3 } }}
          onClick={() => onDone(reveal.seq)}
        >
          <motion.div className="reveal__panel" initial={{ scale: 0.85, y: 20 }} animate={{ scale: 1, y: 0 }}>
            <div className="reveal__title">
              {name(reveal.challengerId)}: «Не верю!»
            </div>
            <div className="reveal__who">Проверяем ход: {name(reveal.placerId)}</div>
            <div className="reveal__claim">«{formatClaim(reveal.claim.count, reveal.claim.rank)}»</div>
            <div className="reveal__cards">
              {reveal.cards.map((c, i) => {
                const wrong = c.rank !== reveal.claim.rank;
                return (
                  <motion.div
                    key={c.id}
                    className={`flip ${wrong ? 'flip--wrong' : 'flip--ok'}`}
                    initial={{ rotateY: 180 }}
                    animate={{ rotateY: 0 }}
                    transition={{ delay: 0.25 + i * 0.12, duration: 0.55, ease: [0.3, 0.7, 0.3, 1] }}
                  >
                    <div className="flip__face flip__face--front">
                      <PlayingCard card={c} width={84} />
                    </div>
                    <div className="flip__face flip__face--back">
                      <PlayingCard faceDown width={84} />
                    </div>
                  </motion.div>
                );
              })}
            </div>
            <motion.div
              className={`reveal__stamp ${reveal.truthful ? 'reveal__stamp--truth' : 'reveal__stamp--bluff'}`}
              initial={{ scale: 2.4, opacity: 0, rotate: -18 }}
              animate={{ scale: 1, opacity: 1, rotate: -8 }}
              transition={{ delay: 0.85, type: 'spring', stiffness: 300, damping: 14 }}
            >
              {reveal.truthful ? 'ПРАВДА!' : 'БЛЕФ!'}
            </motion.div>
            <motion.div className="reveal__result" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2 }}>
              {name(reveal.takerId)} {reveal.takerId === meId ? 'забираете' : 'забирает'} {reveal.pileSize}{' '}
              {pluralCards(reveal.pileSize)}
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
