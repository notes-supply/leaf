/**
 * A far mouth fed from a side takes turns with its own tunnel (`farOnTurn`), its way in 0. Faster
 * than a tile a tick, the tunnel's things come into it as a belt's do into a joiner (`arrival.ts`):
 * the thing that crosses its edge this tick, while the tunnel has not stepped, or one held there once
 * it has, comes in in its turn, taken in as it would have gone on (`TOOK_TAIL` for the last in the
 * tunnel). The tunnel ends at the far mouth's edge: its places are its way-in mouth (0) and the tiles
 * under the ground (1 to `span`). Zero-allocation.
 */
import { ACROSS, CARRY, NONE, SPAN_MOST } from "../tables.ts";
import { farInTile, otherMouth } from "../tiles.ts";
import { tunnelOf, type Wire, type Yard } from "../yard.ts";
import {
  clearTunnelSlot,
  type Delivery,
  merges,
  moves,
  owes,
  reach,
  recordExit,
  tunnelItem,
  tunnelProg,
} from "./shared.ts";

/** Whether an item at slot `k` (progress `p`) reaches the far-mouth edge (`edge`) this tick. */
const reachesFar = (k: number, p: number, v: number, len: number, edge: number, stepped: boolean): boolean =>
  stepped ? k === len - 2 && p === ACROSS : k * ACROSS + p + (p === ACROSS ? (v > ACROSS ? v - ACROSS : 0) : v) >= edge;

/** Whether the far mouth `far` has stepped this tick. */
const farStepped = (wire: Wire, far: number): boolean => wire.nodeStepped[wire.nodeOf[far] ?? -1] === wire.phase;

/**
 * Whether the tunnel has a thing that comes into its far mouth this tick: the first under the ground
 * (or in the way-in mouth) reaches the far mouth's edge. Once the tunnel has stepped, or with `now`,
 * that is one held at the edge.
 */
export function tunnelEntering(y: Yard, far: number, wire: Wire, now = false): boolean {
  const wayInTile = otherMouth(y, far);
  const tRow = wayInTile >= 0 ? tunnelOf(y, wayInTile) : -1;
  const span = tRow >= 0 ? (y.span[wayInTile] ?? 0) : 0;
  if (span <= 0) return false;
  const at = tRow * SPAN_MOST;
  const len = span + 2;
  const edge = (len - 1) * ACROSS;
  const stepped = now || farStepped(wire, far);
  const v = CARRY[y.grade[far] ?? 0] ?? 0;
  for (let u = span - 1; u >= 0; u--) {
    if (y.tunnels.under[at + u] !== NONE) return reachesFar(u + 1, y.tunnels.along[at + u] ?? 0, v, len, edge, stepped);
  }
  return y.item[wayInTile] !== NONE && reachesFar(0, y.prog[wayInTile] ?? 0, v, len, edge, stepped);
}

/**
 * Whether it is the turn of a far mouth's way in `slot` (0 the tunnel, 1 and 2 its two non-output
 * sides): it waits for whichever way's turn comes first, so long as that way has something ready
 * for it, as a joiner does (`onTurn`).
 */
export function farOnTurn(y: Yard, far: number, slot: number, wire: Wire, del: Delivery): boolean {
  if (wire.waysIn.length !== 0) return fastOnTurn(y, far, slot, wire, del);
  for (let s = (y.turn[far] ?? 0) % 3; s !== slot; s = (s + 1) % 3)
    if (s === 0 ? tunnelEntering(y, far, wire) : del.ready(y, farInTile(y, far, s), far)) return false;
  return true;
}

/**
 * `farOnTurn` in a yard where something merges fast, kept apart so a slow yard's stays as small as it
 * was: a way owed a place this tick is on its turn (`owedTurn`), and at a far mouth that merges, its
 * tunnel has a thing only where one waits at the edge, as a belt has (`farline.ts` takes the rest).
 */
function fastOnTurn(y: Yard, far: number, slot: number, wire: Wire, del: Delivery): boolean {
  if (owes(y, far, slot)) return true;
  const now = merges(wire, wire.nodeOf[far] ?? -1);
  for (let s = (y.turn[far] ?? 0) % 3; s !== slot; s = (s + 1) % 3)
    if (s === 0 ? tunnelEntering(y, far, wire, now) : del.ready(y, farInTile(y, far, s), far)) return false;
  return true;
}

/** Room on a far mouth whose ways in take turns, once it has stepped: nothing on it, and headroom. */
export const farRoom = (y: Yard, far: number, wire: Wire): boolean =>
  y.item[far] === NONE && (wire.nodeHeadroom[wire.nodeOf[far] ?? -1] ?? -1) >= 0;

/** Whether the far mouth `far`, once it has stepped, takes in a thing from its own tunnel now: room, and the tunnel's turn. */
export const takesFromTunnel = (y: Yard, far: number, wire: Wire, del: Delivery): boolean =>
  farRoom(y, far, wire) && farOnTurn(y, far, 0, wire, del);

/** Whether the tunnel of the far mouth `far` has stepped this tick (its way-in mouth is stepped after the far mouth: `stepTunnel`). */
const stepped = (wayIn: number, wire: Wire): boolean => wire.nodeStepped[wire.nodeOf[wayIn] ?? -1] === wire.phase;

/**
 * The place (0 the way-in mouth, 1 to `span` under the ground) of the thing the far mouth `far`'s own
 * tunnel brings it next this tick: the first in it, where it crosses the edge this tick and the tunnel
 * has not stepped, or where it is held at the edge once it has. -1 for none.
 */
export function farFront(y: Yard, far: number, wire: Wire): number {
  const wayIn = otherMouth(y, far);
  const span = wayIn >= 0 ? (y.span[wayIn] ?? 0) : 0;
  const row = wayIn >= 0 ? tunnelOf(y, wayIn) : -1;
  if (span <= 0 || row < 0) return -1;
  const at = row * SPAN_MOST;
  const v = CARRY[y.grade[far] ?? 0] ?? 0;
  for (let k = span; k >= 0; k--) {
    if (tunnelItem(y, wayIn, far, at, span, k) === NONE) continue;
    const p = tunnelProg(y, wayIn, far, at, span, k);
    if (stepped(wayIn, wire)) return k === span && p >= ACROSS ? k : -1;
    return k * ACROSS + p + moves(p, v) >= (span + 1) * ACROSS ? k : -1;
  }
  return -1;
}

/** How far past the far mouth's edge the thing at the tunnel's place `k` goes this tick: one held there, from the edge, as the catch-up takes it (`pullFromOwnTunnel`). */
function farOver(y: Yard, far: number, wayIn: number, k: number, wire: Wire): number {
  if (stepped(wayIn, wire)) return 0;
  const span = y.span[wayIn] ?? 0;
  const p = tunnelProg(y, wayIn, far, tunnelOf(y, wayIn) * SPAN_MOST, span, k);
  return k * ACROSS + p + moves(p, CARRY[y.grade[far] ?? 0] ?? 0) - (span + 1) * ACROSS;
}

/** Where in the far mouth `far` (its node) the next thing its own tunnel brings this tick comes to (`farFront`): -1 for none. */
export function farReach(y: Yard, far: number, node: number, wire: Wire): number {
  const k = farFront(y, far, wire);
  if (k < 0) return -1;
  const wayIn = otherMouth(y, far);
  const v = CARRY[y.grade[far] ?? 0] ?? 0;
  return reach(farOver(y, far, wayIn, k, wire), v, v, farWaited(y, far, wire), wire.nodePull[node] ?? 0);
}

/** Whether the next thing the far mouth's own tunnel brings this tick waited at its place: it may come in now. */
export function farWaited(y: Yard, far: number, wire: Wire): boolean {
  const k = farFront(y, far, wire);
  if (k < 0) return false;
  const wayIn = otherMouth(y, far);
  const span = y.span[wayIn] ?? 0;
  return tunnelProg(y, wayIn, far, tunnelOf(y, wayIn) * SPAN_MOST, span, k) >= ACROSS;
}

/**
 * Takes into the far mouth `far` the next thing its own tunnel brings this tick (`farFront`), from
 * behind, as it would have gone on: from the way-in mouth before the tunnel steps, the tunnel steps as
 * if it had (`TOOK_TAIL`). Says whether it did.
 */
export function takeFarLine(y: Yard, far: number, wire: Wire, del: Delivery, depth: number): boolean {
  const k = farFront(y, far, wire);
  if (k < 0) return false;
  const wayIn = otherMouth(y, far);
  const span = y.span[wayIn] ?? 0;
  const row = tunnelOf(y, wayIn);
  const at = row * SPAN_MOST;
  const n = tunnelItem(y, wayIn, far, at, span, k);
  const side = ((y.dir[far] ?? 0) + 2) & 3;
  if (!takesFromTunnel(y, far, wire, del)) return false;
  const over = farOver(y, far, wayIn, k, wire);
  const waited = tunnelProg(y, wayIn, far, at, span, k) >= ACROSS;
  clearTunnelSlot(y, wayIn, far, at, span, k);
  if (k === 0) del.roomBeside(y, wayIn, wire.waiting);
  const landed = del.hand(y, far, n, side, over, CARRY[y.grade[far] ?? 0] ?? 0, waited, wire, depth);
  if (!stepped(wayIn, wire)) recordExit(wire.tunnelBlocked, row, k, landed, over, waited);
  return true;
}
