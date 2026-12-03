import { motion } from 'framer-motion';
import { pluralCards, type PublicPlayer } from '@vnv/shared';
import type { SeatPos } from '../lib/seats';
import { Avatar } from './Avatar';

interface SeatProps {
  player: PublicPlayer;
  pos: SeatPos;
  active: boolean;
  activity: string | null;
}

export function Seat({ player, pos, active, activity }: SeatProps) {
  const fan = Math.min(player.cardCount, 5);
  return (
    <motion.div
      layout
      className={`seat seat--${pos} ${active ? 'seat--active' : ''} ${player.left ? 'seat--left-game' : ''}`}
      data-player={player.id}
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
    >
      <div className="seat__info">
        <span className="seat__name">
          {player.isOwner && <span className="seat__crown" title="Владелец">👑</span>}
          {player.name}
        </span>
        <span className="seat__count">
          {player.left ? 'вышел' : `${player.cardCount} ${pluralCards(player.cardCount)}`}
        </span>
      </div>
      <div className="seat__avatar-wrap">
        {active && <span className="seat__pulse" />}
        <Avatar avatar={player.avatar} size={52} active={active} dimmed={!player.connected || player.left} />
        {!player.connected && !player.left && <span className="seat__badge seat__badge--warn">⟳</span>}
      </div>
      <div className="seat__fan" aria-hidden="true">
        {Array.from({ length: fan }, (_, i) => (
          <span key={i} className="seat__fan-card" style={{ transform: `rotate(${(i - (fan - 1) / 2) * 9}deg)` }} />
        ))}
      </div>
      {!player.connected && !player.left ? (
        <span className="seat__status seat__status--warn">Переподключение…</span>
      ) : activity ? (
        <span className="seat__status">{activity}</span>
      ) : null}
    </motion.div>
  );
}
