/**
 * Single-tile carriers, junctions (`SPLITTER`, `JOINER`, `SORTER`, 1-tile `BELT`), carrier room
 * queries, readiness checks, and fair high-speed merge pulling (`pullMerges`). Zero-allocation.
 */
import { sortWay } from "../kinds/sorter.ts";
import { toward } from "../land.ts";
import {
  ACROSS,
  CARRIES,
  CARRY,
  CRATE,
  HOLDS,
  ITEM_COUNT,
  NONE,
  SORTER,
  SPAN_MOST,
  SPANS,
  SPLITTER,
} from "../tables.ts";
import { ahead, farDir, farInDir, farInTile, farOut, otherMouth, WAY_TURN, wayIn } from "../tiles.ts";
import { holderOf, take, tunnelOf, type Wire, type Yard } from "../yard.ts";
import { handIntoSegment } from "./line.ts";
import {
  arrivalPos,
  clearTunnelSlot,
  type Delivery,
  LEN_MASK,
  LOOP_BIT,
  MAX_DEPTH,
  tunnelItem,
  tunnelProg,
} from "./shared.ts";
import { farOnTurn, farTurnAfter, handIntoTunnelIn, syncTunnelFromFar } from "./tunnel.ts";

const nodeAt = (wire: Wire, i: number): number => (wire.nodeOf.length > 0 ? (wire.nodeOf[i] ?? -1) : -1);

function setNode(wire: Wire, node: number, headroom: number, pull: number): void {
  if (node < 0) return;
  wire.nodeHeadroom[node] = headroom;
  wire.nodePull[node] = pull;
}

// ---------- single-tile carriers & junctions ----------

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
): boolean {
  const closed = (y.shut[i] ?? 0) | (y.ins[i] ?? 0);
  const land = y.land;
  const first = (y.first[i] ?? 0) - 1;
  if (first >= 0 && ((closed >> first) & 1) === 0) {
    const outDir = (d + (WAY_TURN[first] ?? 0)) & 3;
    const to = toward(land, i, outDir);
    const side = (outDir + 2) & 3;
    if (del.accepts(y, to, n, side, wire)) {
      del.hand(y, to, n, side, over, v, fromWait, wire, depth);
      return true;
    }
  }
  const turn = (y.turn[i] ?? 0) & 3;
  for (let w = 0; w < 3; w++) {
    const way = (w + turn) % 3;
    if (way === first || ((closed >> way) & 1) !== 0) continue;
    const outDir = (d + (WAY_TURN[way] ?? 0)) & 3;
    const to = toward(land, i, outDir);
    const side = (outDir + 2) & 3;
    if (!del.accepts(y, to, n, side, wire)) continue;
    y.turn[i] = ((y.turn[i] ?? 0) & ~3) | ((way + 1) % 3);
    del.hand(y, to, n, side, over, v, fromWait, wire, depth);
    return true;
  }
  return false;
}

/** Routes item `n` out of a single-tile carrier (`SPLITTER`, `SORTER`, `JOINER`, 1-tile `BELT`, or sideloaded `farMouth`). */
function routeJunction(
  y: Yard,
  i: number,
  n: number,
  over: number,
  v: number,
  fromWait: boolean,
  wire: Wire,
  del: Delivery,
  depth: number,
): boolean {
  const k = y.kind[i] ?? NONE;
  const d = y.dir[i] ?? 0;
  if (k === SPLITTER) return routeSplitter(y, i, d, n, over, v, fromWait, wire, del, depth);
  if (k === SORTER) {
    const way = n === y.set[i] ? sortWay(y, i) : 0;
    const outDir = (d + (WAY_TURN[way] ?? 0)) & 3;
    const to = toward(y.land, i, outDir);
    const side = (outDir + 2) & 3;
    if (!del.accepts(y, to, n, side, wire)) return false;
    del.hand(y, to, n, side, over, v, fromWait, wire, depth);
    return true;
  }
  const outDir = SPANS[k] === 1 && (y.span[i] ?? 0) < 0 ? farDir(y, i) : d;
  const to = toward(y.land, i, outDir);
  const side = (outDir + 2) & 3;
  if (!del.accepts(y, to, n, side, wire)) return false;
  del.hand(y, to, n, side, over, v, fromWait, wire, depth);
  return true;
}

function markJunctionWait(y: Yard, i: number, n: number, wire: Wire, del: Delivery): void {
  const k = y.kind[i] ?? NONE;
  if (k === SPLITTER) {
    for (let way = 0; way < 3; way++) if (del.takesTurns(y, del.wayOut(y, i, way))) return;
    wire.waiting[i] = 1;
  } else if (k === SORTER) {
    const way = n === y.set[i] ? sortWay(y, i) : 0;
    if (!del.takesTurns(y, del.wayOut(y, i, way))) wire.waiting[i] = 1;
  } else if (!del.takesTurns(y, ahead(y, i))) {
    wire.waiting[i] = 1;
  }
}

/** Advances a single-tile carrier (`SPLITTER`, `JOINER`, `SORTER`, or 1-tile `BELT`) in `handOn`. */
export function stepJunction(y: Yard, i: number, wire: Wire, del: Delivery): void {
  const node = nodeAt(wire, i);
  const v = CARRY[y.grade[i] ?? 0] ?? 0;
  if (node >= 0) wire.nodeStepped[node] = wire.phase;
  setNode(wire, node, -1, 0);
  const n = y.item[i] ?? NONE;
  if (n === NONE) {
    setNode(wire, node, ACROSS + v, v > ACROSS ? v - ACROSS : 0);
    return;
  }
  const p = y.prog[i] ?? 0;
  const wasWait = p === ACROSS;
  const next = p + (wasWait ? (v > ACROSS ? v - ACROSS : 0) : v);
  if (next < ACROSS) {
    y.prog[i] = next;
    setNode(wire, node, -1, 0);
    return;
  }
  const over = next - ACROSS;
  if (routeJunction(y, i, n, over, v, wasWait, wire, del, 0)) {
    y.item[i] = NONE;
    y.prog[i] = 0;
    y.via[i] = 0;
    del.roomBeside(y, i, wire.waiting);
    setNode(wire, node, over, over < v ? over : v - 1);
    return;
  }
  y.prog[i] = ACROSS;
  setNode(wire, node, -1, 0);
  markJunctionWait(y, i, n, wire, del);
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

function passThroughSingle(
  y: Yard,
  to: number,
  node: number,
  n: number,
  over2: number,
  v: number,
  pull: number,
  isFar: boolean,
  wire: Wire,
  del: Delivery,
  depth: number,
): boolean {
  if (!routeJunction(y, to, n, over2, v, false, wire, del, depth + 1)) return false;
  wire.nodeHeadroom[node] = over2;
  if (over2 < pull) wire.nodePull[node] = over2 > 0 ? over2 : 0;
  if (isFar) syncTunnelFromFar(y, to, false, over2, wire);
  return true;
}

/** Hands item `n` into a single-tile carrier (`SPLITTER`, `JOINER`, `SORTER`, 1-tile `BELT`, or sideloaded `farMouth`). */
function handIntoSingle(
  y: Yard,
  to: number,
  node: number,
  n: number,
  side: number,
  over: number,
  vFrom: number,
  fromWait: boolean,
  wire: Wire,
  del: Delivery,
  depth: number,
): void {
  wire.waiting[to] = 0;
  // A far mouth fed from a side takes turns with its tunnel, as a joiner's ways in do: the turn goes to the next.
  if (isFarMouth(y, to)) y.turn[to] = farTurnAfter(y, to, side);
  if (node < 0 || wire.nodeStepped[node] !== wire.phase) {
    y.item[to] = n;
    y.prog[to] = 0;
    y.via[to] = 1 + side;
    return;
  }
  const v = CARRY[y.grade[to] ?? 0] ?? 0;
  const pull = wire.nodePull[node] ?? 0;
  let pos = arrivalPos(over, vFrom, v, fromWait, pull, wire.nodeHeadroom[node] ?? 0);
  const isFar = isFarMouth(y, to);
  if (pos >= ACROSS && depth < MAX_DEPTH) {
    if (passThroughSingle(y, to, node, n, pos - ACROSS, v, pull, isFar, wire, del, depth)) return;
    pos = ACROSS;
  }
  const landed = pos > ACROSS ? ACROSS : pos;
  y.item[to] = n;
  y.prog[to] = landed;
  y.via[to] = 1 + side;
  setNode(wire, node, -1, 0);
  if (isFar) syncTunnelFromFar(y, to, true, landed, wire);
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
): void {
  const node = nodeAt(wire, to);
  if (node >= 0 && node < wire.segCount) {
    handIntoSegment(y, node, n, side, over, vFrom, fromWait, wire, del, depth);
    return;
  }
  if (SPANS[y.kind[to] ?? NONE] === 1 && (y.span[to] ?? 0) > 0) {
    handIntoTunnelIn(y, to, node, n, side, over, vFrom, fromWait, wire, del, depth);
    return;
  }
  handIntoSingle(y, to, node, n, side, over, vFrom, fromWait, wire, del, depth);
}

// ---------- readiness for turn-taking junctions ----------

function feedsTarget(y: Yard, i: number, k: number, to: number, del: Delivery): boolean {
  if (k === SPLITTER) return del.wayOut(y, i, 0) === to || del.wayOut(y, i, 1) === to || del.wayOut(y, i, 2) === to;
  if (k === SORTER) {
    const n = y.item[i] ?? NONE;
    if (n === NONE) return false;
    return del.wayOut(y, i, n === y.set[i] ? sortWay(y, i) : 0) === to;
  }
  if (SPANS[k] === 1) return (y.span[i] ?? 0) < 0 && farOut(y, i) === to;
  return ahead(y, i) === to;
}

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

/** Whether a carrying tile `i` has an item ready for `to` during this tick (whether or not `i` has stepped yet). */
export function readyCarrier(y: Yard, i: number, to: number, wire: Wire, del: Delivery): boolean {
  const k = y.kind[i] ?? NONE;
  if (!feedsTarget(y, i, k, to, del)) return false;
  const node = nodeAt(wire, i);
  if (node < 0 || wire.nodeStepped[node] === wire.phase) return y.item[i] !== NONE && (y.prog[i] ?? 0) >= ACROSS;
  const v = CARRY[y.grade[i] ?? 0] ?? 0;
  if (node < wire.segCount) return segHasReady(y, node, v, wire);
  if (SPANS[k] === 1 && (y.span[i] ?? 0) < 0) return tunnelHasReady(y, i, v);
  return y.item[i] !== NONE && (y.prog[i] ?? 0) + v >= ACROSS;
}

// ---------- fast multi-input merge pull ----------

function takeSegTile(
  y: Yard,
  head: number,
  t: number,
  idx: number,
  dst: number,
  side: number,
  n: number,
  v: number,
  wire: Wire,
  del: Delivery,
): boolean {
  if ((y.prog[t] ?? 0) < ACROSS || !del.accepts(y, dst, n, side, wire)) return false;
  y.item[t] = NONE;
  y.prog[t] = 0;
  y.via[t] = 0;
  del.hand(y, dst, n, side, 0, v, true, wire, 0);
  wire.waiting[head] = 0;
  if (idx === 0) del.roomBeside(y, t, wire.waiting);
  return true;
}

function pullFromSegment(
  y: Yard,
  src: number,
  node: number,
  dst: number,
  side: number,
  wire: Wire,
  del: Delivery,
): boolean {
  const start = wire.segStart[node] ?? 0;
  const len = (wire.segLen[node] ?? 0) & LEN_MASK;
  const tiles = wire.segTiles;
  const head = tiles[start + len - 1] ?? 0;
  if (head !== src || ahead(y, head) !== dst) return false;
  const v = CARRY[y.grade[head] ?? 0] ?? 0;
  const lim = Math.min(len, Math.max(1, Math.floor(v / ACROSS)));
  for (let d = 0; d < lim; d++) {
    const idx = len - 1 - d;
    const t = tiles[start + idx] ?? 0;
    const n = y.item[t] ?? NONE;
    if (n !== NONE) return takeSegTile(y, head, t, idx, dst, side, n, v, wire, del);
  }
  return false;
}

function takeTunnelSlot(
  y: Yard,
  wayInTile: number,
  src: number,
  at: number,
  span: number,
  idx: number,
  dst: number,
  side: number,
  n: number,
  v: number,
  turns: boolean,
  wire: Wire,
  del: Delivery,
): boolean {
  if (tunnelProg(y, wayInTile, src, at, span, idx) < ACROSS || !del.accepts(y, dst, n, side, wire)) return false;
  clearTunnelSlot(y, wayInTile, src, at, span, idx);
  del.hand(y, dst, n, side, 0, v, true, wire, 0);
  wire.waiting[src] = 0;
  if (turns) del.roomBeside(y, src, wire.waiting);
  if (idx === 0) del.roomBeside(y, wayInTile, wire.waiting);
  return true;
}

function pullFromTunnel(y: Yard, src: number, dst: number, side: number, wire: Wire, del: Delivery): boolean {
  if ((y.span[src] ?? 0) >= 0 || farOut(y, src) !== dst) return false;
  const wayInTile = otherMouth(y, src);
  const span = wayInTile >= 0 ? (y.span[wayInTile] ?? 0) : 0;
  const tRow = wayInTile >= 0 ? tunnelOf(y, wayInTile) : -1;
  if (span <= 0 || tRow < 0) return false;
  const turns = wire.tunnelTurns[tRow] === 1;
  const v = CARRY[y.grade[src] ?? 0] ?? 0;
  const at = tRow * SPAN_MOST;
  const total = span + 2;
  // When a far mouth takes turns with its sides, it is a single-tile merge: never reach past it underground.
  const lim = turns ? 1 : Math.min(total, Math.max(1, Math.floor(v / ACROSS)));
  for (let d = 0; d < lim; d++) {
    const idx = total - 1 - d;
    const n = tunnelItem(y, wayInTile, src, at, span, idx);
    if (n !== NONE) return takeTunnelSlot(y, wayInTile, src, at, span, idx, dst, side, n, v, turns, wire, del);
  }
  return false;
}

function pullFromSingle(
  y: Yard,
  src: number,
  k: number,
  dst: number,
  side: number,
  wire: Wire,
  del: Delivery,
): boolean {
  const n = y.item[src] ?? NONE;
  if (n === NONE || (y.prog[src] ?? 0) < ACROSS || !feedsTarget(y, src, k, dst, del)) return false;
  if (!del.accepts(y, dst, n, side, wire)) return false;
  y.item[src] = NONE;
  y.prog[src] = 0;
  y.via[src] = 0;
  del.hand(y, dst, n, side, 0, CARRY[y.grade[src] ?? 0] ?? 0, true, wire, 0);
  del.roomBeside(y, src, wire.waiting);
  return true;
}

function mostHeldIn(y: Yard, r: number): number {
  const stock = y.holders.stock;
  let best: number = NONE;
  let bestCount = 0;
  for (let item = 0; item < ITEM_COUNT; item++) {
    const has = stock[r * ITEM_COUNT + item] ?? 0;
    if (has > bestCount) {
      best = item;
      bestCount = has;
    }
  }
  return best;
}

function pullFromHolder(
  y: Yard,
  src: number,
  k: number,
  dst: number,
  side: number,
  wire: Wire,
  del: Delivery,
): boolean {
  if (ahead(y, src) !== dst) return false;
  const h = y.holders;
  const r = holderOf(y, src);
  if (h.open[r] === 0) return false;
  const out = h.out[r] ?? NONE;
  const fromStock = out === NONE && k === CRATE && (h.count[r] ?? 0) > 0;
  const n = fromStock ? mostHeldIn(y, r) : out;
  if (n === NONE || !del.accepts(y, dst, n, side, wire)) return false;
  if (fromStock) take(h, r, n);
  else if ((h.more[r] ?? 0) > 0) h.more[r] = (h.more[r] ?? 1) - 1;
  else h.out[r] = NONE;
  del.hand(y, dst, n, side, 0, ACROSS, true, wire, 0);
  del.roomBeside(y, src, wire.waiting);
  return true;
}

/** Pulls one waiting item (`prog === ACROSS` or holder output) from feeder `src` into fast turn-taking junction `dst`. */
function pullOneWaiting(y: Yard, src: number, dst: number, side: number, wire: Wire, del: Delivery): boolean {
  if (src < 0) return false;
  const k = y.kind[src] ?? NONE;
  if (k === NONE) return false;
  const node = nodeAt(wire, src);
  if (node >= 0 && node < wire.segCount) return pullFromSegment(y, src, node, dst, side, wire, del);
  if (SPANS[k] === 1) return pullFromTunnel(y, src, dst, side, wire, del);
  if (CARRIES[k] === 1) return pullFromSingle(y, src, k, dst, side, wire, del);
  return HOLDS[k] === 1 ? pullFromHolder(y, src, k, dst, side, wire, del) : false;
}

function mergeSource(y: Yard, j: number, s: number, isSplitter: boolean): number {
  if (!isSplitter) return (y.span[j] ?? 0) < 0 ? farInTile(y, j, s) : wayIn(y, j, s);
  if (s === 0) return wayIn(y, j, 0);
  const way = s - 1;
  return (((y.ins[j] ?? 0) >> way) & 1) === 1 ? toward(y.land, j, (y.dir[j] ?? 0) + (WAY_TURN[way] ?? 0)) : -1;
}

function mergeSide(y: Yard, j: number, s: number, isSplitter: boolean): number {
  const d = y.dir[j] ?? 0;
  if (!isSplitter)
    return (y.span[j] ?? 0) < 0 ? farInDir(y, j, s) : s === 0 ? (d + 2) & 3 : s === 1 ? (d + 3) & 3 : (d + 1) & 3;
  return s === 0 ? (d + 2) & 3 : (d + (WAY_TURN[s - 1] ?? 0)) & 3;
}

/**
 * Pulls the first thing waiting in a tunnel behind its far mouth `far` (as many tiles back as the far
 * mouth carries in a tick, as a joiner pulls from a belt) into the far mouth, on the tunnel's turn (its
 * way in 0): the far mouth takes it as handed from behind.
 */
function pullFromOwnTunnel(y: Yard, far: number, wire: Wire, del: Delivery): boolean {
  const wayInTile = otherMouth(y, far);
  const span = wayInTile >= 0 ? (y.span[wayInTile] ?? 0) : 0;
  const tRow = wayInTile >= 0 ? tunnelOf(y, wayInTile) : -1;
  if (span <= 0 || tRow < 0) return false;
  const at = tRow * SPAN_MOST;
  const v = CARRY[y.grade[far] ?? 0] ?? 0;
  const lim = Math.min(span + 1, Math.max(1, Math.floor(v / ACROSS)));
  for (let d = 0; d < lim; d++) {
    const idx = span - d;
    const n = tunnelItem(y, wayInTile, far, at, span, idx);
    if (n === NONE) continue;
    if (tunnelProg(y, wayInTile, far, at, span, idx) < ACROSS) return false;
    if (!carrierRoom(y, far, wire) || !farOnTurn(y, far, 0, wire, del)) return false;
    clearTunnelSlot(y, wayInTile, far, at, span, idx);
    del.hand(y, far, n, ((y.dir[far] ?? 0) + 2) & 3, 0, v, true, wire, 0);
    if (idx === 0) del.roomBeside(y, wayInTile, wire.waiting);
    return true;
  }
  return false;
}

function pullMergeOnce(y: Yard, j: number, isSplitter: boolean, ways: number, wire: Wire, del: Delivery): boolean {
  const turn = isSplitter ? (y.turn[j] ?? 0) >> 2 : (y.turn[j] ?? 0);
  const far = !isSplitter && (y.span[j] ?? 0) < 0;
  for (let w = 0; w < ways; w++) {
    const s = (turn + w) % ways;
    if (far && s === 0) {
      if (pullFromOwnTunnel(y, j, wire, del)) return true;
      continue;
    }
    const src = mergeSource(y, j, s, isSplitter);
    if (src >= 0 && pullOneWaiting(y, src, j, mergeSide(y, j, s, isSplitter), wire, del)) return true;
  }
  return false;
}

/** Fairly pulls remaining ready items into fast (`v > ACROSS`) joiners, splitters with ways in and far mouths with wide mouths. */
export function pullMerges(y: Yard, wire: Wire, del: Delivery): void {
  const merges = wire.merges;
  for (let m = 0; m < merges.length; m++) {
    const j = merges[m] ?? 0;
    const node = wire.nodeOf[j] ?? -1;
    if (node < 0) continue;
    const isSplitter = y.kind[j] === SPLITTER;
    const ways = isSplitter ? 4 : 3;
    for (let pulled = 0; pulled < 8 && y.item[j] === NONE && (wire.nodeHeadroom[node] ?? -1) >= 0; pulled++)
      if (!pullMergeOnce(y, j, isSplitter, ways, wire, del)) break;
  }
}
