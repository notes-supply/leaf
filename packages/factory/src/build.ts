/**
 * Building in the yard, taking things away, turning and setting pieces, and buying plots.
 * Everything that costs Coins is told the balance and says what it took. What only some kinds of
 * piece may be or be set to is each kind's to say (`kinds/`): where it may stand, what it is laid
 * over, the other tiles it stands on, and what each command that sets something on a piece does.
 */
import { coinsText } from "@sequoia-leaf/core";

import { boxDesignAt, boxPrice } from "./boxes.ts";
import { fellPriceAt } from "./content/plots.ts";
import { factoryWhy, filledFactory, makeFactory, shellPrice } from "./floors.ts";
import { coverRefusal } from "./footprint.ts";
import { detach, restoreJoined } from "./joined.ts";
import type { Hop } from "./kinds/hop.ts";
import type { Setters } from "./kinds/kind.ts";
import { RULES } from "./kinds/list.ts";
import { fitsOrder, keepsFor } from "./kinds/maker.ts";
import { digs, exitOf } from "./kinds/tunnel.ts";
import { fullPlotPrice, homeSaving, type Land, ownedCost, plotPrice } from "./land.ts";
import { join } from "./lines.ts";
import { isBig, pieceOf } from "./sizes.ts";
import {
  ALL_ITEMS,
  ALL_KINDS,
  BELT,
  BOX,
  CARRIES,
  FAST,
  FIXED,
  FRONT_INPUTS,
  gradeOf,
  isFactory,
  isKind,
  type Item,
  type Kind,
  KIND_INFO,
  LINED,
  LOADING,
  locked,
  MOST,
  NONE,
  OVER,
  type Plot,
  price,
  REACHES,
  RECIPE,
  type Recipe,
  SPAN_MOST,
  SPANS,
  STUDIES,
} from "./tables.ts";
import { at, type Dir, ground } from "./tiles.ts";
import { KIT } from "./wire.ts";
import {
  changed,
  enough,
  face,
  held,
  holderOf,
  holds,
  insTo,
  place,
  redwoodAt,
  standingTree,
  take,
  tunnelOf,
  vacate,
  type Yard,
} from "./yard.ts";

export { at, BACK, type Dir, DX, DY, isDir, kindAt, LEFT, otherMouth, RIGHT, right } from "./tiles.ts";
export { insTo } from "./yard.ts";

/** What came of trying to spend Coins: what it cost, or why not, in plain words. */
export type Spent = { readonly ok: true; readonly cost: number } | { readonly ok: false; readonly why: string };
/** What came of taking something away: the Coins that come back, or why not. */
export type Refund = { readonly ok: true; readonly refund: number } | { readonly ok: false; readonly why: string };
/** What came of setting a piece down: what it cost and the tiles it was laid on, or why not. */
export type Laid =
  | { readonly ok: true; readonly cost: number; readonly laid: readonly number[] }
  | { readonly ok: false; readonly why: string };

/**
 * How a piece is to be set down beyond its kind, tile and way: its grade (1 if not said), a
 * tunnel's span (if not said, the nearest it can come up at; over a tunnel, if said, that tunnel's),
 * and whether a sorter sends what it is set to its right (if not said, a new one sends it left and
 * one set down over a sorter sends it as that one did).
 */
export interface Lay extends Hop {
  /** A copy of a layout keeps its wall openings. */
  readonly interior?: { readonly walls: boolean };
  /** A town buyer's new dock takes over a belt, with its load going to the route in the same command. */
  readonly dispatch?: boolean;
  readonly grade?: number;
  readonly span?: number;
  readonly right?: boolean;
  /** For a tunnel pasted or stood from a blueprint/copy: way-in shut (`0..7`), far exit (`0..2`) and packed `ins` (`0..7`). */
  readonly mouth?: { readonly shut: number; readonly far: 0 | 1 | 2; readonly ins: number };
  /** Pasting a blueprint or copy (`stand` without `joins`): an identical tunnel may stand over itself so carried items clear. */
  readonly paste?: boolean;
  /** For a box, the design it does, by its number (`boxes.ts`). */
  readonly design?: number;
  /** Moving or reading back a Factory already standing, even if its design cannot be placed anew. */
  readonly kept?: boolean;
}

/**
 * What it costs to stand one more of a kind at a grade, a tunnel under `span` tiles: its price, less
 * the plain price of one (grade 1, as short as its kind is priced alike) while the yard has one to hand (`spare`).
 */
export const costOf = (y: Yard, k: Kind, g = 1, spare: Uint8Array = y.spare, span = 0, design?: number): number =>
  isFactory(k)
    ? shellPrice(y, k)
    : k === BOX
      ? boxPrice(y, design)
      : price(k, gradeOf(k, g), span) - ((spare[k] ?? 0) > 0 ? price(k, gradeOf(k)) : 0);

/** What comes back for the piece on a tile taken away: what it cost at its grade and span, less the plain price of one for one the yard had to hand. */
export function worthAt(y: Yard, t: number): number {
  const i = pieceOf(y, t);
  const k = y.kind[i] ?? NONE;
  if (isFactory(k)) return y.factories.get(i)?.paid ?? 0;
  if (k === BOX) return boxPrice(y, boxDesignAt(y, i));
  return price(k, y.grade[i] ?? 0, y.span[i] ?? 0) - (y.free[i] === 1 ? price(k, gradeOf(k)) : 0);
}

/** The building's own receipt plus what the spade would return for its contents.
 * Count a large piece at its anchor and a tunnel at its entrance only. */
export function pieceRefund(y: Yard, tile: number): number {
  let total = worthAt(y, tile);
  const floor = y.factories.get(pieceOf(y, tile))?.floor;
  if (floor)
    for (let i = 0; i < floor.kind.length; i++) {
      const k = floor.kind[i] ?? NONE;
      if (k === NONE || FIXED[k] === 1 || (floor.span[i] ?? 0) < 0 || pieceOf(floor, i) !== i) continue;
      total += worthAt(floor, i);
    }
  return total;
}

export function refundAt(y: Yard, tile: number): number {
  const group = y.joined.get(tile);
  return group ? group.tiles.reduce((sum, i) => sum + worthAt(y, i), 0) : pieceRefund(y, tile);
}

/** Whether a kind may be set down in the place of what stands: one its kind says it goes over (a splitter on a belt). */
export const replaces = (k: number, there: number): boolean => there !== k && (OVER[k] ?? []).includes(there);

/**
 * What building a kind at a grade on a tile takes from the purse, a tunnel to run under `span` tiles:
 * over one of its kind, what its grade costs more (or, lower, gives back), at the span it has; else
 * its cost, less what a replaced piece gives back.
 */
export function priceAt(
  y: Yard,
  k: Kind,
  x: number,
  z: number,
  g = 1,
  spare: Uint8Array = y.spare,
  span = 0,
  design?: number,
): number {
  const t = at(y, x, z);
  const i = t < 0 ? t : pieceOf(y, t);
  const there = i < 0 ? NONE : (y.kind[i] ?? NONE);
  if (there === NONE) return costOf(y, k, g, spare, span, design);
  const has = y.span[i] ?? 0;
  if (there === k && k !== BOX) return price(k, gradeOf(k, g), has) - price(k, y.grade[i] ?? 0, has);
  return costOf(y, k, g, spare, span, design) - worthAt(y, i);
}

/** How many tiles a piece set down here facing `d` runs under: for a tunnel, the span asked for, or the nearest it can come up at; 0 for the rest. */
const spanFor = (y: Yard, k: Kind, x: number, z: number, d: number, lay: Lay): number =>
  SPANS[k] === 1 ? (lay.span ?? exitOf(KIT, y, x, z, d)?.span ?? 0) : 0;

/** Whether a tunnel may pass under a tile: under anything but the depot. */
export const digsUnder = (y: Yard, x: number, z: number): boolean => digs(KIT, y, x, z);

/** Where a tunnel going in at a tile would come up: the nearest clear tile beyond one to three others, or the end of `span`. */
export const tunnelExit = (
  y: Yard,
  x: number,
  z: number,
  d: number,
  span?: number,
): { x: number; y: number; span: number } | null => exitOf(KIT, y, x, z, d, span);

/** What a kind is called in a sentence: "the depot". */
const lower = (k: number): string => (KIND_INFO[k]?.name ?? "").toLowerCase();

/** Why a kind cannot be built here with `coins` in the purse, or nothing if it can. */
export function refusal(
  y: Yard,
  k: Kind,
  x: number,
  z: number,
  coins: number,
  d: number = 0,
  lay: Lay = {},
  stopDelta = 0,
): string | null {
  const bad = ground(y, x, z);
  if (bad !== null) return bad;
  if (FIXED[k] === 1) return `There is only one ${lower(k)}`;
  const g = gradeOf(k, lay.grade);
  const lock =
    locked(y.open, { build: k, grade: g }) ?? (lay.kept && !y.inside ? null : factoryWhy(y, k, 0, lay.interior?.walls));
  if (lock !== null) return lock;
  const i = at(y, x, z);
  const there = y.kind[i] ?? NONE;
  if (FIXED[there] === 1) return `The ${lower(there)} stands here`;
  if (there !== NONE && y.joined.has(i)) return "Split these machines first";
  const why = standsOver(y, k, i, d, g, lay);
  if (why !== null) return why;
  if (there !== k && MOST[k] === "stops") {
    const limit = locked(y.open, { stops: stops(y) + stopDelta + 1 });
    if (limit) return limit;
  }
  if (coins < priceAt(y, k, x, z, g, y.spare, spanFor(y, k, x, z, d, lay), lay.design)) return "Not enough Coins";
  return null;
}

/**
 * Why a kind cannot stand on the tile `i` over what stands there, as its kind says: laid over one of
 * its kind, a piece turns it and raises or lowers it to its grade, as its kind lets it (`Hooks.over`);
 * else where it goes, nothing or what it may take the place of, and its own checks.
 */
function standsOver(y: Yard, k: Kind, i: number, d: number, g: number, lay: Lay): string | null {
  const there = y.kind[i] ?? NONE;
  const r = RULES[k];
  if (!r) return null;
  // One of more than one tile is laid again only from its own tile, and turned only where it fits.
  if (there === k && pieceOf(y, i) === i) return r.over(KIT, y, i, d, g, lay) ?? covers(y, k, i, d, i);
  if (isBig(k)) return covers(y, k, i, d) ?? r.refusal(KIT, y, i, d, lay);
  if (there !== NONE && !replaces(k, there) && !(lay.dispatch && k === LOADING && there === BELT))
    return "Something is here already";
  return r.refusal(KIT, y, i, d, lay);
}

/** Why a kind of more than one tile cannot stand on the tile `i` facing `d` (over the piece on `self`); nothing for one of one tile. */
const covers = (y: Yard, k: Kind, i: number, d: number, self = -1): string | null =>
  isBig(k) ? coverRefusal(y, k, i % y.land.w, Math.floor(i / y.land.w), d, self) : null;

/**
 * Builds something and says what it cost: over one of its kind it turns it and raises or lowers it
 * to the grade asked for (a sorter to the side asked for too), keeping what it holds, its colour and
 * its other settings; a splitter or a joiner
 * set down on a belt takes its place, keeping what the belt carried and its colour; a tunnel is both
 * mouths at once. A new belt or tunnel takes the colour of the line it joins (`join`).
 */
export function build(y: Yard, k: Kind, x: number, z: number, d: Dir, coins: number, lay: Lay = {}): Spent {
  const did = setDown(y, k, x, z, d, coins, lay);
  if (!did.ok) return did;
  if (LINED[k] === 1) join(y, did.laid);
  return { ok: true, cost: did.cost };
}

/** Sets a piece down as `build` does, leaving a new belt or tunnel uncoloured. Says what it cost and the tiles laid on. */
export function setDown(y: Yard, k: Kind, x: number, z: number, d: Dir, coins: number, lay: Lay = {}): Laid {
  const why = refusal(y, k, x, z, coins, d, lay);
  if (why !== null) return { ok: false, why };
  const i = at(y, x, z);
  const there = y.kind[i] ?? NONE;
  const g = gradeOf(k, lay.grade);
  const cost = priceAt(y, k, x, z, g, y.spare, spanFor(y, k, x, z, d, lay), lay.design);
  if (there === k) {
    relay(y, k, i, d, g, lay);
    return { ok: true, cost, laid: [] };
  }
  // A replaced belt goes back as if taken away; what it carried and its colour stay.
  const kept =
    there === NONE ? null : { item: y.item[i] ?? NONE, prog: y.prog[i] ?? 0, via: y.via[i] ?? 0, tint: y.tint[i] ?? 0 };
  if (there !== NONE && y.free[i] === 1) y.spare[there] = (y.spare[there] ?? 0) + 1;
  place(y, i, k, d, g);
  if (isFactory(k)) makeFactory(y, i, k, -++y.factorySerial, lay.interior?.walls, cost);
  if (FRONT_INPUTS[k]) y.ins[i] = 1;
  RULES[k]?.laid(KIT, y, i, lay);
  if ((y.spare[k] ?? 0) > 0) {
    // One of the pieces the yard has to hand.
    y.free[i] = 1;
    y.spare[k] = (y.spare[k] ?? 0) - 1;
  }
  if (kept) {
    y.item[i] = kept.item;
    y.prog[i] = kept.prog;
    y.via[i] = kept.via;
    y.tint[i] = kept.tint;
  }
  const laid = [i, ...(RULES[k]?.lays(KIT, y, i, d, g, lay) ?? [])];
  changed(y);
  if (REACHES[k] === 1) y.powered = false;
  return { ok: true, cost, laid };
}

/** A piece laid over one of its kind turns it (but one its kind keeps fast) and raises or lowers it to its grade, both mouths of a tunnel. */
function relay(y: Yard, k: Kind, i: number, d: Dir, g: number, lay: Lay): void {
  const mouth = KIT.otherMouth(y, i);
  const turns = FAST[k] !== 1;
  if (y.grade[i] !== g || (turns && y.dir[i] !== d)) changed(y);
  if (turns) face(y, i, d);
  y.grade[i] = g;
  if (mouth >= 0) y.grade[mouth] = g;
  RULES[k]?.laid(KIT, y, i, lay);
}

/** Empties what sits on one tile, saying whether anything was there. */
function emptyTile(y: Yard, i: number): boolean {
  if (y.item[i] === NONE && y.prog[i] === 0 && y.via[i] === 0) return false;
  y.item[i] = NONE;
  y.prog[i] = 0;
  y.via[i] = 0;
  return true;
}

/** Empties what lies under the ground in a tunnel's row, saying whether anything was there. */
function emptyUnder(y: Yard, t: number, span: number): boolean {
  let cleared = false;
  const base = t * SPAN_MOST;
  for (let s = 0; s < span; s++) {
    if (y.tunnels.under[base + s] === NONE && y.tunnels.along[base + s] === 0) continue;
    y.tunnels.under[base + s] = NONE;
    y.tunnels.along[base + s] = 0;
    cleared = true;
  }
  return cleared;
}

/** Whether a carrier (belt, splitter, joiner, sorter or tunnel) currently carries an item on its tile or under the ground. */
export function carrying(y: Yard, i: number): boolean {
  if (i < 0 || CARRIES[y.kind[i] ?? NONE] !== 1) return false;
  if (y.item[i] !== NONE) return true;
  const mouth = KIT.otherMouth(y, i);
  if (mouth >= 0 && y.item[mouth] !== NONE) return true;
  const wayIn = (y.span[i] ?? 0) > 0 ? i : mouth;
  const t = wayIn >= 0 ? tunnelOf(y, wayIn) : -1;
  if (t < 0) return false;
  const base = t * SPAN_MOST;
  const span = Math.abs(y.span[i] ?? 0);
  for (let s = 0; s < span; s++) if (y.tunnels.under[base + s] !== NONE) return true;
  return false;
}

/** Empties what a carrier (belt, splitter, joiner, sorter or tunnel) carries, leaving the piece itself standing. */
export function clearCarrier(y: Yard, i: number): void {
  if (i < 0 || CARRIES[y.kind[i] ?? NONE] !== 1) return;
  let cleared = emptyTile(y, i);
  const mouth = KIT.otherMouth(y, i);
  if (mouth >= 0 && emptyTile(y, mouth)) cleared = true;
  const wayIn = (y.span[i] ?? 0) > 0 ? i : mouth;
  const t = wayIn >= 0 ? tunnelOf(y, wayIn) : -1;
  if (t >= 0 && emptyUnder(y, t, Math.abs(y.span[i] ?? 0))) cleared = true;
  if (cleared) changed(y);
}

const STOP_KINDS = ALL_KINDS.filter((k) => MOST[k] === "stops");

/** Stops on this floor alone, for a layout that replaces it. */
export function localStops(y: Yard): number {
  let n = 0;
  for (const k of STOP_KINDS) for (let i = y.kind.indexOf(k); i >= 0; i = y.kind.indexOf(k, i + 1)) n++;
  return n;
}

/** The yard and all its Modular Machines share one depot and one allowance. */
export function stops(y: Yard): number {
  const yard = y.inside?.yard ?? y;
  let n = localStops(yard);
  for (const f of yard.factories.values()) n += localStops(f.floor);
  return n;
}

/** Whether tile `i` is a tunnel's far mouth. */
const farMouthAt = (y: Yard, i: number): boolean => i >= 0 && SPANS[y.kind[i] ?? NONE] === 1 && (y.span[i] ?? 0) < 0;

/**
 * Whether what stands on a tile can be turned: anything not kept fast, or a tunnel's far mouth once
 * wide mouths are unlocked. Never a fixed piece (`FIXED`: the depot, an outpost's house), which is set
 * down with its yard, facing as it always faces, and kept by none.
 */
export function turnable(y: Yard, x: number, z: number): boolean {
  const i = at(y, x, z);
  const there = i < 0 ? NONE : (y.kind[i] ?? NONE);
  if (there === NONE || FIXED[there] === 1 || y.joined.has(i)) return false;
  if (FAST[there] !== 1) return true;
  return farMouthAt(y, i) && y.open.mouths;
}

/** Turns a tunnel's far mouth to send along `d` (ahead, left or right of its axis), un-shutting that side if it was shut. */
function turnFarMouth(y: Yard, i: number, d: Dir): boolean {
  const axis = (y.dir[i] ?? 0) & 3;
  if (d === ((axis + 2) & 3)) return false;
  const first = d === axis ? 0 : d === ((axis + 3) & 3) ? 2 : 3;
  const outWay = first === 2 ? 1 : first === 3 ? 2 : 0;
  const shut = (y.shut[i] ?? 0) & ~(1 << outWay);
  if ((y.first[i] ?? 0) === first && (y.shut[i] ?? 0) === shut) return true;
  y.first[i] = first;
  y.shut[i] = shut;
  changed(y);
  return true;
}

/** Turns something to face another way, whichever of its tiles is named: one of more than one tile only where it fits turned; a tunnel's far mouth to ahead, left or right of its axis. Costs nothing. */
export function turn(y: Yard, x: number, z: number, d: Dir): boolean {
  if (!turnable(y, x, z)) return false;
  const i = pieceOf(y, at(y, x, z));
  const k = y.kind[i] ?? NONE;
  if (farMouthAt(y, i)) return turnFarMouth(y, i, d);
  if (y.dir[i] === d) return true;
  if (!isKind(k) || covers(y, k, i, d, i) !== null) return false;
  face(y, i, d);
  changed(y);
  return true;
}

/** Takes away the piece on a tile, as the spade takes it: what it held goes, and one of the pieces to hand goes back to hand. */
export function takeAway(y: Yard, t: number): void {
  // What a piece is, as its own tile keeps it, whichever of its tiles is named.
  const i = pieceOf(y, t);
  const g = y.joined.get(i);
  if (g) detach(y, g, true);
  const k = y.kind[i] ?? NONE;
  if (y.free[i] === 1) y.spare[k] = (y.spare[k] ?? 0) + 1;
  const f = y.factories.get(i);
  if (f)
    for (let t = 0; t < f.floor.kind.length; t++)
      if (f.floor.free[t]) {
        const kind = f.floor.kind[t] ?? NONE;
        y.spare[kind] = (y.spare[kind] ?? 0) + 1;
      }
  vacate(y, i);
}

/** Takes something away and says what comes back. Whatever it was holding is lost. The depot stays. */
export function remove(y: Yard, x: number, z: number, dismantle = false): Refund {
  const i = at(y, x, z);
  const group = y.joined.get(i);
  if (!group) return removePiece(y, x, z, dismantle);
  const refund = refundAt(y, i);
  for (const tile of group.tiles) takeAway(y, tile);
  return { ok: true, refund };
}

export function removePiece(y: Yard, x: number, z: number, dismantle = false): Refund {
  const t = at(y, x, z);
  const i = t < 0 ? t : pieceOf(y, t);
  const there = i < 0 ? NONE : (y.kind[i] ?? NONE);
  if (there === NONE) return { ok: false, why: "There is nothing here" };
  if (FIXED[there] === 1) return { ok: false, why: `The ${lower(there)} cannot be removed` };
  if (!dismantle && filledFactory(y, i))
    return { ok: false, why: "Confirm removal of the Modular Machine and its contents" };
  const refund = pieceRefund(y, i);
  // Both mouths of a tunnel go together.
  const mouth = KIT.otherMouth(y, i);
  takeAway(y, i);
  if (mouth >= 0) vacate(y, mouth);
  changed(y);
  if (REACHES[there] === 1) y.powered = false;
  return { ok: true, refund };
}

/** Removing a changed piece would normally tip out its stock. A layout swap has no
 * permission to do that. Keep every unchanged piece, even in the middle of a recipe. */
export function occupied(y: Yard, i: number): boolean {
  if (carrying(y, i)) return true;
  const h = y.holders,
    r = holderOf(y, i);
  return r >= 0 && (!!h.count[r] || !!h.work[r] || !!h.fuel[r] || h.out[r] !== NONE || h.also[r] !== NONE);
}

/** The recipes whose parts the machine on a tile keeps by it: the one it is told to make, or each it may make. */
export const keeps = (y: Yard, i: number): readonly Recipe[] => keepsFor(KIT, y, i);

/** What the piece on a tile takes being set by a command, by what the command sets; nothing where nothing stands or its kind takes none. */
function setter<S extends keyof Setters>(
  y: Yard,
  x: number,
  z: number,
  what: S,
): { i: number; set: NonNullable<Setters[S]> } | null {
  const t = at(y, x, z);
  const i = t < 0 ? t : pieceOf(y, t);
  const set = i < 0 ? undefined : RULES[y.kind[i] ?? NONE]?.set[what];
  return set ? { i, set } : null;
}

export function hasRoomForOrder(y: Yard, i: number, out: Item): boolean {
  const rec = RECIPE[out];
  return !!rec && fitsOrder(KIT, y, i, rec);
}

/**
 * Tells a machine to make one thing only, or with nothing to make whatever arrives. What it holds
 * beyond what it keeps for that (`keeps`, `holdsMost`) is tipped out. A launch pad is told its rocket,
 * with `was`, the rocket its card showed (`kinds/launchpad.ts`). Says why it could not, or nothing.
 */
export function setRecipe(y: Yard, x: number, z: number, out: Item | null, was?: Item): string | null {
  const g = y.joined.get(at(y, x, z));
  if (g) {
    detach(y, g);
    let why: string | null = null;
    for (const t of g.tiles) {
      why = setRecipe(y, t % y.land.w, Math.floor(t / y.land.w), out, was);
      if (why) break;
    }
    restoreJoined(y, g.tiles);
    return why;
  }
  const s = setter(y, x, z, "recipe");
  return s ? s.set(KIT, y, s.i, out, was) : "That cannot make it";
}

/** Leaves a loaded spring holding its cargo, even when the next pickup changes. */
export function setHop(y: Yard, x: number, z: number, hop: Hop): boolean {
  const s = setter(y, x, z, "hop");
  s?.set(KIT, y, s.i, hop);
  return s !== null;
}

/** Sets the one thing a sorter sends to its side, or with nothing makes it a belt. Says whether there was a sorter. */
export function setSort(y: Yard, x: number, z: number, n: Item | null): boolean {
  const s = setter(y, x, z, "sort");
  s?.set(KIT, y, s.i, n);
  return s !== null;
}

/** Sets the side a sorter sends the thing it is set to: its right, or its left. Says whether there was a sorter. */
export function setSide(y: Yard, x: number, z: number, toRight: boolean): boolean {
  const s = setter(y, x, z, "side");
  s?.set(KIT, y, s.i, toRight);
  return s !== null;
}

/** Sets a sorter to send everything but the thing it is set to to its side, or only that thing. Says whether there was a sorter. */
export function setSortBut(y: Yard, x: number, z: number, on: boolean): boolean {
  const s = setter(y, x, z, "but");
  s?.set(KIT, y, s.i, on);
  return s !== null;
}

/** Empties what a machine, crate or boiler holds, all of it or one kind of thing. Says how many went. */
export function tipOut(y: Yard, x: number, z: number, only: Item | null = null): number {
  const t = at(y, x, z);
  const i = t < 0 ? t : pieceOf(y, t);
  if (i < 0 || !holds(y.kind[i] ?? NONE)) return 0;
  const g = y.joined.get(i);
  if (g) {
    detach(y, g);
    let total = 0;
    for (const tile of g.tiles) total += tipOut(y, tile % y.land.w, Math.floor(tile / y.land.w), only);
    restoreJoined(y, g.tiles);
    return total;
  }
  const h = y.holders;
  const r = holderOf(y, i);
  if (h.count[r] === 0) return 0;
  let gone = 0;
  for (const n of ALL_ITEMS) {
    if (only !== null && n !== only) continue;
    gone += held(h, r, n);
    take(h, r, n, held(h, r, n));
  }
  if (gone === 0) return 0;
  if (lostPart(y, i, r)) {
    h.making[r] = NONE;
    h.last[r] = NONE;
    h.work[r] = 0;
  }
  h.idle[r] = 0;
  changed(y);
  return gone;
}

/** Whether what the holder on a tile (its row `r`) was part-way through has lost a part: a recipe's, or the folio a Study works on. */
function lostPart(y: Yard, i: number, r: number): boolean {
  const h = y.holders;
  const making = h.making[r] ?? NONE;
  if (STUDIES[y.kind[i] ?? NONE] === 1) return making !== NONE && held(h, r, making) === 0;
  const recipe = RECIPE[making];
  return !!recipe && !enough(h, r, recipe);
}

/** Opens or shuts a crate: shut, it takes things in and lets nothing out. Says whether there was a crate. */
export function setOpen(y: Yard, x: number, z: number, open: boolean): boolean {
  const s = setter(y, x, z, "open");
  s?.set(KIT, y, s.i, open);
  return s !== null;
}

/** Turns a Study's switch: on, it takes any goods toward research; off, folios alone. Says whether there was a Study. */
export function setStudyGoods(y: Yard, x: number, z: number, on: boolean): boolean {
  const s = setter(y, x, z, "goods");
  s?.set(KIT, y, s.i, on);
  return s !== null;
}

/** Tells a crate the most it holds: one of the sizes, or with none all a crate holds. Says whether there was a crate. */
export function setCrateHolds(y: Yard, x: number, z: number, size: number | null): boolean {
  const s = setter(y, x, z, "holds");
  s?.set(KIT, y, s.i, size);
  return s !== null;
}

/** Whether a number is one of a splitter's ways out: 0 ahead, 1 left, 2 right. */
const isWay = (way: number): boolean => way === 0 || way === 1 || way === 2;

/** Changes just this machine, from any tile of it. Its outlets always stay clear. */
export function setFrontInputs(y: Yard, x: number, z: number, on: boolean): boolean {
  const tile = at(y, x, z);
  const own = pieceOf(y, tile);
  if (!FRONT_INPUTS[y.kind[own] ?? NONE]) return false;
  insTo(y, own, on ? 1 : 0);
  return true;
}

/**
 * Shuts or opens one of a splitter's ways out: 0 for ahead, 1 for left, 2 for right. Shutting the
 * way it puts first puts none first. A way it took things in by takes nothing in, opened or shut.
 * Says whether there was a splitter.
 */
export function setWay(y: Yard, x: number, z: number, way: number, open: boolean): boolean {
  const s = isWay(way) ? setter(y, x, z, "way") : null;
  s?.set(KIT, y, s.i, way, open);
  return s !== null;
}

/**
 * Puts one of a splitter's open ways out first (0 ahead, 1 left, 2 right), or with null none: what
 * it carries goes that way while the tile there takes it, and only the rest to its other ways. Who
 * hands to whom is the same, so the plumbing stands. Says why it could not, or nothing.
 */
export function setFirst(y: Yard, x: number, z: number, way: number | null): string | null {
  const s = setter(y, x, z, "first");
  return s ? s.set(KIT, y, s.i, way) : "There is no splitter there";
}

/** Sets a splitter's shares (packed, `shares.ts`), or with null none, so it sends in turn. Says why not, or nothing. */
export function setSharesAt(y: Yard, x: number, z: number, packed: number | null): string | null {
  const s = setter(y, x, z, "shares");
  return s ? s.set(KIT, y, s.i, packed) : "There is no splitter there";
}

/**
 * Turns one of a splitter's ways out (0 ahead, 1 left, 2 right) to take things in, as it does from
 * behind, or with `on` false back to sending them out. A way turned in is neither shut nor put first.
 * Says whether there was a splitter.
 */
export function setIn(y: Yard, x: number, z: number, way: number, on: boolean): boolean {
  const s = isWay(way) ? setter(y, x, z, "in") : null;
  s?.set(KIT, y, s.i, way, on);
  return s !== null;
}

/**
 * Opens or shuts one side (`dir`, world direction) of a tunnel mouth for intake, once wide mouths
 * are unlocked. Says why it could not, or nothing.
 */
export function setMouth(y: Yard, x: number, z: number, dir: Dir, open: boolean): string | null {
  const s = setter(y, x, z, "mouth");
  return s ? s.set(KIT, y, s.i, dir, open) : "There is no tunnel there";
}

// ---------- land ----------

/**
 * What a plot asks to have delivered before it is bought (`Plotted.clearing`): null for one Coins alone buy. A clearing
 * that asks for nothing is none: a home site's land keeps one (`{}`) on each natural plot of the first ring (`rings.ts`).
 */
export function plotClearing(land: Land, id: Plot): Float64Array | null {
  const want = land.plots[id]?.clearing ?? null;
  return want?.some((n) => n > 0) === true ? want : null;
}

/**
 * Where a plot stands: the yard's already, for sale now, or not yet (and why). A plot is for sale once
 * the goals done open its step of the land (`Open.land`) and it shares an edge with a plot the yard owns.
 */
export function plotState(y: Yard, id: Plot): { state: "owned" | "for sale" | "not yet"; why: string | null } {
  const plot = y.land.plots[id];
  if (!plot) return { state: "not yet", why: "There is no such plot" };
  if (y.plots.includes(id)) return { state: "owned", why: null };
  if (plot.step > y.open.land) return { state: "not yet", why: `${plot.name} is not for sale yet` };
  const reached = y.land.touch[id]?.some((p) => y.plots.includes(p)) === true;
  if (!reached) return { state: "not yet", why: `${plot.name} does not touch the yard's land yet` };
  return { state: "for sale", why: null };
}

/**
 * Why a plot cannot be bought at `shown` with `coins` in the purse, or nothing if it can. The price is
 * the one the player was shown: a plot that rises costs more once another is bought (from another
 * tab, or earlier in the same batch), and then it is not bought at all.
 */
export function plotRefusal(y: Yard, id: Plot, shown: number, coins: number): string | null {
  const { state, why } = plotState(y, id);
  if (state === "owned") return "You already own that plot";
  if (state === "not yet") return why;
  if (plotClearing(y.land, id) && !y.cleared.includes(id))
    return `${y.land.plots[id]?.name ?? ""} must be cleared first`;
  const now = plotPrice(y, id);
  if (shown !== now) return `The price has changed: it is now ${coinsText(now)}`;
  return coins < now ? "Not enough Coins" : null;
}

/**
 * A founder's Coins (the gift of a member whose yard was here before the country opened): what the cheapest plot the
 * yard can buy next costs before the home saving, so the gift never falls. Of the plots for sale (one to be cleared first among them, as it is bought once cleared);
 * with none for sale, of every plot it does not own yet; and for a yard that owns every plot, what its dearest would cost
 * it bought last, the rest owned.
 */
export function founderCoins(y: Yard): number {
  let forSale = Number.POSITIVE_INFINITY;
  let notOwned = Number.POSITIVE_INFINITY;
  let dearest = 0;
  for (const p of y.land.plots) {
    if (y.plots.includes(p.plot)) {
      dearest = Math.max(dearest, fullPlotPrice({ land: y.land, plots: y.plots.filter((q) => q !== p.plot) }, p.plot));
      continue;
    }
    const costs = fullPlotPrice(y, p.plot);
    notOwned = Math.min(notOwned, costs);
    if (plotState(y, p.plot).state === "for sale") forSale = Math.min(forSale, costs);
  }
  return Number.isFinite(forSale) ? forSale : Number.isFinite(notOwned) ? notOwned : dearest;
}

/** How many redwoods a place has felled (every one, whenever). */
const felledCount = (y: Yard): number => {
  let n = 0;
  for (const t of y.felled) if (t === 1) n++;
  return n;
};

/** What the next redwood costs to fell, by how many the place has felled (`fellPriceAt`). */
export const fellPrice = (y: Yard): number => fellPriceAt(felledCount(y) + 1);

/** What felling `n` redwoods costs today, the first to the `n`th (`fellPriceAt`). */
export function felledCost(n: number): number {
  let sum = 0;
  for (let k = 1; k <= n; k++) sum += fellPriceAt(k);
  return sum;
}

/** What the redwoods a yard has felled cost today, its home's and each outpost's, each place counted from its first. */
export const fellingCost = (y: Yard): number =>
  [y, ...y.outposts].reduce((n, place) => n + felledCost(felledCount(place)), 0);

/** Why the redwood on a tile cannot be felled with `coins` in the purse, or nothing if it can. */
export function fellRefusal(y: Yard, x: number, z: number, coins: number, shown?: number): string | null {
  const i = at(y, x, z);
  if (i < 0 || !redwoodAt(y, i)) return "There is no redwood here";
  const plot = y.land.plots[y.land.plot[i] ?? NONE];
  if (!plot || !y.plots.includes(plot.plot)) return plot ? `${plot.name} is not the yard's yet` : "That is off the map";
  const now = fellPrice(y);
  if (shown !== undefined && shown !== now) return `The price has changed: it is now ${coinsText(now)}`;
  return coins < now ? "Not enough Coins" : null;
}

/**
 * Fells the redwood on a tile, every tile of it, at the price the player was shown (`shown`: refused
 * as a plot is if it has changed since), and says what it cost. It is never undone, and its Coins
 * never come back.
 */
export function fell(y: Yard, x: number, z: number, shown: number, coins: number): Spent {
  const why = fellRefusal(y, x, z, coins, shown);
  if (why !== null) return { ok: false, why };
  const cost = fellPrice(y);
  y.felled[standingTree(y, at(y, x, z))] = 1;
  return { ok: true, cost };
}

/** What the land a yard owns costs today, its home's and each outpost's, bought from none in the order owned (`ownedCost`). */
export const fullLandCost = (y: Yard): number =>
  [y, ...y.outposts].reduce((n, place) => n + ownedCost(place.land, place.plots), 0);

/** Today's price of all its land, after the home saving. */
export const landCost = (y: Yard): number => fullLandCost(y) - homeSaving(y);

/** Buys a plot at the price the player was shown, and says what it cost. */
export function buyPlot(y: Yard, id: Plot, shown: number, coins: number): Spent {
  const why = plotRefusal(y, id, shown, coins);
  if (why !== null) return { ok: false, why };
  // Its price before it is the yard's: owned, it would count toward its own rise.
  const cost = plotPrice(y, id);
  y.plots.push(id);
  // A plot the clearing queue handed over is bought: the page has no more to buy for it.
  if (y.queueCleared.includes(id)) y.queueCleared = y.queueCleared.filter((p) => p !== id);
  changed(y);
  return { ok: true, cost };
}
