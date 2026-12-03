import {
  MAX_CARDS_PER_MOVE,
  MIN_CARDS_PER_MOVE,
  MIN_PLAYERS,
  MAX_PLAYERS,
  type Card,
  type FinalStanding,
  type GamePhase,
  type PublicMove,
  type Rank,
  type RevealInfo,
  isRank,
} from '@vnv/shared';
import { createDeck, cryptoRandomInt, deal, shuffle, type RandomInt } from './deck';
import { fail } from './errors';

export interface PileMove {
  playerId: string;
  rank: Rank;
  cards: Card[];
}

/**
 * Полное состояние партии. Хранится только на сервере и никогда
 * не отправляется клиентам целиком — см. views.ts.
 */
export interface GameState {
  /** Порядок хода (id игроков по местам). */
  order: string[];
  /** Игроки, покинувшие партию. */
  out: string[];
  hands: Record<string, Card[]>;
  pile: PileMove[];
  roundRank: Rank | null;
  phase: GamePhase;
  currentPlayerId: string | null;
  pendingClaim: PublicMove | null;
  lastMove: PublicMove | null;
  lastReveal: RevealInfo | null;
  turnSeq: number;
  winnerId: string | null;
  finishReason: 'win' | 'forfeit' | null;
  startedAt: number;
  finishedAt: number | null;
}

export type GameEvent =
  | { type: 'play'; playerId: string; rank: Rank; count: number }
  | { type: 'believe'; playerId: string; placerId: string }
  | { type: 'challenge'; reveal: RevealInfo }
  | { type: 'win'; playerId: string; reason: 'win' | 'forfeit' }
  | { type: 'claimVoided'; playerId: string; discarded: number };

export function startGame(
  playerIds: readonly string[],
  rand: RandomInt = cryptoRandomInt,
  now = Date.now(),
): GameState {
  if (playerIds.length < MIN_PLAYERS || playerIds.length > MAX_PLAYERS) {
    fail('NOT_ENOUGH_PLAYERS', `Нужно от ${MIN_PLAYERS} до ${MAX_PLAYERS} игроков`);
  }
  if (new Set(playerIds).size !== playerIds.length) fail('BAD_REQUEST', 'Повторяющиеся игроки');

  const deck = shuffle(createDeck(), rand);
  const dealt = deal(deck, playerIds.length);
  const hands: Record<string, Card[]> = {};
  playerIds.forEach((id, i) => {
    hands[id] = dealt[i] ?? [];
  });
  const first = playerIds[rand(playerIds.length)] ?? null;

  return {
    order: [...playerIds],
    out: [],
    hands,
    pile: [],
    roundRank: null,
    phase: 'lead',
    currentPlayerId: first,
    pendingClaim: null,
    lastMove: null,
    lastReveal: null,
    turnSeq: 1,
    winnerId: null,
    finishReason: null,
    startedAt: now,
    finishedAt: null,
  };
}

export const activePlayers = (g: GameState): string[] => g.order.filter((id) => !g.out.includes(id));

export const pileCount = (g: GameState): number => g.pile.reduce((sum, m) => sum + m.cards.length, 0);

/** Следующий активный игрок по кругу. */
export function nextPlayer(g: GameState, fromId: string): string {
  const start = g.order.indexOf(fromId);
  if (start === -1) fail('INTERNAL', 'Игрок не найден в порядке хода');
  for (let step = 1; step <= g.order.length; step++) {
    const id = g.order[(start + step) % g.order.length] as string;
    if (!g.out.includes(id)) return id;
  }
  return fromId;
}

function assertActor(g: GameState, playerId: string, phase: GamePhase): void {
  if (g.phase === 'finished') fail('INVALID_PHASE', 'Партия уже завершена');
  if (!g.order.includes(playerId) || g.out.includes(playerId)) fail('NOT_IN_ROOM', 'Вы не участвуете в партии');
  if (g.currentPlayerId !== playerId) fail('NOT_YOUR_TURN', 'Сейчас не ваш ход');
  if (g.phase !== phase) {
    fail(
      'INVALID_PHASE',
      phase === 'lead' ? 'Сначала нужно ответить на объявление' : 'Сейчас нужно выложить карты',
    );
  }
}

function finish(g: GameState, winnerId: string, reason: 'win' | 'forfeit', now: number): GameEvent {
  g.phase = 'finished';
  g.winnerId = winnerId;
  g.finishReason = reason;
  g.currentPlayerId = null;
  g.finishedAt = now;
  return { type: 'win', playerId: winnerId, reason };
}

/** Выложить карты рубашкой вверх и объявить достоинство. */
export function play(g: GameState, playerId: string, cardIds: readonly string[], rank: Rank): GameEvent[] {
  assertActor(g, playerId, 'lead');
  if (!isRank(rank)) fail('INVALID_RANK', 'Неизвестное достоинство');
  if (g.roundRank !== null && rank !== g.roundRank) {
    fail('INVALID_RANK', 'В этом круге объявляется только одно достоинство');
  }
  if (cardIds.length < MIN_CARDS_PER_MOVE || cardIds.length > MAX_CARDS_PER_MOVE) {
    fail('INVALID_CARDS', `Можно выложить от ${MIN_CARDS_PER_MOVE} до ${MAX_CARDS_PER_MOVE} карт`);
  }
  if (new Set(cardIds).size !== cardIds.length) fail('INVALID_CARDS', 'Карты повторяются');

  const hand = g.hands[playerId] ?? [];
  const picked: Card[] = [];
  for (const id of cardIds) {
    const card = hand.find((c) => c.id === id);
    if (!card) fail('INVALID_CARDS', 'Этих карт нет у вас в руке');
    else picked.push(card);
  }

  g.hands[playerId] = hand.filter((c) => !cardIds.includes(c.id));
  g.pile.push({ playerId, rank, cards: picked });
  g.roundRank = rank;
  const move: PublicMove = { playerId, rank, count: picked.length };
  g.pendingClaim = move;
  g.lastMove = move;
  g.phase = 'respond';
  g.currentPlayerId = nextPlayer(g, playerId);
  g.turnSeq++;
  return [{ type: 'play', playerId, rank, count: picked.length }];
}

/** «ВЕРЮ»: принять объявление и сделать свой ход. */
export function believe(g: GameState, playerId: string, now = Date.now()): GameEvent[] {
  assertActor(g, playerId, 'respond');
  const claim = g.pendingClaim;
  if (!claim) return fail('INVALID_PHASE', 'Нет объявления для ответа');
  const events: GameEvent[] = [{ type: 'believe', playerId, placerId: claim.playerId }];
  g.pendingClaim = null;
  g.turnSeq++;
  if ((g.hands[claim.playerId]?.length ?? 0) === 0) {
    events.push(finish(g, claim.playerId, 'win', now));
    return events;
  }
  g.phase = 'lead';
  g.currentPlayerId = playerId;
  return events;
}

/** «НЕ ВЕРЮ»: вскрыть последний ход. */
export function challenge(g: GameState, playerId: string, now = Date.now()): GameEvent[] {
  assertActor(g, playerId, 'respond');
  const claim = g.pendingClaim;
  const lastPile = g.pile[g.pile.length - 1];
  if (!claim || !lastPile) return fail('INVALID_PHASE', 'Нет объявления для проверки');

  const truthful = lastPile.cards.every((c) => c.rank === claim.rank);
  const takerId = truthful ? playerId : claim.playerId;
  const allCards = g.pile.flatMap((m) => m.cards);

  const reveal: RevealInfo = {
    seq: (g.lastReveal?.seq ?? 0) + 1,
    challengerId: playerId,
    placerId: claim.playerId,
    claim,
    cards: lastPile.cards.map((c) => ({ ...c })),
    truthful,
    takerId,
    pileSize: allCards.length,
  };

  g.hands[takerId] = [...(g.hands[takerId] ?? []), ...allCards];
  g.pile = [];
  g.roundRank = null;
  g.pendingClaim = null;
  g.lastReveal = reveal;
  g.turnSeq++;

  const events: GameEvent[] = [{ type: 'challenge', reveal }];
  if (truthful && (g.hands[claim.playerId]?.length ?? 0) === 0) {
    events.push(finish(g, claim.playerId, 'win', now));
    return events;
  }
  g.phase = 'lead';
  g.currentPlayerId = nextPlayer(g, takerId);
  return events;
}

/**
 * Игрок окончательно покинул партию. Его карты выбывают из игры.
 * Если его объявление ждало ответа — объявление аннулируется, стопка сбрасывается.
 */
export function removePlayer(g: GameState, playerId: string, now = Date.now()): GameEvent[] {
  if (g.phase === 'finished' || !g.order.includes(playerId) || g.out.includes(playerId)) return [];
  const events: GameEvent[] = [];
  const wasCurrent = g.currentPlayerId === playerId;
  const successor = nextPlayer(g, playerId);

  g.out.push(playerId);
  g.hands[playerId] = [];
  g.turnSeq++;

  const remaining = activePlayers(g);
  if (remaining.length < MIN_PLAYERS) {
    const winner = remaining[0];
    if (winner) events.push(finish(g, winner, 'forfeit', now));
    return events;
  }

  if (g.pendingClaim?.playerId === playerId) {
    const discarded = pileCount(g);
    g.pile = [];
    g.roundRank = null;
    g.pendingClaim = null;
    g.phase = 'lead';
    events.push({ type: 'claimVoided', playerId, discarded });
    // currentPlayerId — отвечающий, он и начинает новый круг.
  }
  if (wasCurrent) g.currentPlayerId = successor;
  return events;
}

/** Итоговая таблица: победитель первым, остальные по числу карт. */
export function standings(g: GameState): FinalStanding[] {
  const rows = g.order.map((id) => ({
    playerId: id,
    cardsLeft: g.hands[id]?.length ?? 0,
    out: g.out.includes(id),
    winner: g.winnerId === id,
  }));
  rows.sort((a, b) => {
    if (a.winner !== b.winner) return a.winner ? -1 : 1;
    if (a.out !== b.out) return a.out ? 1 : -1;
    return a.cardsLeft - b.cardsLeft;
  });
  return rows.map((r, i) => ({ playerId: r.playerId, place: i + 1, cardsLeft: r.cardsLeft }));
}

/** Инвариант: все 36 карт находятся в руках, стопке или выбыли вместе с ушедшими. */
export function totalCardsInPlay(g: GameState): number {
  return Object.values(g.hands).reduce((s, h) => s + h.length, 0) + pileCount(g);
}
