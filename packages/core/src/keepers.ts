import { postGoods, postMarks } from "./post.ts";

/** A street opens from the square outwards. A sign belongs to one trade in one town.
 * The positions are permanent, like the numbers of the towns. Append new trades at the end. */
export const SHOPS = [
  { at: 1, name: "Print shop", sign: "Sealed letter", job: "press", words: "Please stop licking the window." },
  { at: 3, name: "Bakery", sign: "Golden loaf", job: "flour", words: "I left a pie out to cool. Have you seen a cat?" },
  { at: 9, name: "Clock shop", sign: "Brass clock", job: "clocks", words: "All my clocks agree twice a day." },
  { at: 27, name: "Dye shop", sign: "Purple duck", job: "dye", words: "We had a small spill. Mind the purple ducks." },
  { at: 81, name: "Seed shop", sign: "Little redwood", job: "trees", words: "That redwood came in a very small bag." },
  { at: 243, name: "Lamp shop", sign: "Last light", job: "lamps", words: "I leave one on for the last cart." },
  { at: 729, name: "Music shop", sign: "Songbird", job: "song", words: "The town band is a cat and a tin." },
  {
    at: 2187,
    name: "Ice cream",
    sign: "Triple scoop",
    job: "cone",
    words: "We tried a cone of every flavour. Send help.",
  },
] as const;

export interface ShopSign {
  readonly town: number;
  readonly shop: number;
}

export interface Signs {
  readonly earned: readonly ShopSign[];
  readonly hung: ShopSign | null;
}

export const sameSign = (a: ShopSign | null, b: ShopSign | null): boolean =>
  a === b || (a !== null && b !== null && a.town === b.town && a.shop === b.shop);

type Goods = Readonly<Record<string, number>>;
const goods = (xs: Goods = {}) => Object.values(xs).reduce((a, b) => a + b, 0);

interface Trade {
  readonly built?: { readonly all: Goods };
  readonly streetCredit?: number;
  readonly orderGoods?: number;
  readonly order: { readonly given: Goods } | null;
}

/** Older boards tell us only the current order. */
const ordered = (board?: Trade) => board?.orderGoods ?? goods(board?.order?.given);

/** Goods in the street, including the credit that kept every existing mark at the change. */
const delivered = (board?: Trade) => goods(board?.built?.all) + ordered(board) + (board?.streetCredit ?? 0);

/** The same marks open a shop on the map and at its counter. */
export function marksAt(board: Trade | undefined, received: number): number {
  return postMarks(received, delivered(board));
}

/** The next mark can be closer than the next shop. */
export function nextMark(board?: Trade): number {
  const total = delivered(board);
  return postGoods(postMarks(0, total) + 1) - total;
}

/** The next keeper can open early from a mix of letters and goods, including a partial cart. */
export function nextShop(board: Trade | undefined, received: number, plots: number) {
  const marks = marksAt(board, received);
  const shop = shopsAt(marks, plots);
  const next = shop < plots ? SHOPS[shop] : undefined;
  if (!next) return null;
  const letters = next.at - marks;
  return { shop, name: next.name, letters, goods: postGoods(next.at - received) - delivered(board) };
}

export function shopsAt(marks: number, plots: number): number {
  let n = 0;
  for (const shop of SHOPS) {
    if (marks < shop.at || n >= plots) break;
    n++;
  }
  return n;
}

/** A player can experiment and start over. Leaf checks the actual presses, never a claimed result. */
export const MOST_MOVES = 96;
const hour = (n: number) => ((n + 11) % 12) + 1;
const weights = [1, 2, 4, 8];
const lamps = [0, 1, 2, 3, 4];
const primary = ["Red", "Blue", "Yellow"];
export const MIXES = ["Purple", "Orange", "Green"] as const;
export const SCOOPS = ["Mint", "Berry", "Cream", "Cocoa"] as const;
export const NOTES = ["Do", "Mi", "So", "La"] as const;

/** A shop poses a different problem in each town. A wrong note or colour never spoils the work. */
export function keeperJob({ town, shop }: ShopSign, moves: readonly number[]) {
  const trade = SHOPS[shop];
  if (!trade || !Number.isSafeInteger(town) || town < 0 || moves.length > MOST_MOVES) return null;
  const fits = (size: number) => moves.every((m) => Number.isSafeInteger(m) && m >= 0 && m < size);
  const uses = (i: number) => moves.filter((m) => m === i).length;
  switch (trade.job) {
    case "press": {
      if (!fits(3)) return null;
      const rolls = [0, 1, 2].map((i) => (1 + (((town >> i) ^ i) & 1) + uses(i)) % 3);
      return { kind: trade.job, keys: ["Left", "Middle", "Right"], rolls, solved: rolls.every((r) => r === 0) };
    }
    case "flour": {
      if (!fits(weights.length)) return null;
      const want = 9 + (town % 6);
      const on = weights.map((_, i) => uses(i) % 2 !== 0);
      const total = weights.reduce((n, w, i) => n + (on[i] ? w : 0), 0);
      return { kind: trade.job, keys: weights.map((w) => `${w} oz`), want, on, total, solved: total === want };
    }
    case "clocks": {
      if (!fits(3)) return null;
      const want = 3 + 3 * (town % 4);
      const both = 3 * uses(1);
      const left = hour(want + 8 - (town % 3) + both + uses(0));
      const right = hour(want + 7 + (town % 3) + both + uses(2));
      return {
        kind: trade.job,
        keys: ["Left +1", "Both +3", "Right +1"],
        want,
        left,
        right,
        solved: left === want && right === want,
      };
    }
    case "dye": {
      if (!fits(3)) return null;
      const want = [0, 1, 2].map((i) => (town + i) % 3);
      // Red + blue, red + yellow, blue + yellow. Either colour can go in first.
      let first: number | null = null;
      let done = 0;
      for (const m of moves) {
        const mix = want[done];
        if (mix === undefined || m === 2 - mix || m === first) return null;
        if (first === null) first = m;
        else {
          first = null;
          done++;
        }
      }
      return { kind: trade.job, keys: primary, want, first, done, solved: done === want.length };
    }
    case "trees": {
      if (!fits(4)) return null;
      const heights = [2, 4, 1, 3].map((h) => 1 + ((h + town - 1) % 4));
      if (moves.some((m, i) => heights[m] !== i + 1)) return null;
      return {
        kind: trade.job,
        keys: heights.map((n) => `${n} ft`),
        heights,
        planted: moves.length,
        solved: moves.length === heights.length,
      };
    }
    case "lamps": {
      if (!fits(lamps.length)) return null;
      // Start lit and press three switches. Reversing them always works.
      const switches = [town % 5, (town + 1) % 5, (town + 3) % 5, ...moves];
      const lit = lamps.map((i) => switches.filter((m) => Math.abs(m - i) <= 1).length % 2 === 0);
      return { kind: trade.job, keys: lamps.map((i) => String(i + 1)), lit, solved: lit.every(Boolean) };
    }
    case "song":
    case "cone": {
      const tune = trade.job === "song";
      const keys = tune ? NOTES : SCOOPS;
      const pattern = tune ? [0, 1, 2, 1, 3, 0] : [1, 0, 3];
      const want = pattern.map((i) => (i + town) % keys.length);
      if (!fits(keys.length) || moves.some((m, i) => want[i] !== m)) return null;
      return { kind: trade.job, keys, want, done: moves.length, solved: moves.length === want.length };
    }
  }
}

export type KeeperJob = NonNullable<ReturnType<typeof keeperJob>>;
