export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const DECK_SIZE = 36;
export const MIN_CARDS_PER_MOVE = 1;
export const MAX_CARDS_PER_MOVE = 4;
export const NAME_MIN_LENGTH = 1;
export const NAME_MAX_LENGTH = 16;
export const ROOM_CODE_LENGTH = 6;
/** Алфавит кодов без похожих символов (0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const AVATARS = [
  { id: 'fox', emoji: '🦊', bg: ['#f97316', '#9a3412'] },
  { id: 'bear', emoji: '🐻', bg: ['#a16207', '#422006'] },
  { id: 'panda', emoji: '🐼', bg: ['#64748b', '#1e293b'] },
  { id: 'lion', emoji: '🦁', bg: ['#eab308', '#854d0e'] },
  { id: 'tiger', emoji: '🐯', bg: ['#fb923c', '#7c2d12'] },
  { id: 'frog', emoji: '🐸', bg: ['#22c55e', '#14532d'] },
  { id: 'owl', emoji: '🦉', bg: ['#a78bfa', '#3b0764'] },
  { id: 'octopus', emoji: '🐙', bg: ['#f472b6', '#831843'] },
  { id: 'unicorn', emoji: '🦄', bg: ['#e879f9', '#581c87'] },
  { id: 'wolf', emoji: '🐺', bg: ['#94a3b8', '#0f172a'] },
  { id: 'koala', emoji: '🐨', bg: ['#cbd5e1', '#334155'] },
  { id: 'cat', emoji: '😼', bg: ['#38bdf8', '#0c4a6e'] },
] as const;

export type AvatarId = (typeof AVATARS)[number]['id'];

export const isAvatarId = (value: unknown): value is AvatarId =>
  typeof value === 'string' && AVATARS.some((a) => a.id === value);

export const getAvatar = (id: string) => AVATARS.find((a) => a.id === id) ?? AVATARS[0];
