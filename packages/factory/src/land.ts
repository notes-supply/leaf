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
import { countsOf, isPlot, itemNamed, NONE, type Plot, type Tile } from "./tables.ts";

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
  readonly water: Uint8Array;
  readonly ford?: Uint8Array;
  readonly trunk: Uint8Array;
  readonly plot: Uint8Array;
  readonly plots: readonly PlotParts[];
  readonly depot: readonly [number, number];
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

/** A land made from its parts. A plot with no tiles, a tile on a plot the list lacks, or two plots of one id is no land. */
export function landOf(parts: LandParts): Land {
  const { w, h, trunk, plot } = parts;
  const plots = plottedOf(parts);
  const edge = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      edge[y * w + x] = (x === w - 1 ? 1 : 0) | (y === h - 1 ? 2 : 0) | (x === 0 ? 4 : 0) | (y === 0 ? 8 : 0);
  const yard = plots.find((p) => p.id === YARD_PLOT);
  return {
    w,
    h,
    deposit: parts.deposit,
    water: parts.water,
    ford: parts.ford ?? new Uint8Array(w * h),
    ...redwoods(w, h, trunk, plot),
    plot,
    plots,
    touch: touchOf(w, h, plot, plots.length),
    depot: parts.depot,
    origin: [yard?.x ?? 0, yard?.y ?? 0],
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
    return {
      plot: plotNumber(n),
      id: p.id,
      name: p.name,
      why: p.why,
      price: p.price,
      ring: p.ring,
      step: p.step,
      clearing: p.clearing ? countsOf(p.clearing) : null,
      tiles: b.tiles,
      x: b.x0,
      y: b.y0,
      w: b.x1 - b.x0 + 1,
      h: b.y1 - b.y0 + 1,
    };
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

/**
 * How much dearer a plot that rises is, in thousandths, with `n` plots that rise owned (`risingOwned`, a
 * part of one for land of another size than a guild plot's): 1,000 with none, each whole one more adds
 * `RISE.percent` per cent of it, rounded down to a whole thousandth, and a part of one as much of that.
 */
export function rise(n: number): number {
  let r = 1000;
  const whole = Math.floor(n);
  for (let k = 0; k < whole; k++) r += Math.floor((r * RISE.percent) / 100);
  if (n > whole) r += Math.floor((r * RISE.percent * (n - whole)) / 100);
  return r;
}

/**
 * What a plot that rises costs, of a base price, with `n` plots that rise owned, for `span` of them (its
 * tiles over `RISE.tiles`): its base spread over its tiles, each guild plot's worth of them at the rise the
 * yard comes to as they are bought, so a plot of 720 tiles pays its 3.75 rises, as 3.75 guild plots
 * bought one by one would; a guild plot, at the rise owned (`risen`). In whole thousands of Coins.
 */
export function risenOver(base: number, n: number, span: number): number {
  if (span <= 1) return risen(base, n);
  let sum = 0;
  for (let k = 0; k < span; k++) sum += Math.min(1, span - k) * rise(n + k);
  return Math.floor((base * sum) / span / 1_000_000) * 1000;
}

/** What a plot that rises costs, of a base price, with `n` plots that rise owned: in whole thousands of Coins. */
export const risen = (base: number, n: number): number => Math.floor((base * rise(n)) / 1_000_000) * 1000;

/** Whether a plot is of the land that rises in price, and counts toward the rise (`RISE`). */
export const rises = (p: Plotted): boolean => p.ring >= RISE.from;

/**
 * How many plots that rise a yard owns, as the rise counts them: their tiles over `RISE.tiles`, a part
 * of one for land of another size. On the guild land, where every plot has that many, it is how many it
 * owns, whole.
 */
export function risingOwned(y: { readonly land: Land; readonly plots: readonly Plot[] }): number {
  const tiles = y.land.plots.reduce((sum, q) => sum + (rises(q) && y.plots.includes(q.plot) ? q.tiles : 0), 0);
  return tiles / RISE.tiles;
}

/**
 * What a plot costs a yard that owns `plots`: its base price, or for a plot that rises, risen over its
 * own tiles from the land that rises the yard owns (`risenOver`, `risingOwned`). Nothing for a plot the
 * land does not have.
 */
export function plotPrice(y: { readonly land: Land; readonly plots: readonly Plot[] }, id: Plot): number {
  const p = y.land.plots[id];
  if (!p) return 0;
  return rises(p) ? risenOver(p.price, risingOwned(y), p.tiles / RISE.tiles) : p.price;
}
