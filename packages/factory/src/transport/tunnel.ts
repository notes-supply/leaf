/**
 * Unified 1D underground tunnel transport line (`wayIn + under[0..span-1] + farMouth`). With wide
 * mouths the far mouth takes things from its sides too, and its ways in take turns as a joiner's do:
 * then the far mouth steps as a carrier of one tile (`stepFarMouth`), and the line (`wayIn +
 * under[0..span-1]`) ends at its edge and hands into it on the tunnel's turn, as a belt hands into a
 * joiner. Strictly zero-allocation on the hot path.
 */
import { toward } from "../land.ts";
import { ACROSS, CARRY, NONE, SPAN_MOST } from "../tables.ts";
import { farDir, farMouth, farSlot, otherMouth } from "../tiles.ts";
import { tunnelOf, type Wire, type Yard } from "../yard.ts";
import { acceptsExit, comeFirst, owedTurn, takeReady } from "./arrival.ts";
import { farOnTurn, farRoom } from "./farline.ts";
import { clampedProg, clampedSlot, itemWant, setLineHeadroom, tryPassThrough, updateTailAfterPlace } from "./line.ts";
import {
  ADVANCE,
  clearTunnelSlot,
  type Delivery,
  EMPTY_TUNNEL,
  firstLimit,
  MAX_DEPTH,
  merges,
  moves,
  setTunnelSlot,
  stepLimit,
  TOOK,
  TOOK_TAIL,
  tunnelItem,
  tunnelProg,
  waitsOn,
} from "./shared.ts";

// ---------- a far mouth's ways in, taking turns ----------

/** Looks up a far mouth's tunnel row via its way-in mouth. */
function farRowOf(y: Yard, far: number): number {
  const wayInTile = otherMouth(y, far);
  return wayInTile >= 0 ? tunnelOf(y, wayInTile) : -1;
}

/**
 * Whether a far mouth's ways in take turns: whether something hands into it from a side, which only
 * wide mouths let it take from (`Wire.tunnelTurns`, by its tunnel's row). Its ways in are numbered as
 * a joiner's: 0 the tunnel itself (behind it), 1 its left, 2 its right; its next is kept in `turn`.
 * A tunnel nothing feeds from a side plays as one line, as it always has.
 */
export function farTurns(y: Yard, wire: Wire, far: number): boolean {
  const r = farRowOf(y, far);
  return r >= 0 && wire.tunnelTurns[r] === 1;
}

/** A far mouth's next way in after one handed to it from its side `side`: behind (the tunnel) 1, first side 2, second side 0. */
export function farTurnAfter(y: Yard, far: number, side: number, wire: Wire, del: Delivery): number {
  const s = farSlot(y, far, side);
  if (s < 0) return 0;
  if (wire.waysIn.length === 0) return (s + 1) % 3;
  const node = wire.nodeOf[far] ?? -1;
  // At a fast one that merges, a way whose thing still comes this tick is owed a place (`owedTurn`).
  return merges(wire, node) && wire.nodeStepped[node] === wire.phase
    ? owedTurn(y, far, node, s, wire, del)
    : (s + 1) % 3;
}

/**
 * A far mouth whose ways in take turns steps as a carrier of one tile does (`stepJunction`): what it
 * carries crosses it and goes on ahead. Says whether it holds a thing that could not go on.
 */
export function stepFarMouth(y: Yard, far: number, wire: Wire, del: Delivery): boolean {
  const node = wire.nodeOf[far] ?? -1;
  const v = CARRY[y.grade[far] ?? 0] ?? 0;
  const n = y.item[far] ?? NONE;
  if (node < 0) return false;
  wire.nodeStepped[node] = wire.phase;
  if (n === NONE) {
    farOpened(y, far, node, ACROSS + v, v > ACROSS ? v - ACROSS : 0, wire, del);
    return false;
  }
  wire.nodeHeadroom[node] = -1;
  wire.nodePull[node] = 0;
  const p = y.prog[far] ?? 0;
  const wasWait = p === ACROSS;
  const next = p + moves(p, v);
  if (next < ACROSS) {
    y.prog[far] = next;
    return false;
  }
  const over = next - ACROSS;
  const outDir = farDir(y, far);
  const out = toward(y.land, far, outDir);
  const side = (outDir + 2) & 3;
  if (!acceptsExit(y, out, n, side, over, v, wasWait, wire, del, 0)) {
    y.prog[far] = ACROSS;
    wire.nodeHeadroom[node] = -2 - over;
    return waitsOn(y, out, wire, del);
  }
  const at = del.hand(y, out, n, side, over, v, wasWait, wire, 0);
  y.item[far] = NONE;
  y.prog[far] = 0;
  y.via[far] = 0;
  del.roomBeside(y, far, wire.waiting);
  farOpened(y, far, node, at, at < v ? at : v - 1, wire, del);
  return false;
}

/** A far mouth that takes turns has room this tick (`room`, `pull`): one fed from more than one way takes what is ready (`takeReady`). */
function farOpened(y: Yard, far: number, node: number, room: number, pull: number, wire: Wire, del: Delivery): void {
  wire.nodeHeadroom[node] = room;
  wire.nodePull[node] = pull;
  if (merges(wire, node)) takeReady(y, far, node, wire, del);
}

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
  turns: boolean,
): number {
  // With turns, the line hands into its far mouth (`out`) from behind, on the tunnel's turn.
  if (turns) {
    if (wire.waysIn.length !== 0) comeFirst(y, out, side, over, v, p === ACROSS, wire, del, 0);
    if (!farRoom(y, out, wire) || !farOnTurn(y, out, 0, wire, del)) return -1;
  } else if (!acceptsExit(y, out, n, side, over, v, p === ACROSS, wire, del, 0)) return -1;
  clearTunnelSlot(y, wayInTile, far, at, span, k);
  return del.hand(y, out, n, side, over, v, p === ACROSS, wire, 0);
}

export function finishTunnel(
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
  turns: boolean,
): void {
  const inNode = wire.nodeOf[wayInTile] ?? -1;
  const farNode = wire.nodeOf[far] ?? -1;
  wire.tunnelBlocked[tRow] = blockedK;
  if (inNode >= 0) setLineHeadroom(wire, inNode, hadAny, blockedK, hadIn, len * ACROSS, v, limit);
  if (hadIn && inNode >= 0 && (wire.nodeHeadroom[inNode] ?? -1) >= 0) del.roomBeside(y, wayInTile, waiting);
  // With turns the far mouth stepped as its own carrier (`stepFarMouth`), and says when it waits.
  if (turns) return;
  updateFarHeadroom(y, far, farNode, exited, farExitLimit, len, v, wire);
  if (!hadAny && wire.waysIn.length === 0) waiting[far] = EMPTY_TUNNEL;
  finishFarMouth(y, far, out, hadFar, blockedK === 0 && !moved && headRefused, wire, del);
}

/** The far mouth of a tunnel that is one line: those beside it may hand on once it is empty, and it waits while all of it is stuck. */
function finishFarMouth(
  y: Yard,
  far: number,
  out: number,
  hadFar: boolean,
  stuck: boolean,
  wire: Wire,
  del: Delivery,
): void {
  if (hadFar && y.item[far] === NONE) del.roomBeside(y, far, wire.waiting);
  if (stuck && y.item[far] !== NONE && waitsOn(y, out, wire, del)) wire.waiting[far] = 1;
}

export function moveTunnelSlot(
  y: Yard,
  wayInTile: number,
  far: number,
  at: number,
  span: number,
  len: number,
  k: number,
  n: number,
  p: number,
  destK: number,
  destProg: number,
): boolean {
  if (destK !== k) {
    clearTunnelSlot(y, wayInTile, far, at, span, k);
    setTunnelSlot(y, wayInTile, far, at, span, destK, n, destProg, destK === len - 1 ? 0 : -1);
    return true;
  }
  if (destProg === p) return false;
  if (destK === 0) y.prog[wayInTile] = destProg;
  else if (destK === span + 1) y.prog[far] = destProg;
  else y.tunnels.along[at + destK - 1] = destProg;
  return true;
}

/** Whether the tile `i` holds a thing. */
const hadAt = (y: Yard, i: number): boolean => y.item[i] !== NONE;

function stepTunnelChain(
  y: Yard,
  wayInTile: number,
  far: number,
  tRow: number,
  span: number,
  wire: Wire,
  waiting: Uint8Array,
  del: Delivery,
  turns: boolean,
  marked: number,
): boolean {
  const at = tRow * SPAN_MOST;
  // With turns the line ends at the far mouth's edge, and hands into it.
  const len = turns ? span + 1 : span + 2;
  const v = CARRY[y.grade[far] ?? 0] ?? 0;
  const outDir = turns ? (y.dir[far] ?? 0) : farDir(y, far);
  const out = turns ? far : toward(y.land, far, outDir);
  const side = (outDir + 2) & 3;
  const end = len * ACROSS;
  // Taking the last thing at the entrance empties it before this line steps.
  const hadIn = (marked & TOOK_TAIL) !== 0 || hadAt(y, wayInTile);
  const hadFar = y.item[far] !== NONE;

  // The mouth is a distinct outlet. A fast turn on the surface does
  // not grant another turn inside the tunnel.
  let advanced = (marked & ADVANCE) !== 0 && v <= ACROSS;
  let limit = stepLimit(marked, end, v);
  let first = firstLimit(marked, limit, end, advanced);
  let blockedK = len;
  let hadAny = (marked & TOOK) !== 0;
  let exited = hadAny;
  let moved = hadAny;
  let headRefused = false;
  let farExitLimit = limit;

  for (let k = len - 1; k >= 0; k--) {
    const n = tunnelItem(y, wayInTile, far, at, span, k);
    if (n === NONE) continue;
    hadAny = true;
    const p = tunnelProg(y, wayInTile, far, at, span, k);

    let want = itemWant(k, p, v, blockedK === len ? first : limit, advanced);
    if (want >= end) {
      const landed = tryExitTunnel(y, wayInTile, far, at, span, k, n, p, out, side, want - end, v, wire, del, turns);
      if (landed >= 0) {
        if (landed > want - end && v <= ACROSS) advanced = true;
        limit = end + landed - ACROSS;
        // Room to admit a new thing follows the landing. Things in flight may
        // still reach the closed mouth and queue there. A thing already on
        // the surface cannot pull the underground queue along with it.
        first = k === len - 1 ? want - ACROSS : Math.max(end, limit);
        farExitLimit = limit;
        exited = true;
        moved = true;
        continue;
      }
      headRefused = true;
      want = end;
    }
    const destK = clampedSlot(want, end, len, blockedK);
    const destProg = clampedProg(want, end, len, blockedK);
    if (moveTunnelSlot(y, wayInTile, far, at, span, len, k, n, p, destK, destProg)) moved = true;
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
    turns,
  );
  return moved;
}

export function lockTunnelNode(wire: Wire, node: number): void {
  if (node < 0) return;
  wire.nodeStepped[node] = wire.phase;
  wire.nodeHeadroom[node] = -1;
  wire.nodePull[node] = 0;
}

/** Advances an entire tunnel (`wayIn + under[0..span-1] + farMouth`) as one 1D transport line from `far`. */
export function stepTunnel(y: Yard, far: number, wire: Wire, waiting: Uint8Array, del: Delivery): void {
  const wayInTile = otherMouth(y, far);
  if (wayInTile < 0) return;
  const tRow = tunnelOf(y, wayInTile);
  if (tRow < 0) return;
  const span = y.span[wayInTile] ?? 0;
  if (span <= 0) return;
  const took = wire.tunnelBlocked[tRow] ?? 0;
  wire.tunnelBlocked[tRow] = 0;
  lockTunnelNode(wire, wire.nodeOf[far] ?? -1);
  if (wire.tunnelTurns[tRow] === 1) stepWithTurns(y, far, wayInTile, tRow, span, wire, waiting, del);
  else {
    lockTunnelNode(wire, wire.nodeOf[wayInTile] ?? -1);
    stepTunnelChain(y, wayInTile, far, tRow, span, wire, waiting, del, false, took);
  }
  if (wire.waysIn.length !== 0) wayInStepped(y, wayInTile, wire, del);
}

/**
 * A way-in mouth fed from more than one side, faster than a tile a tick, merges as a belt's first tile
 * does, its tunnel the line: once its tunnel has stepped it takes in what is ready (`takeReady`), and the
 * carriers of one tile that hand to it step right after (`drain`).
 */
function wayInStepped(y: Yard, wayInTile: number, wire: Wire, del: Delivery): void {
  const node = wire.nodeOf[wayInTile] ?? -1;
  if (!merges(wire, node)) return;
  takeReady(y, wayInTile, node, wire, del);
  del.drain(y, wayInTile, wire, del);
}

/**
 * A tunnel whose far mouth's ways in take turns: the far mouth first, as a joiner steps before what
 * feeds it, then where it merges fast the carriers of one tile beside it (`drain`), then the tunnel,
 * as if what the far mouth took in from it as it stepped had gone on (`farline.ts`). The far mouth
 * waits only while nothing in the tunnel moves and the tunnel is full to its way-in mouth, so that
 * nothing can come in behind it: a tunnel passed over steps nothing, and a thing handed into its
 * way-in mouth that tick would go no further than the mouth, where the tunnel stepped would have
 * carried it on. A yard read back, which knows of no tile that waits, steps it.
 */
function stepWithTurns(
  y: Yard,
  far: number,
  wayInTile: number,
  tRow: number,
  span: number,
  wire: Wire,
  waiting: Uint8Array,
  del: Delivery,
): void {
  const stuck = stepFarMouth(y, far, wire, del);
  if (merges(wire, wire.nodeOf[far] ?? -1)) del.drain(y, far, wire, del);
  lockTunnelNode(wire, wire.nodeOf[wayInTile] ?? -1);
  const took = wire.tunnelBlocked[tRow] ?? 0;
  wire.tunnelBlocked[tRow] = 0;
  const moved = stepTunnelChain(y, wayInTile, far, tRow, span, wire, waiting, del, true, took);
  if (stuck && !moved && wire.tunnelBlocked[tRow] === 0) waiting[far] = 1;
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
  turns: boolean,
): number {
  // With turns the line ends at the far mouth's edge.
  const len = turns ? span + 1 : span + 2;
  const end = len * ACROSS;
  const blockedK = wire.tunnelBlocked[tRow] ?? len;
  const destK = clampedSlot(pos, end, len, blockedK);
  const destProg = clampedProg(pos, end, len, blockedK);
  const viaVal = destK === 0 ? 1 + side : destK === span + 1 ? 0 : -1;
  setTunnelSlot(y, wayInTile, far, tRow * SPAN_MOST, span, destK, n, destProg, viaVal);
  if (destK === span + 1) {
    const farNode = wire.nodeOf[far] ?? -1;
    if (farNode >= 0) {
      wire.nodeHeadroom[farNode] = -1;
      wire.nodePull[farNode] = 0;
    }
  }
  wire.tunnelBlocked[tRow] = destK;
  updateTailAfterPlace(wire, node, destK, destProg, pull);
  return destK * ACROSS + destProg;
}

function clampHeadroom(wire: Wire, node: number, lim: number): void {
  if (node < 0) return;
  if (lim < (wire.nodeHeadroom[node] ?? 0)) wire.nodeHeadroom[node] = lim;
  if (lim < (wire.nodePull[node] ?? 0)) wire.nodePull[node] = lim > 0 ? lim : 0;
}

/** Keeps a tunnel's entrance occupancy and headroom in sync when a side feed lands on or passes through `far`. */
export function syncTunnelFromFar(y: Yard, far: number, kept: boolean, pos: number, wire: Wire): void {
  const wayInTile = otherMouth(y, far);
  const tRow = wayInTile >= 0 ? tunnelOf(y, wayInTile) : -1;
  // With turns the far mouth is a carrier of its own, which the line hands into.
  if (tRow < 0 || wire.tunnelTurns[tRow] === 1) return;
  const span = y.span[wayInTile] ?? 0;
  if (span <= 0) return;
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
  rawPos: number,
  v: number,
  pull: number,
  wire: Wire,
  del: Delivery,
  depth: number,
): number {
  const far = farMouth(y, wayInTile);
  if (far >= 0) wire.waiting[far] = 0;
  const tRow = tunnelOf(y, wayInTile);
  const span = y.span[wayInTile] ?? 0;
  if (far < 0 || span <= 0 || tRow < 0 || wire.nodeStepped[node] !== wire.phase) {
    y.item[wayInTile] = n;
    y.prog[wayInTile] = 0;
    y.via[wayInTile] = 1 + side;
    return 0;
  }
  const turns = wire.tunnelTurns[tRow] === 1;
  const end = (turns ? span + 1 : span + 2) * ACROSS;
  if (rawPos >= end) {
    const at = passesWhole(y, far, node, n, rawPos, end, v, pull, wire, del, depth, turns);
    if (at >= 0) return at;
  }
  return placeInTunnel(y, wayInTile, far, node, tRow, span, n, side, rawPos > end ? end : rawPos, pull, wire, turns);
}

/** A thing handed into a way-in mouth fast enough to pass the whole line at once: on out of the far mouth, or into it where its ways take turns. */
function passesWhole(
  y: Yard,
  far: number,
  node: number,
  n: number,
  pos: number,
  end: number,
  v: number,
  pull: number,
  wire: Wire,
  del: Delivery,
  depth: number,
  turns: boolean,
): number {
  if (!turns) {
    const at = tryPassThrough(y, far, node, n, pos, end, v, pull, wire, del, depth, farDir(y, far));
    if (at >= 0) clampHeadroom(wire, wire.nodeOf[far] ?? -1, at - end);
    return at;
  }
  if (depth >= MAX_DEPTH) return -1;
  const side = ((y.dir[far] ?? 0) + 2) & 3;
  if (wire.waysIn.length !== 0) comeFirst(y, far, side, pos - end, v, false, wire, del, depth);
  if (!farRoom(y, far, wire) || !farOnTurn(y, far, 0, wire, del)) return -1;
  del.hand(y, far, n, side, pos - end, v, false, wire, depth + 1);
  clampHeadroom(wire, node, pos - ACROSS);
  return pos;
}
