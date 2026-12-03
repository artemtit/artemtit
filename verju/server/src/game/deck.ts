import { randomInt } from 'node:crypto';
import { RANKS, SUITS, cardId, type Card } from '@vnv/shared';

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) deck.push({ id: cardId(rank, suit), rank, suit });
  }
  return deck;
}

export type RandomInt = (maxExclusive: number) => number;

export const cryptoRandomInt: RandomInt = (max) => randomInt(max);

/** Тасовка Фишера — Йетса на криптостойком генераторе. */
export function shuffle<T>(items: readonly T[], rand: RandomInt = cryptoRandomInt): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    const tmp = arr[i] as T;
    arr[i] = arr[j] as T;
    arr[j] = tmp;
  }
  return arr;
}

/** Раздаёт карты по кругу. При 36 картах и 2–4 игроках раздача всегда равная. */
export function deal(deck: readonly Card[], playerCount: number): Card[][] {
  const hands: Card[][] = Array.from({ length: playerCount }, () => []);
  deck.forEach((card, i) => hands[i % playerCount]?.push(card));
  return hands;
}
