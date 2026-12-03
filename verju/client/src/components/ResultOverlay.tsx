import { motion } from 'framer-motion';
import { useMemo } from 'react';
import { pluralCards, type RoomView } from '@vnv/shared';
import { Avatar } from './Avatar';

interface Props {
  view: RoomView;
  busy: boolean;
  onRestart: () => void;
  onExit: () => void;
}

export function ResultOverlay({ view, busy, onRestart, onExit }: Props) {
  const g = view.game;
  const me = view.you.id;
  const won = g?.winnerId === me;
  const isOwner = view.ownerId === me;
  const winner = view.players.find((p) => p.id === g?.winnerId);

  const confetti = useMemo(
    () =>
      Array.from({ length: won ? 36 : 0 }, (_, i) => ({
        left: (i * 37) % 100,
        delay: (i % 12) * 0.12,
        dur: 2.4 + ((i * 13) % 10) / 10,
        sym: ['♥', '♦', '♠', '♣', '✦'][i % 5],
      })),
    [won],
  );

  if (!g || !g.standings) return null;

  return (
    <motion.div className={`result ${won ? 'result--win' : 'result--lose'}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      {confetti.map((c, i) => (
        <span
          key={i}
          className="confetti"
          style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s` }}
        >
          {c.sym}
        </span>
      ))}
      <motion.div
        className="result__panel"
        initial={{ scale: 0.8, y: 40 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 200, damping: 18 }}
      >
        <div className="result__emblem">{won ? '🏆' : '🃏'}</div>
        <h2 className="result__title">{won ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ'}</h2>
        <p className="result__subtitle">
          {won
            ? g.finishReason === 'forfeit'
              ? 'Соперники покинули стол — победа за вами'
              : 'Вы избавились от всех карт. Блестящий блеф!'
            : `Побеждает ${winner?.name ?? 'соперник'}. Отыграйтесь в следующей партии!`}
        </p>
        <ol className="standings">
          {g.standings.map((s) => {
            const p = view.players.find((x) => x.id === s.playerId);
            if (!p) return null;
            return (
              <li key={s.playerId} className={`standings__row ${s.playerId === me ? 'standings__row--me' : ''}`}>
                <span className="standings__place">{s.place === 1 ? '🥇' : s.place === 2 ? '🥈' : s.place === 3 ? '🥉' : s.place}</span>
                <Avatar avatar={p.avatar} size={34} dimmed={p.left} />
                <span className="standings__name">
                  {p.name}
                  {p.left ? ' (вышел)' : ''}
                </span>
                <span className="standings__cards">
                  {s.cardsLeft} {pluralCards(s.cardsLeft)}
                </span>
              </li>
            );
          })}
        </ol>
        <div className="result__actions">
          {isOwner ? (
            <button className="btn btn--gold btn--xl" disabled={busy} onClick={onRestart}>
              Новая партия
            </button>
          ) : (
            <p className="result__wait">Ждём, когда владелец начнёт новую партию…</p>
          )}
          <button className="btn btn--ghost" onClick={onExit}>
            Выйти в меню
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
