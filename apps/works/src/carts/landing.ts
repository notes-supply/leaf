/**
 * A cart at the end of its way, at a gate (`docs/COUNTRY.md` 10; the rules' `cartAt`, which holds it
 * there 5 seconds: its `stand`, 0 to 1):
 *
 * - **The landing.** A small timber stage by the gate on the cart's side of the road, a step beyond
 *   where it stands, where a load is set down and taken up: part of the gate, drawn where a route the
 *   page knows ends (`landingBeside`), nothing to place or own.
 * - **The load going off or on.** While a cart stands, its crates hop between its tail and the
 *   landing, `CRATES` of them one after another (`cratesAt`): off at the far gate, the cart drawn
 *   loaded until the last is off; on at the near one, drawn loaded once the last is on (`loadedAt`).
 *   What comes off waits on the landing until the cart goes; what goes on waits there until it hops.
 * - **The line.** On a short route, carts that would come too close wait in a line behind the one
 *   standing at the near gate (`behind`, the carts ahead): each set back along the road a cart's
 *   length a place, facing the gate (`lineAlong`).
 */

/** How many crates hop at a stand, when each leaves (a share of the stand) and how long a hop takes. */
export const CRATES = 3;
const LEAVE = [0.05, 0.3, 0.55] as const;
const HOP = 0.25;
/** How far beyond a standing cart the landing is, across the road, in pixels; and how far behind its middle its tail is. */
export const LANDING_BEYOND = 16;
const TAIL = 9;
/** How high a crate rides on a cart's bed, and on the landing, and how high it flies between, in pixels. */
const BED = 10;
const STAGE = 5;
const ARC = 8;
/** How far apart the crates sit on the landing, along the road, in pixels: side by side, not one on another. */
const APART = 5;
/** A place in line, in tiles: a cart's length and a little. */
export const LINE_GAP = 2.75;

/** A place, and which way the road goes there (a step along it, as long as one). */
export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly hx: number;
  readonly hy: number;
}

/** The landing beside a cart standing at `at` facing (`hx`, `hy`): across the road, on its right, a step beyond it. */
export const landingBeside = (at: Spot): { readonly x: number; readonly y: number } => ({
  x: at.x - at.hy * LANDING_BEYOND,
  y: at.y + at.hx * LANDING_BEYOND,
});

/** How far along its route (0 to 1) a cart waiting in line stands, `behind` carts ahead of it, on a route `length` tiles long. */
export const lineAlong = (behind: number, length: number): number =>
  Math.min(1, (behind * LINE_GAP) / Math.max(1, length));

/** Whether a cart standing at a gate (`far`: the far one) is drawn loaded `stand` through its stand. */
export function loadedAt(stand: number, far: boolean): boolean {
  const last = (LEAVE[CRATES - 1] ?? 0) + (far ? 0 : HOP);
  return far ? stand < last : stand >= last;
}

/**
 * Where each crate of a standing cart's load is drawn `stand` through its stand, and how high it is
 * off the ground (its foot on the page; `z` the depth to draw it at): from the cart's tail to the
 * landing at the far gate, the other way at the near one; waiting where it was before it hops, and
 * where it went after.
 */
export function cratesAt(
  cart: Spot,
  stand: number,
  far: boolean,
): readonly { readonly x: number; readonly y: number; readonly z: number }[] {
  const tail = { x: cart.x - cart.hx * TAIL, y: cart.y - cart.hy * TAIL };
  const out: { x: number; y: number; z: number }[] = [];
  for (let k = 0; k < CRATES; k++) {
    // Each its own place on the landing, side by side along the road.
    const mid = landingBeside(cart);
    const along = (k - (CRATES - 1) / 2) * APART;
    const landing = { x: mid.x + cart.hx * along, y: mid.y + cart.hy * along };
    const [from, to, up0, up1] = far ? [tail, landing, BED, STAGE] : [landing, tail, STAGE, BED];
    const u = Math.min(1, Math.max(0, (stand - (LEAVE[k] ?? 0)) / HOP));
    // On the cart it is part of the cart's picture until it leaves; once on the cart, part of it again.
    if (far ? u <= 0 : u >= 1) continue;
    const x = from.x + (to.x - from.x) * u;
    const ground = from.y + (to.y - from.y) * u;
    const up = up0 + (up1 - up0) * u + Math.sin(u * Math.PI) * ARC;
    out.push({ x, y: ground - up, z: ground + 1 });
  }
  return out;
}
