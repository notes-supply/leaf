/**
 * Steps and hand-offs of a yard where nothing merges fast (`Wire.waysIn` empty): its tunnels, which
 * `handOn` steps by `stepTunnelPlain` once it has picked such a yard for the tick, as it steps belts
 * by `line.ts`'s `stepSegmentPlain`, and how its carriers of one tile send a thing on (`routeOut`,
 * `passOn`, for `junction.ts`). No fast carrier there takes a line's thing in before the line steps
 * (`TOOK_IN`) or comes first into a merge (`comeFirst`), and a thing that goes always goes as far as
 * it reaches, so these do just what `stepTunnel`, `routeJunction` and `passThroughSingle` do in such a
 * yard, without the checks only a merge needs: a change to how those work where nothing merges fast is
 * made here too. Kept apart because every check costs a tick, even one never true, and more so once a
 * merge elsewhere in the process has made it hot; apart from `tunnel.ts` and `junction.ts` only for
 * their length. Zero-allocation.
 */
import { sortedWay } from "../kinds/sorter.ts";
import { toward } from "../land.ts";
import { dealOn, dueWay, spills, wayShare } from "../shares.ts";
import { ACROSS, CARRY, NONE, SORTER, SPAN_MOST, SPANS, SPLITTER } from "../tables.ts";
import { farDir, otherMouth, WAY_TURN } from "../tiles.ts";
import { tunnelOf, type Wire, type Yard } from "../yard.ts";
import { farOnTurn, farRoom } from "./farline.ts";
import { clampedProg, clampedSlot, itemWant } from "./line.ts";
import { clearTunnelSlot, type Delivery, sentAt, sentOver, tunnelItem, tunnelProg } from "./shared.ts";
import { finishTunnel, lockTunnelNode, moveTunnelSlot, stepFarMouth, syncTunnelFromFar } from "./tunnel.ts";

// ---------- carriers of one tile ----------

function splitOut(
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
  const closed = (y.shut[i] ?? 0) | (y.ins[i] ?? 0);
  const land = y.land;
  // With shares, the way whose turn it is in their round, or where it spills the next with a share that takes it (`shares.ts`).
  const s = y.shares.size === 0 ? undefined : y.shares.get(i);
  if (s !== undefined) {
    const due = dueWay(s);
    for (let w = 0; w < 3 && (w === 0 || spills(s.packed)); w++) {
      const way = (due + w) % 3;
      if (wayShare(s.packed, way) === 0 || ((closed >> way) & 1) !== 0) continue;
      const outDir = (d + (WAY_TURN[way] ?? 0)) & 3;
      const to = toward(land, i, outDir);
      const side = (outDir + 2) & 3;
      if (!del.accepts(y, to, n, side, wire)) continue;
      dealOn(s);
      return sentOver(closed, handed(y, to, n, side, over, v, fromWait, wire, del, depth), over);
    }
    return -1;
  }
  const first = (y.first[i] ?? 0) - 1;
  if (first >= 0 && ((closed >> first) & 1) === 0) {
    const outDir = (d + (WAY_TURN[first] ?? 0)) & 3;
    const to = toward(land, i, outDir);
    const side = (outDir + 2) & 3;
    if (del.accepts(y, to, n, side, wire))
      return sentOver(closed, handed(y, to, n, side, over, v, fromWait, wire, del, depth), over);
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
    return sentOver(closed, handed(y, to, n, side, over, v, fromWait, wire, del, depth), over);
  }
  return -1;
}

/** Hands item `n` to `to`, which takes it, and says how far past its edge it went there (`sentAt`). */
function handed(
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
  const at = sentAt(y, to, over, v, fromWait, wire);
  del.hand(y, to, n, side, over, v, fromWait, wire, depth);
  return at;
}

/** `routeJunction` where nothing merges fast: how far past its edge item `n` went out of the single-tile carrier `i` (`sentAt`), or -1 where it could not go. */
export function routeOut(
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
  if (k === SPLITTER) return splitOut(y, i, d, n, over, v, fromWait, wire, del, depth);
  if (k === SORTER) {
    const way = sortedWay(y, i, n);
    const outDir = (d + (WAY_TURN[way] ?? 0)) & 3;
    const to = toward(y.land, i, outDir);
    const side = (outDir + 2) & 3;
    return del.accepts(y, to, n, side, wire)
      ? sentOver(y.shut[i] ?? 0, handed(y, to, n, side, over, v, fromWait, wire, del, depth), over)
      : -1;
  }
  const outDir = SPANS[k] === 1 && (y.span[i] ?? 0) < 0 ? farDir(y, i) : d;
  const to = toward(y.land, i, outDir);
  const side = (outDir + 2) & 3;
  return del.accepts(y, to, n, side, wire) ? handed(y, to, n, side, over, v, fromWait, wire, del, depth) : -1;
}

/** `passThroughSingle` where nothing merges fast: a thing handed into the carrier of one tile `to` (its node) goes straight on through it. */
export function passOn(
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
  if (routeOut(y, to, n, over2, v, false, wire, del, depth + 1) < 0) return false;
  wire.nodeHeadroom[node] = over2;
  if (over2 < pull) wire.nodePull[node] = over2 > 0 ? over2 : 0;
  if (isFar) syncTunnelFromFar(y, to, false, over2, wire);
  return true;
}

// ---------- tunnels ----------

function exitTunnel(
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
): boolean {
  // With turns, the line hands into its far mouth (`out`) from behind, on the tunnel's turn.
  if (turns ? !farRoom(y, out, wire) || !farOnTurn(y, out, 0, wire, del) : !del.accepts(y, out, n, side, wire))
    return false;
  clearTunnelSlot(y, wayInTile, far, at, span, k);
  del.hand(y, out, n, side, over, v, p === ACROSS, wire, 0);
  return true;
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
  turns: boolean,
): boolean {
  const at = tRow * SPAN_MOST;
  // With turns the line ends at the far mouth's edge, and hands into it.
  const len = turns ? span + 1 : span + 2;
  const v = CARRY[y.grade[far] ?? 0] ?? 0;
  const outDir = turns ? (y.dir[far] ?? 0) : farDir(y, far);
  const out = turns ? far : toward(y.land, far, outDir);
  const side = (outDir + 2) & 3;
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
    let want = itemWant(k, p, v, limit, false);
    if (want >= end) {
      if (exitTunnel(y, wayInTile, far, at, span, k, n, p, out, side, want - end, v, wire, del, turns)) {
        limit = want - ACROSS;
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

/** `stepTunnel` where nothing merges fast: advances a whole tunnel as one line from its far mouth `far`. */
export function stepTunnelPlain(y: Yard, far: number, wire: Wire, waiting: Uint8Array, del: Delivery): void {
  const wayInTile = otherMouth(y, far);
  if (wayInTile < 0) return;
  const tRow = tunnelOf(y, wayInTile);
  if (tRow < 0) return;
  const span = y.span[wayInTile] ?? 0;
  if (span <= 0) return;
  wire.tunnelBlocked[tRow] = 0;
  lockTunnelNode(wire, wire.nodeOf[far] ?? -1);
  if (wire.tunnelTurns[tRow] === 1) {
    // The far mouth first, as a joiner steps before what feeds it; it waits only while nothing in the
    // tunnel moves and the tunnel is full to its way-in mouth (`stepWithTurns`).
    const stuck = stepFarMouth(y, far, wire, del);
    lockTunnelNode(wire, wire.nodeOf[wayInTile] ?? -1);
    wire.tunnelBlocked[tRow] = 0;
    const moved = stepTunnelChain(y, wayInTile, far, tRow, span, wire, waiting, del, true);
    if (stuck && !moved && wire.tunnelBlocked[tRow] === 0) waiting[far] = 1;
    return;
  }
  lockTunnelNode(wire, wire.nodeOf[wayInTile] ?? -1);
  stepTunnelChain(y, wayInTile, far, tRow, span, wire, waiting, del, false);
}
