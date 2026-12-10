/**
 * A trade: one player's critters and bag things for another's, as one change to both their states. An offer
 * names exactly what its maker gives and takes; `traded` is the whole of what accepting it does, refused
 * unless both players still hold everything it names. Leaf's play service runs it as `Game.between`, under
 * both players' lanes with both states run on to now, and writes both or neither.
 *
 * Only what this game gives can move: a critter, or glass, amber, sap or honey. Leaf, Coins, pulled figures,
 * clay jars (which come back by themselves) and town items are no kind of `Thing`, so no offer can name them.
 */
import type { PairRefused } from "@sequoia-leaf/core";

import { NUMBERS } from "./numbers.ts";
import type { Critter, SpeciesId, State } from "./shapes.ts";

/** What a bag trades: every item but clay. */
export const TRADED_ITEMS = ["glass", "amber", "sap", "honey"] as const;
export type TradedItem = (typeof TRADED_ITEMS)[number];

/** One thing an offer names: a critter by its holder's number, or a count of one item. A new kind is a new member. */
export type Thing =
  | { readonly kind: "critter"; readonly n: number }
  | { readonly kind: "item"; readonly item: TradedItem; readonly count: number };

/** What the maker gives the taker, and what they take back. Either may be empty, never both: a gift takes nothing. */
export interface Offer {
  readonly gives: readonly Thing[];
  readonly takes: readonly Thing[];
}

export type Party = "maker" | "taker";

/** Who a critter is for good, whoever holds it: who caught it, and their number for it at the catch. */
export interface Identity {
  readonly by: string;
  readonly n: number;
}
export const identityOf = (c: Critter): Identity => ({ by: c.met.by, n: c.met.n });

/** One thing a trade moved, `from` one player to the other: a critter as its giver held it and its taker's number for it now. */
export type Moved =
  | { readonly kind: "critter"; readonly from: Party; readonly critter: Critter; readonly now: number }
  | { readonly kind: "item"; readonly from: Party; readonly item: TradedItem; readonly count: number };

/** Why an offer cannot be made, or is void when accepted: one closed set, in plain words to whoever's it is and to the other. */
export const TRADE_REFUSALS = {
  empty: { you: "An offer gives or takes something.", they: "An offer gives or takes something." },
  twice: { you: "An offer names each thing once.", they: "An offer names each thing once." },
  not_started: { you: "Pick your first critter first.", they: "They have not picked their first critter." },
  no_such_critter: { you: "That critter is not in your hollow.", they: "That critter is not in their hollow." },
  walking: { you: "That critter is out on a walk.", they: "That critter of theirs is out on a walk." },
  last_critter: { you: "You would have no critter left.", they: "They would have no critter left." },
  not_enough: { you: "Your bag does not hold that many.", they: "Their bag does not hold that many." },
  hollow_full: { you: "Your hollow cannot hold them.", they: "Their hollow cannot hold them." },
  bag_full: { you: "Your bag cannot hold that many.", they: "Their bag cannot hold that many." },
} as const;
export type TradeWhy = keyof typeof TRADE_REFUSALS;

export interface TradeRefusal {
  readonly refused: TradeWhy;
  readonly by: Party;
}

export interface Traded {
  readonly maker: State;
  readonly taker: State;
  readonly moved: readonly Moved[];
}

const no = (refused: TradeWhy, by: Party): TradeRefusal => ({ refused, by });
const isOut = (s: State): boolean => s.walk !== null && s.walk.home === null;
const withSpecies = (list: readonly SpeciesId[], arrived: readonly Critter[]): readonly SpeciesId[] => {
  const out = [...list];
  for (const c of arrived) if (!out.includes(c.species)) out.push(c.species);
  return out;
};

type Counts = Readonly<Record<TradedItem, number>>;
interface Side {
  readonly critters: readonly Critter[];
  readonly items: Counts;
}
/** A critter got in a trade: as its giver held it, and as its taker holds it now. */
interface Got {
  readonly was: Critter;
  readonly now: Critter;
}

const numbers = (side: readonly Thing[]) => side.flatMap((t) => (t.kind === "critter" ? [t.n] : []));
const once = (list: readonly (string | number)[]) => new Set(list).size === list.length;

/** What an offer itself gets wrong, whoever holds what: nothing named, or one thing named twice (an item on both sides is twice). */
export function offerFault(offer: Offer): "empty" | "twice" | null {
  const all = [...offer.gives, ...offer.takes];
  if (all.length === 0) return "empty";
  const items = all.flatMap((t) => (t.kind === "item" ? [t.item] : []));
  return once(items) && once(numbers(offer.gives)) && once(numbers(offer.takes)) ? null : "twice";
}

/** The critters and counts a side names, as its giver holds them; or why they do not. */
function sideOf(s: State, things: readonly Thing[]): Side | TradeWhy {
  const critters: Critter[] = [];
  const items = { glass: 0, amber: 0, sap: 0, honey: 0 };
  for (const t of things) {
    if (t.kind === "item") {
      items[t.item] += t.count;
      continue;
    }
    const c = s.hollow.find((x) => x.n === t.n);
    if (c === undefined) return "no_such_critter";
    if (isOut(s) && s.party.includes(t.n)) return "walking";
    critters.push(c);
  }
  return TRADED_ITEMS.some((item) => s.bag[item] < items[item]) ? "not_enough" : { critters, items };
}

/**
 * A state that gives `out` and gets `back`. A critter got takes the next number, keeps its species, colouring,
 * xp and who caught it, loses its nickname, and fills the dex; one given leaves the party.
 */
function swapped(s: State, out: Side, back: Side): { readonly state: State; readonly got: readonly Got[] } | TradeWhy {
  const kept = s.hollow.filter((c) => !out.critters.includes(c));
  const size = kept.length + back.critters.length;
  if (size === 0) return "last_critter";
  if (size > s.hollow.length && size > NUMBERS.hollow) return "hollow_full";
  const bag = { ...s.bag };
  for (const item of TRADED_ITEMS) {
    bag[item] = s.bag[item] - out.items[item] + back.items[item];
    if (back.items[item] > 0 && bag[item] > NUMBERS.bag) return "bag_full";
  }
  const got = back.critters.map((was, i): Got => ({
    was,
    now: { n: s.next + i, species: was.species, moonlit: was.moonlit, xp: was.xp, met: was.met },
  }));
  const arrived = got.map((g) => g.now);
  const state: State = {
    ...s,
    hollow: [...kept, ...arrived],
    party: s.party.filter((n) => !out.critters.some((c) => c.n === n)),
    bag,
    seen: withSpecies(s.seen, arrived),
    caught: withSpecies(s.caught, arrived),
    next: s.next + arrived.length,
  };
  return { state, got };
}

/** What one side moved: its critters as their taker got them, then its items. */
const movedOf = (from: Party, side: Side, got: readonly Got[]): Moved[] => [
  ...got.map(({ was, now }): Moved => ({ kind: "critter", from, critter: was, now: now.n })),
  ...TRADED_ITEMS.flatMap((item): Moved[] =>
    side.items[item] > 0 ? [{ kind: "item", from, item, count: side.items[item] }] : [],
  ),
];

/** An offer accepted: both states after it and what moved, or why it cannot be done now and whose holding stops it. */
export function traded(maker: State, taker: State, offer: Offer): Traded | TradeRefusal {
  const fault = offerFault(offer);
  if (fault !== null) return no(fault, "maker");
  if (maker.hollow.length === 0) return no("not_started", "maker");
  if (taker.hollow.length === 0) return no("not_started", "taker");
  const gives = sideOf(maker, offer.gives);
  if (typeof gives === "string") return no(gives, "maker");
  const takes = sideOf(taker, offer.takes);
  if (typeof takes === "string") return no(takes, "taker");
  const m = swapped(maker, gives, takes);
  if (typeof m === "string") return no(m, "maker");
  const t = swapped(taker, takes, gives);
  if (typeof t === "string") return no(t, "taker");
  return {
    maker: m.state,
    taker: t.state,
    moved: [...movedOf("maker", gives, t.got), ...movedOf("taker", takes, m.got)],
  };
}

/** `traded` as Leaf's play service runs it (`Game.between`): the maker's state is `a`, the taker's `b`. */
export function between(
  a: State,
  b: State,
  offer: Offer,
): { a: State; b: State; made: readonly Moved[] } | PairRefused {
  const done = traded(a, b, offer);
  if ("refused" in done) return { refused: done.refused, by: done.by === "maker" ? "a" : "b" };
  return { a: done.maker, b: done.taker, made: done.moved };
}
