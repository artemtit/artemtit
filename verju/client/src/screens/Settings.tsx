import { Modal } from '../components/Modal';
import { ProfileForm } from '../components/ProfileForm';
import { playSound, unlockAudio } from '../audio/sound';
import { openOverlay, useGame } from '../store/game';
import { useSettings } from '../store/settings';

export function SettingsModal() {
  const open = useGame((s) => s.overlay === 'settings');
  const s = useSettings();
  return (
    <Modal open={open} onClose={() => openOverlay(null)} title="Настройки">
      <div className="settings">
        <label className="toggle">
          <span>
            <b>Звук</b>
            <small>Раздача, ходы, вскрытие, победа</small>
          </span>
          <input
            type="checkbox"
            checked={s.sound}
            onChange={(e) => {
              s.update({ sound: e.target.checked });
              if (e.target.checked) {
                unlockAudio();
                playSound('notify');
              }
            }}
          />
          <i className="toggle__track" />
        </label>
        <label className={`range ${s.sound ? '' : 'range--disabled'}`}>
          <span>Громкость</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={s.volume}
            disabled={!s.sound}
            onChange={(e) => s.update({ volume: Number(e.target.value) })}
            onPointerUp={() => playSound('place')}
          />
        </label>
        <label className="toggle">
          <span>
            <b>Анимации</b>
            <small>Отключите на слабых устройствах</small>
          </span>
          <input type="checkbox" checked={s.animations} onChange={(e) => s.update({ animations: e.target.checked })} />
          <i className="toggle__track" />
        </label>
        <div className="settings__divider" />
        <p className="settings__note">Профиль по умолчанию для новых комнат. В лобби его можно поменять до начала игры.</p>
        <ProfileForm name={s.name} avatar={s.avatar} onName={(name) => s.update({ name })} onAvatar={(avatar) => s.update({ avatar })} />
      </div>
    </Modal>
  );
}
