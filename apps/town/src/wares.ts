// Items bought with Leaf, as the town page reads them: the stall's cards, the bag, and what a use shows the room.
// Pure: the stall (`curios.ts`), the shelf (`shelf.ts`) and the drawing (`itemfx.ts`) ask these.

import { type Held, KINDS, type LeafFor, type Slot } from "@sequoia-leaf/core";

/** One item as `GET /v1/game/items` gives it, with only what the page uses. A kind the page does not know is kept and draws nothing. */
export interface Ware {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly blurb: string;
  readonly price: number;
  readonly for: LeafFor;
  /** The charges one purchase gives; null: kept for good. */
  readonly uses: number | null;
  readonly look: string | null;
  readonly fx: string | null;
  readonly asks: boolean;
  /** Seconds between one player's uses. */
  readonly wait: number;
}

export interface Holding {
  readonly item: string;
  readonly count: number;
  readonly bought: number;
}

/** What Leaf says of the items: every definition, what the stall sells, what this player holds and wears. */
export interface Shelf {
  readonly rev: number;
  readonly wares: ReadonlyMap<string, Ware>;
  readonly onSale: ReadonlySet<string>;
  readonly held: ReadonlyMap<string, Holding>;
  readonly worn: readonly string[];
}

export const EMPTY_SHELF: Shelf = { rev: -1, wares: new Map(), onSale: new Set(), held: new Map(), worn: [] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : []);

function wareOf(v: unknown): Ware | null {
  if (!isObj(v)) return null;
  const id = str(v["id"]);
  const kind = str(v["kind"]);
  const price = num(v["price"]);
  if (id === null || kind === null || price === null) return null;
  return {
    id,
    kind,
    name: str(v["name"]) ?? id,
    blurb: str(v["blurb"]) ?? "",
    price,
    for: v["for"] === "members" ? "members" : "everyone",
    uses: num(v["uses"]),
    look: str(v["look"]),
    fx: str(v["fx"]),
    asks: v["asks"] === true,
    wait: num(v["wait"]) ?? 0,
  };
}

function holdingOf(v: unknown): Holding | null {
  if (!isObj(v)) return null;
  const item = str(v["item"]);
  const count = num(v["count"]);
  const bought = num(v["bought"]);
  return item === null || count === null || bought === null ? null : { item, count, bought };
}

/** The shelf in an answer from `GET /v1/game/items`, or null when it is not one. */
export function shelfOf(body: unknown): Shelf | null {
  if (!isObj(body) || !Array.isArray(body["items"])) return null;
  const wares = new Map<string, Ware>();
  for (const v of body["items"]) {
    const w = wareOf(v);
    if (w) wares.set(w.id, w);
  }
  const held = new Map<string, Holding>();
  for (const v of Array.isArray(body["held"]) ? body["held"] : []) {
    const h = holdingOf(v);
    if (h) held.set(h.item, h);
  }
  return {
    rev: num(body["rev"]) ?? 0,
    wares,
    onSale: new Set(strs(body["on_sale"])),
    held,
    worn: strs(body["worn"]),
  };
}

const known = (kind: string): kind is keyof typeof KINDS => Object.hasOwn(KINDS, kind);

/** Where an item of `kind` is worn; null for one used, or a kind the page does not know. */
export const slotOfKind = (kind: string): Slot | null => (known(kind) ? KINDS[kind].slot : null);

/** Whether an item of `kind` is used in front of the room (a gadget). */
export const usedKind = (kind: string): boolean => known(kind) && KINDS[kind].use !== null;

/** What the stall's card for an item shows: its one button, and a line in plain words. */
export interface Card {
  readonly button: "buy" | "wear" | "take_off" | "in_bag" | null;
  /** The buy button is shown but cannot be pressed. */
  readonly off: boolean;
  readonly note: string | null;
}

/** What the player can do with Leaf just now. */
export interface Wallet {
  readonly open: boolean;
  readonly guest: boolean;
  readonly leaf: number;
}

export const NOTES = {
  closed: "Leaf cannot be spent here yet.",
  members: "For guild members.",
  soldOut: "Sold out.",
  kept: "In your bag, for good.",
} as const;

const shortBy = (price: number, leaf: number): string => `Not enough Leaf. It costs ${price}, you have ${leaf}.`;

/** The card for `ware`: worn items are worn or taken off; gadgets kept for good sit in the bag; the rest are bought. */
export function cardOf(ware: Ware, shelf: Shelf, wallet: Wallet): Card {
  const count = shelf.held.get(ware.id)?.count ?? 0;
  const slot = slotOfKind(ware.kind);
  if (count > 0 && slot !== null)
    return { button: shelf.worn.includes(ware.id) ? "take_off" : "wear", off: false, note: null };
  if (count > 0 && ware.uses === null) return { button: "in_bag", off: false, note: null };
  const left = count > 0 ? `${count} left in your bag.` : null;
  if (!shelf.onSale.has(ware.id)) return { button: null, off: true, note: left ?? NOTES.soldOut };
  const why = !wallet.open
    ? NOTES.closed
    : ware.for === "members" && wallet.guest
      ? NOTES.members
      : wallet.leaf < ware.price
        ? shortBy(ware.price, wallet.leaf)
        : null;
  return { button: "buy", off: why !== null, note: why ?? left ?? (ware.for === "members" ? NOTES.members : null) };
}

/** The items the stall shows, in the catalog's order: what is on sale, and what this player holds. */
export function stallOf(shelf: Shelf): Ware[] {
  const shown: Ware[] = [];
  for (const w of shelf.wares.values()) {
    if (!known(w.kind)) continue;
    if (shelf.onSale.has(w.id) || (shelf.held.get(w.id)?.count ?? 0) > 0) shown.push(w);
  }
  return shown;
}

/** One gadget in the bag: its uses left, or null for one kept for good. */
export interface InBag {
  readonly ware: Ware;
  readonly left: number | null;
}

/** The gadgets this player holds, in the catalog's order. */
export function bagOf(shelf: Shelf): InBag[] {
  const bag: InBag[] = [];
  for (const w of shelf.wares.values()) {
    const count = shelf.held.get(w.id)?.count ?? 0;
    if (count > 0 && usedKind(w.kind)) bag.push({ ware: w, left: w.uses === null ? null : count });
  }
  return bag;
}

/** The shelf after one use of a gadget with charges: one fewer, never below none. */
export function afterUse(shelf: Shelf, item: string): Shelf {
  const h = shelf.held.get(item);
  const w = shelf.wares.get(item);
  if (!h || !w || w.uses === null) return shelf;
  const held = new Map(shelf.held);
  held.set(item, { ...h, count: Math.max(0, h.count - 1) });
  return { ...shelf, held };
}

/** Seconds left to wait before the next use, whole, from `until` and `now` (both Leaf's ms); 0 when ready. */
export const waitLeft = (until: number | undefined, now: number): number =>
  until === undefined ? 0 : Math.max(0, Math.ceil((until - now) / 1000));

/** Why a use was held back, in plain words. */
export function heldWords(why: Held, until: number | undefined, now: number): string {
  switch (why) {
    case "waiting":
      return until === undefined ? "Just a moment." : `Ready in ${waitLeft(until, now)} s.`;
    case "not_held":
      return "You have none left.";
    case "slow_down":
      return "The room is busy. Try again in a moment.";
    case "too_long":
      return "That question is too long.";
    case "link":
      return "No links in questions.";
    case "unkind":
      return "The cone will not answer that.";
    case "muted":
    case "barred":
      return "You cannot ask anything just now.";
    case "resting":
      return "The cone is resting. Try again soon.";
    case "closed":
    case "members_only":
      return "That did not work. Try again.";
  }
}

// In seconds.
export const RATTLE = 1.5;
export const ANSWER_FOR = 5;
export const FLIP = 0.9;
export const TOSSED_FOR = 3;
export const SHOWER = 3;

/** What a use shows the room: by its item's kind, and its look or fx when the page knows it, else the kind's plain one. */
export type Show =
  | { readonly is: "cone"; readonly question: string | null; readonly answer: string | null }
  | { readonly is: "toss"; readonly answer: string | null }
  | { readonly is: "draw"; readonly answer: string | null }
  | { readonly is: "shower" }
  | { readonly is: "sparkle" }
  | null;

export function showOf(ware: Ware | undefined, text: string | undefined, drew: string | undefined): Show {
  if (!ware) return null;
  const answer = drew ?? null;
  if (ware.kind === "draw") {
    if (ware.look === "cone") return { is: "cone", question: text ?? null, answer };
    if (ware.look === "emerald") return { is: "toss", answer };
    return { is: "draw", answer };
  }
  if (ware.kind === "burst") return ware.fx === "leaves" ? { is: "shower" } : { is: "sparkle" };
  return null;
}

/** How long a show lasts, in seconds. */
export function showFor(show: NonNullable<Show>): number {
  switch (show.is) {
    case "cone":
      return RATTLE + (show.answer === null ? 0 : ANSWER_FOR);
    case "toss":
      return FLIP + TOSSED_FOR;
    case "draw":
      return TOSSED_FOR;
    case "shower":
      return SHOWER;
    case "sparkle":
      return 1;
  }
}

/** What a show looks like `t` seconds in: the gadget held up (and how hard it shakes or how high it flies), and the words over the user. */
export interface Moment {
  readonly held: "cone" | "emerald" | null;
  readonly shake: number;
  readonly lift: number;
  readonly words: string | null;
  /** When the words first show, so they are said once. */
  readonly says: "question" | "answer" | null;
}

const QUIET: Moment = { held: null, shake: 0, lift: 0, words: null, says: null };

export function momentOf(show: NonNullable<Show>, t: number): Moment {
  if (t < 0 || t >= showFor(show)) return QUIET;
  switch (show.is) {
    case "cone":
      return t < RATTLE
        ? { held: "cone", shake: 1, lift: 0, words: show.question, says: show.question === null ? null : "question" }
        : { held: "cone", shake: 0, lift: 0, words: show.answer, says: "answer" };
    case "toss": {
      if (t >= FLIP) return { held: "emerald", shake: 0, lift: 0, words: show.answer, says: "answer" };
      const k = t / FLIP;
      return { held: "emerald", shake: 0, lift: 4 * k * (1 - k), words: null, says: null };
    }
    case "draw":
      return { held: null, shake: 0, lift: 0, words: show.answer, says: "answer" };
    case "shower":
    case "sparkle":
      return QUIET;
  }
}
