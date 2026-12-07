import { sortedWay } from "../kinds/sorter.ts";
/**
 * Taking a thing that waits at a way in of a fast carrier (faster than a tile a tick) into it: from a
 * belt's head, a tunnel's far mouth, or a holder's finished piece, and the ways in of such a carrier.
 * `arrival.ts` and `catchup.ts` take with these. Zero-allocation.
 */
import { toward } from "../land.ts";
import {
  ACROSS,
  CARRIES,
  CARRY,
  CRATE,
  HOLDS,
  ITEM_COUNT,
  NONE,
  SORTER,
  SPAN_MOST,
  SPANS,
  SPLITTER,
} from "../tables.ts";
import { ahead, farInDir, farInTile, farOut, otherMouth, WAY_TURN, wayIn } from "../tiles.ts";
import { holderOf, take, tunnelOf, type Wire, type Yard } from "../yard.ts";
import { clearTunnelSlot, type Delivery, LEN_MASK, merges, ORDER, tunnelItem, tunnelProg } from "./shared.ts";

function takeSegTile(
  y: Yard,
  head: number,
  t: number,
  idx: number,
  dst: number,
  side: number,
  n: number,
  v: number,
  wire: Wire,
  del: Delivery,
): boolean {
  if ((y.prog[t] ?? 0) < ACROSS || !del.accepts(y, dst, n, side, wire)) return false;
  y.item[t] = NONE;
  y.prog[t] = 0;
  y.via[t] = 0;
  del.hand(y, dst, n, side, 0, v, true, wire, 0);
  wire.waiting[head] = 0;
  if (idx === 0) del.roomBeside(y, t, wire.waiting);
  return true;
}

function pullFromSegment(
  y: Yard,
  src: number,
  node: number,
  dst: number,
  side: number,
  wire: Wire,
  del: Delivery,
): boolean {
  const start = wire.segStart[node] ?? 0;
  const len = (wire.segLen[node] ?? 0) & LEN_MASK;
  const tiles = wire.segTiles;
  const head = tiles[start + len - 1] ?? 0;
  if (head !== src || ahead(y, head) !== dst) return false;
  const v = CARRY[y.grade[head] ?? 0] ?? 0;
  const lim = Math.min(len, Math.max(1, Math.floor(v / ACROSS)));
  for (let d = 0; d < lim; d++) {
    const idx = len - 1 - d;
    const t = tiles[start + idx] ?? 0;
    const n = y.item[t] ?? NONE;
    if (n !== NONE) return takeSegTile(y, head, t, idx, dst, side, n, v, wire, del);
  }
  return false;
}

/** Takes the first thing at the end of a tunnel that plays as one line (its far mouth `src` takes no turns). */
function pullFromLine(y: Yard, src: number, dst: number, side: number, wire: Wire, del: Delivery): boolean {
  if ((y.span[src] ?? 0) >= 0 || farOut(y, src) !== dst) return false;
  const wayInTile = otherMouth(y, src);
  const span = wayInTile >= 0 ? (y.span[wayInTile] ?? 0) : 0;
  const tRow = wayInTile >= 0 ? tunnelOf(y, wayInTile) : -1;
  if (span <= 0 || tRow < 0 || wire.tunnelTurns[tRow] === 1) return false;
  return takeLineSlot(y, src, wayInTile, span, tRow * SPAN_MOST, dst, side, wire, del);
}

/** Takes into `dst` the first thing of the tunnel from `wayInTile` to `src` (its row's slots at `at`), as many tiles back as it goes in a tick, if it waits at its edge. */
function takeLineSlot(
  y: Yard,
  src: number,
  wayInTile: number,
  span: number,
  at: number,
  dst: number,
  side: number,
  wire: Wire,
  del: Delivery,
): boolean {
  const v = CARRY[y.grade[src] ?? 0] ?? 0;
  const total = span + 2;
  const lim = Math.min(total, Math.max(1, Math.floor(v / ACROSS)));
  for (let d = 0; d < lim; d++) {
    const idx = total - 1 - d;
    const n = tunnelItem(y, wayInTile, src, at, span, idx);
    if (n === NONE) continue;
    if (tunnelProg(y, wayInTile, src, at, span, idx) < ACROSS || !del.accepts(y, dst, n, side, wire)) return false;
    clearTunnelSlot(y, wayInTile, src, at, span, idx);
    del.hand(y, dst, n, side, 0, v, true, wire, 0);
    wire.waiting[src] = 0;
    if (idx === 0) del.roomBeside(y, wayInTile, wire.waiting);
    return true;
  }
  return false;
}

function mostHeldIn(y: Yard, r: number): number {
  const stock = y.holders.stock;
  let best: number = NONE;
  let bestCount = 0;
  for (let item = 0; item < ITEM_COUNT; item++) {
    const has = stock[r * ITEM_COUNT + item] ?? 0;
    if (has > bestCount) {
      best = item;
      bestCount = has;
    }
  }
  return best;
}

function pullFromHolder(
  y: Yard,
  src: number,
  k: number,
  dst: number,
  side: number,
  wire: Wire,
  del: Delivery,
): boolean {
  if (ahead(y, src) !== dst) return false;
  const h = y.holders;
  const r = holderOf(y, src);
  if (h.open[r] === 0) return false;
  const out = h.out[r] ?? NONE;
  const fromStock = out === NONE && k === CRATE && (h.count[r] ?? 0) > 0;
  const n = fromStock ? mostHeldIn(y, r) : out;
  if (n === NONE || !del.accepts(y, dst, n, side, wire)) return false;
  if (fromStock) take(h, r, n);
  else if ((h.more[r] ?? 0) > 0) h.more[r] = (h.more[r] ?? 1) - 1;
  else h.out[r] = NONE;
  del.hand(y, dst, n, side, 0, ACROSS, true, wire, 0);
  del.roomBeside(y, src, wire.waiting);
  return true;
}

/** Whether the tile `src` is a carrier of one tile, which sends what waits at its edge itself as it steps. */
export function isSingle(y: Yard, src: number, wire: Wire): boolean {
  const k = y.kind[src] ?? NONE;
  if (CARRIES[k] !== 1 || (wire.nodeOf[src] ?? -1) < wire.segCount) return false;
  if (SPANS[k] !== 1) return true;
  const wayInTile = otherMouth(y, src);
  return wayInTile >= 0 && wire.tunnelTurns[tunnelOf(y, wayInTile)] === 1;
}

/** Whether the carrier `i` (of kind `k`) hands what it holds to the tile `to`. */
export function feedsTarget(y: Yard, i: number, k: number, to: number, del: Delivery): boolean {
  if (k === SPLITTER) return del.wayOut(y, i, 0) === to || del.wayOut(y, i, 1) === to || del.wayOut(y, i, 2) === to;
  if (k === SORTER) {
    const n = y.item[i] ?? NONE;
    if (n === NONE) return false;
    return del.wayOut(y, i, sortedWay(y, i, n)) === to;
  }
  if (SPANS[k] === 1) return (y.span[i] ?? 0) < 0 && farOut(y, i) === to;
  return ahead(y, i) === to;
}

/** Takes one waiting thing into `dst` from a way in that is a belt, a tunnel playing as one line, or a holder. */
export function pullFromFeeder(y: Yard, src: number, dst: number, side: number, wire: Wire, del: Delivery): boolean {
  const k = y.kind[src] ?? NONE;
  const node = wire.nodeOf.length > 0 ? (wire.nodeOf[src] ?? -1) : -1;
  if (node >= 0 && node < wire.segCount) return pullFromSegment(y, src, node, dst, side, wire, del);
  if (SPANS[k] === 1) return pullFromLine(y, src, dst, side, wire, del);
  return HOLDS[k] === 1 && CARRIES[k] !== 1 ? pullFromHolder(y, src, k, dst, side, wire, del) : false;
}

// ---------- a fast carrier's ways in ----------

/** The tile a fast carrier's way in `s` takes from: a joiner's or belt's (0 behind, 1 left, 2 right), a far mouth's, a splitter's. */
export function mergeSource(y: Yard, j: number, s: number, isSplitter: boolean): number {
  if (!isSplitter) return (y.span[j] ?? 0) < 0 ? farInTile(y, j, s) : wayIn(y, j, s);
  if (s === 0) return wayIn(y, j, 0);
  const way = s - 1;
  return (((y.ins[j] ?? 0) >> way) & 1) === 1 ? toward(y.land, j, (y.dir[j] ?? 0) + (WAY_TURN[way] ?? 0)) : -1;
}

/** The side of `j` its way in `s` comes in by. */
export function mergeSide(y: Yard, j: number, s: number, isSplitter: boolean): number {
  const d = y.dir[j] ?? 0;
  if (!isSplitter)
    return (y.span[j] ?? 0) < 0 ? farInDir(y, j, s) : s === 0 ? (d + 2) & 3 : s === 1 ? (d + 3) & 3 : (d + 1) & 3;
  return s === 0 ? (d + 2) & 3 : (d + (WAY_TURN[s - 1] ?? 0)) & 3;
}

/** The way in a fast carrier takes from first: a joiner's, a far mouth's or a splitter's turn, or behind. */
export function firstWay(y: Yard, j: number, isSplitter: boolean, del: Delivery): number {
  if (!del.takesTurns(y, j)) return 0;
  return isSplitter ? (y.turn[j] ?? 0) >> 2 : (y.turn[j] ?? 0);
}

/** The way in of `j` that comes `r`th in the order it takes them: by its turn where they take turns, else as the tick steps them (`ORDER`). */
export function wayRanked(wire: Wire, node: number, r: number, turns: boolean, turn: number, ways: number): number {
  if (turns) return (turn + r) % ways;
  return r < 3 ? ((wire.waysIn[node] ?? 0) >> (ORDER + 2 * r)) & 3 : -1;
}

/**
 * Whether a thing handed into the fast merging carrier `to` (its node) by its side `side` comes up
 * behind what went before it, as a thing that waited does, so the place it takes leaves no gap ahead
 * of it. Where its ways take turns, one that joins the line there from a belt, a tunnel or a holder.
 * Where they do not, any thing once a thing has come in this tick: the first comes where it reaches, as
 * at every grade, so the way the tick steps first keeps every place it fills.
 */
export function joins(y: Yard, to: number, node: number, side: number, wire: Wire, del: Delivery): boolean {
  if (!merges(wire, node)) return false;
  if (!del.takesTurns(y, to)) return wire.nodeIn[node] === wire.phase;
  const from = toward(y.land, to, side);
  return from >= 0 && !isSingle(y, from, wire);
}

/**
 * Whether a thing handed into the carrier `to` (its node) by its side `side` now, having waited or
 * not (`fromWait`), comes up behind what went before it (`arrivalPos`): one that waited, or one that
 * `joins`. At a fast carrier more than one thing hands into, it marks that a thing came in this tick.
 */
export function packsIn(
  y: Yard,
  to: number,
  node: number,
  side: number,
  fromWait: boolean,
  wire: Wire,
  del: Delivery,
): boolean {
  if (!merges(wire, node)) return fromWait;
  const packs = fromWait || joins(y, to, node, side, wire, del);
  wire.nodeIn[node] = wire.phase;
  return packs;
}
