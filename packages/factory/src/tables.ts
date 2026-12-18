/**
 * The content tables as numbers. Every thing, kind of piece and goal (a node or a piece of research)
 * is a small whole number: its place in its table in `content/`; a plot is its place on its own land
 * (`land.ts`). Names are read and written only at the edges (a command read off the wire, a view,
 * the codec); the rules work on the numbers.
 *
 * Each kind of number has a type of its own, so the checker keeps a thing apart from a kind or a
 * tile. A number becomes one only through its guard (`isItem`, `isKind`, ...), which checks it.
 */
import { GROW, type GrowInfo } from "./content/grow.ts";
import { DEPOT_SHARES, ITEM, type ItemInfo, type ItemName, ITEMS, SEAM_SIZES, type Wants } from "./content/items.ts";
import { ladderDone } from "./content/lines.ts";
import { BLUEPRINT, BUFFER, DESIGN_ROOMS, FACTORY_SIZES, GRADES, TICKS } from "./content/machines.ts";
export { ACROSS } from "./content/machines.ts";
import { MIXES } from "./content/mixes.ts";
import { NODES, START, type Tool, TOOLS, type Unlocks } from "./content/nodes.ts";
import { RECIPES } from "./content/recipes.ts";
import { RESEARCH } from "./content/research.ts";
import type { Product } from "./field.ts";
import type { KindDef, KindInfo } from "./kinds/kind.ts";
import { KIND_DEFS, type KindName } from "./kinds/list.ts";
import { PAD_ROCKETS, PLANNED, rocketOpen, ROCKETS_N, rocketsOpen } from "./launch.ts";

export type { KindInfo, KindName };
/** The kinds' names, in kind order: a kind is its number here (`kinds/list.ts`). */
export const KINDS: readonly KindName[] = KIND_DEFS.map((d) => d.name);

declare const no: unique symbol;
type No<T extends string> = number & { readonly [no]: T };
export type Item = No<"item">;
export type Kind = No<"kind">;
export type Plot = No<"plot">;
/** A node, by its place in `NODES`, or a piece of research, by its place in `RESEARCH` after them. */
export type Goal = No<"goal">;
/** A tile's place in the land's arrays: `y * w + x`. */
export type Tile = No<"tile">;

/** What a byte holds where there is no thing, no kind or no recipe. */
export const NONE = 255;

const whole = (n: number, below: number): boolean => n >= 0 && n < below && Math.floor(n) === n;
export const isItem = (n: number): n is Item => whole(n, ITEMS.length);
export const isKind = (n: number): n is Kind => whole(n, KINDS.length);
/** Whether a number is one a plot may have on some land: its place in the land's list, below `NONE` (`land.ts`). */
export const isPlot = (n: number): n is Plot => whole(n, NONE);
export const isGoal = (n: number): n is Goal => whole(n, NODES.length + RESEARCH.length);

/** A name's number in its table, or null: how a name off the wire is read. */
const numberOf =
  <T extends number>(names: readonly string[], guard: (n: number) => n is T) =>
  (v: unknown): T | null => {
    const n = typeof v === "string" ? names.indexOf(v) : -1;
    return guard(n) ? n : null;
  };
export const itemNamed = numberOf(ITEMS, isItem);
export const kindNamed = numberOf(KINDS, isKind);
export const goalNamed = numberOf([...NODES.map((n) => n.id), ...RESEARCH.map((r) => r.id)], isGoal);

/** The number of a name the tables are known to hold. */
function sure<T extends number>(n: T | null, name: string): T {
  if (n === null) throw new Error(`the tables have no ${name}`);
  return n;
}
export const item = (name: ItemName): Item => sure(itemNamed(name), name);
export const kind = (name: KindName): Kind => sure(kindNamed(name), name);
export const goal = (id: string): Goal => sure(goalNamed(id), id);

/** How many colours there are to give a line. */
export const TINTS = 6;

export const ITEM_COUNT = ITEMS.length;
export const KIND_COUNT = KINDS.length;
/** The bits a kind is kept in, in a saved piece and in an Undo entry: the first byte's four, and four more in a part of their own past 15 (`cells.ts`). */
export const KIND_BITS = 8;
/** A kind as it is kept, in its bits: one past them is no yard's yet, and is refused out loud rather than kept as another. */
export function keptKind(k: number): number {
  if (k >= 1 << KIND_BITS) throw new Error(`kind ${k} does not fit in the ${KIND_BITS} bits a save keeps a kind in`);
  return k;
}

export const BELT = kind("belt");
export const GATHERER = kind("gatherer");
export const MILL = kind("mill");
export const BENCH = kind("bench");
export const WORKSHOP = kind("workshop");
export const SPLITTER = kind("splitter");
export const JOINER = kind("joiner");
export const TUNNEL = kind("tunnel");
export const CRATE = kind("crate");
export const PYLON = kind("pylon");
export const WHEEL = kind("wheel");
export const BOILER = kind("boiler");
export const DEPOT = kind("depot");
/** An outpost's house: where a home's depot stands (`kinds/house.ts`). */
export const HOUSE = kind("house");
/** A route's two docks (`routes.ts`). */
export const LOADING = kind("loading");
export const CARTDOCK = kind("cartdock");
export const UNPACKER = kind("unpacker");
export const BOX = kind("box");
export const LEAPFROG = kind("leapfrog");
/** The reactor and its generator (`heat.ts`), and what a reactor burns and leaves. */
export const REACTOR = kind("reactor");
export const GENERATOR = kind("generator");
export const FACTORY1 = kind("factory");
export const FACTORY2 = kind("factory2");
export const FACTORY3 = kind("factory3");
export const HATCH = kind("hatch");
export const isFactory = (k: number): boolean => k === FACTORY1 || k === FACTORY2 || k === FACTORY3;
export const factorySize = (k: number) => FACTORY_SIZES[k - FACTORY1];
export const STUDY = kind("study");
export const STOP = kind("stop");
export const BREAKER = kind("breaker");
export const SORTER = kind("sorter");
export const DEADFALL = item("deadfall");
export const ROD = item("rod");
export const SPENT = item("spent");

/** Every number of a table, in its order. */
const all = <T extends number>(count: number, guard: (n: number) => n is T): T[] => {
  const out: T[] = [];
  for (let n = 0; n < count; n++) if (guard(n)) out.push(n);
  return out;
};
export const ALL_ITEMS = all(ITEM_COUNT, isItem);
export const ALL_KINDS = all(KIND_COUNT, isKind);

export const itemName = (n: Item): ItemName => ITEMS[n] ?? "plank";
export const kindName = (n: Kind): KindName => KINDS[n] ?? "belt";

/** What each thing is worth, how many machines deep it is, and how it is spoken of. */
export const ITEM_INFO = ALL_ITEMS.map((n) => ITEM[itemName(n)]);
/** Each load's thing and count, by its number; null for every other thing. */
const LOAD_HOLDS = ITEM_INFO.map((i) => {
  const thing = i?.holds === undefined ? null : itemNamed(i.holds.thing);
  return i?.holds === undefined || thing === null ? null : { thing, n: i.holds.n };
});
/** The seams' sizes, as numbers: a size's place among them is its slot in `SEAMED`. */
const SIZES: readonly number[] = SEAM_SIZES;
/** The load of each thing from the ground at each seam size, by `thing * SIZES.length + slot`; -1 where there is none. */
const SEAMED = new Int16Array(ITEM_COUNT * SIZES.length).fill(-1);
for (const n of ALL_ITEMS) {
  const holds = ITEM_INFO[n]?.holds;
  const thing = holds === undefined ? null : itemNamed(holds.thing);
  if (holds !== undefined && thing !== null) SEAMED[thing * SIZES.length + SIZES.indexOf(holds.n)] = n;
}
/** The load of `size` of the thing from the ground `thing` (`SEAMS`), or null where there is none: not from the ground, or not a seam's size. */
export function seamLoad(thing: number, size: number): Item | null {
  const slot = SIZES.indexOf(size);
  const n = slot < 0 || !isItem(thing) ? -1 : (SEAMED[thing * SIZES.length + slot] ?? -1);
  return isItem(n) ? n : null;
}
export const KIND_INFO: readonly KindInfo[] = KIND_DEFS.map((d) => d.info);
/** Coins are counted in whole thousandths. */
export const MILLI = 1000;
/** The base share of a thing's worth the depot pays on arrival (steps 0 and 1). */
export const DEPOT_SHARE = 0.01;
/**
 * What one of each thing pays at `share` of its worth, in thousandths of a Coin: a load what all it
 * holds pays, to the thousandth (`ItemInfo.holds`).
 */
export function paysAt(share: (i: ItemInfo | undefined) => number): number[] {
  const one = (i: ItemInfo | undefined): number => Math.round((i?.worth ?? 0) * MILLI * share(i));
  return ITEM_INFO.map((i) => {
    const thing = i?.holds === undefined ? undefined : ITEM[i.holds.thing];
    return i?.holds === undefined ? one(i) : i.holds.n * one(thing);
  });
}
/** What the depot pays for one of each thing on arrival, in thousandths of a Coin (`DEPOT_SHARES`). */
export const ARRIVAL = paysAt((i) => DEPOT_SHARES[i?.step ?? 0] ?? 0.01);
/** Whether a thing is a load (`ItemInfo.holds`): what it holds, a thing from the ground, and how many; else null. */
export const loadHolds = (n: number): { readonly thing: Item; readonly n: number } | null => LOAD_HOLDS[n] ?? null;
export const isLoad = (n: number): boolean => loadHolds(n) !== null;
/** Whether a thing comes from the ground, a load aside; and whether it is a folio. */
export const isRaw = (n: Item): boolean => ITEM_INFO[n]?.step === 0 && ITEM_INFO[n]?.holds === undefined;
export const isFolio = (n: number): boolean => isItem(n) && ITEM_INFO[n]?.folio === true;
export const FOLIOS = ALL_ITEMS.filter(isFolio);
/** What the next one of a kind costs when none is to hand, and the power it draws and gives. */
export const COST = ALL_KINDS.map((n) => KIND_INFO[n]?.cost ?? 0);
export const DRAW = ALL_KINDS.map((n) => KIND_INFO[n]?.draw ?? 0);
export const GIVES = ALL_KINDS.map((n) => KIND_INFO[n]?.gives ?? 0);
export const STARTING = KIND_DEFS.map((d: KindDef) => d.starters ?? 0);

// ---------- what the rules read of each kind, as data ----------

/** 1 for each kind that a flag of its module says (`KindDef`), by its number; 0 for one that does not, and nothing for no kind. */
const flagOf = (f: (d: KindDef) => unknown): Uint8Array => Uint8Array.from(KIND_DEFS, (d: KindDef) => (f(d) ? 1 : 0));
/** The kinds with a grade, that hold things (a row in `holders`), that may be shut, that carry a thing across their tile. */
export const GRADED = flagOf((d) => d.graded);
export const HOLDS = flagOf((d) => d.holds);
export const JOINABLE = flagOf((d) => d.joinable);
export const SHUTS = flagOf((d) => d.shuts);
/** Machines with room for an input beside an outlet. Other pieces keep their own rules for sides. */
export const FRONT_INPUTS = flagOf(
  (d) =>
    d.ports?.out.length &&
    !d.ports.out.some((o) => o.side !== undefined) &&
    d.ports.in.some(([, , side]) => side === 0),
);
export const CARRIES = flagOf((d) => d.carries);
/** The kinds with a line's colour, with their line (`LINED`) or alone; and those that hand by ways (ahead, left, right). */
export const TINTED = flagOf((d) => d.tint);
export const LINED = flagOf((d) => d.tint === "line");
export const WAYS = Uint8Array.from(KIND_DEFS, (d: KindDef) => d.ways ?? 0);
/** The depot; the kinds that cannot be turned; those that run under tiles; those power reaches out from. */
export const FIXED = flagOf((d) => d.fixed);
/** The kinds where what reaches them has reached the depot (`KindDef.sinks`). */
export const SINKS = flagOf((d) => d.sinks);
export const FAST = flagOf((d) => d.fast);
export const SPANS = flagOf((d) => d.spans);
export const REACHES = flagOf((d) => d.reaches);
/** The kinds that work for the research first in the line, and that version 6 kept with no grade. */
export const STUDIES = flagOf((d) => d.studies);
export const REGRADED = flagOf((d) => d.regraded);
/** Half-ticks of work in each thing a kind finishes, where it is the kind's and not a recipe's: 0 for the rest. */
export const WORK_OF = KIND_DEFS.map((d: KindDef) => d.work ?? 0);
/** For each kind, the kinds it may be set down in the place of. */
export const OVER: readonly (readonly number[])[] = KIND_DEFS.map((d: KindDef) =>
  (d.over ?? []).flatMap((name) => kindNamed(name) ?? []),
);
/** For each kind, the numbers a goal raises that come with it; and the number of what is open that limits how many stand. */
export const OWNS: readonly (readonly string[])[] = KIND_DEFS.map((d: KindDef) => d.owns ?? []);
export const MOST: readonly ("stops" | null)[] = KIND_DEFS.map((d: KindDef) => d.most ?? null);
/** What each kind does a minute, as a verb and what it does it to (`KindDef.does`); and whether its price is a tile's. */
export const DOES: readonly (readonly [string, string] | null)[] = KIND_DEFS.map((d: KindDef) => d.does ?? null);
export const PER_TILE = flagOf((d) => d.perTile);
/** Each kind's tiles across and down as it faces east (`KindDef.size`), and whether that is more than one tile (`sizes.ts`). */
export const SIZE_W = Uint8Array.from(KIND_DEFS, (d: KindDef) => d.size?.[0] ?? 1);
export const SIZE_H = Uint8Array.from(KIND_DEFS, (d: KindDef) => d.size?.[1] ?? 1);
export const BIG = Uint8Array.from(SIZE_W, (w, k) => (w * (SIZE_H[k] ?? 1) > 1 ? 1 : 0));
/** The first kind whose definition says this, or an error naming `what` where none does. */
const kindThat = (has: (d: KindDef) => boolean, what: string): Kind => sure(kindNamed(KIND_DEFS.find(has)?.name), what);
/** The kind that studies, where research is studied (`KindDef.studies`). */
export const STUDYING: Kind = kindThat((d) => d.studies === true, "kind that studies");
/** The kind that gathers the things from the ground (`KindDef.gathers`). */
export const GATHERING: Kind = kindThat((d) => d.gathers === true, "kind that gathers");

// ---------- grades ----------

/** The highest grade there is. */
export const TOP = GRADES.length;
/** Whether a kind has a grade. */
export const isGraded = (k: number): boolean => GRADED[k] === 1;
/** A piece's grade as it is kept: 1 to `TOP` for a kind that has one, 0 for a kind that has none. */
export const gradeOf = (k: number, g = 1): number => (isGraded(k) ? Math.min(TOP, Math.max(1, Math.floor(g))) : 0);
/** A grade's numbers made whole: so far as halves of grade 1 can, and a whole number of them always, none past `most`. */
const halves = (f: (g: (typeof GRADES)[number]) => number): number[] => GRADES.map((g) => f(g) * 2);
/**
 * How far a piece of each grade gets on with its work on a tick in which it works: half-ticks of work
 * in a gatherer, a machine or a Study. At 0, a kind with no grade, which does no work.
 */
export const PACE: readonly number[] = [0, ...halves((g) => g.pace)];
/**
 * The most half-ticks of work any piece does in one go: the fastest grade's at a clock of 250%
 * (`clocks.ts`), rounded up. What a piece has done past a finished thing is below it, times the
 * machines it stands in for: as a kept piece's work is read back (`workOnto`).
 */
export const PACE_MOST = Math.ceil((Math.max(...PACE) * 5) / 2);
/**
 * How far a thing on a belt, tunnel, splitter, joiner or sorter of each grade moves on a tick:
 * twenty-fourths of a tile (`ACROSS`), from 6 (150/min) at grade 1 up to 96 (2,400/min) at grade 9.
 * At 0, a kind with no grade.
 */
export const CARRY: readonly number[] = [0, ...GRADES.map((g) => g.carry)];
/**
 * Power is counted in thousandths: a power is 1000, fine enough that a clocked piece's draw is a whole
 * number of them (`clocks.ts`). Until the clock it was counted in halves; every count of a yard with no
 * clock is still a whole number of halves (`HALF_POWER`), and a yard is kept in them (`codec.ts`).
 * A piece of each grade draws this many for each power its kind draws.
 */
export const POWER = 1000;
/** Half a power: the unit power was counted in before the clock. */
export const HALF_POWER = POWER / 2;
export const DRAWN: readonly number[] = [POWER, ...GRADES.map((g) => g.draw * POWER)];
/** The power a piece of a kind at a grade draws where power reaches it, in thousandths: its kind's, once for each power its grade draws. */
export const drawnAt = (k: number, grade: number): number => (DRAW[k] ?? 0) * (DRAWN[isGraded(k) ? grade : 0] ?? POWER);
/** The work in gathering one thing and in studying one folio, in half-ticks. */
export const WORK = { gather: TICKS.gather * 2, study: TICKS.study * 2 } as const;
/** For each kind that runs under tiles, what each tile past so many adds to its cost (`KindDef.deeper`). */
const DEEPER = KIND_DEFS.map((d: KindDef) => d.deeper ?? null);
/**
 * What a piece of a kind and grade costs to build: its kind's cost, and for one that runs under
 * `span` tiles (a far mouth's, below 0, counts the same) what each tile past its kind's `past` adds,
 * times its grade's price: a line's for a piece that carries (`GRADES`' `linePrice`).
 */
export function price(k: number, g: number, span = 0): number {
  const deep = DEEPER[k];
  const more = deep ? deep.each * Math.max(0, Math.abs(span) - deep.past) : 0;
  return ((COST[k] ?? 0) + more) * (g === 0 ? 1 : (GRADES[g - 1]?.[CARRIES[k] === 1 ? "linePrice" : "price"] ?? 1));
}

/** A count by name, as numbers. */
export function countsOf(w: Wants): Float64Array {
  const out = new Float64Array(ITEM_COUNT);
  for (const [name, n] of Object.entries(w)) {
    const k = itemNamed(name);
    if (k !== null && typeof n === "number") out[k] = n;
  }
  return out;
}

// ---------- recipes ----------

/**
 * A recipe is known by the thing it makes: each made thing has exactly one. It takes `need[p]` of
 * each part `from[p]`, and makes one `out` from `work` units of work: half-ticks at grade 1.
 */
export interface Recipe {
  readonly out: Item;
  /** What is made beside it, one with each (`RecipeInfo.also`), or `NONE`. */
  readonly also: number;
  readonly from: readonly Item[];
  readonly need: readonly number[];
  readonly by: Kind;
  readonly ticks: number;
  readonly work: number;
}
/** Every recipe, in the table's order. */
export const RECIPES_N: readonly Recipe[] = RECIPES.map((r) => {
  const counts = countsOf(r.from);
  const from = Object.keys(r.from).flatMap((name) => itemNamed(name) ?? []);
  const need = from.map((n) => counts[n] ?? 0);
  const also = r.also === undefined ? NONE : item(r.also);
  return { out: item(r.out), also, from, need, by: kind(r.by), ticks: r.ticks, work: r.ticks * 2 };
});
/**
 * The recipe each thing names, the one it is the thing of: what a machine is told to make, and its
 * lock, are by it. What makes a thing, its by-products too, is `makersOf`.
 */
export const RECIPE: readonly (Recipe | null)[] = ALL_ITEMS.map((n) => RECIPES_N.find((r) => r.out === n) ?? null);
/**
 * What a piece that breaks one thing into several makes (`content/mixes.ts`): 1 of `from` at a time,
 * for `work` half-ticks at grade 1, gives the next of `gives`, round and round.
 */
export interface Mix {
  readonly by: Kind;
  readonly from: Item;
  readonly work: number;
  readonly holds: number;
  readonly doing: string;
  readonly madeFrom: string;
  readonly gives: readonly Item[];
}
export const MIXES_N: readonly Mix[] = MIXES.map((m) => ({
  by: kind(m.by),
  from: item(m.from),
  work: m.ticks * 2,
  holds: m.holds,
  doing: m.doing,
  madeFrom: m.madeFrom,
  gives: m.gives.map(item),
}));
/** The mix each kind makes, by its number, or null. */
export const MIX_OF: readonly (Mix | null)[] = ALL_KINDS.map((k) => MIXES_N.find((m) => m.by === k) ?? null);
/**
 * What a piece that grows a thing from itself does (`content/grow.ts`): a run takes 1 of each of
 * `takes` and gives `gives`, for `work` half-ticks at grade 1, and every `extraEvery`th run gives 2.
 */
const grow = (g: GrowInfo) => ({
  by: kind(g.by),
  takes: g.takes.map(item),
  work: g.ticks * 2,
  gives: item(g.gives),
  extraEvery: g.extraEvery,
  holds: g.holds,
});
export type Grow = Readonly<ReturnType<typeof grow>>;
const GROWS: readonly Grow[] = [grow(GROW)];
/** What each kind grows, by its number, or null. */
export const GROW_OF: readonly (Grow | null)[] = ALL_KINDS.map((k) => GROWS.find((g) => g.by === k) ?? null);
/** The things a growing piece gives in every `extraEvery` runs: one each, and one more. */
export const grownIn = (g: Grow): number => g.extraEvery + 1;
/**
 * A growing piece's place in its runs (`Holders.mix`) goes round 1 to `places`, from 0 for a new one:
 * at least 2, so that a run always moves it, even where every run gives 2 (`extraEvery` 1).
 */
export const places = (g: Grow): number => Math.max(2, g.extraEvery);
/** Whether the run a growing piece does from a place gives 2: every `extraEvery`th, the 1st, 3rd ... where 2. */
export const givesTwo = (g: Grow, place: number): boolean => place % g.extraEvery === g.extraEvery - 1;
/** The place after a run from a place. */
export const placeAfter = (g: Grow, place: number): number => (place % places(g)) + 1;
/**
 * A thing a piece grows, as a recipe for planning alone (no machine makes it so): its net, 1 for every
 * `extraEvery` runs, from what those runs take beside the thing itself, at their work. So a grower is
 * counted as making half its runs from 2 crystal feed each, and star crystal is no part of it.
 */
const GROWN: readonly (Recipe | null)[] = ALL_ITEMS.map((n) => {
  const g = GROWS.find((x) => x.gives === n);
  if (!g) return null;
  const from = g.takes.filter((t) => t !== n);
  return {
    out: n,
    also: NONE,
    from,
    need: from.map(() => g.extraEvery),
    by: g.by,
    ticks: (g.work / 2) * g.extraEvery,
    work: g.work * g.extraEvery,
  };
});
/** Whether a recipe is a thing grown (`GROWN`): planned so, though nothing grows it without some of it to begin. */
export const isGrown = (r: Recipe): boolean => GROWN[r.out] === r;
/** The mix that gives each thing, if one does. */
const MIX_GIVING: readonly (Mix | null)[] = ALL_ITEMS.map((n) => MIXES_N.find((x) => x.gives.includes(n)) ?? null);
/**
 * Each thing a mix gives, as a recipe for planning alone (no machine makes it so): the mix's share of
 * it, 1 for every so many of `from`, at the work of so many of the mix's runs. A thing only a mix gives
 * is planned by it (`recipeFor`): 20 salvage for 8 copper.
 */
function mixShareOf(m: Mix, n: Item): Recipe {
  const every = m.gives.length / m.gives.filter((g) => g === n).length;
  return {
    out: n,
    also: NONE,
    from: [m.from],
    need: [every],
    by: m.by,
    ticks: (m.work / 2) * every,
    work: m.work * every,
  };
}
const MIXED: readonly (Recipe | null)[] = ALL_ITEMS.map((n) => {
  const m = MIX_GIVING[n];
  return m ? mixShareOf(m, n) : null;
});
/**
 * The second ways to come by each thing, last of all that make it (`MAKING`): each recipe that makes
 * it beside its own (`Recipe.also`: slag beside a blast furnace's steel), then each later mix's share of
 * it where an earlier mix gives it too (the scrap smelter's copper, ingots and slag, after the
 * breaker's). None is how a thing is planned, worked out or locked while anything else makes it.
 */
const BESIDE: readonly (readonly Recipe[])[] = ALL_ITEMS.map((n) => [
  ...RECIPES_N.filter((r) => r.also === n),
  ...MIXES_N.filter((m) => m !== MIX_GIVING[n] && m.gives.includes(n)).map((m) => mixShareOf(m, n)),
]);
/** The second ways to come by a thing (`BESIDE`): a screen names their machines only once the yard may build one. */
export const besideOf = (n: number): readonly Recipe[] => BESIDE[n] ?? [];
/**
 * Every recipe that makes each thing: the one it is the thing of first, then what grows it (`GROWN`),
 * what charges or launches it (`PLANNED`), then a mix's share of it; but the mix's share first where
 * every recipe of its own only turns other things of that mix into it (a cracker's creosote, from a
 * still's pitch), so that the mix is what makes it and the recipe what makes more of it. Last, the
 * second ways to come by it (`BESIDE`): what makes it beside its own thing, and a later mix's share,
 * never how it is planned or what its lock says while another makes it (slag is a breaker's, though
 * a blast furnace and a scrap smelter make some too), and for a thing nothing else makes, how it is
 * planned (a test's throwaway).
 */
const MAKING: readonly (readonly Recipe[])[] = ALL_ITEMS.map((n) => {
  const grown = GROWN[n];
  const own = [...RECIPES_N.filter((r) => r.out === n), ...(grown ? [grown] : []), ...(PLANNED[n] ?? [])];
  const beside = BESIDE[n] ?? [];
  const [mixed, m] = [MIXED[n], MIX_GIVING[n]];
  if (!mixed || !m) return [...own, ...beside];
  const first = own.every((r) => r.from.every((part) => m.gives.includes(part)));
  return [...(first ? [mixed, ...own] : [...own, mixed]), ...beside];
});
/** What makes each thing first, its own recipe or a mix's share of it: what says where it is made (`locked`). */
const OWN: readonly (Recipe | null)[] = ALL_ITEMS.map((n) => MAKING[n]?.[0] ?? null);
/**
 * The recipes that make a thing (`MAKING`): the one it is the thing of first, and last each that makes
 * it beside its own (`Recipe.also`), one with each. The one place what makes a thing is asked: what the
 * yard can make (`makeableOn`), how a thing is got (`recipeFor`), and so the planner, the work in it
 * and its parts.
 */
export const makersOf = (n: number): readonly Recipe[] => MAKING[n] ?? [];
/**
 * The recipe a thing is got by: for a thing from the ground, none, as it is gathered, though a machine
 * may make it too; but one that is grown (star crystal) is got by growing it (`GROWN`), as what the
 * ground gives of it is far too slow for anything else. Any other thing, the first that makes it
 * (`makersOf`).
 */
export const recipeFor = (n: Item): Recipe | null => (isRaw(n) ? (GROWN[n] ?? null) : (makersOf(n)[0] ?? null));
/**
 * For each kind, by the kind a recipe is made by, how many of that kind one piece of it is on the
 * recipe: 1 where they are the same, as many as it says for a machine that makes what another makes
 * (`KindDef.as`), and 0 where it does not make that kind's recipes.
 */
const TIMES = new Uint8Array(KIND_COUNT * KIND_COUNT);
for (const k of ALL_KINDS) {
  TIMES[k * KIND_COUNT + k] = 1;
  for (const [name, n] of Object.entries(KIND_DEFS[k]?.as ?? {}))
    TIMES[k * KIND_COUNT + sure(kindNamed(name), name)] = n;
}
/** How many of a recipe's own machine one piece of a kind is on it (`TIMES`): 0 for a kind that does not make it. */
export const timesOf = (k: number, r: Recipe): number => TIMES[k * KIND_COUNT + r.by] ?? 0;
/** Whether a kind of machine makes a thing, by the recipe the thing names (`RECIPE`). */
export const makesThing = (k: number, n: number): n is Item => {
  const r = isItem(n) ? RECIPE[n] : null;
  return r !== null && r !== undefined && timesOf(k, r) > 0;
};
/**
 * The kinds that make a thing, by every recipe and mix that makes it (`makersOf`), in that order: each
 * recipe's own maker first, then those that make it as that one (`KindDef.as`); a mix's by the kind
 * that breaks or distils it.
 */
const madeAs = (r: Recipe): Kind[] => [r.by].concat(ALL_KINDS.filter((x) => x !== r.by && timesOf(x, r) > 0));
export const kindsMaking = (n: Item): Kind[] => [...new Set(makersOf(n).flatMap(madeAs))];
/** For each kind, the most of any machine it is one of (`TIMES`): what its pace on a recipe is at most times its grade's. */
export const TIMES_MOST = Uint8Array.from(ALL_KINDS, (k) =>
  Math.max(...TIMES.subarray(k * KIND_COUNT, (k + 1) * KIND_COUNT)),
);
/** The recipes each kind of machine knows, in the table's order: its own, and those of the machines it makes as. */
export const MADE_BY: readonly (readonly Recipe[])[] = ALL_KINDS.map((k) => RECIPES_N.filter((r) => timesOf(k, r) > 0));
const MAKERS = Uint8Array.from(MADE_BY, (recipes) => (recipes.length > 0 ? 1 : 0));
/** Whether a kind of machine is one that makes things: one some recipe is made by. */
export const isMaker = (k: number): boolean => MAKERS[k] === 1;

/** Different stacks a machine's inputs can occupy at once. A recipe
 * must use everything in hand. Independent stores can mix freely. */
export const INPUT_STACKS = KIND_DEFS.map((d: KindDef, k) => {
  if (!d.rules.give) return 0;
  if (d.burns) return d.burns.fuels.length;
  if (isMaker(k)) return Math.max(...(MADE_BY[k] ?? []).map((r) => r.from.length));
  if (MIX_OF[k]) return 1;
  return GROW_OF[k]?.takes.length ?? ITEM_COUNT;
});
/** How many of a thing a recipe takes: 0 for a thing it does not use. */
export function needOf(r: Recipe, n: number): number {
  for (let p = 0; p < r.from.length; p++) if (r.from[p] === n) return r.need[p] ?? 0;
  return 0;
}
/** The most of a thing a machine of a kind keeps by it for some recipes: `BUFFER` recipes' worth for each machine it is, for the one that takes the most of it. */
export const holdsMost = (k: number, recipes: readonly Recipe[], n: number): number =>
  BUFFER * Math.max(0, ...recipes.map((r) => needOf(r, n) * timesOf(k, r)));

/** Everything that goes into a thing, all the way down to the ground, the thing itself included. */
export function partsOf(n: Item): Item[] {
  return [n, ...(recipeFor(n)?.from ?? []).flatMap(partsOf)];
}

/** The work in one of a thing: every tick a gatherer and every machine at grade 1 spends on it, all the way down; or as its table gives it. */
export function workOf(n: Item): number {
  const given = ITEM_INFO[n]?.work;
  if (given !== undefined) return given;
  const r = recipeFor(n);
  if (!r) return TICKS.gather;
  return r.ticks + r.from.reduce((sum, k, p) => sum + (r.need[p] ?? 0) * workOf(k), 0);
}

// ---------- goals: the nodes, then the research ----------

/** A node or a piece of research as the rules read it: what it wants delivered or studied, what it needs first, what it unlocks. */
export interface GoalInfo {
  readonly equipment?: Product | undefined;
  readonly id: string;
  readonly tier: number;
  readonly kind: "lesson" | "project" | "commission" | "research";
  /** A node's title, or the research's name. */
  readonly title: string;
  readonly want: Float64Array;
  readonly needs: readonly Goal[];
  readonly unlocks: Unlocks;
  /** Coins, for a node that pays. */
  readonly pay: number;
}
export const NODE_COUNT = NODES.length;
export const GOALS: readonly GoalInfo[] = [
  ...NODES.map((n): GoalInfo => ({
    id: n.id,
    tier: n.tier,
    kind: n.kind,
    title: n.title,
    want: countsOf(n.want),
    needs: (n.needs ?? []).map(goal),
    unlocks: n.unlocks,
    pay: n.pay ?? 0,
  })),
  ...RESEARCH.map((r): GoalInfo => ({
    id: r.id,
    equipment: r.equipment,
    tier: r.tier,
    kind: "research",
    title: r.name,
    want: countsOf(r.cost),
    needs: (r.needs ?? []).map(goal),
    unlocks: r.unlocks,
    pay: 0,
  })),
];
export const ALL_GOALS = all(GOALS.length, isGoal);
export const isNode = (g: Goal): boolean => g < NODE_COUNT;

/**
 * Research is paid in worth (13-12, the lead): a piece of research asks what its folios come to (`ASK`), and a Study
 * takes any good toward it at that good's worth (`ItemInfo.worth`, what an order pays for one): a load at what it holds,
 * nothing for a thing the town does not buy. Kept in tenths of worth, so that a tenth's worth of deadfall adds up exact.
 */
export const RESEARCH_WORTH: readonly number[] = Array.from({ length: ITEM_COUNT }, (_, n) => {
  const info = ITEM_INFO[n];
  if (!isItem(n) || info === undefined || info.unsold === true) return 0;
  const load = loadHolds(n);
  const each = load === null ? info.worth : load.n * (ITEM_INFO[load.thing]?.worth ?? 0);
  return Math.round(each * 10);
});
/** What a piece of research asks, in tenths of worth: what its folios come to (`RESEARCH_WORTH`); 0 for a node. */
export const ASK: readonly number[] = GOALS.map((info) =>
  info.kind !== "research" ? 0 : ALL_ITEMS.reduce((sum, n) => sum + (info.want[n] ?? 0) * (RESEARCH_WORTH[n] ?? 0), 0),
);
/** 1 for each goal that is a piece of research, paid in worth (`ASK`). */
const RESEARCH_GOAL = Uint8Array.from(GOALS, (info) => (info.kind === "research" ? 1 : 0));
/** Whether a goal is a piece of research, paid in worth (`ASK`). */
export function isResearch(g: Goal): boolean {
  return RESEARCH_GOAL[g] === 1;
}
/** The worth a piece of research has been given, in tenths: what it was given of each thing at that thing's worth. */
export function givenWorth(got: Float64Array | null | undefined): number {
  if (!got) return 0;
  let sum = 0;
  for (let n = 0; n < got.length; n++) {
    const c = got[n] ?? 0;
    if (c > 0) sum += c * (RESEARCH_WORTH[n] ?? 0);
  }
  return sum;
}
const LESSONS = ALL_GOALS.filter((g) => GOALS[g]?.kind === "lesson");
/** The lessons and the commission of each tier: those that open the next. */
const CLOSERS = ALL_GOALS.reduce<Goal[][]>((by, g) => {
  const info = GOALS[g];
  if (info && (info.kind === "lesson" || info.kind === "commission")) (by[info.tier] ??= []).push(g);
  return by;
}, []);

/** Everything named in some unlock, and in what a new yard has. */
const UNLOCKS = [START, ...GOALS.map((g) => g.unlocks)];
const most = (f: (u: Unlocks) => number | undefined): number => Math.max(0, ...UNLOCKS.map((u) => f(u) ?? 0));
/** The most of these any yard may have: tiles under a tunnel, blueprints, things in a crate, orders on the board. */
export const SPAN_MOST = most((u) => u.span);
// A span is kept in a signed byte (`spanByte`), a far mouth's below 0.
if (SPAN_MOST > 127) throw new Error("a tunnel runs under at most 127 tiles");
export const BLUEPRINTS_MOST = most((u) => u.blueprints?.count);
/** The largest box any blueprint holds, across and down. */
const [widest, tallest] = [most((u) => u.blueprints?.w), most((u) => u.blueprints?.h)];
export const BOX_MOST = { w: Math.max(BLUEPRINT.w, widest), h: Math.max(BLUEPRINT.h, tallest) } as const;
/**
 * How many places for blueprints any yard had before tier 5's plan room: a yard's check and its save
 * name a place past these only where it holds something, so a yard that uses none is as it was.
 */
export const BLUEPRINTS_BEFORE = 4;
export const CRATE_MOST = most((u) => u.crate);
export const HOOKS_MOST = most((u) => u.hooks);
/** The recipes some goal unlocks; every other is known from the start. */
const LOCKED = new Set(GOALS.flatMap((g) => (g.unlocks.recipes ?? []).map(item)));

/** What a yard may build, buy and use, worked out from what is done: the same for every yard with the same goals done. */
/**
 * Bytes read and never written. What is open is a value: a new one is made for each change (`openFor`,
 * `withDocks`, `raisedBy`), sharing these with the one it came from, and what was worked out from one
 * (`recipesFor`) holds for it as long as it is.
 */
export type Bytes = Omit<Readonly<Uint8Array>, "set" | "fill" | "copyWithin" | "sort" | "reverse">;

export interface Open {
  /** Commissions still waiting on a stage, by goal id. */
  readonly gates?: ReadonlyMap<string, string>;
  /** 1 for each goal done. */
  readonly done: Bytes;
  /** The highest tier open. */
  readonly tier: number;
  /** The highest grade of each kind that may be built: 0 for a kind not unlocked. */
  readonly kinds: Bytes;
  /** 1 for each thing whose recipe is known. */
  readonly recipes: Bytes;
  /** The highest step of the land open (`Unlocks.land`): a plot of that step or a lower one may be for sale. */
  readonly land: number;
  /** A bit for each tool. */
  readonly tools: number;
  readonly blueprints: number;
  readonly pieces: number;
  /** The most tiles across and down a blueprint's box holds. */
  readonly box: { readonly w: number; readonly h: number };
  readonly stops: number;
  readonly crate: number;
  /** How far a pylon reaches, in hundredths of its plain reach. */
  readonly reach: number;
  readonly depot: number;
  readonly span: number;
  /** The ticks the yard runs after its owner's last command. */
  readonly away: number;
  readonly hooks: number;
  readonly board: boolean;
  /** Whether a splitter may put one of its ways first, and turn its ways out to take things in. */
  readonly first: boolean;
  readonly ins: boolean;
  readonly joining: boolean;
  /** Whether redwoods may be felled; whether a tunnel's way in takes things in from its sides too. */
  readonly felling: boolean;
  readonly mouths: boolean;
  /** Whether the page may hand filled side orders over by itself (`Unlocks.autohand`). */
  readonly autohand: boolean;
  /** How many plots out from the plot you stand on you build (`Unlocks.range`). */
  readonly range: number;
  /** A bit for each rocket a launch pad may be set to, by its place in `ROCKETS_N` (`Unlocks.rockets`). */
  readonly rockets: number;
  /** Whether launches may be spent on endless research (`Unlocks.tracks`, `tracks.ts`). */
  readonly tracks: boolean;
  /** Whether a piece's clock may be set below 100%, and above it; and the overclock slots a yard has (`clocks.ts`). */
  readonly underclock: boolean;
  readonly overclock: boolean;
  readonly slots: number;
  /**
   * What a design may be (`designs.ts`): the largest room the commissions finished open (`DESIGN_ROOMS`), and the
   * highest tier finished, whose things and every earlier tier's a design may make; none before tier 6's. Boxes of
   * designs stand once it is.
   */
  readonly designs: DesignRoom | null;
}

/** What a member's finished commissions let a design be: tiles across and down (either way about), kinds in and out, and the highest tier of what it makes. */
export interface DesignRoom {
  readonly w: number;
  readonly h: number;
  readonly ins: number;
  readonly outs: number;
  readonly upTo: number;
}

/** The commission of each tier, by tier. */
const COMMISSIONS = ALL_GOALS.reduce<Goal[]>((by, g) => {
  const info = GOALS[g];
  if (info?.kind === "commission") by[info.tier] = g;
  return by;
}, []);

/** What a design may be with these goals done: the room of the highest tier whose commission is, or none before tier 6's. */
function designRoomOf(done: Bytes): DesignRoom | null {
  let upTo = -1;
  COMMISSIONS.forEach((g, tier) => {
    if (g !== undefined && done[g] === 1) upTo = Math.max(upTo, tier);
  });
  const room = DESIGN_ROOMS.findLast((r) => r.tier <= upTo);
  return room ? { w: room.w, h: room.h, ins: room.ins, outs: room.outs, upTo } : null;
}

/** A tool's bit in `Open.tools`. */
const toolBit = (t: Tool): number => 1 << TOOLS.indexOf(t);

/** The highest tier open with these goals done: the first always, and each next one once every lesson and commission of the one before it is done. */
function tierOf(done: Uint8Array): number {
  let t = 0;
  while (CLOSERS[t]?.every((g) => done[g] === 1)) t++;
  return t;
}

/** What `ready` reads of what is open: the goals that count as done, and the tier open. */
export type Readiness = Pick<Open, "done" | "tier" | "gates">;

/** What counts as done once `goals` are, a line grade's below a higher one included (`ladderDone`), and the tier that opens. */
function readinessOf(goals: readonly Goal[]): Readiness {
  const done = new Uint8Array(GOALS.length);
  for (const g of goals) done[g] = 1;
  ladderDone(done, goalNamed);
  return { done, tier: tierOf(done) };
}

/** What is open once some goals are done, in any order. */
export function openOf(goals: readonly Goal[]): Open {
  const { done, tier } = readinessOf(goals);
  const kinds = new Uint8Array(KIND_COUNT);
  const recipes = Uint8Array.from(ALL_ITEMS, (n) => (LOCKED.has(n) ? 0 : 1));
  let tools = 0;
  // From every goal that counts as done, a line grade's below a higher one included (`ladderDone`):
  // such a goal gives all it unlocks, not its grade alone (Brass fittings also grades the gatherer).
  const unlocks = [START, ...GOALS.flatMap((info, g) => (done[g] === 1 ? (info.unlocks ?? []) : []))];
  for (const u of unlocks) for (const k of u.kinds ?? []) kinds[kind(k)] = 1;
  for (const u of unlocks) {
    // A grade opens a kind only once the kind itself is unlocked: the wax grades the sorter before
    // the sorter is known.
    for (const [k, grade] of Object.entries(u.grades ?? {})) {
      const n = kindNamed(k);
      if (n !== null && grade !== undefined && kinds[n] !== 0) kinds[n] = Math.max(kinds[n] ?? 0, grade);
    }
    for (const r of u.recipes ?? []) recipes[item(r)] = 1;
    for (const t of u.tools ?? []) tools |= toolBit(t);
  }
  const top = (f: (u: Unlocks) => number | undefined): number => Math.max(0, ...unlocks.map((u) => f(u) ?? 0));
  const [wide, tall] = [top((u) => u.blueprints?.w), top((u) => u.blueprints?.h)];
  return {
    done,
    tier,
    kinds,
    recipes,
    land: top((u) => u.land),
    tools,
    blueprints: top((u) => u.blueprints?.count),
    pieces: top((u) => u.blueprints?.pieces),
    box: { w: Math.max(BLUEPRINT.w, wide), h: Math.max(BLUEPRINT.h, tall) },
    stops: top((u) => u.stops),
    crate: top((u) => u.crate),
    reach: top((u) => u.reach),
    depot: top((u) => u.depot),
    span: top((u) => u.span),
    away: top((u) => u.away) * 36_000,
    hooks: top((u) => u.hooks),
    board: unlocks.some((u) => u.board === true),
    first: unlocks.some((u) => u.first === true),
    ins: unlocks.some((u) => u.ins === true),
    joining: unlocks.some((u) => u.joining === true),
    felling: unlocks.some((u) => u.felling === true),
    mouths: unlocks.some((u) => u.mouths === true),
    autohand: unlocks.some((u) => u.autohand === true),
    range: top((u) => u.range),
    rockets: rocketsOpen(unlocks),
    tracks: unlocks.some((u) => u.tracks === true),
    underclock: unlocks.some((u) => u.underclock === true),
    overclock: unlocks.some((u) => u.overclock === true),
    slots: unlocks.reduce((n, u) => n + (u.slots ?? 0), 0),
    designs: designRoomOf(done),
  };
}

// ---------- what a yard may do ----------

/** Something a yard may be locked out of, as `locked` is asked it. */
export type Lock =
  /** Stand a piece of a kind at a grade (1 if not said). */
  | { readonly build: Kind; readonly grade?: number | undefined }
  /** Make a thing by its recipe: be told to make it, start it, take its parts in. */
  | { readonly make: Item }
  | { readonly use: Tool }
  /** Put one of a splitter's ways first, or turn one of its ways out to take things in. */
  | { readonly first: true }
  | { readonly ins: true }
  | { readonly joining: true }
  /** Fell a redwood. */
  | { readonly fell: true }
  /** Wide tunnel mouths: four-sided way in and turned far mouth. */
  | { readonly mouths: true }
  /** Hand a filled side order over by itself, as the page does with its switch on. */
  | { readonly autohand: true }
  /** Spend launches on endless research. */
  | { readonly tracks: true }
  /** Set a piece's clock below 100%, or above it. */
  | { readonly underclock: true }
  | { readonly overclock: true }
  /** Set a launch pad to a rocket, by its place in `ROCKETS_N`. */
  | { readonly rocket: number }
  /** Have this many cart stops standing. */
  | { readonly stops: number }
  /** Keep a blueprint in a place, of so many pieces in a box of so many tiles across and down. */
  | { readonly blueprint: number; readonly pieces?: number; readonly w?: number; readonly h?: number };

/** The same goal that opens a thing supplies its name and tier on the card and in the refusal.
 * Make these lines once. Even choosing a grade on an open yard asks about every higher grade. */
function unlockStep(by: GoalInfo, purpose?: string): string {
  const action =
    by.kind === "research"
      ? `study "${by.title}" in tier ${by.tier}`
      : by.kind === "lesson"
        ? `finish the lesson "${by.title}"`
        : `finish the tier ${by.tier} ${by.kind} "${by.title}"`;
  return purpose ? `${purpose}, ${action}` : action.charAt(0).toUpperCase() + action.slice(1);
}

function opensWith(gives: (u: Unlocks) => boolean | undefined, purpose?: string): string {
  const by = GOALS.find((g) => gives(g.unlocks));
  if (!by) throw new Error(`Missing unlock for ${purpose ?? "a locked action"}`);
  return unlockStep(by, purpose);
}

const FLAGS = [
  ["first", "first", "To put a way first"],
  ["ins", "ins", "To turn a splitter's ways in"],
  ["joining", "joining", "To join machines"],
  ["fell", "felling"],
  ["mouths", "mouths"],
  ["autohand", "autohand", "To hand orders over automatically"],
  ["tracks", "tracks", "To start endless research"],
  ["underclock", "underclock", "To set a clock below 100%"],
  ["overclock", "overclock", "To set a clock above 100%"],
] as const;
const FLAG_LOCKS = FLAGS.map(([ask, open, purpose]) => ({
  ask,
  open,
  why: opensWith((u) => u[open], purpose),
}));

const TOOL_LOCKS = new Map(
  TOOLS.map((t) => [
    t,
    opensWith((u) => u.tools?.includes(t), t === "paint" ? "To paint" : t === "select" ? "To use Select" : undefined),
  ]),
);
const BLUEPRINT_LOCK = opensWith((u) => u.blueprints?.count === 1, "To save blueprints");
const RECIPE_LOCKS = ALL_ITEMS.map((k) =>
  LOCKED.has(k) ? opensWith((u) => u.recipes?.includes(itemName(k)), `To make ${ITEM_INFO[k]?.many}`) : null,
);
const kindWord = (k: Kind): string => (KIND_INFO[k]?.name ?? "").toLowerCase();
const BUILD_LOCKS = ALL_KINDS.map((k) => {
  if (k === CARTDOCK || k === UNPACKER) return `Take an outpost to use the ${kindWord(k)}`;
  if (FIXED[k] || k === BOX || START.kinds?.includes(kindName(k))) return null;
  return opensWith((u) => u.kinds?.includes(kindName(k)));
});
// Goal order isn't grade order. A grant of grade III can also be the first way to build II.
const GRADE_LOCKS = ALL_KINDS.map((k) => {
  if (!isGraded(k)) return [];
  const name = kindName(k);
  const grades = GOALS.filter((g) => g.unlocks.grades?.[name]).toSorted(
    (a, b) => (a.unlocks.grades?.[name] ?? 0) - (b.unlocks.grades?.[name] ?? 0),
  );
  return Array.from({ length: TOP + 1 }, (_, grade) => {
    if (grade < 2) return undefined;
    const by = grades.find((g) => (g.unlocks.grades?.[name] ?? 0) >= grade);
    return by && unlockStep(by, `For a grade ${grade} ${kindWord(k)}`);
  });
});

const ROCKET_LOCKS = ROCKETS_N.map((r) => (r.withPad ? null : opensWith((u) => u.rockets?.includes(r.id))));
/** A pad starts with the plain rockets. Each other rocket names the research that opens it. */
export function rocketLocked(open: Pick<Open, "rockets">, n: number): string | null {
  const r = PAD_ROCKETS[n];
  if (!r) return "A launch pad launches no such rocket";
  if (n >= ROCKETS_N.length) return rocketOpen(open, n) ? null : "No stage needs that flight";
  return rocketOpen(open, r.n) ? null : (ROCKET_LOCKS[n] ?? "Build a launch pad first");
}

/** A tool used with another: an area is raised, and the whole yard kept, with Select. */
const TOOL_WITH: Partial<Record<Tool, Tool>> = { upgrade: "select", whole: "select" };

/**
 * Why a yard may not do something yet, or nothing if it may: the one place that says which kinds of
 * piece it may build and to what grade, what its machines may make, which tools it may use, whether
 * a splitter may put a way first or take things in by its ways out, and how many cart stops and blueprints it may have. Everything
 * that builds, sets, makes, takes in, keeps or reads a yard back asks it.
 */
export function locked(open: Open, ask: Lock): string | null {
  if ("build" in ask) {
    const g = gradeOf(ask.build, ask.grade);
    // A box stands once designs are open (`Open.designs`), at its one grade.
    if (ask.build === BOX)
      return open.designs === null
        ? "Modular Machines open once tier 6's commission is finished"
        : g > 1
          ? "A Modular Machine has one grade"
          : null;
    const top = open.kinds[ask.build] ?? 0;
    if (top === 0) return BUILD_LOCKS[ask.build] ?? `The ${kindWord(ask.build)} cannot be built`;
    return g > top ? (GRADE_LOCKS[ask.build]?.[g] ?? `The ${kindWord(ask.build)} has no grade ${g}`) : null;
  }
  if ("make" in ask) {
    // A thing a mix gives is made where its maker may stand.
    const r = OWN[ask.make];
    const many = ITEM_INFO[ask.make]?.many ?? "";
    if (!r) return `Nothing makes ${many}`;
    return open.recipes[ask.make] === 1
      ? locked(open, { build: r.by })
      : (RECIPE_LOCKS[ask.make] ?? `Nothing makes ${many}`);
  }
  if ("use" in ask) {
    const first = TOOL_WITH[ask.use];
    const before = first === undefined ? null : locked(open, { use: first });
    if (before !== null) return before;
    return (open.tools & toolBit(ask.use)) === 0 ? (TOOL_LOCKS.get(ask.use) ?? "No such tool") : null;
  }
  if ("stops" in ask)
    return ask.stops > open.stops ? `The yard may have ${open.stops} cart stop${open.stops === 1 ? "" : "s"}` : null;
  if ("rocket" in ask) return rocketLocked(open, ask.rocket);
  if ("blueprint" in ask) return blueprintLocked(open, ask);
  const flag = FLAG_LOCKS.find((f) => f.ask in ask);
  return flag && !open[flag.open] ? flag.why : null;
}

/** Why a yard may not keep a blueprint in a place, of so many pieces in a box of so many tiles. */
function blueprintLocked(open: Open, ask: Extract<Lock, { blueprint: number }>): string | null {
  const { blueprint: slot, pieces = 0, w = 0, h = 0 } = ask;
  if (open.blueprints === 0) return BLUEPRINT_LOCK;
  if (slot < 0 || slot >= open.blueprints) return "There is no such blueprint";
  if (pieces > open.pieces) return `A blueprint holds at most ${open.pieces} pieces. This is ${pieces}`;
  if (w > open.box.w || h > open.box.h)
    return `A blueprint is at most ${open.box.w} tiles by ${open.box.h}. This is ${w} by ${h}`;
  return null;
}

/** What `recipesFor` has worked out for each value of what is open, by kind: never changed in place (`Bytes`), so never stale. */
const RECIPES_FOR = new WeakMap<Open, (readonly Recipe[])[]>();

/** The recipes a kind of machine may make, in the table's order, as `locked` says: worked out once for each value of what is open. */
export function recipesFor(open: Open, k: number): readonly Recipe[] {
  const made = RECIPES_FOR.get(open) ?? [];
  RECIPES_FOR.set(open, made);
  return (made[k] ??= (MADE_BY[k] ?? []).filter((r) => locked(open, { make: r.out }) === null));
}

/** The highest grade of a kind that may be built, as `locked` says: 0 for a kind not unlocked. */
export function highest(open: Open, k: Kind): number {
  for (let g = TOP; g > 0; g--) if (locked(open, { build: k, grade: g }) === null) return g;
  return 0;
}

/**
 * Whether a goal may be taken up now, a node into hand or research into the line: not done, its
 * tier open, what it needs done, and for a lesson, every lesson before it done.
 */
export function ready(open: Readiness, g: Goal): boolean {
  const info = GOALS[g];
  if (!info || open.done[g] === 1 || info.tier > open.tier || open.gates?.has(info.id)) return false;
  if (info.kind === "lesson" && LESSONS.some((l) => l < g && open.done[l] !== 1)) return false;
  return info.needs.every((n) => open.done[n] === 1);
}

/**
 * Every goal of the tiers below `tier`, in an order play could have done them: each the first that is
 * ready. Asked only what `ready` reads (`readinessOf`), not all that is open: the board's tiers made
 * from it (`itemTier`) took 40 to 56 ms of a page's opening.
 */
export function goalsBelow(tier: number): Goal[] {
  const done: Goal[] = [];
  const next = (): Goal | undefined => {
    const open = readinessOf(done);
    return ALL_GOALS.find((g) => (GOALS[g]?.tier ?? 0) < tier && ready(open, g));
  };
  for (let g = next(); g !== undefined; g = next()) done.push(g);
  return done;
}

/** The node that comes into hand by itself: the next lesson, else the commission of the highest tier open, else none. */
export const nextHand = (open: Open): Goal | -1 =>
  LESSONS.find((g) => open.done[g] !== 1) ?? (CLOSERS[open.tier] ?? []).find((g) => ready(open, g)) ?? -1;
