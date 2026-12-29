import type { YardWay } from "@sequoia-leaf/core";

import { deckAt } from "./content/projects.ts";
import { hasProjectKey } from "./projects.ts";
import type { Yard } from "./yard.ts";



/** A yard's site as told: null for the home, else a whole number. */
const isSite = (v: unknown): v is number | null =>
  v === null || (Number.isSafeInteger(v) && typeof v === "number" && v >= 0);

/** The roads between a player's yards as told or kept, read: each of two yards and a whole length; none if absent, or any does not read. */
function betweenRead(v: unknown): YardWay[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const read = v.map((w: unknown): YardWay | null => {
    if (!isRecord(w) || !isSite(w.a) || !isSite(w.b) || w.a === w.b) return null;
    const { length } = w;
    return typeof length === "number" && Number.isSafeInteger(length) && length > 0 ? { a: w.a, b: w.b, length } : null;
  });
  return read.every((w): w is YardWay => w !== null) ? read : null;
}

/** The road's length between the player's yards of sites `a` and `b` (null the home), either way, as Leaf told it; null where it told none. */
export function wayBetween(home: Yard, a: number | null, b: number | null): number | null {
  // A freight hoist joins a completed deck to its home only. Neither end needs a road on the map.
  const deck = deckAt(a ?? b);
  if (deck && (a === null || b === null) && hasProjectKey(home, deck.key)) return deck.distance;
  const between = home.towns.between ?? [];
  for (let k = 0; k < between.length; k++) {
    const w = between[k];
    if (w !== undefined && ((w.a === a && w.b === b) || (w.a === b && w.b === a))) return w.length;
  }
  return null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
export function townsRead(v: unknown) {
  const between = isRecord(v) && betweenRead(v.between);
  return between ? { between } : {};
}
