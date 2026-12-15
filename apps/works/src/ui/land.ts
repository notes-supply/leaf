/**
 * The cards of the land itself: the stream and a redwood, where nothing can be built (a redwood on
 * the yard's own land can be felled), and a plot, with what lies in its ground and whether it is for
 * sale. A part of the yard's cards (`cards.ts`).
 */
import { BELT, DEPOT, GOALS, HOUSE, type Item, type Plot, TIERS, TUNNEL, WHEEL } from "@sequoia-leaf/factory";
import { type Action, type Block, close, type Description, type Row } from "@sequoia-leaf/kit/card.ts";
import { amount, el, icon } from "@sequoia-leaf/kit/dom.ts";
import { coinsText, num, tilesText, whole } from "@sequoia-leaf/kit/say.ts";

import type { RouteHands } from "../kinds/route-card.ts";
import { type Goods, WAY_SECTION } from "../outposts/clearing-way.ts";
import type { PlotWait } from "../queue.ts";
import { yardIcon } from "./parts.ts";
import { itemNames, itemRef, machineRef, plotMention, tierRef, tileRef } from "./refs.ts";
import type { Purpose } from "./relations.ts";
import { matching } from "./town-pay.ts";

/** A tile with nothing on it that has a card: the stream, or a redwood. */
export type GroundPrint =
  | {
      readonly card: "ground";
      readonly ground: "stream";
      /** Stepping stones cross it here, and it is walked over. */
      readonly ford: boolean;
    }
  | {
      readonly card: "ground";
      readonly ground: "redwood";
      /** Where the yard may fell it (on its own plot, not on a visit): the tile asked about, the price, and how many Coins short the purse is. */
      readonly fell: { readonly x: number; readonly y: number; readonly price: number; readonly short: number } | null;
      /** On its own plot, why it may not be felled yet: felling not studied. */
      readonly locked: string | null;
    };

export interface PlotPrint {
  readonly card: "plot";
  readonly plot: Plot;
  readonly name: string;
  readonly why: string;
  readonly purpose: Purpose | null;
  /** What it costs the yard now. */
  readonly price: number;
  /** What buying it does to the price of the rest (`riseLine`), where it is for sale and rises; else null. */
  readonly rise: string | null;
  readonly state: "owned" | "for sale" | "not yet";
  readonly not: string | null;
  /** One tile of the stream, if it runs through this plot. */
  readonly stream: number | null;
  /** Bare land (`isBare`): nothing in the ground and no stream, so half price. */
  readonly bare: boolean;
  /** What lies in its ground: each thing, and how many tiles; and of those, an outpost's seam tiles (`seams.ts`). */
  readonly ground: readonly (readonly [Item, number])[];
  readonly seams: readonly (readonly [Item, number])[];
  /** How many Coins more than there are it costs, or 0. */
  readonly short: number;
  readonly visiting: boolean;
  /** Its clearing, for a plot past the first ring that is for sale and not the yard's: null for any other. */
  readonly clearing: ClearingPrint | null;
  /** For a plot lined up to clear (`queue.ts`): its place of how many, and why it waits where it could not begin now. */
  readonly lined: { readonly place: number; readonly of: number; readonly waits: PlotWait | null } | null;
  /** Whether it can be lined up after those lined up now; "locked" where only the order clerk is wanting. Never in a visit. */
  readonly lineUp: "may" | "locked" | null;
  /** The card of the goal that makes the order clerk known, where one does: named where lining up is locked. */
  readonly clerk: string | null;
}

/** A plot's clearing as its card prints it (`clearing.ts`). */
export interface ClearingPrint {
  readonly help?: number;
  readonly state: "to clear" | "clearing" | "cleared";
  /** What it wants, in words: "600 lanterns and 900 pipes". */
  readonly words: string;
  /** Each thing it wants, how many have been delivered (while it is being cleared) and of how many. */
  readonly given: readonly (readonly [Item, number, number])[];
  /** The plot being cleared instead, by name, or null. */
  readonly other: string | null;
  /** Whether its goods come by cart from home, into an outpost's house; else they are delivered to the depot. */
  readonly cart: boolean;
  /** While it is being cleared at an outpost, what the carts bring its house now; else none. */
  readonly road: Goods;
}

/** What a button that buys says once it has been pressed: the second press buys. */
export const AGAIN = "Press again to buy";

/** What the land's cards do: buy a plot, fell a redwood, and say why a button will not do what it says, with its sound. */
export interface LandHands extends RouteHands {
  /** Buys a plot at the price its card shows. */
  buy(plot: Plot, price: number): boolean;
  /** Takes on a plot's clearing. */
  clear(plot: Plot): boolean;
  /** Lines a plot up to clear after those lined up, and takes one out of the line. */
  lineUp(plot: Plot): boolean;
  takeOut(plot: Plot): boolean;
  /** Fells a redwood at the price its card shows. */
  fell(x: number, y: number, price: number): boolean;
  refuse(why: string): void;
  /** Gives up the outpost you build on: its house's card, its second press (`outposts/give-up.ts`). */
  giveUp(): void;
  /** Opens Fika's answer on how an outpost's plot is cleared (`guide/asks.ts`). */
  how(): void;
}

export function groundCard(p: GroundPrint, hands: Pick<LandHands, "fell" | "refuse">): Description {
  if (p.ground === "stream")
    return {
      name: p.ford ? "A ford" : "The stream",
      mentions: [
        { name: "waterwheel", ref: machineRef(WHEEL) },
        { name: "tunnel", ref: machineRef(TUNNEL) },
      ],
      tag: `${p.ford ? "Stepping stones across the stream. " : ""}Nothing can be built on it. A waterwheel beside it makes power, and a tunnel can go under it.`,
    };
  const fell = p.fell;
  const study = p.locked ? GOALS.find((g) => g.unlocks.felling) : null;
  return {
    name: "Redwood",
    mentions: [
      { name: "Belts", ref: machineRef(BELT) },
      { name: "tunnel", ref: machineRef(TUNNEL) },
      ...(study
        ? [
            { name: study.title, ref: "perk:felling" },
            { name: `tier ${study.tier}`, ref: tierRef(study.tier) },
          ]
        : []),
    ],
    tag: "Nothing can be built on it. Belts go round it, or under it by tunnel.",
    blocks: [
      ...(p.locked === null ? [] : [{ body: `${p.locked}.` }]),
      ...(fell && fell.short > 0 ? [{ body: `You need ${coinsText(fell.short)} more.` }] : []),
    ],
    actions: fell
      ? [
          {
            label: "Fell",
            look: fell.short === 0 ? "sm wide" : "sm wide off",
            after: amount("coin", fell.price),
            ...(fell.short === 0
              ? {
                  ask: { again: "Press again to fell", price: fell.price },
                  on: () => {
                    // Felled, there is nothing for the card to be about: it is put away.
                    if (hands.fell(fell.x, fell.y, fell.price)) close();
                  },
                }
              : { on: () => hands.refuse("Not enough Coins") }),
          },
        ]
      : [],
  };
}

/** A plot's Clear it, which takes its clearing on; drawn while another plot is being cleared, it says so and takes nothing on. */
const clearButton = (plot: Plot, other: string | null, hands: Pick<LandHands, "clear" | "refuse">): Action => ({
  label: "Clear it",
  look: other === null ? "sm wide" : "sm wide off",
  on: () => (other === null ? void hands.clear(plot) : hands.refuse(`You are clearing ${other} already`)),
});

/** Opens Fika's answer on how an outpost's plot is cleared, a Show me on each step: on a plot's card there, and the house's. */
const howButton = (hands: Pick<LandHands, "how">): Action => ({
  label: "Show me how",
  look: "wood sm wide",
  on: () => hands.how(),
});

/** What a plot's clearing says on its card: what it wants before it is taken on (at an outpost, how its goods come), or that it is being cleared. */
function clearingBlocks(c: ClearingPrint | null, price: number): Block[] {
  if (c?.state === "to clear" && c.cart)
    return [{ body: `Clear it: ${c.words}, delivered to the house. Then it can be bought.` }];
  if (c?.state === "to clear")
    return [{ body: `${coinsText(price)} after clearing. Deliver ${c.words} to the depot.` }];
  if (c?.state === "clearing") return [{ body: "Being cleared. Hand it over in Orders once everything is delivered." }];
  return [];
}

/** What has been delivered to a plot being cleared, each thing of how many: a row of its card. */
const deliveredRow = (c: ClearingPrint | null): Row[] =>
  c?.state === "clearing"
    ? [
        {
          label: "Delivered",
          things: c.given.map(([k, have, of]) => ({ ref: itemRef(k), note: `${num(have)} of ${num(of)}` })),
        },
        ...(c.road.length === 0
          ? []
          : [{ label: "On the road", things: c.road.map(([k, n]) => ({ ref: itemRef(k), note: whole(n) })) }]),
      ]
    : [];

/** A plot's chip beside its name: the yard's, lined up to clear, or cleared and waiting to be bought. */
function plotAside(p: PlotPrint): { aside?: HTMLElement } {
  if (p.state === "owned") return { aside: el("span", "k-chip lit", {}, icon("check"), "Yours") };
  if (p.lined) return { aside: el("span", "k-chip", {}, `Lined up ${p.lined.place} of ${p.lined.of}`) };
  return p.clearing?.state === "cleared" ? { aside: el("span", "k-chip lit", {}, icon("check"), "Cleared") } : {};
}

/** A plot's Buy, at its price: drawn with enough Coins it asks to be pressed again; drawn short it says why. */
function buyButton(p: PlotPrint, hands: Pick<LandHands, "buy" | "refuse">): Action {
  const enough = p.short === 0;
  return {
    label: `Buy for ${whole(p.price)}`,
    look: enough ? "sm wide" : "sm wide off",
    icon: icon("coin"),
    ...(enough
      ? {
          ask: { again: AGAIN, price: p.price },
          on: () => {
            // Bought, the card has nothing more to offer: it is put away, so it does not sit over the new land.
            if (hands.buy(p.plot, p.price)) close();
          },
        }
      : { on: () => hands.refuse("Not enough Coins") }),
  };
}

/** Said under a bare plot's price (`isBare`). */
export const BARE_LINE = "Half price for bare land";

/**
 * What a plot's card says: the stream through it, why it is not for sale yet, its clearing, and its
 * price where it has no Buy (beside its name, a price of land squeezes a long name onto more lines on
 * a phone), how it rises, and how many Coins short the purse is.
 */
function plotBlocks(p: PlotPrint, buys: boolean): Block[] {
  return [
    ...(p.stream !== null ? [{ body: "Put a waterwheel beside the stream for power." }] : []),
    // Lined up, why it waits says why it is not for sale yet: once.
    ...(p.state === "not yet" && !p.lined?.waits ? [{ body: `${p.not ?? "Not for sale yet"}.` }] : []),
    ...clearingBlocks(p.clearing, p.price),
    ...(p.clearing?.help ? [{ body: matching(p.clearing.help) }] : []),
    ...(p.lined?.waits ? [{ body: `${p.lined.waits.text}.` }] : []),
    ...(p.state !== "owned" && !buys && (p.clearing?.state !== "to clear" || p.clearing.cart)
      ? [{ body: `It costs ${coinsText(p.price)}.` }]
      : []),
    ...(p.state !== "owned" && p.bare ? [{ body: BARE_LINE }] : []),
    ...(p.rise === null ? [] : [{ body: p.rise }]),
    ...(p.ground.length === 0 && p.state === "for sale" && p.short > 0
      ? [{ body: `You need ${coinsText(p.short)} more.` }]
      : []),
  ];
}

/**
 * A plot's card. A plot past the first ring is cleared first: its Clear it takes its clearing on, and
 * only once it is cleared is it bought. With the order clerk, a plot is lined up to clear after the one
 * being cleared (`queue.ts`), and one lined up is taken out. Its Buy, drawn with enough Coins, asks to be pressed again and
 * buys; drawn short, it buys nothing whatever comes in while it is pressed, and says why.
 */
/** An outpost's plot's seam tiles, by thing ("Seams: stone 6 seam tiles"): where the seams beyond the house's plot lie. */
const seamsRow = (p: PlotPrint): Row[] =>
  p.seams.length === 0
    ? []
    : [
        {
          label: "Seams",
          things: p.seams.map(([k, tiles]) => ({ ref: itemRef(k), note: `${whole(tiles)} seam tiles` })),
        },
      ];

export function plotCard(
  p: PlotPrint,
  hands: Pick<LandHands, "buy" | "clear" | "lineUp" | "takeOut" | "refuse" | "how">,
): Description {
  const c = p.clearing;
  // The short description still belongs in a peek. Where the card has the counts,
  // use the space beside the sign for the shortfall instead of another block.
  const short = p.state === "for sale" && p.short > 0 ? `${coinsText(p.short)} short` : "";
  const tag = p.ground.length ? short : p.why;
  const open = p.state === "for sale" && !p.visiting;
  const buys = open && (c === null || c.state === "cleared");
  // A plot to clear begins at once where none is being cleared and it is for sale; else, with the order
  // clerk, it is lined up, behind the one being cleared or the plot it waits on. Lined up, it is taken out.
  const starts = open && c?.state === "to clear" && c.other === null;
  const lines: Action[] = p.lined
    ? [{ label: "Take out of the line", look: "wood sm wide", on: () => void hands.takeOut(p.plot) }]
    : p.lineUp === "may" && c?.state === "to clear" && !starts
      ? [{ label: "Line it up", look: "sm wide", on: () => void hands.lineUp(p.plot) }]
      : [];
  // Locked, where lining up is what the card lacks: what makes the order clerk known, by its name.
  const needs: Row[] =
    p.lineUp === "locked" && p.clerk !== null && c?.state === "to clear" && !starts
      ? [{ label: "Lining up needs", things: [{ ref: p.clerk }] }]
      : [];
  const ground: Row = {
    label: "In the ground",
    things: p.ground.map(([raw, tiles]) => ({ ref: itemRef(raw), note: tilesText(tiles) })),
  };
  // At an outpost, until it is cleared, the way its goods come from home.
  const way = c?.cart === true && c.state !== "cleared";
  const clears =
    lines.length > 0 ? lines : open && c?.state === "to clear" ? [clearButton(p.plot, c.other, hands)] : [];
  return {
    name: p.name,
    icon: yardIcon("plot"),
    brief: p.why,
    ...(tag ? { tag } : {}),
    ...(p.purpose ? { glance: p.purpose.what } : {}),
    mentions: [
      ...(p.purpose?.mentions ?? p.ground.flatMap(([k]) => itemNames(k))),
      ...(p.stream === null
        ? []
        : [
            { name: "stream", ref: tileRef(p.stream) },
            { name: "waterwheel", ref: machineRef(WHEEL) },
          ]),
      ...(c?.given.flatMap(([k]) => itemNames(k)) ?? []),
      ...(p.lined?.waits?.plots.map(plotMention) ?? []),
      ...TIERS.map((_, tier) => ({ name: `tier ${tier}`, ref: tierRef(tier) })),
      { name: "house", ref: machineRef(HOUSE) },
      { name: "depot", ref: machineRef(DEPOT) },
    ],
    ...plotAside(p),
    blocks: plotBlocks(p, buys),
    ...(way ? { sections: [WAY_SECTION] } : {}),
    rows: [...deliveredRow(c), ...needs, ...seamsRow(p), ground],
    // Show me how stays first: pressing Clear it or Buy under it leaves nothing pressable where that was.
    actions: [...(way && !p.visiting ? [howButton(hands)] : []), ...(buys ? [buyButton(p, hands)] : clears)],
  };
}
