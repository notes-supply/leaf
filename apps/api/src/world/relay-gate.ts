/**
 * What laying a yard again round what it built (`relaid`, `land.ts`) would change for it, in numbers only, and the gate
 * a re-lay must pass to be written (12-10, the owner: "keep players progress as much as possible, but breaking map
 * changes may be required"; 12-11, the lead: the sweep gates itself). Run by the relayer's worker on every yard before
 * anything is written (`workers/relayer-served.ts`), and by the proof and the dry run (`test/relay-check.ts`).
 *
 * Progress is never lost, exactly (`lost`, which must be empty): goals, commissions, projects and research done and the
 * ones under way (`done`, `hand`, `queue`, `line`, `got`, `board`, `launches`); Works Coins, but for what each piece
 * given back was worth (`till`); everything held, the depot's and what pieces hold together (`items`); the plans, and
 * that each plan of the whole yard stands where it was saved as it could before (`blueprints`, `plans`); every kind of
 * piece, standing or given back (`pieces`), and each standing piece's settings and what it holds, a tunnel's cargo too
 * (`cells`); the owned land (`land`), never smaller; what it holds of each thing in the ground, stream, ford and
 * standing redwood (`resources`), never less; a plot being cleared, and the plots cleared and not bought (`clearing`,
 * `cleared`); the land it could buy next, never dearer (`price`); room next to what it built, never less (`room`);
 * water carried on natural (`water shape`); and what its rising land was worth (`worth`).
 */
import {
  builtOf,
  DEPOSITS,
  fieldExcess,
  fieldLook,
  groundIn,
  LOOK,
  moatOf,
  pocketsOf,
  ribbon,
  straightSide,
} from "@sequoia-leaf/country";
import { worldSiteGround } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import { fromBase64 } from "@sequoia-leaf/factory/bytes.ts";
import { type KeptPiece, unpackCells } from "@sequoia-leaf/factory/cells.ts";

import { type Home, landsOf } from "./land.ts";

/** Tiles round what a yard built that count as room to grow next to it. */
export const NEAR = 6;
/** The longest straight shore a re-laid yard's carried water may have (12-11, the lead). */
export const WATER_SIDE = 8;

export interface Gate {
  /** What of the yard's progress differs, by name: must be none. */
  readonly lost: readonly string[];
  /** Why, for each line that failed or got worse, in counts and kinds only: no player, no place. */
  readonly explain: readonly string[];
  /** How many pieces were given back (0: the whole layout kept). */
  readonly returned: number;
  readonly owned: readonly [number, number];
  readonly room: readonly [number, number];
  readonly goal: readonly [number, number];
  readonly cheapest: readonly [number, number];
  /** The water carried on (laid where it was not): its longest straight shore, how many pools, and the largest's tiles. */
  readonly water: {
    readonly side: number;
    readonly pools: number;
    readonly largest: number;
    /** The longest straight shore of the water kept where it lay, beside what the yard built: the player's, never counted against it. */
    readonly kept: number;
  };
  /** What the owned land that rises was worth (each plot's `worth`, else its price), before and after. */
  readonly worth: readonly [number, number];
  /** The longest straight side of the land it owns, before and after. */
  readonly outline: readonly [number, number];
  /**
   * Each plot it could buy, is clearing or has cleared and not bought (`offersOf`): how many, and how many of them are
   * gone, at another price, smaller, or with less of something that lay in them.
   */
  readonly offers: Offers;
}

export interface Offers {
  readonly plots: number;
  readonly gone: number;
  readonly price: number;
  readonly smaller: number;
  readonly fewer: number;
}

/** Whether tile `i` lies on a plot the yard owns. */
function ownedTile(y: F.Yard, i: number): boolean {
  const p = y.land.plots[y.land.plot[i] ?? F.NONE];
  return p !== undefined && y.plots.includes(p.plot);
}

/** The tiles of the pool of a mask a tile is in (tiles joined across or down). */
function poolAt(mask: Uint8Array, w: number, h: number, tile: number): number {
  if (mask[tile] !== 1) return 0;
  const seen = new Uint8Array(mask.length);
  seen[tile] = 1;
  const todo = [tile];
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    const [x, z] = [i % w, Math.floor(i / w)];
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, z > 0 ? i - w : -1, z < h - 1 ? i + w : -1])
      if (j >= 0 && mask[j] === 1 && seen[j] === 0) {
        seen[j] = 1;
        todo.push(j);
      }
  }
  return todo.length;
}

/** The pools of a mask (tiles joined across or down), by their tiles. */
function poolsOf(mask: Uint8Array, w: number, h: number): number[] {
  const seen = new Uint8Array(mask.length);
  const out: number[] = [];
  const beside = (i: number): number[] => {
    const [x, z] = [i % w, Math.floor(i / w)];
    return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, z > 0 ? i - w : -1, z < h - 1 ? i + w : -1];
  };
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 1 || seen[i] === 1) continue;
    seen[i] = 1;
    const todo = [i];
    for (let k = 0; k < todo.length; k++)
      for (const j of beside(todo[k] ?? 0))
        if (j >= 0 && mask[j] === 1 && seen[j] === 0) {
          seen[j] = 1;
          todo.push(j);
        }
    out.push(todo.length);
  }
  return out;
}

/** The water a re-laid yard carried on: on its own plots and those it could buy next, but for water kept where something stands on or beside it. */
function waterOf(before: F.Yard, after: F.Yard): { readonly carried: Uint8Array; readonly kept: Uint8Array } {
  const { w, h } = after.land;
  const [ox, oz] = [after.land.origin[0] - before.land.origin[0], after.land.origin[1] - before.land.origin[1]];
  // What the yard stands on, or will by its plan of the whole yard, as the re-lay reads it (`builtOf`).
  const { stand } = builtOf(before);
  const carried = new Uint8Array(w * h);
  const kept = new Uint8Array(w * h);
  const at = (a: number, b: number): boolean =>
    a >= 0 && b >= 0 && a < before.land.w && b < before.land.h && stand[b * before.land.w + a] === 1;
  for (let i = 0; i < w * h; i++) {
    if (after.land.water[i] !== 1) continue;
    const id = after.land.plots[after.land.plot[i] ?? F.NONE]?.id ?? "";
    if (!(id === F.YARD_PLOT || id.startsWith("r-") || id.startsWith("n-"))) continue;
    const [x, z] = [(i % w) - ox, Math.floor(i / w) - oz];
    // Kept where it lay: water something stands on or beside (a waterwheel draws from it), as the re-lay keeps it.
    const drawn = at(x, z) || at(x + 1, z) || at(x - 1, z) || at(x, z + 1) || at(x, z - 1);
    const was =
      x >= 0 && z >= 0 && x < before.land.w && z < before.land.h && before.land.water[z * before.land.w + x] === 1;
    if (was && drawn) kept[i] = 1;
    else carried[i] = 1;
  }
  return { carried, kept };
}

/** The longest straight shore of a mask, and a tile on it. */
function longestShore(mask: Uint8Array, w: number, h: number): { readonly n: number; readonly tile: number } {
  const at = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < w && z < h && mask[z * w + x] === 1;
  let best = { n: 0, tile: -1 };
  for (const [ax, sx, sz] of [
    [1, 0, -1],
    [1, 0, 1],
    [0, -1, 0],
    [0, 1, 0],
  ] as const)
    for (let l = 0; l < (ax === 1 ? h : w); l++) {
      let run = 0;
      for (let t = 0; t < (ax === 1 ? w : h); t++) {
        const [x, z] = ax === 1 ? [t, l] : [l, t];
        run = at(x, z) && !at(x + sx, z + sz) ? run + 1 : 0;
        if (run > best.n) best = { n: run, tile: z * w + x };
      }
    }
  return best;
}

/** What the land a yard owns that rises is worth, as the rise counts it: each plot's `worth` where it keeps one, else its base price. */
const worthOf = (y: F.Yard): number => F.risingWorth(y);

/** The longest straight side of the land a yard owns. */
const outlineOf = (y: F.Yard): number =>
  straightSide(
    Uint8Array.from(y.land.plot, (_p, i) => (ownedTile(y, i) ? 1 : 0)),
    y.land.w,
    y.land.h,
  );

/** Free owned tiles within `NEAR` of anything built. */
function roomOf(y: F.Yard): number {
  const { w, h } = y.land;
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (!ownedTile(y, i) || y.kind[i] !== F.NONE || y.land.water[i] === 1 || (y.land.tree[i] ?? -1) >= 0) continue;
    const [x, z] = [i % w, Math.floor(i / w)];
    let near = false;
    for (let dz = -NEAR; dz <= NEAR && !near; dz++)
      for (let dx = -NEAR; dx <= NEAR; dx++) {
        const [a, b] = [x + dx, z + dz];
        if (a >= 0 && b >= 0 && a < w && b < h && y.kind[b * w + a] !== F.NONE) {
          near = true;
          break;
        }
      }
    if (near) n++;
  }
  return n;
}

/** Coins to reach each thing that lies in the ground, now: 0 on its own land, else the cheapest plot for sale holding it. */
function reachOf(y: F.Yard): Map<number, number> {
  const out = new Map<number, number>();
  const sale = new Set(y.land.plots.filter((p) => F.plotState(y, p.plot).state === "for sale").map((p) => p.plot));
  for (let i = 0; i < y.land.plot.length; i++) {
    const d = y.land.deposit[i] ?? F.NONE;
    if (d === F.NONE) continue;
    const p = y.land.plot[i] ?? F.NONE;
    const cost = ownedTile(y, i) ? 0 : F.isPlot(p) && sale.has(p) ? F.plotPrice(y, p) : Infinity;
    out.set(d, Math.min(out.get(d) ?? Infinity, cost));
  }
  return out;
}

const GROUND = new Set<number>(DEPOSITS.map(F.item));

/** Coins to reach every ground thing the goal in hand is made from: Infinity where one is out of reach; 0 for no goal. */
function goalCost(y: F.Yard): number {
  const g = y.hand === -1 ? undefined : F.GOALS[y.hand];
  if (g === undefined) return 0;
  const reach = reachOf(y);
  let cost = 0;
  g.want.forEach((n, good) => {
    if (n <= 0 || !F.isItem(good)) return;
    for (const thing of groundIn(good)) if (GROUND.has(thing)) cost += reach.get(thing) ?? Infinity;
  });
  return cost;
}

/** The cheapest plot for sale now, or -1. */
export function cheapestOf(y: F.Yard): number {
  const sale = y.land.plots.filter((p) => F.plotState(y, p.plot).state === "for sale");
  return sale.length === 0 ? -1 : Math.min(...sale.map((p) => F.plotPrice(y, p.plot)));
}

const owned = (y: F.Yard): number => y.plots.reduce((n, p) => n + (y.land.plots[p]?.tiles ?? 0), 0);

/** A yard's kept pieces (each once: a tunnel's far mouth comes with it), and its record. */
function keptOf(y: F.Yard): { readonly rec: Record<string, unknown>; readonly pieces: readonly KeptPiece[] } {
  const raw: unknown = JSON.parse(F.encode(y));
  const rec: Record<string, unknown> = typeof raw === "object" && raw !== null ? { ...raw } : {};
  const bytes = typeof rec.cells === "string" ? fromBase64(rec.cells) : null;
  const cells = bytes === null ? [] : unpackCells(bytes, y.land.w * y.land.h);
  const pieces = (Array.isArray(cells) ? cells : []).filter((o) => !(F.SPANS[o.kind] === 1 && (o.span ?? 0) < 0));
  return { rec, pieces };
}

/** Counts by key, from pairs. */
function tallyOf(pairs: Iterable<readonly [number, number]>): Map<number, number> {
  const out = new Map<number, number>();
  for (const [k, n] of pairs) if (n !== 0) out.set(k, (out.get(k) ?? 0) + n);
  return out;
}
const sameTally = (a: Map<number, number>, b: Map<number, number>): boolean =>
  a.size === b.size && [...a].every(([k, n]) => b.get(k) === n);
/** Whether `b` holds at least as much of each as `a`. */
const atLeast = (a: Map<number, number>, b: Map<number, number>): boolean =>
  [...a].every(([k, n]) => (b.get(k) ?? 0) >= n);

/** Everything held: the depot's and what each piece holds (on it, in its output, and in its store). */
function itemsOf(y: F.Yard, pieces: readonly KeptPiece[]): Map<number, number> {
  const pairs: (readonly [number, number])[] = Array.from(y.depot, (n, k) => [k, n] as const);
  for (const o of pieces) {
    for (const thing of [o.item, o.out, o.also, o.more])
      if (thing !== undefined && F.isItem(thing)) pairs.push([thing, 1]);
    for (const [thing, n] of o.held ?? []) pairs.push([thing, n]);
  }
  return tallyOf(pairs);
}

/** What the yard's owned land holds: each thing in the ground (by its number), and stream (-1), ford (-2) and standing redwoods (-3). */
function resourcesOf(y: F.Yard): Map<number, number> {
  const pairs: (readonly [number, number])[] = [];
  for (let i = 0; i < y.land.plot.length; i++) {
    if (!ownedTile(y, i)) continue;
    const d = y.land.deposit[i] ?? F.NONE;
    if (d !== F.NONE) pairs.push([d, 1]);
    if (y.land.water[i] === 1) pairs.push([-1, 1]);
    if (y.land.water[i] === 1 && y.land.ford[i] === 1) pairs.push([-2, 1]);
  }
  y.land.trees.forEach((tiles, t) => {
    if (y.felled[t] !== 1 && ownedTile(y, tiles[0] ?? -1)) pairs.push([-3, 1]);
  });
  return tallyOf(pairs);
}

/** What lies in a plot: its tiles, and how much of each thing in the ground, stream (-1), ford (-2) and standing redwoods (-3). */
function heldIn(y: F.Yard, p: F.Plot): { readonly tiles: number; readonly things: Map<number, number> } {
  let tiles = 0;
  const pairs: (readonly [number, number])[] = [];
  for (let i = 0; i < y.land.plot.length; i++) {
    if (y.land.plot[i] !== p) continue;
    tiles++;
    const d = y.land.deposit[i] ?? F.NONE;
    if (d !== F.NONE) pairs.push([d, 1]);
    if (y.land.water[i] === 1) pairs.push([-1, 1]);
    if (y.land.water[i] === 1 && y.land.ford[i] === 1) pairs.push([-2, 1]);
  }
  y.land.trees.forEach((trunk, t) => {
    if (y.felled[t] !== 1 && y.land.plot[trunk[0] ?? -1] === p) pairs.push([-3, 1]);
  });
  return { tiles, things: tallyOf(pairs) };
}

/** Whether a plot holds as much as another did: as many tiles, and as much of each thing. */
const holds = (a: ReturnType<typeof heldIn>, b: ReturnType<typeof heldIn>): boolean =>
  b.tiles >= a.tiles && atLeast(a.things, b.things);

/** The plots a yard could buy, is clearing, or has cleared and not bought. */
const offered = (y: F.Yard): F.Plotted[] =>
  y.land.plots.filter(
    (p) =>
      !y.plots.includes(p.plot) &&
      (F.plotState(y, p.plot).state === "for sale" || y.clearing?.plot === p.plot || y.cleared.includes(p.plot)),
  );

/**
 * Each plot `before` could buy, was clearing or had cleared (12-11, the lead): carried whole to `after`, for sale there
 * at the same Coin, with no fewer tiles than it had or counts (`Plotted.tiles`), whichever is less, and no less of each
 * thing that lay in it. Found by its name; else, for a land
 * made new (a yard that built nothing but its depot takes a new yard's first land), a plot of it at the same price that
 * holds as much, each once.
 */
export function offersOf(before: F.Yard, after: F.Yard): Offers {
  const out = { plots: 0, gone: 0, price: 0, smaller: 0, fewer: 0 };
  for (const [p, q] of pairsOf(before, after)) {
    out.plots++;
    if (q === undefined || F.plotState(after, q.plot).state !== "for sale") {
      out.gone++;
      continue;
    }
    const [had, has] = [heldIn(before, p.plot), heldIn(after, q.plot)];
    if (F.plotPrice(after, q.plot) !== F.plotPrice(before, p.plot)) out.price++;
    // Held to the tiles it counts (13-12, the lead): it may come back toward them, never below them.
    if (has.tiles < Math.min(had.tiles, p.tiles)) out.smaller++;
    if (!atLeast(had.things, has.things)) out.fewer++;
  }
  return out;
}

/**
 * Each plot `before` could buy, was clearing or had cleared, with the plot of `after` that carries it on: found by its
 * name; else, for a land made new, a plot of it at the same price that holds as much, each once; none where none does.
 */
function pairsOf(before: F.Yard, after: F.Yard): [F.Plotted, F.Plotted | undefined][] {
  const there = offered(after);
  const used = new Set<number>();
  return offered(before).map((p) => {
    const had = heldIn(before, p.plot);
    const cost = F.plotPrice(before, p.plot);
    const q =
      there.find((o) => o.name === p.name && !used.has(o.plot)) ??
      there.find((o) => !used.has(o.plot) && F.plotPrice(after, o.plot) === cost && holds(had, heldIn(after, o.plot)));
    if (q !== undefined) used.add(q.plot);
    return [p, q];
  });
}

/**
 * What a yard reaches after a laying, no less than before (12-12, the lead; `F.reachOf`, the rules' own `ground`,
 * tunnels and gatherers): tiles to build on; of each thing in the ground, tiles a gatherer can work; the water it can
 * draw from; the plots it owns. And each plot it could buy, counted as bought: of each thing in it, no fewer tiles a
 * gatherer can work from its land than on the land it came from (`F.workedIn`). Buying one cuts nothing off: land
 * bought only adds ground to step over.
 */
export function reachLost(before: F.Yard, after: F.Yard): [string, string][] {
  const out: [string, string][] = [];
  const [a, b] = [F.reachOf(before), F.reachOf(after)];
  if (b.tiles < a.tiles) out.push(["reach tiles", `tiles it reaches to build on: ${a.tiles} before, ${b.tiles} after`]);
  const fewer = [...a.worked].filter(([d, n]) => (b.worked.get(d) ?? 0) < n);
  if (fewer.length > 0)
    out.push([
      "reach worked",
      `tiles a gatherer can work: ${fewer.map(([d, n]) => `${F.ITEMS[d] ?? "thing"} ${n} before, ${b.worked.get(d) ?? 0} after`).join("; ")}`,
    ]);
  if (b.water < a.water) out.push(["reach water", `water it can draw from: ${a.water} tiles before, ${b.water} after`]);
  if (b.plots < a.plots)
    out.push(["reach plots", `plots it owns that it reaches: ${a.plots} before, ${b.plots} after`]);
  let short = 0;
  for (const [p, q] of pairsOf(before, after)) {
    if (q === undefined) continue;
    const [was, now] = [F.workedIn(before, p.plot), F.workedIn(after, q.plot)];
    if ([...was].some(([d, n]) => (now.get(d) ?? 0) < n)) short++;
  }
  if (short > 0)
    out.push([
      "offer worked",
      `plots it could buy with fewer tiles of a thing a gatherer can work once bought: ${short}`,
    ]);
  return out;
}

/**
 * How the plots a re-laid yard could buy look (12-12, the lead; `look.ts`): of each plot for sale, held or cleared that
 * is not its own, each bound it fails, by name, and how many plots fail it; the tiles on no plot between its land and
 * the plots round it (`moat`); and the tiles of dry ground on no plot closed in by its plots (`pockets`). A land not
 * laid round a yard (a new yard's) has none of these.
 */
export function lookOf(after: F.Yard): {
  readonly fails: ReadonlyMap<string, number>;
  /** Of each bound failed, the most any plot is past it, as a share of the bound (`fieldExcess`). */
  readonly worst: ReadonlyMap<string, number>;
  readonly moat: number;
  readonly pockets: number;
  /** Plots for sale that are ribbons (`ribbon`): never laid (12-12, the lead). */
  readonly ribbons: number;
} {
  const fails = new Map<string, number>();
  if (!after.land.plots.some((p) => p.id.startsWith("r-") || p.id.startsWith("n-")))
    return { fails, worst: new Map(), moat: 0, pockets: 0, ribbons: 0 };
  const { w, h } = after.land;
  const tilesOf = new Map<number, number[]>();
  after.land.plot.forEach((p, i) => {
    if (p !== F.NONE) (tilesOf.get(p) ?? tilesOf.set(p, []).get(p) ?? []).push(i);
  });
  const dry = (i: number): boolean => ownsAt(after, i) && after.land.water[i] !== 1 && !F.redwoodAt(after, i);
  const sale = offered(after);
  // Its plots: those it owns, could buy, and every plot round its land, as the land maker lays them (its crown's fields).
  const owns = (p: number): boolean => F.isPlot(p) && after.plots.includes(p);
  const theirs = (p: number): boolean =>
    F.isPlot(p) && (owns(p) || sale.some((o) => o.plot === p) || (after.land.touch[p] ?? []).some((q) => owns(q)));
  const yards = (i: number): boolean => theirs(after.land.plot[i] ?? F.NONE);
  const worst = new Map<string, number>();
  let ribbons = 0;
  for (const p of sale) {
    const looks = fieldLook(after.land.plot, w, h, p.plot, tilesOf.get(p.plot) ?? [], dry, yards, F.NONE);
    if (ribbon(looks)) ribbons++;
    for (const [name, past] of fieldExcess(looks)) {
      fails.set(name, (fails.get(name) ?? 0) + 1);
      worst.set(name, Math.max(worst.get(name) ?? 0, past));
    }
  }
  return {
    fails,
    worst,
    ribbons,
    moat: moatOf(after.land.plot, w, h, F.NONE, (p) => F.isPlot(p) && after.plots.includes(p)),
    pockets: pocketsOf(after.land.plot, after.land.water, w, h, F.NONE, theirs),
  };
}

/**
 * How much larger a plot for sale carried on may come out of a laying, at most, as a share of its tiles before: a
 * tripwire for a bug (12-12, the lead): main's walk grows one 3.05 times at most (12-12), rounded up to the next quarter.
 */
export const GROWN_TRIPWIRE = 3.25;

/** What a laying on a home is gated by there: the lane from its site's gate, and the site's outline (`Gates`). */
export const gatesAt = (home: Home): Gates => ({
  after: gateIn(home.site),
  inside: worldSiteGround(home.ground, home.site, home.place).inside,
});

/** Where a yard's lane starts, before and after, as each land's own tiles: its site's gate, where it has one. */
export const gateIn = (site: {
  readonly x: number;
  readonly y: number;
  readonly gate: { readonly x: number; readonly y: number };
}): readonly [number, number] => [site.gate.x - site.x, site.gate.y - site.y];

export interface Gates {
  readonly before?: readonly [number, number];
  readonly after?: readonly [number, number];
  /** The outline of the site laid on, as its land's tiles (1 inside): no plot tile lies past it. */
  readonly inside?: ArrayLike<number>;
}

/** Whether tile `i` is on a plot the yard owns. */
const ownsAt = (y: F.Yard, i: number): boolean => {
  const p = y.land.plot[i] ?? F.NONE;
  return F.isPlot(p) && y.plots.includes(p);
};

/** A tile a player can build on: on a plot the yard owns, nothing standing on it, no water, no redwood. */
const buildable = (y: F.Yard, i: number): boolean =>
  ownsAt(y, i) && y.kind[i] === F.NONE && y.land.water[i] !== 1 && !F.redwoodAt(y, i);

/** The tiles a yard owns, and those it can build on. */
const ownedTiles = (y: F.Yard): number =>
  Array.from(y.land.plot.keys()).reduce((n, i) => n + (ownsAt(y, i) ? 1 : 0), 0);
const canBuild = (y: F.Yard): number =>
  Array.from(y.land.plot.keys()).reduce((n, i) => n + (buildable(y, i) ? 1 : 0), 0);

/** The pieces a mask is in, joined across and down. */
function piecesIn(mask: (i: number) => boolean, w: number, h: number): number {
  const seen = new Uint8Array(w * h);
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (seen[i] === 1 || !mask(i)) continue;
    n++;
    seen[i] = 1;
    const todo = [i];
    for (let k = 0; k < todo.length; k++) {
      const t = todo[k] ?? 0;
      const [x, z] = [t % w, Math.floor(t / w)];
      for (const j of [x > 0 ? t - 1 : -1, x < w - 1 ? t + 1 : -1, z > 0 ? t - w : -1, z < h - 1 ? t + w : -1])
        if (j >= 0 && seen[j] === 0 && mask(j)) {
          seen[j] = 1;
          todo.push(j);
        }
    }
  }
  return n;
}

/**
 * Whether a cart could reach the depot's door (the tile two south of its middle) from the site's gate, as the page's
 * lane goes (`apps/works/src/lane.ts`): over the site's land, crossing nothing that stands but what carries (a belt),
 * no redwood, the stream only at a ford; across, down or corner to corner, from the gate's tile whatever lies there.
 */
function laneReaches(y: F.Yard, gate: readonly [number, number]): boolean {
  const { w, h } = y.land;
  const door = (y.land.depot[1] + 2) * w + y.land.depot[0];
  const passes = (i: number): boolean =>
    (y.land.plot[i] ?? F.NONE) !== F.NONE &&
    (y.kind[i] === F.NONE || F.CARRIES[y.kind[i] ?? F.NONE] === 1) &&
    !F.redwoodAt(y, i) &&
    (y.land.water[i] !== 1 || y.land.ford[i] === 1);
  const seen = new Uint8Array(w * h);
  const todo: number[] = [];
  // The gate's tile, stepped toward the depot till it is on the land, and its way out, as the page's gate does (`siteGate`).
  let [tx, tz] = [gate[0], gate[1]];
  const [dx0, dz0] = [y.land.depot[0] - tx, y.land.depot[1] - tz];
  const onLand = (x: number, z: number): boolean =>
    x >= 0 && z >= 0 && x < w && z < h && (y.land.plot[z * w + x] ?? F.NONE) !== F.NONE;
  for (let k = 0; k < 6 && !onLand(tx, tz); k++)
    if (Math.abs(dx0) >= Math.abs(dz0)) tx += Math.sign(dx0);
    else tz += Math.sign(dz0);
  let out: readonly [number, number] =
    Math.abs(dx0) >= Math.abs(dz0) ? [-Math.sign(dx0) || 1, 0] : [0, -Math.sign(dz0) || 1];
  let best = -Infinity;
  for (const d of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ] as const) {
    if (onLand(tx + d[0], tz + d[1])) continue;
    const away = -(d[0] * (y.land.depot[0] - tx) + d[1] * (y.land.depot[1] - tz));
    if (away > best) [best, out] = [away, d];
  }
  // The lane starts at the first tile it may cross, in from the gate and to either side (`startOf`).
  let start = -1;
  for (let d = 0; d <= 3 && start < 0; d++)
    for (const side of [0, 1, -1, 2, -2]) {
      const [x, z] = [tx - out[0] * d + out[1] * side, tz - out[1] * d + out[0] * side];
      if (x >= 0 && z >= 0 && x < w && z < h && passes(z * w + x)) {
        start = z * w + x;
        break;
      }
    }
  if (start < 0) return false;
  seen[start] = 1;
  todo.push(start);
  for (let k = 0; k < todo.length; k++) {
    const t = todo[k] ?? 0;
    if (t === door) return true;
    const [x, z] = [t % w, Math.floor(t / w)];
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const [a, b] = [x + dx, z + dz];
        const j = b * w + a;
        if ((dx === 0 && dz === 0) || a < 0 || b < 0 || a >= w || b >= h || seen[j] === 1 || !passes(j)) continue;
        // No corner cut past what stands, and none through a fence (between land it owns and not), as a cart goes.
        if (dx !== 0 && dz !== 0 && (!passes(z * w + a) || !passes(b * w + x) || ownsAt(y, t) !== ownsAt(y, j)))
          continue;
        seen[j] = 1;
        todo.push(j);
      }
  }
  return false;
}

/**
 * The shape of a yard's land a player relies on, after a laying (12-12, the lead), each a check, each failure by name
 * with what it says: no fewer tiles owned, nor fewer it can build on; each plot it owns or could buy one piece; its
 * owned land in no more pieces; each plot it could buy next to its land along ground it can build on; where the lane
 * reached the depot's door from the gate, it still does; each plot's id kept apart once; nothing standing off its own
 * land; nothing lying in water on its plots.
 */
export function shapeOf(before: F.Yard, after: F.Yard, gates: Gates = {}): [string, string][] {
  const out: [string, string][] = [];
  const { w, h } = after.land;
  const [tb, ta] = [ownedTiles(before), ownedTiles(after)];
  if (ta < tb) out.push(["owned tiles", `tiles owned: ${tb} before, ${ta} after`]);
  const [bb, ba] = [canBuild(before), canBuild(after)];
  if (ba < bb) out.push(["buildable", `owned tiles free to build on: ${bb} before, ${ba} after`]);
  // Each plot it owns or could buy, one piece.
  const theirs = after.land.plots.filter((p) => after.plots.includes(p.plot) || p.id.startsWith("n-"));
  const split = theirs.filter((p) => piecesIn((i) => after.land.plot[i] === p.plot, w, h) > 1);
  if (split.length > 0) out.push(["plot pieces", `plots owned or for sale in more than one piece: ${split.length}`]);
  const [pb, pa] = [
    piecesIn((i) => ownsAt(before, i), before.land.w, before.land.h),
    piecesIn((i) => ownsAt(after, i), w, h),
  ];
  if (pa > pb) out.push(["owned pieces", `owned land in ${pb} pieces before, ${pa} after`]);
  // Each plot it could buy that it carried, beside its land along ground it can build on (no water, no redwood, both sides).
  const ground = (i: number): boolean => after.land.water[i] !== 1 && !F.redwoodAt(after, i);
  const apart = offered(after)
    .filter((p) => p.id.startsWith("n-"))
    .filter((p) => {
      for (let i = 0; i < w * h; i++) {
        if (after.land.plot[i] !== p.plot || !ground(i)) continue;
        const [x, z] = [i % w, Math.floor(i / w)];
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, z > 0 ? i - w : -1, z < h - 1 ? i + w : -1])
          if (j >= 0 && ownsAt(after, j) && ground(j)) return false;
      }
      return true;
    });
  if (apart.length > 0) out.push(["offer ground", `plots for sale not beside its land on dry ground: ${apart.length}`]);
  // The lane, where it reached (on land of before the world with no gate told, taken as reaching).
  const reached = gates.before === undefined || laneReaches(before, gates.before);
  if (gates.after !== undefined && reached && !laneReaches(after, gates.after))
    out.push(["lane", "the lane reached the depot's door from the gate before, and does not after"]);
  // Each id kept apart once (`r-`, `n-`), never again on a move.
  const twice = after.land.plots.filter((p) => /^(r|n)-(r|n)-/.test(p.id));
  if (twice.length > 0) out.push(["ids", `plot ids kept apart twice: ${twice.length}`]);
  // Nothing standing off its land, nothing lying in water on its plots.
  let off = 0;
  let wet = 0;
  for (let i = 0; i < w * h; i++) {
    if (after.kind[i] !== F.NONE && !ownsAt(after, i)) off++;
    const mine = theirs.some((p) => p.plot === after.land.plot[i]);
    if (
      mine &&
      after.land.water[i] === 1 &&
      ((after.land.deposit[i] ?? F.NONE) !== F.NONE || (after.land.tree[i] ?? -1) >= 0)
    )
      wet++;
  }
  if (off > 0) out.push(["off land", `tiles of pieces off its own land: ${off}`]);
  if (wet > 0) out.push(["wet", `tiles of its plots with a thing in the ground or a redwood in water: ${wet}`]);
  // What a player can do with it (12-12, the lead): reach no less, and every plot it could buy a field.
  out.push(...reachLost(before, after));
  // The look of the plots it could buy is aimed at, never held for (12-12, the lead): a moat or a pocket is.
  const look = lookOf(after);
  if (look.moat > LOOK.moat)
    out.push(["moat", `tiles on no plot between its land and the plots round it: ${look.moat}`]);
  // Land it should not get (12-12, Astra round 7): a plot for sale at a lower step than it could buy before (or a player
  // could move to buy land early; by step, not Coins: bare land at half price and the rise by worth are the price rules'
  // business); a plot carried on grown past `GROWN_TRIPWIRE` (a tripwire for a bug: main's walk never comes near it); a
  // plot's tile past the site's outline.
  const lowest = (y: F.Yard): number =>
    Math.min(...y.land.plots.filter((p) => F.plotState(y, p.plot).state === "for sale").map((p) => p.step));
  const [sb, sa] = [lowest(before), lowest(after)];
  if (Number.isFinite(sb) && sa < sb)
    out.push(["cheaper", `the lowest step of a plot for sale: ${sb} before, ${sa} after`]);
  const tilesIn = (y: F.Yard, p: number): number => y.land.plot.reduce((n, q) => n + (q === p ? 1 : 0), 0);
  const larger = pairsOf(before, after).filter(
    ([p, q]) => q !== undefined && tilesIn(after, q.plot) > GROWN_TRIPWIRE * tilesIn(before, p.plot),
  );
  if (larger.length > 0) out.push(["larger", `plots for sale grown past the tripwire: ${larger.length}`]);
  const { inside } = gates;
  if (inside !== undefined) {
    let past = 0;
    after.land.plot.forEach((p, i) => (past += p !== F.NONE && inside[i] !== 1 ? 1 : 0));
    if (past > 0) out.push(["outside", `plot tiles past the site's outline: ${past}`]);
  }

  return out;
}

/** A kept piece as a line, where it stands from its land's origin: its settings and what it holds. */
const lineOf = (y: F.Yard, o: KeptPiece): string => JSON.stringify({ ...o, tile: whereOf(y, o) });

/** A yard's plot being cleared, as a line: by the plot's name, its start, what it asked for and what it was given. */
const clearingOf = (y: F.Yard): string | null =>
  y.clearing === null
    ? null
    : JSON.stringify({
        name: y.land.plots[y.clearing.plot]?.name ?? "",
        start: y.clearing.start,
        want: Array.from(y.clearing.want),
        filled: Array.from(y.clearing.filled),
      });

/** The plots a yard has cleared and not bought, by name. */
const clearedOf = (y: F.Yard): string[] =>
  y.cleared
    .filter((p) => !y.plots.includes(p))
    .map((p) => y.land.plots[p]?.name ?? "")
    .toSorted();

/** Where a kept piece stands from its land's origin, and its kind: what it is, wherever its land puts it. */
const whereOf = (y: F.Yard, o: KeptPiece): string =>
  `${o.kind} ${(o.tile % y.land.w) - y.land.origin[0]},${Math.floor(o.tile / y.land.w) - y.land.origin[1]}`;

/** Every piece a yard has of each kind: standing, to hand, and paid back as given back (`given`). */
const kinds = (standing: readonly KeptPiece[], spare: Uint8Array, given: readonly KeptPiece[]): Map<number, number> =>
  tallyOf([
    ...standing.map((o) => [o.kind, 1] as const),
    ...Array.from(spare, (n, k) => [k, n] as const),
    ...given.filter((o) => o.free !== true).map((o) => [o.kind, 1] as const),
  ]);

/** A yard's plans, slot by slot, each as it reads from the land's origin (a plan of the whole yard is of the land's tiles). */
function plansOf(y: F.Yard): readonly (readonly { readonly kind: number; readonly line: string }[] | null)[] {
  return y.blueprints.map((b) => {
    if (b === null || b === undefined) return null;
    const mine = b.whole && b.site === undefined;
    return F.piecesOf(b.pieces).map((p) => ({
      kind: p.kind,
      line: JSON.stringify({ ...p, x: mine ? p.x - y.land.origin[0] : p.x, y: mine ? p.y - y.land.origin[1] : p.y }),
    }));
  });
}

/** Kinds by name with counts, as a phrase: "3 belt, 1 drill". */
const kindsSaid = (of: Iterable<number>): string => {
  const t = tallyOf([...of].map((k) => [k, 1] as const));
  return [...t].map(([k, n]) => `${n} ${F.KINDS[k] ?? "piece"}`).join(", ") || "none";
};
const resourceSaid = (k: number): string =>
  k === -1 ? "stream" : k === -2 ? "ford" : k === -3 ? "standing redwood" : (F.ITEMS[k] ?? "thing");

/** What makes the price of the cheapest plot for sale now: its base, ring, size, and the rise the yard's land gives it. */
function termsOf(y: F.Yard): string {
  const sale = y.land.plots.filter((p) => F.plotState(y, p.plot).state === "for sale");
  const cheapest = sale.toSorted((a, b) => F.plotPrice(y, a.plot) - F.plotPrice(y, b.plot))[0];
  if (cheapest === undefined) return "none for sale";
  const rising = F.risingWorth(y);
  return `${F.plotPrice(y, cheapest.plot)} Coins: base ${cheapest.price}, ring ${cheapest.ring}, ${cheapest.tiles} tiles, rising land owned worth ${rising} Coins, rises ${F.rises(cheapest) ? "yes" : "no"}`;
}

/** What laying `before` again as `after` changed of what the gate holds (see the head of this file). */
export function gateOf(before: F.Yard, after: F.Yard, gates: Gates = {}): Gate {
  const [kb, ka] = [keptOf(before), keptOf(after)];
  const stands = new Set(ka.pieces.map((o) => whereOf(after, o)));
  const back = kb.pieces.filter((o) => !stands.has(whereOf(before, o)));
  // Each piece given back was worth to its player what taking it up gives back (`worthAt`), in thousandths of a Coin.
  const worth = back.reduce((a, o) => a + F.worthAt(before, o.tile) * F.MILLI, 0);
  const lost: string[] = [];
  const explain: string[] = [];
  for (const field of ["done", "hand", "queue", "line", "got", "board", "launches"])
    if (JSON.stringify(kb.rec[field]) !== JSON.stringify(ka.rec[field])) lost.push(field);
  // Plans, each from the land's origin.
  const [pb, pa] = [plansOf(before), plansOf(after)];
  const plansLost = pb.flatMap((plan, k) => {
    const now = pa[k];
    if (plan === null) return [];
    if (now === null || now === undefined)
      return [
        `plan ${k + 1}: ${plan.length} pieces (${kindsSaid(plan.map((p) => p.kind))}) did not carry: it does not read on the new land`,
      ];
    const same =
      JSON.stringify(plan.map((p) => p.line).toSorted()) === JSON.stringify(now.map((p) => p.line).toSorted());
    return same
      ? []
      : [`plan ${k + 1}: ${plan.length} pieces before, ${now.length} after (${kindsSaid(plan.map((p) => p.kind))})`];
  });
  if (plansLost.length > 0) {
    lost.push("blueprints");
    explain.push(
      `blueprints: ${pb.filter((p) => p !== null).length} before, ${pa.filter((p) => p !== null).length} after`,
      ...plansLost,
    );
  }
  if (after.till !== before.till + worth) {
    lost.push("till");
    explain.push(`Coins: ${before.till} before, ${after.till} after, ${worth} given back for pieces (thousandths)`);
  }
  const [ib, ia] = [itemsOf(before, kb.pieces), itemsOf(after, ka.pieces)];
  if (!sameTally(ib, ia)) {
    lost.push("items");
    const depotWas = tallyOf(Array.from(before.depot, (n, k) => [k, n] as const));
    const depotNow = tallyOf(Array.from(after.depot, (n, k) => [k, n] as const));
    for (const k of new Set([...ib.keys(), ...ia.keys()]))
      if ((ib.get(k) ?? 0) !== (ia.get(k) ?? 0))
        explain.push(
          `items: ${F.ITEMS[k] ?? "thing"}, ${ib.get(k) ?? 0} before (${depotWas.get(k) ?? 0} in the depot, the rest on pieces), ${ia.get(k) ?? 0} after (${depotNow.get(k) ?? 0} in the depot)${before.clearing === null ? "" : `; a clearing under way, ${after.clearing === null ? "not carried" : "carried"}`}`,
        );
  }
  if (!sameTally(kinds(kb.pieces, before.spare, []), kinds(ka.pieces, after.spare, back))) lost.push("pieces");
  if (owned(after) < owned(before)) lost.push("land");
  const [rb, ra] = [resourcesOf(before), resourcesOf(after)];
  if (!atLeast(rb, ra)) {
    lost.push("resources");
    for (const [k, n] of rb)
      if ((ra.get(k) ?? 0) < n)
        explain.push(`resources: ${resourceSaid(k)}, ${n} tiles before, ${ra.get(k) ?? 0} after`);
  }
  if (back.length > 0) {
    const why = new Map<string, number>();
    const [dx, dy] = [after.land.origin[0] - before.land.origin[0], after.land.origin[1] - before.land.origin[1]];
    for (const o of back) {
      const p = F.piecesAt(before, [o.tile])[0];
      const said =
        p === undefined ? "not read" : (F.refusals(after, [{ ...p, x: p.x + dx, y: p.y + dy }])[0] ?? "stands");
      const key = `${F.KINDS[o.kind] ?? "piece"}: ${said}`;
      why.set(key, (why.get(key) ?? 0) + 1);
    }
    explain.push(`given back: ${[...why].map(([k, n]) => `${n} ${k}`).join("; ")}`);
  }
  // Each standing piece as it stood: its settings and what it holds, a tunnel's cargo too, the same bytes.
  const was = new Map(kb.pieces.map((o) => [whereOf(before, o), lineOf(before, o)]));
  const changed = ka.pieces.filter((o) => {
    const line = was.get(whereOf(after, o));
    return line !== undefined && line !== lineOf(after, o);
  });
  if (changed.length > 0) {
    lost.push("cells");
    explain.push(`pieces standing with other settings or holdings: ${kindsSaid(changed.map((o) => o.kind))}`);
  }
  // A plot being cleared, by its name, what it asked for and what it was given; and the plots cleared and not bought.
  if (clearingOf(before) !== clearingOf(after)) {
    lost.push("clearing");
    explain.push(
      `a plot being cleared: ${before.clearing === null ? "none" : "one"} before, ${after.clearing === null ? "none" : "one"} after`,
    );
  }
  const [cb, ca] = [clearedOf(before), clearedOf(after)];
  if (JSON.stringify(cb) !== JSON.stringify(ca)) {
    lost.push("cleared");
    explain.push(`plots cleared and not bought: ${cb.length} before, ${ca.length} after`);
  }
  // Each plan of the whole yard stands where it was saved as it could before: no piece of it refused that was not.
  const unusable = before.blueprints.flatMap((plan, k) => {
    const now = after.blueprints[k];
    if (plan === null || plan === undefined || now === null || now === undefined) return [];
    if (!plan.whole || plan.site !== undefined || !now.whole) return [];
    const refused = (y: F.Yard, p: typeof plan): Set<string> => {
      const made = F.yardPlan(y, p);
      return new Set(
        made.stood.flatMap((q, i) =>
          made.why[i] === null || made.why[i] === undefined
            ? []
            : [`${q.kind} ${q.x - y.land.origin[0]},${q.y - y.land.origin[1]}`],
        ),
      );
    };
    const [could, can] = [refused(before, plan), refused(after, now)];
    const newly = [...can].filter((key) => !could.has(key));
    return newly.length > 0 ? [newly.length] : [];
  });
  if (unusable.length > 0) {
    lost.push("plans");
    explain.push(
      `plans of the whole yard that no longer stand where they were saved: ${unusable.length}, ${unusable.reduce((x, n) => x + n, 0)} pieces refused`,
    );
  }
  // The shape of its land (12-12, the lead): what a player relies on of it, each a check (`shapeOf`).
  const shape = shapeOf(before, after, gates);
  for (const [name, said] of shape) {
    lost.push(name);
    explain.push(said);
  }
  // Every plot it could buy, was clearing or had cleared: whole, at the same Coin (12-11, the lead).
  const offers = offersOf(before, after);
  if (offers.gone + offers.price + offers.smaller + offers.fewer > 0) {
    lost.push("offers");
    explain.push(
      `plots it could buy: ${offers.plots}; gone ${offers.gone}, another price ${offers.price}, smaller ${offers.smaller}, with less in them ${offers.fewer}`,
    );
  }
  const cheapest: readonly [number, number] = [cheapestOf(before), cheapestOf(after)];
  // The land it could buy next, never dearer (12-10, the lead): and never gone.
  if (cheapest[0] >= 0 && (cheapest[1] < 0 || cheapest[1] > cheapest[0])) lost.push("price");
  if (cheapest[0] >= 0 && (cheapest[1] < 0 || cheapest[1] > cheapest[0]))
    explain.push(
      `prices: ${before.plots.length} plots owned before, ${after.plots.length} after; before ${termsOf(before)}; after ${termsOf(after)}`,
    );
  const room: readonly [number, number] = [roomOf(before), roomOf(after)];
  // Room to grow next to what it built, never less (12-10, the lead).
  // Room next to what it built, never less (12-10, the lead); a yard that built nothing but its depot has none to lose.
  if (room[1] < room[0] && !builtOf(before).fresh) {
    lost.push("room");
    explain.push(`room next to what it built: ${room[0]} tiles before, ${room[1]} after`);
  }
  const { carried, kept } = waterOf(before, after);
  const pools = poolsOf(carried, after.land.w, after.land.h);
  const water = {
    side: straightSide(carried, after.land.w, after.land.h),
    pools: pools.length,
    largest: Math.max(0, ...pools),
    kept: straightSide(kept, after.land.w, after.land.h),
  };
  // Carried water natural: no canal, comb, T or box (12-11, the lead). Water kept beside what it built is the player's.
  if (water.side > WATER_SIDE) {
    lost.push("water shape");
    const shore = longestShore(carried, after.land.w, after.land.h);
    explain.push(
      `water carried on: longest straight shore ${water.side}, its tiles laid, its pool ${poolAt(carried, after.land.w, after.land.h, shore.tile)} tiles, in ${water.pools} pools; kept beside what it built: longest ${water.kept}`,
    );
  }
  const landWorth: readonly [number, number] = [worthOf(before), worthOf(after)];
  // What its land was worth, never less nor more (12-11, the lead): the rise is to count it.
  if (landWorth[1] !== landWorth[0]) {
    lost.push("worth");
    explain.push(`worth of owned land that rises: ${landWorth[0]} Coins before, ${landWorth[1]} after`);
  }
  return {
    lost,
    explain,
    water,
    worth: landWorth,
    outline: [outlineOf(before), outlineOf(after)],
    offers,
    returned: back.length,
    owned: [owned(before), owned(after)],
    room,
    goal: [goalCost(before), goalCost(after)],
    cheapest,
  };
}

/** Why a claim or a move is refused when its laying would lose `held`: what to change where no home can cure it. */
export function takeRefusal(text: string, records: ReadonlyMap<string, string>, held: readonly string[]): string {
  const y = F.decode(text, landsOf(text, records));
  const door = y === null ? -1 : (y.land.depot[1] + 2) * y.land.w + y.land.depot[0];
  const kind = y === null ? F.NONE : (y.kind[door] ?? F.NONE);
  // Something standing on its depot's door: no lane reaches it on any home.
  if (held.includes("lane") && kind !== F.NONE && F.CARRIES[kind] !== 1)
    return `Your ${(F.KINDS[kind] ?? "piece").toLowerCase()} stands on your depot's door, so no cart could reach it. Move it, then take a home.`;
  return "That home cannot hold your yard as it is, so nothing has changed. Try another home.";
}

/**
 * What laying a yard's text again as `made` (its text and its land's record) would lose, by kind (`gateOf`): none for
 * one the sweep may write. A yard that does not read, before or after, would lose it all.
 */
export function lostOf(
  text: string,
  records: ReadonlyMap<string, string>,
  made: { readonly text: string; readonly record: { readonly id: string; readonly body: string } },
  output = false,
  gates: Gates = {},
): readonly string[] {
  const before = F.decode(text, landsOf(text, records));
  const bodies = new Map([...records, [made.record.id, made.record.body]]);
  const after = F.decode(made.text, landsOf(made.text, bodies));
  if (before === null || after === null) return ["unreadable"];
  const lost = gateOf(before, after, gates).lost;
  return lost.length > 0 || !output ? lost : sweepHolds(before, after);
}

/**
 * What else the sweep holds a laying for, not a claim or a move: kept for good, and holding costs its player nothing
 * (12-12, the lead), so any look count more than `SWEEP_LOOK` past its bound (`look`), laid again on a later release;
 * then ten minutes run on, no less made, where roads change routes (`outputLost`).
 */
export function sweepHolds(before: F.Yard, after: F.Yard): readonly string[] {
  if ([...lookOf(after).worst.values()].some((past) => past > SWEEP_LOOK)) return ["look"];
  return outputLost(before, after);
}

/** How far past its bound any look count of a sweep's laying may be (`lostOf`): a quarter. */
export const SWEEP_LOOK = 0.25;

/** Ten minutes of play. */
const TEN_MINUTES = 10 * 60 * 1000;

type Ctx = Parameters<typeof F.FACTORY.advance>[1];
const ctxAt = (now: number): Ctx => ({
  now,
  player: { id: "00000000-0000-4000-8000-0000000e7ac7", guest: false },
  seed: 1,
  room: 1e12,
  awards: [],
  postcards: {},
});

/** A yard run on from its last tick to now, then ten minutes more, as Leaf runs one. */
export function tenMinutesOf(y: F.Yard): F.Yard {
  const woke = F.FACTORY.advance(y, ctxAt(y.at));
  return F.FACTORY.advance(woke, ctxAt(woke.at + TEN_MINUTES));
}

/** A copy of a yard, read back from its text on its own land and its outposts' (12-13: one with an outpost read no land). */
export function copyOf(y: F.Yard): F.Yard {
  const lands = [y, ...y.outposts].flatMap((o): [string, F.Land][] =>
    o.land.id === undefined ? [] : [[o.land.id, o.land]],
  );
  const z = F.decode(F.encode(y), new Map(lands));
  if (z === null) throw new Error("A yard does not read back.");
  return z;
}

/** What reached the depot between `from` and `to` (the same yard run on): sold, paid, till and each thing's tally. */
export const depotGain = (from: F.Yard, to: F.Yard): string =>
  JSON.stringify([
    to.sold - from.sold,
    to.paid - from.paid,
    to.till - from.till,
    Array.from(to.depot, (n, k) => n - (from.depot[k] ?? 0)),
  ]);

/** Things that reached a yard's depot between `from` and `to` (the same yard run on). */
const reached = (from: F.Yard, to: F.Yard): number =>
  Array.from(to.depot, (n, k) => n - (from.depot[k] ?? 0)).reduce((x, n) => x + Math.max(0, n), 0);

/**
 * What a yard laid again would make less of in ten minutes than it would have as it stood (12-11, the lead: the sweep
 * holds such a yard): Coins sold at the depot, and things reaching it. None for one that makes as much or more.
 */
export function outputLost(before: F.Yard, after: F.Yard): readonly string[] {
  const [a, b] = [tenMinutesOf(copyOf(before)), tenMinutesOf(copyOf(after))];
  return b.sold - after.sold < a.sold - before.sold || reached(after, b) < reached(before, a) ? ["output"] : [];
}
