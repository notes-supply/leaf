import type { Ctx, YardWay } from "@sequoia-leaf/core";

import { deckAt } from "./content/projects.ts";
import { TOWN_BUILDS } from "./content/towns.ts";
import { first, ORDER, ringSize, type Route, shift } from "./kinds/rings.ts";
import { arrivalOf, deliver } from "./orders.ts";
import { hasProjectKey } from "./projects.ts";
import { type Item, itemName, itemNamed, loadHolds } from "./tables.ts";
import { earn, type Yard } from "./yard.ts";

export interface Towns {
  readonly names: readonly string[];
  readonly ways: readonly (number | null)[];
  readonly builds?: readonly (readonly Item[])[];
  readonly between?: readonly YardWay[];
}
/** A yard told nothing of the towns: on no site, or not opened by Leaf since it was read. */
export const NO_TOWNS: Towns = { names: [], ways: [] };
const NAME_MOST = 40;
/** The routes to towns a player may have at once. */
export const TOWN_ROUTES = 8;

/** The goods towns build with as Leaf says them, by name, read: those that are no thing, and loads, let go, each town's at most once. */
function buildsFrom(v: unknown): Item[][] {
  if (!Array.isArray(v)) return [];
  return v.map((names: unknown) => {
    if (!Array.isArray(names)) return [];
    const things: Item[] = [];
    for (const name of names) {
      const k = typeof name === "string" ? itemNamed(name) : null;
      // A load is never a good a town builds with: it sells as what it holds (`townSells`).
      if (k !== null && k !== undefined && loadHolds(k) === null && !things.includes(k)) things.push(k);
    }
    return things;
  });
}

/** What Leaf tells the yard as it opens it (`advance`): the towns as it says them, else as the yard was told before. */
export function townsFrom(y: Yard, ctx: Ctx): Towns {
  const w = ctx.world;
  if (w === undefined) return y.towns;
  const builds = buildsFrom(w.builds);
  const between = betweenRead(w.between);
  return {
    names: w.names,
    ways: w.ways,
    ...(builds.some((b) => b.length > 0) ? { builds } : {}),
    ...(between ? { between } : {}),
  };
}

/** The goods a town of kind `kind` builds with, by name (`TOWN_BUILDS`), as Leaf tells a yard them; none for a kind with none. */
export const buildsOfKind = (kind: string): readonly string[] => TOWN_BUILDS.builds[kind] ?? [];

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

/** The towns as kept and as a page is shown them (`Keep.towns`): the roads between the player's yards only where it was told any. */
export const townsKept = (t: Towns): Record<string, unknown> => ({
  names: t.names,
  ways: t.ways,
  ...(t.builds !== undefined && t.builds.length > 0 ? { builds: t.builds.map((b) => b.map(itemName)) } : {}),
  ...(t.between === undefined ? {} : { between: t.between }),
});

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** The towns as kept or shown, read back; none for anything else. */
export function townsRead(v: unknown): Towns {
  if (!isRecord(v)) return NO_TOWNS;
  const { names, ways } = v;
  const between = betweenRead(v.between);
  if (!Array.isArray(names) || !Array.isArray(ways) || names.length !== ways.length) return NO_TOWNS;
  const named = names.every((n): n is string => typeof n === "string" && n.length <= NAME_MOST);
  const measured = ways.every((w): w is number | null => w === null || (Number.isSafeInteger(w) && w > 0));
  if (!named || !measured) return NO_TOWNS;
  const builds = buildsFrom(v.builds);
  return {
    names,
    ways,
    ...(builds.some((b) => b.length > 0) ? { builds } : {}),
    ...(between ? { between } : {}),
  };
}

/** The road's length from the home's gate to town `town`, as Leaf told it; null where it told none. */
export const wayTo = (home: Yard, town: number): number | null => home.towns.ways[town] ?? null;

/** What a town pays for one of thing `k` it is not asking for, at `tier`: half what the depot pays; for a load, that for each it holds (`ItemInfo.holds`). */
export function townSells(k: number, tier: number): number {
  const holds = loadHolds(k);
  return holds === null ? Math.floor(arrivalOf(k, tier) / 2) : holds.n * Math.floor(arrivalOf(holds.thing, tier) / 2);
}

/** Whether town `town` builds with thing `k`, as Leaf told the yard. */
export function townBuilds(home: Yard, town: number, k: number): boolean {
  const b = home.towns.builds?.[town];
  if (b === undefined) return false;
  for (let i = 0; i < b.length; i++) if (b[i] === k) return true;
  return false;
}

/** Cart `c` of a town's route reaches the square: if its load was taken first of those aboard, the town takes all of it, in order. */
export function atTown(home: Yard, r: Route, c: number): void {
  const town = r.town;
  if (town === null || ringSize(r, ORDER) === 0 || first(r, ORDER) !== c) return;
  while (ringSize(r, 1 + c) > 0) {
    const k = shift(r, 1 + c);
    const builds = townBuilds(home, town, k);
    if (builds) deliver(home, k, 1);
    const coins = builds ? arrivalOf(k, home.open.tier) * (TOWN_BUILDS.pays - 1) : townSells(k, home.open.tier);
    earn(home, coins);
    home.sold += coins;
  }
  shift(r, ORDER);
}
