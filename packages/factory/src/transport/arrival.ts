/**
 * The order things come into a fast carrier more than one thing hands into (`Wire.waysIn`, `MERGING`)
 * within a tick: it takes more than one a tick. Who comes first is the rule of every grade: where its
 * ways take turns, the one whose turn it is; where they do not (a belt fed from a side), the way the
 * tick steps first. A thing from a way later in that order may come in ahead of one from an earlier
 * way only where it is a tile or more ahead of it, so it never holds that one back (`goesFirst`): the
 * earlier way still gets every place it would have had, and no place goes empty that a thing already
 * at the edge could have filled. Zero-allocation.
 */
import { ACROSS, CARRIES, CARRY, HOLDS, NONE, SPAN_MOST, SPANS, SPLITTER } from "../tables.ts";
import { ahead, farOut, otherMouth } from "../tiles.ts";
import { tunnelOf, type Wire, type Yard } from "../yard.ts";
import { farReach, farWaited, takeFarLine } from "./farline.ts";
import { feedsTarget, firstWay, isSingle, joins, mergeSide, mergeSource, pullFromFeeder, wayRanked } from "./pull.ts";
import {
  arrivesAt,
  CAPPED,
  clearTunnelSlot,
  type Delivery,
  FEEDS,
  LEN_MASK,
  merges,
  MERGING,
  moves,
  owedOf,
  reach,
  SINGLES,
  TOOK_IN,
  TOOK_TAIL,
  tunnelItem,
  tunnelProg,
} from "./shared.ts";

/** Whether the carrier `j` (a single tile, or a belt's tail) still has room this tick. */
function roomIn(y: Yard, j: number, node: number, wire: Wire): boolean {
  return (wire.nodeHeadroom[node] ?? -1) >= 0 && (node < wire.segCount || y.item[j] === NONE);
}

/**
 * Whether a thing at another way in, reaching `a`, comes in before one coming in reaching `p`: where its
 * way comes first (`first`), unless the one coming in is a tile or more ahead of it and can go on out
 * (`on`), leaving the place behind it; where it comes later, only if it is that and can go on.
 */
const goesFirst = (a: number, p: number, first: boolean, on: boolean): boolean =>
  first ? !(on && p >= a + ACROSS) : on && a >= p + ACROSS;

/** Whether the carrier `to` has room for a thing now, as far as a carrier says: one that is not a carrier, as it takes things. */
function hasRoom(y: Yard, to: number, wire: Wire): boolean {
  const node = to < 0 ? -1 : (wire.nodeOf[to] ?? -1);
  if (to < 0 || node < 0) return to >= 0;
  if (wire.nodeStepped[node] !== wire.phase) return y.item[to] === NONE;
  const open = (wire.nodeHeadroom[node] ?? -1) >= 0;
  return (
    open && (node < wire.segCount || (SPANS[y.kind[to] ?? NONE] === 1 && (y.span[to] ?? 0) > 0) || y.item[to] === NONE)
  );
}

/**
 * Whether a thing a tile or more along the fast carrier `j` (its node) goes on out of the tile things
 * come in at this tick and leaves it free: on a belt, where its rearmost thing is two tiles in or more
 * (`segBlocked`) and what it hands to took its head (`Wire.nodeHeld`), so the line ahead is not backed
 * up; out of a carrier of one tile, where what it hands to has room.
 */
function goesOn(y: Yard, j: number, node: number, wire: Wire, del: Delivery): boolean {
  if (node < wire.segCount) return (wire.segBlocked[node] ?? 0) >= 2 && wire.nodeHeld[node] !== wire.phase;
  // A tunnel's way-in mouth, as a belt's first tile: its tunnel's rearmost thing two places in or more (`tunnelBlocked`).
  if ((y.span[j] ?? 0) > 0) return (wire.tunnelBlocked[tunnelOf(y, j)] ?? 0) >= 2;
  if (y.kind[j] !== SPLITTER) return hasRoom(y, (y.span[j] ?? 0) < 0 ? farOut(y, j) : ahead(y, j), wire);
  for (let way = 0; way < 3; way++) if (hasRoom(y, del.wayOut(y, j, way), wire)) return true;
  return false;
}

/**
 * Whether a thing a tile ahead of one from a way that comes before it may come in first (`goesFirst`):
 * where it goes on out (`goesOn`), and the line ahead is not capped by a slower one (`CAPPED`), where a
 * place taken now is one the way that comes first lacks later.
 */
const aheadGoesOn = (y: Yard, j: number, node: number, wire: Wire, del: Delivery): boolean =>
  ((wire.waysIn[node] ?? 0) & CAPPED) === 0 && goesOn(y, j, node, wire, del);

/** Where a thing reaching `r` in the carrier (its node) is placed: no further than its room this tick. */
function placed(wire: Wire, node: number, r: number): number {
  const room = wire.nodeHeadroom[node] ?? -1;
  return r < room ? r : room;
}

/** The way-in mouth of the tunnel playing as one line whose far mouth is `far`, or -1. */
function lineOf(y: Yard, far: number, wire: Wire): number {
  if (SPANS[y.kind[far] ?? NONE] !== 1 || (y.span[far] ?? 0) >= 0 || isSingle(y, far, wire)) return -1;
  const wayIn = otherMouth(y, far);
  return wayIn >= 0 && (y.span[wayIn] ?? 0) > 0 && tunnelOf(y, wayIn) >= 0 ? wayIn : -1;
}

/**
 * The thing `d` places back from the end of the belt or tunnel playing as one line that ends at `src`
 * (its node `node`): its item, or its progress with `prog`.
 */
function lineThing(y: Yard, src: number, node: number, d: number, wire: Wire, prog: boolean): number {
  if (node < wire.segCount) {
    const len = (wire.segLen[node] ?? 0) & LEN_MASK;
    const t = wire.segTiles[(wire.segStart[node] ?? 0) + len - 1 - d] ?? 0;
    return prog ? (y.prog[t] ?? 0) : (y.item[t] ?? NONE);
  }
  const wayIn = lineOf(y, src, wire);
  if (wayIn < 0) return prog ? 0 : NONE;
  const span = y.span[wayIn] ?? 0;
  const at = tunnelOf(y, wayIn) * SPAN_MOST;
  return prog ? tunnelProg(y, wayIn, src, at, span, span + 1 - d) : tunnelItem(y, wayIn, src, at, span, span + 1 - d);
}

/** How many places back from its end a thing may be taken from a belt or a tunnel playing as one line (all its tiles, both mouths and between): 0 for neither. */
function placesOf(y: Yard, src: number, node: number, wire: Wire): number {
  if (node < wire.segCount) return (wire.segLen[node] ?? 0) & LEN_MASK;
  const wayIn = lineOf(y, src, wire);
  return wayIn < 0 ? 0 : (y.span[wayIn] ?? 0) + 2;
}

/**
 * How many places back from its end the first thing on the belt or tunnel playing as one line that
 * ends at `src` is, if it crosses that end this tick and the line has not stepped: -1 for none. It looks
 * as many places back as a thing goes in a tick, as far as the line's first tile; taken from there, the
 * line steps as if it had gone on then (a belt's `TOOK_TAIL`, a tunnel's `TOOK_IN`).
 */
function crossingBack(y: Yard, src: number, wire: Wire): number {
  const node = wire.nodeOf[src] ?? -1;
  if (node < 0 || wire.nodeStepped[node] === wire.phase) return -1;
  const places = placesOf(y, src, node, wire);
  const v = CARRY[y.grade[src] ?? 0] ?? 0;
  const lim = Math.min(places, Math.ceil(v / ACROSS) + 1);
  for (let d = 0; d < lim; d++) {
    if (lineThing(y, src, node, d, wire, false) === NONE) continue;
    const p = lineThing(y, src, node, d, wire, true);
    return p + moves(p, v) >= ACROSS * (d + 1) ? d : -1;
  }
  return -1;
}

/** How far past the end of the belt or tunnel `src` (its node) its thing `d` places back goes this tick. */
function crossingOver(y: Yard, src: number, node: number, d: number, wire: Wire): number {
  const p = lineThing(y, src, node, d, wire, true);
  return p + moves(p, CARRY[y.grade[src] ?? 0] ?? 0) - ACROSS * (d + 1);
}

/** Takes the thing `d` places back on the belt or tunnel `src` into `to` now, as it would have gone on as it stepped. */
function takeCrossing(
  y: Yard,
  src: number,
  d: number,
  to: number,
  side: number,
  wire: Wire,
  del: Delivery,
  depth: number,
): void {
  const node = wire.nodeOf[src] ?? -1;
  const n = lineThing(y, src, node, d, wire, false);
  const over = crossingOver(y, src, node, d, wire);
  const waited = lineThing(y, src, node, d, wire, true) >= ACROSS;
  const vFrom = CARRY[y.grade[src] ?? 0] ?? 0;
  if (node < wire.segCount) takenFromBelt(y, node, d, landsAt(y, to, side, over, vFrom, waited, wire, del), wire, del);
  else takenFromTunnel(y, src, d, over, wire);
  wire.waiting[src] = 0;
  del.hand(y, to, n, side, over, vFrom, waited, wire, depth);
}

/** Where a thing handed into `to` by its side `side` lands past its edge, as a belt's normal exit has it (`intoMerging`): the belt keeps room behind it from there. */
function landsAt(
  y: Yard,
  to: number,
  side: number,
  over: number,
  vFrom: number,
  waited: boolean,
  wire: Wire,
  del: Delivery,
): number {
  if (vFrom <= ACROSS) return over;
  return arrivesAt(y, to, over, vFrom, waited || joins(y, to, wire.nodeOf[to] ?? -1, side, wire, del), wire);
}

/** Clears the thing `d` places back on the belt (its node) a merge took in; from its first tile, the belt steps as if it had gone on as it stepped, landing `at` past its end, and what feeds it may have room. */
function takenFromBelt(y: Yard, node: number, d: number, at: number, wire: Wire, del: Delivery): void {
  const len = (wire.segLen[node] ?? 0) & LEN_MASK;
  const t = wire.segTiles[(wire.segStart[node] ?? 0) + len - 1 - d] ?? 0;
  y.item[t] = NONE;
  y.prog[t] = 0;
  y.via[t] = 0;
  if (d !== len - 1) return;
  wire.segBlocked[node] = TOOK_TAIL | at;
  del.roomBeside(y, t, wire.waiting);
}

/**
 * Clears the thing `d` places back in the tunnel playing as one line that ends at `src`, which a merge
 * took in; from its way-in mouth, the tunnel steps as if it had gone on as it stepped, `over` past its
 * end, as a tunnel's normal exit keeps room behind it (`stepTunnelChain`).
 */
function takenFromTunnel(y: Yard, src: number, d: number, over: number, wire: Wire): void {
  const wayIn = lineOf(y, src, wire);
  const row = wayIn >= 0 ? tunnelOf(y, wayIn) : -1;
  if (row < 0) return;
  const span = y.span[wayIn] ?? 0;
  clearTunnelSlot(y, wayIn, src, row * SPAN_MOST, span, span + 1 - d);
  if (d === span + 1) wire.tunnelBlocked[row] = TOOK_IN | over;
}

/**
 * Whether the belt or tunnel playing as one line that ends at `src` has stepped this tick and holds a
 * thing at its end it was refused, for `to` whose ways take turns: it hands that at once, in its turn,
 * as a holder hands its finished piece. Where they do not, the way the tick steps first keeps its places.
 */
function heldAtEnd(y: Yard, to: number, src: number, wire: Wire, del: Delivery): boolean {
  if (!del.takesTurns(y, to)) return false;
  const node = wire.nodeOf[src] ?? -1;
  if (node < 0 || wire.nodeStepped[node] !== wire.phase || placesOf(y, src, node, wire) === 0) return false;
  return lineThing(y, src, node, 0, wire, false) !== NONE && lineThing(y, src, node, 0, wire, true) >= ACROSS;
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
  const d = crossingBack(y, src, wire);
  if (d < 0)
    return heldAtEnd(y, to, src, wire, del) ? reach(0, 0, v, true, pull) : lineThrough(y, to, node, src, wire, del);
  const node2 = wire.nodeOf[src] ?? -1;
  const waited = lineThing(y, src, node2, d, wire, true) >= ACROSS;
  return reach(crossingOver(y, src, node2, d, wire), CARRY[y.grade[src] ?? 0] ?? 0, v, waited, pull);
}

/** Takes into `to` the thing its way in `s` (from `src`) brings this tick, as `reachFrom` found it. Says whether it did. */
function takeFrom(y: Yard, to: number, s: number, src: number, wire: Wire, del: Delivery, depth: number): boolean {
  if (ownTunnel(y, to, s)) return takeFarLine(y, to, wire, del, depth);
  const side = mergeSide(y, to, s, y.kind[to] === SPLITTER);
  if (isHolder(y, src)) return pullFromFeeder(y, src, to, side, wire, del);
  const d = crossingBack(y, src, wire);
  if (d < 0) return heldAtEnd(y, to, src, wire, del) && pullFromFeeder(y, src, to, side, wire, del);
  if (!del.accepts(y, to, lineThing(y, src, wire.nodeOf[src] ?? -1, d, wire, false), side, wire)) return false;
  takeCrossing(y, src, d, to, side, wire, del, depth);
  return true;
}

/**
 * Where in `to` the thing a carrier of one tile `src` holds comes to this tick if it hands it to `to`
 * as it steps (it has not yet): -1 for none.
 */
function singleReach(y: Yard, to: number, node: number, src: number, wire: Wire, del: Delivery, deep = true): number {
  const sn = wire.nodeOf[src] ?? -1;
  if (sn < 0) return -1;
  if (wire.nodeStepped[sn] === wire.phase || y.item[src] === NONE)
    return deep ? throughReach(y, to, node, src, sn, wire, del) : -1;
  return feedsTarget(y, src, y.kind[src] ?? NONE, to, del) ? edgeReach(y, to, node, src, wire) : -1;
}

/** Where in `to` (its node) the thing the carrier of one tile `src`, not stepped yet, holds comes to as it steps: -1 where it does not reach its edge. */
function edgeReach(y: Yard, to: number, node: number, src: number, wire: Wire): number {
  const p = y.prog[src] ?? 0;
  const vs = CARRY[y.grade[src] ?? 0] ?? 0;
  const over = p + moves(p, vs) - ACROSS;
  return over < 0 ? -1 : reach(over, vs, CARRY[y.grade[to] ?? 0] ?? 0, p >= ACROSS, wire.nodePull[node] ?? 0);
}

/**
 * Where in `to` (its node) a thing comes to this tick that passes straight through the empty carrier
 * of one tile `src` (its node `sn`): one that a carrier of one tile behind it, not stepped yet, brings
 * this tick, where `src` has room to pass it on (all it has, if it has not stepped yet): -1 for none.
 * One hop: what is further back comes as it steps.
 */
function throughReach(y: Yard, to: number, node: number, src: number, sn: number, wire: Wire, del: Delivery): number {
  const room = roomOf(y, src, sn, wire);
  if (y.item[src] !== NONE || room < ACROSS || !feedsTarget(y, src, y.kind[src] ?? NONE, to, del)) return -1;
  const singles = ((wire.waysIn[sn] ?? 0) & SINGLES) >> 4;
  const isSplitter = y.kind[src] === SPLITTER;
  for (let s = 0; s < (isSplitter ? 4 : 3); s++) {
    const behind = ((singles >> s) & 1) === 0 ? -1 : mergeSource(y, src, s, isSplitter);
    const at = behind < 0 ? -1 : pushedThrough(y, to, node, src, sn, behind, ACROSS, room, wire, del);
    if (at >= 0) return at;
  }
  return -1;
}

/**
 * Whether the carrier of one tile `i` sends its next thing to `to`. A splitter tries its first way out
 * where it is set, then its ways in turn: `to`, where it comes before any way out with room now. A
 * sorter, by the way its thing sorts to; anything else, where it hands to `to`.
 */
function sendsTo(y: Yard, i: number, to: number, wire: Wire, del: Delivery): boolean {
  const k = y.kind[i] ?? NONE;
  if (k !== SPLITTER) return feedsTarget(y, i, k, to, del);
  const closed = (y.shut[i] ?? 0) | (y.ins[i] ?? 0);
  const first = (y.first[i] ?? 0) - 1;
  const turn = (y.turn[i] ?? 0) & 3;
  for (let w = -1; w < 3; w++) {
    const way = w < 0 ? first : (turn + w) % 3;
    if (way < 0 || ((closed >> way) & 1) !== 0) continue;
    const out = del.wayOut(y, i, way);
    if (out === to) return true;
    if (willHaveRoom(y, out, wire)) return false;
  }
  return false;
}

/** Whether the carrier `to` has room this tick: as `hasRoom` once it has stepped; before, unless what it holds waits at its edge. */
function willHaveRoom(y: Yard, to: number, wire: Wire): boolean {
  const node = to < 0 ? -1 : (wire.nodeOf[to] ?? -1);
  if (node < 0 || wire.nodeStepped[node] === wire.phase) return hasRoom(y, to, wire);
  return y.item[to] === NONE || (y.prog[to] ?? 0) < ACROSS;
}

/** The room the carrier of one tile `src` (its node `sn`) has this tick: all it will have, if it has not stepped yet. */
const roomOf = (y: Yard, src: number, sn: number, wire: Wire): number =>
  wire.nodeStepped[sn] === wire.phase ? (wire.nodeHeadroom[sn] ?? -1) : ACROSS + (CARRY[y.grade[src] ?? 0] ?? 0);

/**
 * Where in `to` (its node) a thing comes this tick that the carrier of one tile `behind`, not stepped
 * yet, pushes into `into` (its node `inNode`, with `room` to go) far enough to cross `cross` of it: -1
 * for none.
 */
function pushedThrough(
  y: Yard,
  to: number,
  node: number,
  into: number,
  inNode: number,
  behind: number,
  cross: number,
  room: number,
  wire: Wire,
  del: Delivery,
): number {
  if (!sendsTo(y, behind, into, wire, del)) return -1;
  const r = singleReach(y, into, inNode, behind, wire, del, false);
  const at = r < room ? r : room;
  if (at < cross) return -1;
  return reach(
    at - cross,
    CARRY[y.grade[into] ?? 0] ?? 0,
    CARRY[y.grade[to] ?? 0] ?? 0,
    false,
    wire.nodePull[node] ?? 0,
  );
}

/**
 * Where in `to` (its node) a thing comes to this tick that passes straight along the empty belt that
 * ends at `src`, not stepped yet: one a carrier of one tile at its first tile, not stepped yet, brings
 * this tick, far enough to cross the whole belt (-1 for none). One hop, as `throughReach`.
 */
function lineThrough(y: Yard, to: number, node: number, src: number, wire: Wire, del: Delivery): number {
  const sn = wire.nodeOf[src] ?? -1;
  if (!emptyLine(y, sn, wire)) return -1;
  const cross = ((wire.segLen[sn] ?? 0) & LEN_MASK) * ACROSS;
  const t0 = wire.segTiles[wire.segStart[sn] ?? 0] ?? 0;
  const room = cross + (CARRY[y.grade[t0] ?? 0] ?? 0);
  for (let s = 0; s < 3; s++) {
    const behind = mergeSource(y, t0, s, false);
    const at =
      behind >= 0 && isSingle(y, behind, wire)
        ? pushedThrough(y, to, node, t0, sn, behind, cross, room, wire, del)
        : -1;
    if (at >= 0) return at;
  }
  return -1;
}

/** Whether the belt (its node `sn`) has not stepped yet this tick and holds nothing. */
function emptyLine(y: Yard, sn: number, wire: Wire): boolean {
  if (sn < 0 || sn >= wire.segCount || wire.nodeStepped[sn] === wire.phase) return false;
  const len = (wire.segLen[sn] ?? 0) & LEN_MASK;
  const start = wire.segStart[sn] ?? 0;
  for (let k = 0; k < len; k++) if (y.item[wire.segTiles[start + k] ?? 0] !== NONE) return false;
  return true;
}

/** Whether the empty belt that ends at `src` passes a thing on into `to` this tick (`lineThrough`). */
export const lineBringsThrough = (y: Yard, to: number, src: number, wire: Wire, del: Delivery): boolean =>
  lineThrough(y, to, wire.nodeOf[to] ?? -1, src, wire, del) >= 0;

/**
 * Whether the carrier of one tile `later`, a way in of the fast merging `j` (its node) that does not take
 * turns, steps now, ahead of what a line brings through the carrier of one tile `earlier` of an earlier
 * way, which has stepped while that line has not (`drain`): as at a belt's way, only where its thing comes
 * a tile or more ahead of that line's first one this tick and can go on (`goesFirst`), or that line brings
 * nothing this tick.
 */
export function goesBeforeLine(
  y: Yard,
  j: number,
  node: number,
  earlier: number,
  later: number,
  wire: Wire,
  del: Delivery,
): boolean {
  const p = singleReach(y, j, node, later, wire, del);
  if (p < 0) return false;
  const a = throughLine(y, j, node, earlier, wire, del);
  return a < 0 || !goesFirst(placed(wire, node, a), placed(wire, node, p), true, aheadGoesOn(y, j, node, wire, del));
}

/** Where in `j` (its node) the first thing a line brings through the carrier of one tile `src`, which has stepped, comes to this tick: -1 for none. */
function throughLine(y: Yard, j: number, node: number, src: number, wire: Wire, del: Delivery): number {
  const sn = wire.nodeOf[src] ?? -1;
  const room = sn < 0 || y.item[src] !== NONE ? -1 : roomOf(y, src, sn, wire);
  if (room < ACROSS || !feedsTarget(y, src, y.kind[src] ?? NONE, j, del)) return -1;
  const first = firstThrough(y, src, sn, room, wire, del);
  const vs = CARRY[y.grade[src] ?? 0] ?? 0;
  return first < 0 ? -1 : reach(first - ACROSS, vs, CARRY[y.grade[j] ?? 0] ?? 0, false, wire.nodePull[node] ?? 0);
}

/** How far into the empty carrier of one tile `src` (its node `sn`, `room` free) the first thing a line hands it this tick comes, where it gets through it: -1 for none. */
function firstThrough(y: Yard, src: number, sn: number, room: number, wire: Wire, del: Delivery): number {
  const feeds = (wire.waysIn[sn] ?? 0) & FEEDS;
  const isSplitter = y.kind[src] === SPLITTER;
  let first = -1;
  for (let s = 0; s < (isSplitter ? 4 : 3); s++) {
    if (((feeds >> s) & 1) === 0) continue;
    const r = reachFrom(y, src, sn, mergeSource(y, src, s, isSplitter), wire, del);
    const at = r < room ? r : room;
    if (at >= ACROSS && at > first) first = at;
  }
  return first;
}

/** Whether the empty carrier of one tile `src` passes a thing on into `to` this tick (`throughReach`). */
export const bringsThrough = (y: Yard, to: number, src: number, wire: Wire, del: Delivery): boolean =>
  throughReach(y, to, wire.nodeOf[to] ?? -1, src, wire.nodeOf[src] ?? -1, wire, del) >= 0;

/** Whether the way in `s` of `j` is a far mouth's own tunnel (`farline.ts`). */
const ownTunnel = (y: Yard, j: number, s: number): boolean => s === 0 && y.kind[j] !== SPLITTER && (y.span[j] ?? 0) < 0;

/** Where in `j` the next thing its way in `s` brings this tick comes to, whatever brings it: -1 for none. */
function nextReach(y: Yard, j: number, node: number, s: number, wire: Wire, del: Delivery): number {
  const isSplitter = y.kind[j] === SPLITTER;
  if (ownTunnel(y, j, s)) return farReach(y, j, node, wire);
  const src = mergeSource(y, j, s, isSplitter);
  if (src < 0) return -1;
  if (isSingle(y, src, wire)) return singleReach(y, j, node, src, wire, del);
  return reachFrom(y, j, node, src, wire, del);
}

/**
 * Whether `j` takes in now, as it steps, what its way in `s` brings: a holder's finished piece, or a
 * belt's or tunnel's thing that waited at its edge. A thing still on its way comes as its belt steps,
 * and a carrier of one tile or a far mouth's own tunnel hands its own.
 */
function takesNow(y: Yard, j: number, s: number, wire: Wire, del: Delivery): boolean {
  const isSplitter = y.kind[j] === SPLITTER;
  if (ownTunnel(y, j, s)) return farWaited(y, j, wire);
  const src = mergeSource(y, j, s, isSplitter);
  if (src < 0 || isSingle(y, src, wire)) return false;
  if (isHolder(y, src)) return true;
  const d = crossingBack(y, src, wire);
  return d >= 0 ? lineThing(y, src, wire.nodeOf[src] ?? -1, d, wire, true) >= ACROSS : heldAtEnd(y, j, src, wire, del);
}

/**
 * For the way in `s` of `j`, after ways whose first thing this tick comes to `held` (-1 for none):
 * -2 where `j` takes from it now, else where the first thing so far comes to.
 */
function considered(y: Yard, j: number, node: number, s: number, held: number, wire: Wire, del: Delivery): number {
  const reached = s < 0 ? -1 : nextReach(y, j, node, s, wire, del);
  const a = reached < 0 ? -1 : placed(wire, node, reached);
  if (a < 0 || (held >= 0 && (a < held + ACROSS || !aheadGoesOn(y, j, node, wire, del)))) return held;
  if (takesNow(y, j, s, wire, del)) return -2;
  return held < 0 ? a : held;
}

/**
 * The way in `j` takes from next as it steps, or -1: the first, in its order (ways owed a place this
 * tick before the rest: `turnAfter`), with something this tick, if it can take that now; else one later
 * in the order that can, a tile or more ahead of that first.
 */
function nextToTake(y: Yard, j: number, node: number, turns: boolean, wire: Wire, del: Delivery): number {
  const isSplitter = y.kind[j] === SPLITTER;
  const ways = isSplitter ? 4 : 3;
  const turn = firstWay(y, j, isSplitter, del);
  const owed = turns ? owedOf(wire, node) : 0;
  let held = -1;
  for (let pass = owed === 0 ? 1 : 0; pass < 2; pass++)
    for (let r = 0; r < ways; r++) {
      const s = wayRanked(wire, node, r, turns, turn, ways);
      // The first pass the ways owed a place, the second the rest.
      if (s >= 0 && ((owed >> s) & 1) === pass) continue;
      const h = considered(y, j, node, s, held, wire, del);
      if (h === -2) return s;
      held = h;
    }
  return -1;
}

/**
 * A fast carrier more than one thing hands into, once it has stepped, takes in what has waited at its
 * ways in, in its order (`wayRanked`): where they take turns a thing from each in turn, else all the
 * first way brings before the next. It stops at a way that comes first and brings its thing itself,
 * later in the tick, unless what comes after is a tile ahead of that thing.
 */
export function takeReady(y: Yard, j: number, node: number, wire: Wire, del: Delivery): void {
  const turns = del.takesTurns(y, j);
  for (let n = 0; n < 8 && roomIn(y, j, node, wire); n++) {
    const s = nextToTake(y, j, node, turns, wire, del);
    if (s < 0 || !takeFrom(y, j, s, mergeSource(y, j, s, y.kind[j] === SPLITTER), wire, del, 0)) return;
  }
}

/** A splitter's way in (`0` behind, `1` to `3` its ways turned in) by the side a thing comes in by, turned to its own. */
const SPLITTER_SLOT = [1, 3, 0, 2] as const;
/** A joiner's (`0` behind, `1` left, `2` right). */
const JOINER_SLOT = [0, 2, 0, 1] as const;

/**
 * The turn of a joiner, or a splitter with ways turned in, `to`, once a thing came in by its side
 * `side`: the way after that one. At a fast one more than one thing hands into, a thing may come in
 * ahead of the way whose turn it is, where that way's thing comes later this tick (`goesFirst`): that
 * way is then owed a place this tick, and takes it when its thing comes, the turn staying where it is.
 * Small enough to be folded into every hand-off, as are the turns of a yard where nothing merges fast.
 */
export const turnAfter = (y: Yard, to: number, side: number, wire: Wire, del: Delivery): number =>
  wire.waysIn.length !== 0
    ? turnMerging(y, to, side, wire, del)
    : y.kind[to] === SPLITTER
      ? splitterTurn(y, to, side)
      : joinerTurn(y, to, side);

/** A joiner's next way in, once a thing came in by its side `side`, where nothing merges fast. */
const joinerTurn = (y: Yard, to: number, side: number): number =>
  ((JOINER_SLOT[(side - (y.dir[to] ?? 0)) & 3] ?? 0) + 1) % 3;

/** A splitter's, kept in its turn's upper bits beside its ways out's. */
const splitterTurn = (y: Yard, to: number, side: number): number =>
  ((((SPLITTER_SLOT[(side - (y.dir[to] ?? 0)) & 3] ?? 0) + 1) % 4) << 2) | ((y.turn[to] ?? 0) & 3);

/** `turnAfter` in a yard where something merges fast. */
function turnMerging(y: Yard, to: number, side: number, wire: Wire, del: Delivery): number {
  const isSplitter = y.kind[to] === SPLITTER;
  const rel = (side - (y.dir[to] ?? 0)) & 3;
  const slot = (isSplitter ? SPLITTER_SLOT[rel] : JOINER_SLOT[rel]) ?? 0;
  const node = wire.nodeOf[to] ?? -1;
  const next =
    merges(wire, node) && wire.nodeStepped[node] === wire.phase ? owedTurn(y, to, node, slot, wire, del) : -1;
  const after = next >= 0 ? next : (slot + 1) % (isSplitter ? 4 : 3);
  return isSplitter ? (after << 2) | ((y.turn[to] ?? 0) & 3) : after;
}

/**
 * `turnAfter` at a fast merging node (`node`) that took a thing in by its way `slot`: the ways whose
 * turn came before and whose thing still comes this tick are owed a place; one that was owed takes its
 * place leaving the turn where it is. The turn after.
 */
export function owedTurn(y: Yard, to: number, node: number, slot: number, wire: Wire, del: Delivery): number {
  const isSplitter = y.kind[to] === SPLITTER;
  const ways = isSplitter ? 4 : 3;
  const turn = firstWay(y, to, isSplitter, del) % ways;
  const owed = owedOf(wire, node);
  const next = (slot + 1) % ways;
  let add = 0;
  if (((owed >> slot) & 1) === 0)
    for (let s = turn; s !== slot; s = (s + 1) % ways) if (nextReach(y, to, node, s, wire, del) >= 0) add |= 1 << s;
  wire.nodeOwed[node] = (wire.phase << 4) | ((owed | add) & ~(1 << slot));
  return ((owed >> slot) & 1) === 0 || turn === slot ? next : turn;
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
 * Whether `to` takes the thing `n` by its side `side` (`over` past its edge at `vFrom`, having waited
 * or not), in a yard where something merges fast: first, what comes before it comes in (`comeFirst`).
 * How far past its edge it goes (`arrivesAt`), or -1 where it is refused.
 */
export function intoMerging(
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
  comeFirst(y, to, side, over, vFrom, fromWait, wire, del, depth);
  if (!del.accepts(y, to, n, side, wire)) return -1;
  if (vFrom <= ACROSS) return over;
  return arrivesAt(y, to, over, vFrom, fromWait || joins(y, to, wire.nodeOf[to] ?? -1, side, wire, del), wire);
}

/**
 * Before a thing comes into the fast merging carrier `to` by its side `side` (`over` past the edge at
 * `vFrom`, having waited or not), what its other ways in bring that comes first (`goesFirst`) comes in
 * first: a holder's finished piece, a belt's or tunnel's thing crossing this tick, its belt not stepped
 * yet. A carrier of one tile hands its own as it steps, before these (`drain`).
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
  const v = CARRY[y.grade[to] ?? 0] ?? 0;
  for (let n = 0; n < 8 && roomIn(y, to, node, wire); n++) {
    const p = placed(wire, node, reach(over, vFrom, v, fromWait, wire.nodePull[node] ?? 0));
    const s = firstBefore(y, to, node, inWay, feeds, p, wire, del);
    if (s < 0 || !takeFrom(y, to, s, mergeSource(y, to, s, isSplitter), wire, del, depth)) return;
  }
}

/**
 * The way in of `to` whose thing this tick comes before one coming in by its way `inWay` reaching `p`:
 * -1 for none. Ways owed a place this tick come first (`turnAfter`), then the rest in their order.
 */
function firstBefore(
  y: Yard,
  to: number,
  node: number,
  inWay: number,
  feeds: number,
  p: number,
  wire: Wire,
  del: Delivery,
): number {
  const all = del.takesTurns(y, to) ? owedOf(wire, node) : 0;
  const owed = all & ~(1 << inWay);
  const s = owed === 0 ? -1 : firstAmong(y, to, node, inWay, feeds & owed, p, 0, wire, del);
  return s >= 0 ? s : firstAmong(y, to, node, inWay, feeds & ~owed, p, ((all >> inWay) & 1) === 1 ? 2 : 1, wire, del);
}

/**
 * Among the ways in `feeds` of `to`, the first whose thing this tick comes before one coming in by its
 * way `inWay` reaching `p` (`goesFirst`), or -1: as ways that come before it (`mode` 0), as they come
 * in their order (1), or as ways that come after it (2).
 */
function firstAmong(
  y: Yard,
  to: number,
  node: number,
  inWay: number,
  feeds: number,
  p: number,
  mode: number,
  wire: Wire,
  del: Delivery,
): number {
  const isSplitter = y.kind[to] === SPLITTER;
  const ways = isSplitter ? 4 : 3;
  const turns = del.takesTurns(y, to);
  const turn = firstWay(y, to, isSplitter, del);
  let first = mode !== 2;
  for (let r = 0; r < ways; r++) {
    const s = wayRanked(wire, node, r, turns, turn, ways);
    if (s === inWay) first = first && mode === 0;
    else if (s >= 0 && ((feeds >> s) & 1) === 1) {
      const a = ownTunnel(y, to, s)
        ? farReach(y, to, node, wire)
        : reachFrom(y, to, node, mergeSource(y, to, s, isSplitter), wire, del);
      if (a >= 0 && goesFirst(placed(wire, node, a), p, first, aheadGoesOn(y, to, node, wire, del))) return s;
    }
  }
  return -1;
}
