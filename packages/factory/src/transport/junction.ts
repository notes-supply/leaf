/**
 * Single-tile carriers, junctions (`SPLITTER`, `JOINER`, `SORTER`, 1-tile `BELT`), carrier room
 * queries and readiness checks, and the carriers of one tile behind a fast merging one stepping right
 * after it (`drain`). Zero-allocation.
 */
import { passesWhenFull, sortedWay } from "../kinds/sorter.ts";
import { toward } from "../land.ts";
import { dealOn, dueWay, spills, wayShare } from "../shares.ts";
import { ACROSS, BELT, CARRY, JOINER, NONE, SORTER, SPAN_MOST, SPANS, SPLITTER } from "../tables.ts";
import { ahead, farDir, otherMouth, WAY_TURN } from "../tiles.ts";
import { tunnelOf, type Wire, type Yard } from "../yard.ts";
import { acceptsExit, bringsThrough, lineBringsThrough, MAX_PULLS, takeReady, turnAfter } from "./arrival.ts";
import { goesBeforeLine, goesBeforeWay, isWayIn, wakeSingles } from "./beforeline.ts";
import { handIntoSegment } from "./line.ts";
import { feedsTarget, firstWay, isSingle, packsIn, sorterTarget, wayRanked } from "./pull.ts";
import {
  arrivalPos,
  CAN_WAIT,
  capped,
  CLOSED_SHIFT,
  type Delivery,
  FEEDS,
  INDEPENDENT,
  LEN_MASK,
  LOOP_BIT,
  MAX_DEPTH,
  merges,
  moves,
  OPPOSED,
  PAIRED,
  SINGLES,
  sourceAt,
  tunnelItem,
  tunnelProg,
  waitsOn,
} from "./shared.ts";
import { farTurnAfter, handIntoTunnelIn, syncTunnelFromFar } from "./tunnel.ts";

export const nodeAt = (wire: Wire, i: number): number => wire.nodeOf[i] ?? -1;

export function setNode(wire: Wire, node: number, headroom: number, pull: number): void {
  if (node < 0) return;
  wire.nodeHeadroom[node] = headroom;
  wire.nodePull[node] = pull;
}

/**
 * A carrier of one tile holding a thing at its edge that it could not send on is shut for the rest of
 * the tick, as one holding a thing anywhere is (-1); the headroom says, below that, how far past its
 * edge the thing could have gone (`blocked`), for the end of the tick to send it on (`catchup.ts`).
 */
const blocked = (over: number): number => -2 - over;

/**
 * How far past its edge the thing a carrier of one tile holds there may go, if it goes now: as far as
 * it could have gone when the carrier stepped. One passed over in the tick (it waited) steps here.
 */
export function blockedOver(node: number, v: number, wire: Wire): number {
  if (node < 0) return 0;
  if (wire.nodeStepped[node] !== wire.phase) {
    const over = v > ACROSS ? v - ACROSS : 0;
    wire.nodeStepped[node] = wire.phase;
    setNode(wire, node, blocked(over), 0);
    return over;
  }
  const h = wire.nodeHeadroom[node] ?? -1;
  return h <= -2 ? -2 - h : 0;
}

// ---------- single-tile carriers & junctions ----------

/**
 * Hands the thing `n` to the tile `to` by its side `side`, `over` past the edge at `v`, if it takes it:
 * first, into a fast carrier more than one thing hands into, what reaches it before this (`comeFirst`).
 * Returns the space released by the hand-off, or -1 on refusal.
 */
function give(
  y: Yard,
  to: number,
  n: number,
  side: number,
  over: number,
  v: number,
  fromWait: boolean,
  wire: Wire,
  del: Delivery,
  depth: number,
): number {
  if (!acceptsExit(y, to, n, side, over, v, fromWait, wire, del, depth)) return -1;
  return del.hand(y, to, n, side, over, v, fromWait, wire, depth);
}

function routeSplitter(
  y: Yard,
  i: number,
  d: number,
  n: number,
  over: number,
  v: number,
  fromWait: boolean,
  wire: Wire,
  del: Delivery,
  depth: number,
): number {
  const closed = wire.redirects
    ? (y.shut[i] ?? 0) | (y.ins[i] ?? 0)
    : ((wire.queue[wire.nodeOf[i] ?? -1] ?? 0) >> CLOSED_SHIFT) & 7;
  const land = y.land;
  // With shares, the way whose turn it is in their round, or where it spills the next with a share that takes it (`shares.ts`).
  const s = y.shares.size === 0 ? undefined : y.shares.get(i);
  if (s !== undefined) {
    const next = dueWay(s);
    for (let w = 0; w < 3 && (w === 0 || spills(s.packed)); w++) {
      const way = (next + w) % 3;
      if (wayShare(s.packed, way) === 0 || ((closed >> way) & 1) !== 0) continue;
      const outDir = (d + (WAY_TURN[way] ?? 0)) & 3;
      const at = give(y, toward(land, i, outDir), n, (outDir + 2) & 3, over, v, fromWait, wire, del, depth);
      if (at < 0) continue;
      dealOn(s);
      return at;
    }
    return -1;
  }
  const first = (y.first[i] ?? 0) - 1;
  if (first >= 0 && ((closed >> first) & 1) === 0) {
    const outDir = (d + (WAY_TURN[first] ?? 0)) & 3;
    const to = toward(land, i, outDir);
    const side = (outDir + 2) & 3;
    const at = give(y, to, n, side, over, v, fromWait, wire, del, depth);
    if (at >= 0) return at;
  }
  const turn = (y.turn[i] ?? 0) & 3;
  for (let w = 0; w < 3; w++) {
    const way = (w + turn) % 3;
    if (way === first || ((closed >> way) & 1) !== 0) continue;
    const outDir = (d + (WAY_TURN[way] ?? 0)) & 3;
    const to = toward(land, i, outDir);
    const side = (outDir + 2) & 3;
    const at = give(y, to, n, side, over, v, fromWait, wire, del, depth);
    if (at < 0) continue;
    y.turn[i] = ((y.turn[i] ?? 0) & ~3) | ((way + 1) % 3);
    return at;
  }
  return -1;
}

/**
 * Routes item `n` out of a single-tile carrier (`SPLITTER`, `SORTER`, `JOINER`, 1-tile `BELT`, or
 * sideloaded `farMouth`). A fork has independent exits. Its next thing can take another
 * exit, so only the advance on the fork itself governs when the next thing can arrive.
 * The chosen exit still keeps its actual spacing.
 */
export function routeJunction(
  y: Yard,
  i: number,
  n: number,
  over: number,
  v: number,
  fromWait: boolean,
  wire: Wire,
  del: Delivery,
  depth: number,
): number {
  const k = y.kind[i] ?? NONE;
  const d = y.dir[i] ?? 0;
  if (k !== SPLITTER && k !== SORTER) {
    const outDir = SPANS[k] === 1 && (y.span[i] ?? 0) < 0 ? farDir(y, i) : d;
    return give(y, toward(y.land, i, outDir), n, (outDir + 2) & 3, over, v, fromWait, wire, del, depth);
  }
  if (k === SORTER) {
    const way = sortedWay(y, i, n);
    const outDir = (d + (WAY_TURN[way] ?? 0)) & 3;
    let at = give(y, toward(y.land, i, outDir), n, (outDir + 2) & 3, over, v, fromWait, wire, del, depth);
    if (at < 0 && way !== 0 && passesWhenFull(y, i))
      at = give(y, ahead(y, i), n, (d + 2) & 3, over, v, fromWait, wire, del, depth);
    // Both exits are independent. A sorter's option bits never close an exit.
    return at >= 0 ? over : at;
  }
  const at = routeSplitter(y, i, d, n, over, v, fromWait, wire, del, depth);
  const exits = ~((y.shut[i] ?? 0) | (y.ins[i] ?? 0)) & 7;
  return at >= 0 && (exits & (exits - 1)) !== 0 ? over : at;
}

function markJunctionWait(y: Yard, i: number, n: number, wire: Wire, del: Delivery): void {
  const k = y.kind[i] ?? NONE;
  if (k === SPLITTER) {
    if (wire === y.wire) {
      if ((wire.queue[wire.nodeOf[i] ?? -1] ?? 0) & CAN_WAIT) wire.waiting[i] = 1;
    } else {
      for (let way = 0; way < 3; way++) if (!waitsOn(y, del.wayOut(y, i, way), wire, del)) return;
      wire.waiting[i] = 1;
    }
  } else if (k === SORTER) {
    const way = sortedWay(y, i, n);
    if (way !== 0 && passesWhenFull(y, i) && !waitsOn(y, ahead(y, i), wire, del)) return;
    if (waitsOn(y, del.wayOut(y, i, way), wire, del)) wire.waiting[i] = 1;
  } else if (waitsOn(y, ahead(y, i), wire, del)) {
    wire.waiting[i] = 1;
  }
}

/**
 * A carrier of one tile has room this tick (`room`, and `pull` for a thing that waited): one more
 * than one thing hands into, faster than a tile a tick, takes what is ready at its ways in (`takeReady`).
 */
function opened(y: Yard, i: number, node: number, room: number, pull: number, wire: Wire, del: Delivery): void {
  setNode(wire, node, room, pull);
  if (merges(wire, node) && (wire.waysIn[node] ?? 0) & FEEDS) takeReady(y, i, node, wire, del);
}

/** Whether the carrier of one tile (its node) stepped already this tick, behind a fast carrier more than one thing hands into (`drain`). */
const drained = (wire: Wire, node: number): boolean =>
  node >= 0 && wire.waysIn.length !== 0 && wire.nodeStepped[node] === wire.phase;

/** Step a carrier of one tile after all its exits. */
export function stepJunction(y: Yard, i: number, wire: Wire, del: Delivery): void {
  const node = nodeAt(wire, i);
  if (drained(wire, node)) return;
  const v = CARRY[y.grade[i] ?? 0] ?? 0;
  if (node >= 0) wire.nodeStepped[node] = wire.phase;
  setNode(wire, node, -1, 0);
  const n = y.item[i] ?? NONE;
  if (n === NONE) {
    opened(y, i, node, ACROSS + v, v > ACROSS ? v - ACROSS : 0, wire, del);
    return;
  }
  const p = y.prog[i] ?? 0;
  const wasWait = p === ACROSS;
  const next = p + moves(p, v);
  if (next < ACROSS) {
    y.prog[i] = next;
    setNode(wire, node, -1, 0);
    return;
  }
  const over = next - ACROSS;
  const at = routeJunction(y, i, n, over, v, wasWait, wire, del, 0);
  if (at >= 0) {
    y.item[i] = NONE;
    y.prog[i] = 0;
    y.via[i] = 0;
    del.roomBeside(y, i, wire.waiting);
    opened(y, i, node, at, at < v ? at : v - 1, wire, del);
    return;
  }
  y.prog[i] = ACROSS;
  setNode(wire, node, blocked(over), 0);
  markJunctionWait(y, i, n, wire, del);
}

/** Whether every carrier the carrier of one tile `s` hands to has stepped this tick. */
function outsStepped(y: Yard, s: number, wire: Wire, del: Delivery): boolean {
  const k = y.kind[s] ?? NONE;
  const ways = k === SPLITTER || k === SORTER ? 3 : 1;
  for (let way = 0; way < ways; way++) {
    const to = ways === 1 ? ahead(y, s) : del.wayOut(y, s, way);
    const node = to >= 0 ? nodeAt(wire, to) : -1;
    if (node >= 0 && wire.nodeStepped[node] !== wire.phase) return false;
  }
  return true;
}

/** A fast carrier of one tile stepped behind a merge takes what waits to come into it now too, as one more than one thing hands into does (`opened`). */
function takesWaiting(y: Yard, i: number, node: number, wire: Wire, del: Delivery, most?: number): number {
  if (merges(wire, node) || (CARRY[y.grade[i] ?? 0] ?? 0) <= ACROSS || (wire.nodeHeadroom[node] ?? -1) < 0) return 0;
  return takeReady(y, i, node, wire, del, most);
}

/** Whether the way in `s` of `j` (its node `at`) is a belt or a tunnel playing as one line that has not stepped yet this tick. */
function lineWaits(y: Yard, j: number, s: number, at: number, wire: Wire): boolean {
  if ((((wire.waysIn[at] ?? 0) & FEEDS) >> s) % 2 === 0) return false;
  const node = nodeAt(wire, sourceAt(y, wire, j, s));
  return node >= 0 && wire.nodeStepped[node] !== wire.phase;
}

/**
 * Once a fast carrier more than one thing hands into has stepped (`Wire.merging`, its tile `j`), the
 * carriers of one tile that hand to it step at once, and those that hand to them, while all they hand
 * to have stepped: what comes along the row behind it reaches it before what its other ways in bring,
 * whichever of them the tick would have stepped first (`comeFirst` then puts them in order). Where
 * its ways do not take turns, not past a belt or tunnel the tick steps before them that has not stepped
 * (`lineWaits`), unless their thing comes a tile or more ahead of that line's first one (`goesBeforeWay`), and at a tunnel's way-in mouth, nor past a carrier of one tile such a line hands to
 * (`lineBehind`): all that comes along that line, and through it from behind, comes first, as at every
 * grade, and those after it step in their own place.
 */
export function drain(y: Yard, j: number, wire: Wire, del: Delivery): void {
  const at = nodeAt(wire, j);
  const singles = ((wire.waysIn[at] ?? 0) & SINGLES) >> 4;
  if (singles === 0) return;
  if ((wire.queue[at] ?? 0) & PAIRED && drainPair(y, j, at, wire, del)) return;
  if (del.takesTurns(y, j)) drainTurns(y, j, at, singles, wire, del);
  else drainInOrder(y, j, at, singles, wire, del);
}

/** One more carrier in the same approach, stopping at a fork in the inputs. */
function previousSingle(y: Yard, i: number, node: number, wire: Wire): number {
  const sources = (wire.waysIn[node] ?? 0) & (SINGLES | FEEDS);
  if (!(sources & SINGLES) || (sources & (sources - 1)) !== 0) return -1;
  return sourceAt(y, wire, i, 31 - Math.clz32(sources >> 4));
}

/** A second item only counts as competition if it can get here this tick.
 * A sorter along the way may send it elsewhere, even on an empty bend. */
function reachesPair(y: Yard, src: number, j: number, distance: number, wire: Wire, del: Delivery): boolean {
  const n = y.item[src] ?? NONE;
  if (n === NONE) return false;
  let i = src;
  for (let d = distance; d >= 0; d -= ACROSS) {
    if (y.grade[i] !== y.grade[j]) return false;
    const k = y.kind[i];
    if (k === SORTER) i = sorterTarget(y, i, n, del);
    else if (k === BELT || k === JOINER) i = ahead(y, i);
    else return false;
    if (i === j) return d === 0;
    if ((wire.nodeHeadroom[nodeAt(wire, i)] ?? -1) < ACROSS) return false;
  }
  return false;
}

/**
 * Two lines turning in from opposite sides. Walking one all the way back
 * before starting the other lets the third item beat the one opposite the
 * first. Offer them in pairs, nearest first, only as far as a thing travels
 * this tick. An empty sorter still passes a thing from behind this tick.
 */
function drainPair(y: Yard, j: number, at: number, wire: Wire, del: Delivery): boolean {
  const l = sourceAt(y, wire, j, 1);
  const r = sourceAt(y, wire, j, 2);
  const left = y.item[l] === NONE ? -1 : (y.prog[l] ?? 0);
  const right = y.item[r] === NONE ? -1 : (y.prog[r] ?? 0);
  const rightFirst = right > left || (left === right && y.turn[j] === 2);
  let a = rightFirst ? r : l;
  let b = rightFirst ? l : r;
  let toA = j;
  let toB = j;
  const speed = CARRY[y.grade[j] ?? 0] ?? 0;
  for (let distance = 0; distance < speed && a >= 0 && b >= 0 && a !== b; distance += ACROSS) {
    const an = nodeAt(wire, a);
    const bn = nodeAt(wire, b);
    if (drained(wire, an) || drained(wire, bn) || !outsStepped(y, a, wire, del) || !outsStepped(y, b, wire, del)) break;
    // Two simultaneous offers form a queue. Only a lone arrival keeps its
    // own pitch through an empty turn.
    if (
      wire.nodeIn[at] !== wire.phase &&
      reachesPair(y, a, j, distance, wire, del) &&
      reachesPair(y, b, j, distance, wire, del)
    ) {
      wire.nodeIn[at] = wire.phase;
    }
    stepJunction(y, a, wire, del);
    stepJunction(y, b, wire, del);
    // A crate can feed several places on the cold start too. Pull one
    // from each before either side gets another place.
    for (let round = 0; round < MAX_PULLS; round++) {
      const first = takesWaiting(y, a, an, wire, del, 1);
      const second = takesWaiting(y, b, bn, wire, del, 1);
      if (first + second === 0) break;
    }
    toA = a;
    toB = b;
    a = previousSingle(y, a, an, wire);
    b = previousSingle(y, b, bn, wire);
  }
  if (toA === j) return false;
  drain(y, toA, wire, del);
  drain(y, toB, wire, del);
  return true;
}

/** `drain` where the ways take turns: in turn, each that hands to `j` now. */
function drainTurns(y: Yard, j: number, at: number, singles: number, wire: Wire, del: Delivery): void {
  const isSplitter = y.kind[j] === SPLITTER;
  const ways = isSplitter ? 4 : 3;
  const turn = firstWay(y, j, isSplitter, del);
  for (let r = 0; r < ways; r++) {
    const s = wayRanked(wire, at, r, true, turn, ways);
    if (s < 0 || ((singles >> s) & 1) === 0) continue;
    const src = sourceAt(y, wire, j, s);
    const node = nodeAt(wire, src);
    if (wire.nodeStepped[node] === wire.phase || !feedsTarget(y, src, y.kind[src] ?? NONE, j, del)) continue;
    if (!outsStepped(y, src, wire, del)) continue;
    stepJunction(y, src, wire, del);
    takesWaiting(y, src, node, wire, del);
    drain(y, src, wire, del);
  }
}

/**
 * `drain` where the ways do not take turns: in the tick's order, not past a belt or tunnel that has not
 * stepped (`lineWaits`) but for a thing a tile or more ahead of its first (`goesBeforeWay`), nor past one
 * that does not step here; at a way-in mouth, not past what a line behind a carrier stepped here brings
 * through it either (`lineBehind`, `goesBeforeLine`).
 */
function drainInOrder(y: Yard, j: number, at: number, singles: number, wire: Wire, del: Delivery): void {
  const isSplitter = y.kind[j] === SPLITTER;
  const ways = isSplitter ? 4 : 3;
  const turn = firstWay(y, j, isSplitter, del);
  const wayIn = isWayIn(y, j);
  let line = -1;
  let behind = -1;
  let skipped = false;
  for (let r = 0; r < ways; r++) {
    const s = wayRanked(wire, at, r, false, turn, ways);
    if (s < 0) continue;
    if (((singles >> s) & 1) === 0) {
      if (!lineWaits(y, j, s, at, wire)) continue;
      if (line >= 0) return;
      line = s;
      continue;
    }
    const src = sourceAt(y, wire, j, s);
    if (!due(y, j, src, wire, del)) {
      skipped = true;
      continue;
    }
    if (line >= 0 && (skipped || !goesBeforeWay(y, j, at, line, src, wire, del))) return;
    if (behind >= 0 && !goesBeforeLine(y, j, at, behind, src, wire, del))
      return wakeSingles(y, j, singles, isSplitter, wire);
    stepBehind(y, src, wire, del);
    if (behind < 0 && wayIn) behind = lineBehind(y, src, wire);
  }
}

/** Whether the carrier of one tile `src` that hands to `j` steps behind it now: not stepped yet, handing to `j`, and all it hands to stepped. */
function due(y: Yard, j: number, src: number, wire: Wire, del: Delivery): boolean {
  if (wire.nodeStepped[nodeAt(wire, src)] === wire.phase) return false;
  return feedsTarget(y, src, y.kind[src] ?? NONE, j, del) && outsStepped(y, src, wire, del);
}

/** Steps the carrier of one tile `src` behind a merge, takes in what waits for it, and steps those behind it (`drain`). */
function stepBehind(y: Yard, src: number, wire: Wire, del: Delivery): void {
  stepJunction(y, src, wire, del);
  takesWaiting(y, src, nodeAt(wire, src), wire, del);
  drain(y, src, wire, del);
}

/** The carrier of one tile `i` where a belt or tunnel playing as one line that hands to it has not stepped yet this tick, else -1. */
function lineBehind(y: Yard, i: number, wire: Wire): number {
  const isSplitter = y.kind[i] === SPLITTER;
  const node = nodeAt(wire, i);
  for (let s = 0; s < (isSplitter ? 4 : 3); s++) if (lineWaits(y, i, s, node, wire)) return i;
  return -1;
}

// ---------- receiving into any carrier ----------

function segRoom(y: Yard, node: number, wire: Wire): boolean {
  if (((wire.segLen[node] ?? 0) & LOOP_BIT) !== 0) return false;
  if (wire.nodeStepped[node] === wire.phase) return (wire.nodeHeadroom[node] ?? -1) >= 0;
  return y.item[wire.segTiles[wire.segStart[node] ?? 0] ?? 0] === NONE;
}

/** Whether a carrier tile `to` (belt segment, tunnel mouth, or single-tile carrier) has room right now. */
export function carrierRoom(y: Yard, to: number, wire: Wire): boolean {
  const node = nodeAt(wire, to);
  if (node < 0) return y.item[to] === NONE;
  if (node < wire.segCount) return segRoom(y, node, wire);
  const stepped = wire.nodeStepped[node] === wire.phase;
  if (SPANS[y.kind[to] ?? NONE] === 1 && (y.span[to] ?? 0) > 0)
    return stepped ? (wire.nodeHeadroom[node] ?? -1) >= 0 : y.item[to] === NONE;
  return y.item[to] === NONE && (!stepped || (wire.nodeHeadroom[node] ?? -1) >= 0);
}

const isFarMouth = (y: Yard, i: number): boolean => SPANS[y.kind[i] ?? NONE] === 1 && (y.span[i] ?? 0) < 0;

/** Keep the item on this tile, or account for its exit if it crosses in this tick. */
function handIntoSingle(
  y: Yard,
  to: number,
  node: number,
  n: number,
  side: number,
  pos: number,
  v: number,
  pull: number,
  wire: Wire,
  del: Delivery,
  depth: number,
): number {
  wire.waiting[to] = 0;
  // A far mouth fed from a side takes turns with its tunnel, as a joiner's ways in do: the turn goes to the next.
  const isFar = isFarMouth(y, to);
  if (isFar) y.turn[to] = farTurnAfter(y, to, side, wire, del);
  else if (del.takesTurns(y, to)) y.turn[to] = turnAfter(y, to, side, wire, del);
  if (node < 0 || wire.nodeStepped[node] !== wire.phase) {
    y.item[to] = n;
    y.prog[to] = 0;
    y.via[to] = 1 + side;
    return 0;
  }
  if (pos >= ACROSS && depth < MAX_DEPTH) {
    if (routeJunction(y, to, n, pos - ACROSS, v, false, wire, del, depth + 1) >= 0) {
      // The next intake can pull again. That cannot undo the place used here.
      const at = pos - ACROSS;
      wire.nodeHeadroom[node] = at;
      if (at < pull) wire.nodePull[node] = at;
      if (isFar) syncTunnelFromFar(y, to, false, at, wire);
      return pos;
    }
  }
  const landed = pos > ACROSS ? ACROSS : pos;
  y.item[to] = n;
  y.prog[to] = landed;
  y.via[to] = 1 + side;
  setNode(wire, node, landed === ACROSS ? blocked(pos - ACROSS) : -1, 0);
  if (isFar) syncTunnelFromFar(y, to, true, landed, wire);
  return landed;
}

/** A finished thing at an outlet on this belt, including one away from the machine's middle. */
function outletReady(y: Yard, to: number, node: number, wire: Wire, del: Delivery): boolean {
  const feeds = (wire.waysIn[node] ?? 0) & FEEDS;
  for (let s = 0; s < 3; s++) {
    if (!((feeds >> s) & 1)) continue;
    const src = sourceAt(y, wire, to, s);
    if (src >= 0 && y.part[src] !== 0 && del.ready(y, src, to)) return true;
  }
  return false;
}

/** Dispatches an arriving item `n` into any carrying tile `to`. */
export function handIntoCarrier(
  y: Yard,
  to: number,
  n: number,
  side: number,
  over: number,
  vFrom: number,
  fromWait: boolean,
  wire: Wire,
  del: Delivery,
  depth: number,
): number {
  const node = nodeAt(wire, to);
  const v = CARRY[y.grade[to] ?? 0] ?? 0;
  const pull = wire.nodePull[node] ?? 0;
  const room = wire.nodeHeadroom[node] ?? 0;
  // A change of speed starts a new clock. A slow fork cannot promise its
  // next output until the next tick. Neither can speed up its supplier.
  const stepped = node >= 0 && wire.nodeStepped[node] === wire.phase;
  const shared = stepped && vFrom === v && (v > ACROSS || ((wire.queue[node] ?? 0) & INDEPENDENT) === 0);
  const follows = shared && room < v && pull > over;
  let packs = fromWait;
  if (stepped && merges(wire, node)) {
    packs = packsIn(y, to, node, side, fromWait, follows && pull - over >= ACROSS && !capped(wire, node), wire, del);
    // A fractional pitch on either belt can strand part of a place on
    // each side of a merge. Close the gap while the outlet is waiting.
    if (!packs && v > ACROSS && pull > over && (v % ACROSS !== 0 || vFrom % ACROSS !== 0) && y.kind[to] === BELT)
      packs = outletReady(y, to, node, wire, del);
  } else if (follows && v <= ACROSS) {
    // At a fractional pitch, e.g. 9 units per tick on a 24-unit tile,
    // a moving arrival may need the remainder of the preceding place.
    packs ||= ACROSS % v !== 0;
  }
  // A segment takes its turn on its first tile just as a single belt does.
  if (node < wire.segCount && (wire.queue[node] ?? 0) & OPPOSED) y.turn[to] = turnAfter(y, to, side, wire, del);
  const pos = arrivalPos(over, vFrom, v, packs, pull, room);
  let at: number;
  if (node >= 0 && node < wire.segCount) at = handIntoSegment(y, node, n, side, pos, v, pull, wire, del, depth);
  else if (SPANS[y.kind[to] ?? NONE] === 1 && (y.span[to] ?? 0) > 0)
    at = handIntoTunnelIn(y, to, node, n, side, pos, v, pull, wire, del, depth);
  else at = handIntoSingle(y, to, node, n, side, pos, v, pull, wire, del, depth);
  return shared ? at : over;
}

// ---------- readiness for turn-taking junctions ----------

function segHasReady(y: Yard, node: number, v: number, wire: Wire): boolean {
  const start = wire.segStart[node] ?? 0;
  const len = (wire.segLen[node] ?? 0) & LEN_MASK;
  const end = len * ACROSS;
  const look = Math.ceil(v / ACROSS) + 1;
  const fromK = len > look ? len - look : 0;
  for (let idx = len - 1; idx >= fromK; idx--) {
    const t = wire.segTiles[start + idx] ?? 0;
    if (y.item[t] !== NONE && idx * ACROSS + (y.prog[t] ?? 0) + v >= end) return true;
  }
  return false;
}

function tunnelHasReady(y: Yard, far: number, v: number): boolean {
  if (y.item[far] !== NONE && (y.prog[far] ?? 0) + v >= ACROSS) return true;
  const wayInTile = otherMouth(y, far);
  const span = wayInTile >= 0 ? (y.span[wayInTile] ?? 0) : 0;
  const tRow = wayInTile >= 0 ? tunnelOf(y, wayInTile) : -1;
  if (wayInTile < 0 || span <= 0 || tRow < 0) return false;
  const at = tRow * SPAN_MOST;
  const end = (span + 2) * ACROSS;
  for (let idx = span; idx >= 0; idx--) {
    if (tunnelItem(y, wayInTile, far, at, span, idx) === NONE) continue;
    if (idx * ACROSS + tunnelProg(y, wayInTile, far, at, span, idx) + v >= end) return true;
  }
  return false;
}

/**
 * Whether a carrying tile `i` has an item ready for `to` during this tick (whether or not `i` has
 * stepped yet), in a yard where nothing merges fast without a check only a merge needs
 * (`readyMerging` else).
 */
export function readyCarrier(y: Yard, i: number, to: number, wire: Wire, del: Delivery): boolean {
  if (wire.waysIn.length !== 0) return readyMerging(y, i, to, wire, del);
  if (!feedsTarget(y, i, y.kind[i] ?? NONE, to, del)) return false;
  const node = nodeAt(wire, i);
  if (node < 0 || wire.nodeStepped[node] === wire.phase) return y.item[i] !== NONE && (y.prog[i] ?? 0) >= ACROSS;
  return readyInTick(y, i, node, wire);
}

/**
 * `readyCarrier` in a yard where something merges fast. For a `to` faster than a tile a tick, which
 * has room for more than one thing a tick, a belt or tunnel has one only where it has waited at the
 * edge: held there since `i` stepped, or since the tick before (what comes later in the tick,
 * `comeFirst` brings in in order). A carrier of one tile hands its own as it steps, in turn (`drain`),
 * as at every grade.
 */
function readyMerging(y: Yard, i: number, to: number, wire: Wire, del: Delivery): boolean {
  if (!feedsTarget(y, i, y.kind[i] ?? NONE, to, del)) return false;
  const node = nodeAt(wire, i);
  if (node >= 0 && y.item[i] === NONE && fastSingleTo(y, i, to, wire)) return bringsThrough(y, to, i, wire, del);
  if (node >= 0 && node < wire.segCount && edgeOnly(i, to, wire) && lineBringsThrough(y, to, i, wire, del)) return true;
  if (node < 0 || wire.nodeStepped[node] === wire.phase || edgeOnly(i, to, wire))
    return y.item[i] !== NONE && (y.prog[i] ?? 0) >= ACROSS;
  return readyInTick(y, i, node, wire);
}

/** Whether `i` is a carrier of one tile handing to a fast `to`, in a yard where something merges fast: an empty one may pass a thing on yet (`bringsThrough`). */
const fastSingleTo = (y: Yard, i: number, to: number, wire: Wire): boolean =>
  wire.waysIn.length !== 0 && (CARRY[y.grade[to] ?? 0] ?? 0) > ACROSS && isSingle(i, wire);

/** Whether only a thing waiting at its edge counts as ready, from the belt or tunnel `i`, for a fast `to` in a yard where something merges fast (`readyCarrier`). */
const edgeOnly = (i: number, to: number, wire: Wire): boolean => merges(wire, nodeAt(wire, to)) && !isSingle(i, wire);

/** Whether a carrying tile `i` (its node), not stepped yet, brings an item to its edge this tick. */
function readyInTick(y: Yard, i: number, node: number, wire: Wire): boolean {
  const v = CARRY[y.grade[i] ?? 0] ?? 0;
  if (node < wire.segCount) return segHasReady(y, node, v, wire);
  if (SPANS[y.kind[i] ?? NONE] === 1 && (y.span[i] ?? 0) < 0) return tunnelHasReady(y, i, v);
  return y.item[i] !== NONE && (y.prog[i] ?? 0) + v >= ACROSS;
}
