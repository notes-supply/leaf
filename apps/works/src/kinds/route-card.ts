/**
 * What a dock's card says of its route, in the rules' numbers, so that another
 * cart at its price is a choice a player can weigh:
 *
 * - Joined: where it goes or comes from and the road's length; how many carts, what a cart carries and
 *   its time there and back with its stands, so how often one leaves (`cartEvery`); until its carts
 *   begin (`CARTS_WAIT` after the join), how long until the first leaves; what is on the road now, and
 *   what waits at the far end. "Buy a cart" with its price, and how often one would leave with it; at
 *   the most a route of its length has (`cartsMost`), the rules' words.
 * - A loading dock not joined: "Send to…" (`offering.ts`: a town picked on the map), and that the first cart leaves
 *   `CARTS_WAIT` after it is sent.
 * - A cart dock not joined: "Nothing is sent here yet", and which of your other yards have a loading
 *   dock free to send here.
 * - A cart dock, joined or not: which way it hands its load (out of its front, the way its pointer
 *   points), and at an outpost how the house is fed (`FEEDING_THE_HOUSE`). Stopped, why: the thing it
 *   holds that the piece ahead will not take, or nothing ahead to take it (`Stop`, `stopWords`).
 *
 * What a card reads of the yard comes through its hands (`RouteHands`; `sends/docks.ts` reads it for
 * the page), as everything a card does, so a kind's module reaches no yard.
 */
import {
  CART_HOLDS,
  CART_STANDS,
  cartEvery,
  CARTS_WAIT,
  cartsMostWords,
  type Dir,
  direction,
  ITEM_INFO,
  KIND_INFO,
  NONE,
  TICK_MS,
} from "@sequoia-leaf/factory";
import { amount } from "@sequoia-leaf/kit/dom.ts";
import type { Action, Block, Stat } from "@sequoia-leaf/kit/face.ts";
import { tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";

import { townPay } from "../ui/town-pay.ts";

/** A yard of yours as a sentence goes from it (`nameWords`): "home", "the outpost in Stonehill". */
export const fromWords = (name: string): string =>
  name === "Home" ? "home" : `the ${name.charAt(0).toLowerCase()}${name.slice(1)}`;

/** A route as a dock's card says it: its own name (`Route.id`, what Leaf knows it by), the far yard's name, the road, carts, what is where, and the next cart's price. */
export interface RouteView {
  readonly route: number;
  readonly landing?: string;
  readonly far: string;
  /** Whether it ends at a town's square (`far` the town's name), not a cart dock in another of your yards. */
  readonly town: boolean;
  readonly hoist?: boolean;
  /** For a town's route, what its order wants (as many: "pipes, pots and lanterns"); none with no order. */
  readonly wants?: string | null;
  /** For a town's route, the goods on it its town is not asking for, which sell for half (as many: "stone"). */
  readonly half?: string | null;
  /**
   * For a town's route, its order as it stands for you (the map's town card's numbers): the goods you have given of the
   * most you may, and your share for them so far and at most, in Coins; none with no order, or before Leaf has told it.
   */
  readonly order?: {
    readonly cartPay?: number;
    readonly gave: number;
    readonly may: number;
    readonly now: number;
    readonly most: number;
  } | null;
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
  /** For a cart dock, what stops it handing on now; none while it hands on, or is a loading dock. */
  readonly stops: Stop | null;
}

/**
 * What stops a cart dock: the thing it holds (`thing`), and the kind of piece ahead of it that will not
 * take it (`ahead`; `NONE` where nothing stands ahead), or that takes nothing from the dock's side (`side`).
 */
export interface Stop {
  readonly thing: number;
  readonly ahead: number;
  readonly side: boolean;
}

/**
 * A dock as its card says it: its route, or none and (for a cart dock) the names of your other yards with
 * a loading dock free to send here; and whether it stands at an outpost, where a cart dock feeds the house.
 */
export type DockView = (
  | { readonly joined: RouteView }
  | {
      readonly joined: null;
      readonly landing?: string;
      readonly loading: readonly string[];
      /** Whether you hold another yard a loading dock here could send to. */
      readonly yards: boolean;
      readonly decks?: readonly { site: number; name: string }[];
    }
) & { readonly outpost: boolean; readonly onDeck?: boolean };

/** What a dock's card reads and does through its hands. */
export interface RouteHands {
  /** The dock on tile (`x`, `y`) of the yard you build in, a loading dock (`load`) or a cart dock. */
  dockAt(x: number, y: number, load: boolean): DockView;
  /** Opens "Send to…" for the loading dock there. */
  send(x: number, y: number, to?: number | null): void;
  /** Buys the route of a name another cart at the price its card shows. */
  cart(route: number, price: number): void;
  changeDock(route: number): void;
  refuse(why: string): void;
}

/** The first cart's wait after a join, as a sentence says it: "3 minutes". */
export const CARTS_WAIT_WORDS = `${(CARTS_WAIT * TICK_MS) / 60_000} minutes`;

/** "every 17 s": how often one of a route's carts leaves with `carts` of them, as the rules say (`cartEvery`). */
const every = (r: RouteView, carts: number): string => timeText(cartEvery(r.length, carts));
/** "5 s": a cart's stand at each end. */
const STAND = timeText((CART_STANDS * TICK_MS) / 1000);

/** The route's numbers, a row each: where it goes, the road, the carts and how often one leaves, what is on the road and at the far end. */
function joinedStats(r: RouteView, load: boolean): (Stat | string)[] {
  const town = r.town
    ? [
        r.far,
        ...(r.wants ? [{ label: "Wants", value: r.wants }] : []),
        ...(r.order
          ? [
              { label: "You gave", value: `${whole(r.order.gave)} of ${whole(r.order.may)}` },
              ...townPay(r.order.cartPay, r.order),
            ]
          : []),
        ...(r.half ? [{ label: "Sells for half", value: r.half }] : []),
        "The route",
      ]
    : [{ label: load ? "Sends to" : "Comes from", value: r.far }];
  return [
    ...town,
    ...(r.landing ? [{ label: "Cart dock", value: r.landing }] : []),
    { label: r.hoist ? "Hoist" : "Road", value: tilesText(r.length) },
    { label: "Carts", value: whole(r.carts) },
    { label: "A cart carries", value: whole(CART_HOLDS) },
    { label: "There and back", value: timeText(r.round) },
    { label: "Stands at each end", value: STAND },
    { label: "A cart leaves", value: `every ${every(r, r.carts)}` },
    ...(r.begins > 0 ? [{ label: "First cart leaves in", value: timeText(r.begins) }] : []),
    { label: r.hoist ? "In transit" : "On the road", value: whole(r.onRoad) },
    ...(r.town
      ? []
      : load
        ? [{ label: "At the cart dock there", value: whole(r.arrived) }]
        : [{ label: "Waiting there", value: `${whole(r.waiting)} of ${whole(CART_HOLDS)}` }]),
  ];
}

/** What the route's rows cannot hold: that a town takes each load as it comes, and the most carts a road takes. */
function joinedBlocks(r: RouteView): Block[] {
  return [
    ...(r.town ? [{ body: `${r.far} takes each load at its square as it comes.` }] : []),
    ...(r.price === null ? [{ body: `${cartsMostWords(r.length)}.` }] : []),
  ];
}

/** Why a cart dock is stopped, for the top of its card; nothing while it hands on, or for a loading dock. */
export function routeTrouble(x: number, y: number, facing: Dir, hands: RouteHands): Block[] {
  const stops = hands.dockAt(x, y, false).joined?.stops ?? null;
  return stops === null ? [] : [{ body: stopWords(stops, facing) }];
}

/** A dock's route in rows: none while it is not joined. */
export function routeStats(x: number, y: number, load: boolean, hands: RouteHands): (Stat | string)[] {
  const d = hands.dockAt(x, y, load);
  return d.joined === null ? [] : joinedStats(d.joined, load);
}

/** How an outpost's house is fed by cart, said on a cart dock's card there and on the house's own. */
export const FEEDING_THE_HOUSE =
  "The house takes only what this outpost's clearing asks for. Face a cart dock into the house, or belt it there. Anything else stops the dock and all behind it.";

/** Why a cart dock is stopped, in words: "Stopped: the outpost house ahead does not take pipes." */
export function stopWords(s: Stop, facing: Dir): string {
  const name = (KIND_INFO[s.ahead]?.name ?? "").toLowerCase();
  if (s.ahead === NONE)
    return `Stopped: nothing to the ${direction(facing)} takes this load. Rotate the dock toward a belt or machine.`;
  if (s.side) return `Stopped: the ${name} to the ${direction(facing)} takes nothing from this side.`;
  return `Stopped: the ${name} to the ${direction(facing)} does not take ${ITEM_INFO[s.thing]?.many ?? "it"}.`;
}

/** What a cart dock's card says of how it hands on: its route, its way, and at an outpost how the house is fed (what stops it is `routeTrouble`). */
function cartDockBlocks(d: DockView, facing: Dir): Block[] {
  return [
    ...(d.joined === null
      ? [{ body: `${d.landing} of the ${d.outpost ? "house" : "depot"}.` }, ...notJoined(d.loading)]
      : joinedBlocks(d.joined)),
    { body: `It sends its load ${direction(facing)} onto a belt or into a machine. Rotate turns the dock.` },
    ...(d.outpost && !d.onDeck ? [{ body: FEEDING_THE_HOUSE }] : []),
  ];
}

/** A dock's blocks about its route: its numbers, or that it is not joined yet; a cart dock's, how it hands on. */
export function routeBlocks(x: number, y: number, load: boolean, hands: RouteHands, facing: Dir): Block[] {
  const d = hands.dockAt(x, y, load);
  if (!load) return cartDockBlocks(d, facing);
  if (d.joined !== null) return joinedBlocks(d.joined);
  return [
    {
      body: d.onDeck
        ? "Build a cart dock at home, then press Send home to lower freight by hoist."
        : d.outpost
          ? "Build a cart dock in the yard you want to send to. Press Send to… and pick that yard on the map."
          : d.yards
            ? "Not sending anywhere yet. Send to… opens the map: pick a town there, or another of your yards."
            : "Not sending anywhere yet. Send to… opens the map: pick a town there.",
    },
    { body: `The first cart leaves ${CARTS_WAIT_WORDS} after you send it.` },
  ];
}

/** A cart dock not joined: nothing sent here yet, and which of your other yards could send here. */
function notJoined(loading: readonly string[]): Block[] {
  const from =
    loading.length === 0
      ? "None of your other yards has a loading dock free to send here yet."
      : `A loading dock free to send here stands at: ${loading.map(fromWords).join(", ")}. Its Send to… joins it here.`;
  return [{ body: "Nothing is sent here yet." }, { body: from }];
}

/** "Buy a cart" at its price, with how often a cart would leave with it; or "Send to…" for a loading dock not joined. */
export function routeActions(x: number, y: number, load: boolean, hands: RouteHands): Action[] {
  const d = hands.dockAt(x, y, load);
  if (d.joined === null) {
    if (!load) return [];
    if (d.onDeck) return [{ label: "Send home", look: "sm wide", on: () => hands.send(x, y, null) }];
    return [
      { label: "Send to…", look: "sm wide", hint: "Send to…", on: () => hands.send(x, y) },
      ...(d.decks ?? []).map((deck) => ({
        label: "Send to " + deck.name,
        look: "wood sm wide",
        on: () => hands.send(x, y, deck.site),
      })),
    ];
  }
  const r = d.joined;
  const price = r.price;
  const change: Action[] = r.town
    ? []
    : [{ label: "Change cart dock", look: "sm wide", on: () => hands.changeDock(r.route) }];
  if (price === null) return change;
  const about = `With another cart, one leaves every ${every(r, r.carts + 1)} instead of every ${every(r, r.carts)}.`;
  const enough = r.short === 0;
  return [
    ...change,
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
