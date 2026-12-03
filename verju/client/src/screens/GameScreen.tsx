import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { MAX_CARDS_PER_MOVE, pluralCards, type Rank, type RoomView } from '@vnv/shared';
import { playSound } from '../audio/sound';
import { ActionBar } from '../components/ActionBar';
import { Avatar } from '../components/Avatar';
import { ClaimBanner } from '../components/ClaimBanner';
import { ConnectionIndicator } from '../components/ConnectionIndicator';
import { Hand } from '../components/Hand';
import { HistoryDrawer } from '../components/HistoryDrawer';
import { ConfirmDialog, Modal } from '../components/Modal';
import { Pile } from '../components/Pile';
import { ResultOverlay } from '../components/ResultOverlay';
import { RevealOverlay } from '../components/RevealOverlay';
import { Seat } from '../components/Seat';
import { copyText } from '../lib/clipboard';
import { SEAT_VECTOR, arrangeSeats, type SeatPos } from '../lib/seats';
import { transferUrl } from '../net/session';
import {
  believe,
  challenge,
  dismissReveal,
  leaveRoom,
  openOverlay,
  playCards,
  restartGame,
  toast,
  useGame,
} from '../store/game';

export function GameScreen({ view }: { view: RoomView }) {
  const g = view.game;
  const me = view.you.id;
  const busy = useGame((s) => s.busy);
  const reveal = useGame((s) => s.reveal);
  const revealPile = useGame((s) => s.revealPile);
  const session = useGame((s) => s.session);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rank, setRank] = useState<Rank | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const seats = useMemo(() => arrangeSeats(view.players, me), [view.players, me]);
  const posOf = useCallback(
    (id: string | null | undefined): SeatPos => (id === me ? 'bottom' : (seats.find((s) => s.player.id === id)?.pos ?? 'top')),
    [seats, me],
  );

  const locked = reveal !== null;
  const myTurn = g?.currentPlayerId === me && view.status === 'playing';
  const canSelect = !!g && myTurn && g.phase === 'lead' && !locked && !g.pausedFor;

  // Сбрасываем выбор, когда ход меняется.
  const turnSeq = g?.turnSeq ?? 0;
  useEffect(() => {
    setSelected(new Set());
    setRank(null);
  }, [turnSeq]);

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else {
      if (next.size >= MAX_CARDS_PER_MOVE) {
        toast(`За ход можно положить не больше ${MAX_CARDS_PER_MOVE} карт`, 'warn', '✋', 2200);
        return;
      }
      next.add(id);
      // По умолчанию предлагаем объявить честно — достоинство первой выбранной карты.
      if (!g?.roundRank && !rank) {
        const card = view.you.hand.find((c) => c.id === id);
        if (card) setRank(card.rank);
      }
    }
    playSound('select');
    setSelected(next);
  };

  const doPlay = async () => {
    const r = g?.roundRank ?? rank;
    if (!r || selected.size === 0) return;
    const ok = await playCards([...selected], r);
    if (ok) setSelected(new Set());
  };

  if (!g) return null;

  const me_ = view.players.find((p) => p.id === me);
  const layers = locked && revealPile ? revealPile.layers : g.pileMoves;
  const count = locked && revealPile ? revealPile.count : g.pileCount;
  const fromDir = SEAT_VECTOR[posOf(g.lastMove?.playerId)];
  const exitDir = SEAT_VECTOR[posOf(g.lastReveal?.takerId)];

  const activity = (id: string): string | null => {
    if (g.currentPlayerId !== id || view.status !== 'playing') return null;
    return g.phase === 'respond' ? 'Решает…' : 'Ходит…';
  };

  return (
    <div className={`screen screen--game ${myTurn ? 'is-my-turn' : ''}`}>
      <header className="game__top">
        <div className="game__room">
          <span className="game__room-label">Комната</span>
          <span className="game__room-code">{view.code}</span>
        </div>
        <div className="game__top-right">
          <ConnectionIndicator compact />
          <button className="icon-btn" onClick={() => setHistoryOpen(true)} aria-label="История">
            📜
          </button>
          <div className="menu-wrap">
            <button className="icon-btn" onClick={() => setMenuOpen((v) => !v)} aria-label="Меню" aria-expanded={menuOpen}>
              ☰
            </button>
            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  className="dropdown"
                  initial={{ opacity: 0, y: -8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.96 }}
                  onClick={() => setMenuOpen(false)}
                >
                  <button onClick={() => setHistoryOpen(true)}>📜 История ходов</button>
                  <button onClick={() => openOverlay('rules')}>📖 Правила</button>
                  <button onClick={() => openOverlay('settings')}>⚙️ Настройки</button>
                  <button onClick={() => setTransferOpen(true)}>📱 На другое устройство</button>
                  <button className="dropdown__danger" onClick={() => setConfirmLeave(true)}>
                    🚪 Выйти из игры
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      <div className={`table table--${seats.length + 1}p`}>
        <div className="table__seats">
          {seats.map(({ player, pos }) => (
            <Seat key={player.id} player={player} pos={pos} active={g.currentPlayerId === player.id && view.status === 'playing'} activity={activity(player.id)} />
          ))}
        </div>
        <div className="table__felt">
          <div className="table__center">
            <Pile layers={layers} count={count} fromDir={fromDir} exitDir={exitDir} />
            <ClaimBanner game={g} players={view.players} meId={me} />
          </div>
        </div>
      </div>

      <div className={`me-bar ${myTurn ? 'me-bar--active' : ''}`}>
        {me_ && <Avatar avatar={me_.avatar} size={38} active={myTurn} />}
        <div className="me-bar__info">
          <span className="me-bar__name">{me_?.name ?? 'Вы'}</span>
          <span className="me-bar__count">
            {view.you.hand.length} {pluralCards(view.you.hand.length)} в руке
          </span>
        </div>
        {myTurn && !locked && (
          <motion.span className="me-bar__turn" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
            Ваш ход
          </motion.span>
        )}
      </div>

      <ActionBar
        view={view}
        locked={locked}
        busy={busy}
        selectedCount={selected.size}
        rank={rank}
        onRank={setRank}
        onPlay={doPlay}
        onBelieve={() => void believe()}
        onChallenge={() => void challenge()}
        onClear={() => setSelected(new Set())}
      />

      <Hand cards={view.you.hand} selected={selected} selectable={canSelect} onToggle={toggle} />

      <RevealOverlay reveal={reveal} players={view.players} meId={me} onDone={dismissReveal} />

      {view.status === 'finished' && !locked && (
        <ResultOverlay view={view} busy={busy} onRestart={() => void restartGame()} onExit={() => void leaveRoom()} />
      )}

      <HistoryDrawer open={historyOpen} log={view.log} onClose={() => setHistoryOpen(false)} />

      <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="Продолжить на другом устройстве">
        <p className="modal__text">
          Откройте эту ссылку на телефоне или другом компьютере — вы вернётесь за стол со своими картами. Эта вкладка отключится.
        </p>
        <p className="modal__text modal__text--warn">Не отправляйте ссылку другим игрокам: она даёт доступ к вашим картам.</p>
        {session && (
          <div className="modal__actions">
            <button
              className="btn btn--gold"
              onClick={async () => {
                const ok = await copyText(transferUrl(session));
                toast(ok ? 'Личная ссылка скопирована' : 'Не удалось скопировать', ok ? 'success' : 'error', '📋');
              }}
            >
              Скопировать личную ссылку
            </button>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmLeave}
        title={view.status === 'playing' ? 'Выйти из партии?' : 'Выйти в меню?'}
        text={
          view.status === 'playing'
            ? 'Ваши карты выбудут из игры, вернуться в эту партию будет нельзя. Если хотите просто отойти — закройте вкладку: место сохранится.'
            : 'Вы покинете комнату.'
        }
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
