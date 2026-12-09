/**
 * A site's land: `siteLand(region, site, rule)` gives the parts the
 * factory makes a land from (`LandParts`, which `landOf` takes) for a site of the plan. It is pure:
 * the same site and rule give the same parts, byte for byte, and a rule of another version another
 * land. It runs once, when a site is taken, and what it gives is kept and never made again.
 *
 * The box is the site's box. Water in it outside the outline stays water, shallows forded, so a
 * waterwheel may stand on a bank; every other tile outside the outline is on no plot and holds
 * nothing. The stamp (`stamp.ts`) is laid tile for tile, and its stream carried on into the site
 * (`stream.ts`); the rest of the outline is divided into
 * natural plots (`grow.ts`), whose rings, prices and clearings follow the guild land's (`rings.ts`),
 * in which the seed's ground and the rule's beds are laid (`deposits.ts`), and which are named for
 * what they are (`names.ts`). The plots are numbered the stamp's first, in the guild land's order (a new yard's
 * oval yard plot, then its role plots), then the natural plots ring by ring, the nearest the depot first.
 */
import { hashU } from "@sequoia-leaf/core/plane.ts";
import {
  asMade,
  item,
  LAND,
  type LandParts,
  NONE,
  type PlotParts,
  reachedPlots,
  type Yard,
  YARD_PLOT,
} from "@sequoia-leaf/factory";
import type { Parcel, Region } from "@sequoia-leaf/land";
import type { Site, World } from "@sequoia-leaf/world";

import { type FirstRing, type Held, type Laid, layDeposits, layHouse } from "./deposits.ts";
import {
  DEPOT_FROM,
  FIRST_BEDS,
  FIRST_REDWOODS,
  GROWN_YARD,
  grownYard,
  HOMESTEAD,
  ROLE_IDS,
  ROLE_REDWOODS,
  rolePlotsOn,
  STREAM_BANKS,
  STREAM_NEAR,
  STREAM_ROOM,
} from "./first.ts";
import { SEED, type SiteGround, siteGround, treesAround } from "./ground.ts";
import { besideOf, type Grown, growPlots } from "./grow.ts";
import { type Facts, Namer } from "./names.ts";
import { pricesOf } from "./rings.ts";
import { type DepositName, DEPOSITS, homeRule, noDeposits, Refusal, type SiteRule } from "./rule.ts";
import { type Laying, layStamp, ringBoxOf, stampOn, stampSize } from "./stamp.ts";
import { poolsFor, streamOn, streamThrough } from "./stream.ts";

/** Kinds of ground a natural plot's border runs between (`grow.ts`): open ground, wood and water. */
const KIND = { open: 0, wood: 1, water: 2 } as const;
/** Tiles of wood among the 5 by 5 round a tile for it to count as wood where plots meet: so a lone tree is no edge. */
const WOODED = 13;

/**
 * The most plots a land whose natural plots are grown larger holds (`grownWithin`): well inside both
 * the rules' 250 (`SiteRule.plots.most`) and the 254 a land record can number. Growth lands within a
 * few plots of what its size asks, so a land regrown to this never comes near either.
 */
export const REGROWN_MOST = 200;
/** How many times plots are grown larger, at most, before a land is given up; each time at least a twentieth larger. */
const REGROWINGS = 12;

/**
 * Natural plots grown on a field for a land of `first` plots before them: of the rule's size, as every
 * land has always been made; and only where those would be more than the rule allows (a large
 * outline), grown larger, their size following the field's tiles, until the land holds at most
 * `REGROWN_MOST`. So a land that could be made before is made the same, byte for byte.
 */
function grownWithin(
  field: Parameters<typeof growPlots>[0],
  rule: SiteRule,
  salt: number,
  first: number,
  ringAt?: (x: number, y: number) => number,
): Grown {
  const { near } = rule.plots;
  const nearAt = (i: number): boolean => {
    const ring = ringAt?.(i % field.w, Math.floor(i / field.w)) ?? 0;
    return ring >= 1 && ring <= (near?.rings ?? 0);
  };
  const grow = (about: number): Grown =>
    growPlots(
      field,
      about,
      rule.plots.least,
      salt,
      near === undefined || ringAt === undefined
        ? null
        : { about: Math.round((near.about * about) / rule.plots.about), at: nearAt },
    );
  const grown = grow(rule.plots.about);
  if (first + grown.count <= rule.plots.most) return grown;
  let [about, regrown] = [rule.plots.about, grown];
  for (let k = 0; k < REGROWINGS && first + regrown.count > REGROWN_MOST; k++) {
    // As many times larger as there are too many, rounded up, and at least a twentieth: plots' count
    // follows their size, though not a plot at a time.
    about = Math.max(Math.ceil(about * 1.05), Math.ceil((about * regrown.count) / Math.max(1, REGROWN_MOST - first)));
    regrown = grow(about);
  }
  return regrown;
}

/** The parts of a site's land under a rule. The site's town's part must be in the region's plan. */
export const siteLand = (region: Region, site: Parcel, rule: SiteRule): LandParts =>
  landParts(siteGround(region, site), rule);

/**
 * A site's land under a rule, or why it cannot be made (`Refusal`, in a player's words): a site whose land cannot be
 * made for a yard is not offered to it. Anything else thrown is a fault, and is thrown on.
 */
export function landOr(g: SiteGround, rule: SiteRule): LandParts | { readonly refused: string } {
  try {
    return landParts(g, rule);
  } catch (e) {
    if (e instanceof Refusal) return { refused: e.message };
    throw e;
  }
}

/** `landOr` on a site of a plan whose town part is added. */
export const siteLandOr = (region: Region, site: Parcel, rule: SiteRule): LandParts | { readonly refused: string } =>
  landOr(siteGround(region, site), rule);

/**
 * The rule a yard's land is made under: the plots it has reached and its yard plot's shape; a new yard's for none, or
 * for one still as it was made on the guild land (`asMade`), which `placeOn` sets on it whole.
 */
export const yardRule = (y: Yard | null): SiteRule =>
  y === null || asMade(y) ? homeRule() : homeRule(reachedPlots(y), grownYard(y.land));

/** The box a rule's stamp needs on a site (`stampSize`): the homestead and every guild plot it has reached; a new yard's, the homestead's. */
export function ruleNeeds({ stamp }: SiteRule): { readonly w: number; readonly h: number } {
  return stampSize(stamp === null || stamp.grown ? HOMESTEAD : withHomestead(stamp.reached));
}

/** The box a yard's stamp needs on a site (`ruleNeeds` of `yardRule`). */
export const yardNeeds = (y: Yard | null): { readonly w: number; readonly h: number } => ruleNeeds(yardRule(y));

/**
 * Whether a home site holds a yard that needs `need` (`yardNeeds`): its yard box (`Site.yard`, by the gate, wholly on its
 * own land) is at least that both ways. Every home site holds a new yard. The take refuses `too_small` exactly where it
 * does not, without making the site's land; the page offers and suggests only the sites it holds.
 */
export const fits = (
  site: { readonly yard: { readonly w: number; readonly h: number } },
  need: { readonly w: number; readonly h: number },
): boolean => site.yard.w >= need.w && site.yard.h >= need.h;

/**
 * The home suggested for a yard that needs `need` (`yardNeeds`): of the home sites `taken` leaves free that fit it, those
 * whose yard box is the smallest that fits, and of those the one nearest the capital's square. A small yard so never takes
 * a site only a large one fits while a smaller one is free. The page's suggestion and the rehearsal's both.
 */
export function suggestedHome(
  w: World,
  need: { readonly w: number; readonly h: number },
  taken: (site: Site) => boolean,
): Site | undefined {
  const capital = w.towns.find((t) => t.kind === "capital") ?? w.towns[0];
  if (capital === undefined) return undefined;
  const [cx, cy] = [capital.square.x + capital.square.w / 2, capital.square.y + capital.square.h / 2];
  const order = (s: Site): readonly [number, number] => [
    s.yard.w * s.yard.h,
    Math.hypot(s.x + s.w / 2 - cx, s.y + s.h / 2 - cy),
  ];
  let best: { site: Site; by: readonly [number, number] } | undefined;
  for (const site of w.sites) {
    if (site.kind !== "home" || taken(site) || !fits(site, need)) continue;
    const by = order(site);
    if (best === undefined || by[0] < best.by[0] || (by[0] === best.by[0] && by[1] < best.by[1])) best = { site, by };
  }
  return best?.site;
}

/**
 * The guild plots a yard on the guild's 16 by 12 is stamped with: the whole homestead, the yard plot and the first
 * ring, owned or not (the 12-05 rule, kept for existing members' yards, so nothing of their first hour changes), and
 * whatever else it holds. Its natural plots start outside the homestead.
 */
const withHomestead = (reached: readonly string[]): string[] => [...new Set([...HOMESTEAD, ...reached])];

/** The parts of a land made from a site's ground under a rule. */
export function landParts(g: SiteGround, rule: SiteRule): LandParts {
  if (rule.stamp === null) return outpostParts(g, rule);
  if (rule.stamp.grown) return grownParts(g, rule);
  const stamp = stampOn(g, withHomestead(rule.stamp.reached));
  if (stamp === null) throw new Refusal("This site has no room for your yard.");
  const on = layingOf(g);
  const guild = layStamp(on, stamp);
  const salt = hashU(g.salt, rule.version, 0x5174e);
  streamOn(on, g, salt);
  const ringAt = ringBoxOf(stamp);
  const free = Uint8Array.from(g.inside, (v, i) => (v === 1 && on.plot[i] === NONE ? 1 : 0));
  const grown = grownWithin(fieldOf(g, on, free), rule, salt, guild.plots.length, ringAt);
  return naturalOn(g, on, { ...grown, last: stamp.ring }, guild, rule, salt, ringAt);
}

/** The guild yard plot as a new yard's land lists it, first: its name, price, ring and step. */
const YARD_PARTS: PlotParts = (() => {
  const p = LAND.plots.find((q) => q.id === YARD_PLOT);
  if (p === undefined) throw new Error("The guild land has no yard plot.");
  const { id, name, why, price, ring, step } = p;
  return { id, name, why, price, ring, step };
})();

/**
 * A new yard's land, or the land a yard on the grown yard plot moves to (`first.ts`): no guild plot. Where the guild
 * homestead would lie, the grown yard plot stamped round the depot; natural plots over the rest, ringed by the
 * homestead's box; a stream, and what the guild first ring holds, laid where every goal of tiers 0 to 3 opens no more
 * plots and Coins than on the guild land (`rolePlotsOn`, `FIRST_BEDS`). Refuses a site that cannot carry all of it.
 */
function grownParts(g: SiteGround, rule: SiteRule): LandParts {
  const box = stampOn(g, HOMESTEAD);
  if (box === null) throw new Refusal("This site has no room for a new yard's first land.");
  const on = layingOf(g);
  const salt = hashU(g.salt, rule.version, 0x5174e);
  const depot: [number, number] = [box.x + DEPOT_FROM[0], box.y + DEPOT_FROM[1]];
  const [ox, oy] = [depot[0] - GROWN_YARD.depot[0], depot[1] - GROWN_YARD.depot[1]];
  for (const t of GROWN_YARD.tiles) {
    const i = (oy + t.dy) * g.w + ox + t.dx;
    on.plot[i] = 0;
    on.deposit[i] = t.deposit;
  }
  return firstRingOn(g, on, { plots: [YARD_PARTS], depot }, rule, salt, ringBoxOf(box));
}

/**
 * A new yard's land past its oval yard plot (`first`): a role plot for each guild role (`ROLES`), grown beside it and
 * priced as that guild plot; the stream through the stream's plot, with the guild's banks on the yard's side; natural
 * plots over the rest, ringed by the homestead's box; then what lies in them, the role plots given what their guild plots
 * hold (`FIRST_BEDS`), each within the guild's belt distance of the depot, and the first ring the guild's redwoods.
 */
function firstRingOn(
  g: SiteGround,
  on: Laying,
  first: { readonly plots: readonly PlotParts[]; readonly depot: readonly [number, number] },
  rule: SiteRule,
  salt: number,
  ringAt: (x: number, y: number) => number,
): LandParts {
  const { depot } = first;
  // The role plots first, beside the yard plot; then natural plots over the rest, numbered after them.
  const free = Uint8Array.from(g.inside, (v, i) => (v === 1 && on.plot[i] === NONE ? 1 : 0));
  const roles = rolePlotsOn(
    g,
    Uint8Array.from(on.plot, (p) => (p === NONE ? 0 : 1)),
    free,
    salt,
  );
  const rest = grownWithin(fieldOf(g, on, free), rule, salt, first.plots.length + roles.length, ringAt);
  const of = Int32Array.from(rest.of, (p) => (p >= 0 ? p + roles.length : -1));
  roles.forEach((tiles, k) => tiles.forEach((i) => (of[i] = k)));
  const count = rest.count + roles.length;
  const rings = ringsOf(of, count, on.plot, g, 0, ringAt).map((r, p) => (p < roles.length ? 1 : r));
  const [opener, stream, resin] = [0, 1, 2];
  // The stream through its plot from the first start that leaves the plot the guild Stream Bend's room and banks on the
  // yard's side; each other tried in turn, the land as it was.
  const banked = roles[stream] ?? [];
  const yardRoom = (): number => {
    const side = yardSide(g, on, of, [stream]);
    return banked.filter((i) => side[i] === 1).length;
  };
  // Room for Stream Bend's sand by the yard: its nearest tiles by belt over the stream's plot, as near all told.
  const sand = FIRST_BEDS.find((b) => b.d === "sand" && b.role === "stream");
  const sandFits = (): boolean => {
    if (sand === undefined) return true;
    const belt = beltSteps(g, on, of, depot, [stream]);
    const near = banked.flatMap((i) => ((belt[i] ?? -1) >= 0 ? [belt[i] ?? 0] : [])).toSorted((a, b) => a - b);
    return near.length >= sand.sided && near.slice(0, sand.sided).reduce((a, d) => a + d, 0) <= sand.sidedSteps;
  };
  // The stream leaves resin's plot room for its beds that a belt reaches (it may lie by the stream's alone).
  const resinNeeds = FIRST_BEDS.reduce((a, b) => a + (b.role === "resin" ? b.sided : 0), 0);
  const resinReached = (): boolean => {
    const belt = beltSteps(g, on, of, depot, [opener, stream, resin]);
    return (roles[resin] ?? []).filter((i) => (belt[i] ?? -1) >= 0).length >= resinNeeds;
  };
  const [water, ford] = [on.water.slice(), on.ford.slice()];
  let laid = false;
  for (let pick = 0; pick < STREAM_TRIES && !laid; pick++) {
    if (pick > 0) [on.water, on.ford].forEach((a, k) => a.set(k === 0 ? water : ford));
    if (streamThrough(on, g, banked, depot, STREAM_NEAR, salt, pick) === 0) break;
    laid =
      poolsFor(on, g, banked, STREAM_BANKS, salt, () => yardSide(g, on, of, [stream])) >= STREAM_BANKS &&
      yardRoom() >= STREAM_ROOM &&
      sandFits() &&
      resinReached();
  }
  if (!laid) throw new Refusal("This site has no room for a stream and waterwheels by your yard.");
  // Sand and clay with the stream as on the guild land, or by it where there is no more room; resin by it, by belt over
  // its plot and the stream's, which the goals that need resin open too; the opener what the guild's step-1 plot holds.
  const beds = FIRST_BEDS.map(({ d, role, tiles, far, sided, sidedSteps }) => ({
    d,
    tiles,
    far,
    sided,
    sidedSteps,
    // Resin's by belt over every role plot, which the goals that need it (the lanterns) open.
    sidePlots: role === "opener" ? [opener] : role === "resin" ? [resin, stream, opener] : [stream],
    // Resin Grove's deadfall by whichever of resin's plot and the opener lies nearer (the lanterns open both); every
    // other bed by the yard on its own plot, another role's tiles by the yard being that role's.
    nearPlots:
      role === "resin" && d === "deadfall"
        ? [resin, opener]
        : [role === "opener" ? opener : role === "resin" ? resin : stream],
    plots:
      role === "resin"
        ? [resin, stream]
        : role === "stream"
          ? [stream, resin]
          : d === "clay"
            ? [opener, stream]
            : [opener],
  }));
  const steps = (plots: readonly number[]): Int32Array => beltSteps(g, on, of, depot, plots);
  // Each role plot its guild plot's redwoods, so it keeps that plot's room; the rest of the guild first ring's on the
  // ring's other plots, then the second ring's, the nearest the yard's land first (a new yard's first ring may be its
  // role plots alone, where the yard stands by its gate).
  const others = [1, 2].flatMap((ring) => rings.flatMap((r, p) => (r === ring && p >= roles.length ? [p] : [])));
  const rolesHold = ROLE_REDWOODS.opener + ROLE_REDWOODS.stream + ROLE_REDWOODS.resin;
  const redwoods = [
    { plots: [opener], least: ROLE_REDWOODS.opener },
    { plots: [stream], least: ROLE_REDWOODS.stream },
    { plots: [resin], least: ROLE_REDWOODS.resin },
    {
      plots: others,
      least: Math.max(0, FIRST_REDWOODS - rolesHold),
      last: new Set(others.filter((p) => rings[p] === 2)),
    },
  ];
  const parts = naturalOn(g, on, { of, count, last: 0, rings, as: ROLE_IDS }, first, rule, salt, ringAt, {
    redwoods,
    beds,
    steps,
  });
  // Its banks again, with the redwoods and things laid: a waterwheel stands on none of a redwood's tiles.
  if (banksBy(parts, first.plots.length + stream) < STREAM_BANKS)
    throw new Refusal("This site has no room for waterwheels by your yard.");
  return parts;
}

/** A land's banks on plot `p` a belt reaches from its yard plot (its first) over that plot: dry tiles with no redwood beside the stream. */
function banksBy(parts: LandParts, p: number): number {
  const { w, plot, water, trunk } = parts;
  const may = (i: number): boolean => (plot[i] === 0 || plot[i] === p) && water[i] === 0 && trunk[i] === 0;
  const seen = new Uint8Array(plot.length);
  const todo = Array.from(plot.keys()).filter((i) => plot[i] === 0 && may(i));
  for (const i of todo) seen[i] = 1;
  let banks = 0;
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    const beside = [i - 1, i + 1, i - w, i + w].filter(
      (j) => j >= 0 && j < plot.length && Math.abs((j % w) - (i % w)) <= 1,
    );
    if (plot[i] === p && beside.some((j) => water[j] === 1)) banks++;
    for (const j of beside)
      if (seen[j] === 0 && may(j)) {
        seen[j] = 1;
        todo.push(j);
      }
  }
  return banks;
}

/** 1 on the dry tiles of these natural plots and the plots laid (the yard's) a belt reaches from those without crossing the stream. */
function yardSide(g: SiteGround, on: Laying, of: Int32Array, plots: readonly number[]): Uint8Array {
  const side = new Uint8Array(g.w * g.h);
  const may = (i: number): boolean => on.water[i] === 0 && (on.plot[i] !== NONE || plots.includes(of[i] ?? -1));
  const todo = Array.from(on.plot.keys()).filter((i) => on.plot[i] !== NONE && on.water[i] === 0);
  for (const i of todo) side[i] = 1;
  const near = new Int32Array(4);
  for (let k = 0; k < todo.length; k++)
    for (const j of besideOf(todo[k] ?? 0, g.w, g.h, near))
      if (j >= 0 && side[j] === 0 && may(j)) {
        side[j] = 1;
        todo.push(j);
      }
  return side;
}

/** Each tile's belt distance from the depot over tiles a piece may stand on (no stream, no redwood) of the plots laid (the yard's) and these natural plots; -1 where a belt does not reach. */
function beltSteps(
  g: SiteGround,
  on: Laying,
  of: Int32Array,
  depot: readonly [number, number],
  plots: readonly number[],
): Int32Array {
  const may = (i: number): boolean =>
    on.water[i] === 0 && on.trunk[i] === 0 && (on.plot[i] !== NONE || plots.includes(of[i] ?? -1));
  const steps = new Int32Array(g.w * g.h).fill(-1);
  const start = depot[1] * g.w + depot[0];
  const todo = [start];
  steps[start] = 0;
  const near = new Int32Array(4);
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    for (const j of besideOf(i, g.w, g.h, near))
      if (j >= 0 && steps[j] === -1 && may(j)) {
        steps[j] = (steps[i] ?? 0) + 1;
        todo.push(j);
      }
  }
  return steps;
}

/** What the plots laid first (a stamp, or the oval yard plot) have, ring by ring: their tiles, and the tiles of each thing on them. */
function heldOf(on: Laying, plots: readonly PlotParts[]): Map<number, Held> {
  const held = new Map<number, { tiles: number; holds: Record<DepositName, number> }>();
  on.plot.forEach((k, i) => {
    const ring = plots[k]?.ring;
    if (ring === undefined || ring < 1) return;
    const h = held.get(ring) ?? { tiles: 0, holds: noDeposits() };
    h.tiles++;
    const d = DEPOSITS.find((name) => item(name) === on.deposit[i]);
    if (d !== undefined) h.holds[d]++;
    held.set(ring, h);
  });
  return held;
}

/** Starts a new yard's stream tries, at most, before a site is said to have no room for it. */
const STREAM_TRIES = 24;

/** Each plot's tiles and middle. */
function middlesOf(of: Int32Array, count: number, w: number): { n: number; x: number; y: number }[] {
  const sums = Array.from({ length: count }, () => ({ n: 0, x: 0, y: 0 }));
  of.forEach((p, i) => {
    const s = sums[p];
    if (s !== undefined) [s.n, s.x, s.y] = [s.n + 1, s.x + (i % w), s.y + Math.floor(i / w)];
  });
  return sums.map((s) => ({ n: s.n, x: s.x / Math.max(1, s.n), y: s.y / Math.max(1, s.n) }));
}

/** A site's land's arrays before anything is laid: the seed's water and fords, nothing else. */
const layingOf = (g: SiteGround): Laying => {
  const n = g.w * g.h;
  return {
    w: g.w,
    deposit: new Uint8Array(n).fill(NONE),
    water: Uint8Array.from(g.ground, (v) => (v === SEED.water || v === SEED.shallows ? 1 : 0)),
    ford: Uint8Array.from(g.ground, (v) => (v === SEED.shallows ? 1 : 0)),
    trunk: new Uint8Array(n),
    plot: new Uint8Array(n).fill(NONE),
  };
};

/** What natural plots are grown over: the free tiles, the kinds of ground plots meet along, and the bands of the land's height. */
const fieldOf = (g: SiteGround, on: Laying, free: Uint8Array) => ({
  free,
  kinds: kindsOf(g, on.water),
  bands: Uint8Array.from(g.high, (v) => v >> 5),
  w: g.w,
  h: g.h,
});

/**
 * The natural plots grown on a site (`of`, `count`), round the plots laid first (`first`: a home's
 * stamp, or an outpost's house plot, the last ring among them `last`): their rings, deposits, prices
 * and names, numbered after the first, the nearest the depot first ring by ring; and the land's parts.
 */
function naturalOn(
  g: SiteGround,
  on: Laying,
  grown: {
    readonly of: Int32Array;
    readonly count: number;
    readonly last: number;
    readonly rings?: number[];
    /** The guild plots whose roles the first natural plots take, by their places (a new yard's, `first.ts`). */
    readonly as?: readonly string[];
  },
  first: { readonly plots: readonly PlotParts[]; readonly depot: readonly [number, number] },
  rule: SiteRule,
  salt: number,
  ringAt?: (x: number, y: number) => number,
  firstRing: FirstRing | null = null,
): LandParts {
  if (first.plots.length + grown.count > rule.plots.most)
    throw new Refusal(`This site's land would have ${first.plots.length + grown.count} plots, too many.`);
  const rings = grown.rings ?? ringsOf(grown.of, grown.count, on.plot, g, grown.last, ringAt);
  // Prices and steps by size, ring and place, which nothing laid changes: first places are chosen by the steps the land
  // will have. What a plot holds chooses only its clearing.
  const guild = new Set(first.plots.map((p) => p.id));
  const sized = middlesOf(grown.of, grown.count, g.w).map((m, p) => ({
    ring: rings[p] ?? 0,
    tiles: m.n,
    far: (m.x - first.depot[0]) ** 2 + (m.y - first.depot[1]) ** 2,
    as: grown.as?.[p],
  }));
  const steps = pricesOf(
    sized.map((z) => ({ ring: z.ring, tiles: z.tiles, far: z.far, as: z.as, holds: new Set<DepositName>() })),
    rule.clearing,
    guild,
  ).map((c) => c.step);
  const laid = layDeposits(
    g,
    { of: grown.of, rings },
    on,
    rule,
    salt,
    first.depot,
    firstRing,
    steps,
    heldOf(on, first.plots),
  );
  const facts = factsOf(g, grown.of, laid, on.water, first.depot, rule.plots.about);
  const priced = pricesOf(
    facts.map((f, p) => ({
      ring: rings[p] ?? 0,
      tiles: f.tiles,
      far: sized[p]?.far ?? 0,
      as: sized[p]?.as,
      holds: holding(f.laid),
    })),
    rule.clearing,
    guild,
  );
  // The role plots first, in their order (a new yard's: right after its yard plot); then ring by ring, the nearest first.
  const role = (p: number): number => (grown.as?.[p] === undefined ? Infinity : p);
  const order = facts
    .map((_, p) => p)
    .toSorted(
      (a, b) =>
        (role(a) === role(b) ? 0 : role(a) < role(b) ? -1 : 1) ||
        (rings[a] ?? 0) - (rings[b] ?? 0) ||
        far(facts[a]) - far(facts[b]) ||
        a - b,
    );
  const namer = new Namer();
  const natural = order.map((p): PlotParts => {
    const [f, cost] = [facts[p], priced[p]];
    if (f === undefined || cost === undefined) throw new Error(`No plot ${p}.`);
    const named = namer.name(f, hashU(salt, p));
    return { ...named, price: cost.price, ring: rings[p] ?? 0, step: cost.step, clearing: cost.clearing };
  });
  const place = new Int32Array(grown.count);
  order.forEach((p, k) => (place[p] = first.plots.length + k));
  grown.of.forEach((p, i) => p >= 0 && (on.plot[i] = place[p] ?? NONE));
  const { deposit, water, ford, trunk, plot } = on;
  return { w: g.w, h: g.h, deposit, water, ford, trunk, plot, plots: [...first.plots, ...natural], depot: first.depot };
}

/** The ring an outpost's first natural plots take: as a home's beyond the guild land's first ring, priced and cleared from its second. */
const OUTPOST_LAST = 1;
/** An outpost's house plot as a land lists it, first: the plot a new yard owns, priced at nothing. */
const HOUSE_PLOT: PlotParts = {
  id: YARD_PLOT,
  name: "The Outpost",
  why: "The ground round the outpost's house. It comes with the outpost.",
  price: 0,
  ring: 0,
  step: 0,
};

/**
 * An outpost's land (`outpostRule`): no stamp; natural plots grown over the whole outline, and of
 * them the one nearest the gate the house's (its first plot, which comes with the claim), the house on
 * the nine of its tiles nearest the gate, laid first (`layHouse`: its ground's own things, and a bed
 * of each of its town's two things within the house's power); the rest priced and cleared from the
 * guild land's second ring, and given the rule's deposits.
 */
function outpostParts(g: SiteGround, rule: SiteRule): LandParts {
  const on = layingOf(g);
  const salt = hashU(g.salt, rule.version, 0x5174e);
  // The house's plot is among those grown: the land's first.
  const grown = grownWithin(fieldOf(g, on, Uint8Array.from(g.inside)), rule, salt, 0);
  const house = houseOn(g, grown.of);
  if (house === null) throw new Error("No plot of the site holds the outpost's house.");
  // The house's plot comes first; the others keep their order after it.
  const of = Int32Array.from(grown.of, (p) => (p === house.plot ? -1 : p > house.plot ? p - 1 : p));
  grown.of.forEach((p, i) => p === house.plot && (on.plot[i] = 0));
  layHouse(
    g,
    Int32Array.from(grown.of, (p) => (p === house.plot ? 0 : -1)),
    on,
    rule,
    salt,
    house.at,
  );
  const first = { plots: [HOUSE_PLOT], depot: house.at };
  return naturalOn(g, on, { of, count: grown.count - 1, last: OUTPOST_LAST }, first, rule, salt);
}

/**
 * Where an outpost's house stands: the middle of the nine tiles of one plot nearest the gate, on the
 * plot nearest the gate that has such room; none where no plot has.
 */
function houseOn(g: SiteGround, of: Int32Array): { readonly plot: number; readonly at: [number, number] } | null {
  let best: { plot: number; at: [number, number]; far: number } | null = null;
  for (let y = 1; y < g.h - 1; y++)
    for (let x = 1; x < g.w - 1; x++) {
      const p = of[y * g.w + x] ?? -1;
      if (p < 0 || !nineOf(of, g.w, x, y, p)) continue;
      const far = (x - g.gate[0]) ** 2 + (y - g.gate[1]) ** 2;
      if (best === null || far < best.far) best = { plot: p, at: [x, y], far };
    }
  return best && { plot: best.plot, at: best.at };
}

/** Whether the nine tiles round (x, y) are all of plot `p`. */
const nineOf = (of: Int32Array, w: number, x: number, y: number, p: number): boolean =>
  [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => of[(y + dy) * w + x + dx] === p));

/** Squared tiles from the depot. */
const far = (f: Facts | undefined): number => (f === undefined ? 0 : f.dx ** 2 + f.dy ** 2);

/** The things that lie in a plot, as its clearing is chosen by. */
const holding = (laid: Laid): Set<DepositName> => new Set(DEPOSITS.filter((d) => laid.tiles[d] > 0));

/** Each tile's kind of ground where plots meet: water, wood where wood is thick round it, else open. */
function kindsOf(g: SiteGround, water: Uint8Array): Uint8Array {
  const trees = treesAround(g, 2);
  return Uint8Array.from(trees, (n, i) => (water[i] === 1 ? KIND.water : n >= WOODED ? KIND.wood : KIND.open));
}

/**
 * Each natural plot's ring. A home's (`ringAt`): the ring whose box from the stamp holds the plot's middle, as the guild
 * plot it stands for had; one beyond the last box, one more than the furthest ring for a plot that touches a plot of
 * one, and one more for each plot between. An outpost's: one past `last` for a plot that touches its first plots, and
 * one more for each plot between it and one that does.
 */
function ringsOf(
  of: Int32Array,
  count: number,
  stamped: Uint8Array,
  g: SiteGround,
  last: number,
  ringAt?: (x: number, y: number) => number,
): number[] {
  if (ringAt !== undefined) return ringsByBox(of, count, g, ringAt);
  const steps: number[] = Array.from({ length: count }, () => -1);
  const touch = Array.from({ length: count }, () => new Set<number>());
  const near = new Int32Array(4);
  const todo: number[] = [];
  of.forEach((p, i) => {
    if (p < 0) return;
    for (const j of besideOf(i, g.w, g.h, near)) {
      const q = j < 0 ? -1 : (of[j] ?? -1);
      if (q >= 0 && q !== p) touch[p]?.add(q);
      if (j >= 0 && stamped[j] !== NONE && steps[p] === -1) {
        steps[p] = 0;
        todo.push(p);
      }
    }
  });
  for (let k = 0; k < todo.length; k++) {
    const p = todo[k] ?? 0;
    for (const q of [...(touch[p] ?? [])].toSorted((a, b) => a - b))
      if (steps[q] === -1) {
        steps[q] = (steps[p] ?? 0) + 1;
        todo.push(q);
      }
  }
  const most = Math.max(0, ...steps);
  return steps.map((s) => last + 1 + (s < 0 ? most + 1 : s));
}

/** A home's natural plots' rings (`ringsOf`): by the ring box holding each plot's middle, then by steps beyond the last. */
function ringsByBox(of: Int32Array, count: number, g: SiteGround, ringAt: (x: number, y: number) => number): number[] {
  const sums = Array.from({ length: count }, () => ({ n: 0, x: 0, y: 0 }));
  of.forEach((p, i) => {
    const s = sums[p];
    if (s !== undefined) [s.n, s.x, s.y] = [s.n + 1, s.x + (i % g.w), s.y + Math.floor(i / g.w)];
  });
  const rings = sums.map((s) => (s.n === 0 ? 0 : ringAt(Math.floor(s.x / s.n), Math.floor(s.y / s.n))));
  const furthest = Math.max(1, ...rings);
  const touch = Array.from({ length: count }, () => new Set<number>());
  const near = new Int32Array(4);
  of.forEach((p, i) => {
    if (p < 0) return;
    for (const j of besideOf(i, g.w, g.h, near)) {
      const q = j < 0 ? -1 : (of[j] ?? -1);
      if (q >= 0 && q !== p) touch[p]?.add(q);
    }
  });
  const todo = rings.flatMap((r, p) => (r > 0 ? [p] : []));
  const steps: number[] = rings.map((r) => (r > 0 ? 0 : -1));
  for (let k = 0; k < todo.length; k++) {
    const p = todo[k] ?? 0;
    for (const q of [...(touch[p] ?? [])].toSorted((a, b) => a - b))
      if (steps[q] === -1) {
        steps[q] = (steps[p] ?? 0) + 1;
        todo.push(q);
      }
  }
  // Beyond the boxes, a step a plot; a plot no step reaches (cut off by water) takes the next ring past them all.
  const most = Math.max(0, ...steps);
  return rings.map((r, p) => (r > 0 ? r : furthest + Math.max(1, steps[p] === -1 ? most + 1 : (steps[p] ?? 0))));
}

/** What each natural plot is, as it is priced and named. */
function factsOf(
  g: SiteGround,
  of: Int32Array,
  laid: readonly Laid[],
  water: Uint8Array,
  depot: readonly [number, number],
  about: number,
): Facts[] {
  const sums = laid.map(() => ({ n: 0, x: 0, y: 0, xx: 0, yy: 0, xy: 0, wood: 0, high: 0, bank: false }));
  const near = new Int32Array(4);
  of.forEach((p, i) => {
    const s = sums[p];
    if (s === undefined) return;
    const [x, y] = [i % g.w, Math.floor(i / g.w)];
    [s.n, s.x, s.y, s.xx, s.yy, s.xy] = [s.n + 1, s.x + x, s.y + y, s.xx + x * x, s.yy + y * y, s.xy + x * y];
    s.wood += g.ground[i] === SEED.trees ? 1 : 0;
    s.high += g.high[i] ?? 0;
    s.bank ||= besideOf(i, g.w, g.h, near).some((j) => j >= 0 && water[j] === 1);
  });
  return sums.map((s, p): Facts => {
    const [mx, my] = [s.x / s.n, s.y / s.n];
    const [a, c, b] = [s.xx / s.n - mx * mx, s.yy / s.n - my * my, s.xy / s.n - mx * my];
    const spread = Math.sqrt(((a - c) / 2) ** 2 + b * b);
    const [wide, narrow] = [(a + c) / 2 + spread, Math.max(0.25, (a + c) / 2 - spread)];
    const own = laid[p];
    if (own === undefined) throw new Error(`No plot ${p}.`);
    return {
      tiles: s.n,
      about,
      laid: own,
      woods: s.wood / s.n,
      bank: s.bank,
      high: s.high / s.n / 255,
      long: Math.sqrt(wide / narrow),
      dx: mx - depot[0],
      dy: my - depot[1],
    };
  });
}
