/**
 * Whether a carrier of one tile, a way in of a fast merge that does not take turns, steps behind it
 * (`junction.ts`'s `drain`) before a line of an earlier way has brought its things this tick: only where
 * its thing comes a tile or more ahead of that line's first one and can go on (`goesFirst`), as a later
 * line's thing comes in first (`arrival.ts`'s `comeFirst`). Zero-allocation.
 */
import { ACROSS, CARRY, NONE, SPANS, SPLITTER } from "../tables.ts";
import type { Wire, Yard } from "../yard.ts";
import { aheadGoesOn, goesFirst } from "./ahead.ts";
import { nextReach, placed, reachFrom, roomOf, singleReach, waits } from "./arrival.ts";
import { feedsTarget, mergeSource } from "./pull.ts";
import { capped, type Delivery, FEEDS, fullBefore, reach } from "./shared.ts";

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
  return (
    a < 0 || !goesFirst(placed(wire, node, a), placed(wire, node, p), true, aheadGoesOn(y, j, node, true, wire, del))
  );
}

/**
 * Whether the carrier of one tile `later`, a way in of the fast merging `j` (its node) that does not take
 * turns, steps now, before the belt or tunnel of an earlier way `s`, which has not stepped (`drain`): as a
 * later line's thing comes first (`comeFirst`), only where its thing comes a tile or more ahead of that
 * line's first one this tick and can go on (`goesFirst`).
 */
export function goesBeforeWay(
  y: Yard,
  j: number,
  node: number,
  s: number,
  later: number,
  wire: Wire,
  del: Delivery,
): boolean {
  const a = nextReach(y, j, node, s, wire, del);
  const p = a < 0 ? -1 : singleReach(y, j, node, later, wire, del);
  if (p < 0) return false;
  const full = capped(wire, node) && fullBefore(waits(y, j, s, wire, del), 1);
  return !goesFirst(placed(wire, node, a), placed(wire, node, p), true, aheadGoesOn(y, j, node, full, wire, del));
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

/** Wakes the carriers of one tile that hand to `j` (its ways `singles`), so each steps in its own place this tick. */
export function wakeSingles(y: Yard, j: number, singles: number, isSplitter: boolean, wire: Wire): void {
  for (let s = 0; s < (isSplitter ? 4 : 3); s++) {
    const src = ((singles >> s) & 1) === 0 ? -1 : mergeSource(y, j, s, isSplitter);
    if (src >= 0) wire.waiting[src] = 0;
  }
}

/** Whether `j` is a tunnel's way-in mouth. */
export const isWayIn = (y: Yard, j: number): boolean => SPANS[y.kind[j] ?? NONE] === 1 && (y.span[j] ?? 0) > 0;
