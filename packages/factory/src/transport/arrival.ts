/**
 * The order things come into a fast carrier more than one thing hands into (`Wire.merging`) within a
 * tick: it takes more than one a tick, and takes them as they reach it, not as the tick happens to
 * step what hands to it. Its next place (`slotOf`) goes to a thing that reaches its edge in time for
 * it, in turn where its ways take turns (its sides before behind where they do not); with none in
 * time, to the thing that reaches the edge first. A thing that waited at its edge is always in time.
 * Zero-allocation.
 */
import { ACROSS, CARRIES, CARRY, HOLDS, NONE, SPAN_MOST, SPANS, SPLITTER } from "../tables.ts";
import { ahead, farOut, otherMouth } from "../tiles.ts";
import { tunnelOf, type Wire, type Yard } from "../yard.ts";
import { feedsTarget, firstWay, isSingle, mergeSide, mergeSource, pullFromFeeder } from "./pull.ts";
import {
  clearTunnelSlot,
  type Delivery,
  FEEDS,
  LEN_MASK,
  MERGING,
  scaleOver,
  tunnelItem,
  tunnelProg,
} from "./shared.ts";

/** Where in a carrier of speed `v` a thing comes to by the tick's end, `over` past its edge at `vFrom`, before what is ahead stops it. */
function reach(over: number, vFrom: number, v: number, waited: boolean, pull: number): number {
  const scaled = scaleOver(over, vFrom, v);
  return (waited || vFrom > v) && pull > scaled ? pull : scaled;
}

/** Where the next thing the carrier (its node) takes comes to if it is there in time: as far as its room and its pull let it. */
function slotOf(wire: Wire, node: number): number {
  const room = wire.nodeHeadroom[node] ?? -1;
  const pull = wire.nodePull[node] ?? 0;
  return pull < room ? pull : room;
}

/** Whether the carrier `j` (a single tile, or a belt's tail) still has room this tick. */
function roomIn(y: Yard, j: number, node: number, wire: Wire): boolean {
  return (wire.nodeHeadroom[node] ?? -1) >= 0 && (node < wire.segCount || y.item[j] === NONE);
}

/** Which of two ways in in time for the same place goes first where they do not take turns: a side before behind. */
const sideFirst = (s: number, other: number): boolean => (s === 0 ? false : other === 0 ? true : s < other);

/**
 * Whether a thing at another way in, reaching `a`, goes before one coming in reaching `p`, for the
 * place `slot`: the one in time for it, both in time as `ties` says, else the one that reaches it first.
 */
function goesFirst(a: number, p: number, slot: number, ties: boolean): boolean {
  if (a >= slot !== p >= slot) return a >= slot;
  if (a >= slot) return ties;
  return a > p || (a === p && ties);
}

/** How far a thing at `p` along its tile moves in a tick at `v`: one held at its edge, as far as one that waited does (`itemWant`). */
const moves = (p: number, v: number): number => (p >= ACROSS ? (v > ACROSS ? v - ACROSS : 0) : v);

/**
 * The tile of the first thing on a belt or a tunnel playing as one line (its last tile `src`) that
 * crosses its end this tick, if it has not stepped: -1 for none. On a belt, as many tiles back as a
 * thing goes in a tick, so a full belt's second thing comes after its first.
 */
function crossingTile(y: Yard, src: number, wire: Wire): number {
  const node = wire.nodeOf[src] ?? -1;
  if (node < 0 || wire.nodeStepped[node] === wire.phase) return -1;
  return node < wire.segCount ? beltCrossing(y, src, node, wire) : lineCrossing(y, src, wire);
}

/** The tile of the first thing crossing the end of a tunnel playing as one line, at its far mouth `src`: -1 for none. */
function lineCrossing(y: Yard, src: number, wire: Wire): number {
  if (SPANS[y.kind[src] ?? NONE] !== 1 || isSingle(y, src, wire) || y.item[src] === NONE) return -1;
  const p = y.prog[src] ?? 0;
  return p + moves(p, CARRY[y.grade[src] ?? 0] ?? 0) >= ACROSS ? src : -1;
}

/** The tile of the first thing crossing the end of the belt `node` (its last tile `src`) this tick: -1 for none. */
function beltCrossing(y: Yard, src: number, node: number, wire: Wire): number {
  const start = wire.segStart[node] ?? 0;
  const len = (wire.segLen[node] ?? 0) & LEN_MASK;
  if (wire.segTiles[start + len - 1] !== src) return -1;
  const v = CARRY[y.grade[src] ?? 0] ?? 0;
  const lim = Math.min(len, Math.ceil(v / ACROSS) + 1);
  for (let d = 0; d < lim; d++) {
    const t = wire.segTiles[start + len - 1 - d] ?? 0;
    if (y.item[t] === NONE) continue;
    const p = y.prog[t] ?? 0;
    return p + moves(p, v) >= ACROSS * (d + 1) ? t : -1;
  }
  return -1;
}

/** How far past the end of the belt or tunnel `src` its thing on the tile `t` goes this tick. */
function crossingOver(y: Yard, src: number, t: number, wire: Wire): number {
  const v = CARRY[y.grade[src] ?? 0] ?? 0;
  const p = y.prog[t] ?? 0;
  let d = 0;
  const node = wire.nodeOf[src] ?? -1;
  if (t !== src && node < wire.segCount) {
    const start = wire.segStart[node] ?? 0;
    const len = (wire.segLen[node] ?? 0) & LEN_MASK;
    while (d < len && wire.segTiles[start + len - 1 - d] !== t) d++;
  }
  return p + moves(p, v) - ACROSS * (d + 1);
}

/** Takes the thing on the tile `t` of the belt or tunnel `src` into `to` now, as it would have gone on as it stepped. */
function takeCrossing(
  y: Yard,
  src: number,
  t: number,
  to: number,
  side: number,
  over: number,
  wire: Wire,
  del: Delivery,
  depth: number,
): void {
  const n = y.item[t] ?? NONE;
  const waited = (y.prog[t] ?? 0) >= ACROSS;
  const v = CARRY[y.grade[src] ?? 0] ?? 0;
  const node = wire.nodeOf[src] ?? -1;
  if (node < wire.segCount) {
    y.item[t] = NONE;
    y.prog[t] = 0;
    y.via[t] = 0;
    // Its first tile freed: what hands to the belt may have room.
    if (t === wire.segTiles[wire.segStart[node] ?? 0]) del.roomBeside(y, t, wire.waiting);
  } else {
    const wayInTile = otherMouth(y, src);
    const span = y.span[wayInTile] ?? 0;
    clearTunnelSlot(y, wayInTile, src, tunnelOf(y, wayInTile) * SPAN_MOST, span, span + 1);
  }
  wire.waiting[src] = 0;
  del.hand(y, to, n, side, over, v, waited, wire, depth);
}

/** Whether the way in `src` of `to` is a holder (not a carrier), which hands its finished piece at once. */
const isHolder = (y: Yard, src: number): boolean =>
  HOLDS[y.kind[src] ?? NONE] === 1 && CARRIES[y.kind[src] ?? NONE] !== 1;

/**
 * Where in `to` (its node) the thing way in `src` brings this tick comes to, or -1 for none it can take
 * in now: a holder's finished piece, as one that waited; the first thing crossing the end of a belt or
 * a tunnel playing as one line, that has not stepped.
 */
function reachFrom(y: Yard, to: number, node: number, src: number, wire: Wire, del: Delivery): number {
  if (src < 0) return -1;
  const v = CARRY[y.grade[to] ?? 0] ?? 0;
  const pull = wire.nodePull[node] ?? 0;
  if (isHolder(y, src)) return del.ready(y, src, to) ? reach(0, 0, v, true, pull) : -1;
  if ((SPANS[y.kind[src] ?? NONE] === 1 ? farOut(y, src) : ahead(y, src)) !== to) return -1;
  const t = crossingTile(y, src, wire);
  if (t < 0) return -1;
  return reach(crossingOver(y, src, t, wire), CARRY[y.grade[src] ?? 0] ?? 0, v, (y.prog[t] ?? 0) >= ACROSS, pull);
}

/** Takes into `to` the thing its way in `s` (from `src`) brings this tick, as `reachFrom` found it. Says whether it did. */
function takeFrom(y: Yard, to: number, s: number, src: number, wire: Wire, del: Delivery, depth: number): boolean {
  const side = mergeSide(y, to, s, y.kind[to] === SPLITTER);
  if (isHolder(y, src)) return pullFromFeeder(y, src, to, side, wire, del);
  const t = crossingTile(y, src, wire);
  if (t < 0 || !del.accepts(y, to, y.item[t] ?? NONE, side, wire)) return false;
  takeCrossing(y, src, t, to, side, crossingOver(y, src, t, wire), wire, del, depth);
  return true;
}

/**
 * Where in `to` the thing a carrier of one tile `src` holds comes to this tick if it hands it to `to`
 * as it steps (it has not yet): -1 for none.
 */
function singleReach(y: Yard, to: number, node: number, src: number, wire: Wire, del: Delivery): number {
  const sn = wire.nodeOf[src] ?? -1;
  if (sn < 0 || wire.nodeStepped[sn] === wire.phase || y.item[src] === NONE) return -1;
  if (!feedsTarget(y, src, y.kind[src] ?? NONE, to, del)) return -1;
  const p = y.prog[src] ?? 0;
  const vs = CARRY[y.grade[src] ?? 0] ?? 0;
  const over = p + moves(p, vs) - ACROSS;
  return over < 0 ? -1 : reach(over, vs, CARRY[y.grade[to] ?? 0] ?? 0, p >= ACROSS, wire.nodePull[node] ?? 0);
}

/** Whether a far mouth's own tunnel holds a thing at its edge that it could not hand on. */
function ownTunnelWaits(y: Yard, far: number): boolean {
  const wayInTile = otherMouth(y, far);
  const span = wayInTile >= 0 ? (y.span[wayInTile] ?? 0) : 0;
  const tRow = wayInTile >= 0 ? tunnelOf(y, wayInTile) : -1;
  if (span <= 0 || tRow < 0) return false;
  const at = tRow * SPAN_MOST;
  return (
    tunnelItem(y, wayInTile, far, at, span, span) !== NONE && tunnelProg(y, wayInTile, far, at, span, span) >= ACROSS
  );
}

/**
 * What `takeReady` does at the way in `s` of `j`: 1 where it took a thing in, 0 where it passes the
 * way by (nothing in time there), -1 where it stops (that way's turn, and it hands its own thing).
 */
function readyAt(y: Yard, j: number, node: number, s: number, turns: boolean, wire: Wire, del: Delivery): number {
  const isSplitter = y.kind[j] === SPLITTER;
  if (!isSplitter && s === 0 && (y.span[j] ?? 0) < 0) return turns && ownTunnelWaits(y, j) ? -1 : 0;
  const src = mergeSource(y, j, s, isSplitter);
  if (src < 0) return 0;
  if (isSingle(y, src, wire)) return turns && singleReach(y, j, node, src, wire, del) >= slotOf(wire, node) ? -1 : 0;
  if (reachFrom(y, j, node, src, wire, del) < slotOf(wire, node)) return 0;
  if (takeFrom(y, j, s, src, wire, del, 0)) return 1;
  return turns ? -1 : 0;
}

/**
 * A fast carrier more than one thing hands into, once it has stepped, takes for its next places what
 * reaches its ways in in time, in turn where they take turns: a holder's finished piece, a belt's or a
 * tunnel's thing crossing this tick. It stops at a way whose turn it is that hands its thing itself as
 * it steps, in time (a carrier of one tile, or a far mouth's own tunnel), and passes by one not in time.
 */
export function takeReady(y: Yard, j: number, node: number, wire: Wire, del: Delivery): void {
  const isSplitter = y.kind[j] === SPLITTER;
  const ways = isSplitter ? 4 : 3;
  const turns = del.takesTurns(y, j);
  const turn = firstWay(y, j, isSplitter, del);
  for (let w = 0; w < ways && roomIn(y, j, node, wire); w++)
    if (readyAt(y, j, node, (turn + w) % ways, turns, wire, del) < 0) return;
}

/** The way in of `to` (a splitter or not) that comes in by its side `side`: -1 for none. */
function wayBy(y: Yard, to: number, side: number, isSplitter: boolean): number {
  const ways = isSplitter ? 4 : 3;
  for (let s = 0; s < ways; s++) if (mergeSide(y, to, s, isSplitter) === side) return s;
  return -1;
}

/** The ways in of a fast merging carrier (its node) that has stepped, if any is fed by a belt, tunnel or holder (`FEEDS`): 0 else. */
function takesFeeds(wire: Wire, node: number): number {
  const ways = node < 0 ? 0 : (wire.waysIn[node] ?? 0);
  return (ways & MERGING) === 0 || (ways & FEEDS) === 0 || wire.nodeStepped[node] !== wire.phase ? 0 : ways;
}

/**
 * Before a thing comes into the fast merging carrier `to` by its side `side` (`over` past the edge at
 * `vFrom`, having waited or not), what its other ways in bring that goes first comes in first
 * (`goesFirst`): a holder's finished piece, a belt's or tunnel's first thing that has not stepped yet.
 * A carrier of one tile hands its own as it steps.
 */
export function comeFirst(
  y: Yard,
  to: number,
  side: number,
  over: number,
  vFrom: number,
  fromWait: boolean,
  wire: Wire,
  del: Delivery,
  depth: number,
): void {
  const node = wire.nodeOf[to] ?? -1;
  const feeds = takesFeeds(wire, node);
  if (feeds === 0) return;
  const isSplitter = y.kind[to] === SPLITTER;
  const inWay = wayBy(y, to, side, isSplitter);
  if (inWay < 0) return;
  const ways = isSplitter ? 4 : 3;
  const turns = del.takesTurns(y, to);
  const turn = firstWay(y, to, isSplitter, del);
  let before = true;
  for (let w = 0; w < ways && roomIn(y, to, node, wire); w++) {
    const s = (turn + w) % ways;
    if (s === inWay) before = false;
    else if (((feeds >> s) & 1) === 1) {
      const ties = turns ? before : sideFirst(s, inWay);
      const p = reach(over, vFrom, CARRY[y.grade[to] ?? 0] ?? 0, fromWait, wire.nodePull[node] ?? 0);
      firstAt(y, to, node, s, p, ties, wire, del, depth);
    }
  }
}

/** Takes in, before a thing coming into `to` reaching `p`, what its way in `s` brings if that goes first (`goesFirst`). */
function firstAt(
  y: Yard,
  to: number,
  node: number,
  s: number,
  p: number,
  ties: boolean,
  wire: Wire,
  del: Delivery,
  depth: number,
): void {
  const src = mergeSource(y, to, s, y.kind[to] === SPLITTER);
  const a = reachFrom(y, to, node, src, wire, del);
  if (a >= 0 && goesFirst(a, p, slotOf(wire, node), ties)) takeFrom(y, to, s, src, wire, del, depth);
}
