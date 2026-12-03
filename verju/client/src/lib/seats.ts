import type { PublicPlayer } from '@vnv/shared';

export type SeatPos = 'bottom' | 'top' | 'left' | 'right' | 'top-left' | 'top-right';

const LAYOUTS: Record<number, SeatPos[]> = {
  1: ['top'],
  2: ['top-left', 'top-right'],
  3: ['left', 'top', 'right'],
};

/** Соперники по часовой стрелке, начиная со следующего после меня. */
export function arrangeSeats(players: PublicPlayer[], meId: string): { player: PublicPlayer; pos: SeatPos }[] {
  const sorted = [...players].sort((a, b) => a.seat - b.seat);
  const myIndex = sorted.findIndex((p) => p.id === meId);
  const others = myIndex === -1 ? sorted : [...sorted.slice(myIndex + 1), ...sorted.slice(0, myIndex)];
  const layout = LAYOUTS[others.length] ?? LAYOUTS[3]!;
  return others.map((player, i) => ({ player, pos: layout[i] ?? 'top' }));
}

export const SEAT_VECTOR: Record<SeatPos, { x: number; y: number }> = {
  bottom: { x: 0, y: 1 },
  top: { x: 0, y: -1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  'top-left': { x: -0.8, y: -0.8 },
  'top-right': { x: 0.8, y: -0.8 },
};
