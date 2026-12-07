/**
 * What a dock shows of its route's carts, which stop at the gate, often far from it and out of view
 * (`docs/COUNTRY.md` 10; the rules' `cartAt`):
 *
 * - **Its bell** swings while a cart of its route stands at the gate for it: at the far end, the
 *   cart dock's, as the load comes off; at the near end, the loading dock's, as the next goes on.
 * - **A burst**, only ever a cart's load (`bursting`): what a cart's stand at the gate brings the cart
 *   dock comes up through its hatch and hops onto the belt, each as the rules hand it on; as a cart that
 *   stood at the gate leaves with its load, the loading dock's cartload hops up off its deck. A dock
 *   that empties with no cart (its route given up or ended) shows nothing.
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

/** What each dock of the yard you build in held last frame, and (a cart dock's) whether what it holds a cart's stand brought it, by its yard and tile. */
const kept = new Map<string, { readonly held: number; readonly brought: boolean }>();

/** Ticks back from now in which a cart that stood at the loading gate has just left with its load (it leaves as its stand ends). */
const JUST_LEFT = [1, 5, 10] as const;

/**
 * How many things a dock's burst sends hopping now, holding `now` at the yard's `tick` on its route
 * `r`: only ever a cart's load. The cart dock's: what it has handed on since it was last looked at, of
 * what a cart's stand at its gate brought it (its count rose while a cart stood there). The loading
 * dock's: what went from it as a cart that stood at its gate left with it. None with no route (given up
 * or ended: the dock empties with no cart), the first time it is looked at, or as it fills.
 */
export function bursting(key: string, r: Route | null, tick: number, now: number, load: boolean): number {
  const was = kept.get(key);
  if (r === null) {
    kept.delete(key);
    return 0;
  }
  const fell = was === undefined ? 0 : Math.max(0, was.held - now);
  if (load) {
    kept.set(key, { held: now, brought: false });
    return JUST_LEFT.some((g) => standing(r, tick - g, true) !== null) ? fell : 0;
  }
  const rose = was !== undefined && now > was.held && standing(r, tick, false) !== null;
  kept.set(key, { held: now, brought: now > 0 && ((was?.brought ?? false) || rose) });
  return was?.brought === true || rose ? fell : 0;
}

/** The most things sent hopping a frame from one dock, and how far apart they leave, in seconds. */
const BURST = { most: 8, apart: 0.05 } as const;

/**
 * A dock's burst (`bursting`): the cart dock's things come up through its hatch and hop onto the belt
 * ahead, as each is handed on; a cart leaving with its load from the loading dock sends its crates
 * hopping up off the deck.
 */
export function burst(art: Art, y: Yard, at: Drawn, load: boolean): void {
  if (!at.real || !at.own) return;
  const key = `${y.site ?? "home"}:${at.i}`;
  const gone = Math.min(BURST.most, bursting(key, routeOf(y, at.i, load), y.tick, heldAt(y, at.i, load), load));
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
