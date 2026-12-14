/**
 * 1D transport-line stepping and hand-in for multi-tile belt segments and closed belt loops, plus
 * shared line headroom/clamping helpers reused by `tunnel.ts`. Strictly zero-allocation.
 */
import { toward } from "../land.ts";
import { ACROSS, CARRY, NONE } from "../tables.ts";
import type { TileList, Wire, Yard } from "../yard.ts";
import { comeFirst, takeReady } from "./arrival.ts";
import {
  ADVANCE,
  capHeadroom,
  type Delivery,
  drawing,
  firstLimit,
  LEN_MASK,
  LOOP_BIT,
  MAX_DEPTH,
  merges,
  moves,
  pullFor,
  segViaAt,
  stepLimit,
  targetAt,
  TOOK,
  TOOK_TAIL,
  waitsOn,
} from "./shared.ts";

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

/** A stopped queue drawn forward by the next carrier closes up to the place
 * it actually got. Every follower stays at least a tile behind. */
export const itemWant = (k: number, p: number, v: number, limit: number, advanced: boolean): number => {
  const pos = k * ACROSS + p;
  if (p === ACROSS && advanced) return Math.min(limit, pos + v - 1);
  const want = pos + moves(p, v);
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
): number {
  if (pos < end || depth >= MAX_DEPTH) return -1;
  const out = toward(y.land, head, outDir);
  const outSide = (outDir + 2) & 3;
  if (wire.waysIn.length !== 0) comeFirst(y, out, outSide, pos - end, v, false, wire, del, depth + 1);
  if (!del.accepts(y, out, n, outSide, wire)) return -1;
  // Passing a whole line still uses a place on it. The next intake can
  // pull the item farther, but cannot give this line that place back.
  del.hand(y, out, n, outSide, pos - end, v, false, wire, depth + 1);
  const nextLim = pos - ACROSS;
  wire.nodeHeadroom[node] = capHeadroom(nextLim);
  if (nextLim < pull) wire.nodePull[node] = nextLim > 0 ? nextLim : 0;
  return pos;
}

// ---------- open belt segments ----------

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
  if (blockedK === 0 && !moved && headRefused && waitsOn(y, out, wire, del)) waiting[head] = 1;
}

/** Hands on a segment's first thing, `over` past the end: how far on it went, or -1 where refused. */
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
): number {
  if (wire.waysIn.length !== 0) comeFirst(y, out, side, over, v, p === ACROSS, wire, del, 0);
  if (!del.accepts(y, out, n, side, wire)) return -1;
  y.item[t] = NONE;
  y.prog[t] = 0;
  y.via[t] = 0;
  return del.hand(y, out, n, side, over, v, p === ACROSS, wire, 0);
}

const uAt = (a: { readonly [i: number]: number | undefined }, i: number): number => a[i] ?? 0;

/** Advance the queue behind any item already taken by the next carrier. */
function stepOpenSegment(
  y: Yard,
  s: number,
  len: number,
  wire: Wire,
  waiting: Uint8Array,
  del: Delivery,
  marked: number,
): void {
  const start = uAt(wire.segStart, s);
  const tiles = wire.segTiles;
  const t0 = uAt(tiles, start);
  const head = uAt(tiles, start + len - 1);
  const v = uAt(CARRY, uAt(y.grade, head));
  const out = targetAt(wire.segOut, s, y.kind.length);
  const side = ((y.dir[head] ?? 0) + 2) & 3;
  const end = len * ACROSS;
  const items = y.item;
  const progs = y.prog;
  const hadTail = items[t0] !== NONE || (marked & TOOK_TAIL) !== 0;

  let advanced = (marked & ADVANCE) !== 0 && drawing(wire, s, out, v);
  let limit = stepLimit(marked, end, v);
  let first = firstLimit(marked, limit, end, advanced);
  let blockedK = len;
  let hadAny = (marked & TOOK) !== 0;
  let moved = hadAny;
  let headRefused = false;
  for (let k = len - 1; k >= 0; k--) {
    const t = tiles[start + k] ?? 0;
    const n = items[t] ?? NONE;
    if (n === NONE) continue;
    hadAny = true;
    const p = progs[t] ?? 0;

    let want = itemWant(k, p, v, blockedK === len ? first : limit, advanced);
    if (want >= end) {
      const at = tryExitSeg(y, t, n, p, out, side, want - end, v, wire, del);
      if (at >= 0) {
        if (at > want - end && drawing(wire, s, out, v)) advanced = true;
        limit = end + at - ACROSS;
        first = limit;
        moved = true;
        continue;
      }
      headRefused = true;
      want = end;
    }
    const destK = clampedSlot(want, end, len, blockedK);
    const destProg = clampedProg(want, end, len, blockedK);
    if (destK !== k) {
      const destT = tiles[start + destK] ?? 0;
      items[t] = NONE;
      progs[t] = 0;
      y.via[t] = 0;
      items[destT] = n;
      progs[destT] = destProg;
      y.via[destT] = segViaAt(y, tiles, start, len, destK);
      moved = true;
    } else if (destProg !== p) {
      progs[t] = destProg;
      moved = true;
    }
    blockedK = destK;
    limit = destK * ACROSS + destProg - ACROSS;
  }

  finishSegment(y, s, t0, head, out, end, v, hadTail, hadAny, blockedK, limit, moved, headRefused, wire, waiting, del);
  if (merges(wire, s)) mergeStepped(y, t0, s, headRefused, wire, del);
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

/** A fast belt more than one thing hands into has stepped: it marks whether what it hands to refused its head (`Wire.nodeHeld`), and takes in what is ready (`takeReady`). */
function mergeStepped(y: Yard, t0: number, s: number, headRefused: boolean, wire: Wire, del: Delivery): void {
  if (headRefused) wire.nodeHeld[s] = wire.phase;
  takeReady(y, t0, s, wire, del);
}

/** Advances an open 1D belt segment `s` (or closed loop), updating its headroom/pull/blocked state. */
export function stepSegment(y: Yard, s: number, wire: Wire, waiting: Uint8Array, del: Delivery): void {
  const took = wire.segBlocked[s] ?? 0;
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
  const t0 = uAt(wire.segTiles, uAt(wire.segStart, s));
  if (targetAt(wire.segOut, s, y.kind.length) === t0) {
    stepSelfLoopSegment(y, s, len, wire, waiting, del);
    return;
  }
  stepOpenSegment(y, s, len, wire, waiting, del, took);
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
): number {
  const blockedK = wire.segBlocked[s] ?? len;
  const destK = clampedSlot(pos, end, len, blockedK);
  const destProg = clampedProg(pos, end, len, blockedK);
  const t = tiles[start + destK] ?? 0;
  y.item[t] = n;
  y.prog[t] = destProg;
  y.via[t] = destK === 0 ? 1 + side : segViaAt(y, tiles, start, len, destK);
  wire.segBlocked[s] = destK;
  updateTailAfterPlace(wire, s, destK, destProg, pull);
  return destK * ACROSS + destProg;
}

/** Hands item `n` into a multi-tile belt segment `s`, passing straight through if `pos >= end`. */
export function handIntoSegment(
  y: Yard,
  s: number,
  n: number,
  side: number,
  rawPos: number,
  v: number,
  pull: number,
  wire: Wire,
  del: Delivery,
  depth: number,
): number {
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
    return 0;
  }
  const end = len * ACROSS;
  if (rawPos >= end && targetAt(wire.segOut, s, y.kind.length) !== t0) {
    const at = tryPassThrough(y, head, s, n, rawPos, end, v, pull, wire, del, depth);
    if (at >= 0) return at;
  }
  return placeInSegment(y, s, tiles, start, len, n, side, rawPos > end ? end : rawPos, end, pull, wire);
}
