import { useEffect, useState } from 'react';
import {
  MAX_PLAYERS,
  ROOM_CODE_LENGTH,
  isValidName,
  isValidRoomCode,
  normalizeRoomCode,
  type RoomCheckResult,
} from '@vnv/shared';
import { ProfileForm } from '../components/ProfileForm';
import { checkRoom, joinRoom, navigate, useGame } from '../store/game';
import { useSettings } from '../store/settings';

type CheckState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'done'; result: RoomCheckResult } | { kind: 'error'; message: string };

function describe(state: CheckState, code: string): { text: string; tone: 'ok' | 'bad' | 'muted' } {
  if (code.length < ROOM_CODE_LENGTH) return { text: `Код из ${ROOM_CODE_LENGTH} символов — его прислал друг`, tone: 'muted' };
  if (!isValidRoomCode(code)) return { text: 'В коде есть недопустимые символы', tone: 'bad' };
  if (state.kind === 'loading') return { text: 'Ищем комнату…', tone: 'muted' };
  if (state.kind === 'error') return { text: state.message, tone: 'bad' };
  if (state.kind !== 'done') return { text: '', tone: 'muted' };
  const r = state.result;
  if (!r.exists) return { text: 'Комната не найдена. Проверьте код', tone: 'bad' };
  if (r.status === 'playing') return { text: 'В этой комнате уже идёт игра', tone: 'bad' };
  if (r.status === 'finished') return { text: 'Партия завершается — подождите новое лобби', tone: 'bad' };
  if (r.playerCount >= r.maxPlayers) return { text: 'Комната заполнена', tone: 'bad' };
  return { text: `Комната найдена · игроков ${r.playerCount}/${MAX_PLAYERS}`, tone: 'ok' };
}

export function JoinRoom() {
  const settings = useSettings();
  const busy = useGame((s) => s.busy);
  const online = useGame((s) => s.connection === 'online');
  const pendingCode = useGame((s) => s.pendingCode);
  const [code, setCode] = useState(pendingCode ?? '');
  const [name, setName] = useState(settings.name);
  const [avatar, setAvatar] = useState(settings.avatar);
  const [check, setCheck] = useState<CheckState>({ kind: 'idle' });

  useEffect(() => {
    if (!isValidRoomCode(code) || !online) {
      setCheck({ kind: 'idle' });
      return;
    }
    let cancelled = false;
    setCheck({ kind: 'loading' });
    const t = window.setTimeout(async () => {
      const res = await checkRoom(code);
      if (cancelled) return;
      setCheck(res.ok ? { kind: 'done', result: res.data } : { kind: 'error', message: res.error.message });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [code, online]);

  const info = describe(check, code);
  const joinable = check.kind === 'done' && check.result.joinable;
  const valid = isValidName(name) && joinable;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    settings.update({ name: name.trim(), avatar });
    await joinRoom(code, { name: name.trim(), avatar });
  };

  return (
    <div className="screen screen--form">
      <form className="panel" onSubmit={submit}>
        <button type="button" className="back-link" onClick={() => navigate('menu')}>
          ← Назад
        </button>
        <h2 className="panel__title">Присоединиться</h2>
        <label className="field">
          <span className="field__label">Код комнаты</span>
          <input
            className="input input--code"
            value={code}
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            placeholder="ABC234"
            autoFocus={!pendingCode}
            onChange={(e) => setCode(normalizeRoomCode(e.target.value))}
          />
          <span className={`field__hint field__hint--${info.tone}`}>{info.text}</span>
        </label>
        <ProfileForm name={name} avatar={avatar} onName={setName} onAvatar={setAvatar} autoFocus={!!pendingCode && !name} />
        <button className="btn btn--gold btn--xl btn--block" disabled={!valid || busy || !online}>
          {online ? (busy ? 'Входим…' : 'Войти в комнату') : 'Нет связи с сервером'}
        </button>
      </form>
    </div>
  );
}
