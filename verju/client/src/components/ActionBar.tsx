import { motion } from 'framer-motion';
import {
  MAX_CARDS_PER_MOVE,
  RANKS,
  formatClaim,
  rankPlural,
  type Rank,
  type RoomView,
} from '@vnv/shared';
import { RANK_LABEL } from './PlayingCard';

interface ActionBarProps {
  view: RoomView;
  locked: boolean;
  busy: boolean;
  selectedCount: number;
  rank: Rank | null;
  onRank: (r: Rank) => void;
  onPlay: () => void;
  onBelieve: () => void;
  onChallenge: () => void;
  onClear: () => void;
}

export function ActionBar(p: ActionBarProps) {
  const g = p.view.game;
  const me = p.view.you.id;
  if (!g || g.phase === 'finished') return null;
  const nameOf = (id: string | null) => p.view.players.find((x) => x.id === id)?.name ?? 'Игрок';
  const myTurn = g.currentPlayerId === me;

  if (p.locked) {
    return <div className="actionbar actionbar--info">Вскрываем карты…</div>;
  }

  if (g.pausedFor) {
    return (
      <div className="actionbar actionbar--info actionbar--warn">
        ⏸ Пауза: ждём переподключения — {nameOf(g.pausedFor)}
      </div>
    );
  }

  if (!myTurn) {
    const who = nameOf(g.currentPlayerId);
    const text =
      g.phase === 'respond' && g.pendingClaim
        ? `${who} решает: «Верю» или «Не верю»`
        : `Ходит ${who}`;
    return (
      <div className="actionbar actionbar--info">
        <span className="dots">{text}</span>
      </div>
    );
  }

  if (g.phase === 'respond' && g.pendingClaim) {
    const claim = g.pendingClaim;
    return (
      <motion.div className="actionbar actionbar--respond" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        <div className="actionbar__prompt">
          {nameOf(claim.playerId)}: «{formatClaim(claim.count, claim.rank)}». Верите?
        </div>
        <div className="actionbar__buttons">
          <button className="btn btn--believe btn--xl" disabled={p.busy} onClick={p.onBelieve}>
            ВЕРЮ
          </button>
          <button className="btn btn--doubt btn--xl" disabled={p.busy} onClick={p.onChallenge}>
            НЕ ВЕРЮ
          </button>
        </div>
      </motion.div>
    );
  }

  // Мой ход: выложить карты.
  const fixed = g.roundRank;
  const rank = fixed ?? p.rank;
  const n = p.selectedCount;
  const canPlay = !!rank && n >= 1 && n <= MAX_CARDS_PER_MOVE && !p.busy;
  let hint: string;
  if (n === 0) hint = `Выберите от 1 до ${MAX_CARDS_PER_MOVE} карт`;
  else if (n > MAX_CARDS_PER_MOVE) hint = `Не больше ${MAX_CARDS_PER_MOVE} карт за ход`;
  else if (!rank) hint = 'Выберите, что объявить';
  else hint = '';

  return (
    <motion.div className="actionbar actionbar--lead" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
      {fixed ? (
        <div className="actionbar__prompt">
          Ваш ход. В этом круге объявляются <b>{rankPlural(fixed)}</b>
        </div>
      ) : (
        <div className="ranks" role="radiogroup" aria-label="Объявить достоинство">
          {RANKS.map((r) => (
            <button
              key={r}
              role="radio"
              aria-checked={p.rank === r}
              className={`rank-chip ${p.rank === r ? 'rank-chip--on' : ''}`}
              onClick={() => p.onRank(r)}
            >
              {RANK_LABEL[r]}
            </button>
          ))}
        </div>
      )}
      <div className="actionbar__buttons">
        {n > 0 && (
          <button className="btn btn--ghost" onClick={p.onClear}>
            Сброс
          </button>
        )}
        <button className="btn btn--gold btn--xl actionbar__play" disabled={!canPlay} onClick={p.onPlay}>
          {canPlay && rank ? `Положить: «${formatClaim(n, rank)}»` : hint || 'Положить'}
        </button>
      </div>
    </motion.div>
  );
}
