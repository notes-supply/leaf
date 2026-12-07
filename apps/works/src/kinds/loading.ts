/**
 * A loading dock on the page (`routes.ts`, `docs/COUNTRY.md` 10): a deck with a hoist (`art/docks.ts`),
 * its waiting cartload stacked on it in crates as it fills. It takes things in from every side, as a
 * cart stop does, for the carts of its route; its card says in the rules' words what it holds for the
 * next cart, or that it is not joined to a cart dock yet; under it, its route in numbers and "Another
 * cart", or "Send to…" (`route-card.ts`). The dock has it once you hold an outpost.
 */
import { CART_HOLDS, ringSize, WAITING, type Yard } from "@sequoia-leaf/factory";
import { BARK } from "@sequoia-leaf/kit/palette.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { dockSprites, fillOf } from "../art/docks.ts";
import type { KindPage } from "./kind.ts";
import { routeActions, routeBlocks } from "./route-card.ts";

/** What waits on the loading dock on tile `i` for the next cart of its route: none while it is joined to none. */
const waiting = (y: Yard, i: number): number => {
  const r = y.routes.find((q) => q.from === y.site && q.load === i);
  return r === undefined ? 0 : ringSize(r, WAITING);
};

export const loading: KindPage = {
  dock: 26,
  picture: () => must(dockSprites().loading[0], "loading dock").c,
  draw(_art, y, at) {
    const s = dockSprites().loading[at.real ? fillOf(waiting(y, at.i), CART_HOLDS) : 0];
    if (s) at.stand(s, at.cx, at.foot, at.z, at.a);
    return at.foot - 20;
  },
  map: [BARK[3], BARK[1]],
  dot: BARK[3],
  cart: true,
  standing: {
    blocks: (p, hands) => (hands === undefined ? [] : routeBlocks(p.x, p.y, true, hands)),
    more: (_art, p, hands) => routeActions(p.x, p.y, true, hands),
  },
};
