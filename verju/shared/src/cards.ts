export const SUITS = ['hearts', 'diamonds', 'spades', 'clubs'] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const;
export type Rank = (typeof RANKS)[number];

export interface Card {
  /** Стабильный идентификатор, например "Q-hearts". Передаётся только владельцу карты. */
  id: string;
  rank: Rank;
  suit: Suit;
}

export const SUIT_SYMBOL: Record<Suit, string> = {
  hearts: '♥',
  diamonds: '♦',
  spades: '♠',
  clubs: '♣',
};

export const SUIT_NAME: Record<Suit, string> = {
  hearts: 'черви',
  diamonds: 'бубны',
  spades: 'пики',
  clubs: 'трефы',
};

export const isRedSuit = (suit: Suit): boolean => suit === 'hearts' || suit === 'diamonds';

export const isRank = (value: unknown): value is Rank =>
  typeof value === 'string' && (RANKS as readonly string[]).includes(value);

export const cardId = (rank: Rank, suit: Suit): string => `${rank}-${suit}`;

interface RankWords {
  /** именительный, ед. ч. */
  one: string;
  /** родительный, ед. ч. (после 2–4) */
  few: string;
  /** именительный, мн. ч. */
  plural: string;
  /** родительный, мн. ч. (после 5+) */
  many: string;
  feminine: boolean;
}

const RANK_WORDS: Record<Rank, RankWords> = {
  '6': { one: 'шестёрка', few: 'шестёрки', plural: 'шестёрки', many: 'шестёрок', feminine: true },
  '7': { one: 'семёрка', few: 'семёрки', plural: 'семёрки', many: 'семёрок', feminine: true },
  '8': { one: 'восьмёрка', few: 'восьмёрки', plural: 'восьмёрки', many: 'восьмёрок', feminine: true },
  '9': { one: 'девятка', few: 'девятки', plural: 'девятки', many: 'девяток', feminine: true },
  '10': { one: 'десятка', few: 'десятки', plural: 'десятки', many: 'десяток', feminine: true },
  J: { one: 'валет', few: 'валета', plural: 'валеты', many: 'валетов', feminine: false },
  Q: { one: 'дама', few: 'дамы', plural: 'дамы', many: 'дам', feminine: true },
  K: { one: 'король', few: 'короля', plural: 'короли', many: 'королей', feminine: false },
  A: { one: 'туз', few: 'туза', plural: 'тузы', many: 'тузов', feminine: false },
};

const COUNT_WORDS_M = ['', 'один', 'два', 'три', 'четыре'];
const COUNT_WORDS_F = ['', 'одна', 'две', 'три', 'четыре'];

/** «Две дамы», «Один туз», «Четыре короля». */
export function formatClaim(count: number, rank: Rank): string {
  const w = RANK_WORDS[rank];
  const words = w.feminine ? COUNT_WORDS_F : COUNT_WORDS_M;
  const countWord = words[count] ?? String(count);
  const noun = count === 1 ? w.one : count >= 2 && count <= 4 ? w.few : w.many;
  const text = `${countWord} ${noun}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Название достоинства во множественном числе: «дамы», «тузы». */
export const rankPlural = (rank: Rank): string => RANK_WORDS[rank].plural;
export const rankSingular = (rank: Rank): string => RANK_WORDS[rank].one;

/** «карта / карты / карт» */
export function pluralCards(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'карта';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'карты';
  return 'карт';
}

export const RANK_ORDER: Record<Rank, number> = Object.fromEntries(
  RANKS.map((r, i) => [r, i]),
) as Record<Rank, number>;

export const SUIT_ORDER: Record<Suit, number> = Object.fromEntries(
  SUITS.map((s, i) => [s, i]),
) as Record<Suit, number>;

export function sortCards(cards: readonly Card[]): Card[] {
  return [...cards].sort(
    (a, b) => RANK_ORDER[a.rank] - RANK_ORDER[b.rank] || SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit],
  );
}
