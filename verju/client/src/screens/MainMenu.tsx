import { motion } from 'framer-motion';
import { ConnectionIndicator } from '../components/ConnectionIndicator';
import { Logo } from '../components/Logo';
import { navigate, openOverlay } from '../store/game';

const item = {
  hidden: { opacity: 0, y: 16 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: 0.6 + i * 0.07 } }),
};

export function MainMenu() {
  return (
    <div className="screen screen--menu">
      <div className="screen__corner">
        <ConnectionIndicator />
      </div>
      <Logo />
      <p className="menu__tagline">Карточная игра на блеф для компании друзей. Только живые игроки — от 2 до 4 человек.</p>
      <nav className="menu">
        <motion.button custom={0} variants={item} initial="hidden" animate="show" className="btn btn--gold btn--xl" onClick={() => navigate('create')}>
          Создать комнату
        </motion.button>
        <motion.button custom={1} variants={item} initial="hidden" animate="show" className="btn btn--felt btn--xl" onClick={() => navigate('join')}>
          Присоединиться
        </motion.button>
        <div className="menu__row">
          <motion.button custom={2} variants={item} initial="hidden" animate="show" className="btn btn--ghost" onClick={() => openOverlay('rules')}>
            📖 Правила
          </motion.button>
          <motion.button custom={3} variants={item} initial="hidden" animate="show" className="btn btn--ghost" onClick={() => openOverlay('settings')}>
            ⚙️ Настройки
          </motion.button>
        </div>
      </nav>
    </div>
  );
}
