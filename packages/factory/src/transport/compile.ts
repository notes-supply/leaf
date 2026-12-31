/**
 * Transport-line compiler (`compileTransport`): discovers multi-tile same-grade `BELT` segments
 * (open chains and closed loops), single-tile carrier nodes, fast multi-input merge junctions,
 * and the downstream-before-upstream topological stepping order.
 */
import { RULES } from "../kinds/list.ts";
import { toward } from "../land.ts";
import { outsOf, OWN, pieceOf } from "../sizes.ts";
import {
  ACROSS,
  BELT,
  CARRIES,
  CARRY,
  HOLDS,
  JOINER,
  LEAPFROG,
  NONE,
  SORTER,
  SPANS,
  SPLITTER,
  WAYS,
} from "../tables.ts";
import { ahead, farMouth, farOut, otherMouth } from "../tiles.ts";
import { type TileList, tunnelOf, type Yard } from "../yard.ts";
import { mergeSide, mergeSource } from "./pull.ts";
import {
  CAN_WAIT,
  CAPPED,
  CLOSED_SHIFT,
  type CompiledTransport,
  type Delivery,
  EMPTY_I16,
  EMPTY_U8,
  EMPTY_U16,
  EMPTY_U32,
  FEED_SHIFT,
  INDEPENDENT,
  LOOP_BIT,
  MERGING,
  ONE_QUEUE,
  OPPOSED,
  ORDER,
  PAIRED,
  PULL_SHIFT,
  SINGLE,
  SINGLES,
  SOURCE_SHIFT,
  targetList,
  tileList,
  TURNS,
} from "./shared.ts";

type Nodes = CompiledTransport["nodeOf"];

const isOwn = (y: Yard, i: number): boolean => y.part[i] === 0 || y.part[i] === OWN;
const handsKind = (k: number): boolean => (RULES[k]?.hands ?? null) !== null;

/** Entry side on `to` when handed from an adjacent tile `from` (or -1 if not adjacent). */
function sideFrom(y: Yard, from: number, to: number): number {
  const diff = from - to;
  if (diff === 1) return 0;
  if (diff === -1) return 2;
  const w = y.land.w;
  if (diff === w) return 1;
  if (diff === -w) return 3;
  return -1;
}

/** How many handing pieces feed each tile on a side it takes from (`count`), and those sides, a bit each (`sides`). */
interface Inputs {
  readonly count: Uint8Array;
  readonly sides: Uint8Array;
}

function bumpInput(y: Yard, taken: Uint8Array, ins: Inputs, from: number, to: number): void {
  if (to < 0) return;
  const side = sideFrom(y, from, to);
  if (side < 0 || (((taken[to] ?? 0) >> side) & 1) !== 1) return;
  if ((ins.count[to] ?? 0) < 255) ins.count[to] = (ins.count[to] ?? 0) + 1;
  ins.sides[to] = (ins.sides[to] ?? 0) | (1 << side);
}

function countPieceInputs(y: Yard, i: number, k: number, taken: Uint8Array, ins: Inputs, del: Delivery): void {
  const outs = y.part[i] === 0 ? 0 : outsOf(y, i).length;
  if (outs > 0) {
    const w = y.land.w;
    const list = outsOf(y, i);
    for (let p = 0; p < outs; p++) {
      const o = list[p];
      if (o) bumpInput(y, taken, ins, i + o.dx + o.dy * w, del.portTo(y, i, p));
    }
    return;
  }
  const ways = WAYS[k] ?? 0;
  if (ways > 0) {
    for (let w = 0; w < ways; w++) bumpInput(y, taken, ins, i, del.wayOut(y, i, w));
    return;
  }
  if (SPANS[k] === 1 && (y.span[i] ?? 0) > 0) return;
  bumpInput(y, taken, ins, k === LEAPFROG ? ahead(y, i) : i, del.nextOf(y, i));
}

/** Counts how many handing pieces feed each tile `to` on a side `to` takes from, and on which sides. */
function countInputs(y: Yard, occupied: readonly number[], taken: Uint8Array, del: Delivery): Inputs {
  const n = y.kind.length;
  const ins = { count: new Uint8Array(n), sides: new Uint8Array(n) };
  for (const i of occupied) {
    const k = y.kind[i] ?? NONE;
    if (isOwn(y, i) && handsKind(k)) countPieceInputs(y, i, k, taken, ins, del);
  }
  return ins;
}

/** Representative tile for `t` in `handingOrder`: segment head, tunnel far mouth, multi-tile own tile, or `t`. */
function repOf(y: Yard, t: number, nodeOf: Nodes, segCount: number, segHead: readonly number[]): number {
  if (t < 0) return -1;
  if (y.part[t] !== 0) return pieceOf(y, t);
  const node = nodeOf.length > 0 ? (nodeOf[t] ?? -1) : -1;
  if (node >= 0 && node < segCount) return segHead[node] ?? t;
  if (SPANS[y.kind[t] ?? NONE] === 1 && (y.span[t] ?? 0) > 0) return farMouth(y, t);
  return t;
}

function pieceChild(y: Yard, i: number, k: number, c: number, del: Delivery): number {
  const outs = y.part[i] === 0 ? 0 : outsOf(y, i).length;
  const ways = outs > 0 ? outs : (WAYS[k] ?? 0);
  if (c >= Math.max(1, ways)) return -2;
  return outs > 0 ? del.portTo(y, i, c) : ways > 0 ? del.wayOut(y, i, c) : del.nextOf(y, i);
}

/** Returns the `c`-th downstream tile of `i`, or `-2` if all downstream children have been visited. */
function nextChild(
  y: Yard,
  i: number,
  c: number,
  nodeOf: Nodes,
  segCount: number,
  segLen: readonly number[],
  del: Delivery,
): number {
  const node = nodeOf.length > 0 ? (nodeOf[i] ?? -1) : -1;
  if (node >= 0 && node < segCount) {
    if (c >= 1) return -2;
    return ((segLen[node] ?? 0) & LOOP_BIT) === 0 ? ahead(y, i) : -1;
  }
  const k = y.kind[i] ?? NONE;
  if (SPANS[k] === 1 && (y.span[i] ?? 0) < 0) return c >= 1 ? -2 : farOut(y, i);
  return pieceChild(y, i, k, c, del);
}

/** Only aimed outlets with a distant pickup have extra downstream
 * neighbours. No entry for an ordinary outlet or a passing belt. */
type Pickups = ReadonlyMap<number, readonly number[]> | undefined;

/** Topological downstream-before-upstream order with each multi-tile belt segment and tunnel appearing once. */
function buildOrder(
  y: Yard,
  occupied: readonly number[],
  nodeOf: Nodes,
  segCount: number,
  segHead: readonly number[],
  segLen: readonly number[],
  del: Delivery,
  pickups: Pickups,
): TileList {
  const n = y.kind.length;
  const seen = new Uint8Array(n);
  const child = new Uint8Array(n);
  const stack = new Int32Array(occupied.length);
  const order: number[] = [];
  let top = 0;
  const enter = (t: number): void => {
    const i = repOf(y, t, nodeOf, segCount, segHead);
    if (i < 0 || seen[i] === 1) return;
    seen[i] = 1;
    if (handsKind(y.kind[i] ?? NONE)) stack[top++] = i;
  };
  for (const s of occupied) {
    enter(s);
    while (top > 0) {
      const i = stack[top - 1] ?? 0;
      const c = child[i] ?? 0;
      // Give a distant Arm its chance to land before this outlet tries
      // to refill it, just as when the two stand side by side.
      const arms = pickups?.get(i);
      const next = arms?.[c] ?? nextChild(y, i, c - (arms?.length ?? 0), nodeOf, segCount, segLen, del);
      if (next === -2) {
        top--;
        order.push(i);
      } else {
        child[i] = c + 1;
        enter(next);
      }
    }
  }
  return tileList(order, n);
}

function emptyTransport(y: Yard, occupied: readonly number[], del: Delivery, pickups: Pickups): CompiledTransport {
  return {
    order: buildOrder(y, occupied, EMPTY_I16, 0, [], [], del, pickups),
    nodeOf: EMPTY_I16,
    segCount: 0,
    segTiles: EMPTY_U16,
    segStart: EMPTY_U16,
    segLen: EMPTY_U32,
    segOut: EMPTY_U16,
    segBlocked: EMPTY_U32,
    tunnelBlocked: EMPTY_U32,
    tunnelTurns: EMPTY_U8,
    nodeHeadroom: EMPTY_I16,
    nodePull: EMPTY_U8,
    nodeStepped: EMPTY_U8,
    queue: EMPTY_U32,
    nodeDraw: EMPTY_U8,
    fast: EMPTY_U16,
    waysIn: EMPTY_U16,
    nodeIn: EMPTY_U8,
    nodeOwed: EMPTY_U16,
    nodeHeld: EMPTY_U8,
  };
}

function linkBelts(
  y: Yard,
  occupied: readonly number[],
  taken: Uint8Array,
  inCount: Uint8Array,
  taps: Uint8Array | null,
): { next: Int32Array; prev: Int32Array } {
  const n = y.kind.length;
  const next = new Int32Array(n).fill(-1);
  const prev = new Int32Array(n).fill(-1);
  for (const i of occupied) {
    if (y.kind[i] !== BELT) continue;
    const to = ahead(y, i);
    if (to < 0 || to === i || y.kind[to] !== BELT) continue;
    const side = ((y.dir[i] ?? 0) + 2) & 3;
    if ((((taken[to] ?? 0) >> side) & 1) === 0) continue;
    // A tapped belt is a single node. Neither crossing nor extracting
    // its item can bypass a hand-off or invalidate a segment's headroom.
    if (taps && (taps[i] || taps[to])) continue;
    if (y.grade[to] !== y.grade[i] || inCount[to] !== 1) continue;
    next[i] = to;
    prev[to] = i;
  }
  return { next, prev };
}

interface BuiltSegments {
  readonly nodeOf: Nodes;
  readonly tiles: number[];
  readonly starts: number[];
  readonly lens: number[];
  readonly heads: number[];
  readonly outs: number[];
}

function traceSegments(y: Yard, occupied: readonly number[], segNext: Int32Array, segPrev: Int32Array): BuiltSegments {
  const n = y.kind.length;
  // At most one node per tile, numbered from zero. Keep -1 free for tiles off the lines.
  const nodeOf = (occupied.length <= 32_768 ? new Int16Array(n) : new Int32Array(n)).fill(-1);
  const tiles: number[] = [];
  const starts: number[] = [];
  const lens: number[] = [];
  const heads: number[] = [];
  const outs: number[] = [];
  const emit = (startTile: number, loop: boolean): void => {
    const seg = starts.length;
    const off = tiles.length;
    let cur = startTile;
    do {
      nodeOf[cur] = seg;
      tiles.push(cur);
      cur = segNext[cur] ?? -1;
    } while (cur >= 0 && cur !== startTile);
    const len = tiles.length - off;
    const head = tiles[off + len - 1] ?? startTile;
    starts.push(off);
    lens.push(loop ? len | LOOP_BIT : len);
    heads.push(head);
    outs.push(ahead(y, head));
  };
  for (const i of occupied) if (y.kind[i] === BELT && segPrev[i] === -1 && segNext[i] !== -1) emit(i, false);
  for (const i of occupied) if (y.kind[i] === BELT && nodeOf[i] === -1 && segNext[i] !== -1) emit(i, true);
  return { nodeOf, tiles, starts, lens, heads, outs };
}

/** Whether the tile is a tunnel's far mouth that something hands into from a side (it takes from no other way): its ways in take turns. */
const fedFarMouth = (y: Yard, i: number, k: number, inCount: Uint8Array): boolean =>
  SPANS[k] === 1 && (y.span[i] ?? 0) < 0 && (inCount[i] ?? 0) > 0;

/** Precomputes far-mouth turn flags for tunnels with side feeds. */
function compileTunnels(y: Yard, occupied: readonly number[], inCount: Uint8Array) {
  const rows = y.tunnels.size;
  if (rows === 0) return { tunnelBlocked: EMPTY_U32, tunnelTurns: EMPTY_U8 };
  const tunnelTurns = new Uint8Array(rows);
  for (const i of occupied) {
    const k = y.kind[i] ?? NONE;
    if (!fedFarMouth(y, i, k, inCount)) continue;
    const wayInTile = otherMouth(y, i);
    const r = wayInTile >= 0 ? tunnelOf(y, wayInTile) : -1;
    if (r >= 0) tunnelTurns[r] = 1;
  }
  return { tunnelBlocked: new Uint32Array(rows), tunnelTurns };
}

/** A carrier of one tile faster than a tile a tick: a joiner, splitter, sorter or belt of its own, or a far mouth that takes turns. */
/** Whether `i` is a tunnel's way-in mouth faster than a tile a tick, fed from more than one side. */
const fedWayIn = (y: Yard, i: number, inCount: Uint8Array): boolean =>
  SPANS[y.kind[i] ?? NONE] === 1 &&
  (y.span[i] ?? 0) > 0 &&
  (inCount[i] ?? 0) >= 2 &&
  (CARRY[y.grade[i] ?? 0] ?? 0) > ACROSS;

function isFastSingle(y: Yard, i: number, nodeOf: Nodes, segCount: number, inCount: Uint8Array): boolean {
  const k = y.kind[i] ?? NONE;
  if (CARRIES[k] !== 1 || (nodeOf[i] ?? -1) < segCount || (CARRY[y.grade[i] ?? 0] ?? 0) <= ACROSS) return false;
  return SPANS[k] !== 1 || fedFarMouth(y, i, k, inCount);
}

/** What the ways in of fast carriers are worked out from: the plumbing so far, and where each tile steps in `order`. */
interface Plumbing {
  readonly y: Yard;
  readonly occupied: readonly number[];
  readonly nodeOf: Nodes;
  readonly segCount: number;
  readonly heads: readonly number[];
  /** Each tile's place in `order`, or -1. */
  readonly stepsAt: Int32Array;
  /** The sides each tile is fed on, a bit each (`countInputs`). */
  readonly inSides: Uint8Array;
  readonly del: Delivery;
}

/** The carrier the carrier `t` (its belt's head, if on a belt) hands on to: -1 for none, or for a splitter or sorter, which may hand any way. */
function nextCarrier(p: Plumbing, t: number): number {
  const k = p.y.kind[t] ?? NONE;
  if (k === SPLITTER || k === SORTER) return -1;
  const node = p.nodeOf[t] ?? -1;
  const next = p.del.nextOf(p.y, node >= 0 && node < p.segCount ? (p.heads[node] ?? t) : t);
  return next >= 0 && CARRIES[p.y.kind[next] ?? NONE] === 1 ? next : -1;
}

/** `CAPPED` where the line out of the carrier `j`, followed at its own speed, runs into a slower carrier, else 0. */
function cappedAhead(p: Plumbing, j: number): number {
  const v = CARRY[p.y.grade[j] ?? 0] ?? 0;
  let t = j;
  for (let hop = 0; hop < 32; hop++) {
    const next = nextCarrier(p, t);
    if (next < 0 || next === j) return 0;
    const vn = CARRY[p.y.grade[next] ?? 0] ?? 0;
    if (vn !== v) return vn < v ? CAPPED : 0;
    t = next;
  }
  return 0;
}

/** The tile that hands into `j` by its way in `s`, or -1 where nothing does. */
function feederAt(p: Plumbing, j: number, s: number, isSplitter: boolean): number {
  const src = mergeSource(p.y, j, s, isSplitter);
  if (src < 0 || (p.y.kind[src] ?? NONE) === NONE) return -1;
  return ((p.inSides[j] ?? 0) >> mergeSide(p.y, j, s, isSplitter)) % 2 === 1 ? src : -1;
}

/** Whether the tile `src` is a carrier of one tile that hands on by stepping as one (not a tunnel's mouth). */
const singleAt = (p: Plumbing, src: number): boolean =>
  CARRIES[p.y.kind[src] ?? NONE] === 1 && SPANS[p.y.kind[src] ?? NONE] !== 1 && (p.nodeOf[src] ?? -1) >= p.segCount;

/** Where in `order` the tile `src` hands on: its belt's, tunnel's or piece's place; past every other where it has none. */
function stepOf(p: Plumbing, src: number): number {
  const at = p.stepsAt[repOf(p.y, src, p.nodeOf, p.segCount, p.heads)] ?? -1;
  return at < 0 ? 0x7fffffff : at;
}

/**
 * The order the tick steps the ways in of `j` (0 behind, 1 left, 2 right), as `ORDER` keeps it: the way
 * that steps first hands first, as at every grade, so where they do not take turns it comes first.
 */
function orderOf(p: Plumbing, j: number): number {
  const ways = [0, 1, 2];
  const at = ways.map((s) => {
    const src = feederAt(p, j, s, false);
    return src < 0 ? 0x7fffffff : stepOf(p, src);
  });
  ways.sort((a, b) => (at[a] ?? 0) - (at[b] ?? 0) || a - b);
  return ways.reduce((bits, s, r) => bits | (s << (ORDER + 2 * r)), 0);
}

/** The ways in of the fast carrier `j` (a single tile, or a belt's tail), a bit each (`FEEDS`, `SINGLES`), and their order (`ORDER`). */
function waysOf(p: Plumbing, j: number): number {
  const isSplitter = p.y.kind[j] === SPLITTER;
  const ways = isSplitter ? 4 : 3;
  // A far mouth's own tunnel is its way in 0, a line (`farline.ts`).
  const far = !isSplitter && (p.y.span[j] ?? 0) < 0;
  let bits = far ? 1 : 0;
  for (let s = far ? 1 : 0; s < ways; s++) {
    const src = feederAt(p, j, s, isSplitter);
    if (src >= 0) bits |= singleAt(p, src) ? 0x10 << s : 1 << s;
  }
  return isSplitter ? bits : bits | orderOf(p, j);
}

/** Marks each belt faster than a tile a tick whose tail more than one thing hands into, with its ways in: says whether any is. */
function tailsIn(p: Plumbing, out: Uint16Array, tails: readonly number[], inCount: Uint8Array): boolean {
  let any = false;
  for (let s = 0; s < p.segCount; s++) {
    const t0 = tails[s] ?? 0;
    if ((CARRY[p.y.grade[t0] ?? 0] ?? 0) <= ACROSS || (inCount[t0] ?? 0) < 2) continue;
    out[s] = waysOf(p, t0) | MERGING | cappedAhead(p, t0);
    any = true;
  }
  return any;
}

/**
 * For each node faster than a tile a tick, its ways in (`waysOf`), and `MERGING` for one more than one
 * thing hands into: a carrier of one tile, a far mouth that takes turns, or a belt whose tail is fed
 * from more than one side (`takeReady`). Empty where no node merges.
 */
function waysInOf(p: Plumbing, nodeCount: number, tails: readonly number[], inCount: Uint8Array): Uint16Array {
  const out = new Uint16Array(nodeCount);
  let any = tailsIn(p, out, tails, inCount);
  for (const i of p.occupied) {
    const node = p.nodeOf[i] ?? -1;
    if (node >= p.segCount && fedWayIn(p.y, i, inCount)) {
      // A fast tunnel's way-in mouth fed from more than one side merges as a belt's first tile does, its tunnel the line.
      out[node] = waysOf(p, i) | MERGING | cappedAhead(p, i);
      any = true;
      continue;
    }
    if (node < p.segCount || !isFastSingle(p.y, i, p.nodeOf, p.segCount, inCount)) continue;
    // A far mouth fed from a side merges its own tunnel's things with the side's (`farline.ts`).
    const merging = (inCount[i] ?? 0) >= 2 || SPANS[p.y.kind[i] ?? NONE] === 1;
    out[node] = waysOf(p, i) | (merging ? MERGING | cappedAhead(p, i) : 0);
    any ||= merging;
  }
  return any ? out : EMPTY_U16;
}

/** Each tile's place in `order`, -1 for one not in it. */
function stepsOf(order: TileList, n: number): Int32Array {
  const at = new Int32Array(n).fill(-1);
  for (let o = 0; o < order.length; o++) at[order[o] ?? 0] = o;
  return at;
}

/** The fast carriers of one tile, in the order things are handed on in: downstream first. */
function fastOf(y: Yard, order: TileList, nodeOf: Nodes, segCount: number, inCount: Uint8Array): TileList {
  const fast: number[] = [];
  for (let o = 0; o < order.length; o++) {
    const i = order[o] ?? 0;
    if (isFastSingle(y, i, nodeOf, segCount, inCount)) fast.push(i);
  }
  return tileList(fast, y.kind.length);
}

/** Compiles multi-tile same-grade belt segments (`len >= 2`), carrier nodes, fast merge list, and `order`. */
export function* compileTransport(
  y: Yard,
  occupied: readonly number[],
  taken: Uint8Array,
  del: Delivery,
  taps: Uint8Array | null,
  pickups?: Pickups,
): Generator<void, CompiledTransport> {
  const n = y.kind.length;
  if (!occupied.some((i) => CARRIES[y.kind[i] ?? NONE] === 1)) return emptyTransport(y, occupied, del, pickups);

  const ins = countInputs(y, occupied, taken, del);
  const inCount = ins.count;
  const { next, prev } = linkBelts(y, occupied, taken, inCount, taps);
  const segments = traceSegments(y, occupied, next, prev);
  const { nodeOf, tiles, starts, lens, heads, outs } = segments;

  const segCount = starts.length;
  let nodeCount = segCount;
  for (const i of occupied) if (CARRIES[y.kind[i] ?? NONE] === 1 && nodeOf[i] === -1) nodeOf[i] = nodeCount++;
  yield;
  const order = buildOrder(y, occupied, nodeOf, segCount, heads, lens, del, pickups);
  yield;
  const tails = tiles.length > 0 ? starts.map((st) => tiles[st] ?? 0) : [];
  const waysIn = waysInOf(
    { y, occupied, nodeOf, segCount, heads, stepsAt: stepsOf(order, n), inSides: ins.sides, del },
    nodeCount,
    tails,
    inCount,
  );

  return {
    order,
    nodeOf,
    segCount,
    segTiles: tileList(tiles, n),
    segStart: tileList(starts, Math.max(1, tiles.length)),
    segLen: Uint32Array.from(lens),
    segOut: targetList(outs, n),
    segBlocked: new Uint32Array(segCount),
    ...compileTunnels(y, occupied, inCount),
    queue: queues(y, del, segments, order, nodeCount, ins, tails, waysIn),
    // Only segments faster than a tile a tick can draw another segment behind them.
    nodeDraw: heads.some((i) => (CARRY[y.grade[i] ?? 0] ?? 0) > ACROSS) ? new Uint8Array(segCount) : EMPTY_U8,
    nodeHeadroom: new Int16Array(nodeCount),
    nodePull: new Uint8Array(nodeCount),
    nodeStepped: new Uint8Array(nodeCount),
    fast: fastOf(y, order, nodeOf, segCount, inCount),
    waysIn,
    nodeIn: waysIn.length === 0 ? EMPTY_U8 : new Uint8Array(nodeCount),
    nodeOwed: waysIn.length === 0 ? EMPTY_U16 : new Uint16Array(nodeCount),
    nodeHeld: waysIn.length === 0 ? EMPTY_U8 : new Uint8Array(nodeCount),
  };
}

/** Two equal runs turn into the same line. Compare from the last junction,
 * where each run starts its own queue. Different lengths or grades have
 * different travel times. A through line keeps its priority. */
function opposingBelts(y: Yard, inlet: number, inputs: Inputs, segments: BuiltSegments): boolean {
  if (inputs.count[inlet] !== 2) return false;
  const vertical = ((y.dir[inlet] ?? 0) & 1) === 1;
  if (inputs.sides[inlet] !== (vertical ? 0b0101 : 0b1010)) return false;
  const step = vertical ? 1 : y.land.w;
  const a = inlet - step;
  const b = inlet + step;
  const { nodeOf, lens } = segments;
  return (
    y.kind[a] === BELT &&
    y.kind[b] === BELT &&
    y.grade[a] === y.grade[b] &&
    (lens[nodeOf[a] ?? -1] ?? 1) === (lens[nodeOf[b] ?? -1] ?? 1) &&
    ahead(y, a) === inlet &&
    ahead(y, b) === inlet
  );
}

function sourceWays(y: Yard, j: number, fast: boolean): number {
  const splitter = y.kind[j] === SPLITTER;
  const far = (y.span[j] ?? 0) < 0;
  let bits = fast && far ? 1 << PULL_SHIFT : 0;
  for (let s = 0; s < (splitter ? 4 : 3); s++) {
    const src = mergeSource(y, j, s, splitter);
    if (src < 0) continue;
    bits |= (1 + mergeSide(y, j, s, splitter)) << (SOURCE_SHIFT + 3 * s);
    if (!fast || (far && s === 0)) continue;
    const k = y.kind[src] ?? NONE;
    if (k === SPLITTER || (CARRIES[k] !== 1 && HOLDS[k] !== 1)) continue;
    if (k === SORTER || y.part[src] !== 0 || (SPANS[k] === 1 ? farOut(y, src) : ahead(y, src)) === j)
      bits |= 1 << (PULL_SHIFT + s);
  }
  return bits;
}

function splitWays(
  y: Yard,
  i: number,
  nodeOf: Nodes,
  flags: Uint32Array,
  inputs: Inputs,
  waysIn: Uint16Array,
  del: Delivery,
): number {
  let bits = CAN_WAIT;
  for (let way = 0; way < 3; way++) {
    const to = del.wayOut(y, i, way);
    const node = nodeOf[to] ?? -1;
    const merge = (waysIn[node] ?? 0) & MERGING;
    if (merge || (flags[node] ?? 0) & TURNS) bits &= ~CAN_WAIT;
    if (!merge && (to < 0 || !((inputs.sides[to] ?? 0) & (1 << sideFrom(y, i, to))))) bits |= 1 << (way + CLOSED_SHIFT);
  }
  return bits;
}

/** Extra room belongs to a queue, not necessarily everyone upstream of it.
 * A fork feeding a contested intake has two independent schedules. Spending
 * one leg's spare progress on the other can starve the intake's other feeder.
 * Follow the existing downstream-first order, once per wiring. Ignore closed
 * ways and unconnected ports. */
function queues(
  y: Yard,
  del: Delivery,
  segments: BuiltSegments,
  order: TileList,
  nodeCount: number,
  inputs: Inputs,
  tails: readonly number[],
  waysIn: Uint16Array,
): Uint32Array {
  const { nodeOf } = segments;
  const flags = new Uint32Array(nodeCount);
  const outlets: number[] = [];
  for (const i of order) {
    const node = nodeOf[i] ?? -1;
    if (node < 0) continue;
    const k = y.kind[i] ?? NONE;
    const far = SPANS[k] === 1 && (y.span[i] ?? 0) < 0;
    const start = outlets.length;
    let connected = 0;
    let marked = 0;
    const ways = WAYS[k] ?? 0;
    for (let w = 0; w < Math.max(1, ways); w++) {
      const t = ways > 0 ? del.wayOut(y, i, w) : far ? farOut(y, i) : ahead(y, i);
      if (t < 0 || (ways > 0 && !((inputs.sides[t] ?? 0) & (1 << sideFrom(y, i, t))))) continue;
      connected++;
      const next = nodeOf[t] ?? -1;
      if (next < 0) continue;
      if (ways > 1 && (inputs.count[t] ?? 0) > 1) outlets.push(next);
      marked |= (flags[next] ?? 0) & INDEPENDENT;
    }
    if (outlets.length === start + 1) outlets.pop();
    else if (outlets.length > start) marked |= INDEPENDENT;
    if (far) {
      const near = otherMouth(y, i);
      const from = nodeOf[near] ?? -1;
      if (from >= 0) flags[from] = marked | sourceWays(y, near, false);
    } else if (connected <= 1 && del.takesTurns(y, i)) {
      // Where inputs take turns, a new queue starts on its own clock.
      marked = ONE_QUEUE;
    }
    // On a segment the feeds meet at its tail, while the head is in order.
    if ((k === BELT || k === JOINER) && opposingBelts(y, tails[node] ?? i, inputs, segments)) {
      if (k === BELT) marked |= OPPOSED | ONE_QUEUE;
      if (((waysIn[node] ?? 0) & SINGLES) === 0b110 << 4) marked |= PAIRED;
    }
    if (node >= segments.starts.length) {
      const single = !far || fedFarMouth(y, i, k, inputs.count);
      if (single) marked |= SINGLE;
      marked |= sourceWays(y, i, single && (CARRY[y.grade[i] ?? 0] ?? 0) > ACROSS);
    }
    const turns = far ? (marked & SINGLE) !== 0 : k === BELT ? (marked & OPPOSED) !== 0 : del.takesTurns(y, i);
    if (turns) marked |= TURNS;
    flags[node] = marked;
    // A feed running one tile from an outlet can arrive and pass on in the
    // same tick. Its first place must still be counted on the intake's clock.
    if (!far && !ways && inputs.count[i] === 1 && (CARRY[y.grade[i] ?? 0] ?? 0) > ACROSS) {
      const side = 31 - Math.clz32(inputs.sides[i] ?? 0);
      const from = toward(y.land, i, side);
      const next = nodeOf[ahead(y, i)] ?? -1;
      if (next >= 0 && (nodeOf[from] ?? -1) < 0) {
        const inlet = ((y.dir[i] ?? 0) + 2) & 3;
        flags[next] = (flags[next] ?? 0) | (1 << (inlet + FEED_SHIFT));
      }
    }
  }
  // The competing outlets also own their intake slots. Mark those last
  // so this boundary cannot spread into another supply line by visit order.
  for (const node of outlets) flags[node] = (flags[node] ?? 0) | INDEPENDENT;
  for (const i of order) {
    if (y.kind[i] !== SPLITTER) continue;
    const node = nodeOf[i] ?? -1;
    flags[node] = (flags[node] ?? 0) | splitWays(y, i, nodeOf, flags, inputs, waysIn, del);
  }
  return flags;
}
