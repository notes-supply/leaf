/**
 * From where a free home plot may be claimed: one rule, which a page offers Claim by and the world
 * takes a claim by, so that the two cannot disagree.
 *
 * A character may claim a free home plot **from on it, or from at its gate**: within `GATE_REACH`
 * tiles of the middle of the gate's tile, whatever ground that is (the lane, the wild, the corner
 * of the plot across the lane). So whether somebody who came to a plot may claim it never hangs on
 * the pixel they, or the vehicle that brought them, came to rest at: a vehicle that draws up a
 * little short of the end of its way, or runs a little past it, is at the gate still.
 *
 * It lets nobody claim a plot from afar: the reach is a few tiles of one gate, a claim names its
 * plot, and a plot is claimed once. Where two free plots' gates are both within reach (they face
 * each other across a lane), either may be claimed from there; a page offers the one its player
 * was going to, else the one stood on, else the nearer gate's (`gatesNear`).
 */
import type { Parcel } from "./parcels.ts";
import type { Plan } from "./plan.ts";

/**
 * Tiles: how near the middle of a home plot's gate a character is at that gate. A vehicle comes to
 * rest within a tile of the end of its way, and a way to a plot ends on its gate; three tiles is
 * that with room to spare.
 */
export const GATE_REACH = 3;

/** How far a place is from the middle of a parcel's gate, squared, in tiles; infinite for a parcel with no gate. */
function fromGate(parcel: Parcel, x: number, y: number): number {
  if (parcel.gate === null) return Number.POSITIVE_INFINITY;
  const [dx, dy] = [parcel.gate.x + 0.5 - x, parcel.gate.y + 0.5 - y];
  return dx * dx + dy * dy;
}

/**
 * Whether a character at a place (tiles, and parts of one) is where a home plot may be claimed
 * from: on it, or at its gate (`GATE_REACH`). It says nothing of whether the plot is free or the
 * player may have one: that is the caller's to know.
 */
export function mayClaimFrom(layout: Plan, x: number, y: number, parcel: Parcel): boolean {
  if (parcel.kind !== "home") return false;
  if (layout.siteAt(Math.floor(x), Math.floor(y)) === parcel) return true;
  return fromGate(parcel, x, y) <= GATE_REACH * GATE_REACH;
}

/**
 * The home parcels at whose gates a place is (`GATE_REACH`), the nearest gate first, and of two as
 * near the one with the lower number. Only parcels the plan knows: none is worked out for it.
 */
export function gatesNear(layout: Plan, x: number, y: number): Parcel[] {
  const found = new Map<number, Parcel>();
  // A gate is a tile of its own parcel, or beside one: every parcel with a gate within reach has a tile within a tile more.
  const far = GATE_REACH + 1;
  const [tx, ty] = [Math.floor(x), Math.floor(y)];
  for (let dy = -far; dy <= far; dy++)
    for (let dx = -far; dx <= far; dx++) {
      const parcel = layout.siteAt(tx + dx, ty + dy);
      if (parcel !== undefined && parcel.kind === "home" && fromGate(parcel, x, y) <= GATE_REACH * GATE_REACH)
        found.set(parcel.n, parcel);
    }
  return [...found.values()].toSorted((a, b) => fromGate(a, x, y) - fromGate(b, x, y) || a.n - b.n);
}
