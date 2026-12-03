import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Card } from '@vnv/shared';
import { createDeck } from '../src/game/deck';
import type { App } from '../src/app';
import { TestClient, sleep, startServer } from './helpers';

let app: App;
let url: string;
const clients: TestClient[] = [];

const client = (name: string): TestClient => {
  const c = new TestClient(url, name);
  clients.push(c);
  return c;
};

beforeEach(async () => {
  ({ app, url } = await startServer());
});

afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await app.close();
});

/** Комната из n игроков, все готовы. Возвращает клиентов (первый — владелец). */
async function lobby(n: number): Promise<TestClient[]> {
  const names = ['Аня', 'Борис', 'Вера', 'Глеб'];
  const owner = client(names[0]!);
  const { code } = await owner.create();
  const list = [owner];
  for (let i = 1; i < n; i++) {
    const c = client(names[i]!);
    await c.join(code);
    list.push(c);
  }
  for (const c of list) await c.ok('lobby:ready', { ready: true });
  await owner.waitFor((v) => v.players.length === n && v.players.every((p) => p.ready));
  return list;
}

async function startedGame(n: number): Promise<TestClient[]> {
  const list = await lobby(n);
  await list[0]!.ok('lobby:start', {});
  await Promise.all(list.map((c) => c.waitFor((v) => v.status === 'playing')));
  return list;
}

const byId = (list: TestClient[], id: string | null | undefined): TestClient => {
  const c = list.find((x) => x.me === id);
  if (!c) throw new Error('клиент не найден');
  return c;
};

const current = (list: TestClient[]): TestClient => byId(list, list[0]!.view?.game?.currentPlayerId);

async function settle(list: TestClient[], seq: number): Promise<void> {
  await Promise.all(list.map((c) => c.waitFor((v) => (v.game?.turnSeq ?? 0) >= seq)));
}

describe('комнаты', () => {
  it('создание комнаты: код, владелец, лобби', async () => {
    const a = client('Аня');
    const s = await a.create();
    expect(s.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(s.token.length).toBeGreaterThan(30);
    expect(a.view?.status).toBe('lobby');
    expect(a.view?.ownerId).toBe(s.playerId);
    expect(a.view?.players).toHaveLength(1);
  });

  it('подключение второго, третьего и четвёртого игрока синхронизируется у всех', async () => {
    const list = await lobby(4);
    for (const c of list) {
      const v = await c.waitFor((x) => x.players.length === 4);
      expect(v.players.map((p) => p.name)).toEqual(['Аня', 'Борис', 'Вера', 'Глеб']);
      expect(new Set(v.players.map((p) => p.seat))).toEqual(new Set([0, 1, 2, 3]));
    }
  });

  it('вход по ссылке-приглашению: код в любом регистре и с мусором', async () => {
    const a = client('Аня');
    const { code } = await a.create();
    const b = client('Борис');
    await b.connected();
    const check = await b.ok('room:check', { code: code.toLowerCase() });
    expect(check).toMatchObject({ exists: true, joinable: true, playerCount: 1 });
    const s = await b.ok('room:join', { code: `${code.slice(0, 3)}-${code.slice(3).toLowerCase()}`, name: 'Борис', avatar: 'owl' });
    expect(s.code).toBe(code);
  });

  it('некорректный и несуществующий код', async () => {
    const a = client('Аня');
    await a.connected();
    const bad = await a.request('room:join', { code: '12', name: 'Аня', avatar: 'fox' });
    expect(!bad.ok && bad.error.code).toBe('BAD_REQUEST');
    const missing = await a.request('room:join', { code: 'ABCDEF', name: 'Аня', avatar: 'fox' });
    expect(!missing.ok && missing.error.code).toBe('ROOM_NOT_FOUND');
    const check = await a.ok('room:check', { code: 'ABCDEF' });
    expect(check.exists).toBe(false);
  });

  it('невалидные данные профиля отклоняются', async () => {
    const a = client('Аня');
    await a.connected();
    const r1 = await a.request('room:create', { name: '   ', avatar: 'fox' });
    expect(!r1.ok && r1.error.code).toBe('BAD_REQUEST');
    const r2 = await a.request('room:create', { name: 'Аня', avatar: 'dragon' as never });
    expect(!r2.ok && r2.error.code).toBe('BAD_REQUEST');
  });

  it('пятый игрок не может войти в полную комнату', async () => {
    const list = await lobby(4);
    const e = client('Дима');
    await e.connected();
    const r = await e.request('room:join', { code: list[0]!.session!.code, name: 'Дима', avatar: 'cat' });
    expect(!r.ok && r.error.code).toBe('ROOM_FULL');
  });

  it('повторный вход с тем же токеном не создаёт дубль', async () => {
    const [a, b] = await lobby(2);
    const again = client('Борис');
    await again.connected();
    const s = await again.ok('room:join', { code: b!.session!.code, name: 'Борис', avatar: 'bear', token: b!.session!.token });
    expect(s.playerId).toBe(b!.me);
    const v = await a!.waitFor((x) => x.players.length === 2);
    expect(v.players).toHaveLength(2);
  });

  it('одинаковые имена получают номер', async () => {
    const a = client('Саша');
    const { code } = await a.create();
    const b = client('Саша');
    await b.join(code);
    const v = await a.waitFor((x) => x.players.length === 2);
    expect(v.players.map((p) => p.name)).toEqual(['Саша', 'Саша 2']);
  });
});

describe('лобби', () => {
  it('старт: только владелец, только когда все готовы и игроков ≥ 2', async () => {
    const a = client('Аня');
    const { code } = await a.create();
    await a.ok('lobby:ready', { ready: true });
    const r0 = await a.request('lobby:start', {});
    expect(!r0.ok && r0.error.code).toBe('NOT_ENOUGH_PLAYERS');

    const b = client('Борис');
    await b.join(code);
    const r1 = await a.request('lobby:start', {});
    expect(!r1.ok && r1.error.code).toBe('PLAYERS_NOT_READY');

    await b.ok('lobby:ready', { ready: true });
    const r2 = await b.request('lobby:start', {});
    expect(!r2.ok && r2.error.code).toBe('NOT_OWNER');

    await a.ok('lobby:start', {});
    await b.waitFor((v) => v.status === 'playing');
  });

  it('владелец исключает участника, тот получает уведомление', async () => {
    const [a, b, c] = await lobby(3);
    await a!.ok('lobby:kick', { playerId: b!.me });
    await a!.waitFor((v) => v.players.length === 2);
    await c!.waitFor((v) => v.players.length === 2);
    await sleep(50);
    expect(b!.kicked).toBe(true);
    const r = await b!.request('lobby:ready', { ready: false });
    expect(!r.ok && r.error.code).toBe('NOT_IN_ROOM');
    // токен исключённого больше не действует
    const res = await b!.request('room:resume', { code: b!.session!.code, token: b!.session!.token });
    expect(!res.ok && res.error.code).toBe('INVALID_TOKEN');
  });

  it('не-владелец не может исключать', async () => {
    const [a, b] = await lobby(2);
    const r = await b!.request('lobby:kick', { playerId: a!.me });
    expect(!r.ok && r.error.code).toBe('NOT_OWNER');
  });

  it('выход владельца из лобби назначает нового владельца', async () => {
    const [a, b, c] = await lobby(3);
    await a!.ok('room:leave', {});
    const v = await b!.waitFor((x) => x.players.length === 2);
    expect(v.ownerId).toBe(b!.me);
    await c!.waitFor((x) => x.ownerId === b!.me);
  });

  it('смена имени и аватара до начала игры видна всем', async () => {
    const [a, b] = await lobby(2);
    await b!.ok('lobby:profile', { name: 'Боря', avatar: 'unicorn' });
    const v = await a!.waitFor((x) => x.players.some((p) => p.name === 'Боря'));
    expect(v.players.find((p) => p.id === b!.me)?.avatar).toBe('unicorn');
  });

  it('в начатую игру войти нельзя', async () => {
    const list = await startedGame(2);
    const late = client('Опоздавший');
    await late.connected();
    const check = await late.ok('room:check', { code: list[0]!.session!.code });
    expect(check.joinable).toBe(false);
    const r = await late.request('room:join', { code: list[0]!.session!.code, name: 'Опоздавший', avatar: 'cat' });
    expect(!r.ok && r.error.code).toBe('GAME_IN_PROGRESS');
  });
});

describe('игра', () => {
  it('раздача: у каждого 9 карт, все 36 уникальны, чужие карты не видны', async () => {
    const list = await startedGame(4);
    const all: Card[] = [];
    for (const c of list) {
      const v = await c.waitFor((x) => x.you.hand.length === 9);
      all.push(...v.you.hand);
      expect(v.players.every((p) => p.cardCount === 9)).toBe(true);
    }
    expect(new Set(all.map((c) => c.id)).size).toBe(36);

    // Ни один клиент не получил ни одного id чужой карты.
    for (const c of list) {
      const own = new Set(c.view!.you.hand.map((x) => x.id));
      const foreign = all.filter((x) => !own.has(x.id)).map((x) => `"${x.id}"`);
      for (const msg of c.rawInbox) for (const id of foreign) expect(msg.includes(id)).toBe(false);
    }
  });

  it('ход синхронизируется у всех, неактивный игрок ходить не может', async () => {
    const list = await startedGame(4);
    const actor = current(list);
    const other = list.find((c) => c !== actor)!;
    const wrong = await other.play([other.view!.you.hand[0]!.id], 'Q');
    expect(!wrong.ok && wrong.error.code).toBe('NOT_YOUR_TURN');

    const seq = actor.turnSeq;
    const cards = actor.view!.you.hand.slice(0, 2);
    const r = await actor.play(cards.map((c) => c.id), 'Q');
    expect(r.ok).toBe(true);
    await settle(list, seq + 1);

    const games = list.map((c) => c.view!.game);
    for (const g of games) expect(g).toEqual(games[0]);
    expect(games[0]).toMatchObject({ pileCount: 2, phase: 'respond', pendingClaim: { playerId: actor.me, rank: 'Q', count: 2 } });
    // карты стопки не утекли никому, кроме выложившего
    for (const c of list.filter((x) => x !== actor)) {
      for (const card of cards) expect(c.rawInbox.some((m) => m.includes(`"${card.id}"`))).toBe(false);
    }
    expect(list.find((c) => c.me === actor.me)!.view!.you.hand).toHaveLength(7);
  });

  it('«не верю» раскрывает карты у всех и отдаёт стопку нужному игроку', async () => {
    const list = await startedGame(3);
    const actor = current(list);
    const room = app.manager.getRoom(actor.session!.code)!;
    const hand = actor.view!.you.hand;
    // ищем заведомый блеф: объявляем достоинство, которого среди выложенной карты нет
    const lie = hand[0]!;
    const claimRank = lie.rank === 'A' ? 'K' : 'A';
    let seq = actor.turnSeq;
    await actor.play([lie.id], claimRank);
    await settle(list, seq + 1);

    const responderId = list[0]!.view!.game!.currentPlayerId!;
    const responder = byId(list, responderId);
    const responderCount = responder.view!.you.hand.length;
    seq = responder.turnSeq;
    const r = await responder.challenge();
    expect(r.ok).toBe(true);
    await settle(list, seq + 1);

    for (const c of list) {
      const g = c.view!.game!;
      expect(g.lastReveal).toMatchObject({ truthful: false, takerId: actor.me, challengerId: responderId, pileSize: 1 });
      expect(g.lastReveal!.cards.map((x) => x.id)).toEqual([lie.id]);
      expect(g.pileCount).toBe(0);
      expect(g.currentPlayerId).toBe(room.game!.order[(room.game!.order.indexOf(actor.me) + 1) % 3]);
    }
    expect(actor.view!.you.hand.some((x) => x.id === lie.id)).toBe(true);
    expect(responder.view!.you.hand).toHaveLength(responderCount);
  });

  it('правдивое объявление: стопку забирает усомнившийся', async () => {
    const list = await startedGame(2);
    const actor = current(list);
    const card = actor.view!.you.hand[0]!;
    let seq = actor.turnSeq;
    await actor.play([card.id], card.rank);
    await settle(list, seq + 1);
    const responder = list.find((c) => c !== actor)!;
    const before = responder.view!.you.hand.length;
    seq = responder.turnSeq;
    await responder.challenge();
    await settle(list, seq + 1);
    expect(responder.view!.you.hand).toHaveLength(before + 1);
    expect(responder.view!.game!.lastReveal!.truthful).toBe(true);
    expect(responder.view!.you.hand.some((x) => x.id === card.id)).toBe(true);
  });

  it('победа: последний ход принят — партия завершается у всех', async () => {
    const list = await startedGame(2);
    const actor = current(list);
    const responder = list.find((c) => c !== actor)!;
    const room = app.manager.getRoom(actor.session!.code)!;
    // оставляем игроку одну карту (сценарий конца партии)
    const g = room.game!;
    const keep = g.hands[actor.me]!.slice(0, 1);
    g.hands[responder.me]!.push(...g.hands[actor.me]!.slice(1));
    g.hands[actor.me] = keep;
    let seq = actor.turnSeq;
    await actor.play([keep[0]!.id], keep[0]!.rank === '6' ? '7' : '6'); // блеф
    await settle(list, seq + 1);
    seq = responder.turnSeq;
    await responder.believe();
    for (const c of list) await c.waitFor((v) => v.status === 'finished');
    for (const c of list) {
      expect(c.view!.game!.winnerId).toBe(actor.me);
      expect(c.view!.game!.standings![0]).toMatchObject({ playerId: actor.me, place: 1 });
    }
    // после завершения ходы запрещены
    const r = await responder.play([responder.view!.you.hand[0]!.id], '6');
    expect(r.ok).toBe(false);

    // новая партия — только владелец
    const owner = list.find((c) => c.view!.ownerId === c.me)!;
    const notOwner = list.find((c) => c !== owner)!;
    const bad = await notOwner.request('room:restart', {});
    expect(!bad.ok && bad.error.code).toBe('NOT_OWNER');
    await owner.ok('room:restart', {});
    for (const c of list) {
      const v = await c.waitFor((x) => x.status === 'lobby');
      expect(v.game).toBeNull();
      expect(v.players.every((p) => !p.ready)).toBe(true);
    }
  });

  it('последний ход оспорен и правдив — игрок побеждает', async () => {
    const list = await startedGame(2);
    const actor = current(list);
    const responder = list.find((c) => c !== actor)!;
    const g = app.manager.getRoom(actor.session!.code)!.game!;
    const keep = g.hands[actor.me]!.slice(0, 1);
    g.hands[responder.me]!.push(...g.hands[actor.me]!.slice(1));
    g.hands[actor.me] = keep;
    const seq = actor.turnSeq;
    await actor.play([keep[0]!.id], keep[0]!.rank);
    await settle(list, seq + 1);
    await responder.challenge();
    const v = await responder.waitFor((x) => x.status === 'finished');
    expect(v.game!.winnerId).toBe(actor.me);
    expect(v.you.hand).toHaveLength(36); // 35 + забранная карта
  });
});

describe('конкурентность и повторы', () => {
  it('повтор одного и того же действия применяется один раз', async () => {
    const list = await startedGame(2);
    const actor = current(list);
    const card = actor.view!.you.hand[0]!;
    const seq = actor.turnSeq;
    const [r1, r2] = await Promise.all([actor.play([card.id], 'Q', 'same-action-id-1'), actor.play([card.id], 'Q', 'same-action-id-1')]);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true); // идемпотентно
    await settle(list, seq + 1);
    await sleep(50);
    expect(actor.view!.game!.pileCount).toBe(1);
    expect(actor.view!.game!.turnSeq).toBe(seq + 1);
  });

  it('одновременные конфликтующие действия: проходит только одно', async () => {
    const list = await startedGame(2);
    const actor = current(list);
    let seq = actor.turnSeq;
    await actor.play([actor.view!.you.hand[0]!.id], 'Q');
    await settle(list, seq + 1);
    const responder = list.find((c) => c !== actor)!;
    seq = responder.turnSeq;
    const results = await Promise.all([responder.challenge(), responder.believe(), responder.challenge()]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    for (const r of results.filter((x) => !x.ok)) {
      expect(['STALE_ACTION', 'INVALID_PHASE']).toContain(!r.ok && r.error.code);
    }
  });

  it('устаревший turnSeq отклоняется', async () => {
    const list = await startedGame(2);
    const actor = current(list);
    const r = await actor.request('game:play', {
      actionId: 'stale-action-0001',
      turnSeq: actor.turnSeq + 5,
      cardIds: [actor.view!.you.hand[0]!.id],
      rank: 'Q',
    });
    expect(!r.ok && r.error.code).toBe('STALE_ACTION');
  });

  it('чужой id карты и подделанные карты отклоняются', async () => {
    const list = await startedGame(2);
    const actor = current(list);
    const mine = new Set(actor.view!.you.hand.map((c) => c.id));
    const foreign = createDeck().find((c) => !mine.has(c.id))!;
    const r = await actor.play([foreign.id], 'A');
    expect(!r.ok && r.error.code).toBe('INVALID_CARDS');
  });

  it('rate-limit защищает от спама', async () => {
    const a = client('Аня');
    await a.connected();
    const results = await Promise.all(Array.from({ length: 60 }, () => a.request('room:check', { code: 'ABCDEF' })));
    expect(results.some((r) => !r.ok && r.error.code === 'RATE_LIMITED')).toBe(true);
  });
});

describe('отключения и восстановление', () => {
  it('отключение активного игрока: статус и пауза видны всем, после возврата всё сохраняется', async () => {
    const list = await startedGame(3);
    const actor = current(list);
    const others = list.filter((c) => c !== actor);
    const handBefore = actor.view!.you.hand.map((c) => c.id);
    const session = actor.session!;
    actor.close();

    for (const c of others) {
      const v = await c.waitFor((x) => x.players.some((p) => p.id === session.playerId && !p.connected));
      expect(v.game!.pausedFor).toBe(session.playerId);
    }

    const back = client('Вернувшийся');
    await back.connected();
    const s = await back.ok('room:resume', { code: session.code, token: session.token });
    expect(s.playerId).toBe(session.playerId);
    const v = await back.waitFor((x) => x.you.hand.length === handBefore.length);
    expect(v.you.hand.map((c) => c.id)).toEqual(handBefore);
    expect(v.game!.currentPlayerId).toBe(session.playerId);
    for (const c of others) {
      const ov = await c.waitFor((x) => x.players.every((p) => p.connected));
      expect(ov.game!.pausedFor).toBeNull();
    }
  });

  it('неверный токен не даёт войти', async () => {
    const [a] = await lobby(2);
    const x = client('Хакер');
    await x.connected();
    const r = await x.request('room:resume', { code: a!.session!.code, token: 'x'.repeat(43) });
    expect(!r.ok && r.error.code).toBe('INVALID_TOKEN');
  });

  it('вход с другого устройства вытесняет старую вкладку', async () => {
    const [a] = await lobby(2);
    const second = client('Аня-телефон');
    await second.connected();
    await second.ok('room:resume', { code: a!.session!.code, token: a!.session!.token });
    await sleep(100);
    expect(a!.replaced).toBe(true);
    expect(second.view?.players.find((p) => p.id === a!.me)?.connected).toBe(true);
  });

  it('выход из идущей партии: ход переходит, при одном оставшемся — победа', async () => {
    const list = await startedGame(2);
    const [a, b] = list;
    await a!.ok('room:leave', {});
    const v = await b!.waitFor((x) => x.status === 'finished');
    expect(v.game!.winnerId).toBe(b!.me);
    expect(v.game!.finishReason).toBe('forfeit');
  });

  it('в лобби отключившийся игрок освобождает место по таймауту', async () => {
    await app.close();
    ({ app, url } = await startServer({ lobbyDisconnectTimeoutMs: 100 }));
    const [a, b] = await lobby(2);
    b!.close();
    await a!.waitFor((v) => v.players.some((p) => !p.connected));
    await sleep(150);
    app.manager.sweep();
    const v = await a!.waitFor((x) => x.players.length === 1);
    expect(v.players[0]!.id).toBe(a!.me);
  });
});

describe('перезапуск сервера', () => {
  it('комнаты и карты переживают перезапуск, игрок возвращается по токену', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vnv-'));
    try {
      await app.close();
      ({ app, url } = await startServer({ dataDir: dir }));
      const list = await startedGame(2);
      const a = list[0]!;
      const hand = a.view!.you.hand.map((c) => c.id);
      const session = a.session!;
      for (const c of clients.splice(0)) c.close();
      await app.close();

      ({ app, url } = await startServer({ dataDir: dir }));
      const back = client('Аня');
      await back.connected();
      await back.ok('room:resume', { code: session.code, token: session.token });
      const v = await back.waitFor((x) => x.status === 'playing');
      expect(v.you.hand.map((c) => c.id)).toEqual(hand);
      expect(v.players.find((p) => p.id !== session.playerId)?.connected).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
