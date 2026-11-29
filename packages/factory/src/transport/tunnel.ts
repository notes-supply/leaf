/**
 * Unified 1D underground tunnel transport line (`wayIn + under[0..span-1] + farMouth`).
 * Strictly zero-allocation on the hot path.
 */
import { ACROSS, CARRY, NONE, SPAN_MOST } from "../tables.ts";
import { ahead, farMouth, otherMouth } from "../tiles.ts";
import { tunnelOf, type Wire, type Yard } from "../yard.ts";
import { clampedProg, clampedSlot, itemWant, setLineHeadroom, tryPassThrough, updateTailAfterPlace } from "./line.ts";
import { arrivalPos, clearTunnelSlot, type Delivery, setTunnelSlot, tunnelItem, tunnelProg } from "./shared.ts";

function updateFarHeadroom(
  y: Yard,
  far: number,
  farNode: number,
  exited: boolean,
  farExitLimit: number,
  len: number,
  v: number,
  wire: Wire,
): void {
  if (farNode < 0) return;
  if (y.item[far] !== NONE) {
    wire.nodeHeadroom[farNode] = -1;
    wire.nodePull[farNode] = 0;
  } else if (exited) {
    const rem = farExitLimit - (len - 1) * ACROSS;
    wire.nodeHeadroom[farNode] = rem >= 0 ? rem : 0;
    wire.nodePull[farNode] = rem > 0 ? (rem < v ? rem : v - 1) : 0;
  } else {
    wire.nodeHeadroom[farNode] = ACROSS + v;
    wire.nodePull[farNode] = v > ACROSS ? v - ACROSS : 0;
  }
}

function tryExitTunnel(
  y: Yard,
  wayInTile: number,
  far: number,
  at: number,
  span: number,
  k: number,
  n: number,
  p: number,
  out: number,
  side: number,
  over: number,
  v: number,
  wire: Wire,
  del: Delivery,
): boolean {
  if (!del.accepts(y, out, n, side, wire)) return false;
  clearTunnelSlot(y, wayInTile, far, at, span, k);
  del.hand(y, out, n, side, over, v, p === ACROSS, wire, 0);
  return true;
}

function moveTunnelItem(
  y: Yard,
  wayInTile: number,
  far: number,
  at: number,
  span: number,
  len: number,
  k: number,
  n: number,
  p: number,
  want: number,
  end: number,
  blockedK: number,
): number {
  const destK = clampedSlot(want, end, len, blockedK);
  const destProg = clampedProg(want, end, len, blockedK);
  if (destK !== k) {
    clearTunnelSlot(y, wayInTile, far, at, span, k);
    setTunnelSlot(y, wayInTile, far, at, span, destK, n, destProg, destK === len - 1 ? 0 : -1);
  } else if (destProg !== p) {
    setTunnelSlot(y, wayInTile, far, at, span, destK, n, destProg, -1);
  }
  return destK;
}

function finishTunnel(
  y: Yard,
  wayInTile: number,
  far: number,
  tRow: number,
  out: number,
  len: number,
  v: number,
  hadIn: boolean,
  hadFar: boolean,
  exited: boolean,
  hadAny: boolean,
  blockedK: number,
  limit: number,
  farExitLimit: number,
  moved: boolean,
  headRefused: boolean,
  wire: Wire,
  waiting: Uint8Array,
  del: Delivery,
): void {
  const inNode = wire.nodeOf[wayInTile] ?? -1;
  const farNode = wire.nodeOf[far] ?? -1;
  wire.tunnelBlocked[tRow] = blockedK;
  if (inNode >= 0) setLineHeadroom(wire, inNode, hadAny, blockedK, hadIn, len * ACROSS, v, limit);
  updateFarHeadroom(y, far, farNode, exited, farExitLimit, len, v, wire);
  if (hadIn && inNode >= 0 && (wire.nodeHeadroom[inNode] ?? -1) >= 0) del.roomBeside(y, wayInTile, waiting);
  if (hadFar && y.item[far] === NONE) del.roomBeside(y, far, waiting);
  if (blockedK === 0 && y.item[far] !== NONE && !moved && headRefused && !del.takesTurns(y, out)) waiting[far] = 1;
}

function stepTunnelChain(
  y: Yard,
  wayInTile: number,
  far: number,
  tRow: number,
  span: number,
  wire: Wire,
  waiting: Uint8Array,
  del: Delivery,
): void {
  const at = tRow * SPAN_MOST;
  const len = span + 2;
  const v = CARRY[y.grade[far] ?? 0] ?? 0;
  const out = ahead(y, far);
  const side = ((y.dir[far] ?? 0) + 2) & 3;
  const end = len * ACROSS;
  const hadIn = y.item[wayInTile] !== NONE;
  const hadFar = y.item[far] !== NONE;

  let limit = end + v;
  let blockedK = len;
  let hadAny = false;
  let exited = false;
  let moved = false;
  let headRefused = false;
  let farExitLimit = end + v;

  for (let k = len - 1; k >= 0; k--) {
    const n = tunnelItem(y, wayInTile, far, at, span, k);
    if (n === NONE) continue;
    hadAny = true;
    const p = tunnelProg(y, wayInTile, far, at, span, k);
    let want = itemWant(k, p, v, limit);
    if (want >= end) {
      if (tryExitTunnel(y, wayInTile, far, at, span, k, n, p, out, side, want - end, v, wire, del)) {
        limit = want - ACROSS;
        farExitLimit = limit;
        exited = true;
        moved = true;
        continue;
      }
      headRefused = true;
      want = end;
    }
    const destK = moveTunnelItem(y, wayInTile, far, at, span, len, k, n, p, want, end, blockedK);
    const destProg = tunnelProg(y, wayInTile, far, at, span, destK);
    if (destK !== k || destProg !== p) moved = true;
    blockedK = destK;
    limit = destK * ACROSS + destProg - ACROSS;
  }

  finishTunnel(
    y,
    wayInTile,
    far,
    tRow,
    out,
    len,
    v,
    hadIn,
    hadFar,
    exited,
    hadAny,
    blockedK,
    limit,
    farExitLimit,
    moved,
    headRefused,
    wire,
    waiting,
    del,
  );
}

function lockTunnelNode(wire: Wire, node: number): void {
  if (node < 0) return;
  wire.nodeStepped[node] = wire.phase;
  wire.nodeHeadroom[node] = -1;
  wire.nodePull[node] = 0;
}

/** Advances an entire tunnel (`wayIn + under[0..span-1] + farMouth`) as one 1D transport line from `far`. */
export function stepTunnel(y: Yard, far: number, wire: Wire, waiting: Uint8Array, del: Delivery): void {
  const wayInTile = otherMouth(y, far);
  if (wayInTile < 0) return;
  const span = y.span[wayInTile] ?? 0;
  const tRow = tunnelOf(y, wayInTile);
  if (span <= 0 || tRow < 0) return;
  wire.tunnelBlocked[tRow] = 0;
  lockTunnelNode(wire, wire.nodeOf[wayInTile] ?? -1);
  lockTunnelNode(wire, wire.nodeOf[far] ?? -1);
  stepTunnelChain(y, wayInTile, far, tRow, span, wire, waiting, del);
}

function placeInTunnel(
  y: Yard,
  wayInTile: number,
  far: number,
  node: number,
  tRow: number,
  span: number,
  n: number,
  side: number,
  pos: number,
  pull: number,
  wire: Wire,
): void {
  const len = span + 2;
  const end = len * ACROSS;
  const blockedK = wire.tunnelBlocked[tRow] ?? len;
  const destK = clampedSlot(pos, end, len, blockedK);
  const destProg = clampedProg(pos, end, len, blockedK);
  const viaVal = destK === 0 ? 1 + side : destK === len - 1 ? 0 : -1;
  setTunnelSlot(y, wayInTile, far, tRow * SPAN_MOST, span, destK, n, destProg, viaVal);
  if (destK === len - 1) {
    const farNode = wire.nodeOf[far] ?? -1;
    if (farNode >= 0) {
      wire.nodeHeadroom[farNode] = -1;
      wire.nodePull[farNode] = 0;
    }
  }
  wire.tunnelBlocked[tRow] = destK;
  updateTailAfterPlace(wire, node, destK, destProg, pull);
}

function clampHeadroom(wire: Wire, node: number, lim: number): void {
  if (node < 0) return;
  if (lim < (wire.nodeHeadroom[node] ?? 0)) wire.nodeHeadroom[node] = lim;
  if (lim < (wire.nodePull[node] ?? 0)) wire.nodePull[node] = lim > 0 ? lim : 0;
}

/** Keeps a tunnel's entrance occupancy and headroom in sync when a side feed lands on or passes through `far`. */
export function syncTunnelFromFar(y: Yard, far: number, kept: boolean, pos: number, wire: Wire): void {
  const wayInTile = otherMouth(y, far);
  if (wayInTile < 0) return;
  const span = y.span[wayInTile] ?? 0;
  const tRow = tunnelOf(y, wayInTile);
  if (span <= 0 || tRow < 0) return;
  const len = span + 2;
  if (kept && (wire.tunnelBlocked[tRow] ?? len) > len - 1) wire.tunnelBlocked[tRow] = len - 1;
  const inNode = wire.nodeOf[wayInTile] ?? -1;
  if (inNode < 0 || wire.nodeStepped[inNode] !== wire.phase) return;
  clampHeadroom(wire, inNode, (len - 1) * ACROSS + pos - (kept ? ACROSS : 0));
}

/** Hands item `n` into a tunnel's `wayIn` mouth (or passes through to `ahead(far)`). */
export function handIntoTunnelIn(
  y: Yard,
  wayInTile: number,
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
  const far = farMouth(y, wayInTile);
  if (far >= 0) wire.waiting[far] = 0;
  const span = y.span[wayInTile] ?? 0;
  const tRow = tunnelOf(y, wayInTile);
  if (far < 0 || span <= 0 || tRow < 0 || wire.nodeStepped[node] !== wire.phase) {
    y.item[wayInTile] = n;
    y.prog[wayInTile] = 0;
    y.via[wayInTile] = 1 + side;
    return;
  }
  const v = CARRY[y.grade[wayInTile] ?? 0] ?? 0;
  const end = (span + 2) * ACROSS;
  const pull = wire.nodePull[node] ?? 0;
  const rawPos = arrivalPos(over, vFrom, v, fromWait, pull, wire.nodeHeadroom[node] ?? 0);
  if (tryPassThrough(y, far, node, n, rawPos, end, v, pull, wire, del, depth)) {
    clampHeadroom(wire, wire.nodeOf[far] ?? -1, rawPos - end);
    return;
  }
  placeInTunnel(y, wayInTile, far, node, tRow, span, n, side, rawPos > end ? end : rawPos, pull, wire);
}
