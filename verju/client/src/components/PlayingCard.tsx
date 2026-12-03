import type { CSSProperties } from 'react';
import { SUIT_NAME, SUIT_SYMBOL, isRedSuit, rankSingular, type Card, type Rank } from '@vnv/shared';

export const RANK_LABEL: Record<Rank, string> = {
  '6': '6',
  '7': '7',
  '8': '8',
  '9': '9',
  '10': '10',
  J: 'В',
  Q: 'Д',
  K: 'К',
  A: 'Т',
};

/** Классическая раскладка значков (x%, y%) для числовых карт. */
const PIPS: Partial<Record<Rank, [number, number][]>> = {
  '6': [[30, 20], [70, 20], [30, 50], [70, 50], [30, 80], [70, 80]],
  '7': [[30, 20], [70, 20], [50, 35], [30, 50], [70, 50], [30, 80], [70, 80]],
  '8': [[30, 20], [70, 20], [50, 35], [30, 50], [70, 50], [50, 65], [30, 80], [70, 80]],
  '9': [[30, 20], [70, 20], [30, 40], [70, 40], [50, 50], [30, 60], [70, 60], [30, 80], [70, 80]],
  '10': [[30, 20], [70, 20], [50, 30], [30, 40], [70, 40], [30, 60], [70, 60], [50, 70], [30, 80], [70, 80]],
};

const COURT: Partial<Record<Rank, string>> = { J: '⚔', Q: '❀', K: '♛' };

interface PlayingCardProps {
  card?: Card | undefined;
  faceDown?: boolean;
  width?: number;
  selected?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function PlayingCard({ card, faceDown = false, width = 80, selected = false, className = '', style }: PlayingCardProps) {
  const vars = { '--cw': `${width}px`, ...style } as CSSProperties;
  if (faceDown || !card) {
    return (
      <div className={`pcard pcard--back ${className}`} style={vars} aria-label="Карта рубашкой вверх">
        <div className="pcard__back-inner">
          <span className="pcard__monogram">?</span>
        </div>
      </div>
    );
  }
  const red = isRedSuit(card.suit);
  const sym = SUIT_SYMBOL[card.suit];
  const label = RANK_LABEL[card.rank];
  const pips = PIPS[card.rank];
  const court = COURT[card.rank];
  const compact = width < 66;

  return (
    <div
      className={`pcard ${red ? 'pcard--red' : 'pcard--black'} ${selected ? 'pcard--selected' : ''} ${className}`}
      style={vars}
      aria-label={`${rankSingular(card.rank)}, ${SUIT_NAME[card.suit]}`}
    >
      <div className="pcard__corner pcard__corner--tl">
        <span className="pcard__rank">{label}</span>
        <span className="pcard__suit">{sym}</span>
      </div>
      <div className="pcard__corner pcard__corner--br">
        <span className="pcard__rank">{label}</span>
        <span className="pcard__suit">{sym}</span>
      </div>
      <div className="pcard__body">
        {court ? (
          <div className="pcard__court">
            <span className="pcard__court-ornament">{court}</span>
            <span className="pcard__court-letter">{label}</span>
            <span className="pcard__court-suit">{sym}</span>
          </div>
        ) : card.rank === 'A' || compact || !pips ? (
          <span className={`pcard__big ${card.rank === 'A' ? 'pcard__big--ace' : ''}`}>{sym}</span>
        ) : (
          pips.map(([x, y], i) => (
            <span
              key={i}
              className="pcard__pip"
              style={{ left: `${x}%`, top: `${y}%`, transform: `translate(-50%, -50%)${y > 50 ? ' rotate(180deg)' : ''}` }}
            >
              {sym}
            </span>
          ))
        )}
      </div>
    </div>
  );
}
