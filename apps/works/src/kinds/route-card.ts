/**
 * What a dock's card says of its route (`docs/COUNTRY.md` 10), in the rules' numbers, so that another
 * cart at its price is a choice a player can weigh:
 *
 * - Joined: where it goes or comes from and the road's length; how many carts, what a cart carries and
 *   its time there and back with its stands, so how often one leaves (`cartEvery`); until its carts
 *   begin (`CARTS_WAIT` after the join), how long until the first leaves; what is on the road now, and
 *   what waits at the far end. "Buy a cart" with its price, and how often one would leave with it; at
 *   the most a route of its length has (`cartsMost`), the rules' words.
 * - A loading dock not joined: "Send to…" (`offering.ts`), and that the first cart leaves `CARTS_WAIT`
 *   after the docks are joined.
 * - A cart dock not joined: "Nothing is sent here yet", and which of your other yards have a loading
 *   dock free to send here.
 *
 * What a card reads of the yard comes through its hands (`RouteHands`; `sends/docks.ts` reads it for
 * the page), as everything a card does, so a kind's module reaches no yard.
 */
import { CART_HOLDS, CART_STANDS, cartEvery, CARTS_WAIT, cartsMostWords, TICK_MS } from "@sequoia-leaf/factory";
import { amount } from "@sequoia-leaf/kit/dom.ts";
import type { Action, Block } from "@sequoia-leaf/kit/face.ts";
import { tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";

/** A yard of yours as a sentence goes from it (`nameWords`): "home", "the outpost in Stonehill". */
export const fromWords = (name: string): string =>
  name === "Home" ? "home" : `the ${name.charAt(0).toLowerCase()}${name.slice(1)}`;

/** A route as a dock's card says it: its own name (`Route.id`, what Leaf knows it by), the far yard's name, the road, carts, what is where, and the next cart's price. */
export interface RouteView {
  readonly route: number;
  readonly far: string;
  readonly length: number;
  readonly carts: number;
  /** A cart's time there and back, its stands with it, in seconds. */
  readonly round: number;
  /** Seconds until its first cart leaves, while its carts have not begun (`CARTS_WAIT` after the join); else 0. */
  readonly begins: number;
  readonly waiting: number;
  readonly onRoad: number;
  readonly arrived: number;
  readonly price: number | null;
  readonly short: number;
}

/** A dock as its card says it: its route, or none and (for a cart dock) the names of your other yards with a loading dock free to send here. */
export type DockView = { readonly joined: RouteView } | { readonly joined: null; readonly loading: readonly string[] };

/** What a dock's card reads and does through its hands. */
export interface RouteHands {
  /** The dock on tile (`x`, `y`) of the yard you build in, a loading dock (`load`) or a cart dock. */
  dockAt(x: number, y: number, load: boolean): DockView;
  /** Opens "Send to…" for the loading dock there. */
  send(x: number, y: number): void;
  /** Buys the route of a name another cart at the price its card shows. */
  cart(route: number, price: number): void;
  refuse(why: string): void;
}

/** The first cart's wait after a join, as a sentence says it: "3 minutes". */
export const CARTS_WAIT_WORDS = `${(CARTS_WAIT * TICK_MS) / 60_000} minutes`;

/** "every 17 s": how often one of a route's carts leaves with `carts` of them, as the rules say (`cartEvery`). */
const every = (r: RouteView, carts: number): string => timeText(cartEvery(r.length, carts));
/** "5 s": a cart's stand at each end. */
const STAND = timeText((CART_STANDS * TICK_MS) / 1000);

/** The route's numbers: the road, the carts and how often one leaves, what is on the road and at the far end. */
function joinedBlocks(r: RouteView, load: boolean): Block[] {
  const way = load ? `Sends to ${fromWords(r.far)}` : `Comes from ${fromWords(r.far)}`;
  const far = load
    ? `At the cart dock there, waiting to go on: ${whole(r.arrived)}.`
    : `At the loading dock there, waiting for a cart: ${whole(r.waiting)} of ${whole(CART_HOLDS)}.`;
  return [
    { body: `${way}: ${tilesText(r.length)} of road.` },
    {
      body: `${whole(r.carts)} carts. A cart carries ${whole(CART_HOLDS)} things and takes ${timeText(r.round)} there and back, standing ${STAND} at each end, so one leaves every ${every(r, r.carts)}.`,
    },
    ...(r.begins > 0 ? [{ body: `The first cart leaves in ${timeText(r.begins)}.` }] : []),
    { body: `On the road: ${whole(r.onRoad)} things. ${far}` },
    ...(r.price === null ? [{ body: `${cartsMostWords(r.length)}.` }] : []),
  ];
}

/** A dock's blocks about its route: its numbers, or that it is not joined yet. */
export function routeBlocks(x: number, y: number, load: boolean, hands: RouteHands): Block[] {
  const d = hands.dockAt(x, y, load);
  if (d.joined !== null) return joinedBlocks(d.joined, load);
  if (load)
    return [
      { body: "Not sending anywhere yet. Send to… lists your other yards, and joins this dock to a cart dock there." },
      { body: `The first cart leaves ${CARTS_WAIT_WORDS} after you join the docks.` },
    ];
  const from =
    d.loading.length === 0
      ? "None of your other yards has a loading dock free to send here yet."
      : `A loading dock free to send here stands at: ${d.loading.map(fromWords).join(", ")}. Its Send to… joins it here.`;
  return [{ body: "Nothing is sent here yet." }, { body: from }];
}

/** "Buy a cart" at its price, with how often a cart would leave with it; or "Send to…" for a loading dock not joined. */
export function routeActions(x: number, y: number, load: boolean, hands: RouteHands): Action[] {
  const d = hands.dockAt(x, y, load);
  if (d.joined === null)
    return load ? [{ label: "Send to…", look: "sm wide", hint: "Send to…", on: () => hands.send(x, y) }] : [];
  const r = d.joined;
  const price = r.price;
  if (price === null) return [];
  const about = `With another cart, one leaves every ${every(r, r.carts + 1)} instead of every ${every(r, r.carts)}.`;
  const enough = r.short === 0;
  return [
    {
      label: "Buy a cart",
      look: enough ? "sm wide" : "sm wide off",
      after: amount("coin", price),
      hint: "Buy a cart",
      about,
      ...(enough
        ? { ask: { again: "Buy it? Press again", price }, on: () => hands.cart(r.route, price) }
        : { on: () => hands.refuse(`Not enough Coins: ${whole(r.short)} short`) }),
    },
  ];
}
