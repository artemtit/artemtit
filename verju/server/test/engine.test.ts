import { describe, expect, it } from 'vitest';
import { DECK_SIZE, type Card, type Rank } from '@vnv/shared';
import { createDeck, deal, shuffle } from '../src/game/deck';
import * as engine from '../src/game/engine';
import { GameError } from '../src/game/errors';

/** Детерминированный «генератор»: всегда 0 → первый игрок ходит первым. */
const zero = (): number => 0;

function setup(n = 3): engine.GameState {
  const ids = ['a', 'b', 'c', 'd'].slice(0, n);
  return engine.startGame(ids, zero);
}

/** Подменяет руку игрока на конкретные карты (для детерминированных сценариев). */
function giveHand(g: engine.GameState, id: string, cards: Card[]): void {
  g.hands[id] = cards;
}

const card = (rank: Rank, suit: Card['suit'] = 'hearts'): Card => ({ id: `${rank}-${suit}`, rank, suit });

function expectError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(GameError);
    expect((e as GameError).code).toBe(code);
    return;
  }
  throw new Error(`ожидалась ошибка ${code}`);
}

describe('колода', () => {
  it('содержит 36 уникальных карт от шестёрки до туза', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(DECK_SIZE);
    expect(new Set(deck.map((c) => c.id)).size).toBe(DECK_SIZE);
    expect(new Set(deck.map((c) => c.rank))).toEqual(new Set(['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']));
  });

  it('тасовка сохраняет состав', () => {
    const deck = createDeck();
    const s = shuffle(deck);
    expect(s).toHaveLength(36);
    expect(new Set(s.map((c) => c.id))).toEqual(new Set(deck.map((c) => c.id)));
  });

  it.each([2, 3, 4])('раздача на %i игроков равная и полная', (n) => {
    const hands = deal(shuffle(createDeck()), n);
    expect(hands).toHaveLength(n);
    for (const h of hands) expect(h).toHaveLength(36 / n);
    expect(new Set(hands.flat().map((c) => c.id)).size).toBe(36);
  });
});

describe('старт партии', () => {
  it('раздаёт всем карты и выбирает первого игрока', () => {
    const g = setup(4);
    expect(Object.values(g.hands).map((h) => h.length)).toEqual([9, 9, 9, 9]);
    expect(g.currentPlayerId).toBe('a');
    expect(g.phase).toBe('lead');
    expect(engine.totalCardsInPlay(g)).toBe(36);
  });

  it('отклоняет 1 и 5 игроков', () => {
    expectError(() => engine.startGame(['a']), 'NOT_ENOUGH_PLAYERS');
    expectError(() => engine.startGame(['a', 'b', 'c', 'd', 'e']), 'NOT_ENOUGH_PLAYERS');
  });
});

describe('ход', () => {
  it('выкладывает карты, фиксирует достоинство и передаёт ответ следующему', () => {
    const g = setup(3);
    const ids = g.hands.a!.slice(0, 2).map((c) => c.id);
    engine.play(g, 'a', ids, 'Q');
    expect(g.hands.a).toHaveLength(10);
    expect(engine.pileCount(g)).toBe(2);
    expect(g.roundRank).toBe('Q');
    expect(g.pendingClaim).toEqual({ playerId: 'a', rank: 'Q', count: 2 });
    expect(g.phase).toBe('respond');
    expect(g.currentPlayerId).toBe('b');
  });

  it('запрещает ход не в свою очередь', () => {
    const g = setup(3);
    expectError(() => engine.play(g, 'b', [g.hands.b![0]!.id], 'Q'), 'NOT_YOUR_TURN');
  });

  it('запрещает чужие, повторяющиеся карты и неверное количество', () => {
    const g = setup(3);
    expectError(() => engine.play(g, 'a', [g.hands.b![0]!.id], 'Q'), 'INVALID_CARDS');
    const own = g.hands.a![0]!.id;
    expectError(() => engine.play(g, 'a', [own, own], 'Q'), 'INVALID_CARDS');
    expectError(() => engine.play(g, 'a', [], 'Q'), 'INVALID_CARDS');
    expectError(() => engine.play(g, 'a', g.hands.a!.slice(0, 5).map((c) => c.id), 'Q'), 'INVALID_CARDS');
  });

  it('в круге нельзя сменить объявленное достоинство', () => {
    const g = setup(3);
    engine.play(g, 'a', [g.hands.a![0]!.id], 'Q');
    engine.believe(g, 'b');
    expectError(() => engine.play(g, 'b', [g.hands.b![0]!.id], 'K'), 'INVALID_RANK');
    engine.play(g, 'b', [g.hands.b![0]!.id], 'Q');
    expect(g.currentPlayerId).toBe('c');
  });

  it('отвечающий не может выкладывать, не ответив', () => {
    const g = setup(3);
    engine.play(g, 'a', [g.hands.a![0]!.id], 'Q');
    expectError(() => engine.play(g, 'b', [g.hands.b![0]!.id], 'Q'), 'INVALID_PHASE');
  });

  it('ведущий не может нажать «верю»/«не верю»', () => {
    const g = setup(3);
    expectError(() => engine.believe(g, 'a'), 'INVALID_PHASE');
    expectError(() => engine.challenge(g, 'a'), 'INVALID_PHASE');
  });

  it('turnSeq растёт после каждого действия', () => {
    const g = setup(2);
    const s0 = g.turnSeq;
    engine.play(g, 'a', [g.hands.a![0]!.id], '9');
    engine.believe(g, 'b');
    expect(g.turnSeq).toBe(s0 + 2);
  });
});

describe('«НЕ ВЕРЮ»', () => {
  it('блеф: стопку забирает выложивший, ход переходит к следующему за ним', () => {
    const g = setup(3);
    giveHand(g, 'a', [card('6'), card('7'), card('8')]);
    giveHand(g, 'b', [card('9'), card('10')]);
    engine.play(g, 'a', ['6-hearts'], 'Q'); // ложь
    engine.believe(g, 'b');
    engine.play(g, 'b', ['9-hearts'], 'Q'); // ложь
    const events = engine.challenge(g, 'c');
    const ev = events[0];
    expect(ev?.type).toBe('challenge');
    if (ev?.type !== 'challenge') return;
    expect(ev.reveal.truthful).toBe(false);
    expect(ev.reveal.takerId).toBe('b');
    expect(ev.reveal.cards.map((c) => c.id)).toEqual(['9-hearts']); // открывается только последний ход
    expect(ev.reveal.pileSize).toBe(2);
    expect(g.hands.b!.map((c) => c.id).sort()).toEqual(['10-hearts', '6-hearts', '9-hearts'].sort());
    expect(engine.pileCount(g)).toBe(0);
    expect(g.roundRank).toBeNull();
    expect(g.currentPlayerId).toBe('c'); // следующий после забравшего (b)
    expect(g.phase).toBe('lead');
  });

  it('правда: стопку забирает усомнившийся, ход — следующему за ним', () => {
    const g = setup(3);
    giveHand(g, 'a', [card('Q', 'hearts'), card('Q', 'spades'), card('7')]);
    engine.play(g, 'a', ['Q-hearts', 'Q-spades'], 'Q');
    const before = g.hands.b!.length;
    const [ev] = engine.challenge(g, 'b');
    expect(ev?.type === 'challenge' && ev.reveal.truthful).toBe(true);
    expect(g.hands.b).toHaveLength(before + 2);
    expect(g.currentPlayerId).toBe('c');
  });

  it('частичный блеф (одна карта не та) считается ложью', () => {
    const g = setup(2);
    giveHand(g, 'a', [card('Q', 'hearts'), card('K'), card('7')]);
    engine.play(g, 'a', ['Q-hearts', 'K-hearts'], 'Q');
    const [ev] = engine.challenge(g, 'b');
    expect(ev?.type === 'challenge' && ev.reveal.truthful).toBe(false);
    expect(g.hands.a).toHaveLength(3);
  });

  it('оспаривать может только следующий игрок', () => {
    const g = setup(3);
    engine.play(g, 'a', [g.hands.a![0]!.id], 'Q');
    expectError(() => engine.challenge(g, 'c'), 'NOT_YOUR_TURN');
  });
});

describe('победа', () => {
  it('последний ход принят («верю») — игрок побеждает', () => {
    const g = setup(2);
    giveHand(g, 'a', [card('6')]);
    engine.play(g, 'a', ['6-hearts'], 'A'); // даже блеф, но поверили
    const events = engine.believe(g, 'b');
    expect(events.some((e) => e.type === 'win' && e.playerId === 'a')).toBe(true);
    expect(g.phase).toBe('finished');
    expect(g.winnerId).toBe('a');
    expect(engine.standings(g)[0]).toMatchObject({ playerId: 'a', place: 1, cardsLeft: 0 });
  });

  it('последний ход оспорен и был правдой — игрок побеждает', () => {
    const g = setup(3);
    giveHand(g, 'a', [card('A')]);
    engine.play(g, 'a', ['A-hearts'], 'A');
    engine.challenge(g, 'b');
    expect(g.winnerId).toBe('a');
    expect(g.phase).toBe('finished');
  });

  it('последний ход оспорен и был блефом — игрок забирает стопку и игра продолжается', () => {
    const g = setup(3);
    giveHand(g, 'a', [card('6')]);
    engine.play(g, 'a', ['6-hearts'], 'A');
    engine.challenge(g, 'b');
    expect(g.winnerId).toBeNull();
    expect(g.hands.a).toHaveLength(1);
    expect(g.currentPlayerId).toBe('b');
    expect(g.phase).toBe('lead');
  });

  it('после завершения действия запрещены', () => {
    const g = setup(2);
    giveHand(g, 'a', [card('6')]);
    engine.play(g, 'a', ['6-hearts'], '6');
    engine.believe(g, 'b');
    expectError(() => engine.play(g, 'b', [g.hands.b![0]!.id], '6'), 'INVALID_PHASE');
  });
});

describe('выход игрока', () => {
  it('выход ходящего передаёт ход дальше', () => {
    const g = setup(3);
    engine.removePlayer(g, 'a');
    expect(g.currentPlayerId).toBe('b');
    expect(g.phase).toBe('lead');
    expect(engine.nextPlayer(g, 'c')).toBe('b');
  });

  it('выход автора объявления аннулирует стопку', () => {
    const g = setup(3);
    engine.play(g, 'a', [g.hands.a![0]!.id], 'Q');
    const events = engine.removePlayer(g, 'a');
    expect(events[0]?.type).toBe('claimVoided');
    expect(engine.pileCount(g)).toBe(0);
    expect(g.currentPlayerId).toBe('b');
    expect(g.phase).toBe('lead');
  });

  it('если остался один игрок — он побеждает', () => {
    const g = setup(2);
    const events = engine.removePlayer(g, 'b');
    expect(events).toEqual([{ type: 'win', playerId: 'a', reason: 'forfeit' }]);
    expect(g.phase).toBe('finished');
  });
});

describe('полная партия случайными ходами', () => {
  it('сохраняет инварианты и завершается', () => {
    for (let run = 0; run < 30; run++) {
      const n = 2 + (run % 3);
      const ids = ['a', 'b', 'c', 'd'].slice(0, n);
      const g = engine.startGame(ids);
      let steps = 0;
      while (g.phase !== 'finished' && steps < 5000) {
        steps++;
        const me = g.currentPlayerId!;
        if (g.phase === 'respond') {
          if (Math.random() < 0.35) engine.challenge(g, me);
          else engine.believe(g, me);
        } else {
          const hand = g.hands[me]!;
          const count = 1 + Math.floor(Math.random() * Math.min(4, hand.length));
          const rank = g.roundRank ?? hand[0]!.rank;
          engine.play(g, me, hand.slice(0, count).map((c) => c.id), rank);
        }
        expect(engine.totalCardsInPlay(g)).toBe(36);
      }
      expect(g.phase).toBe('finished');
      expect(g.hands[g.winnerId!]).toHaveLength(0);
    }
  });
});
