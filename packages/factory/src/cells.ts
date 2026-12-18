import { boxDesignAt } from "./boxes.ts";
/**
 * Pieces as bytes: the yard's own (`codec.ts`, its `cells`), and what an Undo puts back
 * (`history.ts`), in one format. A piece is read off its tile as a kept piece first (`keptPiece`),
 * and kept pieces are what is written (`packKept`) and read back (`unpackCells`). Reading a yard back
 * puts a kept piece back onto the piece stood where it was as the rules let it be now (`keptOnto`).
 *
 * The pieces' bytes are how many pieces there are (varint), then each piece in tile order: the tiles
 * since the last piece less one (varint); a byte of its kind (low four bits), its way (two bits),
 * whether it carries something (64) and whether more parts follow (128); if it carries, the thing
 * (byte) and its progress in eighths with the side it came in from (a byte, four bits each); if more
 * follow, which (varint, a bit each), then those:
 *   2 what it holds: how many kinds (varint), then a thing (byte) and how many (varint) each
 *   4 out (byte)   8 work (varint)   16 making (byte)   32 turn (byte)   64 what it is set to (byte)
 *   128 span (a byte, `spanByte`), and for a way-in mouth a thing (byte) and its progress (byte) for each tile under
 *   256 a shut crate   512 fuel (byte)   1024 one of the pieces to hand   2048 tint (byte)
 *   4096 a machine's front inputs or a splitter's ways (byte: its shut ways, the way it puts first and its ways in, `packWays`), or a
 *        sorter's right side (the same byte, as the way it puts first)   8192 a grade above 1 (byte)
 *   16384 a kind past 15: its bits above the first byte's four (byte)   32768 a by-product held (byte)
 *   65536 more of its finished thing waiting behind the first (byte, `Holders.more`)
 *   131072 its place in a mix (byte, `Holders.mix`)   262144 a byte kept while smog slowed pieces
 *        (until 2026-12-12), read past and never written   524288 its clock (`clocks.ts`): its numerator,
 *        its denominator and what it carries (varints)   1048576 a splitter's shares (`shares.ts`): packed
 *        (varint) and its place in their round (byte)   2097152 a box's design (`boxes.ts`): its number (varint),
 *        and how many of each thing it gives out it has made that wait to leave (a count, then each, varints)
 *   4194304 a Study that takes any goods, not folios alone (`Holders.goods`): no bytes
 *
 * A piece of more than one tile is kept once, on its own tile (`sizes.ts`), and stands over the rest
 * of its tiles again as it is read back. A yard with no kind past 15 and no by-product has exactly the
 * bytes it had before either could be kept; one with either is a newer Leaf's to a reader that knows
 * neither, as bytes with a part it does not know.
 *
 * A part this version does not know, a bit of the parts no reader here knows, is a newer Leaf's
 * (`NEWER`): the yard is not read, and is left as it is for the Leaf that reads it (`keptLater`); so
 * is a kind past 255. Bytes that are not pieces are refused whole: bytes cut short or left over, more
 * pieces than the land has tiles, and counts no yard could have (more than 255 kinds of thing held,
 * more than a million of one). What today's tables allow is no part of the shape: a thing they do not
 * have is let go, more of one than a piece holds is clamped as it is put back, and a tunnel longer
 * than tunnels go is a piece that cannot stand.
 */
import { NEWER, type Newer, Reader, spanByte, spanOfByte, Writer } from "./bytes.ts";
import { type Clock, clockAt, clockIn, hasClock, isFull } from "./clocks.ts";
import { link } from "./joined.ts";
import { RULES } from "./kinds/list.ts";
import { waysOn } from "./pieces.ts";
import { sharesAt } from "./shares.ts";
import { OWN } from "./sizes.ts";
import { type Steps, together } from "./steps.ts";
import { stackAt } from "./stock.ts";
import {
  ACROSS,
  BOX,
  CARRIES,
  FIXED,
  FRONT_INPUTS,
  type Goal,
  isFactory,
  isItem,
  JOINABLE,
  keptKind,
  NONE,
  SHUTS,
  SPAN_MOST,
  STUDY,
  TINTS,
} from "./tables.ts";
import { unpackWays } from "./tiles.ts";
import { KIT } from "./wire.ts";
import { holderOf, type Holders, tunnelOf, type Yard } from "./yard.ts";

/** Progress values in `0..ACROSS` not divisible by 3 (16 values), packed with bit 7 set in `pv`. */
const NON3: readonly number[] = [1, 2, 4, 5, 7, 8, 10, 11, 13, 14, 16, 17, 19, 20, 22, 23];
const NON3_IDX = Int8Array.from({ length: ACROSS + 1 }, (_, p) => NON3.indexOf(p));

/** Packs `(prog, via)` into one byte: multiples of 3 stay byte-identical to `v <= 13` (bit 7 clear). */
function packPv(prog: number, via: number): number {
  const p = prog < 0 ? 0 : prog > ACROSS ? ACROSS : prog;
  const v = via < 0 ? 0 : via > 4 ? 4 : via;
  const idx = NON3_IDX[p] ?? -1;
  return idx < 0 ? (p / 3) | (v << 4) : 0x80 | (v << 4) | idx;
}

/** Packs tunnel `along` (`0..ACROSS`) into one byte: multiples of 3 stay byte-identical to `v <= 13`. */
function packAlong(along: number): number {
  const a = along < 0 ? 0 : along > ACROSS ? ACROSS : along;
  return a % 3 === 0 ? a / 3 : 0x80 | a;
}

/** The parts a piece's bytes may say follow, a bit each: any other is a newer Leaf's. */
export const PARTS = 0x7ffffe;
/** The parts kept since a kind could pass 15 and a piece hold a by-product, after all the others. */
const HIGH = 0x4000;
const ALSO = 0x8000;
/** The part kept since a machine could hold more than one finished thing (an assembler). */
const MORE = 0x10000;
/** A piece that breaks one thing into several: its place in its mix (`kinds/mix.ts`), kept since tier 5. */
const MIX = 0x20000;
/** A slowed piece's work past a whole half-tick, kept while smog was (tier 5 to 2026-12-12): a yard kept then still reads. */
const QUARTER = 0x40000;
/** The parts a reader here passes over, which no Leaf writes now. */
export const PASSED = QUARTER;
/** A piece's clock, kept only by a yard of version 27 (`CLOCKED`). */
const CLOCK = 0x80000;
/** A splitter's shares and its place in their round (`shares.ts`): a yard with none has the bytes it had before. */
const SHARES = 0x100000;
/** A box's design and what it has made waiting (`boxes.ts`): a yard with no box has the bytes it had before. */
const BOXED = 0x200000;
/** A Study that takes any goods, not folios alone (`Holders.goods`): no bytes; a yard with none has the bytes it had before. */
const GOODS = 0x400000;
/** The most kinds of thing, and of one thing, a piece's bytes may say it holds: past these the bytes are no yard's. */
const KINDS_MOST = 255;
const MANY_MOST = 1_000_000;

/** A piece as kept, in the yard's own units, before it is vouched for. */
export interface KeptPiece {
  readonly tile: number;
  readonly kind: number;
  readonly dir: number;
  readonly item?: number;
  readonly prog?: number;
  readonly via?: number;
  readonly held?: readonly (readonly [number, number])[];
  readonly out?: number;
  readonly also?: number;
  readonly more?: number;
  readonly mix?: number;
  readonly work?: number;
  readonly making?: number;
  readonly turn?: number;
  readonly recipe?: number;
  readonly span?: number;
  readonly under?: readonly number[];
  readonly along?: readonly number[];
  readonly closed?: boolean;
  readonly fuel?: number;
  readonly free?: boolean;
  readonly tint?: number;
  readonly ways?: number;
  /** A splitter's shares, packed (`shares.ts`), and its place in their round. */
  readonly shares?: number;
  /** A Study that takes any goods, not folios alone (`Holders.goods`). */
  readonly goods?: true;
  readonly dealt?: number;
  readonly grade?: number;
  readonly clock?: Clock;
  readonly carry?: number;
  /** A box's design, by its number, and how many of each thing it gives out it has made that wait to leave (`boxes.ts`). */
  readonly design?: number;
  readonly made?: readonly number[];
}
type Building = { -readonly [K in keyof KeptPiece]: KeptPiece[K] };

// Single numbers in the bytes before and after the tunnel span. Read and
// write the fields directly. The numeric order is part of the save format.
const OUT = 4;
const WORK = 8;
const MAKING = 16;
const TURN = 32;
const RECIPE = 64;
const FUEL = 512;
const TINT = 2048;
const WAYS = 4096;
const GRADE = 8192;

// ---------- off the yard ----------

/** Attach only the stock and work this row has, in item order. */
function heldBy(p: Building, h: Holders, r: number): void {
  const kinds = h.kinds[r] ?? 0;
  if (kinds > 0) {
    const pairs: [number, number][] = [];
    let word = 0;
    for (let i = 0; i < kinds; i++) {
      word = stackAt(h, r, i, word);
      pairs.push([word & 255, word >>> 8]);
    }
    p.held = pairs;
  }
  const out = h.out[r] ?? NONE;
  const also = h.also[r] ?? NONE;
  const more = h.more[r] ?? 0;
  const mix = h.mix[r] ?? 0;
  const work = h.work[r] ?? 0;
  const making = h.making[r] ?? NONE;
  const fuel = h.fuel[r] ?? 0;
  const carry = h.carry[r] ?? 0;
  if (out !== NONE) p.out = out;
  if (also !== NONE) p.also = also;
  if (more) p.more = more;
  if (mix) p.mix = mix;
  if (work) p.work = work;
  if (making !== NONE) p.making = making;
  if (fuel) p.fuel = fuel;
  if (carry) p.carry = carry;
}

/**
 * How the owner has set the piece on a tile, as kept: only what is not as a new piece has it. Its
 * recipe, a crate shut, its paint, a splitter's or a tunnel's ways, its grade: what commands set and
 * a tick never changes (`hand.ts`).
 */
export function setAt(y: Yard, i: number): Partial<Building> {
  const settings: Partial<Building> = {};
  settingsAt(settings, y, i, holderOf(y, i));
  return settings;
}

function settingsAt(p: Partial<Building>, y: Yard, i: number, r: number): void {
  const recipe = y.set[i] ?? NONE;
  const tint = y.tint[i] ?? 0;
  const ways = waysOn(y, i);
  const grade = y.grade[i] ?? 0;
  const clock = clockAt(y.holders, r);
  const shares = sharesAt(y, i);
  const design = boxDesignAt(y, i);
  if (recipe !== NONE) p.recipe = recipe;
  if (SHUTS[y.kind[i] ?? NONE] === 1 && y.holders.open[r] === 0) p.closed = true;
  if (y.kind[i] === STUDY && y.holders.goods[r] === 1) p.goods = true;
  if (y.free[i] === 1) p.free = true;
  if (tint) p.tint = tint;
  if (ways) p.ways = ways;
  if (grade > 1) p.grade = grade;
  if (clock !== null) p.clock = clock;
  if (shares) p.shares = shares;
  if (design !== undefined) p.design = design;
}

function spanAt(p: Building, y: Yard, i: number): void {
  const span = y.span[i] ?? 0;
  if (span === 0) return;
  const at = tunnelOf(y, i) * SPAN_MOST;
  const under: number[] = [];
  const along: number[] = [];
  for (let s = 0; s < span; s++) {
    under.push(y.tunnels.under[at + s] ?? NONE);
    along.push(y.tunnels.along[at + s] ?? 0);
  }
  p.span = span;
  p.under = under;
  p.along = along;
}

/** Assemble one piece in place. A save visits every tile, including the many with no settings. */
export function keptPiece(y: Yard, i: number): KeptPiece {
  const p: Building = { tile: i, kind: y.kind[i] ?? NONE, dir: y.dir[i] ?? 0 };
  const item = y.item[i] ?? NONE;
  if (item !== NONE) {
    p.item = item;
    p.prog = y.prog[i] ?? 0;
    p.via = y.via[i] ?? 0;
  }
  const r = holderOf(y, i);
  if (r >= 0) heldBy(p, y.holders, r);
  const turn = y.turn[i] ?? 0;
  const dealt = y.shares.get(i)?.dealt ?? 0;
  const run = p.kind === BOX ? y.boxes.get(i) : undefined;
  if (turn) p.turn = turn;
  if (dealt) p.dealt = dealt;
  if (run) p.made = Array.from(run.made.subarray(0, run.pace?.outs.length ?? 0));
  settingsAt(p, y, i, r);
  spanAt(p, y, i);
  return p;
}

/** The yard's pieces as bytes, in tile order: a piece of more than one tile on its own tile alone. */
export function packCells(y: Yard): Uint8Array {
  return together(packCellSteps(y));
}

export function* packCellSteps(y: Yard): Steps<Uint8Array> {
  // The format begins with a count. Only the count needs a second scan.
  // Emit each piece before moving on so a save never holds a second yard.
  let count = 0;
  for (let i = 0; i < y.kind.length; i++) if (keptAt(y, i)) count++;
  const o = new Writer();
  o.varint(count);
  yield;
  let last = -1;
  let written = 0;
  for (let i = 0; i < y.kind.length; i++) {
    if (!keptAt(y, i)) continue;
    o.varint(i - last - 1);
    last = i;
    writeKept(o, keptPiece(y, i));
    if (++written % 512 === 0) yield;
  }
  return o.bytes();
}

function keptAt(y: Yard, i: number): boolean {
  const kind = y.kind[i] ?? NONE;
  return kind !== NONE && FIXED[kind] !== 1 && (y.part[i] === 0 || y.part[i] === OWN);
}

/** Every piece of the yard as kept, in tile order, each once, by its own tile: all but the depot. */
export function keptPieces(y: Yard): KeptPiece[] {
  const pieces: KeptPiece[] = [];
  for (let i = 0; i < y.kind.length; i++) if (keptAt(y, i)) pieces.push(keptPiece(y, i));
  return pieces;
}

// ---------- writing ----------

/** Which parts follow a kept piece's first byte: those it has. */
function partsOf(p: KeptPiece): number {
  let flags = 0;
  if (p.held !== undefined) flags |= 2;
  if (p.out !== undefined) flags |= OUT;
  if (p.work !== undefined) flags |= WORK;
  if (p.making !== undefined) flags |= MAKING;
  if (p.turn !== undefined) flags |= TURN;
  if (p.recipe !== undefined) flags |= RECIPE;
  if (p.span !== undefined) flags |= 128;
  if (p.closed) flags |= 256;
  if (p.fuel !== undefined) flags |= FUEL;
  if (p.tint !== undefined) flags |= TINT;
  if (p.ways !== undefined) flags |= WAYS;
  if (p.grade !== undefined) flags |= GRADE;
  if (p.free) flags |= 1024;
  if (p.kind > 15) flags |= HIGH;
  if (p.also !== undefined) flags |= ALSO;
  if (p.more !== undefined) flags |= MORE;
  if (p.mix !== undefined) flags |= MIX;
  if (p.clock !== undefined) flags |= CLOCK;
  if (p.shares !== undefined) flags |= SHARES;
  if (p.design !== undefined) flags |= BOXED;
  if (p.goods === true) flags |= GOODS;
  return flags;
}

/** Writes what a holder holds: how many kinds, then each thing and how many. */
function writeHeld(o: Writer, pairs: readonly (readonly [number, number])[]): void {
  o.varint(pairs.length);
  for (const [n, c] of pairs) {
    o.byte(n);
    o.varint(c);
  }
}

/** Writes a tunnel mouth's span, and for each tile under a way-in mouth what is there. */
function writeSpan(o: Writer, p: KeptPiece): void {
  const span = p.span ?? 0;
  o.byte(spanByte(span));
  for (let s = 0; s < span; s++) {
    o.byte(p.under?.[s] ?? NONE);
    o.byte(packAlong(p.along?.[s] ?? 0));
  }
}

/** Writes a kept piece, from its first byte. */
function writeKept(o: Writer, p: KeptPiece): void {
  const f = partsOf(p);
  o.byte((keptKind(p.kind) & 15) | (p.dir << 4) | (p.item === undefined ? 0 : 64) | (f === 0 ? 0 : 128));
  if (p.item !== undefined) {
    o.byte(p.item);
    o.byte(packPv(p.prog ?? 0, p.via ?? 0));
  }
  if (f !== 0) o.varint(f);
  if (p.held) writeHeld(o, p.held);
  if (p.out !== undefined) o.byte(p.out);
  if (p.work !== undefined) o.varint(p.work);
  if (p.making !== undefined) o.byte(p.making);
  if (p.turn !== undefined) o.byte(p.turn);
  if (p.recipe !== undefined) o.byte(p.recipe);
  if (p.span !== undefined) writeSpan(o, p);
  if (p.fuel !== undefined) o.byte(p.fuel);
  if (p.tint !== undefined) o.byte(p.tint);
  if (p.ways !== undefined) o.byte(p.ways);
  if (p.grade !== undefined) o.byte(p.grade);
  if (f & HIGH) o.byte(p.kind >> 4);
  if (p.also !== undefined) o.byte(p.also);
  if (p.more !== undefined) o.byte(p.more);
  if (p.mix !== undefined) o.byte(p.mix);
  if (p.clock !== undefined) {
    o.varint(p.clock.n);
    o.varint(p.clock.d);
    o.varint(p.carry ?? 0);
  }
  if (p.shares !== undefined) {
    o.varint(p.shares);
    o.byte(p.dealt ?? 0);
  }
  if (p.design !== undefined) {
    o.varint(p.design);
    const made = p.made ?? [];
    o.varint(made.length);
    for (const c of made) o.varint(c);
  }
}

/** Pieces as kept (in tile order, none twice) as bytes: `unpackCells` reads back the same. */
export function packKept(pieces: readonly KeptPiece[]): Uint8Array {
  const o = new Writer();
  o.varint(pieces.length);
  let last = -1;
  for (const p of pieces) {
    o.varint(p.tile - last - 1);
    last = p.tile;
    writeKept(o, p);
  }
  return o.bytes();
}

// ---------- reading ----------

/** Reads what a holder holds: how many kinds, then each thing and how many; null past what a yard could hold. */
function heldOf(r: Reader): [number, number][] | null {
  const kinds = r.varint();
  if (kinds > KINDS_MOST) return null;
  const pairs: [number, number][] = [];
  for (let k = 0; k < kinds; k++) {
    const thing = r.byte();
    const many = r.varint();
    if (many > MANY_MOST) return null;
    pairs.push([thing, many]);
  }
  return pairs;
}

/** Reads a tunnel mouth's span onto a piece, and for a way-in mouth what is under the ground. */
function readSpan(r: Reader, p: Building): void {
  const span = spanOfByte(r.byte());
  const under: number[] = [];
  const along: number[] = [];
  for (let s = 0; s < span; s++) {
    under.push(r.byte());
    const b = r.byte();
    along.push((b & 0x80) === 0 ? b * 3 : b & 0x7f);
  }
  Object.assign(p, { span, under, along });
}

/** Reads the parts `f` says follow onto a piece; false for bytes that are no yard's. */
function readParts(r: Reader, p: Building, f: number): boolean {
  if (f & 2) {
    const pairs = heldOf(r);
    if (!pairs) return false;
    p.held = pairs;
  }
  if (f & OUT) p.out = r.byte();
  if (f & WORK) p.work = r.varint();
  if (f & MAKING) p.making = r.byte();
  if (f & TURN) p.turn = r.byte();
  if (f & RECIPE) p.recipe = r.byte();
  if (f & 128) readSpan(r, p);
  if (f & FUEL) p.fuel = r.byte();
  if (f & TINT) p.tint = r.byte();
  if (f & WAYS) p.ways = r.byte();
  if (f & GRADE) p.grade = r.byte();
  if (f & 256) p.closed = true;
  if (f & 1024) p.free = true;
  if (f & HIGH && !readHigh(r, p)) return false;
  readHeldOut(r, p, f);
  return true;
}

/** Reads what a piece holds ready beside its finished thing, as `f` says follows: a by-product, more of the thing and its place in a mix; and passes the byte smog kept. */
function readHeldOut(r: Reader, p: Building, f: number): void {
  if (f & ALSO) p.also = r.byte();
  if (f & MORE) p.more = r.byte();
  if (f & MIX) p.mix = r.byte();
  if (f & QUARTER) r.byte();
  if (f & CLOCK) Object.assign(p, { clock: { n: r.varint(), d: r.varint() }, carry: r.varint() });
  if (f & SHARES) Object.assign(p, { shares: r.varint(), dealt: r.byte() });
  if (f & GOODS) p.goods = true;
  if (f & BOXED) {
    const design = r.varint();
    const made: number[] = [];
    for (let k = 0, n = r.varint(); k < n && !r.over; k++) {
      const c = r.varint();
      if (k < MADE_MOST) made.push(c);
    }
    Object.assign(p, { design, made });
  }
}

/** The most counts of what a box has made a piece's bytes may carry: one for each way out of its front. */
const MADE_MOST = 3;

/** Reads a kind's bits past four onto a piece, as only a kind past 15 has; false for none, which no Leaf keeps. Past 15 they make a kind past 255, which no Leaf here has. */
function readHigh(r: Reader, p: Building): boolean {
  const high = r.byte();
  if (high === 0) return false;
  p.kind |= high << 4;
  return true;
}

/** Reads a piece on a tile, from its first byte; a newer Leaf's for a part this one does not know, null for bytes that are no yard's. */
function readKept(r: Reader, tile: number): KeptPiece | Newer | null {
  const kd = r.byte();
  const p: Building = { tile, kind: kd & 15, dir: (kd >> 4) & 3 };
  if (kd & 64) {
    p.item = r.byte();
    const pv = r.byte();
    if ((pv & 0x80) === 0) {
      p.prog = (pv & 15) * 3;
      p.via = pv >> 4;
    } else {
      p.prog = NON3[pv & 15] ?? 0;
      p.via = (pv >> 4) & 7;
    }
  }
  const f = kd & 128 ? r.varint() : 0;
  // What follows a part this Leaf does not know is past reading: the yard is a newer Leaf's.
  if (!r.over && (f > PARTS || (f & ~PARTS) !== 0)) return NEWER;
  return !readParts(r, p, f) || r.over ? null : p;
}

/**
 * The pieces read back from their bytes, on a land of `tiles` tiles; a newer Leaf's (`NEWER`) for a
 * piece with a part this one does not know; null for bytes that are not pieces.
 */
export function unpackCells(bytes: Uint8Array, tiles: number): KeptPiece[] | Newer | null {
  const r = new Reader(bytes);
  const out: KeptPiece[] = [];
  const pieces = r.varint();
  if (r.over || pieces > tiles) return null;
  let tile = -1;
  for (let n = 0; n < pieces; n++) {
    tile += r.varint() + 1;
    const p = tile < tiles ? readKept(r, tile) : null;
    if (!p || p === NEWER) return p;
    out.push(p);
  }
  return r.done ? out : null;
}

// ---------- onto the yard ----------

const whole = (v: unknown, most: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : null;

/** Puts back what a carrying piece carried, and its line's colour. */
function carriedOnto(y: Yard, i: number, o: KeptPiece): void {
  if (CARRIES[y.kind[i] ?? NONE] !== 1) return;
  if (o.item !== undefined && isItem(o.item)) {
    y.item[i] = o.item;
    const p = whole(o.prog, 48);
    y.prog[i] = p === null ? 0 : Math.min(ACROSS, p);
    y.via[i] = whole(o.via, 4) ?? 0;
  }
  y.tint[i] = whole(o.tint, TINTS) ?? 0;
}

/** Puts back what is under the ground in a way-in mouth's tunnel, a real thing or none at each tile. */
function underOnto(y: Yard, i: number, o: KeptPiece): void {
  const t = tunnelOf(y, i);
  if (t < 0 || !o.under || !o.along) return;
  const at = t * SPAN_MOST;
  for (let s = 0; s < (y.span[i] ?? 0); s++) {
    const n = o.under[s] ?? NONE;
    y.tunnels.under[at + s] = isItem(n) ? n : NONE;
    const a = whole(o.along[s], 48);
    y.tunnels.along[at + s] = a === null ? 0 : Math.min(ACROSS, a);
  }
}

/**
 * Puts a kept piece's parts back onto the piece stood where it was, each only as the rules let it be
 * now: a colour where the yard may paint; a machine told to make, holding, making and having made
 * only what it may make (`locked`), and no more than it keeps; a Study at work on a folio it holds for
 * `studied`, the research first in line; work only toward what is being made (`workFor`).
 */
export function keptOnto(y: Yard, i: number, o: KeptPiece, studied: Goal | undefined): void {
  // Older machines have no ways byte. Keep their front closed until its owner opens it.
  if (o.ways && JOINABLE[o.kind]) link(y, i, o.ways);
  if (FRONT_INPUTS[o.kind]) y.ins[i] = unpackWays(o.ways ?? 0).ins === 1 ? 1 : 0;
  carriedOnto(y, i, o);
  const r = holderOf(y, i);
  RULES[y.kind[i] ?? NONE]?.onto(KIT, y, i, r, o, studied);
  underOnto(y, i, o);
  clockOnto(y, i, r, o);
}

/**
 * Puts back a piece's clock as it was kept, and what it carried, below its denominator, for a kind
 * with one: a clock the yard may no longer set is kept all the same (`clocksRefusal` lets it lower,
 * never raise, what that uses past the yard's slots).
 */
function clockOnto(y: Yard, i: number, r: number, o: KeptPiece): void {
  const c = r >= 0 && hasClock(y.kind[i] ?? NONE) ? clockIn(o.clock) : null;
  if (c && (isFactory(y.kind[i] ?? NONE) || y.kind[i] === BOX) && c.n > c.d) return;
  if (c === null || isFull(c)) return;
  const h = y.holders;
  h.num[r] = c.n;
  h.den[r] = c.d;
  h.carry[r] = whole(o.carry, c.d - 1) ?? 0;
}
