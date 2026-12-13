/**
 * The planner: what pieces make, burn, carry and need a minute, worked out from the tables alone, for
 * a card to show, for the yard's books (`status.ts`'s `machineRate` and `flow`, which scale it by the yard's
 * power) and for balancing. Every piece is taken as working every tick, with power enough and nothing
 * held up; nothing that moves the yard reads it.
 */
import { ACROSS, TICKS } from "./content/machines.ts";
import { EARLY_TIER_MINUTES, TIER_TARGETS } from "./content/tiers.ts";
import { gatheredAt, type Land } from "./land.ts";
import { CHARGED, ROCKET_OF } from "./launch.ts";
import {
  ALL_ITEMS,
  CARRY,
  GATHERING,
  GOALS,
  GROW_OF,
  grownIn,
  type Item,
  ITEM_INFO,
  type Kind,
  loadHolds,
  MIX_OF,
  PACE,
  type Recipe,
  recipeFor,
  timesOf,
  WORK_OF,
} from "./tables.ts";

/** Ticks in a minute. */
export const MINUTE = 600;

/**
 * How many times a minute a piece of a kind and grade finishes: a gatherer's thing, a machine's
 * recipe, a Study's folio. The work in one is the kind's own (`KindDef.work`), or else the recipe's,
 * done as many times as fast as the recipe's own machine as the kind is that many of it (`timesOf`).
 */
export function makes(k: Kind, grade: number, r: Recipe | null): number {
  const own = WORK_OF[k] ?? 0;
  const work = own > 0 ? own : (r?.work ?? 0);
  const times = own > 0 || !r ? 1 : timesOf(k, r);
  return work > 0 ? (MINUTE * (PACE[grade] ?? 0) * times) / work : 0;
}

/**
 * The work in gathering one of each thing, in half-ticks: its own time where its table says
 * (`ItemInfo.gather`: star crystal, 1,500 ticks), else a gatherer's (`TICKS.gather`).
 */
export const GATHER_WORK = Uint16Array.from(ALL_ITEMS, (n) => (ITEM_INFO[n]?.gather ?? TICKS.gather) * 2);

/** How many of a thing from the ground a gatherer of a grade gathers a minute, at the thing's own pace (`GATHER_WORK`): a load at what it holds' pace. */
export function gathers(n: number, grade: number): number {
  const work = GATHER_WORK[n] ?? WORK_OF[GATHERING] ?? 0;
  return work > 0 ? (MINUTE * (PACE[grade] ?? 0)) / work : 0;
}

/**
 * What a gatherer of a grade on the tile `i` finishes a minute flat out, at 100%: what lies under it,
 * or on a seam its loads (`gatheredAt`). The one count of a gatherer's things a minute: its card, its
 * flow and its Clock card's rows read it, and `inThings` says what loads are in things.
 */
export const gathersAt = (land: Land, i: number, grade: number): number => gathers(gatheredAt(land, i), grade);

/** What `perMinute` of the thing `n` is in things from the ground: a load's, times what it holds; anything else, itself. */
export const inThings = (n: number, perMinute: number): number => perMinute * (loadHolds(n)?.n ?? 1);

/** How many runs a minute a kind that grows a thing (`GROW_OF`) makes at a grade, flat out: each takes 1 of each of what it takes. */
export function growPerMinute(k: Kind, grade: number): number {
  const g = GROW_OF[k];
  return g ? (MINUTE * (PACE[grade] ?? 0)) / g.work : 0;
}

/** How many of what it grows a kind gives a minute for each run, on the whole: 3 for every 2 runs of a grower. */
export function grownPerRun(k: Kind): number {
  const g = GROW_OF[k];
  return g ? grownIn(g) / g.extraEvery : 0;
}

/** How many pieces of deadfall a minute a boiler burns while it makes power, at any grade. */
export const burned = (): number => MINUTE / TICKS.burn;

/** The share of what a kind that breaks a mix gives that is a thing: 8 in 20 of a breaker's are copper; 0 for a thing it never gives. */
export function mixShare(k: Kind, n: Item): number {
  const gives = MIX_OF[k]?.gives ?? [];
  return gives.length === 0 ? 0 : gives.filter((g) => g === n).length / gives.length;
}

/**
 * How many things a kind that breaks a mix gives a minute at a grade, flat out: one for each of what it
 * breaks (`MIXES`), a run of its own mix's work at its grade's pace. Read from its own mix, not from how
 * a thing it gives is planned, since a second mix may give that thing too (the scrap smelter, beside
 * the breaker): the same figures for the breaker and the still as their planned shares gave.
 */
export function mixPerMinute(k: Kind, grade: number): number {
  const m = MIX_OF[k];
  return m && m.work > 0 ? (MINUTE * (PACE[grade] ?? 0)) / m.work : 0;
}

/**
 * How many things a minute a line of belt of a grade carries, fed flat out, and a tunnel, splitter,
 * joiner or sorter of that grade in it: each moves `CARRY[grade]` twenty-fourths of a tile (`ACROSS`)
 * per tick along its 1D transport line, giving exact throughput from 150/min (grade 1) to 2,400/min (grade 9).
 */
export function carried(grade: number): number {
  const pace = CARRY[grade] ?? 0;
  return pace > 0 ? (MINUTE * pace) / ACROSS : 0;
}

/**
 * What a machine of a grade (the recipe's own, unless it says) needs of each part a minute to make a
 * recipe flat out, or to make `made` of it a minute (where the belt it hands to carries less).
 */
export function needs(
  grade: number,
  r: Recipe,
  by: Kind = r.by,
  made = makes(by, grade, r),
): { item: Item; perMinute: number }[] {
  return r.from.map((item, p) => ({ item, perMinute: made * (r.need[p] ?? 0) }));
}

/**
 * What makes a thing, and by which recipe (`recipeFor`): a gatherer, by none, for a thing from the
 * ground; else the machine of the recipe that makes it, its own thing or beside it. A recipe makes one
 * of its by-product with each of its own (`Recipe.also`), so the machines a pace of either takes are the same.
 */
export const makerOf = (n: Item): { kind: Kind; recipe: Recipe | null } => {
  const r = recipeFor(n);
  return { kind: r ? r.by : GATHERING, recipe: r };
};

/**
 * For each part a machine of a grade (the recipe's own, unless it says) needs to make a recipe flat
 * out (or `made` of it a minute), how many of the piece before it that is, each at `before`.
 */
export function feeders(
  grade: number,
  r: Recipe,
  before = grade,
  by: Kind = r.by,
  made = makes(by, grade, r),
): { item: Item; kind: Kind; count: number }[] {
  return needs(grade, r, by, made).map(({ item, perMinute }) => {
    const { kind, recipe } = makerOf(item);
    return { item, kind, count: perMinute / makes(kind, before, recipe) };
  });
}

/** One step of a tree: how many of a piece make a thing at a pace, and what feeds them. */
export interface Branch {
  readonly item: Item;
  readonly kind: Kind;
  readonly count: number;
  readonly perMinute: number;
  readonly from: readonly Branch[];
}

/**
 * The whole tree of machines and gatherers that makes `perMinute` of a thing, every piece at `grade`.
 * What is made at once, at no work (a launch), takes one of its maker however fast it is fed.
 */
export function tree(n: Item, perMinute: number, grade = 1): Branch {
  const { kind, recipe } = makerOf(n);
  const count = recipe?.work === 0 ? Math.min(1, perMinute) : perMinute / makes(kind, grade, recipe);
  const from = !recipe ? [] : recipe.from.map((part, p) => tree(part, perMinute * (recipe.need[p] ?? 0), grade));
  return { item: n, kind, count, perMinute, from };
}

/** Every piece a tree takes below its root, summed by kind and thing, in the order the tree first names each. */
export function bill(b: Branch): { item: Item; kind: Kind; count: number }[] {
  const out: { item: Item; kind: Kind; count: number }[] = [];
  const add = (f: Branch): void => {
    const same = out.find((o) => o.item === f.item && o.kind === f.kind);
    if (same) same.count += f.count;
    else out.push({ item: f.item, kind: f.kind, count: f.count });
    f.from.forEach(add);
  };
  b.from.forEach(add);
  return out;
}

/**
 * The grade III line-hours of `count` of a thing (SPEC-2 0.6): each at what one grade III machine of its
 * maker makes of it a minute. A rocket, which a launch pad launches at once, counts as its parts, its
 * charged cells as the cells they are charged from: 1.78 line-hours a rocket.
 */
export function lineHours(n: Item, count: number): number {
  const rocket = ROCKET_OF[n];
  if (!rocket) {
    const { kind, recipe } = makerOf(n);
    return count / makes(kind, 3, recipe) / 60;
  }
  const cells = lineHours(CHARGED.plain, rocket.cells * count);
  return rocket.parts.reduce((sum, p) => sum + lineHours(p.item, p.need * count), cells);
}

/**
 * All a tier's goals want of each thing, by tier and then thing: what they want, and everything down
 * the trees that make it (`tree`, each thing counted wherever it is wanted, grown or dug).
 */
const TIER_WANTS: readonly Float64Array[] = (() => {
  const tiers = Math.max(...GOALS.map((g) => g.tier)) + 1;
  const wants = Array.from({ length: tiers }, () => new Float64Array(ALL_ITEMS.length));
  const add = (b: Branch, into: Float64Array): void => {
    into[b.item] = (into[b.item] ?? 0) + b.perMinute;
    for (const f of b.from) add(f, into);
  };
  for (const g of GOALS)
    for (const n of ALL_ITEMS) {
      const want = g.want[n] ?? 0;
      const into = wants[g.tier];
      if (want > 0 && into !== undefined) add(tree(n, want), into);
    }
  return wants;
})();

/**
 * The tier whose goals first want each thing, by its number: anything a goal of that tier wants, or
 * anything down the tree that makes it (`tree`: what makes what it wants, all the way to the ground).
 * An outpost's offer says when its town's things are first wanted (`docs/COUNTRY.md` 10); null for a
 * thing no goal wants.
 */
export const FIRST_WANTED: readonly (number | null)[] = ALL_ITEMS.map((n) => {
  const tier = TIER_WANTS.findIndex((wants) => (wants?.[n] ?? 0) > 0);
  return tier < 0 ? null : tier;
});

/**
 * How many of a thing a tier's goals want a minute: all they want of it, anywhere down the trees that
 * make what they want (`TIER_WANTS`), over the tier's length as it is pitched (the middle of
 * `TIER_TARGETS`'); null for a tier with no length (before tier 5).
 */
export function wantedPerMinute(tier: number, n: Item): number | null {
  const target = TIER_TARGETS[tier];
  if (target === undefined) return null;
  return (TIER_WANTS[tier]?.[n] ?? 0) / ((target.minutes[0] + target.minutes[1]) / 2);
}

/** The middle of how long a tier is meant to take, in minutes (`EARLY_TIER_MINUTES`, `TIER_TARGETS`); null for none. */
function tierMinutes(tier: number): number | null {
  const range = TIER_TARGETS[tier]?.minutes ?? EARLY_TIER_MINUTES[tier];
  return range === undefined ? null : (range[0] + range[1]) / 2;
}

/**
 * How many of each thing a yard of each tier makes a minute, by tier and then thing: all its tier's goals want of it
 * over the tier's length (`tierMinutes`), and never less than a tier before it, since a yard keeps the lines it built.
 */
const MADE: readonly Float64Array[] = (() => {
  const made: Float64Array[] = [];
  for (let t = 0; t < TIER_WANTS.length; t++) {
    const row = new Float64Array(ALL_ITEMS.length);
    const minutes = tierMinutes(t);
    const before = made[t - 1];
    for (const n of ALL_ITEMS)
      row[n] = Math.max(before?.[n] ?? 0, minutes === null ? 0 : (TIER_WANTS[t]?.[n] ?? 0) / minutes);
    made.push(row);
  }
  return made;
})();

/** How many of thing `n` a yard of `tier` makes a minute, as the tiers are pitched (`MADE`): a tier past the last as the last. */
export const madePerMinute = (tier: number, n: Item): number =>
  MADE[Math.max(0, Math.min(tier, MADE.length - 1))]?.[n] ?? 0;
