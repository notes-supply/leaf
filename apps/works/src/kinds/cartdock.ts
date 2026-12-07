/**
 * A cart dock on the page (`routes.ts`, `docs/COUNTRY.md` 10): a deck with an open hopper and a spare
 * wheel of the cart's (`art/docks.ts`), heaped as what came by cart fills it. It gives what came onto
 * the belt ahead, the way its brass pointer shows, and its card turns it; its card says in the rules'
 * words how much has come, or that it is not joined to a loading dock yet; under it, its route in
 * numbers and "Another cart", or which of your yards could send here (`route-card.ts`). The dock
 * has it once you hold an outpost.
 */
import { ARRIVED, CART_HOLDS, ringSize, type Yard } from "@sequoia-leaf/factory";
import { EARTH } from "@sequoia-leaf/kit/palette.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { dockSprites, fillOf } from "../art/docks.ts";
import type { KindPage } from "./kind.ts";
import { routeActions, routeBlocks } from "./route-card.ts";

/** What has come by cart to the cart dock on tile `i`, waiting to be given on: none while it is joined to none. */
const arrived = (y: Yard, i: number): number => {
  const r = y.routes.find((q) => q.to === y.site && q.drop === i);
  return r === undefined ? 0 : ringSize(r, ARRIVED);
};

export const cartdock: KindPage = {
  dock: 27,
  picture: () => must(dockSprites().cartdock[0], "cart dock").c,
  draw(_art, y, at) {
    const s = dockSprites().cartdock[at.real ? fillOf(arrived(y, at.i), CART_HOLDS) : 0];
    if (s) at.stand(s, at.cx, at.foot, at.z, at.a);
    return at.foot - 20;
  },
  pointer: "holding",
  faces: true,
  map: [EARTH[2], EARTH[0]],
  dot: EARTH[2],
  standing: {
    blocks: (p, hands) => (hands === undefined ? [] : routeBlocks(p.x, p.y, false, hands)),
    more: (_art, p, hands) => routeActions(p.x, p.y, false, hands),
  },
};
