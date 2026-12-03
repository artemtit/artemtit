import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS, isValidName, type RoomView } from '@vnv/shared';
import { Avatar } from '../components/Avatar';
import { ConnectionIndicator } from '../components/ConnectionIndicator';
import { Logo } from '../components/Logo';
import { ConfirmDialog, Modal } from '../components/Modal';
import { ProfileForm } from '../components/ProfileForm';
import { canShare, copyText, shareInvite } from '../lib/clipboard';
import { inviteUrl } from '../net/session';
import { kickPlayer, leaveRoom, openOverlay, setReady, startGame, toast, updateProfile, useGame } from '../store/game';
import { useSettings } from '../store/settings';

export function Lobby({ view }: { view: RoomView }) {
  const busy = useGame((s) => s.busy);
  const settings = useSettings();
  const me = view.players.find((p) => p.id === view.you.id);
  const isOwner = view.ownerId === view.you.id;
  const url = inviteUrl(view.code);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(me?.name ?? '');
  const [avatar, setAvatar] = useState(me?.avatar ?? settings.avatar);
  const [kickId, setKickId] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const players = [...view.players].sort((a, b) => a.seat - b.seat);
  const enough = players.length >= MIN_PLAYERS;
  const allReady = players.every((p) => p.ready && p.connected);
  const canStart = isOwner && enough && allReady;
  const startHint = !enough
    ? 'Нужен хотя бы ещё один игрок'
    : !allReady
      ? 'Ждём, пока все нажмут «Готов»'
      : 'Все готовы — можно начинать!';

  const copy = async (text: string, what: string) => {
    toast((await copyText(text)) ? `${what} скопирован${what === 'Код' ? '' : 'а'}` : 'Не удалось скопировать', 'success', '📋', 2000);
  };

  const share = async () => {
    const r = await shareInvite(url, view.code);
    if (r === 'unsupported') await copy(url, 'Ссылка');
  };

  const saveProfile = async () => {
    if (!isValidName(name)) return;
    settings.update({ name: name.trim(), avatar });
    if (await updateProfile({ name: name.trim(), avatar })) setEditing(false);
  };

  const kickTarget = players.find((p) => p.id === kickId);
  const slots = Array.from({ length: MAX_PLAYERS }, (_, i) => players[i] ?? null);

  return (
    <div className="screen screen--lobby">
      <header className="lobby__top">
        <Logo small />
        <div className="lobby__top-right">
          <ConnectionIndicator compact />
          <button className="icon-btn" onClick={() => openOverlay('rules')} aria-label="Правила">
            📖
          </button>
          <button className="icon-btn" onClick={() => openOverlay('settings')} aria-label="Настройки">
            ⚙️
          </button>
        </div>
      </header>

      <section className="invite">
        <div className="invite__label">Код комнаты</div>
        <button className="invite__code" onClick={() => copy(view.code, 'Код')} title="Скопировать код">
          {view.code.split('').map((ch, i) => (
            <span key={i}>{ch}</span>
          ))}
        </button>
        <div className="invite__link">
          <span className="invite__url">{url.replace(/^https?:\/\//, '')}</span>
        </div>
        <div className="invite__actions">
          <button className="btn btn--felt" onClick={() => copy(url, 'Ссылка')}>
            🔗 Копировать ссылку
          </button>
          <button className="btn btn--felt" onClick={() => copy(view.code, 'Код')}>
            # Копировать код
          </button>
          {canShare() && (
            <button className="btn btn--gold" onClick={share}>
              📤 Поделиться
            </button>
          )}
        </div>
      </section>

      <section className="lobby__players">
        <div className="lobby__players-head">
          <h2>За столом</h2>
          <span className="lobby__count">
            {players.length}/{MAX_PLAYERS}
          </span>
        </div>
        <ul className="slots">
          <AnimatePresence initial={false}>
            {slots.map((p, i) =>
              p ? (
                <motion.li
                  key={p.id}
                  layout
                  className={`slot ${p.ready ? 'slot--ready' : ''} ${p.id === view.you.id ? 'slot--me' : ''}`}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                >
                  <Avatar avatar={p.avatar} size={54} dimmed={!p.connected} />
                  <div className="slot__info">
                    <span className="slot__name">
                      {p.isOwner && <span title="Владелец">👑 </span>}
                      {p.name}
                      {p.id === view.you.id && <span className="slot__you"> (вы)</span>}
                    </span>
                    <span className={`slot__status ${!p.connected ? 'slot__status--warn' : p.ready ? 'slot__status--ok' : ''}`}>
                      {!p.connected ? 'Переподключение…' : p.ready ? '✓ Готов' : 'Не готов'}
                    </span>
                  </div>
                  {isOwner && p.id !== view.you.id && (
                    <button className="icon-btn icon-btn--danger" onClick={() => setKickId(p.id)} aria-label={`Исключить ${p.name}`}>
                      ✕
                    </button>
                  )}
                  {p.id === view.you.id && (
                    <button className="icon-btn" onClick={() => { setName(p.name); setAvatar(p.avatar); setEditing(true); }} aria-label="Изменить профиль">
                      ✎
                    </button>
                  )}
                </motion.li>
              ) : (
                <motion.li key={`empty-${i}`} layout className="slot slot--empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <div className="slot__placeholder">?</div>
                  <span className="slot__waiting">Ждём игрока…</span>
                </motion.li>
              ),
            )}
          </AnimatePresence>
        </ul>
      </section>

      <footer className="lobby__actions">
        <button
          className={`btn btn--xl ${me?.ready ? 'btn--felt' : 'btn--believe'}`}
          onClick={() => setReady(!me?.ready)}
        >
          {me?.ready ? 'Не готов' : 'ГОТОВ'}
        </button>
        {isOwner ? (
          <button className="btn btn--gold btn--xl" disabled={!canStart || busy} onClick={() => startGame()} title={startHint}>
            НАЧАТЬ ИГРУ
          </button>
        ) : null}
        <p className="lobby__hint">{isOwner ? startHint : 'Игру начнёт владелец комнаты, когда все будут готовы'}</p>
        <button className="btn btn--ghost" onClick={() => setConfirmLeave(true)}>
          Покинуть комнату
        </button>
      </footer>

      <Modal open={editing} onClose={() => setEditing(false)} title="Профиль">
        <ProfileForm name={name} avatar={avatar} onName={setName} onAvatar={setAvatar} />
        <div className="modal__actions">
          <button className="btn btn--ghost" onClick={() => setEditing(false)}>
            Отмена
          </button>
          <button className="btn btn--gold" disabled={!isValidName(name)} onClick={saveProfile}>
            Сохранить
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!kickTarget}
        title="Исключить игрока?"
        text={`${kickTarget?.name ?? ''} будет удалён из комнаты.`}
        confirmLabel="Исключить"
        danger
        onCancel={() => setKickId(null)}
        onConfirm={() => {
          if (kickId) void kickPlayer(kickId);
          setKickId(null);
        }}
      />
      <ConfirmDialog
        open={confirmLeave}
        title="Покинуть комнату?"
        text={isOwner && players.length > 1 ? 'Владельцем станет другой игрок.' : 'Вы сможете вернуться по ссылке, пока игра не началась.'}
        confirmLabel="Выйти"
        danger
        onCancel={() => setConfirmLeave(false)}
        onConfirm={() => {
          setConfirmLeave(false);
          void leaveRoom();
        }}
      />
    </div>
  );
}
