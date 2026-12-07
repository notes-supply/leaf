/**
 * What a dock shows of its route's carts, which stop at the gate, often far from it and out of view
 * (`docs/COUNTRY.md` 10; the rules' `cartAt`):
 *
 * - **Its bell** swings while a cart of its route stands at the gate for it: at the far end, the
 *   cart dock's, as the load comes off; at the near end, the loading dock's, as the next goes on.
 * - **A burst.** When a load comes in, the cart dock's hatch is open and what it gives on comes up
 *   through it and hops onto the belt, each as the rules hand it on; when a cart takes its load, the
 *   loading dock's cartload hops up off its deck and is gone.
 *
 * Only in the yard you build in (`Drawn.own`): a neighbour's yard drawn round you shows its docks at
 * rest.
 */
import {
  ARRIVED,
  cartAt,
  DX,
  DY,
  isItem,
  ringSize,
  type Route,
  routeAt,
  WAITING,
  type Yard,
} from "@sequoia-leaf/factory";

import { BELL_AT, bellSprites, crateSprite } from "../art/docks.ts";
import { hop } from "../art/hops.ts";
import type { Art } from "../art/index.ts";
import type { Drawn } from "./kind.ts";

/** A dock's end of its route: the loading dock's (`load`, where a cart takes its load) or the cart dock's. */
export const routeOf = (y: Yard, i: number, load: boolean): Route | null => routeAt(y, i, load);

/** What waits at a dock now: on the loading dock for the next cart, or come to the cart dock by cart. */
export const heldAt = (y: Yard, i: number, load: boolean): number => {
  const r = routeOf(y, i, load);
  return r === null ? 0 : ringSize(r, load ? WAITING : ARRIVED);
};

/** How far through its stand a cart of the route is, standing at the gate for this end (`load`: the loading end), 0 to 1; null while none stands there. */
export function standing(r: Route, tick: number, load: boolean): number | null {
  for (let c = 0; c < r.carts; c++) {
    const p = cartAt(r, c, tick);
    if (p.stand !== null && p.along === (load ? 0 : 1)) return p.stand;
  }
  return null;
}

/** Swings per second of a ringing bell. */
const SWINGS = 2.2;

/** Draws a dock's bell where it hangs: at rest, or swinging while a cart of its route stands at the gate for it. */
export function bell(y: Yard, at: Drawn, load: boolean): void {
  const r = at.real && at.own ? routeOf(y, at.i, load) : null;
  const rings = r !== null && standing(r, y.tick, load) !== null;
  const lean = rings ? Math.round(Math.sin(at.t * SWINGS * 2 * Math.PI)) : 0;
  const s = bellSprites()[lean === 0 ? 0 : lean < 0 ? 1 : 2];
  if (s) at.stand(s, at.cx + BELL_AT.x, at.foot + BELL_AT.y, at.z + 0.2, at.a);
}

/** What each dock of the yard you build in held last frame, by its yard and tile: what has gone since is what hops. */
const held = new Map<string, number>();

/** How many things have gone from a dock (by its key) since it was last looked at, holding `now`: none the first time, or where it has filled. */
export function goneSince(key: string, now: number): number {
  const was = held.get(key);
  held.set(key, now);
  return was === undefined || was <= now ? 0 : was - now;
}

/** The most things sent hopping a frame from one dock, and how far apart they leave, in seconds. */
const BURST = { most: 8, apart: 0.05 } as const;

/**
 * A dock's burst: how much it has given on, or had taken, since the last frame. The cart dock's things
 * come up through its hatch and hop onto the belt ahead, as each is handed on; a cart taking its load
 * from the loading dock sends its crates hopping up off the deck.
 */
export function burst(art: Art, y: Yard, at: Drawn, load: boolean): void {
  if (!at.real || !at.own) return;
  // A loading dock fills a thing at a time and is emptied a cartload at once; a cart dock the other way.
  const gone = Math.min(BURST.most, goneSince(`${y.site ?? "home"}:${at.i}`, heldAt(y, at.i, load)));
  if (gone === 0) return;
  const [x, top] = [(at.i % y.land.w) * 16 + 8, Math.floor(at.i / y.land.w) * 16 + 8];
  for (let k = 0; k < gone; k++) {
    const t = at.t + k * BURST.apart;
    if (load) hop({ pic: crateSprite(), x, y: top - 6, dx: 0, dy: -1, far: 16, high: 3, takes: 0.5, t });
    else {
      const pic = isItem(at.out) ? art.item(at.out) : crateSprite();
      hop({ pic, x, y: top - 3, dx: DX[at.d], dy: DY[at.d], far: 12, high: 9, takes: 0.32, t });
    }
  }
}
