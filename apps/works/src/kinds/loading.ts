/**
 * A loading dock on the page (`routes.ts`): a deck with a hoist (`art/docks.ts`),
 * its waiting cartload stacked on it in crates as it fills, which hop up off it as a cart takes them;
 * its bell swings while a cart of its route stands at the gate for its load (`docking.ts`). It takes
 * things in from every side, as a cart stop does, for the carts of its route; its card says in the
 * rules' words what it holds for the next cart, or that it is not joined to a cart dock yet; under it,
 * its route in numbers and a choice of carts, or "Send to…" (`route-card.ts`). The dock has it once you hold
 * an outpost.
 */
import { CART_HOLDS } from "@sequoia-leaf/factory";
import { BARK } from "@sequoia-leaf/kit/palette.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { dockSprites, fillOf } from "../art/docks.ts";
import { bell, burst, heldAt } from "./docking.ts";
import type { KindPage } from "./kind.ts";
import { dockSale, routeActions, routeBlocks, routeStats } from "./route-card.ts";

export const loading: KindPage = {
  dock: 26,
  picture: () => must(dockSprites().loading[0], "loading dock").c,
  draw(art, y, at) {
    const s = dockSprites().loading[at.real ? fillOf(heldAt(y, at.i, true), CART_HOLDS) : 0];
    if (s) at.stand(s, at.cx, at.foot, at.z, at.a);
    bell(y, at, true);
    burst(art, y, at, true);
    return at.foot - 20;
  },
  map: [BARK[3], BARK[1]],
  dot: BARK[3],
  cart: true,
  standing: {
    trouble: (p, hands) => (hands ? dockSale(p.x, p.y, hands) : []),
    blocks: (p, hands) => (hands === undefined ? [] : routeBlocks(p.x, p.y, true, hands, p.straight)),
    stats: (p, hands) => (hands === undefined ? [] : routeStats(p.x, p.y, true, hands)),
    more: (_art, p, hands) => routeActions(p.x, p.y, true, hands),
  },
};
