import type { BoonSpec } from "./boons.ts";
import type { ItemId } from "./items.ts";
import { withA } from "./traits.ts";

export const EMBLEM = { health: 10 } as const;

export function charm(gives: ItemId, name: string, trait: string, quip: string): BoonSpec {
  return {
    name,
    sort: "charm",
    gives,
    text: `An emblem for one figure to hold, with +${EMBLEM.health}% health: it is ${withA(trait)} as well, and counts as one more ${trait}.`,
    short: `Gives an emblem: +${EMBLEM.health}% health, ${withA(trait)} too.`,
    n: {},
    quip,
  };
}
