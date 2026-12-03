import { useState } from 'react';
import { isValidName } from '@vnv/shared';
import { ProfileForm } from '../components/ProfileForm';
import { createRoom, navigate, useGame } from '../store/game';
import { useSettings } from '../store/settings';

export function CreateRoom() {
  const settings = useSettings();
  const busy = useGame((s) => s.busy);
  const online = useGame((s) => s.connection === 'online');
  const [name, setName] = useState(settings.name);
  const [avatar, setAvatar] = useState(settings.avatar);
  const valid = isValidName(name);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    settings.update({ name: name.trim(), avatar });
    await createRoom({ name: name.trim(), avatar });
  };

  return (
    <div className="screen screen--form">
      <form className="panel" onSubmit={submit}>
        <button type="button" className="back-link" onClick={() => navigate('menu')}>
          ← Назад
        </button>
        <h2 className="panel__title">Новая комната</h2>
        <p className="panel__subtitle">Вы станете владельцем стола и получите ссылку для друзей.</p>
        <ProfileForm name={name} avatar={avatar} onName={setName} onAvatar={setAvatar} autoFocus={!name} />
        <button className="btn btn--gold btn--xl btn--block" disabled={!valid || busy || !online}>
          {online ? (busy ? 'Создаём…' : 'Создать комнату') : 'Нет связи с сервером'}
        </button>
      </form>
    </div>
  );
}
