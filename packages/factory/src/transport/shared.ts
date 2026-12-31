/**
 * Shared constants, interfaces, and zero-allocation helpers for the 1D transport-line belt engine.
 */
import { ACROSS, NONE } from "../tables.ts";
import { wayIn } from "../tiles.ts";
import type { TileList, Wire, Yard } from "../yard.ts";

/** Maximum pass-through hops in one tick: guards pure-junction cycles without limiting real lines. */
export const MAX_DEPTH = 16;
/** Until a line steps, its blocked slot records the last thing taken from it by a fast merge.
 * The low bits are the distance that thing travelled past the edge. */
export const ADVANCE = 1 << 28;
export const TOOK = 1 << 29;
export const TOOK_TAIL = 1 << 30;

/** Even a belt covering a 4,096 × 4,096 land fits below the loop and hand-off bits. */
export const LOOP_BIT = 1 << 30;
export const LEN_MASK = LOOP_BIT - 1;

/** A merge may take several things before the line steps. Keep the last landing,
 * including whether that took the line's first tile. Its next thing can follow
 * a tile behind that landing, just as when the line moves it itself. */
export function recordExit(
  slots: Uint32Array,
  index: number,
  k: number,
  at: number,
  over: number,
  waited: boolean,
): void {
  slots[index] = TOOK | (at > over && waited ? ADVANCE : 0) | (k === 0 ? TOOK_TAIL : 0) | at;
}

/** First available position, behind the preceding exit when a merge stepped first. */
export function stepLimit(marked: number, end: number, v: number): number {
  const mask = TOOK | TOOK_TAIL;
  return end + ((marked & TOOK) !== 0 ? (marked & ~(mask | ADVANCE)) - ACROSS : v);
}

/** For carriers that can take more than one thing in a tick, the next one may
 * close up behind a pull when the intake draws a single queue in turn. At an
 * independent outlet or a priority side feed the next place is still contested. */
export const INDEPENDENT = 1;
export const ONE_QUEUE = 2;
/** Four bits for the sides fed directly from an outlet. */
export const FEED_SHIFT = 2;
/** The belt has a feed from each side and none from behind. */
export const OPPOSED = 1 << 6;
/** The two sides are single carriers that can both pass a queue in one tick. */
export const PAIRED = 1 << 7;
export const SINGLE = 1 << 8;
export const TURNS = 1 << 9;
export const PULL_SHIFT = 10;
export const SOURCE_SHIFT = 14;
export const CLOSED_SHIFT = 26;
export const CAN_WAIT = 1 << 29;

export function sourceAt(y: Yard, wire: Wire, i: number, s: number): number {
  const node = wire.nodeOf[i] ?? -1;
  if (node < wire.segCount) return wayIn(y, i, s);
  const way = ((wire.queue[node] ?? 0) >> (SOURCE_SHIFT + 3 * s)) & 7;
  return way ? i + (y.land.step[way - 1] ?? 0) : -1;
}

export function drawing(wire: Wire, node: number, out: number, v: number): boolean {
  if (v <= ACROSS) return true;
  const next = wire.nodeOf[out] ?? -1;
  if (next < 0 || (((wire.queue[next] ?? 0) & ONE_QUEUE) === 0 && wire.nodeDraw[next] !== wire.phase)) return false;
  wire.nodeDraw[node] = wire.phase;
  return true;
}

/** Items already en route when a merge takes one early may still queue at the
 * edge. They only pass it if the receiver has room for another admission. */
export function firstLimit(marked: number, limit: number, end: number, draw: boolean): number {
  return !draw && (marked & TOOK) !== 0 && (marked & TOOK_TAIL) === 0 ? Math.max(end, limit) : limit;
}

/** Empty carriers without a fast merge have the same room and pull until
 * their next hand-in. An empty tunnel has two mouths to mark as stepped.
 * Blocked tiles keep their existing value 1 in the same waiting table. */
export const EMPTY_LINE = 2;
export const EMPTY_TUNNEL = 3;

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
  /** Commit the hand-off. Returns the space released past the giver's edge, in its units. */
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
  ) => number;
  readonly roomBeside: (y: Yard, i: number, waiting: Uint8Array) => void;
  readonly takesTurns: (y: Yard, to: number) => boolean;
  /** Whether the tile at `i` has something finished that it means to hand to the tile at `to` (`wire.ts`'s `ready`). */
  readonly ready: (y: Yard, i: number, to: number) => boolean;
  readonly nextOf: (y: Yard, i: number) => number;
  readonly wayOut: (y: Yard, i: number, way: number) => number;
  /** A finished thing at the port touching a fast belt, taken on the belt's turn. */
  readonly pullPort: (y: Yard, src: number, to: number, wire: Wire) => boolean;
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
  readonly tunnelBlocked: Uint32Array;
  readonly tunnelTurns: Uint8Array;
  readonly nodeHeadroom: Int16Array;
  readonly nodePull: Uint8Array;
  readonly nodeStepped: Uint8Array;
  /** Which queues may draw their followers up to a released place (transport/compile.ts). */
  readonly queue: Uint32Array;
  /** A queue drawn forward this tick can in turn draw the next one. */
  readonly nodeDraw: Uint8Array;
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

/**
 * The receiving line sets the position once, after any earlier arrivals have taken their places.
 * A moving queue follows the same pitch as one that was waiting.
 * Only use that space when actually following a thing, never to skip across an empty line.
 */
export function arrivalPos(over: number, vFrom: number, v: number, packs: boolean, pull: number, room: number): number {
  const want = reach(over, vFrom, v, packs, pull);
  return Math.max(0, Math.min(want, room));
}

/** Free reach is for deciding the order contenders arrive in. It reserves no space. */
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
