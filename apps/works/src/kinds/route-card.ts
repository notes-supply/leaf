/**
 * What a dock's card says of its route, in the rules' numbers, so that another
 * cart at its price is a choice a player can weigh:
 *
 * - Joined: where it goes or comes from and the road's length; how many carts, what a cart carries and
 *   its time there and back with its stands, so how often one leaves (`cartEvery`); until its carts
 *   begin (`CARTS_WAIT` after the join), how long until the first leaves; what is on the road now, and
 *   what waits at the far end. Pick more carts up to the road's limit, with the total price and new
 *   departure interval together at the foot of the card.
 * - A loading dock not joined: "Send to…" (`offering.ts`: a town picked on the map), and that the first cart leaves
 *   `CARTS_WAIT` after it is sent.
 * - A cart dock not joined: "No route yet", and which of your other yards have a loading
 *   dock free to send here.
 * - A cart dock, joined or not: which way it hands its load (out of its front, the way its pointer
 *   points), and at an outpost how the house is fed (`FEEDING_THE_HOUSE`). Stopped, why: the thing it
 *   holds that the piece ahead will not take, or nothing ahead to take it (`Stop`, `stopWords`).
 *
 * What a card reads of the yard comes through its hands (`RouteHands`; `sends/docks.ts` reads it for
 * the page), as everything a card does, so a kind's module reaches no yard.
 */
import {
  BELT,
  carried,
  CART_HOLDS,
  CART_STANDS,
  CARTDOCK,
  cartEvery,
  CARTS_WAIT,
  cartsMost,
  DEPOT,
  type Dir,
  direction,
  HOUSE,
  isItem,
  isKind,
  type Item,
  ITEM_INFO,
  KIND_INFO,
  LOADING,
  NONE,
  numeral,
  TICK_MS,
  TOP,
} from "@sequoia-leaf/factory";
import { link, mentions, thing } from "@sequoia-leaf/kit/card.ts";
import { amount, el } from "@sequoia-leaf/kit/dom.ts";
import type { Action, Block, Stat } from "@sequoia-leaf/kit/face.ts";
import { coinsText, tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";

import type { selling } from "../sends/cargo.ts";
import { type DockEnd, dockLink, endpoints, type Ends } from "../sends/ends.ts";
import { paid, unitPrice } from "../sends/prices.ts";
import { cartRef, cartSchedule, fullRate, perSecond, townLink } from "../sends/road.ts";
import { itemRef, machineMention, machineRef } from "../ui/refs.ts";
import { townPay } from "../ui/town-pay.ts";

/** A yard of yours as a sentence goes from it (`nameWords`): "home", "the outpost in Stonehill". */
export const fromWords = (name: string): string =>
  name === "Home" ? "home" : `the ${name.charAt(0).toLowerCase()}${name.slice(1)}`;

/** A route as a dock's card says it: its own name (`Route.id`, what Leaf knows it by), the far yard's name, the road, carts, what is where, and the next cart's price. */
export interface RouteView {
  readonly route: number;
  readonly ends?: Ends;
  readonly landing?: string;
  readonly far: string;
  readonly town: {
    readonly id: number;
    readonly wants: readonly Item[];
    readonly selling: ReturnType<typeof selling>;
  } | null;
  readonly hoist?: boolean;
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
    readonly help?: number;
    readonly possible?: number;
  } | null;
  readonly length: number;
  readonly carts: number;
  /** A cart's time there and back, its stands with it, in seconds. */
  readonly round: number;
  /** Seconds until its first cart leaves, while its carts have not begun (`CARTS_WAIT` after the join); else 0. */
  readonly begins: number;
  readonly waiting: number;
  readonly onRoad: number;
  /** Items waiting to unload, or null until the owner enables queuing. */
  readonly queued: number | null;
  readonly queueReceipt: boolean;
  /** Upper bound in items per second. Towns have no receiving dock. */
  readonly exit: number | null;
  readonly arrived: number;
  /** Carts to add and their total price. No price on a receipt or a full road. */
  readonly count: number;
  readonly price: number | null;
  readonly bought: number;
  readonly canBuy: boolean;
  readonly short: boolean;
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
      readonly loading: readonly DockEnd[];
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
  chooseCarts(route: number, count: number | "max"): void;
  cart(route: number, count: number, price: number): void;
  changeDock(route: number): void;
  queueAtDock(route: number): void;
  cartShort(price: number): void;
}

/** The first cart's wait after a join, as a sentence says it: "3 minutes". */
export const CARTS_WAIT_WORDS = `${(CARTS_WAIT * TICK_MS) / 60_000} minutes`;

/** "every 17 s": how often one of a route's carts leaves with `carts` of them, as the rules say (`cartEvery`). */
const every = (r: RouteView, carts: number): string => timeText(cartEvery(r.length, carts));
/** "5 s": a cart's stand at each end. */
const STAND = timeText((CART_STANDS * TICK_MS) / 1000);

/** Put the two limits side by side near the top of either dock, before the road details. */
function outlet(r: RouteView): Stat[] {
  if (r.exit === null) return [];
  const capacity: Stat = { label: "Dock exit limit", value: perSecond(r.exit) };
  const needed = fullRate(r);
  if (r.exit >= needed) return [capacity];
  for (let grade = 1; grade <= TOP; grade++) {
    if (carried(grade) / 60 >= needed)
      return [
        { ...capacity, mark: "lowered" },
        { label: "Belt to keep up", value: `Grade ${numeral(grade)}`, ref: machineRef(BELT, grade) },
      ];
  }
  return [capacity];
}

/** The route's numbers, a row each: where it goes, the road, the carts and how often one leaves, what is on the road and at the far end. */
function joinedStats(r: RouteView, load: boolean): (Stat | string)[] {
  const town = r.town
    ? [
        ...(r.order
          ? [
              "Your share",
              { label: "You gave", value: `${whole(r.order.gave)} of ${whole(r.order.may)}` },
              ...townPay(r.order.cartPay, r.order),
            ]
          : []),
        "The carts",
      ]
    : r.ends
      ? ["The carts"]
      : [{ label: load ? "Sends to" : "Comes from", value: r.far }];
  return [
    ...town,
    ...(!r.ends && r.landing ? [{ label: "Cart dock", value: r.landing }] : []),
    ...cartSchedule(r),
    ...outlet(r),
    ...(r.town ? [] : [{ label: "Waiting to unload", value: r.queued === null ? "Queue off" : whole(r.queued) }]),
    ...(r.begins > 0 ? [{ label: "First cart leaves in", value: timeText(r.begins) }] : []),
    { label: r.hoist ? "In transit" : "On the road", value: whole(r.onRoad) },
    ...(r.town
      ? []
      : load
        ? [{ label: "At the cart dock there", value: whole(r.arrived) }]
        : [{ label: "Waiting there", value: `${whole(r.waiting)} of ${whole(CART_HOLDS)}` }]),
    { label: "Carts", value: whole(r.carts) },
    { label: "Cart capacity", value: whole(CART_HOLDS) },
    { label: r.hoist ? "Hoist" : "Road", value: tilesText(r.length) },
    { label: "There and back", value: timeText(r.round) },
    { label: "Stands at each end", value: STAND },
  ];
}

const list = new Intl.ListFormat("en-GB", { type: "disjunction" });

/** The total is for what is at the dock and on the road now. Future bonuses have their own rows. */
export function dockSale(x: number, y: number, hands: RouteHands): Block[] {
  const r = hands.dockAt(x, y, true).joined;
  if (r?.ends) return [{ body: endpoints(r.ends), together: true }];
  if (!r?.town) return [];
  const { selling: goods, id } = r.town;
  const body = el(
    "div",
    "k-col k-tight k-look-lines",
    {},
    el("div", "", {}, "To ", townLink(r.far, id, goods[0]?.item), " · Free"),
  );
  if (goods.length) {
    const rows = el(
      "div",
      "k-info-stats listed",
      {},
      el(
        "div",
        "k-info-stat",
        {},
        el("span", "k-label", { text: "Waiting and aboard" }),
        el("b", "k-gold", { text: paid(goods.reduce((sum, g) => sum + g.total, 0)) + " now" }),
      ),
    );
    for (const g of goods) {
      const item = ITEM_INFO[g.item];
      const name = g.count === 1 ? item?.name.toLowerCase() : item?.many;
      rows.append(
        el(
          "div",
          "k-info-stat k-wrap k-tight",
          {},
          thing(itemRef(g.item), { name: `${whole(g.count)} ${name ?? ""}` }),
          el("span", "k-label", { text: unitPrice(g, g.count) }),
        ),
      );
    }
    body.append(rows);
  }
  if (r.town.wants.length) {
    const wanted = r.town.wants.map((item) => ({ name: ITEM_INFO[item]?.many ?? "", ref: itemRef(item) }));
    body.append(el("div", "", {}, ...mentions(`Wants ${list.format(wanted.map((g) => g.name))}.`, wanted)));
  }
  return [{ body }];
}

/** Put a blocked delivery before the link back to its source. */
export function routeTrouble(x: number, y: number, facing: Dir, hands: RouteHands): Block[] {
  const r = hands.dockAt(x, y, false).joined;
  if (!r) return [];
  const blocks: Block[] = [];
  if (r.stops) {
    const { ahead, thing: cargo } = r.stops;
    const names = [machineMention(BELT)];
    if (isKind(ahead)) names.push(machineMention(ahead));
    if (isItem(cargo)) names.push({ name: ITEM_INFO[cargo]?.many ?? "", ref: itemRef(cargo) });
    blocks.push({ body: el("span", "", {}, ...mentions(stopWords(r.stops, facing), names)) });
  }
  if (r.ends) {
    const route = el("span", "k-named", { text: "Cart route" });
    link(route, cartRef(r.route));
    blocks.push({
      body: el("div", "k-col k-tight", {}, el("div", "", {}, route, " · Free"), endpoints(r.ends)),
      together: true,
    });
  }
  return blocks;
}

/** A dock's route in rows: none while it is not joined. */
export function routeStats(x: number, y: number, load: boolean, hands: Pick<RouteHands, "dockAt">): (Stat | string)[] {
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

/** The same names as the signs, with the card of each piece behind them. */
function instructions(words: string): Block {
  const names = [BELT, LOADING, CARTDOCK, DEPOT].map(machineMention);
  names.push({ ...machineMention(HOUSE), name: "house" });
  return { body: el("span", "", {}, ...mentions(words, names)) };
}

/** Older routes keep their old unloading behaviour until the owner chooses the queue. */
function delivery(r: RouteView): Block[] {
  if (r.town || (r.queued !== null && !r.queueReceipt)) return [];
  return [
    instructions(
      r.queued === null
        ? "If a load won’t fit, it rides around again. Choose Queue at dock to unload as space opens."
        : "Loads now wait at the cart dock when it fills. Carts on the road join the queue when they arrive.",
    ),
  ];
}

/** Which free loading dock can start a route to this one. */
function cartDockBlocks(d: DockView): Block[] {
  const blocks: Block[] = [];
  if (!d.joined) {
    blocks.push(instructions(`${d.landing} of the ${d.outpost ? "house" : "depot"}.`));
    if (d.loading.length === 0)
      blocks.push(instructions("None of your other yards has a loading dock free to send here yet."));
    else {
      blocks.push(instructions("Press Send to… at a free loading dock to send carts here."));
      for (const end of d.loading) blocks.push({ body: el("span", "", {}, dockLink(end), " · ", end.where) });
    }
  }
  blocks.push(instructions("Use Rotate to face a belt or machine."));
  if (d.outpost && !d.onDeck) blocks.push(instructions(FEEDING_THE_HOUSE));
  return blocks;
}

/** A dock's blocks about its route: its numbers, or that it is not joined yet; a cart dock's, how it hands on. */
export function routeBlocks(x: number, y: number, load: boolean, hands: RouteHands): Block[] {
  const d = hands.dockAt(x, y, load);
  if (d.joined !== null) return [...delivery(d.joined), ...(load ? [] : cartDockBlocks(d))];
  if (!load) return cartDockBlocks(d);
  return [
    instructions(
      d.onDeck
        ? "Build a cart dock at home, then press Send home to lower freight by hoist."
        : d.outpost
          ? "Build a cart dock in the yard you want to send to. Press Send to… and pick that yard on the map."
          : d.yards
            ? "Pick a town or another of your yards on the map."
            : "Pick a town on the map.",
    ),
    { body: `The first cart leaves ${CARTS_WAIT_WORDS} after you send it.` },
  ];
}

/** Even a full road keeps the same space. No other action can move under a second press. */
function cartOrder(r: RouteView, hands: RouteHands): Action {
  const { count, price } = r;
  const room = cartsMost(r.length) - r.carts;
  const after = r.carts + count;
  const interval = every(r, after);
  const step = (text: string, label: string, by: number | "max") =>
    el("button", "k-btn wood sm", {
      type: "button",
      text,
      "aria-label": label,
      disabled: !room || (by === "max" ? !r.canBuy : by < 0 ? count <= 1 : count === room),
      onclick: () => hands.chooseCarts(r.route, by === "max" ? by : count + by),
    });
  const controls = el(
    "div",
    "cart-order",
    { role: "group", "aria-label": "Carts to buy" },
    el(
      "div",
      "cart-count",
      {},
      step("−5", "5 fewer carts", -5),
      step("−", "1 fewer cart", -1),
      el("b", "k-name", { text: count }),
      step("+", "1 more cart", 1),
      step("+5", "5 more carts", 5),
      step("Max", "Most carts you can afford on this route", "max"),
    ),
    el(
      "div",
      "cart-times",
      { "aria-live": "polite" },
      el("span", interval.length > 5 ? "k-label" : "k-dim", {
        text: `${!room ? "All " : count ? "With " : ""}${after} carts`,
      }),
      el("b", "", { text: `Every ${interval}` }),
    ),
  );
  if (price === null) {
    const label = !room ? "Route full" : r.bought === 1 ? "Bought a cart" : `Bought ${r.bought} carts`;
    return { controls, label, look: "sm wide", disabled: true, on: () => {} };
  }
  return {
    controls,
    label: count === 1 ? "Buy a cart" : `Buy ${count} carts`,
    look: r.short ? "sm wide cart-buy off" : "sm wide cart-buy",
    after: amount("coin", price),
    ...(r.short
      ? { on: () => hands.cartShort(price) }
      : {
          // A live departure countdown can redraw the very same quote while it asks.
          toggle: `cart-${r.route}-${r.carts}-${count}-${price}`,
          ask: { again: `Spend ${coinsText(price)}?`, price },
          on: () => hands.cart(r.route, count, price),
        }),
  };
}

/** Choose carts for a route, or "Send to…" for a loading dock not joined. */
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
  const change: Action[] = r.town
    ? []
    : [{ label: "Change cart dock", look: "sm wide", on: () => hands.changeDock(r.route) }];
  if (!r.town && (r.queued === null || r.queueReceipt))
    change.push({
      label: r.queued === null ? "Queue at dock" : "Queue on",
      look: "sm wide",
      disabled: r.queued !== null,
      on: () => hands.queueAtDock(r.route),
    });
  return [...change, cartOrder(r, hands)];
}
