import { boxDesignAt } from "./boxes.ts";
/**
 * Many pieces at once: standing a set all or none (a run of belt, a copy, a blueprint set down),
 * moving a set as one, taking a set away, and the yard's blueprints. Each is built on what a single
 * piece does in `build.ts`.
 */
import {
  at,
  clearCarrier,
  costOf,
  type Dir,
  DX,
  DY,
  isDir,
  type Lay,
  otherMouth,
  priceAt,
  type Refund,
  refusal,
  removePiece,
  right,
  setDown,
  type Spent,
  turn,
} from "./build.ts";
import { type Clock, clockAt, clockIn, hasClock, isFull, placeClocks } from "./clocks.ts";
import { factoryWhy, filledFactory, floorArea, makeFactory, shellPrice } from "./floors.ts";
import { detach, joinedTiles, link, linksKept, linksOf, restoreJoined } from "./joined.ts";
import { RULES } from "./kinds/list.ts";
import { join } from "./lines.ts";
import { sharesAt } from "./shares.ts";
import { cornerOf, FACING, isBig, OWN, pieceOf, sizeOf } from "./sizes.ts";
import {
  BELT,
  BOX,
  FIXED,
  FRONT_INPUTS,
  gradeOf,
  highest,
  isFactory,
  isGraded,
  isKind,
  type Item,
  JOINABLE,
  type Kind,
  LINED,
  locked,
  makesThing,
  MOST,
  NONE,
  type Open,
  price,
  SHUTS,
  SPANS,
} from "./tables.ts";
import { farShutToBits, farWay, packWays, unpackWays } from "./tiles.ts";
import { KIT } from "./wire.ts";
import { changed, cover, holderOf, PIECE_PARTS, type Print, tunnelOf, type Yard } from "./yard.ts";

export { packWays, unpackWays } from "./tiles.ts";

/** What a piece keeps when it is copied, moved or kept in a blueprint, besides what it is, where and which way: only what is not as new. */
export interface Kept {
  /** What it is set to (`Yard.set`): a machine's, sorter's or Leapfrog's thing, a pad's rocket by its thing, a crate's size by its power of two (`kinds/cratesize.ts`). */
  readonly recipe?: Item;
  readonly open?: false;
  readonly tint?: number;
  readonly shut?: number;
  /**
   * For a splitter, the way it puts first: 0 ahead, 1 left, 2 right. Never a way it has shut. For a
   * sorter, 2 where it sends the thing it is set to to its right; with none, it sends it left.
   */
  readonly first?: number;
  /** For a Leapfrog, tiles skipped beyond the first. For a machine, 1 to take beside its outlets. For a splitter, its ways out turned to take things in, a bit each as `shut` has them: never a shut way, nor the way put first. */
  readonly ins?: number;
  /** For a splitter, its shares, packed (`shares.ts`): never on a shut way nor one turned in; with them, no way is put first. */
  readonly shares?: number;
  /** Its grade, when it is above 1. */
  readonly grade?: number;
  /** Its clock, where it has one other than 100% (`clocks.ts`). */
  readonly clock?: Clock;
  /** For a box, the design it does, by its number (`boxes.ts`). */
  readonly design?: number;
}

/** Copy and blueprints take the current layout, including unsaved edits. Never copy stock or work. */
export interface Interior {
  readonly walls: boolean;
  readonly pieces: readonly Piece[];
  readonly plan: number;
  readonly version: number;
}

/** A piece as it is asked for: what, on which tile, which way, and what it keeps. */
export interface Piece extends Kept {
  readonly interior?: Interior;
  readonly kind: Kind;
  readonly x: number;
  readonly y: number;
  readonly dir: Dir;
  /** For a tunnel, how many tiles it passes under. */
  readonly span: number;
}

/** A piece's settings for its sides as one byte (`packWays`). */
export const waysOn = (y: Yard, i: number): number => packWays(y.shut[i] ?? 0, y.first[i] ?? 0, y.ins[i] ?? 0);

/** Sets the ways a piece keeps on the tile it stands on, as far as the yard may have them, as its kind says (`Hooks.waysTo`). */
export function waysTo(y: Yard, i: number, k: Kind, kept: Kept): void {
  if (JOINABLE[k]) return link(y, i, linksOf({ kind: k, ...kept }));
  if (FRONT_INPUTS[k]) y.ins[i] = kept.ins ?? 0;
  else RULES[k]?.waysTo(KIT, y, i, kept);
}

/** What a record has of what a piece keeps, if that kind of piece may keep it, as its kind says (`Hooks.keeps`); and a clock, for a kind with one. */
export function keptOf(v: { readonly [K in keyof Kept]?: unknown }, k: Kind): Kept {
  let settings = RULES[k]?.keeps(KIT, k, v) ?? {};
  if (JOINABLE[k] && (v.shut || v.first === 0)) {
    const mask = (typeof v.shut === "number" ? v.shut & 7 : 0) | (v.first === 0 ? 8 : 0);
    settings = { ...settings, ...linksKept(mask) };
  }
  const kept = FRONT_INPUTS[k] && v.ins === 1 ? { ...settings, ins: 1 } : settings;
  const c = hasClock(k) ? clockIn(v.clock) : null;
  return c === null || isFull(c) ? kept : { ...kept, clock: c };
}

/** What the piece standing on a tile keeps. */
export function keptAt(y: Yard, i: number): Kept {
  const k = y.kind[i] ?? NONE;
  if (!isKind(k)) return {};
  const r = holderOf(y, i);
  const h = y.holders;
  const recipe = y.set[i] ?? NONE;
  return keptOf(
    {
      ...(recipe === NONE ? {} : { recipe }),
      ...(SHUTS[k] === 1 && r >= 0 && h.open[r] === 0 ? { open: false } : {}),
      tint: y.tint[i],
      shut: y.shut[i],
      first: (y.first[i] ?? 0) - 1,
      ins: y.ins[i],
      shares: sharesAt(y, i),
      grade: y.grade[i],
      clock: clockAt(h, r),
      design: boxDesignAt(y, i),
    },
    k,
  );
}

/**
 * Every tile a piece stands on, across and down, its own first: a tunnel's way-in mouth and the tile
 * it comes up on; every tile of a piece of more than one (`sizes.ts`).
 */
export function cellsOf(p: {
  readonly kind: number;
  readonly x: number;
  readonly y: number;
  readonly dir: number;
  readonly span: number;
}): (readonly [number, number])[] {
  const far = SPANS[p.kind] === 1 ? p.span + 1 : 0;
  if (far > 0)
    return [
      [p.x, p.y],
      [p.x + (DX[p.dir] ?? 0) * far, p.y + (DY[p.dir] ?? 0) * far],
    ];
  const f = FACING[p.kind]?.[p.dir & 3];
  return f ? Array.from(f.dx, (dx, t) => [p.x + dx, p.y + (f.dy[t] ?? 0)] as const) : [[p.x, p.y]];
}

/** The tiles a set of pieces stands on: each one's own, then for a tunnel the one it comes up on, or the rest of a piece of more than one. */
export const tilesOf = (y: Yard, pieces: readonly Piece[]): number[] =>
  pieces.flatMap((p) => cellsOf(p).map(([x, z]) => at(y, x, z)));

/** The box of tiles a set of pieces fills: its top-left corner, and how many tiles across and down. */
export function boxOf(pieces: readonly Piece[]): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pieces)
    for (const [x, z] of cellsOf(p)) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, z);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, z);
    }
  return pieces.length === 0 ? { x: 0, y: 0, w: 0, h: 0 } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * A piece turned a quarter turn right about the corner of the set it is in: its middle turned, so a
 * piece of more than one tile stands on the middle of its tiles turned, or the middle's top left.
 * Worked in twice the tiles, so that a middle between tiles stays whole.
 */
function turned(p: Piece): Piece {
  const [w, h] = sizeOf(p.kind, p.dir);
  const [cx, cy] = cornerOf(p.kind, p.dir);
  const mx = 2 * (p.x + cx) + w - 1;
  const my = 2 * (p.y + cy) + h - 1;
  const d = right(p.dir);
  const [w2, h2] = sizeOf(p.kind, d);
  const [cx2, cy2] = cornerOf(p.kind, d);
  const mask = linksOf(p);
  if (mask) {
    const { shut: _shut, first: _first, ...rest } = p;
    p = { ...rest, ...linksKept(((mask << 1) | (mask >> 3)) & 15) };
  }
  return Object.assign({}, p, { x: (-my - (w2 - 1)) / 2 - cx2, y: (mx - (h2 - 1)) / 2 - cy2, dir: d });
}

/** A set of pieces turned as one, `turns` quarter turns to the right, with the corner of its box on (x, y). */
export function placed(pieces: readonly Piece[], turns: number, x: number, y: number): Piece[] {
  let out = pieces;
  for (let k = turns & 3; k > 0; k--) out = out.map(turned);
  const box = boxOf(out);
  return out.map((p): Piece => Object.assign({}, p, { x: p.x - box.x + x, y: p.y - box.y + y }));
}

/** The pieces standing on some tiles, each once and never the depot; a tunnel on its way-in mouth, a piece of more than one tile on its own, whichever was named. */
export function piecesAt(y: Yard, tiles: readonly number[]): Piece[] {
  const out = new Map<number, Piece>();
  const W = y.land.w;
  for (const named of joinedTiles(y, tiles)) {
    const t = named < 0 ? named : pieceOf(y, named);
    const k = y.kind[t] ?? NONE;
    const d = y.dir[t] ?? 0;
    if (!isKind(k) || FIXED[k] === 1 || !isDir(d)) continue;
    const span = y.span[t] ?? 0;
    const back = span < 0 ? 1 - span : 0;
    const x = (t % W) - (DX[d] ?? 0) * back;
    const z = Math.floor(t / W) - (DY[d] ?? 0) * back;
    const near = at(y, x, z);
    const far = span < 0 ? t : span > 0 ? otherMouth(y, t) : -1;
    const kept = far >= 0 ? tunnelKept(y, near, far, k) : keptAt(y, t);
    const f = isFactory(k) && y.factories.get(t);
    const piece: Piece = { kind: k, x, y: z, dir: d, span: Math.abs(span), ...kept };
    if (f) {
      if (!out.has(near)) {
        const pieces = piecesAt(f.floor, Array.from(f.floor.kind.keys()));
        out.set(near, { ...piece, interior: { walls: f.walls, pieces, plan: f.plan, version: f.version } });
      }
    } else out.set(near, piece);
  }
  return [...out.values()];
}

/** What a tunnel keeps as one blueprint/copy `Piece`: its colour, grade, way-in shut/ahead, far exit and far shut sides. */
function tunnelKept(y: Yard, near: number, far: number, k: Kind): Kept {
  const out = farWay(y, far);
  const ins = ((y.ins[near] ?? 0) & 1) | (farShutToBits(y, far) << 1);
  return keptOf(
    {
      tint: y.tint[near],
      shut: y.shut[near],
      first: out > 0 ? out : -1,
      ins,
      grade: y.grade[near],
    },
    k,
  );
}

/** The tiles of the pieces within a rectangle: a tunnel only with both mouths in it, a piece of more than one tile only whole, never the depot. */
export function within(y: Yard, x0: number, y0: number, x1: number, y1: number): number[] {
  const out: number[] = [];
  const inside = ([x, z]: readonly [number, number]): boolean => x >= x0 && x <= x1 && z >= y0 && z <= y1;
  for (let z = Math.max(0, y0); z <= Math.min(y.land.h - 1, y1); z++)
    for (let x = Math.max(0, x0); x <= Math.min(y.land.w - 1, x1); x++) {
      const i = at(y, x, z);
      const k = y.kind[i] ?? NONE;
      if (k !== NONE && FIXED[k] !== 1 && (y.part[i] === 0 || y.part[i] === OWN) && wholeIn(y, i, x, z, inside))
        out.push(i);
    }
  return out;
}

/** Whether every tile of the piece standing on (x, z), its tile `i`, is one `inside` says: a tunnel's other mouth too, whichever is named. */
function wholeIn(
  y: Yard,
  i: number,
  x: number,
  z: number,
  inside: (at: readonly [number, number]) => boolean,
): boolean {
  const k = y.kind[i] ?? NONE;
  const d = (y.dir[i] ?? 0) & 3;
  const g = y.joined.get(i);
  if (g)
    return (
      inside([g.i % y.land.w, Math.floor(g.i / y.land.w)]) &&
      inside([(g.i % y.land.w) + g.w - 1, Math.floor(g.i / y.land.w) + g.h - 1])
    );
  if (isBig(k)) return cellsOf({ kind: k, x, y: z, dir: d, span: 0 }).every(inside);
  const span = y.span[i] ?? 0;
  const far = (Math.abs(span) + 1) * Math.sign(span);
  return inside([x + (DX[d] ?? 0) * far, z + (DY[d] ?? 0) * far]);
}

/**
 * What a set of pieces costs to stand, each priced in turn by `priceAt`, the pieces to hand used as
 * setting it down uses them. With `bare`, as if on clear ground: what a blueprint or a copy costs
 * before it is aimed anywhere.
 */
export function priceOf(
  y: Yard,
  pieces: readonly Pick<Piece, "kind" | "x" | "y" | "grade" | "span" | "design" | "interior">[],
  bare = false,
  spare = Uint8Array.from(y.spare),
  shells?: Map<Kind, number>,
): number {
  let cost = 0;
  for (const p of pieces) {
    if (isFactory(p.kind)) {
      shells ??= new Map();
      const n = shells.get(p.kind) ?? 0;
      cost += shellPrice(y, p.kind, n);
      shells.set(p.kind, n + 1);
      continue;
    }
    const t = bare ? -1 : at(y, p.x, p.y);
    const i = t < 0 ? t : pieceOf(y, t);
    const there = i < 0 ? NONE : (y.kind[i] ?? NONE);
    cost += bare
      ? costOf(y, p.kind, p.grade, spare, p.span, p.design)
      : priceAt(y, p.kind, p.x, p.y, p.grade, spare, p.span, p.design);
    if (there === p.kind) continue;
    if (there !== NONE && y.free[i] === 1) spare[there] = (spare[there] ?? 0) + 1;
    if ((spare[p.kind] ?? 0) > 0) spare[p.kind] = (spare[p.kind] ?? 0) - 1;
  }
  // Shells are placed before their machines. Each spare can be used once across the whole copy.
  for (const p of pieces) if (p.interior) cost += priceOf(y, p.interior.pieces, true, spare);
  return cost;
}

/**
 * Why a yard may not have a piece as it is asked for, wherever it stands: its kind at its grade, the
 * recipe it is told to make (what a sorter is set to is no recipe), its colour, and what its kind
 * says more (`Hooks.locks`: a splitter's way put first and its ways in; a sorter's side needs nothing
 * unlocked).
 */
export const pieceRefusal = (open: Open, p: Piece): string | null =>
  locked(open, { build: p.kind, grade: p.grade }) ??
  (linksOf(p) ? locked(open, { joining: true }) : null) ??
  (p.recipe !== undefined && makesThing(p.kind, p.recipe) ? locked(open, { make: p.recipe }) : null) ??
  ((p.tint ?? 0) > 0 ? locked(open, { use: "paint" }) : null) ??
  RULES[p.kind]?.locks(KIT, open, p) ??
  null;

/** The tiles setting a piece down changes: a piece of its kind standing there, both mouths of a tunnel, or else its own. */
function claims(y: Yard, p: Piece): number[] {
  const i = at(y, p.x, p.y);
  if (i < 0 || y.kind[i] !== p.kind || isBig(p.kind)) return tilesOf(y, [p]);
  const mouth = otherMouth(y, i);
  return mouth < 0 ? [i] : [i, mouth];
}

/**
 * For each of a set of pieces, why it cannot stand where it is asked, or nothing. With `moving`,
 * the tiles the set is being moved off count as empty, and a piece cannot go where anything else stands.
 */
export function refusals(
  y: Yard,
  pieces: readonly Piece[],
  moving: readonly number[] | null = null,
  paste = false,
  stops = { added: 0 },
): (string | null)[] {
  const lifted = (moving ?? []).map((i) => y.kind[i] ?? NONE);
  for (const i of moving ?? []) y.kind[i] = NONE;
  const taken = new Set<number>();
  let extra = 0;
  if (moving && y.factories.size) {
    for (const [j, i] of moving.entries())
      if (y.factories.has(i)) extra -= floorArea(lifted[j] ?? NONE, y.factories.get(i)?.walls);
  }
  const out = pieces.map((p) => {
    const tiles = claims(y, p);
    const shared = tiles.some((i) => taken.has(i));
    for (const i of tiles) taken.add(i);
    if (moving && tiles.some((i) => i >= 0 && y.kind[i] !== NONE)) return "Something is here already";
    // A move keeps the very same Factory, including one whose design may no longer be placed.
    if (isFactory(p.kind)) {
      const room = factoryWhy(y, p.kind, extra, p.interior?.walls);
      if (room) return room;
      extra += floorArea(p.kind, p.interior?.walls);
      if ((!moving || paste) && p.interior?.pieces.length) {
        const empty = makeFactory(y, 0, p.kind, 0, p.interior.walls);
        // Copied floors spend the same slots as the rest of the selection.
        const reason = refusals(empty.floor, p.interior.pieces, null, true, stops).find((r) => r !== null);
        if (reason) return reason;
      }
    }
    const lay = isFactory(p.kind)
      ? { ...p, paste, kept: true }
      : paste
        ? { ...p, paste: true }
        : moving && p.kind === BOX
          ? { ...p, kept: true }
          : p;
    const why = refusal(y, p.kind, p.x, p.y, Infinity, p.dir, lay, stops.added) ?? pieceRefusal(y.open, p);
    if (why === null && MOST[p.kind] === "stops" && y.kind[tiles[0] ?? -1] !== p.kind) {
      stops.added++;
    }
    return why ?? (shared ? "Two pieces cannot stand on one tile" : null);
  });
  (moving ?? []).forEach((i, k) => (y.kind[i] = lifted[k] ?? NONE));
  return out;
}

/** Why a set of pieces cannot be stood with `coins` in the purse, or nothing if it can. */
export function standRefusal(
  y: Yard,
  pieces: readonly Piece[],
  coins: number,
  why = refusals(y, pieces),
): string | null {
  const first = why.find((r) => r !== null);
  if (first !== undefined) return first;
  const short = priceOf(y, pieces) - coins;
  return short > 0 ? `Not enough Coins: ${short} short` : null;
}

/**
 * How `stand` sets a piece down: as it is asked for, and a sorter to the side it keeps (its left
 * unless it keeps the right), over a sorter as well as new: a sorter's side, like its way, is how it
 * stands, so a piece stood again where one of its kind stands puts both back.
 */
const laidAs = (p: Piece): Lay => RULES[p.kind]?.asLaid(KIT, p) ?? p;

/** Applies what a newly laid piece keeps onto its tile, saying whether a run joins its line's colour. */
function applyKept(y: Yard, i: number, p: Piece, kept: Kept, joins: boolean): boolean {
  // The colour it came with is of what stood there: a run is joined below, as a whole.
  y.tint[i] = kept.tint ?? 0;
  waysTo(y, i, p.kind, kept);
  const r = holderOf(y, i);
  if (kept.recipe !== undefined) y.set[i] = kept.recipe;
  if (kept.open === false && r >= 0) y.holders.open[r] = 0;
  return joins && LINED[p.kind] === 1;
}

/** Whether a run of belt starting on `(x, z)` may bend what stands there to face `d`: a belt, or a tunnel's far mouth once wide mouths are unlocked. */
function canBend(y: Yard, x: number, z: number, d: Dir): boolean {
  const i = at(y, x, z);
  const k = i < 0 ? NONE : (y.kind[i] ?? NONE);
  if (k === BELT) return true;
  return SPANS[k] === 1 && (y.span[i] ?? 0) < 0 && y.open.mouths && d !== (((y.dir[i] ?? 0) + 2) & 3);
}

/**
 * Stands a set of pieces, all of them or none, and says what it cost. One that is new keeps what it
 * was asked to and nothing else. With `joins`, as a run is laid, a new belt or tunnel asked for no
 * colour takes the colour of the line it joins; without it (a blueprint or copy), any overlapping
 * carrier is cleared of what it carried. `bend` is a belt (or far mouth with wide mouths) already standing where a run starts, turned to meet it.
 * Each is given the clock it was asked for, as far as the yard allows (`placeClocks`), unless `clocked`
 * is false: a plan of the whole yard gives them in its own order (`whole.ts`).
 */
export function stand(
  y: Yard,
  pieces: readonly Piece[],
  coins: number,
  joins = false,
  bend?: Pick<Piece, "x" | "y" | "dir">,
  clocked = true,
): Spent {
  const why =
    bend && !canBend(y, bend.x, bend.y, bend.dir)
      ? "There is no belt there to turn"
      : standRefusal(y, pieces, coins, refusals(y, pieces, null, !joins));
  if (why !== null) return { ok: false, why };
  if (bend) turn(y, bend.x, bend.y, bend.dir);
  let cost = 0;
  const laid: number[] = [];
  // Each piece's clock as it was asked for, none for 100%, given once all stand (`placeClocks`).
  const clocks: [number, Clock | null][] = [];
  for (const p of pieces) {
    const did = setDown(y, p.kind, p.x, p.y, p.dir, Infinity, joins ? laidAs(p) : { ...laidAs(p), paste: true });
    if (!did.ok) continue;
    cost += did.cost;
    const kept = keptOf(p, p.kind);
    for (const i of did.laid) if (applyKept(y, i, p, kept, joins)) laid.push(i);
    if (!did.laid.length && linksOf(p)) link(y, at(y, p.x, p.y), linksOf(p));
    if (!joins) clearCarrier(y, at(y, p.x, p.y));
    if (hasClock(p.kind)) clocks.push([at(y, p.x, p.y), kept.clock ?? null]);
  }
  join(y, laid);
  if (pieces.some(linksOf))
    restoreJoined(
      y,
      pieces.map((p) => at(y, p.x, p.y)),
    );
  if (clocked) placeClocks(y, clocks);
  for (const p of pieces) {
    if (!p.interior) continue;
    const f = y.factories.get(at(y, p.x, p.y));
    if (!f) throw new Error("Missing floor for a placed copy");
    const did = stand(f.floor, p.interior.pieces, Infinity);
    if (!did.ok) throw new Error(did.why);
    cost += did.cost;
    // A blueprint can outlive the saved layout it started from.
    const { plan, version } = p.interior;
    if (
      plan &&
      y.factoryPlans.some((b) => b.id === plan && b.kind === p.kind && b.walls === f.walls && b.version >= version)
    ) {
      f.plan = plan;
      f.version = version;
    }
  }
  return { ok: true, cost };
}

/** The per-tile parts of a piece, lifted off its tile to be set down on another. */
const PARTS = [
  "kind",
  "part",
  "dir",
  "item",
  "prog",
  "via",
  "tint",
  "turn",
  "shut",
  "first",
  "ins",
  "set",
  "grade",
  "free",
  "span",
  "row",
] as const;

/**
 * Moves the pieces on some tiles as one: turned `turns` quarter turns right, the corner of their box
 * on (x, y). All of them or none; each stays the piece it was, with what it holds. Costs nothing.
 */
export function move(y: Yard, tiles: readonly number[], turns: number, x: number, z: number): string | null {
  const from = piecesAt(y, tiles);
  if (from.length === 0) return "There is nothing here to move";
  const to = placed(from, turns, x, z);
  const left = tilesOf(y, from);
  const why = refusals(y, to, left).find((r) => r !== null);
  if (why !== undefined) return why;
  if (y.joined.size)
    for (const i of left) {
      const g = y.joined.get(i);
      if (g) detach(y, g);
    }
  const lifted = left.map((i) => PARTS.map((part) => y[part][i] ?? 0));
  // A splitter's shares go with it, as its ways do: they are its own, whichever way it faces; and a box's design and what it made.
  const shared = left.map((i) => y.shares.get(i));
  const boxed = left.map((i) => y.boxes.get(i));
  const factories = left.map((i) => y.factories.get(i));
  for (const i of left) y.factories.delete(i);
  for (const i of left) y.shares.delete(i);
  for (const i of left) y.boxes.delete(i);
  for (const i of left) {
    for (const part of PARTS)
      y[part][i] = part === "kind" || part === "item" || part === "set" ? NONE : part === "row" ? -1 : 0;
  }
  const ways = to.flatMap((p): Dir[] => cellsOf(p).map(() => p.dir));
  const covered = PARTS.indexOf("part");
  const destinations = tilesOf(y, to);
  // A move takes the dock with its route, including a pair of docks trading places.
  if (y.routes.length) {
    const moved = (i: number): number => destinations[left.indexOf(i)] ?? i;
    y.routes = y.routes.map((r) => {
      const load = r.from === y.site ? moved(r.load) : r.load;
      const drop = r.town === null && r.to === y.site ? moved(r.drop) : r.drop;
      return load === r.load && drop === r.drop ? r : { ...r, load, drop };
    });
  }
  destinations.forEach((i, k) => {
    const parts = lifted[k];
    // The rest of a piece of more than one tile is laid over its tiles, turned, below.
    if (!parts || i < 0 || (parts[covered] !== 0 && parts[covered] !== OWN)) return;
    PARTS.forEach((part, n) => (y[part][i] = parts[n] ?? 0));
    const s = shared[k];
    if (s) y.shares.set(i, s);
    const b = boxed[k];
    if (b) y.boxes.set(i, b);
    const f = factories[k];
    if (f) {
      f.tile = i;
      y.factories.set(i, f);
    }
    y.dir[i] = ways[k] ?? y.dir[i] ?? 0;
    y.via[i] = 0;
    const r = holderOf(y, i);
    if (r >= 0) y.holders.tile[r] = i;
    const t = tunnelOf(y, i);
    if (t >= 0) y.tunnels.tile[t] = i;
  });
  for (const p of to) {
    if (isBig(p.kind)) cover(y, at(y, p.x, p.y), p.kind, p.dir);
    if (linksOf(p)) link(y, at(y, p.x, p.y), linksOf(p));
  }
  if (to.some(linksOf)) restoreJoined(y, destinations);
  changed(y);
  y.powered = false;
  return null;
}

/**
 * The pieces a copy of what stands on some tiles stands: turned `turns` quarter turns right, the
 * corner of their box on (x, y), each keeping what a piece copied keeps; nothing if none stands there.
 * The copy is stood all or none (`stand`), as one command, however many pieces it is.
 */
export function copyOf(y: Yard, tiles: readonly number[], turns: number, x: number, z: number): Piece[] | null {
  const from = piecesAt(y, tiles);
  return from.length === 0 ? null : placed(from, turns, x, z);
}

/** Takes away every piece on some tiles, and says what comes back. */
export function clear(y: Yard, tiles: readonly number[], dismantle = false): Refund {
  const pieces = piecesAt(y, tiles);
  if (pieces.length === 0) return { ok: false, why: "There is nothing here to remove" };
  if (!dismantle && pieces.some((p) => filledFactory(y, at(y, p.x, p.y))))
    return { ok: false, why: "Confirm removal of the Modular Machine and its contents" };
  let refund = 0;
  for (const p of pieces) {
    const did = removePiece(y, p.x, p.y, dismantle);
    if (did.ok) refund += did.refund;
  }
  return { ok: true, refund };
}

// ---------- blueprints ----------

/** Why a set of pieces cannot be kept as a yard's blueprint in a place, or nothing if it can: each one, how many, and its box. */
export function blueprintRefusal(open: Open, slot: number, pieces: readonly Piece[]): string | null {
  if (pieces.length === 0) return "There is nothing here to save";
  const { w, h } = boxOf(pieces);
  for (const p of pieces) {
    const why = pieceRefusal(open, p);
    if (why !== null) return why;
  }
  return locked(open, { blueprint: slot, pieces: pieces.length, w, h });
}

/** A blueprint's pieces' clocks, a numerator and a denominator each (0 and 0 for none), or none where no piece has one (`Print.clocks`). */
export function clocksOf(pieces: readonly Piece[]): Uint32Array | undefined {
  if (!pieces.some((p) => p.clock)) return undefined;
  return Uint32Array.from(pieces.flatMap((p) => [p.clock?.n ?? 0, p.clock?.d ?? 0]));
}

/** The index of a shell stays the same when the yard shifts or the blueprint turns. */
export function printOf(pieces: readonly Piece[], whole: boolean): Print {
  const clocks = clocksOf(pieces);
  const interiors: [number, Interior][] = [];
  for (const [i, p] of pieces.entries()) {
    const f = p.interior;
    if (f && (f.pieces.length || f.plan || !f.walls)) interiors.push([i, f]);
  }
  return {
    pieces: packPieces(pieces),
    whole,
    ...(clocks ? { clocks } : {}),
    ...(interiors.length ? { interiors } : {}),
  };
}

/** Give each shell its own floor before aiming, pricing or standing a blueprint. */
export function blueprintPieces(print: Print): Piece[] {
  const pieces = piecesOf(print.pieces, print.clocks);
  for (const [i, interior] of print.interiors ?? []) {
    const p = pieces[i];
    if (p) pieces[i] = { ...p, interior };
  }
  return pieces;
}

/** A blueprint's pieces as numbers, `PIECE_PARTS` a piece. */
export function packPieces(pieces: readonly Piece[]): Uint16Array {
  const out = new Uint16Array(pieces.length * PIECE_PARTS);
  pieces.forEach((p, n) =>
    out.set(
      [
        p.kind,
        p.x,
        p.y,
        p.dir,
        p.span,
        p.recipe ?? NONE,
        p.open === false ? 0 : 1,
        p.tint ?? 0,
        packWays(p.shut ?? 0, (p.first ?? -1) + 1, p.ins ?? 0),
        p.grade ?? 1,
      ],
      n * PIECE_PARTS,
    ),
  );
  return out;
}

// A land's footprint and a plan's coordinate width need just the first
// five words. A full factory plan can have thousands of settings.
function positionAt(bytes: Uint16Array, from: number): Piece | null {
  const kind = bytes[from] ?? NONE;
  const dir = bytes[from + 3] ?? 0;
  if (!isKind(kind) || !isDir(dir)) return null;
  return { kind, x: bytes[from + 1] ?? 0, y: bytes[from + 2] ?? 0, dir, span: bytes[from + 4] ?? 0 };
}

/** A plan's positions in order, without its settings or clocks. */
export function* positionsOf(bytes: Uint16Array) {
  for (let from = 0; from + PIECE_PARTS <= bytes.length; from += PIECE_PARTS) {
    const p = positionAt(bytes, from);
    if (p) yield p;
  }
}

/** A blueprint's pieces read back from its numbers, and its clocks where it keeps any (`Print.clocks`). */
export function piecesOf(bytes: Uint16Array, clocks?: Uint32Array): Piece[] {
  const out: Piece[] = [];
  for (let from = 0, n = 0; from + PIECE_PARTS <= bytes.length; from += PIECE_PARTS, n++) {
    const p = positionAt(bytes, from);
    if (!p) continue;
    const clock =
      clocks && (clocks[2 * n + 1] ?? 0) > 0 ? { n: clocks[2 * n] ?? 0, d: clocks[2 * n + 1] ?? 1 } : undefined;
    out.push({
      ...p,
      ...keptOf(
        {
          recipe: bytes[from + 5] ?? NONE,
          open: bytes[from + 6] === 0 ? false : undefined,
          tint: bytes[from + 7] ?? 0,
          ...unpackWays(bytes[from + 8] ?? 0),
          grade: bytes[from + 9] ?? 1,
          clock,
        },
        p.kind,
      ),
    });
  }
  return out;
}

/** Keeps the pieces on some tiles as the blueprint in a place. Says why it cannot be done, or nothing when it is. */
export function saveBlueprint(y: Yard, slot: number, tiles: readonly number[]): string | null {
  const pieces = placed(piecesAt(y, tiles), 0, 0, 0);
  const why = blueprintRefusal(y.open, slot, pieces);
  if (why === null) y.blueprints[slot] = printOf(pieces, false);
  return why;
}

/**
 * The pieces of the blueprint in a place, turned `turns` quarter turns right with the corner of its
 * box on (x, y); a plan of the whole yard's on the tiles they were kept on, however it is aimed;
 * nothing if there is none.
 */
export function blueprintAt(y: Yard, slot: number, turns: number, x: number, z: number): Piece[] | null {
  const print = y.blueprints[slot];
  if (!print) return null;
  const pieces = blueprintPieces(print);
  return print.whole ? pieces : placed(pieces, turns, x, z);
}

/** Throws away the blueprint in a place. Says whether there was one. */
export function deleteBlueprint(y: Yard, slot: number): boolean {
  if (!y.blueprints[slot]) return false;
  y.blueprints[slot] = null;
  return true;
}

// ---------- raising an area ----------

/** The grade each piece is raised to: the highest the yard may build of its kind, or with `to`, that grade (a card's Upgrade, one grade up). */
type TargetGrade = number | "next";
const raisedTo = (y: Yard, p: Piece, to?: TargetGrade): number =>
  to === "next" ? (p.grade ?? 1) + 1 : (to ?? highest(y.open, p.kind));

/** The pieces on some tiles that can be raised: of a kind with a grade, below the grade they would be raised to, which the yard may build. */
const raisable = (y: Yard, tiles: readonly number[], to?: TargetGrade): Piece[] =>
  piecesAt(y, tiles).filter((p) => {
    const g = raisedTo(y, p, to);
    return isGraded(p.kind) && (p.grade ?? 1) < g && g <= highest(y.open, p.kind);
  });

/** What raising every piece on some tiles to the highest grade the yard may build of its kind (or to `to`) costs. */
export const upgradePrice = (y: Yard, tiles: readonly number[], to?: TargetGrade): number =>
  raisable(y, tiles, to).reduce(
    (sum, p) => sum + price(p.kind, raisedTo(y, p, to), p.span) - price(p.kind, gradeOf(p.kind, p.grade), p.span),
    0,
  );

/** Why the pieces on some tiles cannot be raised with `coins` in the purse, or nothing if they can. */
export function upgradeRefusal(y: Yard, tiles: readonly number[], coins: number, to?: TargetGrade): string | null {
  if (raisable(y, tiles, to).length === 0) return "Nothing here can be raised";
  const short = upgradePrice(y, tiles, to) - coins;
  return short > 0 ? `Not enough Coins: ${short} short` : null;
}

/**
 * Raises every piece on some tiles that can be raised to the highest grade the yard may build of its
 * kind, or with `to` to that grade, all of them or none, and says what it cost: each is laid again
 * where it stands, as a build over it at that grade lays it, for the same Coins.
 */
export function upgrade(y: Yard, tiles: readonly number[], coins: number, to?: TargetGrade): Spent {
  const why = upgradeRefusal(y, tiles, coins, to);
  if (why !== null) return { ok: false, why };
  const cost = upgradePrice(y, tiles, to);
  for (const p of raisable(y, tiles, to)) {
    const grade = raisedTo(y, p, to);
    const tile = at(y, p.x, p.y);
    if (y.joined.has(tile)) {
      y.grade[tile] = grade;
      changed(y);
    } else setDown(y, p.kind, p.x, p.y, p.dir, Infinity, { grade, span: p.span });
  }
  return { ok: true, cost };
}
