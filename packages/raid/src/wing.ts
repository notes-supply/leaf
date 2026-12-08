import { type RuleId, WILDS } from "./content/wilds.ts";
import { distance, seatCell, SEATS } from "./hex.ts";
import type { Placed } from "./party.ts";

export interface Wing {
  rule: RuleId;
  at: number;
  stumps: number[];
}

export const wingOf = (room: number): number => Math.floor(room / WILDS.wing);
export const wingEnd = (room: number): number => (wingOf(room) + 1) * WILDS.wing - 1;

const ALL_SEATS = Array.from({ length: SEATS }, (_, seat) => seat);

export function nearestOpen(seat: number, closed: ReadonlySet<number>, free: (seat: number) => boolean): number {
  let best = -1;
  let bestAway = Infinity;
  for (const s of ALL_SEATS) {
    if (closed.has(s) || !free(s)) continue;
    const away = distance(seatCell(0, seat), seatCell(0, s));
    if (away < bestAway) {
      best = s;
      bestAway = away;
    }
  }
  return best;
}

export function seatOpen(figures: readonly Placed[], closed: ReadonlySet<number>): Placed[] {
  const taken = new Set(figures.flatMap((p) => (closed.has(p.seat) ? [] : [p.seat])));
  return figures.map((p) => {
    if (!closed.has(p.seat)) return p;
    const to = nearestOpen(p.seat, closed, (s) => !taken.has(s));
    if (to < 0) return p;
    taken.add(to);
    return { ...p, seat: to };
  });
}
