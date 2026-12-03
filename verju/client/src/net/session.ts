import type { SessionInfo } from '@vnv/shared';

const KEY = 'vnv.session.v1';

export function loadSession(): SessionInfo | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<SessionInfo>;
    if (typeof s.code === 'string' && typeof s.token === 'string') {
      return { code: s.code, token: s.token, playerId: typeof s.playerId === 'string' ? s.playerId : '' };
    }
  } catch {
    /* повреждённые данные — игнорируем */
  }
  return null;
}

export function saveSession(s: SessionInfo): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function clearSession(): void {
  localStorage.removeItem(KEY);
}

/** Ссылки: /join/CODE — приглашение; #t=TOKEN — перенос сессии на другое устройство. */
export function parseLocation(): { code: string | null; token: string | null } {
  const m = /^\/join\/([A-Za-z0-9-]{4,12})\/?$/.exec(window.location.pathname);
  const params = new URLSearchParams(window.location.search);
  const code = m?.[1] ?? params.get('room');
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return { code: code ? code.toUpperCase() : null, token: hash.get('t') };
}

export const inviteUrl = (code: string): string => `${window.location.origin}/join/${code}`;
export const transferUrl = (s: SessionInfo): string =>
  `${window.location.origin}/join/${s.code}#t=${encodeURIComponent(s.token)}`;

export function setPath(path: string): void {
  if (window.location.pathname !== path || window.location.hash) {
    window.history.replaceState(null, '', path);
  }
}
