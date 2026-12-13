/**
 * The towns' end of a cart route (`routes.ts`): a route from a loading dock in the player's home to a
 * town's square, along the world's roads. Leaf tells the yard as it opens it (`Ctx.world`) how long
 * the road is from its home's gate to each town (`Towns.ways`), and each town's order (`TownOrder`); a
 * route takes the length told as the yard is opened (`relengthRoutes`: a road made faster counts as shorter), and the
 * rules never read the world. With them, how long the
 * roads are between the player's own yards' gates (`Towns.between`), which a route between two of
 * their yards is as long as (`wayBetween`).
 *
 * A cart reaching a town's square gives the town all it carries; a town takes everything, so no route
 * is ever stuck and no load is lost:
 * - a thing the town's order asks for counts toward it, as the player's gift (`gifts`), up to the most
 *   one member may give of it (`cap`); past that, the town buys it as the depot does (`deliver`);
 * - a thing the order before it asked for, the town buys as the depot does, so loads on the road when
 *   an order fills sell as they would have;
 * - a thing the town builds with (`TOWN_BUILDS`, by its kind, as Leaf tells it: `Towns.builds`) that is not a gift, it
 *   buys at twice what the depot pays (`build`), and the yard counts it as sold to that town's building (`built`);
 * - anything else the town buys at half the depot's worth (`sellHalf`): only asked goods fill the bar.
 * - A yard told no orders (none yet, or a town with none) has the town buy everything as the depot does, but what it
 *   builds with, at twice that.
 *
 * Leaf tallies each member's gifts from the yard's postcard (`gifts`), fills the order when the members'
 * gifts make it, pays each by their share in Coins, and tells the yard the next order. It adds what the yard has sold to
 * each town's building since its last word (`built`) to the town's public count; it pays nothing for it.
 */
import type { Ctx, WorldOrder, YardWay } from "@sequoia-leaf/core";

import { TOWN_BUILDS, TOWN_ORDERS } from "./content/towns.ts";
import { tally, untally } from "./counted.ts";
import { first, ORDER, ringSize, type Route, shift } from "./kinds/rings.ts";
import { arrivalOf, deliver, itemTier } from "./orders.ts";
import { madePerMinute } from "./planner.ts";
import { ALL_ITEMS, type Item, ITEM_INFO, itemName, itemNamed, loadHolds } from "./tables.ts";
import { type Counts, counts, earn, type Yard } from "./yard.ts";

/** A town's order as a yard is told it: its number, how many of each thing it wants, the most this member may give of each, and the goods of the order before it. */
export interface TownOrder {
  readonly n: number;
  readonly want: Counts;
  readonly cap: Counts;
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
}
/** How many of each thing the yard has sold to a town's building, for ever (`build`). */
export interface Built {
  readonly town: number;
  readonly sold: Counts;
}
/** A yard told nothing of the towns: on no site, or not opened by Leaf since it was read. */
export const NO_TOWNS: Towns = { names: [], ways: [], orders: [] };
/** The most towns, and the longest name, a page is told of; the most of a thing an order wants. */
const TOWNS_MOST = 64;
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
  return { n: o.n, want: untally(o.want, WANT_MOST), cap: untally(o.cap, WANT_MOST), last };
}
/** An order as Leaf says it and a page is shown it. */
const orderTo = (o: TownOrder | null): WorldOrder | null =>
  o === null ? null : { n: o.n, want: tally(o.want), cap: tally(o.cap), last: o.last.map(itemName) };

/** The goods towns build with as Leaf says them, by name, read: those that are no thing, and loads, let go, each town's at most once. */
function buildsFrom(v: unknown): Item[][] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, TOWNS_MOST).map((names: unknown) => {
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

/** The most roads between a player's yards a yard is told of: every two of a home and as many outposts as a site's number may be. */
const BETWEEN_MOST = 4096;
/** A yard's site as told: null for the home, else a whole number. */
const isSite = (v: unknown): v is number | null =>
  v === null || (Number.isSafeInteger(v) && typeof v === "number" && v >= 0);

/** The roads between a player's yards as told or kept, read: each of two yards and a whole length; none if absent, or any does not read. */
function betweenRead(v: unknown): YardWay[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > BETWEEN_MOST) return null;
  const read = v.map((w: unknown): YardWay | null => {
    if (!isRecord(w) || !isSite(w.a) || !isSite(w.b) || w.a === w.b) return null;
    const { length } = w;
    return typeof length === "number" && Number.isSafeInteger(length) && length > 0 ? { a: w.a, b: w.b, length } : null;
  });
  return read.every((w): w is YardWay => w !== null) ? read : null;
}

/** The road's length between the player's yards of sites `a` and `b` (null the home), either way, as Leaf told it; null where it told none. */
export function wayBetween(home: Yard, a: number | null, b: number | null): number | null {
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
  if (!Array.isArray(names) || !Array.isArray(ways) || names.length !== ways.length || names.length > TOWNS_MOST)
    return NO_TOWNS;
  const named = names.every((n): n is string => typeof n === "string" && n.length <= NAME_MOST);
  const measured = ways.every((w): w is number | null => w === null || (Number.isSafeInteger(w) && w > 0));
  if (!named || !measured) return NO_TOWNS;
  const kept = Array.isArray(v.orders) ? v.orders.slice(0, TOWNS_MOST) : [];
  const orders = kept.map((o: unknown): TownOrder | null => {
    if (!isRecord(o) || typeof o.n !== "number" || !Array.isArray(o.last)) return null;
    const last = o.last.filter((name): name is string => typeof name === "string");
    return orderFrom({ n: o.n, want: isRecord(o.want) ? o.want : {}, cap: isRecord(o.cap) ? o.cap : {}, last });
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
    if (b.town >= TOWNS_MOST || seen.has(b.town)) return [];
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

/** The player's gift to a town's order, made the first time anything is given to it. */
function giftTo(home: Yard, town: number, n: number): Gift {
  for (let i = 0; i < home.gifts.length; i++) {
    const g = home.gifts[i];
    if (g !== undefined && g.town === town && g.n === n) return g;
  }
  return begunGift(home, town, n);
}

/** The player's first gift to a town's order: made once an order, as an order filled is. */
function begunGift(home: Yard, town: number, n: number): Gift {
  const made: Gift = { town, n, gave: counts() };
  // Gifts to orders two or more before a town's newest are let go: Leaf has tallied them by then.
  home.gifts = [...home.gifts.filter((g) => g.town !== town || g.n >= n - 1), made];
  return made;
}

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
  const order = home.towns.orders[town] ?? null;
  if (order !== null && (order.want[k] ?? 0) > 0) {
    const gift = giftTo(home, town, order.n);
    if ((gift.gave[k] ?? 0) < (order.cap[k] ?? 0)) {
      gift.gave[k] = (gift.gave[k] ?? 0) + 1;
      return;
    }
  }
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

/** A town's order as Leaf draws it: how many of each thing it wants, the Coins it pays among those who give, and how many members it takes at most (the most each may give is its share). */
export interface Drawn {
  readonly want: Counts;
  readonly pay: number;
  readonly givers: number;
}

/** A number from 0 to 1 for a town, an order and a thing, the same every time. */
function hashOf(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** The goods an order may ask for at all: neither raw nor a capstone, the town buys them, an order may ask them. */
const ASKABLE: readonly Item[] = ALL_ITEMS.filter((k) => {
  const info = ITEM_INFO[k];
  if (info === undefined || info.unsold === true || info.noAsk === true) return false;
  return info.worth >= TOWN_ORDERS.leastGoodWorth && info.worth <= TOWN_ORDERS.mostGoodWorth;
});

/**
 * How many of the active yards, by the tiers they have reached (`Open.tier`), can make thing `k`: those past the tier
 * whose goals first open it (`itemTier`).
 */
export const yardsMaking = (tiers: readonly number[], k: Item): number => {
  const at = itemTier(k);
  let n = 0;
  for (const t of tiers) if (t > at) n++;
  return n;
};

/** How many members an order of a guild of `yards` active yards takes at most: four (each gives a quarter), or every yard in a smaller guild. */
export const giversOf = (yards: number): number => Math.max(1, Math.min(Math.round(1 / TOWN_ORDERS.capShare), yards));

/**
 * Order `n` of town `town`, a town of kind `kind`, for a guild whose active yards have reached the tiers `tiers`
 * (`TOWN_ORDERS`): three goods, each one enough members can make to fill it under the cap. The lead good is one at least
 * half the active yards can make (one the town likes, where there is one); the others, ones at least as many yards as it
 * takes members (`giversOf`) can make. Where none of the goods the town would ask for is made widely enough, a lower
 * tier's: every yard makes the first tier's. Its size by what the active yards make: each yard's `minutesPerYard` of what
 * a yard of its tier makes of each good (`madePerMinute`), split among the goods 3 : 2 : 1, and never less than its part of
 * the least worth. It pays `payPerWorth` for each unit of its worth. The same order for the same numbers, every time.
 */
export function drawOrder(o: {
  readonly town: number;
  readonly kind: string;
  readonly n: number;
  readonly tiers: readonly number[];
}): Drawn {
  const t = TOWN_ORDERS;
  // The yards that can make anything at all: past tier 0. With none, as if one had.
  const able = o.tiers.filter((x) => x > 0);
  const tiers = able.length === 0 ? [1] : able;
  const yards = tiers.length;
  const givers = giversOf(yards);
  const half = Math.ceil(yards / 2);
  // Every able yard makes what tier 0's goals open: the floor every slot falls back to.
  const made = (k: Item, least: number): boolean => itemTier(k) === 0 || yardsMaking(tiers, k) >= least;
  const order = (from: readonly Item[]): Item[] =>
    from.toSorted((a, b) => hashOf(o.town, o.n, a) - hashOf(o.town, o.n, b));
  const liked = new Set((t.likes[o.kind] ?? []).flatMap((name) => itemNamed(name) ?? []));
  const leads = ASKABLE.filter((k) => made(k, Math.max(half, givers)));
  const lead = order(leads.filter((k) => liked.has(k)))[0] ?? order(leads)[0];
  const rest = order(ASKABLE.filter((k) => k !== lead && made(k, givers)));
  const goods = [...(lead === undefined ? [] : [lead]), ...rest].slice(0, t.parts.length);
  const parts = t.parts.slice(0, goods.length).reduce((a, b) => a + b, 0);
  const want = counts();
  let worth = 0;
  goods.forEach((k, i) => {
    const part = (t.parts[i] ?? 1) / parts;
    const each = ITEM_INFO[k]?.worth ?? 1;
    let made = 0;
    for (const tier of tiers) made += madePerMinute(tier, k) * t.minutesPerYard;
    const share = Math.max(part * made, (part * t.leastWorth) / each);
    want[k] = Math.min(t.mostEach, Math.max(t.step, Math.round(share / t.step) * t.step));
    worth += (want[k] ?? 0) * each;
  });
  return { want, pay: Math.round(Math.max(worth, t.leastWorth) * t.payPerWorth), givers };
}

/** The most of each good of an order one member may give, an order of `givers` members: its share of each, rounded up. */
export function capOf(want: Counts, givers: number): Counts {
  const cap = counts();
  for (const k of ALL_ITEMS) if ((want[k] ?? 0) > 0) cap[k] = Math.ceil((want[k] ?? 0) / Math.max(1, givers));
  return cap;
}

/** When an order opened at `opened` (ms, Leaf's clock) stops holding each member to their share: `shareHours` on. */
export const sharedUntil = (opened: number): number => opened + TOWN_ORDERS.shareHours * 60 * 60 * 1000;

/**
 * The most of each good one member may give an order of `givers` members opened at `opened`, at `now` (ms): their share
 * (`capOf`) while it is young; once `sharedUntil`, all it wants, so any member may give whatever is still wanted and one
 * member can finish it.
 */
export const capAt = (want: Counts, givers: number, opened: number, now: number): Counts =>
  capOf(want, now >= sharedUntil(opened) ? 1 : givers);

/** How much of a member's gift to an order counts toward their share: of each good it wants, no more than `cap` (`capOf`). */
export function countedOf(want: Counts, cap: Counts, gave: Counts): number {
  let n = 0;
  for (const k of ALL_ITEMS) if ((want[k] ?? 0) > 0) n += Math.min(gave[k] ?? 0, cap[k] ?? 0);
  return n;
}

/** A member's Coins when an order that pays `pay` fills: their part of all that counted (`counted` of `total`), rounded down. */
export const shareOf = (pay: number, counted: number, total: number): number =>
  total <= 0 ? 0 : Math.floor((pay * counted) / total);

/**
 * The most a member's `counted` can bring when an order fills. An order fills only when each good it wants is made, so
 * all that counts is never less than all it wants, and the share never more than `shareOf` that.
 */
export function mostShareOf(want: Counts, pay: number, counted: number): number {
  let all = 0;
  for (const k of ALL_ITEMS) all += want[k] ?? 0;
  return shareOf(pay, counted, all);
}
