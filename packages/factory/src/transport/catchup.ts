/**
 * The end of a tick's handing on for fast carriers of one tile (`Wire.fast`: joiners, splitters,
 * sorters, belts of one tile and far mouths that take turns, faster than a tile a tick). Walked
 * downstream first, each sends again a thing it was refused while room has appeared ahead, then takes
 * in what waits at its ways in, in turn where its ways take turns. Zero-allocation.
 */
import { ACROSS, CARRY, NONE, SPAN_MOST, SPLITTER } from "../tables.ts";
import { otherMouth } from "../tiles.ts";
import { tunnelOf, type Wire, type Yard } from "../yard.ts";
import { farOnTurn } from "./farline.ts";
import { blockedOver, carrierRoom, nodeAt, routeJunction, setNode } from "./junction.ts";
import { feedsTarget, isSingle, mergeSide, pullFromFeeder, wayRanked } from "./pull.ts";
import { clearTunnelSlot, type Delivery, PULL_SHIFT, sourceAt, tunnelItem, tunnelProg, TURNS } from "./shared.ts";

/**
 * Takes what a carrier of one tile holds at its edge into `dst`, as if it had sent it when it stepped:
 * as far on as it could have gone then (`blockedOver`), and it is open again behind it as it would
 * have been (`stepJunction`).
 */
function pullFromSingle(y: Yard, src: number, dst: number, side: number, wire: Wire, del: Delivery): boolean {
  const n = y.item[src] ?? NONE;
  // A splitter picks its own way out, first and in turn, as it sends again (`sendAgain`).
  if (n === NONE || y.kind[src] === SPLITTER || (y.prog[src] ?? 0) < ACROSS) return false;
  if (!feedsTarget(y, src, y.kind[src] ?? NONE, dst, del)) return false;
  if (!del.accepts(y, dst, n, side, wire)) return false;
  const v = CARRY[y.grade[src] ?? 0] ?? 0;
  const node = nodeAt(wire, src);
  const over = blockedOver(node, v, wire);
  y.item[src] = NONE;
  y.prog[src] = 0;
  y.via[src] = 0;
  wire.waiting[src] = 0;
  const at = del.hand(y, dst, n, side, over, v, true, wire, 0);
  setNode(wire, node, at, at < v ? at : v - 1);
  del.roomBeside(y, src, wire.waiting);
  return true;
}

/** Pulls one waiting thing (at its edge, or a holder's finished piece) from the way in `src` into the fast carrier `dst`. */
function pullOneWaiting(y: Yard, src: number, dst: number, side: number, wire: Wire, del: Delivery): boolean {
  if (src < 0 || y.kind[src] === NONE) return false;
  if (isSingle(src, wire)) return pullFromSingle(y, src, dst, side, wire, del);
  return pullFromFeeder(y, src, dst, side, wire, del);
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

/** Takes one waiting thing into the fast carrier `j` from its ways in, from the one whose turn it is. Says whether it did. */
function pullOnce(y: Yard, j: number, node: number, isSplitter: boolean, wire: Wire, del: Delivery): boolean {
  const flags = wire.queue[node] ?? 0;
  const mask = (flags >> PULL_SHIFT) & 15;
  if (!mask) return false;
  const ways = isSplitter ? 4 : 3;
  const turns = y.wire === wire ? (flags & TURNS) !== 0 : del.takesTurns(y, j);
  const turn = turns ? (y.turn[j] ?? 0) >> (isSplitter ? 2 : 0) : 0;
  const far = !isSplitter && (y.span[j] ?? 0) < 0;
  for (let w = 0; w < ways; w++) {
    const s = wayRanked(wire, node, w, turns, turn, ways);
    if (!(mask & (1 << s))) continue;
    if (far && s === 0) {
      if (pullFromOwnTunnel(y, j, wire, del)) return true;
      continue;
    }
    const src = sourceAt(y, wire, j, s);
    if (src >= 0 && pullOneWaiting(y, src, j, mergeSide(y, j, s, isSplitter), wire, del)) return true;
  }
  return false;
}

/**
 * A fast carrier that holds a thing it was refused sends it again (`routeJunction`), as far on as it
 * could have gone when it stepped. One passed over in the tick (it waited) steps here first. Says
 * whether it is empty now.
 */
function sendAgain(y: Yard, j: number, node: number, wire: Wire, del: Delivery): boolean {
  const n = y.item[j] ?? NONE;
  if (n === NONE) return true;
  if ((y.prog[j] ?? 0) < ACROSS) return false;
  const v = CARRY[y.grade[j] ?? 0] ?? 0;
  const over = blockedOver(node, v, wire);
  if (wire.waiting[j] === 1 && y.wire === wire && !wire.redirects) return false;
  const at = routeJunction(y, j, n, over, v, true, wire, del, 0);
  if (at < 0) return false;
  y.item[j] = NONE;
  y.prog[j] = 0;
  y.via[j] = 0;
  wire.waiting[j] = 0;
  setNode(wire, node, at, at < v ? at : v - 1);
  del.roomBeside(y, j, wire.waiting);
  return true;
}

/**
 * The end of handing on, for fast carriers of one tile, downstream first (`Wire.fast`): each sends
 * again what it was refused, then takes in what waits at its ways in while it has room this tick, in
 * turn where they take turns. A thing it takes in may pass on through it, as far as its tick allows.
 */
export function catchUp(y: Yard, wire: Wire, del: Delivery): void {
  const list = wire.fast;
  for (let m = 0; m < list.length; m++) {
    const j = list[m] ?? 0;
    const node = wire.nodeOf[j] ?? -1;
    if (node < 0 || !sendAgain(y, j, node, wire, del)) continue;
    const isSplitter = y.kind[j] === SPLITTER;
    for (let pulled = 0; pulled < 8 && y.item[j] === NONE && (wire.nodeHeadroom[node] ?? -1) >= 0; pulled++)
      if (!pullOnce(y, j, node, isSplitter, wire, del)) break;
  }
}
