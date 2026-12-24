/**
 * What the picture needs that is worked out from what stands where: the shape of every belt, the
 * lines between pylons, where the fence runs and the gate stands, which plots carry a signpost.
 * None of it changes until the rules change the yard, so it is worked out once for each change they
 * count (`y.rev`) and kept by it (`layout`), in flat lists of numbers like the yard's own: nothing is
 * made for each piece. And the yard as it would
 * be with the pieces in hand set down (`asIf`), for drawing them.
 */

import {
  farShutFromBits,
  FIXED,
  gradeOf,
  HATCH,
  holderOf,
  type Land,
  layOver,
  LEAPFROG,
  litAt,
  litOf,
  nextOf,
  NONE,
  type Piece,
  piecesAt,
  plotPrice,
  plotState,
  type Plotted,
  powerRoot,
  REACH,
  REACHES,
  readyToBuy,
  redwoodAt,
  SHUTS,
  SPANS,
  squared,
  STUDIES,
  tilesOf,
  wayOut,
  waysOf,
  type Yard,
  type YardPlace,
} from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { type Arms, TILE } from "./art/belts.ts";
import { drawnFrom } from "./big.ts";
import { gateOf, siteGateOf } from "./figure/gate.ts";
import { pageOf } from "./kinds/index.ts";
import { type Gate, type Lane, type LanePart, laneSteps } from "./lane.ts";
import { layoutRevision } from "./layout-revision.ts";
import { sharedEdges, type Stretch } from "./shapes.ts";
import { draws, type Group } from "./state.ts";
import { atOnce } from "./steps.ts";

export interface Sign {
  plot: Plotted;
  /** What it costs the yard now (`plotPrice`), as its board says. */
  price: number;
  /** Where its post stands, in the yard's pixels. */
  x: number;
  y: number;
}

export interface Layout {
  /** The yard it was worked out for, and the yard's count of changes then. */
  readonly yard: Yard;
  readonly rev: number;
  /** The arms of every tile that carries, by tile (`Arms`); 0 for the rest. */
  arms: Uint8Array;
  /** Row-indexed tiles with belts (`arms[i] !== 0`): `beltRows[ty]..beltRows[ty+1]` slice `beltTiles`. */
  beltTiles: Int32Array;
  beltRows: Int32Array;
  /** Row-indexed tiles with standing pieces (`page.draw` & `drawnFrom`): `standRows[ty]..standRows[ty+1]` slice `standTiles`. */
  standTiles: Int32Array;
  standRows: Int32Array;
  /** A long flight can be visible even when the arm is beyond the edge. */
  longHops: boolean;
  /** Powered tiles whose kind emits lamps or fires (`page.lamps`). */
  litTiles: Int32Array;
  /** Row-indexed water tiles on the land (cached once per `Land`). */
  waterTiles: Int32Array;
  waterRows: Int32Array;
  /** Tiles that hand straight to the depot, or to a cart stop, which is the depot's too. */
  intoDepot: number[];
  /** For each of those, the cart stop it hands to, or -1 for the depot itself. */
  intoStop: number[];
  /** The lines power is carried on, four numbers each: where each end is made fast, across and down, in the yard's pixels. */
  wires: Int32Array;
  /** The same lines by tile, so a card can follow them without looking over the yard. */
  readonly pylons: ReadonlyMap<number, { readonly from: number; readonly to: readonly number[] }>;
  /** The fence, three numbers to a length of it: the corner of the edge it stands on, and 1 for one that runs across. */
  fences: Int32Array;
  /** The yard's gate (its site's, else where the line south from the depot meets the fence): the middle of its sill, the way out. */
  gate: Gate;
  /** The site's gate it was worked out with (`siteGateOf`), if one was told. */
  site: readonly [number, number] | null;
  /** The lane from the gate to the depot's door and to each dock (`lane.ts`). */
  lane: Lane;
  signs: Sign[];
  /** Which plots the yard owns, by the plot's place in the land's list. */
  owned: boolean[];
  /** How many things stand in the yard, the depot left out. */
  built: number;
  /** Whether a Study stands, even without power or research in the line. */
  hasStudy: boolean;
}

/** Where a pylon's line is made fast: the top of its post. */
export const pylonTop = (x: number, y: number, tall: boolean): Pt => ({
  x: x * TILE + 8,
  y: (y + 1) * TILE - (tall ? 33 : 25),
});

export { sendsAllBut, sendsRight, sortSide, sortsOtherwise } from "./kinds/sorter.ts";

/** Row slice bounds for row-indexed layout tile arrays (`beltRows`, `standRows`, `waterRows`). */
export const rowStart = (rows: Int32Array, ty: number): number => rows[ty] ?? 0;
export const rowEnd = (rows: Int32Array, ty: number): number => rows[ty + 1] ?? 0;

/** Whether a standing piece on tile `i` is open (always true for kinds that do not shut). */
export function isOpenAt(w: Yard, i: number, k: number): boolean {
  const r = SHUTS[k] === 1 ? holderOf(w, i) : -1;
  return r < 0 || w.holders.open[r] === 1;
}

/** The arms of the piece on a tile that carries, as its kind draws its belt: for the yard as it stands, or with pieces in hand set into it. 0 for the rest. */
export const armsAt = (y: Yard, i: number): Arms => pageOf(y.kind[i] ?? NONE)?.arms?.(y, i) ?? 0;

/**
 * The lines last worked out, and what they were worked out from: the tiles of the pylons power
 * reached (and the land's width, which says where a tile is), the depot, and how far a pylon reaches. A layout worked out again for a belt keeps them.
 */
type Network = Pick<Layout, "wires" | "pylons">;
let strung: { pylons: number[]; width: number; depot: string; reach: number; network: Network } | null = null;

/** The lines power is carried on: from the depot to each pylon joined to it, each by its nearest joined neighbour. */
function wires(y: Yard): Network {
  const W = y.land.w;
  const lit = litOf(y);
  const pylons: number[] = [];
  for (let i = 0; i < y.kind.length; i++) if (REACHES[y.kind[i] ?? NONE] === 1 && lit[i] === 1) pylons.push(i);
  const depot = y.inside?.walls ? "rails" + y.land.h : (y.inside ? "socket" : "") + y.land.depot.join();
  const s = strung;
  if (
    s &&
    s.reach === y.open.reach &&
    s.width === W &&
    s.depot === depot &&
    s.pylons.length === pylons.length &&
    s.pylons.every((i, n) => pylons[n] === i)
  )
    return s.network;
  const tall = y.open.reach > 100;
  const link = squared(REACH.link, y.open.reach);
  const nodes = pylons.map((tile) => {
    const x = tile % W,
      z = Math.floor(tile / W);
    const root = powerRoot(y, tile);
    const rx = root % W,
      rz = Math.floor(root / W);
    const d = (x - rx) ** 2 + (z - rz) ** 2;
    const source = y.inside
      ? { x: rx * TILE + 8, y: rz * TILE + 8 }
      : { x: rx * TILE + 8 - 14, y: (rz - 1) * TILE - 8 };
    return { tile, x, z, at: pylonTop(x, z, tall), from: root, source, near: d <= link ? d : Infinity, joined: false };
  });
  // Start with every root live. Always take the shortest remaining link, keeping
  // a direct connection over an equally close pylon.
  const posts = new Map<number, { from: number; to: number[] }>();
  const out: number[] = [];
  for (;;) {
    let next: (typeof nodes)[number] | undefined;
    for (const p of nodes) if (!p.joined && p.near < (next?.near ?? Infinity)) next = p;
    if (!next) break;
    next.joined = true;
    out.push(next.source.x, next.source.y, next.at.x, next.at.y);
    posts.set(next.tile, { from: next.from, to: [] });
    posts.get(next.from)?.to.push(next.tile);
    for (const p of nodes) {
      if (p.joined) continue;
      const d = (p.x - next.x) ** 2 + (p.z - next.z) ** 2;
      if (
        d <= link &&
        (d < p.near ||
          (d === p.near && y.kind[p.from] !== NONE && REACHES[y.kind[p.from] ?? NONE] && next.tile < p.from))
      ) {
        p.from = next.tile;
        p.source = next.at;
        p.near = d;
      }
    }
  }
  const network = { wires: Int32Array.from(out), pylons: posts };
  strung = { pylons, width: W, depot, reach: y.open.reach, network };
  return network;
}

/** The fence round what the yard owns, open at the gate where it stands on it, whichever way it faces, and where the lane goes through it. */
function fences(y: Yard, owned: readonly boolean[], gate: Gate, lane: Uint8Array): Int32Array {
  const { land } = y;
  const out: number[] = [];
  // Read each plot once. Its neighbours above and to the left were just visited.
  const above = new Uint8Array(land.w);
  const wet = (tx: number, ty: number): boolean =>
    tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && land.water[ty * land.w + tx] === 1;
  for (let ty = 0; ty <= land.h; ty++) {
    let left = 0;
    for (let tx = 0; tx <= land.w; tx++) {
      // The edge above this tile, and the edge to its left.
      const i = ty * land.w + tx;
      const mine = tx < land.w && ty < land.h && owned[land.plot[i] ?? NONE] ? 1 : 0;
      if (tx < land.w && mine !== above[tx] && !(wet(tx, ty) && wet(tx, ty - 1))) {
        const atGate = gate.out[1] !== 0 && ty * TILE === gate.y && Math.abs(tx * TILE + 8 - gate.x) < 9;
        const through = ty > 0 && ty < land.h && lane[i] === 1 && lane[i - land.w] === 1;
        if (!atGate && !through) out.push(tx * TILE, ty * TILE, 1);
      }
      if (ty < land.h && mine !== left && !(wet(tx, ty) && wet(tx - 1, ty))) {
        const atGate = gate.out[0] !== 0 && tx * TILE === gate.x && Math.abs(ty * TILE + 8 - gate.y) < 9;
        const through = tx > 0 && tx < land.w && lane[i] === 1 && lane[i - 1] === 1;
        if (!atGate && !through) out.push(tx * TILE, ty * TILE, 0);
      }
      if (tx < land.w) above[tx] = mine;
      left = mine;
    }
  }
  return Int32Array.from(out);
}

/**
 * A signpost for every plot that is for sale: just inside it, at the middle of a straight stretch of the
 * border it shares with the yard's land, found from the tiles. Of the plots the yard owns that it shares
 * an edge with, the first in the land's order; of the stretches it shares with that one, the longest
 * (the first of those, across before down, reading north to south and west to east).
 */
function signs(y: Yard, owned: readonly boolean[]): Sign[] {
  const { land } = y;
  const out: Sign[] = [];
  const on = (tx: number, ty: number): boolean => tx >= 0 && ty >= 0 && tx < land.w && ty < land.h;
  // Off water, and clear of the redwoods: one stands 40 by 70 pixels over its roots, so none 2 tiles across or 4 below.
  const clear = (tx: number, ty: number): boolean => {
    if (!on(tx, ty) || land.water[ty * land.w + tx] === 1) return false;
    for (let z = ty - 1; z <= ty + 4; z++)
      for (let x = tx - 2; x <= tx + 2; x++) if (on(x, z) && redwoodAt(y, z * land.w + x)) return false;
    return true;
  };
  land.plots.forEach((plot, n) => {
    if (owned[n] || plotState(y, plot.plot).state !== "for sale") return;
    const next = land.touch[n]?.find((m) => owned[m]);
    if (next === undefined) return;
    const long = sharedEdges(land, n, next).reduce<Stretch | null>((a, s) => (a && a.len >= s.len ? a : s), null);
    if (!long) return;
    const mine = (tx: number, ty: number): boolean => on(tx, ty) && land.plot[ty * land.w + tx] === n;
    const [tx, ty] = signSpot(edgeOf(plot, long), mine, clear);
    out.push({ plot, price: plotPrice(y, plot.plot), x: tx * TILE + 8, y: ty * TILE + 14 });
  });
  return out;
}

/**
 * A line of tiles along a stretch of a plot's border: the tile it starts at, the way along it and the way
 * in, how long and deep the plot's box is that way, and the plot's own tile at the stretch's middle.
 */
interface Edge {
  readonly x: number;
  readonly y: number;
  readonly along: readonly [number, number];
  readonly inward: readonly [number, number];
  readonly length: number;
  readonly depth: number;
  readonly at: readonly [number, number];
}

/**
 * The line along a stretch of `plot`'s border (`inside` the side it is on), starting a tile in from the
 * stretch's middle tile, and for a stretch across, three tiles along, to stand clear of the path and the gate.
 */
function edgeOf(plot: Plotted, s: Stretch): Edge {
  const mid = s.len >> 1;
  if (!s.across) {
    const x = s.inside > 0 ? s.x : s.x - 1;
    return {
      x: x + s.inside,
      y: s.y + mid,
      along: [0, 1],
      inward: [s.inside, 0],
      length: plot.h,
      depth: plot.w,
      at: [x, s.y + mid],
    };
  }
  const y = s.inside > 0 ? s.y : s.y - 1;
  return {
    x: s.x + mid + 3,
    y: y + s.inside,
    along: [1, 0],
    inward: [0, s.inside],
    length: plot.w,
    depth: plot.h,
    at: [s.x + mid, y],
  };
}

/**
 * Where a plot for sale's signpost stands: the first tile of the line along its edge (`edgeOf`), stepped
 * along it each way off water and roots, then a row further in at a time, over the plot's own tiles;
 * then along the plot's own row against the edge. Where nothing is clear it stands at the first of the
 * plot's tiles that was looked at all the same, or on the stretch's middle tile: a plot for sale always has its sign.
 */
function signSpot(
  e: Edge,
  mine: (tx: number, ty: number) => boolean,
  clear: (tx: number, ty: number) => boolean,
): readonly [number, number] {
  let first: readonly [number, number] | null = null;
  for (let d = 0; d <= e.depth; d++)
    for (let k = 0; k < 2 * e.length; k++) {
      const step = k % 2 ? -Math.ceil(k / 2) : Math.ceil(k / 2);
      // The row against the edge itself comes last.
      const row = d === e.depth ? -1 : d;
      const tx = e.x + step * e.along[0] + row * e.inward[0];
      const ty = e.y + step * e.along[1] + row * e.inward[1];
      if (!mine(tx, ty)) continue;
      if (clear(tx, ty)) return [tx, ty];
      first ??= [tx, ty];
    }
  return first ?? e.at;
}

/** Each yard's layout, kept by the yard (the running yard's, each neighbour's held still) for the revision it was made at. */
const kept = new WeakMap<Yard, Layout>();
const waterCache = new WeakMap<Land, { readonly tiles: Int32Array; readonly rows: Int32Array }>();

/** Pre-indexes water tiles by row once per `Land` so `floorLayer` skips dry tiles. */
export function waterIndex(land: Land): { readonly tiles: Int32Array; readonly rows: Int32Array } {
  const had = waterCache.get(land);
  if (had) return had;
  const tiles: number[] = [];
  const rows = new Int32Array(land.h + 1);
  for (let ty = 0; ty < land.h; ty++) {
    rows[ty] = tiles.length;
    const base = ty * land.w;
    for (let tx = 0; tx < land.w; tx++) if (land.water[base + tx] === 1) tiles.push(base + tx);
  }
  rows[land.h] = tiles.length;
  const out = { tiles: Int32Array.from(tiles), rows };
  waterCache.set(land, out);
  return out;
}

/** Where a tile hands to, if that is the depot (-1) or a cart stop (its tile); or -2. */
const depotTaker = (y: Yard, to: number): number =>
  FIXED[y.kind[to] ?? NONE] === 1 && y.kind[to] !== HATCH ? -1 : pageOf(y.kind[to] ?? NONE)?.cart ? to : -2;

/** Finds the depot (-1) or cart stop tile that tile `i` hands into, or -2. */
function feederOf(y: Yard, i: number, k: number): number {
  const ways = waysOf(k);
  let into = depotTaker(y, nextOf(y, i));
  for (let w = 0; w < ways && into === -2; w++) into = depotTaker(y, wayOut(y, i, w));
  return into;
}

/** Whether tile `i` has powered lamps or fires to emit (`lamps.ts`). */
const hasLamp = (y: Yard, powered: Uint8Array, i: number, own: boolean): boolean =>
  y.part[i] !== 0 ? own && litAt(y, i) : powered[i] === 1;

/** Builds arms, row-indexed belt/standing lists, powered lamp tiles, and depot feeders in one scan. */
function indexTiles(y: Yard) {
  const { land } = y;
  const powered = litOf(y);
  const arms = new Uint8Array(y.kind.length);
  const belts: number[] = [];
  const beltRows = new Int32Array(land.h + 1);
  const stands: number[] = [];
  const standRows = new Int32Array(land.h + 1);
  const lits: number[] = [];
  const intoDepot: number[] = [];
  const intoStop: number[] = [];
  let built = 0;
  let hasStudy = false;
  let longHops = false;
  for (let ty = 0; ty < land.h; ty++) {
    beltRows[ty] = belts.length;
    standRows[ty] = stands.length;
    const base = ty * land.w;
    for (let tx = 0; tx < land.w; tx++) {
      const i = base + tx;
      const k = y.kind[i] ?? NONE;
      if (k === HATCH) {
        stands.push(i);
        continue;
      }
      if (k === NONE || FIXED[k] === 1) continue;
      built++;
      if (STUDIES[k] === 1) hasStudy = true;
      if (k === LEAPFROG && (y.ins[i] || y.shut[i] || y.first[i])) longHops = true;
      const page = pageOf(k);
      const a = draws(k) ? armsAt(y, i) : 0;
      arms[i] = a;
      if (a !== 0) belts.push(i);
      const own = drawnFrom(y, i);
      if (page?.draw && own) stands.push(i);
      if (page?.lamps && hasLamp(y, powered, i, own)) lits.push(i);
      const into = feederOf(y, i, k);
      if (into === -2) continue;
      intoDepot.push(i);
      intoStop.push(into);
    }
  }
  beltRows[land.h] = belts.length;
  standRows[land.h] = stands.length;
  return {
    arms,
    beltTiles: Int32Array.from(belts),
    beltRows,
    standTiles: Int32Array.from(stands),
    standRows,
    longHops,
    litTiles: Int32Array.from(lits),
    intoDepot,
    intoStop,
    built,
    hasStudy,
  };
}

/**
 * The layout for the yard as it stands, worked out once for each change the rules count (`y.rev`:
 * a command done, a goal finished) and for each yard taken, and kept by exactly those: one for each
 * yard drawn (the running yard's, and each neighbour's held still), let go with the yard.
 */
export function layout(y: Yard, lap?: LayoutLap): Layout {
  const had = kept.get(y);
  if (had?.rev === layoutRevision(y) && had.site === siteGateOf(y.land)) return had;
  return atOnce(layoutSteps(y, lap));
}

// Only the frame drawing its own layout reports these laps. A read or a
// neighbour building a layout in parts already has its own time in the record.
type LayoutLap = (part: LanePart | "piece index" | "wires" | "signs") => void;

/** Outposts and machine floors inherit the home's fields, including open and rev.
 * Spreading the place alone would leave them out of the preview. */
function previewYard(y: Yard, changes: Partial<YardPlace>): Yard {
  const place: YardPlace | null = y.home ? y : null;
  return { ...(y.home ?? y), ...place, ...changes };
}

/** A cleared plot may be bought as soon as the page takes the yard. Trace
 * its lane while the read can yield, before the Land or Map panel asks for
 * the new layout. Only the lane cache sees this extra plot. */
export function* preparePlotLane(y: Yard): Generator<void, Lane | undefined> {
  const plot = y.queueCleared.find((p) => readyToBuy(y, p));
  if (plot === undefined) return;
  const plots = [...y.plots, plot];
  const gate = gateOf(
    y.land,
    y.land.plots.map((p) => plots.includes(p.plot)),
  );
  return yield* laneSteps(previewYard(y, { plots }), gate);
}

/** A read can work out the first layout while the yard is still private. No part
 * of the layout is published until the lane, pieces, wires and fence all agree. */
export function* layoutSteps(y: Yard, lap?: LayoutLap): Generator<void, Layout> {
  const had = kept.get(y);
  const site = siteGateOf(y.land);
  const same = had?.rev === layoutRevision(y) ? had : null;
  if (same && same.site === site) return same;
  const { land } = y;
  const owned = same?.owned ?? land.plots.map((p) => y.plots.includes(p.plot));
  // When the country supplies the site's gate only the lane and the openings in the fence can move.
  const gate = gateOf(land, owned);
  const lane = yield* laneSteps(y, gate, lap);
  yield;
  const tiles = same ?? indexTiles(y);
  const water = waterIndex(land);
  lap?.("piece index");
  yield;
  const network = same ?? wires(y);
  lap?.("wires");
  const boards = same?.signs ?? signs(y, owned);
  lap?.("signs");
  const made: Layout = {
    ...(same ?? {
      yard: y,
      rev: layoutRevision(y),
      ...tiles,
      waterTiles: water.tiles,
      waterRows: water.rows,
      ...network,
      signs: boards,
      owned,
    }),
    fences: fences(y, owned, gate, lane.path),
    gate,
    site,
    lane,
  };
  kept.set(y, made);
  return made;
}

/** The arrays a drawing of pieces in hand changes. */
interface Drawn {
  kind: Uint8Array;
  dir: Uint8Array;
  span: Int8Array;
  shut: Uint8Array;
  ins: Uint8Array;
  first: Uint8Array;
  tint: Uint8Array;
  grade: Uint8Array;
  set: Uint8Array;
  row: Int32Array;
  part: Uint8Array;
}
/** Those arrays, kept for the next drawing and filled afresh each time. */
let own: Drawn | null = null;

/**
 * The yard as it would be with the pieces in hand set down where they are aimed, and for a move gone
 * from where they stand (for a plan of the whole yard, the pieces it takes up gone): for drawing them as they would stand, belts joined to each other and
 * to the lines already there. It shares everything with the real yard but the arrays a drawing
 * changes (what stands where, which way, a tunnel's span, a splitter's ways, a colour, a grade,
 * what a sorter is set to, the rows, none for a piece in hand, and which piece of more than one tile
 * a tile is part of), which are its own, kept and reused. A piece of more than one tile is laid over
 * its tiles by the rules' own step (`layOver`), as the command will lay it. Nothing is written to the
 * real yard. It is made once for each place the pieces are aimed, not each frame.
 */
export function asIf(y: Yard, grp: Pick<Group, "as" | "tiles" | "at">): Yard {
  const n = y.kind.length;
  if (own?.kind.length !== n)
    own = {
      kind: new Uint8Array(n),
      dir: new Uint8Array(n),
      span: new Int8Array(n),
      shut: new Uint8Array(n),
      ins: new Uint8Array(n),
      first: new Uint8Array(n),
      tint: new Uint8Array(n),
      grade: new Uint8Array(n),
      set: new Uint8Array(n),
      row: new Int32Array(n),
      part: new Uint8Array(n),
    };
  const o = own;
  o.kind.set(y.kind);
  o.dir.set(y.dir);
  o.span.set(y.span);
  o.shut.set(y.shut);
  o.ins.set(y.ins);
  o.first.set(y.first);
  o.tint.set(y.tint);
  o.grade.set(y.grade);
  o.set.set(y.set);
  o.row.set(y.row);
  o.part.set(y.part);
  // A copy's tiles are what it copies, and stay; a blueprint's are none, but a plan of the whole yard's, which it takes up.
  if (grp.as !== "copy") for (const i of tilesOf(y, piecesAt(y, grp.tiles))) if (i >= 0) emptyIn(o, i);
  for (const p of grp.at) setDown(o, y, p);
  // Where power reaches is the real yard's, worked out by the rules first; nothing works it out again here.
  return previewYard(y, { ...o, lit: litOf(y), powered: true, wire: null });
}

/** Empties a tile of a drawing of pieces in hand. */
function emptyIn(o: Drawn, i: number): void {
  o.kind[i] = NONE;
  o.dir[i] = 0;
  o.span[i] = 0;
  o.shut[i] = 0;
  o.ins[i] = 0;
  o.first[i] = 0;
  o.tint[i] = 0;
  o.grade[i] = 0;
  o.set[i] = NONE;
  o.row[i] = -1;
  o.part[i] = 0;
}

/** Copies a tunnel `Piece`'s packed mouth settings (`shut`, `first`, `ins`) onto the preview arrays `o`. */
function setTunnelWays(o: Drawn, near: number, far: number, p: Piece): void {
  if (near >= 0) {
    o.shut[near] = p.shut ?? 0;
    o.ins[near] = (p.ins ?? 0) & 1;
  }
  const out: 0 | 1 | 2 = p.first === 1 ? 1 : p.first === 2 ? 2 : 0;
  if (far < 0) return;
  o.first[far] = out === 1 ? 2 : out === 2 ? 3 : 0;
  o.shut[far] = farShutFromBits(out, ((p.ins ?? 0) >> 1) & 3);
}

/**
 * Sets a piece in hand down in a drawing of the yard (`o`), over whatever its tiles held: on its own
 * tile, and a tunnel's far mouth on its own too; a piece of more than one tile is laid over the rest
 * of its tiles by the rules' own step (`layOver`), where all of them are on the land.
 */
function setDown(o: Drawn, y: Yard, p: Piece): void {
  const tiles = tilesOf(y, [p]);
  for (const i of tiles) if (i >= 0) emptyIn(o, i);
  const [near = -1, far = -1] = tiles;
  const spans = SPANS[p.kind] === 1;
  for (const [i, span] of spans
    ? ([
        [near, p.span],
        [far, -p.span],
      ] as const)
    : ([[near, 0]] as const)) {
    if (i < 0) continue;
    o.kind[i] = p.kind;
    o.dir[i] = p.dir;
    o.span[i] = span;
    o.shut[i] = 0;
    o.ins[i] = 0;
    o.first[i] = 0;
    o.tint[i] = p.tint ?? 0;
    o.grade[i] = gradeOf(p.kind, p.grade);
    o.set[i] = p.recipe ?? NONE;
  }
  if (spans) setTunnelWays(o, near, far, p);
  else if (near >= 0) {
    o.shut[near] = p.shut ?? 0;
    o.ins[near] = p.ins ?? 0;
    o.first[near] = (p.first ?? -1) + 1;
  }
  if (near >= 0 && tiles.every((i) => i >= 0)) layOver(o.kind, o.part, y.land.w, near, p.kind, p.dir);
}
