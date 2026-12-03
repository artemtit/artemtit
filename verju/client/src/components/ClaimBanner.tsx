import { AnimatePresence, motion } from 'framer-motion';
import { formatClaim, rankPlural, type PublicGameState, type PublicPlayer } from '@vnv/shared';

interface Props {
  game: PublicGameState;
  players: PublicPlayer[];
  meId: string;
}

export function ClaimBanner({ game, players, meId }: Props) {
  const name = (id: string) => (id === meId ? 'Вы' : (players.find((p) => p.id === id)?.name ?? 'Игрок'));
  const claim = game.pendingClaim;
  let key = 'empty';
  let content: React.ReactNode;

  if (claim) {
    key = `claim-${game.turnSeq}`;
    content = (
      <>
        <span className="claim__who">{name(claim.playerId)} {claim.playerId === meId ? 'объявили' : 'объявляет'}</span>
        <span className="claim__text">«{formatClaim(claim.count, claim.rank)}»</span>
      </>
    );
  } else if (game.roundRank) {
    key = `round-${game.roundRank}`;
    content = (
      <>
        <span className="claim__who">Круг продолжается</span>
        <span className="claim__text claim__text--muted">Все кладут {rankPlural(game.roundRank)}</span>
      </>
    );
  } else if (game.phase !== 'finished') {
    key = 'new-round';
    content = (
      <>
        <span className="claim__who">Новый круг</span>
        <span className="claim__text claim__text--muted">Объявляйте любое достоинство</span>
      </>
    );
  }

  return (
    <div className="claim">
      <AnimatePresence mode="wait">
        {content && (
          <motion.div
            key={key}
            className="claim__inner"
            initial={{ opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.25 }}
          >
            {content}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
