/**
 * Shared constants, interfaces, and zero-allocation helpers for the 1D transport-line belt engine.
 */
import { ACROSS, CARRY, JOINER, NONE } from "../tables.ts";
import type { TileList, Wire, Yard } from "../yard.ts";

/** Maximum pass-through hops in one tick: guards pure-junction cycles without limiting real lines. */
export const MAX_DEPTH = 16;
/**
 * Set in `Wire.segBlocked` where a fast carrier took the thing on a belt's first tile in before the belt
 * stepped (`arrival.ts`), with where it landed past the belt's end below it (`arrivesAt`, as a normal
 * exit keeps room behind it): the belt steps as if that thing had gone on then (`stepSegment`).
 */
export const TOOK_TAIL = 1 << 30;
/**
 * Set in `Wire.segBlocked` where a fast carrier took a belt's last thing, which waited at the belt's end,
 * in before the belt stepped, pulling it on into a joiner's line (`joinerLine`) further than its own move
 * took it, with where it landed past the end below it: the things that waited behind it come up behind
 * it as the belt steps (`stepSegment`, `itemWant`), so a line held at a joiner starts again as close
 * behind as it stood.
 */
export const TOOK_HEAD = 1 << 29;
/**
 * Set in `Wire.tunnelBlocked` where a fast carrier took the thing in a tunnel's way-in mouth, the last
 * in it, before the tunnel stepped (`arrival.ts`), with how far past its end it went below it: the
 * tunnel steps as if that thing had gone on then (`stepTunnel`).
 */
export const TOOK_IN = 0x80;
/** Even a belt covering a 4,096 × 4,096 land fits below the loop and hand-off bits. */
export const LOOP_BIT = 1 << 30;
export const LEN_MASK = LOOP_BIT - 1;

export const EMPTY_I32 = new Int32Array(0);
export const EMPTY_U32 = new Uint32Array(0);
export const EMPTY_I16 = new Int16Array(0);
export const EMPTY_U16 = new Uint16Array(0);
export const EMPTY_U8 = new Uint8Array(0);
/** Cap for `Int16Array` `nodeHeadroom` (`32767` = 1,365+ tiles, far above max 1-tick travel `96`). */
export const capHeadroom = (h: number): number => (h > 0x7fff ? 0x7fff : h);

/** Packs tile indices into `Uint16Array` when the land fits in 16 bits, else `Int32Array`. */
export const tileList = (values: readonly number[], tiles: number): TileList =>
  tiles <= 65_536 ? Uint16Array.from(values) : Int32Array.from(values);

/** Packs nullable tile targets (`-1` encoded as `0xffff` in `Uint16Array` when `tiles < 65_535`). */
export const targetList = (values: ArrayLike<number>, tiles: number): TileList =>
  tiles < 65_535 ? Uint16Array.from(values, (v) => (v < 0 ? 0xffff : v)) : Int32Array.from(values);

/** Reads a nullable tile target packed by `targetList`. */
export const targetAt = (list: TileList, idx: number, tiles: number): number => {
  const v = list[idx] ?? -1;
  return v >= tiles ? -1 : v;
};

/** Static callbacks supplied once by `wire.ts` so `transport/` stays strictly below `wire.ts`. */
export interface Delivery {
  readonly accepts: (y: Yard, to: number, n: number, side: number, wire: Wire) => boolean;
  readonly hand: (
    y: Yard,
    to: number,
    n: number,
    side: number,
    over: number,
    vFrom: number,
    fromWait: boolean,
    wire: Wire,
    depth: number,
  ) => void;
  readonly roomBeside: (y: Yard, i: number, waiting: Uint8Array) => void;
  readonly takesTurns: (y: Yard, to: number) => boolean;
  /** Whether the tile at `i` has something finished that it means to hand to the tile at `to` (`wire.ts`'s `ready`). */
  readonly ready: (y: Yard, i: number, to: number) => boolean;
  readonly nextOf: (y: Yard, i: number) => number;
  readonly wayOut: (y: Yard, i: number, way: number) => number;
  readonly portTo: (y: Yard, i: number, port: number) => number;
  /** Steps the carriers of one tile behind the fast carrier `j` more than one thing hands into, right after it (`junction.ts`'s `drain`): a tunnel whose far mouth merges asks it between its far mouth and its tunnel. */
  readonly drain: (y: Yard, j: number, wire: Wire, del: Delivery) => void;
}

/**
 * A fast carrier's ways in (`Wire.waysIn`), a bit each as `mergeSource` numbers them: what hands in
 * by a way that is not a carrier of one tile (a belt, a tunnel playing as one line, a holder) in the
 * low four bits (`FEEDS`), a carrier of one tile in the next four (`SINGLES`), and `MERGING` where
 * more than one thing hands into it.
 */
export const FEEDS = 0x0f;
export const SINGLES = 0xf0;
export const MERGING = 0x100;
/** Where `Wire.waysIn` keeps, for a carrier whose ways in do not take turns, the way the tick steps first, then second and third, two bits each. */
export const ORDER = 9;
/**
 * Set in `Wire.waysIn` where the line out of a fast merging node, followed at its own speed, runs into a
 * slower carrier: it is capped, and every place it takes now is one it lacks later (`goesFirst`).
 */
export const CAPPED = 0x8000;
/** Whether the node `node` is a fast carrier more than one thing hands into (`Wire.waysIn`). */
export const merges = (wire: { readonly waysIn: Uint16Array }, node: number): boolean =>
  node >= 0 && node < wire.waysIn.length && ((wire.waysIn[node] ?? 0) & MERGING) !== 0;

/**
 * Whether a tile that `to` refused waits (`Wire.waiting`): not where `to`'s ways in take turns, nor
 * where it is fast and more than one thing hands into it (`merges`). There a hand-off refused is part
 * of the tick still: it may owe its way a place, and what comes in later in the tick reads that it
 * stepped. Passed over, it would do neither; and a yard read back, which knows of no tile that waits,
 * steps it, so the two would part.
 */
export const waitsOn = (y: Yard, to: number, wire: Wire, del: Delivery): boolean =>
  !del.takesTurns(y, to) && !merges(wire, to >= 0 && wire.nodeOf.length > 0 ? (wire.nodeOf[to] ?? -1) : -1);

/** Compiled transport-line arrays embedded into `Wire`. */
export interface CompiledTransport {
  readonly order: TileList;
  readonly nodeOf: Wire["nodeOf"];
  readonly segCount: number;
  readonly segTiles: TileList;
  readonly segStart: TileList;
  readonly segLen: Wire["segLen"];
  readonly segOut: TileList;
  readonly segBlocked: Wire["segBlocked"];
  readonly tunnelBlocked: Uint8Array;
  readonly tunnelTurns: Uint8Array;
  readonly nodeHeadroom: Int16Array;
  readonly nodePull: Uint8Array;
  readonly nodeStepped: Uint8Array;
  readonly nodePulled: Uint8Array;
  readonly fast: TileList;
  readonly waysIn: Uint16Array;
  readonly nodeIn: Uint8Array;
  readonly nodeOwed: Uint16Array;
  readonly nodeHeld: Uint8Array;
}

/** Scales excess progress `over` from speed `vFrom` into speed `vTo`. */
export const scaleOver = (over: number, vFrom: number, vTo: number): number =>
  vFrom === vTo ? over : vFrom > 0 ? Math.floor((over * vTo) / vFrom) : 0;

/** Computes the incoming `via` side on tile `destK` (`destK > 0` or wrapped in a loop) from its predecessor. */
export const segViaAt = (y: Yard, tiles: TileList, start: number, len: number, destK: number): number => {
  const prev = tiles[start + (destK === 0 ? len - 1 : destK - 1)] ?? 0;
  return 1 + (((y.dir[prev] ?? 0) + 2) & 3);
};

/** Computes the pull offset for a waiting/faster arrival onto a line with speed `v` and tail headroom `limit`. */
export function pullFor(v: number, limit: number, hadTail: boolean): number {
  if (limit <= 0) return 0;
  if (hadTail) return limit < v ? limit : v - 1;
  const base = v > ACROSS ? v - ACROSS : 0;
  return limit < base ? limit : base;
}

/** Computes clamped arrival position on a line given incoming excess, speeds, pull, and headroom. */
export function arrivalPos(
  over: number,
  vFrom: number,
  v: number,
  fromWait: boolean,
  pull: number,
  headroom: number,
): number {
  const scaled = scaleOver(over, vFrom, v);
  const want = (fromWait || vFrom > v) && pull > scaled ? pull : scaled;
  const pos = want < headroom ? want : headroom;
  return pos < 0 ? 0 : pos;
}

/**
 * Where in the carrier `to` a thing handed to it `over` past its edge at `vFrom` comes to by the tick's
 * end, where it came from a carrier as fast as `to`, faster than a tile a tick or having waited at its
 * edge (`sentAt`): as `to` places it (`arrivalPos`), further where it waited and `to` pulls it up behind
 * what went before, and less where `to` holds it back. What handed it keeps room behind it from there;
 * `over` for anything else.
 */
export function arrivesAt(y: Yard, to: number, over: number, vFrom: number, fromWait: boolean, wire: Wire): number {
  if (vFrom <= ACROSS && !fromWait) return over;
  const node = wire.nodeOf.length > 0 ? (wire.nodeOf[to] ?? -1) : -1;
  if (node < 0 || wire.nodeStepped[node] !== wire.phase || (CARRY[y.grade[to] ?? 0] ?? 0) !== vFrom) return over;
  return arrivalPos(over, vFrom, vFrom, fromWait, wire.nodePull[node] ?? 0, wire.nodeHeadroom[node] ?? 0);
}

/**
 * How far past its edge a thing a carrier of speed `v` sends into `to` comes to there, where nothing
 * merges fast or `v` is a tile a tick or slower: one that waited at its edge, going into a joiner or into
 * a carrier whose own room a joiner set so this tick (`Wire.nodePulled`), as far as `to` pulls it up
 * behind what went before (`arrivesAt`); else `over`. What sent it keeps room behind it from there
 * (`pulledOn`), so a line held while its joiner took a thing from a side starts again as close behind as
 * it stood, as one belt's things do, and carries as much as the belt would.
 */
export function sentAt(y: Yard, to: number, over: number, v: number, waited: boolean, wire: Wire): number {
  return v <= ACROSS && waited && joinerLine(y, to, wire) ? arrivesAt(y, to, over, v, true, wire) : over;
}

/**
 * How far past its edge a splitter or sorter, whose ways out `closed` shuts, says its thing went
 * (`at`, where it was placed; -1 where refused): with another way out open, as far as it could have
 * gone, since its next thing may go there, and one the way it chose cannot take that far goes on to
 * the next way, as at every grade and whichever way the tick steps it.
 */
export function sentOver(closed: number, at: number, over: number): number {
  const open = ~closed & 7;
  return at < 0 || (open & (open - 1)) === 0 ? at : over;
}

/** Whether `to` is a joiner, or a carrier whose room a joiner's line pulled up this tick (`Wire.nodePulled`). */
export function joinerLine(y: Yard, to: number, wire: Wire): boolean {
  if (to < 0) return false;
  if (y.kind[to] === JOINER) return true;
  const node = wire.nodeOf.length > 0 ? (wire.nodeOf[to] ?? -1) : -1;
  return node >= 0 && wire.nodePulled[node] === wire.phase;
}

/** Marks the carrier (its node) whose thing, sent `over` past its edge by its own move, was pulled on to `at` in a joiner's line (`sentAt`): its room is so pulled up this tick. */
export function pulledOn(wire: Wire, node: number, at: number, over: number): void {
  if (node >= 0 && at > over) wire.nodePulled[node] = wire.phase;
}

/** Where in a carrier of speed `v` a thing comes to by the tick's end, `over` past its edge at `vFrom`, before what is ahead stops it. */
export function reach(over: number, vFrom: number, v: number, waited: boolean, pull: number): number {
  const scaled = scaleOver(over, vFrom, v);
  return (waited || vFrom > v) && pull > scaled ? pull : scaled;
}

/** How far a thing at `p` along its tile moves in a tick at `v`: one held at its edge, as far as one that waited does (`itemWant`). */
export const moves = (p: number, v: number): number => (p >= ACROSS ? (v > ACROSS ? v - ACROSS : 0) : v);

export function tunnelItem(y: Yard, wayInTile: number, far: number, at: number, span: number, k: number): number {
  if (k === 0) return y.item[wayInTile] ?? NONE;
  if (k === span + 1) return y.item[far] ?? NONE;
  return y.tunnels.under[at + k - 1] ?? NONE;
}

export function tunnelProg(y: Yard, wayInTile: number, far: number, at: number, span: number, k: number): number {
  if (k === 0) return y.prog[wayInTile] ?? 0;
  if (k === span + 1) return y.prog[far] ?? 0;
  return y.tunnels.along[at + k - 1] ?? 0;
}

export function clearTunnelSlot(y: Yard, wayInTile: number, far: number, at: number, span: number, k: number): void {
  if (k === 0) {
    y.item[wayInTile] = NONE;
    y.prog[wayInTile] = 0;
    y.via[wayInTile] = 0;
  } else if (k === span + 1) {
    y.item[far] = NONE;
    y.prog[far] = 0;
    y.via[far] = 0;
  } else {
    y.tunnels.under[at + k - 1] = NONE;
    y.tunnels.along[at + k - 1] = 0;
  }
}

export function setTunnelSlot(
  y: Yard,
  wayInTile: number,
  far: number,
  at: number,
  span: number,
  k: number,
  n: number,
  p: number,
  viaVal: number,
): void {
  if (k === 0) {
    y.item[wayInTile] = n;
    y.prog[wayInTile] = p;
    if (viaVal >= 0) y.via[wayInTile] = viaVal;
  } else if (k === span + 1) {
    y.item[far] = n;
    y.prog[far] = p;
    if (viaVal >= 0) y.via[far] = viaVal;
  } else {
    y.tunnels.under[at + k - 1] = n;
    y.tunnels.along[at + k - 1] = p;
  }
}

/** The ways in of a fast merging node (its node) owed a place this tick, a bit each (`Wire.nodeOwed`, `arrival.ts`'s `turnAfter`). */
export const owedOf = (wire: Wire, node: number): number => {
  const v = wire.nodeOwed[node] ?? 0;
  return v >> 4 === wire.phase ? v & 15 : 0;
};

/** Whether the way in `slot` of the joiner, splitter or far mouth `to` is owed a place this tick (`turnAfter`): it takes it, whoever's turn it is. */
export function owes(y: Yard, to: number, slot: number): boolean {
  const wire = y.wire;
  if (!wire || wire.waysIn.length === 0) return false;
  const node = wire.nodeOf[to] ?? -1;
  return node >= 0 && ((owedOf(wire, node) >> slot) & 1) === 1;
}

/** Whether the merge (its node) runs into a slower line (`CAPPED`). */
export const capped = (wire: Wire, node: number): boolean => ((wire.waysIn[node] ?? 0) & CAPPED) !== 0;

/** Whether the ways that come before a thing at a merge into a slower line are full (`arrival.ts`'s `aheadGoesOn`): one waited, or more than one brings a thing this tick (`bringing`). */
export const fullBefore = (waited: boolean, bringing: number): boolean => waited || bringing > 1;
