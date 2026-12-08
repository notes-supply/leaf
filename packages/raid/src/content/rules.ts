import { shuffled, type Stream } from "@sequoia-leaf/core";

import { COLS, SEATS } from "../hex.ts";
import { FIGHT } from "./rooms.ts";
import { type RuleId, WILDS } from "./wilds.ts";

export interface FightRules {
  readonly closed: readonly number[];
  readonly closedToSit: readonly number[];
  readonly reach: number;
  readonly dusk: number;
  readonly alone: number;
  readonly wanes: number;
  readonly wane: number;
  readonly rises: number;
  readonly risesMost: number;
}
export const PLAIN_RULES: FightRules = {
  closed: [],
  closedToSit: [],
  reach: Number.POSITIVE_INFINITY,
  dusk: FIGHT.dusk,
  alone: 0,
  wanes: Number.POSITIVE_INFINITY,
  wane: 0,
  rises: 0,
  risesMost: 0,
};

const together = (a: readonly number[], b: readonly number[]): number[] =>
  [...new Set([...a, ...b])].toSorted((x, y) => x - y);
export const bind = (a: FightRules, b: FightRules): FightRules => ({
  closed: together(a.closed, b.closed),
  closedToSit: together(a.closedToSit, b.closedToSit),
  reach: Math.min(a.reach, b.reach),
  dusk: Math.min(a.dusk, b.dusk),
  alone: a.alone + b.alone,
  wanes: Math.min(a.wanes, b.wanes),
  wane: Math.max(a.wane, b.wane),
  rises: Math.max(a.rises, b.rises),
  risesMost: Math.max(a.risesMost, b.risesMost),
});
export const ruled = (set: Partial<FightRules> = {}): FightRules => ({ ...PLAIN_RULES, ...set });
export function apart(r: FightRules): Partial<FightRules> {
  const set: { -readonly [K in keyof FightRules]?: FightRules[K] } = {};
  if (r.closed.length > 0) set.closed = r.closed.slice();
  if (r.closedToSit.length > 0) set.closedToSit = r.closedToSit.slice();
  if (r.reach !== PLAIN_RULES.reach) set.reach = r.reach;
  if (r.dusk !== PLAIN_RULES.dusk) set.dusk = r.dusk;
  if (r.alone !== PLAIN_RULES.alone) set.alone = r.alone;
  if (r.wanes !== PLAIN_RULES.wanes) set.wanes = r.wanes;
  if (r.wane !== PLAIN_RULES.wane) set.wane = r.wane;
  if (r.rises !== PLAIN_RULES.rises) set.rises = r.rises;
  if (r.risesMost !== PLAIN_RULES.risesMost) set.risesMost = r.risesMost;
  return set;
}
export const shut = (r: Pick<FightRules, "closed" | "closedToSit">): ReadonlySet<number> =>
  new Set([...r.closed, ...r.closedToSit]);

export interface RuleRow {
  readonly name: string;
  readonly text: string;
  readonly draws: (rng: Stream) => number[];
  readonly sets: (drawn: readonly number[]) => Partial<FightRules>;
}

const ALL_SEATS = Array.from({ length: SEATS }, (_, seat) => seat);
const none = (): number[] => [];

export const ROOM_RULES: Readonly<Record<RuleId, RuleRow>> = {
  stumps: {
    name: "Stumps",
    text: `${WILDS.stumps} hexes on each side are stumps: nobody stands on them or walks through them. New ones every room.`,
    draws: (rng) =>
      shuffled(rng, ALL_SEATS)
        .slice(0, WILDS.stumps)
        .toSorted((a, b) => a - b),
    sets: (drawn) => ({ closed: drawn.slice() }),
  },
  narrow: {
    name: "Narrow Table",
    text: "The 2 outside columns are closed. The board is 5 across.",
    draws: none,
    sets: () => ({ closed: ALL_SEATS.filter((s) => WILDS.narrow.some((col) => col === s % COLS)) }),
  },
  long: {
    name: "Long Table",
    text: "Both front rows are empty at the start. The parties begin 2 hexes further apart.",
    draws: none,
    sets: () => ({ closedToSit: ALL_SEATS.filter((s) => s < COLS) }),
  },
  fog: {
    name: "Fog",
    text: `No attack reaches further than ${WILDS.fog} hexes.`,
    draws: none,
    sets: () => ({ reach: WILDS.fog }),
  },
  dusk: {
    name: "Early Dusk",
    text: `Dusk falls after ${WILDS.dusk} seconds, not ${FIGHT.dusk}.`,
    draws: none,
    sets: () => ({ dusk: WILDS.dusk }),
  },
  elbow: {
    name: "Elbow Room",
    text: `A figure that starts with no friend touching it has ${WILDS.elbow}% more attack.`,
    draws: none,
    sets: () => ({ alone: WILDS.elbow }),
  },
};
