import { sortCards, type PublicGameState, type PublicPlayer, type RoomView } from '@vnv/shared';
import type { RoomRecord } from '../rooms/types';
import { pileCount, standings } from './engine';

/**
 * Собирает представление комнаты для конкретного игрока.
 * Принцип: whitelist. Копируем только разрешённые поля, никаких spread от внутренних объектов.
 */
export function buildRoomView(room: RoomRecord, viewerId: string, now = Date.now()): RoomView {
  const g = room.game;

  const players: PublicPlayer[] = room.players.map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    seat: p.seat,
    isOwner: p.id === room.ownerId,
    ready: p.ready,
    connected: p.connected,
    left: g ? g.out.includes(p.id) || !g.order.includes(p.id) : false,
    cardCount: g ? (g.hands[p.id]?.length ?? 0) : 0,
  }));

  let game: PublicGameState | null = null;
  if (g) {
    const current = g.currentPlayerId ? room.players.find((p) => p.id === g.currentPlayerId) : undefined;
    game = {
      phase: g.phase,
      currentPlayerId: g.currentPlayerId,
      roundRank: g.roundRank,
      pileCount: pileCount(g),
      pileMoves: g.pile.length,
      pendingClaim: g.pendingClaim ? { ...g.pendingClaim } : null,
      lastMove: g.lastMove ? { ...g.lastMove } : null,
      lastReveal: g.lastReveal
        ? { ...g.lastReveal, claim: { ...g.lastReveal.claim }, cards: g.lastReveal.cards.map((c) => ({ ...c })) }
        : null,
      turnSeq: g.turnSeq,
      winnerId: g.winnerId,
      standings: g.phase === 'finished' ? standings(g) : null,
      pausedFor: current && !current.connected && g.phase !== 'finished' ? current.id : null,
      finishReason: g.finishReason,
    };
  }

  const hand = g?.hands[viewerId] ?? [];

  return {
    code: room.code,
    status: room.status,
    ownerId: room.ownerId,
    you: { id: viewerId, hand: sortCards(hand).map((c) => ({ id: c.id, rank: c.rank, suit: c.suit })) },
    players,
    game,
    log: room.log.slice(-40).map((e) => ({ ...e })),
    serverTime: now,
  };
}
