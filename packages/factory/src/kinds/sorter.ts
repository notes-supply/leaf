/**
 * The sorter: takes things in from behind; the one thing it is set to (`set`) goes out to its left,
 * or once flipped to its right, everything else ahead. Set to everything but (`but`), the other way
 * round: the thing it is set to goes ahead, and everything else to its side. With nothing set it is a
 * belt, whatever it is set to send. While the tile a thing goes to has no room, it waits.
 *
 * Which side it sends to is kept as a splitter keeps the way it puts first, 1 + the way, but only 3
 * is kept: 0 is the left, the way every sorter sent before one could be set to the right. Everything
 * but is kept as a splitter keeps its first way turned in (`ins`, `ALL_BUT`): a sorter has no way in
 * but its back, so the bit was free, and the ways' byte carries it wherever a piece is kept.
 */
import type { Lay } from "../build.ts";
import type { KeptPiece } from "../cells.ts";
import type { Kept, Piece } from "../pieces.ts";
import type { Item, NONE } from "../tables.ts";
import type { Wire, Yard } from "../yard.ts";
import { gradeKept, tintKept } from "./kept.ts";
import { kind, type Unchecked } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { anything, behindOnly, carrierCondition, carrierWords, crossed, empty, lay } from "./line.ts";
import { nowhere } from "./say.ts";

/** The bit of a sorter's `ins` that sets it to send everything but the thing it is set to to its side. */
export const ALL_BUT = 1;
/** Nothing set (the tables' `NONE`): a kind's module imports none of the rules at run time. */
const NOTHING: typeof NONE = 255;

/** The way it sends the thing it is set to: 1, to its left, or 2, to its right. */
export const sortWay = (y: { readonly first: Uint8Array }, i: number): 1 | 2 => (y.first[i] === 3 ? 2 : 1);

/** Whether the sorter on a tile is set to send everything but the thing it is set to to its side. */
export const sortsAllBut = (y: { readonly ins: Uint8Array }, i: number): boolean => ((y.ins[i] ?? 0) & ALL_BUT) !== 0;

/**
 * The way the sorter on a tile sends the thing `n`: its side's (`sortWay`) or ahead (0). The thing it
 * is set to goes to its side, and anything else ahead; set to everything but, the other way round;
 * with nothing set, everything ahead. The tick and the plumbing ask it alike, and it makes nothing.
 */
export function sortedWay(y: Pick<Yard, "set" | "ins" | "first">, i: number, n: number): number {
  const set = y.set[i] ?? NOTHING;
  const but = set !== NOTHING && ((y.ins[i] ?? 0) & ALL_BUT) !== 0;
  return (n === set) !== but ? sortWay(y, i) : 0;
}

/** Advances and hands on what it carries, the one way it goes, when the tile there takes it. */
function hands(k: Kit, y: Yard, i: number, wire: Wire): void {
  k.stepJunction(y, i, wire);
}

/** Sends what it is set to to its right or its left. */
function sideTo(k: Kit, y: Yard, i: number, right: boolean): void {
  const first = right ? 3 : 0;
  if (y.first[i] === first) return;
  y.first[i] = first;
  k.changed(y);
}

/** Sets it to send everything but the thing it is set to to its side, or only that thing. */
function butTo(k: Kit, y: Yard, i: number, on: boolean): void {
  const ins = on ? ALL_BUT : 0;
  if (y.ins[i] === ins) return;
  y.ins[i] = ins;
  k.changed(y);
}

/** Sets the one thing it sends to its side, or with nothing makes it a belt. */
function sort(k: Kit, y: Yard, i: number, n: Item | null): void {
  y.set[i] = n ?? k.NONE;
  k.changed(y);
}

/**
 * What it keeps: what it sends to its side, its colour, its side where it is the right (2), whether
 * it sends everything but that thing (`ins`, `ALL_BUT`), and its grade.
 */
const keeps = (k: Kit, _kind: number, v: Unchecked): Kept => ({
  ...(typeof v.recipe === "number" && k.isItem(v.recipe) ? { recipe: v.recipe } : {}),
  ...tintKept(k, v),
  ...(v.first === 2 ? { first: 2 } : {}),
  ...(typeof v.ins === "number" && (v.ins & ALL_BUT) !== 0 ? { ins: ALL_BUT } : {}),
  ...gradeKept(k, v),
});

/** Sets its side and whether it sends everything but its thing as kept: neither needs anything unlocked. */
function waysTo(_k: Kit, y: Yard, i: number, kept: Kept): void {
  y.shut[i] = 0;
  y.ins[i] = (kept.ins ?? 0) & ALL_BUT;
  if (kept.first !== undefined) y.first[i] = kept.first + 1;
}

/** A kept sorter's thing, side and whether it sends everything but its thing, as it may keep them. */
function onto(k: Kit, y: Yard, i: number, _r: number, o: KeptPiece): void {
  const kept = keeps(k, y.kind[i] ?? k.NONE, { ...k.unpackWays(k.whole(o.ways, 255) ?? 0), recipe: o.recipe });
  if (kept.recipe !== undefined) y.set[i] = kept.recipe;
  waysTo(k, y, i, kept);
}

export const sorter = kind({
  name: "sorter",
  info: {
    name: "Sorter",
    cost: 12,
    draw: 0,
    gives: 0,
    what: "Takes items in from behind. The item it is set to goes out to its left, or to its right once flipped. Everything else goes straight on. Set to everything except its item, it does the opposite. While the belt an item goes to is full, the sorter waits.",
  },
  graded: true,
  carries: true,
  tint: "alone",
  ways: 3,
  regraded: true,
  rules: {
    sides: behindOnly,
    closed: (_k, y, i) => (sortWay(y, i) === 1 ? 4 : 2),
    sends: (_k, y, i, n) => 1 << sortedWay(y, i, n),
    wants: anything,
    room: empty,
    give: lay,
    hands,
    ready: (k, y, i, to) => crossed(k, y, i) && k.wayOut(y, i, sortedWay(y, i, y.item[i] ?? k.NONE)) === to,
    condition: carrierCondition,
    // A carrier's words, but none of its ways is shut or turned in, whatever it is set to send.
    words: (k, y, i, state) => {
      const n = y.item[i] ?? k.NONE;
      return state === "blocked" && k.isItem(n)
        ? { line: nowhere(k, y, i, n, false, 0), stuck: n }
        : carrierWords(k, y, i, state);
    },
    set: { sort, side: sideTo, but: butTo },
    laid: (k, y, i, l: Lay) => void (l.right === undefined || sideTo(k, y, i, l.right)),
    asLaid: (_k, p: Piece): Lay => ({ ...p, right: p.first === 2 }),
    keeps,
    waysTo,
    onto,
  },
});
