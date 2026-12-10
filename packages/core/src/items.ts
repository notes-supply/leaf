// Things players buy with Leaf: worn (a name plate, a speech bubble, a trail), or used in a live room in
// front of everyone (a draw, a burst). An item is data of a kind, changed at runtime by staff; a kind is
// one entry in `KINDS`. Pure: Leaf's server asks these what may be bought, what is on sale and what a
// use draws.

import { type Leaf, leaf } from "./leaf.ts";
import { type LeafFor, mayBuy } from "./play.ts";
import type { Rate } from "./talk.ts";

/** Where a worn item is worn: one item a slot. */
export const SLOTS = ["plate", "bubble", "trail"] as const;
export type Slot = (typeof SLOTS)[number];

/** One answer a draw may give, as likely as its weight is of all its lines' weights. */
export interface DrawLine {
  readonly text: string;
  readonly weight: number;
}

/** Each kind's own fields. */
export interface KindParams {
  /** A draw from `lines` (an oracle, a coin): with `asks`, it takes a question the room sees. */
  readonly draw: {
    readonly asks: boolean;
    readonly wait: number;
    readonly look: string;
    readonly lines: readonly DrawLine[];
  };
  /** A burst of `fx` around the player, drawing nothing. */
  readonly burst: { readonly wait: number; readonly fx: string };
  readonly plate: { readonly look: string };
  readonly bubble: { readonly look: string };
  readonly trail: { readonly look: string };
}
export type Kind = keyof KindParams;

/** When an item is on sale, as ISO times: either end left out is open. */
export interface Sold {
  readonly from?: string;
  readonly until?: string;
}

interface ItemBase {
  readonly id: string;
  readonly name: string;
  readonly blurb: string;
  readonly price: Leaf;
  readonly for: LeafFor;
  /** null: not on sale (only granted, or retired). */
  readonly sold: Sold | null;
  /** The charges one purchase gives; null: kept for good. */
  readonly uses: number | null;
}

export type ItemOf<K extends Kind> = ItemBase & { readonly kind: K } & KindParams[K];
export type Item = { readonly [K in Kind]: ItemOf<K> }[Kind];

/** The `items` tuning: what there is, and how many uses a second, and at once, one room shows. */
export interface ItemsData {
  readonly room: Rate;
  readonly items: readonly Item[];
}

/** How an item of a used kind is used: seconds between one player's uses, whether it takes a question, and what one use draws. */
export interface Use {
  readonly wait: number;
  readonly asks: boolean;
  /** What one use draws given a roll in [0, 1): a line's text, or nothing. */
  readonly draw: (roll: number) => string | undefined;
}

interface KindRule<K extends Kind> {
  /** Where it is worn; null for a kind that is used instead. */
  readonly slot: Slot | null;
  /** How it is used; null for a kind that is worn. */
  readonly use: ((item: ItemOf<K>) => Use) | null;
}

/** Each line's chance is its weight over all the weights; a roll in [0, 1) picks one. Nothing when no line weighs anything. */
export function drawn(lines: readonly DrawLine[], roll: number): string | undefined {
  let total = 0;
  for (const line of lines) total += Math.max(0, line.weight);
  let left = roll * total;
  let last: string | undefined;
  for (const line of lines) {
    if (line.weight <= 0) continue;
    last = line.text;
    left -= line.weight;
    if (left < 0) return line.text;
  }
  return last;
}

/** Every kind: where it is worn or how it is used. A new kind is one entry here, its fields in `KindParams`, and its drawing on the page. */
export const KINDS: { readonly [K in Kind]: KindRule<K> } = {
  draw: { slot: null, use: (item) => ({ wait: item.wait, asks: item.asks, draw: (roll) => drawn(item.lines, roll) }) },
  burst: { slot: null, use: (item) => ({ wait: item.wait, asks: false, draw: () => undefined }) },
  plate: { slot: "plate", use: null },
  bubble: { slot: "bubble", use: null },
  trail: { slot: "trail", use: null },
};

export const slotOf = <K extends Kind>(item: ItemOf<K>): Slot | null => KINDS[item.kind].slot;

export const useOf = <K extends Kind>(item: ItemOf<K>): Use | null => KINDS[item.kind].use?.(item) ?? null;

/** Whether an item is on sale at `at` (ms). */
export function onSale(item: Item, at: number): boolean {
  const { sold } = item;
  if (sold === null) return false;
  return (
    (sold.from === undefined || at >= Date.parse(sold.from)) &&
    (sold.until === undefined || at < Date.parse(sold.until))
  );
}

/** Why a player may not buy an item, in the play service's order (`leaf_closed`, `members_only`, `not_enough_leaf`). */
export type NotBought = "no_such_item" | "leaf_closed" | "members_only" | "already_held" | "not_enough_leaf";

export interface Buyer {
  /** Whether Leaf may be spent in the game at all (`GAME_LEAF_SPENDING`). */
  readonly spending: boolean;
  readonly guest: boolean;
  /** What their holding of the item counts now: 0 for none. */
  readonly holds: number;
  readonly balance: number;
}

/** Why `buyer` may not buy `item` at `at`, or null when they may. An item kept for good is bought once. */
export function notBought(item: Item | undefined, at: number, buyer: Buyer): NotBought | null {
  if (item === undefined || !onSale(item, at)) return "no_such_item";
  if (!buyer.spending) return "leaf_closed";
  if (!mayBuy(item.for, buyer.guest)) return "members_only";
  if (item.uses === null && buyer.holds > 0) return "already_held";
  if (buyer.balance < item.price) return "not_enough_leaf";
  return null;
}

/** What a holding counts after one more purchase or grant: an item kept for good is held once, charges add up. */
export const heldAfter = (item: Item, holds: number): number =>
  item.uses === null ? 1 : Math.max(0, holds) + item.uses;

/** Whether a holding that counts `count` is held: a holding whose charges ran out is not. */
export const holds = (count: number): boolean => count > 0;

const line = (text: string): DrawLine => ({ text, weight: 1 });
const sold = (id: string, name: string, blurb: string, price: number) =>
  ({ id, name, blurb, price: leaf(price), for: "everyone", sold: {}, uses: null }) as const;

// prettier-ignore
const CONE = [
  "The roots say yes.", "Yes. The canopy is clear.", "Every ring agrees.", "Yes, and bring snacks.",
  "As sure as a groot run.", "The cone rattles yes.", "Certainly. Even the crab nods.",
  "The canopy is cloudy. Ask again.", "Ask again after a raid.", "The cone is thinking. Shake harder.",
  "The sap is still rising. Later.", "A glorp ate the answer.", "It could go either way. Toss an emerald.",
  "The roots say no.", "No. Not in a thousand rings.", "The cone rattles no.", "Only if the tree walks.",
  "No, and the crab agrees.", "Not this season.", "The forest laughs. No.",
];

/** The first items, until staff write the `items` data. */
export const ITEMS_DEFAULT: ItemsData = {
  room: { rate: 1, burst: 8 },
  items: [
    {
      ...sold("knowing-cone", "The Knowing Cone", "Ask it anything. It rattles, then it answers.", 500),
      kind: "draw",
      asks: true,
      wait: 20,
      look: "cone",
      lines: CONE.map(line),
    },
    {
      ...sold("emerald-toss", "The Emerald Toss", "Flip an emerald for the room.", 150),
      kind: "draw",
      asks: false,
      wait: 5,
      look: "emerald",
      lines: ["Shiny side up.", "Dull side up."].map(line),
    },
    {
      ...sold("leaf-shower", "Leaf Shower", "Leaves fall all around you. 10 showers.", 100),
      uses: 10,
      kind: "burst",
      wait: 10,
      fx: "leaves",
    },
    { ...sold("plate-moss", "Moss Plate", "Your name on soft green moss.", 300), kind: "plate", look: "moss" },
    { ...sold("plate-ember", "Ember Plate", "Your name on a warm ember glow.", 300), kind: "plate", look: "ember" },
    { ...sold("plate-frost", "Frost Plate", "Your name on cold blue frost.", 300), kind: "plate", look: "frost" },
    {
      ...sold("bubble-parchment", "Parchment Bubble", "Your words on old parchment.", 400),
      kind: "bubble",
      look: "parchment",
    },
    { ...sold("bubble-leaf", "Leaf Bubble", "Your words in a green leaf.", 400), kind: "bubble", look: "leaf" },
    { ...sold("bubble-night", "Night Bubble", "Your words on the night sky.", 400), kind: "bubble", look: "night" },
    { ...sold("trail-leaves", "Leaf Trail", "Leaves follow where you walk.", 1200), kind: "trail", look: "leaves" },
    {
      ...sold("trail-fireflies", "Fireflies", "Fireflies follow where you walk.", 2500),
      kind: "trail",
      look: "fireflies",
    },
  ],
};
