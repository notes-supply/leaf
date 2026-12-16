/**
 * The crate: stores items and lets them out, whatever it holds most of first. Shut, it takes items in
 * and lets none out. Told one of the sizes, it holds no more than that (`cratesize.ts`): a buffer.
 */
import type { KeptPiece } from "../cells.ts";
import type { Kept } from "../pieces.ts";
import type { Wire, Yard } from "../yard.ts";
import { byteOfSize, crateHolds, sizeOfByte } from "./cratesize.ts";
import { keep, stockOnto } from "./holder.ts";
import { kind, type Unchecked, type Words } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { aheadOf, allButAhead, anything } from "./line.ts";
import { as, asItem, crateOutlet, holding } from "./say.ts";

/** Room for one more: what it holds and what it has out, under what it holds at most. */
function room(k: Kit, y: Yard, i: number): boolean {
  const h = y.holders;
  const r = k.holderOf(y, i);
  return (h.count[r] ?? 0) + (h.out[r] === k.NONE ? 0 : 1) < crateHolds(y, i);
}

/** Loads the crate's most-held item into `out` when `out` is empty. */
function pickMost(k: Kit, y: Yard, i: number, r: number, wire: Wire): void {
  const h = y.holders;
  if (h.out[r] !== k.NONE || (h.count[r] ?? 0) === 0) return;
  let most: number = k.NONE;
  let mostHas = 0;
  for (let n = 0; n < k.ITEM_COUNT; n++) {
    const has = h.stock[r * k.ITEM_COUNT + n] ?? 0;
    if (has > mostHas) {
      most = n;
      mostHas = has;
    }
  }
  if (most === k.NONE) return;
  k.take(h, r, most);
  h.out[r] = most;
  k.roomBeside(y, i, wire.waiting);
}

/** A line sets its own pace. Adjacent crates and wall openings have no grade,
 * so let them pass one tick of the yard's fastest unlocked belt between them.
 * Other neighbours still get one offer. Every item needs room at the receiver. */
function hands(k: Kit, y: Yard, i: number, wire: Wire): void {
  const h = y.holders;
  const r = k.holderOf(y, i);
  if (h.open[r] === 0 || (h.out[r] === k.NONE && h.count[r] === 0)) return;
  const to = k.ahead(y, i);
  const target = y.kind[to] ?? k.NONE;
  const line = k.carries(target);
  let left = 1;
  if (target === k.CRATE || target === k.HATCH || k.isFactory(target)) {
    const grade = y.open.kinds[k.BELT] ?? 1;
    left = Math.ceil((k.CARRY[grade] ?? k.ACROSS) / k.ACROSS);
  }
  do {
    pickMost(k, y, i, r, wire);
    if (h.out[r] === k.NONE || !k.sendOut(y, i, r, wire)) return;
    // Filling the last place must not leave the next item waiting at the outlet.
    if (target === k.CRATE && !room(k, y, to)) return;
  } while (line ? k.carrierRoom(y, to, wire) : --left > 0);
}

function condition(k: Kit, y: Yard, i: number): number {
  const r = k.holderOf(y, i);
  return y.holders.open[r] === 1 ? as((y.holders.count[r] ?? 0) > 0 ? "carrying" : "idle") : as("shut");
}

function words(k: Kit, y: Yard, i: number, state: string): Words {
  const r = k.holderOf(y, i);
  // An open crate picks and sends in the same step. An item left out did not get through.
  const out = asItem(k, y.holders.out[r] ?? k.NONE);
  if (out !== null && state !== "shut") return crateOutlet(k, y, i, out);
  const count = (y.holders.count[r] ?? 0) + (out === null ? 0 : 1);
  const line = `Holds ${count} of ${crateHolds(y, i)}${count > 0 ? `: ${holding(k, y, r, out)}` : ""}.`;
  return { line: state === "shut" ? `Shut: it lets no items out. ${line}` : line };
}

/** An open crate with an item out or in stock is ready for the tile it faces. */
function ready(k: Kit, y: Yard, i: number, to: number): boolean {
  if (k.nextOf(y, i) !== to) return false;
  const r = k.holderOf(y, i);
  return y.holders.open[r] === 1 && (y.holders.out[r] !== k.NONE || (y.holders.count[r] ?? 0) > 0);
}

/** Opens or shuts it: shut, it takes things in and lets nothing out. */
function open(k: Kit, y: Yard, i: number, to: boolean): void {
  const r = k.holderOf(y, i);
  if ((y.holders.open[r] === 1) === to) return;
  y.holders.open[r] = to ? 1 : 0;
  k.changed(y);
}

/**
 * Tells it to hold at most one of the sizes, or with none all a crate holds. What it holds past its
 * size stays, and goes out as it lets things out: it takes nothing in until it holds less.
 */
function holds(k: Kit, y: Yard, i: number, size: number | null): void {
  const b = size === null ? k.NONE : (byteOfSize(size) ?? k.NONE);
  if (y.set[i] === b) return;
  y.set[i] = b;
  k.changed(y);
}

/**
 * A kept crate: its size, what it held, up to what any crate holds now (never only its size: a crate
 * told a size while it held more keeps the rest), anything it had out, and shut if it was.
 */
function onto(k: Kit, y: Yard, i: number, r: number, o: KeptPiece): void {
  if (o.recipe !== undefined && sizeOfByte(o.recipe) !== null) y.set[i] = o.recipe;
  stockOnto(k, y, i, r, o, y.open.crate);
  if (o.out !== undefined && k.isItem(o.out)) y.holders.out[r] = o.out;
  y.holders.open[r] = o.closed === true ? 0 : 1;
}

/**
 * What a crate keeps in a blueprint or a copy: its size, by the byte it keeps it as (a thing's number,
 * as every piece's setting is kept: `Kept.recipe`), and shut if it is.
 */
function keeps(k: Kit, _kind: number, v: Unchecked): Kept {
  const b = v.recipe;
  const recipe = typeof b === "number" && sizeOfByte(b) !== null && k.isItem(b) ? b : null;
  return { ...(recipe === null ? {} : { recipe }), ...(v.open === false ? { open: false } : {}) };
}

export const crate = kind({
  name: "crate",
  info: {
    name: "Crate",
    cost: 20,
    draw: 0,
    gives: 0,
    what: "Stores items and passes them on. Tap it to shut it, or to set how many items it holds.",
  },
  holds: true,
  shuts: true,
  rules: {
    sides: allButAhead,
    next: aheadOf,
    wants: anything,
    room,
    give: keep,
    hands,
    ready,
    condition,
    words,
    set: { open, holds },
    most: () => 1e6,
    onto,
    keeps,
  },
});
