/**
 * A cart dock on the page (`routes.ts`): a landing with a hatch (`art/docks.ts`),
 * shut until a load comes; then open, what came rising in it as it fills, and coming up through it
 * and hopping onto the belt ahead as it is handed on, the way its brass pointer shows (its card turns
 * it). Its bell swings while a cart of its route stands at the gate (`docking.ts`). Its card says in
 * the rules' words how much has come, or that it is not joined to a loading dock yet; under it, its
 * route in numbers and a choice of carts, or which of your yards could send here (`route-card.ts`). The
 * dock has it once you hold an outpost.
 */
import { CART_HOLDS, NONE } from "@sequoia-leaf/factory";
import { EARTH } from "@sequoia-leaf/kit/palette.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { dockSprites, fillOf } from "../art/docks.ts";
import { bell, burst, heldAt } from "./docking.ts";
import type { KindPage } from "./kind.ts";
import { routeActions, routeBlocks, routeStats, routeTrouble } from "./route-card.ts";

export const cartdock: KindPage = {
  dock: 27,
  picture: () => must(dockSprites().cartdock[0], "cart dock").c,
  draw(art, y, at) {
    // Open while what came waits in it, or one thing is ready to hand on.
    const fill = at.real ? Math.max(fillOf(heldAt(y, at.i, false), CART_HOLDS), at.out === NONE ? 0 : 1) : 0;
    const s = dockSprites().cartdock[fill];
    if (s) at.stand(s, at.cx, at.foot, at.z, at.a);
    bell(y, at, false);
    burst(art, y, at, false);
    return at.foot - 20;
  },
  pointer: "holding",
  faces: true,
  map: [EARTH[2], EARTH[0]],
  dot: EARTH[2],
  standing: {
    said: (p) => (p.state === "idle" ? "No route yet." : (p.line ?? "")),
    blocks: (p, hands) => (hands === undefined ? [] : routeBlocks(p.x, p.y, false, hands)),
    stats: (p, hands) => (hands === undefined ? [] : routeStats(p.x, p.y, false, hands)),
    trouble: (p, hands) => (hands === undefined ? [] : routeTrouble(p.x, p.y, p.straight, hands)),
    more: (_art, p, hands) => routeActions(p.x, p.y, false, hands),
  },
};
