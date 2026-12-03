import { create } from 'zustand';
import {
  normalizeRoomCode,
  type AckResponse,
  type ActionError,
  type LogEntry,
  type ProfilePayload,
  type Rank,
  type RevealInfo,
  type RoomView,
  type SessionInfo,
} from '@vnv/shared';
import { playSound } from '../audio/sound';
import { newActionId, request, socket } from '../net/socket';
import { clearSession, loadSession, parseLocation, saveSession, setPath } from '../net/session';

export type NavScreen = 'menu' | 'create' | 'join';
export type Overlay = 'rules' | 'settings' | null;
export type ConnectionState = 'connecting' | 'online' | 'offline';
export type ToastTone = 'info' | 'success' | 'warn' | 'error';

export interface Toast {
  id: number;
  text: string;
  tone: ToastTone;
  icon?: string;
}

interface GameStore {
  connection: ConnectionState;
  nav: NavScreen;
  overlay: Overlay;
  view: RoomView | null;
  session: SessionInfo | null;
  /** Код из ссылки-приглашения, ожидающий входа. */
  pendingCode: string | null;
  /** Идёт восстановление сессии после загрузки/реконнекта. */
  resuming: boolean;
  busy: boolean;
  toasts: Toast[];
  /** Раскрытие, которое сейчас анимируется. Пока оно не закрыто — действия заблокированы. */
  reveal: RevealInfo | null;
  /** Как выглядела стопка до вскрытия — её показываем, пока идёт анимация. */
  revealPile: { layers: number; count: number } | null;
  replaced: boolean;
}

export const useGame = create<GameStore>(() => ({
  connection: 'connecting',
  nav: 'menu',
  overlay: null,
  view: null,
  session: null,
  pendingCode: null,
  resuming: false,
  busy: false,
  toasts: [],
  reveal: null,
  revealPile: null,
  replaced: false,
}));

const set = useGame.setState;
const get = useGame.getState;

// ───────────────────────── уведомления ─────────────────────────

let toastSeq = 0;
export function toast(text: string, tone: ToastTone = 'info', icon?: string, ttl = 3800): void {
  const id = ++toastSeq;
  set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone, ...(icon ? { icon } : {}) }] }));
  window.setTimeout(() => dismissToast(id), ttl);
}

export function dismissToast(id: number): void {
  set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

const showError = (e: ActionError): void => toast(e.message, 'error', '⚠️');

// ───────────────────────── навигация ─────────────────────────

export const navigate = (nav: NavScreen): void => set({ nav });
export const openOverlay = (overlay: Overlay): void => set({ overlay });

// ───────────────────────── сессия ─────────────────────────

function enterRoom(session: SessionInfo): void {
  saveSession(session);
  set({ session, replaced: false });
}

function forgetRoom(nextNav: NavScreen = 'menu'): void {
  clearSession();
  set({ view: null, session: null, reveal: null, revealPile: null, nav: nextNav });
  const pending = get().pendingCode;
  setPath(nextNav === 'join' && pending ? `/join/${pending}` : '/');
}

async function resume(): Promise<void> {
  const session = get().session;
  if (!session) return;
  set({ resuming: true });
  const res = await request('room:resume', { code: session.code, token: session.token });
  set({ resuming: false });
  if (res.ok) {
    enterRoom(res.data);
    const pending = get().pendingCode;
    if (pending && pending !== res.data.code) {
      toast(`Вы ещё в комнате ${res.data.code}. Выйдите из неё, чтобы перейти в ${pending}`, 'warn', 'ℹ️', 6000);
    } else set({ pendingCode: null });
    return;
  }
  if (res.error.code === 'INVALID_TOKEN' || res.error.code === 'ROOM_NOT_FOUND' || res.error.code === 'BAD_REQUEST') {
    toast('Прошлая комната больше недоступна', 'warn', '🚪');
    forgetRoom(get().pendingCode ? 'join' : 'menu');
  } else {
    showError(res.error);
  }
}

/** Вызывается при загрузке приложения один раз. */
export function initGame(): void {
  const loc = parseLocation();
  const stored = loadSession();
  if (loc.code && loc.token) {
    // Перенос сессии с другого устройства.
    const s: SessionInfo = { code: normalizeRoomCode(loc.code), token: loc.token, playerId: '' };
    saveSession(s);
    set({ session: s });
    setPath(`/join/${s.code}`);
  } else if (stored) {
    set({ session: stored });
  }
  if (loc.code && !loc.token) {
    const code = normalizeRoomCode(loc.code);
    set({ pendingCode: code });
    if (!get().session) set({ nav: 'join' });
  }

  socket.on('connect', () => {
    set({ connection: 'online' });
    if (get().session && !get().replaced) void resume();
  });
  socket.on('disconnect', (reason) => {
    set({ connection: reason === 'io server disconnect' ? 'offline' : 'connecting' });
  });
  socket.io.on('reconnect_attempt', () => set({ connection: 'connecting' }));
  socket.on('connect_error', () => set({ connection: 'offline' }));
  socket.on('room:state', onView);
  socket.on('room:kicked', () => {
    toast('Владелец исключил вас из комнаты', 'warn', '🚫', 5000);
    forgetRoom();
  });
  socket.on('session:replaced', () => {
    set({ replaced: true, view: null });
  });
}

/** Вернуть игру на это устройство после вытеснения другой вкладкой. */
export function reclaimSession(): void {
  set({ replaced: false });
  if (socket.connected) void resume();
  else socket.connect();
}

// ───────────────────────── входящее состояние ─────────────────────────

const TOAST_KINDS: Partial<Record<LogEntry['kind'], { tone: ToastTone; icon: string }>> = {
  join: { tone: 'success', icon: '👋' },
  leave: { tone: 'warn', icon: '🚪' },
  kick: { tone: 'warn', icon: '🚫' },
  owner: { tone: 'info', icon: '👑' },
  disconnect: { tone: 'warn', icon: '📡' },
  reconnect: { tone: 'success', icon: '✅' },
  restart: { tone: 'info', icon: '🔄' },
};

function onView(view: RoomView): void {
  const prev = get().view;
  const sameRoom = prev?.code === view.code;
  const me = view.you.id;

  // Уведомления о событиях с момента прошлого состояния.
  if (sameRoom && prev) {
    const lastId = prev.log[prev.log.length - 1]?.id ?? 0;
    for (const e of view.log) {
      if (e.id <= lastId || e.playerId === me) continue;
      const kind = TOAST_KINDS[e.kind];
      if (kind) {
        toast(e.text, kind.tone, kind.icon);
        if (e.kind === 'join') playSound('notify');
      }
    }
  }

  const g = view.game;
  const pg = sameRoom ? prev?.game : null;
  let delay = 0;

  if (sameRoom && prev?.status === 'lobby' && view.status === 'playing') playSound('deal');
  if (g && pg && g.pileMoves > pg.pileMoves) playSound('place');

  if (g?.lastReveal && sameRoom && (pg?.lastReveal?.seq ?? 0) < g.lastReveal.seq) {
    const r = g.lastReveal;
    set({ reveal: r, revealPile: { layers: pg?.pileMoves ?? 1, count: pg?.pileCount ?? r.pileSize } });
    playSound('flip');
    window.setTimeout(() => playSound(r.truthful ? 'truth' : 'bust'), 750);
    delay = 2600;
  }

  if (g && pg && g.currentPlayerId === me && pg.currentPlayerId !== me && view.status === 'playing') {
    window.setTimeout(() => playSound('turn'), delay);
  }

  if (sameRoom && prev?.status === 'playing' && view.status === 'finished') {
    window.setTimeout(() => playSound(g?.winnerId === me ? 'win' : 'lose'), delay);
  }

  set({ view, nav: 'menu' });
  setPath(`/join/${view.code}`);
}

export function dismissReveal(seq: number): void {
  if (get().reveal?.seq === seq) set({ reveal: null, revealPile: null });
}

// ───────────────────────── действия ─────────────────────────

async function withBusy<T>(fn: () => Promise<T>): Promise<T> {
  set({ busy: true });
  try {
    return await fn();
  } finally {
    set({ busy: false });
  }
}

export async function checkRoom(code: string) {
  return request('room:check', { code });
}

export async function createRoom(profile: ProfilePayload): Promise<boolean> {
  return withBusy(async () => {
    const res = await request('room:create', profile);
    if (!res.ok) {
      showError(res.error);
      return false;
    }
    enterRoom(res.data);
    set({ pendingCode: null });
    return true;
  });
}

export async function joinRoom(rawCode: string, profile: ProfilePayload): Promise<boolean> {
  const code = normalizeRoomCode(rawCode);
  const s = get().session;
  return withBusy(async () => {
    const res = await request('room:join', { code, ...profile, ...(s?.code === code ? { token: s.token } : {}) });
    if (!res.ok) {
      showError(res.error);
      return false;
    }
    enterRoom(res.data);
    set({ pendingCode: null });
    return true;
  });
}

export async function leaveRoom(): Promise<void> {
  await request('room:leave', {});
  forgetRoom(get().pendingCode ? 'join' : 'menu');
}

async function simple(p: Promise<AckResponse<unknown>>): Promise<boolean> {
  const res = await p;
  if (!res.ok) {
    showError(res.error);
    return false;
  }
  return true;
}

export const setReady = (ready: boolean) => simple(request('lobby:ready', { ready }));
export const updateProfile = (profile: ProfilePayload) => simple(request('lobby:profile', profile));
export const kickPlayer = (playerId: string) => simple(request('lobby:kick', { playerId }));
export const startGame = () => withBusy(() => simple(request('lobby:start', {})));
export const restartGame = () => withBusy(() => simple(request('room:restart', {})));

const turnSeq = (): number => get().view?.game?.turnSeq ?? 0;

export const playCards = (cardIds: string[], rank: Rank) =>
  withBusy(() => simple(request('game:play', { actionId: newActionId(), turnSeq: turnSeq(), cardIds, rank })));
export const believe = () =>
  withBusy(() => simple(request('game:believe', { actionId: newActionId(), turnSeq: turnSeq() })));
export const challenge = () =>
  withBusy(() => simple(request('game:challenge', { actionId: newActionId(), turnSeq: turnSeq() })));
