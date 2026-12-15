/**
 * Carts travel under the order last told by Leaf. Any combination of the listed goods fills one cart.
 * Early yards may also offer the depot's spare goods. Orders saved before the change finish their
 * elapsed ticks with the old per-good limits. Leaf then tells them the shared number remaining.
 * Goods beyond the order sell as before, including the last order's goods still on the road.
 */
import type { Ctx, WorldOrder, YardWay } from "@sequoia-leaf/core";

import { deckAt } from "./content/projects.ts";
import { TOWN_BUILDS, TOWN_ORDERS } from "./content/towns.ts";
import { tally, untally } from "./counted.ts";
import { first, ORDER, ringSize, type Route, shift } from "./kinds/rings.ts";
import { arrivalOf, deliver } from "./orders.ts";
import { hasProjectKey } from "./projects.ts";
import { ALL_ITEMS, type Item, item, itemName, itemNamed, loadHolds, LOADING } from "./tables.ts";
import { supply } from "./town-help.ts";
import { type Counts, counts, earn, type Yard } from "./yard.ts";

/** A town's order as a yard is told it: its number, how many of each thing it wants, the most this member may give of each, and the goods of the order before it. */
export interface TownOrder {
  readonly n: number;
  readonly want: Counts;
  readonly cap: Counts;
  /** Across all choices, including your own gifts. Absent on an earlier save. */
  readonly limit?: number;
  readonly last: readonly Item[];
}
/**
 * What Leaf tells a yard of the world's towns, by each town's place: its name, the road's length from the home's gate to
 * it in tiles (null where no road joins them), its order (null for none), and the goods it builds with (none told: none);
 * and the roads between the player's own yards (`YardWay`: two sites, null the home, and the road's length between
 * their gates), one for each two a road joins, absent where it told none.
 */
export interface Towns {
  readonly names: readonly string[];
  readonly ways: readonly (number | null)[];
  readonly orders: readonly (TownOrder | null)[];
  readonly builds?: readonly (readonly Item[])[];
  readonly between?: readonly YardWay[];
}
/** What the player has given a town's order: the town, the order's number, how many of each thing. */
export interface Gift {
  readonly town: number;
  readonly n: number;
  readonly gave: Counts;
  /** Cache for a dock unloading a whole cart. Rebuilt from the saved counts. */
  total?: number;
}
/** How many of each thing the yard has sold to a town's building, for ever (`build`). */
export interface Built {
  readonly town: number;
  readonly sold: Counts;
}
/** A yard told nothing of the towns: on no site, or not opened by Leaf since it was read. */
export const NO_TOWNS: Towns = { names: [], ways: [], orders: [] };
/** The longest name a page is told of, and the most of a thing an order wants. */
const NAME_MOST = 40;
const WANT_MOST = 1e7;
/** The most of a thing a yard is read as having sold to one town's building: more than a yard could sell in an age. */
export const BUILT_MOST = 1e15;

/** The routes to towns a player may have at once. */
export const TOWN_ROUTES = 8;

/** An order as Leaf says it, read: none where it does not read. */
function orderFrom(o: WorldOrder | null | undefined): TownOrder | null {
  if (o === null || o === undefined || !Number.isSafeInteger(o.n) || o.n < 1) return null;
  const last = o.last.flatMap((name) => itemNamed(name) ?? []);
  return {
    n: o.n,
    want: untally(o.want, WANT_MOST),
    cap: untally(o.cap, WANT_MOST),
    ...(o.limit === undefined ? {} : { limit: o.limit }),
    last,
  };
}
/** An order as Leaf says it and a page is shown it. */
const orderTo = (o: TownOrder | null): WorldOrder | null =>
  o === null
    ? null
    : {
        n: o.n,
        want: tally(o.want),
        cap: tally(o.cap),
        ...(o.limit === undefined ? {} : { limit: o.limit }),
        last: o.last.map(itemName),
      };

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
    orders: (w.orders ?? []).map(orderFrom),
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

/** Only a cart route or an active pickup can change the yard on a town delivery. */
export function sendingTo(home: Yard, town: number): boolean {
  if (home.townPickup?.town === town) return true;
  for (let i = 0; i < home.routes.length; i++) if (home.routes[i]?.town === town) return true;
  return false;
}

/** Refresh an idle destination from Leaf's map. Live deliveries keep the order at the yard's tick. */
export function hearTownOrder(home: Yard, town: number, order: WorldOrder): void {
  const old = home.towns.orders[town];
  if (!old || old.limit === undefined || order.limit === undefined || sendingTo(home, town)) return;
  // A slow map response cannot bring back a filled order or increase the room left on it.
  if (order.n < old.n || (order.n === old.n && order.limit >= old.limit)) return;
  const fresh = orderFrom(order);
  if (fresh) home.towns = { ...home.towns, orders: home.towns.orders.with(town, fresh) };
}

/** The towns as kept and as a page is shown them (`Keep.towns`): the roads between the player's yards only where it was told any. */
export const townsKept = (t: Towns): Record<string, unknown> => ({
  names: t.names,
  ways: t.ways,
  ...(t.orders.length > 0 ? { orders: t.orders.map(orderTo) } : {}),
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
  const kept = Array.isArray(v.orders) ? v.orders.slice(0, names.length) : [];
  const orders = kept.map((o: unknown): TownOrder | null => {
    if (!isRecord(o) || typeof o.n !== "number" || !Array.isArray(o.last)) return null;
    const last = o.last.filter((name): name is string => typeof name === "string");
    return orderFrom({
      n: o.n,
      want: isRecord(o.want) ? o.want : {},
      cap: isRecord(o.cap) ? o.cap : {},
      ...(typeof o.limit === "number" && Number.isSafeInteger(o.limit) && o.limit >= 0 ? { limit: o.limit } : {}),
      last,
    });
  });
  const builds = buildsFrom(v.builds);
  return {
    names,
    ways,
    orders,
    ...(builds.some((b) => b.length > 0) ? { builds } : {}),
    ...(between ? { between } : {}),
  };
}

/** What the yard has sold to towns' building as kept: each town's by name, only towns it has sold any. */
export const builtKept = (built: readonly Built[]): Record<string, unknown>[] =>
  built.map((b) => ({ town: b.town, sold: tally(b.sold) }));

/** What the yard has sold to towns' building read back: none for a yard kept before it sold any, or what does not read. */
export function builtRead(v: unknown): Built[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<number>();
  return v.flatMap((b: unknown): Built[] => {
    if (!isRecord(b) || typeof b.town !== "number" || !Number.isSafeInteger(b.town) || b.town < 0) return [];
    if (seen.has(b.town)) return [];
    seen.add(b.town);
    return [{ town: b.town, sold: untally(b.sold, BUILT_MOST) }];
  });
}

/** The player's gifts as kept: each town's order by number, with what was given, by name. */
export const giftsKept = (gifts: readonly Gift[]): Record<string, unknown>[] =>
  gifts.map((g) => ({ town: g.town, n: g.n, gave: tally(g.gave) }));

/** The player's gifts read back; any that does not read let go. */
export function giftsRead(v: unknown): Gift[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((g: unknown): Gift[] =>
    isRecord(g) && Number.isSafeInteger(g.town) && Number.isSafeInteger(g.n) && typeof g.town === "number"
      ? [{ town: g.town, n: Number(g.n), gave: untally(g.gave, WANT_MOST) }]
      : [],
  );
}

/** The road's length from the home's gate to town `town`, as Leaf told it; null where it told none. */
export const wayTo = (home: Yard, town: number): number | null => home.towns.ways[town] ?? null;

/** Whether town `town` is asking for thing `k`: told no orders, or with none, it asks for all; else its order's goods and its last order's. */
export function townAsks(home: Yard, town: number, k: number): boolean {
  if (home.towns.orders.length === 0) return true;
  const order = home.towns.orders[town] ?? null;
  if (order === null) return true;
  if ((order.want[k] ?? 0) > 0) return true;
  for (let i = 0; i < order.last.length; i++) if (order.last[i] === k) return true;
  return false;
}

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

/** What the yard has sold to town `town`'s building, by thing; none for a town it has sold none. */
export const builtFor = (home: Yard, town: number): Counts => home.built.find((b) => b.town === town)?.sold ?? counts();

/**
 * The town builds with thing `k`: bought as the depot buys it (its books, and toward whatever wants it), and as much
 * again (`TOWN_BUILDS.pays`), into the till; counted as sold to the town's building.
 */
function build(home: Yard, town: number, k: number): void {
  deliver(home, k, 1);
  const more = arrivalOf(k, home.open.tier) * (TOWN_BUILDS.pays - 1);
  earn(home, more);
  home.sold += more;
  const { sold } = builtTo(home, town);
  sold[k] = (sold[k] ?? 0) + 1;
}

/** What the yard has sold to town `town`'s building, begun the first time it sells any. */
function builtTo(home: Yard, town: number): Built {
  for (let i = 0; i < home.built.length; i++) {
    const b = home.built[i];
    if (b !== undefined && b.town === town) return b;
  }
  return begunBuilt(home, town);
}

/** The yard's first sale to a town's building: its count begun, once a town, kept in the towns' order. */
function begunBuilt(home: Yard, town: number): Built {
  const made: Built = { town, sold: counts() };
  home.built = [...home.built, made].toSorted((x, y) => x.town - y.town);
  return made;
}

/** The town buys thing `k` it is not asking for: at `townSells`, into the till, and toward nothing. */
function sellHalf(home: Yard, k: number): void {
  const coins = townSells(k, home.open.tier);
  earn(home, coins);
  home.sold += coins;
}

/**
 * The town takes thing `k`: toward its order while the player may give more of it; else one it builds with at twice what
 * the depot pays; else one it asks for as the depot buys it; else at half.
 */
function give(home: Yard, town: number, k: number): void {
  if (supply(home, town, k, 1)) return;
  if (townBuilds(home, town, k)) build(home, town, k);
  else if (townAsks(home, town, k)) deliver(home, k, 1);
  else sellHalf(home, k);
}

/** Cart `c` of a town's route reaches the square: if its load was taken first of those aboard, the town takes all of it, in order. */
export function atTown(home: Yard, r: Route, c: number): void {
  const town = r.town;
  if (town === null || ringSize(r, ORDER) === 0 || first(r, ORDER) !== c) return;
  while (ringSize(r, 1 + c) > 0) give(home, town, shift(r, 1 + c));
  shift(r, ORDER);
}

/** What the player has given order `n` of a town, by thing; none for an order they gave nothing. */
export const gaveTo = (home: Yard, town: number, n: number): Counts =>
  home.gifts.find((g) => g.town === town && g.n === n)?.gave ?? counts();

// ---------- drawing an order ----------

/** All grades of mill know the three staples. The other choices change with the town and the order. */
export function drawOrder({ town, kind, n }: { town: number; kind: string; n: number }) {
  const { goods, coinsPerGood, staples, likes, other } = TOWN_ORDERS;
  const local = likes[kind] ?? other;
  const staple = item(staples[(town + n - 1) % staples.length] ?? "plank");
  const favourite = itemNamed(local[(town + n - 1) % local.length] ?? "gear") ?? item("gear");
  const choices = other.map(item).filter((k) => k !== favourite);
  const extra = choices[(town + n * 3) % choices.length] ?? item("tool");
  // Keep the existing order format. Only the sum sets the target. Each good can fill it alone.
  const want = counts();
  want[staple] = want[favourite] = Math.floor(goods / 3);
  want[extra] = goods - 2 * Math.floor(goods / 3);
  return { want, pay: goods * coinsPerGood };
}

/** Keep every posted choice and receipt. No order needs more than a cart beyond
 * what the town had already counted at the change. Never move the target with later gifts. */
export function poolOf(posted: Counts, carried = 0) {
  const total = posted.reduce((a, b) => a + b, 0);
  const target = Math.min(carried + TOWN_ORDERS.goods, total);
  const want = posted.map((n) => (n > 0 ? target : 0));
  if (!TOWN_ORDERS.staples.some((name) => want[item(name)])) want[item("plank")] = target;
  return { target, want };
}

/** The most of any one choice that can still count. Older saves used separate limits. */
export function orderLeft(home: Yard, town: number, k: number): number {
  const o = home.towns.orders[town];
  if (!o || !o.want[k]) return 0;
  const gave = home.gifts.find((g) => g.town === town && g.n === o.n)?.gave;
  if (o.limit !== undefined) return Math.max(0, o.limit - (gave?.reduce((a, b) => a + b, 0) ?? 0));
  return Math.max(0, (o.cap[k] ?? 0) - (gave?.[k] ?? 0));
}

/** The depot can send only its surplus, to one named order, before the hall opens loading docks. */
export function townPickup(y: Yard, town: number, n: number, send: boolean): string | null {
  if (y.site !== null || wayTo(y, town) === null) return "Choose a town on a road from home";
  if (y.towns.orders[town]?.n !== n) return "That order has filled";
  if (y.open.kinds[LOADING]) return "Send goods from a loading dock";
  if (send) y.townPickup = { town, n };
  else if (y.townPickup?.town === town && y.townPickup.n === n) y.townPickup = null;
  return null;
}

/** Count an order's choices only. Never count unrelated goods from a stale receipt. */
export function countedOf(want: Counts, cap: Counts, gave: Counts): number {
  let n = 0;
  for (const k of ALL_ITEMS) if ((want[k] ?? 0) > 0) n += Math.min(gave[k] ?? 0, cap[k] ?? 0);
  return n;
}

/** The same split for Coins and matching help. */
export const shareOf = (pay: number, counted: number, total: number): number =>
  total <= 0 ? 0 : Math.floor((pay * counted) / total);
