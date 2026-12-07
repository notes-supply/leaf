/**
 * Whether a thing that comes in ahead of another at a fast merge may go first: it goes on out of the tile
 * things come in at (`goesOn`), and where the line ahead runs into a slower one (`CAPPED`), the ways
 * before it are not full (`aheadGoesOn`). Read by `arrival.ts` and `beforeline.ts`. Zero-allocation.
 */
import { ACROSS, NONE, SPANS, SPLITTER } from "../tables.ts";
import { ahead, farOut } from "../tiles.ts";
import { tunnelOf, type Wire, type Yard } from "../yard.ts";
import { CAPPED, type Delivery } from "./shared.ts";

/**
 * Whether a thing at another way in, reaching `a`, comes in before one coming in reaching `p`: where its
 * way comes first (`first`), unless the one coming in is a tile or more ahead of it and can go on out
 * (`on`), leaving the place behind it; where it comes later, only if it is that and can go on.
 */
export const goesFirst = (a: number, p: number, first: boolean, on: boolean): boolean =>
  first ? !(on && p >= a + ACROSS) : on && a >= p + ACROSS;

/** Whether the carrier `to` has room for a thing now, as far as a carrier says: one that is not a carrier, as it takes things. */
export function hasRoom(y: Yard, to: number, wire: Wire): boolean {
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
export function goesOn(y: Yard, j: number, node: number, wire: Wire, del: Delivery): boolean {
  if (node < wire.segCount) return (wire.segBlocked[node] ?? 0) >= 2 && wire.nodeHeld[node] !== wire.phase;
  // A tunnel's way-in mouth, as a belt's first tile: its tunnel's rearmost thing two places in or more (`tunnelBlocked`).
  if ((y.span[j] ?? 0) > 0) return (wire.tunnelBlocked[tunnelOf(y, j)] ?? 0) >= 2;
  if (y.kind[j] !== SPLITTER) return hasRoom(y, (y.span[j] ?? 0) < 0 ? farOut(y, j) : ahead(y, j), wire);
  for (let way = 0; way < 3; way++) if (hasRoom(y, del.wayOut(y, j, way), wire)) return true;
  return false;
}

/**
 * Whether a thing a tile ahead of one from a way that comes before it may come in first (`goesFirst`):
 * where it goes on out (`goesOn`), and where the line ahead is capped by a slower one (`CAPPED`), only
 * where the ways that come before it are not `full` (`fullBefore`). Ways whose things wait, or more
 * than one bringing a thing this tick, may bring as much as the slower line passes, and a place taken
 * from them now is one they lack later; one way that brings a thing and does not wait leaves places
 * the slower line would pass empty.
 */
export const aheadGoesOn = (y: Yard, j: number, node: number, full: boolean, wire: Wire, del: Delivery): boolean =>
  (((wire.waysIn[node] ?? 0) & CAPPED) === 0 || !full) && goesOn(y, j, node, wire, del);
