/**
 * 1D transport-line stepping and hand-in for multi-tile belt segments and closed belt loops, plus
 * shared line headroom/clamping helpers reused by `tunnel.ts`. Strictly zero-allocation.
 */
import { toward } from "../land.ts";
import { ACROSS, CARRY, NONE } from "../tables.ts";
import { ahead } from "../tiles.ts";
import type { TileList, Wire, Yard } from "../yard.ts";
import { arrivalPos, capHeadroom, type Delivery, LEN_MASK, LOOP_BIT, MAX_DEPTH, pullFor, segViaAt } from "./shared.ts";

// ---------- closed belt loops ----------

function findLoopGap(item: Uint8Array, tiles: TileList, start: number, len: number): number {
  for (let k = 0; k < len; k++) if (item[tiles[start + k] ?? 0] === NONE) return k;
  return -1;
}

function advanceLoopSubstep(y: Yard, tiles: TileList, start: number, len: number, gap: number, dv: number): void {
  const { item, prog, via } = y;
  for (let step = 1; step < len; step++) {
    const k = (gap - step + len) % len;
    const t = tiles[start + k] ?? 0;
    const n = item[t] ?? NONE;
    if (n === NONE) continue;
    const nextK = k + 1 === len ? 0 : k + 1;
    const nextT = tiles[start + nextK] ?? 0;
    const want = (prog[t] ?? 0) + dv;
    if (item[nextT] !== NONE) {
      const cap = prog[nextT] ?? 0;
      prog[t] = want < cap ? want : cap;
    } else if (want >= ACROSS) {
      item[t] = NONE;
      prog[t] = 0;
      via[t] = 0;
      item[nextT] = n;
      prog[nextT] = want - ACROSS;
      via[nextT] = segViaAt(y, tiles, start, len, nextK);
    } else {
      prog[t] = want;
    }
  }
}

/** Advances a pure closed belt loop (`(segLen[s] & LOOP_BIT) !== 0`). A full ring does not move; one with room advances cleanly. */
function stepLoop(y: Yard, s: number, len: number, wire: Wire): void {
  const start = wire.segStart[s] ?? 0;
  const tiles = wire.segTiles;
  const v = CARRY[y.grade[tiles[start] ?? 0] ?? 0] ?? 0;
  const { item, prog } = y;
  if (findLoopGap(item, tiles, start, len) < 0) {
    for (let k = 0; k < len; k++) {
      const t = tiles[start + k] ?? 0;
      const p = prog[t] ?? 0;
      if (p < ACROSS) prog[t] = p + v < ACROSS ? p + v : ACROSS;
    }
    return;
  }
  const subs = v <= ACROSS ? 1 : Math.ceil(v / ACROSS);
  const dv = v / subs;
  for (let sub = 0; sub < subs; sub++) {
    const gap = findLoopGap(item, tiles, start, len);
    if (gap < 0) return;
    advanceLoopSubstep(y, tiles, start, len, gap, dv);
  }
}

// ---------- shared 1D line helpers ----------

export const itemWant = (k: number, p: number, v: number, limit: number): number => {
  const delta = p === ACROSS ? (v > ACROSS ? v - ACROSS : 0) : v;
  const want = k * ACROSS + p + delta;
  return want > limit ? limit : want;
};

export const clampedSlot = (pos: number, end: number, len: number, blockedK: number): number => {
  const destK = pos === end ? len - 1 : Math.floor(pos / ACROSS);
  return destK >= blockedK ? blockedK - 1 : destK;
};

export const clampedProg = (pos: number, end: number, len: number, blockedK: number): number => {
  const destK = pos === end ? len - 1 : Math.floor(pos / ACROSS);
  return destK >= blockedK ? ACROSS : pos - destK * ACROSS;
};

export function setLineHeadroom(
  wire: Wire,
  node: number,
  hadAny: boolean,
  blockedK: number,
  hadTail: boolean,
  end: number,
  v: number,
  limit: number,
): void {
  if (!hadAny) {
    wire.nodeHeadroom[node] = capHeadroom(end + v);
    wire.nodePull[node] = v > ACROSS ? v - ACROSS : 0;
    return;
  }
  wire.nodeHeadroom[node] = blockedK === 0 ? -1 : capHeadroom(limit);
  wire.nodePull[node] = blockedK === 0 ? 0 : pullFor(v, limit, hadTail);
}

export function updateTailAfterPlace(wire: Wire, node: number, destK: number, destProg: number, pull: number): void {
  const nextLim = destK * ACROSS + destProg - ACROSS;
  wire.nodeHeadroom[node] = destK === 0 ? -1 : capHeadroom(nextLim);
  wire.nodePull[node] = destK === 0 || nextLim <= 0 ? 0 : nextLim < pull ? nextLim : pull;
}

export function tryPassThrough(
  y: Yard,
  head: number,
  node: number,
  n: number,
  pos: number,
  end: number,
  v: number,
  pull: number,
  wire: Wire,
  del: Delivery,
  depth: number,
  outDir = y.dir[head] ?? 0,
): boolean {
  if (pos < end || depth >= MAX_DEPTH) return false;
  const out = toward(y.land, head, outDir);
  const outSide = (outDir + 2) & 3;
  if (!del.accepts(y, out, n, outSide, wire)) return false;
  del.hand(y, out, n, outSide, pos - end, v, false, wire, depth + 1);
  const nextLim = pos - ACROSS;
  wire.nodeHeadroom[node] = capHeadroom(nextLim);
  if (nextLim < pull) wire.nodePull[node] = nextLim > 0 ? nextLim : 0;
  return true;
}

// ---------- open belt segments ----------

function moveSegItem(
  y: Yard,
  tiles: TileList,
  start: number,
  len: number,
  k: number,
  t: number,
  n: number,
  p: number,
  want: number,
  end: number,
  blockedK: number,
): number {
  const destK = clampedSlot(want, end, len, blockedK);
  const destProg = clampedProg(want, end, len, blockedK);
  if (destK !== k) {
    const destT = tiles[start + destK] ?? 0;
    y.item[t] = NONE;
    y.prog[t] = 0;
    y.via[t] = 0;
    y.item[destT] = n;
    y.prog[destT] = destProg;
    y.via[destT] = segViaAt(y, tiles, start, len, destK);
  } else if (destProg !== p) {
    y.prog[t] = destProg;
  }
  return destK;
}

function finishSegment(
  y: Yard,
  s: number,
  t0: number,
  head: number,
  out: number,
  end: number,
  v: number,
  hadTail: boolean,
  hadAny: boolean,
  blockedK: number,
  limit: number,
  moved: boolean,
  headRefused: boolean,
  wire: Wire,
  waiting: Uint8Array,
  del: Delivery,
): void {
  wire.segBlocked[s] = blockedK;
  setLineHeadroom(wire, s, hadAny, blockedK, hadTail, end, v, limit);
  if (hadTail && (wire.nodeHeadroom[s] ?? -1) >= 0) del.roomBeside(y, t0, waiting);
  if (blockedK === 0 && !moved && headRefused && !del.takesTurns(y, out)) waiting[head] = 1;
}

function tryExitSeg(
  y: Yard,
  t: number,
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
  y.item[t] = NONE;
  y.prog[t] = 0;
  y.via[t] = 0;
  del.hand(y, out, n, side, over, v, p === ACROSS, wire, 0);
  return true;
}

const uAt = (a: { readonly [i: number]: number | undefined }, i: number): number => a[i] ?? 0;

function stepOpenSegment(y: Yard, s: number, len: number, wire: Wire, waiting: Uint8Array, del: Delivery): void {
  const start = uAt(wire.segStart, s);
  const tiles = wire.segTiles;
  const t0 = uAt(tiles, start);
  const head = uAt(tiles, start + len - 1);
  const v = uAt(CARRY, uAt(y.grade, head));
  const out = ahead(y, head);
  const side = (uAt(y.dir, head) + 2) & 3;
  const end = len * ACROSS;
  const hadTail = y.item[t0] !== NONE;

  let limit = end + v;
  let blockedK = len;
  let hadAny = false;
  let moved = false;
  let headRefused = false;

  for (let k = len - 1; k >= 0; k--) {
    const t = uAt(tiles, start + k);
    const n = uAt(y.item, t);
    if (n === NONE) continue;
    hadAny = true;
    const p = uAt(y.prog, t);
    let want = itemWant(k, p, v, limit);
    if (want >= end) {
      if (tryExitSeg(y, t, n, p, out, side, want - end, v, wire, del)) {
        limit = want - ACROSS;
        moved = true;
        continue;
      }
      headRefused = true;
      want = end;
    }
    const destK = moveSegItem(y, tiles, start, len, k, t, n, p, want, end, blockedK);
    const destProg = uAt(y.prog, uAt(tiles, start + destK));
    if (destK !== k || destProg !== p) moved = true;
    blockedK = destK;
    limit = destK * ACROSS + destProg - ACROSS;
  }

  finishSegment(y, s, t0, head, out, end, v, hadTail, hadAny, blockedK, limit, moved, headRefused, wire, waiting, del);
}

function stepSelfLoopSegment(y: Yard, s: number, len: number, wire: Wire, waiting: Uint8Array, del: Delivery): void {
  const start = uAt(wire.segStart, s);
  const tiles = wire.segTiles;
  const t0 = uAt(tiles, start);
  const hadTail = y.item[t0] !== NONE;
  stepLoop(y, s, len, wire);
  const v = uAt(CARRY, uAt(y.grade, t0));
  let firstK = len;
  for (let k = 0; k < len; k++) {
    if (y.item[uAt(tiles, start + k)] !== NONE) {
      firstK = k;
      break;
    }
  }
  wire.segBlocked[s] = firstK;
  if (firstK === len) {
    wire.nodeHeadroom[s] = capHeadroom(len * ACROSS);
    wire.nodePull[s] = v > ACROSS ? v - ACROSS : 0;
  } else {
    const limit = firstK * ACROSS + uAt(y.prog, uAt(tiles, start + firstK)) - ACROSS;
    wire.nodeHeadroom[s] = firstK === 0 ? -1 : capHeadroom(limit);
    wire.nodePull[s] = firstK === 0 ? 0 : pullFor(v, limit, hadTail);
  }
  if (hadTail && (wire.nodeHeadroom[s] ?? -1) >= 0) del.roomBeside(y, t0, waiting);
}

/** Advances an open 1D belt segment `s` (or closed loop), updating its headroom/pull/blocked state. */
export function stepSegment(y: Yard, s: number, wire: Wire, waiting: Uint8Array, del: Delivery): void {
  wire.nodeStepped[s] = wire.phase;
  wire.nodeHeadroom[s] = -1;
  wire.nodePull[s] = 0;
  wire.segBlocked[s] = 0;
  const rawLen = wire.segLen[s] ?? 0;
  const len = rawLen & LEN_MASK;
  if ((rawLen & LOOP_BIT) !== 0) {
    stepLoop(y, s, len, wire);
    return;
  }
  const start = uAt(wire.segStart, s);
  const t0 = uAt(wire.segTiles, start);
  const head = uAt(wire.segTiles, start + len - 1);
  if (ahead(y, head) === t0) {
    stepSelfLoopSegment(y, s, len, wire, waiting, del);
    return;
  }
  stepOpenSegment(y, s, len, wire, waiting, del);
}

function placeInSegment(
  y: Yard,
  s: number,
  tiles: TileList,
  start: number,
  len: number,
  n: number,
  side: number,
  pos: number,
  end: number,
  pull: number,
  wire: Wire,
): void {
  const blockedK = wire.segBlocked[s] ?? len;
  const destK = clampedSlot(pos, end, len, blockedK);
  const destProg = clampedProg(pos, end, len, blockedK);
  const t = tiles[start + destK] ?? 0;
  y.item[t] = n;
  y.prog[t] = destProg;
  y.via[t] = destK === 0 ? 1 + side : segViaAt(y, tiles, start, len, destK);
  wire.segBlocked[s] = destK;
  updateTailAfterPlace(wire, s, destK, destProg, pull);
}

/** Hands item `n` into a multi-tile belt segment `s`, passing straight through if `pos >= end`. */
export function handIntoSegment(
  y: Yard,
  s: number,
  n: number,
  side: number,
  over: number,
  vFrom: number,
  fromWait: boolean,
  wire: Wire,
  del: Delivery,
  depth: number,
): void {
  const start = uAt(wire.segStart, s);
  const len = uAt(wire.segLen, s) & LEN_MASK;
  const tiles = wire.segTiles;
  const t0 = uAt(tiles, start);
  const head = uAt(tiles, start + len - 1);
  wire.waiting[head] = 0;
  if (wire.nodeStepped[s] !== wire.phase) {
    y.item[t0] = n;
    y.prog[t0] = 0;
    y.via[t0] = 1 + side;
    return;
  }
  const v = uAt(CARRY, uAt(y.grade, head));
  const end = len * ACROSS;
  const pull = uAt(wire.nodePull, s);
  const rawPos = arrivalPos(over, vFrom, v, fromWait, pull, uAt(wire.nodeHeadroom, s));
  if (ahead(y, head) !== t0 && tryPassThrough(y, head, s, n, rawPos, end, v, pull, wire, del, depth)) return;
  placeInSegment(y, s, tiles, start, len, n, side, rawPos > end ? end : rawPos, end, pull, wire);
}
