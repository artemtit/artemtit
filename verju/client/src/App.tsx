import { MotionConfig } from 'framer-motion';
import { useEffect } from 'react';
import { unlockAudio } from './audio/sound';
import { Toasts } from './components/Toasts';
import { CreateRoom } from './screens/CreateRoom';
import { GameScreen } from './screens/GameScreen';
import { JoinRoom } from './screens/JoinRoom';
import { Lobby } from './screens/Lobby';
import { MainMenu } from './screens/MainMenu';
import { RulesModal } from './screens/Rules';
import { SettingsModal } from './screens/Settings';
import { reclaimSession, useGame } from './store/game';
import { useSettings } from './store/settings';

function Screen() {
  const view = useGame((s) => s.view);
  const nav = useGame((s) => s.nav);
  const session = useGame((s) => s.session);
  const replaced = useGame((s) => s.replaced);
  const connection = useGame((s) => s.connection);

  if (replaced) {
    return (
      <div className="screen screen--center">
        <div className="panel panel--center">
          <div className="big-emoji">📱</div>
          <h2 className="panel__title">Игра открыта на другом устройстве</h2>
          <p className="panel__subtitle">Вы вошли в эту комнату с другой вкладки или устройства. Здесь игра приостановлена.</p>
          <button className="btn btn--gold btn--xl" onClick={reclaimSession}>
            Играть здесь
          </button>
        </div>
      </div>
    );
  }
  if (view) return view.status === 'lobby' ? <Lobby view={view} /> : <GameScreen view={view} />;
  if (session) {
    return (
      <div className="screen screen--center">
        <div className="loader">
          <div className="loader__cards">
            <span />
            <span />
            <span />
          </div>
          <p>{connection === 'offline' ? 'Нет связи с сервером. Пытаемся подключиться…' : 'Возвращаемся за стол…'}</p>
        </div>
      </div>
    );
  }
  if (nav === 'create') return <CreateRoom />;
  if (nav === 'join') return <JoinRoom />;
  return <MainMenu />;
}

export function App() {
  const animations = useSettings((s) => s.animations);
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  return (
    <MotionConfig reducedMotion={animations ? 'user' : 'always'}>
      <div className={`app ${animations ? '' : 'no-anim'}`}>
        <Screen />
        <RulesModal />
        <SettingsModal />
        <Toasts />
      </div>
    </MotionConfig>
  );
}
