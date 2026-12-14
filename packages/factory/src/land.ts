/**
 * The ground a yard stands on, tile by tile: what lies in it, where the stream runs, where the
 * redwoods stand, which plot each tile is on. A land is read-only and shared by every yard on it.
 *
 * Every land is made one way (`landOf`), from its parts: its ground tile by tile, which plot each
 * tile is on, and for each plot what is not worked out from its tiles. A plot is a set of tiles in
 * any shape, and its number is its place in its land's list; its tile count, the box round it and
 * which plots share an edge with it are worked out from the tiles. The guild land is the plots table's
 * rows of letters put into those parts (`landFrom`).
 */
import type { Wants } from "./content/items.ts";
import { PLOT_H, PLOT_W, type PlotInfo, PLOTS, RISE } from "./content/plots.ts";
import { type Steps, together } from "./steps.ts";
import { countsOf, isPlot, itemNamed, NONE, type Plot, seamLoad, type Tile } from "./tables.ts";

/** A plot as it lies on a land: its number, its name, its price and what opens it, its tiles and the box round them. */
export interface Plotted {
  /** Its number: its place in its land's `plots`, which `Land.plot` gives for each of its tiles. */
  readonly plot: Plot;
  /** What a yard keeps it by and the wire names it by ("meadow"): unique on its land. */
  readonly id: string;
  readonly name: string;
  readonly why: string;
  /** Its base price (`PlotInfo.price`): what it costs is `plotPrice`'s to say. */
  readonly price: number;
  /** How many rings it is from the yard plot: 0 for the yard itself. A plot rises in price by it (`RISE`). */
  readonly ring: number;
  /** The step of the land that puts it up for sale (`Open.land`, `PlotInfo.step`): 0 for the yard plot. */
  readonly step: number;
  /** What it asks to have delivered before it is bought (`clearing.ts`), by thing; null where Coins alone buy it. */
  readonly clearing: Float64Array | null;
  /** How many tiles it has. */
  readonly tiles: number;
  /** What it was worth (`PlotParts.worth`), where its parts say. */
  readonly worth?: number;
  /** Whether it counts as bare land (`PlotParts.bare`), where its parts say; else by its ground (`isBare`). */
  readonly bare?: boolean;
  /** The box round its tiles, for the camera and the labels: its north-west corner and its size. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Land {
  /** The id of the land record it was read from (`landrecord.ts`); none for the guild land and lands made in code. */
  readonly id?: string;
  readonly w: number;
  readonly h: number;
  /** What a gatherer would gather at each tile, or `NONE`. */
  readonly deposit: Uint8Array;
  /**
   * How rich each tile's deposit is: 1, or on a seam its size (`SEAMS`), each thing a gatherer there
   * finishes a load of that many (`gatheredAt`). Absent, every tile's is 1: every land kept or made so far.
   * On a land with seams, every tile of a thing it has seams of is one (`everySeam`).
   */
  readonly rich?: Uint8Array;
  /** 1 where the stream runs. Nothing is built on it. */
  readonly water: Uint8Array;
  /**
   * 1 on the stream where it is forded: stepping stones that are walked across. It is the stream for
   * every other rule (nothing is built on it, a waterwheel beside it turns, a tunnel passes under it).
   */
  readonly ford: Uint8Array;
  /**
   * Which redwood grows on each tile, as a place in `trees`, or -1. Whether it still stands is the
   * yard's to say (`redwoodAt`): a yard may fell one.
   */
  readonly tree: Int32Array;
  /** Each redwood's tiles, two by two where they can be, from its north-west corner. */
  readonly trees: readonly (readonly number[])[];
  /** Which plot each tile is on, as its number (a place in `plots`), or `NONE`. */
  readonly plot: Uint8Array;
  readonly plots: readonly Plotted[];
  /** For each plot, by its number, the plots that share an edge of a tile with it, in their order on the land. */
  readonly touch: readonly (readonly Plot[])[];
  /** The middle tile of the depot, which is three tiles square. */
  readonly depot: readonly [number, number];
  /**
   * The north-west corner of the yard plot, where the depot is: what a yard keeps its tiles measured
   * from, so that more land round it moves nothing kept (`codec.ts`). (0, 0) on a land with no yard plot.
   */
  readonly origin: readonly [number, number];
  /** For each tile, a bit for each way (east, south, west, north) that leads off the map. */
  readonly edge: Uint8Array;
  /** How far along the arrays one tile east, south, west and north is. */
  readonly step: readonly [number, number, number, number];
}

/** A plot as a land's parts give it: what is not worked out from its tiles. Its number is its place in the list. */
export interface PlotParts {
  readonly id: string;
  readonly name: string;
  readonly why: string;
  readonly price: number;
  readonly ring: number;
  readonly step: number;
  readonly clearing?: Wants;
  /**
   * The tiles every rule that reads a plot's size counts it as (its price's rise), where it lies on more:
   * a plot a yard owned before the world keeps its size there when its land is laid again round what it built
   * (`packages/country`). Absent, its tiles.
   */
  readonly area?: number;
  /**
   * What it was worth, in whole Coins: the base price a plot a yard owned before the world had, kept when its land is laid
   * again round what it built (`packages/country`), where it is owned at no price. Absent on every other plot.
   */
  readonly worth?: number;
  /**
   * Whether it counts as bare land (`isBare`: half its price, half toward the rise), carried with the plot when its land
   * is laid again round a yard (12-12, the lead: what a plot counts for goes with it, not worked out again from where
   * it now lies). Absent, by its ground.
   */
  readonly bare?: boolean;
}

/**
 * The parts a land is made from: its ground tile by tile, with `trunk` 1 on each tile a redwood grows
 * on (and `ford` none if not given); which plot each tile is on, as a place in `plots`, or `NONE`; the
 * plots; and the depot's middle tile. The rest is worked out (`landOf`).
 */
export interface LandParts {
  readonly w: number;
  readonly h: number;
  readonly deposit: Uint8Array;
  /** How rich each tile's deposit is (`Land.rich`); absent, 1 everywhere. */
  readonly rich?: Uint8Array;
  readonly water: Uint8Array;
  readonly ford?: Uint8Array;
  readonly trunk: Uint8Array;
  readonly plot: Uint8Array;
  readonly plots: readonly PlotParts[];
  readonly depot: readonly [number, number];
  /**
   * Where a yard keeps its tiles from (`Land.origin`), where it is not the yard plot's corner: a land laid round what a
   * yard built sets it so nothing of it moves (`packages/country`).
   */
  readonly origin?: readonly [number, number];
}

/** How rich the deposit on a tile is (`Land.rich`): 1 on a land that says none. */
export const richness = (land: Land, i: number): number => (land.rich === undefined ? 1 : land.rich[i] || 1);

/**
 * What a gatherer on a tile finishes: what lies under it, or on a seam a load of that many of it
 * (`seamLoad`). A richness that is no seam's size gathers as an ordinary deposit.
 */
export function gatheredAt(land: Land, i: number): number {
  const n = land.deposit[i] ?? NONE;
  const r = richness(land, i);
  return r === 1 ? n : (seamLoad(n, r) ?? n);
}

/** The most tiles a land may be across or down: no land is made larger, and no kept yard says one is. */
export const SIDE_MOST = 4096;
/** The most a tile's column or row may be where one is written down: 16 bits, on the wire and in a kept plan. */
export const XY_MOST = 0xffff;

/** What a plot's id may be: a small letter, then up to 31 small letters, digits and `-`. The wire reads no other. */
export const PLOT_ID = /^[a-z][a-z0-9-]{0,31}$/;
export const isPlotId = (v: unknown): v is string => typeof v === "string" && PLOT_ID.test(v);

/** The id of the yard plot: the one a new yard owns, whose corner every kept tile is measured from. */
export const YARD_PLOT = "yard";

/**
 * A land's richness with every tile of a thing it has seams of a seam, at that thing's seams' size (13-12, the lead): an
 * outpost's ground holds no ordinary tile of its town's two things. Its house's beds of them, laid before seams (outpost
 * rule 3), read back as seams, so a gatherer on one finishes loads. Another thing's tiles stay as they are.
 */
function everySeam(deposit: Uint8Array, rich: Uint8Array): Uint8Array {
  const size = new Map<number, number>();
  for (let i = 0; i < rich.length; i++) {
    const r = rich[i] ?? 0;
    const n = deposit[i] ?? NONE;
    if (n !== NONE && seamLoad(n, r) !== null && !size.has(n)) size.set(n, r);
  }
  return Uint8Array.from(rich, (r, i) => {
    const n = deposit[i] ?? NONE;
    return seamLoad(n, r) === null ? (size.get(n) ?? r) : r;
  });
}

/** A land made from its parts. A plot with no tiles, a tile on a plot the list lacks, or two plots of one id is no land. */
export function landOf(parts: LandParts): Land {
  return together(makeLand(parts));
}

export function* makeLand(parts: LandParts): Steps<Land> {
  const { w, h, trunk, plot } = parts;
  const plots = plottedOf(parts);
  yield;
  const edge = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      edge[y * w + x] = (x === w - 1 ? 1 : 0) | (y === h - 1 ? 2 : 0) | (x === 0 ? 4 : 0) | (y === 0 ? 8 : 0);
  const yard = plots.find((p) => p.id === YARD_PLOT);
  const wood = redwoods(w, h, trunk, plot);
  yield;
  const touch = touchOf(w, h, plot, plots.length);
  yield;
  return {
    w,
    h,
    deposit: parts.deposit,
    ...(parts.rich === undefined ? {} : { rich: everySeam(parts.deposit, parts.rich) }),
    water: parts.water,
    ford: parts.ford ?? new Uint8Array(w * h),
    ...wood,
    plot,
    plots,
    touch,
    depot: parts.depot,
    origin: parts.origin ?? [yard?.x ?? 0, yard?.y ?? 0],
    edge,
    step: [1, w, -1, -w],
  };
}

/** Each plot of a land's parts as it lies: its tiles counted and boxed. */
/** Throws for parts that are no land: a side past `SIDE_MOST`, too many plots, two of one id, an id no plot may have. */
function holdsParts(parts: LandParts): void {
  const { w, h, plots } = parts;
  if (plots.length >= NONE) throw new Error(`a land has at most ${NONE - 1} plots`);
  if (!(w >= 1 && h >= 1 && w <= SIDE_MOST && h <= SIDE_MOST))
    throw new Error(`a land is 1 to ${SIDE_MOST} tiles a side`);
  if (new Set(plots.map((p) => p.id)).size !== plots.length) throw new Error("two plots of a land share an id");
  for (const p of plots) if (!PLOT_ID.test(p.id)) throw new Error(`${p.id} is not a plot's id (PLOT_ID)`);
}

function plottedOf(parts: LandParts): Plotted[] {
  const { w, plot, plots } = parts;
  holdsParts(parts);
  const box = plots.map(() => ({ tiles: 0, x0: Infinity, y0: Infinity, x1: -1, y1: -1 }));
  for (let i = 0; i < plot.length; i++) {
    const n = plot[i] ?? NONE;
    if (n === NONE) continue;
    const b = box[n];
    if (!b) throw new Error(`tile ${i} is on plot ${n}, which the land does not list`);
    const x = i % w;
    const y = (i - x) / w;
    b.tiles++;
    if (x < b.x0) b.x0 = x;
    if (x > b.x1) b.x1 = x;
    if (y < b.y0) b.y0 = y;
    if (y > b.y1) b.y1 = y;
  }
  return plots.map((p, n): Plotted => {
    const b = box[n];
    if (!b || b.tiles === 0) throw new Error(`plot ${p.id} has no tiles`);
    const plotted: Plotted = {
      plot: plotNumber(n),
      id: p.id,
      name: p.name,
      why: p.why,
      price: p.price,
      ring: p.ring,
      step: p.step,
      clearing: p.clearing ? countsOf(p.clearing) : null,
      tiles: p.area ?? b.tiles,
      x: b.x0,
      y: b.y0,
      w: b.x1 - b.x0 + 1,
      h: b.y1 - b.y0 + 1,
    };
    // What it was worth, and whether it counts as bare, only where its parts say.
    return Object.assign(
      plotted,
      p.worth === undefined ? {} : { worth: p.worth },
      p.bare === undefined ? {} : { bare: p.bare },
    );
  });
}

/** A plot's number from its place: a land has fewer than `NONE` plots (`plottedOf`). */
function plotNumber(n: number): Plot {
  if (!isPlot(n)) throw new Error(`no plot is numbered ${n}`);
  return n;
}

/** For each plot, the plots that share an edge of a tile with it: across each tile's east and south sides. */
function touchOf(w: number, h: number, plot: Uint8Array, count: number): Plot[][] {
  const pairs = new Set<number>();
  const meet = (a: number, b: number): void => {
    if (a !== NONE && b !== NONE && a !== b) pairs.add(a * NONE + b).add(b * NONE + a);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = plot[y * w + x] ?? NONE;
      if (x + 1 < w) meet(a, plot[y * w + x + 1] ?? NONE);
      if (y + 1 < h) meet(a, plot[(y + 1) * w + x] ?? NONE);
    }
  const touch: Plot[][] = Array.from({ length: count }, () => []);
  for (let a = 0; a < count; a++)
    for (let b = 0; b < count; b++) if (pairs.has(a * NONE + b)) touch[a]?.push(plotNumber(b));
  return touch;
}

/**
 * The redwoods a land's trunks make: read across and down, each trunk tile not yet in one begins
 * one, which takes the trunk tiles of the two by two from it that no other has, on its own plot. So
 * every trunk tile is in exactly one redwood, and a redwood never spans two plots.
 */
function redwoods(w: number, h: number, trunk: Uint8Array, plotAt: Uint8Array): Pick<Land, "tree" | "trees"> {
  const tree = new Int32Array(w * h).fill(-1);
  const trees: number[][] = [];
  for (let i = 0; i < w * h; i++) {
    if (trunk[i] !== 1 || tree[i] !== -1) continue;
    const x = i % w;
    const own = [i, i + 1, i + w, i + w + 1].filter(
      (j, k) => (k % 2 === 0 || x + 1 < w) && j < w * h && trunk[j] === 1 && tree[j] === -1 && plotAt[j] === plotAt[i],
    );
    for (const j of own) tree[j] = trees.length;
    trees.push(own);
  }
  return { tree, trees };
}

/**
 * What lies in the ground under each letter, by name: a name the tables do not have yet is clear ground
 * (`plots.ts`), `NONE` in the land's arrays, so to every rule, to Undo's stamp of the land and on the
 * page alike. Coal (`k`) was such a name, kept on the fourth ring's open ground, until tier 9 gave coal
 * its thing.
 */
const LETTER: Readonly<Record<string, string>> = {
  d: "deadfall",
  s: "stone",
  o: "ore",
  c: "clay",
  a: "sand",
  r: "resin",
  v: "salvage",
  t: "tar",
  q: "crystal",
  k: "coal",
};
/** Each letter's thing as a number, or `NONE`. */
const DEPOSIT: ReadonlyMap<string, number> = new Map(
  Object.entries(LETTER).map(([letter, name]) => [letter, itemNamed(name) ?? NONE]),
);

/**
 * A land from plots drawn as rows of letters, each placed from the yard plot: as large as the plots
 * reach every way, each plot its sixteen by twelve, numbered in the order given.
 */
export function landFrom(infos: readonly PlotInfo[]): Land {
  const col0 = Math.min(...infos.map((p) => p.col));
  const row0 = Math.min(...infos.map((p) => p.row));
  const w = (Math.max(...infos.map((p) => p.col)) - col0 + 1) * PLOT_W;
  const h = (Math.max(...infos.map((p) => p.row)) - row0 + 1) * PLOT_H;
  const deposit = new Uint8Array(w * h).fill(NONE);
  const water = new Uint8Array(w * h);
  const ford = new Uint8Array(w * h);
  const trunk = new Uint8Array(w * h);
  const plot = new Uint8Array(w * h).fill(NONE);
  const depots: [number, number][] = [];
  infos.forEach((p, n) => {
    const [x0, y0] = [(p.col - col0) * PLOT_W, (p.row - row0) * PLOT_H];
    for (let y = 0; y < PLOT_H; y++)
      for (let x = 0; x < PLOT_W; x++) {
        const i = (y0 + y) * w + x0 + x;
        const letter = p.rows[y]?.[x] ?? ".";
        plot[i] = n;
        deposit[i] = DEPOSIT.get(letter) ?? NONE;
        if (letter === "~" || letter === "=") water[i] = 1;
        if (letter === "=") ford[i] = 1;
        if (letter === "T") trunk[i] = 1;
        if (letter === "D") depots.push([x0 + x, y0 + y]);
      }
  });
  const plots = infos.map((p): PlotParts => ({
    id: p.id,
    name: p.name,
    why: p.why,
    price: p.price,
    ring: Math.max(Math.abs(p.col), Math.abs(p.row)),
    step: p.step,
    ...(p.clearing ? { clearing: p.clearing } : {}),
  }));
  // The depot is the nine tiles marked D; its middle is the fifth of them, reading across and down.
  const depot = depots[4] ?? [Math.floor(w / 2), Math.floor(h / 2)];
  return landOf({ w, h, deposit, water, ford, trunk, plot, plots, depot });
}

/** The guild land. */
export const LAND: Land = landFrom(PLOTS);

/** A plot of a land by its id (`Plotted.id`), as the wire and a kept yard name it, or null. */
export function plotNamed(land: Land, v: unknown): Plot | null {
  const n = typeof v === "string" ? land.plots.findIndex((p) => p.id === v) : -1;
  return n < 0 ? null : plotNumber(n);
}
/** A plot of a land by an id it is known to have. */
export function plotOn(land: Land, id: string): Plot {
  const p = plotNamed(land, id);
  if (p === null) throw new Error(`the land has no plot ${id}`);
  return p;
}
/** The plots a new yard owns on a land: its yard plot, where it has one. */
export function ownedFirst(land: Land): Plot[] {
  const yard = plotNamed(land, YARD_PLOT);
  return yard === null ? [] : [yard];
}
/** A plot's id on its land ("" for a number the land has no plot of). */
export const plotName = (land: Land, p: Plot): string => land.plots[p]?.id ?? "";

/** The tile a way leads to from a tile, or -1 off the map. */
export const toward = (land: Land, i: number, way: number): number => {
  // A way may be given as a way and a turn (3 and 1): it is the same way all the way round.
  const d = way & 3;
  return ((land.edge[i] ?? 15) >> d) & 1 ? -1 : i + (land.step[d] ?? 0);
};

/** The tile at (x, y), or -1 off the map. */
export const tileAt = (land: Land, x: number, y: number): Tile | -1 => {
  const i = x < 0 || y < 0 || x >= land.w || y >= land.h ? -1 : y * land.w + x;
  return isTileOf(land, i) ? i : -1;
};
/** Whether a number is a tile of a land. */
export const isTileOf = (land: Land, i: number): i is Tile => i >= 0 && i < land.w * land.h && Math.floor(i) === i;

/** Whether a tile has the stream on one of its four sides. */
export function besideWater(land: Land, i: number): boolean {
  for (let way = 0; way < 4; way++) {
    const j = toward(land, i, way);
    if (j >= 0 && land.water[j] === 1) return true;
  }
  return false;
}

/** Whether two plots of a land share an edge of a tile (`Land.touch`). */
export const touching = (land: Land, a: Plot, b: Plot): boolean => land.touch[a]?.includes(b) === true;

/** How much dearer land that rises is one step on from `r` thousandths: `RISE.percent` per cent, rounded down. */
const stepOn = (r: number): number => Math.floor((r * RISE.percent) / 100);

/**
 * How much dearer land that rises is, in thousandths, with `n` times `RISE.worth` of it owned: 1,000 with
 * none; at each whole `n` the last whole one's `RISE.percent` per cent more, rounded down to a whole
 * thousandth; in a straight line between; from `RISE.steps` on, what it came to there (`RISE_TOP`).
 */
export function rise(n: number): number {
  let r = 1000;
  const whole = Math.min(Math.floor(n), RISE.steps);
  for (let k = 0; k < whole; k++) r += stepOn(r);
  return whole === RISE.steps ? r : r + stepOn(r) * (n - whole);
}

/** The rise past `RISE.steps`, in thousandths: 2,152, what every Coin of base pays there. */
export const RISE_TOP = rise(RISE.steps);

/** The worth owned at which the rise stops (`RISE.steps` times `RISE.worth`). */
const JOIN = RISE.steps * RISE.worth;

/**
 * The rise summed from no land owned to `n` times `RISE.worth` of it (the area under `rise`), in
 * thousandths, for `n` up to `RISE.steps`: a whole step's is the mean of its ends, a part's its start and half its climb.
 */
function risenTo(n: number): number {
  let [r, sum] = [1000, 0];
  const whole = Math.floor(n);
  for (let k = 0; k < whole; k++) {
    const step = stepOn(r);
    sum += r + step / 2;
    r += step;
  }
  const f = n - whole;
  return sum + r * f + (stepOn(r) * f * f) / 2;
}

/**
 * What land that rises costs, of a base price, with `worth` of it owned (`risingWorth`): each Coin of
 * its base at the rise the yard comes to as that Coin is bought, so what a yard has paid depends only on
 * what it owns, in any order. Past `JOIN` each Coin pays `RISE_TOP`, in whole numbers. In whole thousands of
 * Coins, floored once a plot, by + - x / and floor alone, so page and server agree to the Coin.
 */
export function risen(base: number, worth: number): number {
  const [below, upTo] = [Math.min(worth, JOIN), Math.min(worth + base, JOIN)];
  const flat = Math.max(0, worth + base - JOIN) - Math.max(0, worth - JOIN);
  const climb = upTo > below ? RISE.worth * (risenTo(upTo / RISE.worth) - risenTo(below / RISE.worth)) : 0;
  return Math.floor((climb + RISE_TOP * flat) / 1_000_000) * 1000;
}

/** Whether a plot is of the land that rises in price, and counts toward the rise (`RISE`). */
export const rises = (p: Plotted): boolean => p.ring >= RISE.from;

/**
 * What an owned plot counts for in the rise: what it was worth where its land keeps it (a plot a yard owned before the
 * world, laid again at no price, `PlotParts.worth`), else its base price.
 */
export const plotWorth = (p: Plotted): number => p.worth ?? p.price;

/** Which plots of each land have something in the ground or the stream on a tile of theirs, by number: worked out once. */
const RICH = new WeakMap<Land, Uint8Array>();

/**
 * Whether a plot is bare land (12-12, the lead): as its land keeps it (`PlotParts.bare`, a plot carried on to a land laid
 * again), else no tile of it has anything in the ground (`Land.deposit`) or the stream (`Land.water`). Redwoods do not count: they are in the way, not something to work. Bare land is only room to build,
 * so it counts for half (`counted`): half its price, and half toward the rise.
 */
export function isBare(land: Land, id: Plot): boolean {
  // Carried with the plot where its land says (`PlotParts.bare`).
  const kept = land.plots[id]?.bare;
  if (kept !== undefined) return kept;
  let rich = RICH.get(land);
  if (rich === undefined) {
    rich = new Uint8Array(land.plots.length);
    for (let i = 0; i < land.plot.length; i++) {
      const q = land.plot[i] ?? NONE;
      if (q < rich.length && ((land.deposit[i] ?? NONE) !== NONE || land.water[i] === 1)) rich[q] = 1;
    }
    RICH.set(land, rich);
  }
  return rich[id] !== 1;
}

/** What a plot counts for, of `coins` of it (its price, or its worth): half, rounded down, for bare land (`isBare`). */
const counted = (land: Land, p: Plotted, coins: number): number =>
  isBare(land, p.plot) ? Math.floor(coins / 2) : coins;

/** What an owned plot counts for in the rise (`plotWorth`, halved for bare land). */
export const riseWorth = (land: Land, p: Plotted): number => counted(land, p, plotWorth(p));

/** What the land that rises a yard owns is worth, as the rise counts it (`riseWorth`). */
export function risingWorth(y: { readonly land: Land; readonly plots: readonly Plot[] }): number {
  return y.land.plots.reduce((sum, q) => sum + (rises(q) && y.plots.includes(q.plot) ? riseWorth(y.land, q) : 0), 0);
}

/**
 * How many per cent dearer buying a plot that rises makes the land the yard has yet to buy: the rise
 * after it over the rise now. 0 for a plot that does not rise.
 */
export function raisesBy(y: { readonly land: Land; readonly plots: readonly Plot[] }, id: Plot): number {
  const p = y.land.plots[id];
  if (!p || !rises(p)) return 0;
  const n = risingWorth(y) / RISE.worth;
  return (rise(n + riseWorth(y.land, p) / RISE.worth) / rise(n) - 1) * 100;
}

/** A plot's price before any rise: its base price, half of it for bare land (`isBare`). */
export const basePrice = (land: Land, p: Plotted): number => counted(land, p, p.price);

/**
 * What the plots `order` of a land cost bought one by one in that order from owning none, under today's rule: each at
 * what it counts for (`riseWorth`: its price or, laid again at no price, what it was worth; half for bare land), a plot
 * that rises risen from the land that rises bought before it. Any order comes to the same, but for each rising plot's
 * whole thousand.
 */
export function ownedCost(land: Land, order: readonly Plot[]): number {
  let [coins, worth] = [0, 0];
  for (const id of order) {
    const p = land.plots[id];
    if (p === undefined) continue;
    const base = riseWorth(land, p);
    coins += rises(p) ? risen(base, worth) : base;
    if (rises(p)) worth += base;
  }
  return coins;
}

/**
 * What a plot costs a yard that owns `plots`: its base price (`basePrice`, half for bare land), or for a plot that rises,
 * that risen from the land that rises the yard owns (`risen`, `risingWorth`). Bare land counts for half in both, so any
 * order of buying still comes to the same. Nothing for a plot the land does not have.
 */
export function fullPlotPrice(y: { readonly land: Land; readonly plots: readonly Plot[] }, id: Plot): number {
  const p = y.land.plots[id];
  if (!p) return 0;
  const base = basePrice(y.land, p);
  return rises(p) ? risen(base, risingWorth(y)) : base;
}

/** At home, the first 5 million Coins of plots opened from tier 3 (the scholars' hall) cost a tenth.
 * The old price still drives the rise. The saving is on the total so even a plot that crosses the
 * limit costs only the difference, and moving house carries the same saving. */
export const HOME_ROOM = 5_000_000;
export const roomPlot = (p: Plotted): boolean => p.step >= 3;
const saving = (total: number): number => Math.floor((Math.min(total, HOME_ROOM) * 9) / 10);
type Holding = { readonly land: Land; readonly plots: readonly Plot[]; readonly site?: number | null };
const roomUsed = (y: Holding): number =>
  ownedCost(
    y.land,
    y.plots.filter((id) => {
      const p = y.land.plots[id];
      return p !== undefined && roomPlot(p);
    }),
  );

/** Coins saved on this home's land so far. Outposts always pay their own prices. */
export const homeSaving = (y: Holding): number => (y.site == null ? saving(roomUsed(y)) : 0);

export function roomPrice(price: number, used = 0): number {
  return price - (saving(used + price) - saving(used));
}

/** The one price for the sign, the clearing queue and the purchase. */
export function plotPrice(y: Holding, id: Plot): number {
  const full = fullPlotPrice(y, id);
  const p = y.land.plots[id];
  return full && p && roomPlot(p) && y.site == null ? roomPrice(full, roomUsed(y)) : full;
}

export function roomLeft(y: Holding): number {
  return y.site == null ? Math.max(0, HOME_ROOM - roomUsed(y)) : 0;
}
