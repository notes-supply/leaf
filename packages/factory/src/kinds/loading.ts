/**
 * A loading dock (`routes.ts`): takes anything in from any side for the carts of its route, to a town
 * or to a cart dock in another of the player's yards, as many things as a cart holds, in the order
 * they come; with no route yet, nothing. Tier 2's commission opens it.
 */
import { kind } from "./kind.ts";
import { anything, everySide } from "./line.ts";
import { CART_HOLDS, push, ringSize, routeAt, WAITING } from "./rings.ts";
import { as } from "./say.ts";

export const loading = kind({
  name: "loading",
  info: {
    name: "Loading dock",
    cost: 500,
    draw: 0,
    gives: 0,
    what: "Takes items in from any side for the carts of its route. Send it to a town, and carts take what it holds along the road.",
  },
  rules: {
    sides: everySide,
    wants: anything,
    room: (_k, y, i) => {
      const r = routeAt(y, i, true);
      return r !== null && ringSize(r, WAITING) < CART_HOLDS;
    },
    give: (_k, y, i, n) => {
      const r = routeAt(y, i, true);
      if (r !== null) push(r, WAITING, n);
    },
    notNow: (_k, y, i) =>
      routeAt(y, i, true) === null ? "The loading dock is not sending anywhere: press Send to on it." : null,
    condition: (_k, y, i) => as(routeAt(y, i, true) === null ? "idle" : "giving"),
    words: (_k, y, i) => {
      const r = routeAt(y, i, true);
      return {
        line:
          r === null
            ? "Not sending anywhere yet."
            : `Holds ${ringSize(r, WAITING)} of ${CART_HOLDS} for the next cart.`,
      };
    },
  },
});
