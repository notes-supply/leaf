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
import { RULES } from "./kinds/list.ts";
import { waysOn } from "./pieces.ts";
import { sharesAt } from "./shares.ts";
import { OWN } from "./sizes.ts";
import {
  ACROSS,
  ALL_ITEMS,
  BOX,
  CARRIES,
  FIXED,
  FRONT_INPUTS,
  type Goal,
  isItem,
  keptKind,
  NONE,
  SHUTS,
  SPAN_MOST,
  STUDY,
  TINTS,
} from "./tables.ts";
import { unpackWays } from "./tiles.ts";
import { KIT } from "./wire.ts";
import { held, holderOf, type Holders, tunnelOf, type Yard } from "./yard.ts";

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

/** The parts of one number each, by their bit, in the order the bytes have them: those before the span, and after it. */
const EARLY = [
  [4, "out"],
  [8, "work"],
  [16, "making"],
  [32, "turn"],
  [64, "recipe"],
] as const;
const LATE = [
  [512, "fuel"],
  [2048, "tint"],
  [4096, "ways"],
  [8192, "grade"],
] as const;

// ---------- off the yard ----------

/** What a holder's row holds ready beside its finished thing, as kept: a by-product, more of the thing and its place in a mix, where it has any. */
function heldOut(h: Holders, r: number): Partial<Building> {
  const [also, more, mix] = [h.also[r] ?? NONE, h.more[r] ?? 0, h.mix[r] ?? 0];
  return {
    ...(also === NONE ? {} : { also }),
    ...(more === 0 ? {} : { more }),
    ...(mix === 0 ? {} : { mix }),
  };
}

/** What a holder's row holds and is doing, as kept: only what there is. */
function heldBy(h: Holders, r: number): Partial<Building> {
  const kinds = ALL_ITEMS.filter((n) => held(h, r, n) > 0);
  const [out, work, making, fuel, carry] = [
    h.out[r] ?? NONE,
    h.work[r] ?? 0,
    h.making[r] ?? NONE,
    h.fuel[r] ?? 0,
    h.carry[r] ?? 0,
  ];
  return {
    ...(kinds.length > 0 ? { held: kinds.map((n): [number, number] => [n, held(h, r, n)]) } : {}),
    ...(out === NONE ? {} : { out }),
    ...heldOut(h, r),
    ...(work === 0 ? {} : { work }),
    ...(making === NONE ? {} : { making }),
    ...(fuel === 0 ? {} : { fuel }),
    ...(carry === 0 ? {} : { carry }),
  };
}

/**
 * How the owner has set the piece on a tile, as kept: only what is not as a new piece has it. Its
 * recipe, a crate shut, its paint, a splitter's or a tunnel's ways, its grade: what commands set and
 * a tick never changes (`hand.ts`).
 */
export function setAt(y: Yard, i: number): Partial<Building> {
  const [recipe, tint, ways, grade] = [y.set[i] ?? NONE, y.tint[i] ?? 0, waysOn(y, i), y.grade[i] ?? 0];
  const clock = clockAt(y.holders, holderOf(y, i));
  const shares = sharesAt(y, i);
  const design = boxDesignAt(y, i);
  return {
    ...(recipe === NONE ? {} : { recipe }),
    ...(SHUTS[y.kind[i] ?? NONE] === 1 && y.holders.open[holderOf(y, i)] === 0 ? { closed: true } : {}),
    ...(y.kind[i] === STUDY && y.holders.goods[holderOf(y, i)] === 1 ? { goods: true } : {}),
    ...(y.free[i] === 1 ? { free: true } : {}),
    ...(tint === 0 ? {} : { tint }),
    ...(ways === 0 ? {} : { ways }),
    ...(grade > 1 ? { grade } : {}),
    ...(clock === null ? {} : { clock }),
    ...(shares === 0 ? {} : { shares }),
    ...(design === undefined ? {} : { design }),
  };
}

/** How the piece on a tile is set, as kept: as its owner set it (`setAt`), and the way a splitter sends next and its place in its shares' round, which ticks move on. */
function settingsAt(y: Yard, i: number): Partial<Building> {
  const turn = y.turn[i] ?? 0;
  const dealt = y.shares.get(i)?.dealt ?? 0;
  const run = y.kind[i] === BOX ? y.boxes.get(i) : undefined;
  return {
    ...(turn === 0 ? {} : { turn }),
    ...(dealt === 0 ? {} : { dealt }),
    ...(run ? { made: Array.from(run.made.subarray(0, run.pace?.outs.length ?? 0)) } : {}),
    ...setAt(y, i),
  };
}

function spanAt(y: Yard, i: number): Partial<Building> {
  const span = y.span[i] ?? 0;
  if (span === 0) return {};
  const at = tunnelOf(y, i) * SPAN_MOST;
  const under = Array.from({ length: Math.max(0, span) }, (_, s) => y.tunnels.under[at + s] ?? NONE);
  return { span, under, along: under.map((_, s) => y.tunnels.along[at + s] ?? 0) };
}

/** The piece on a tile, as kept. */
export function keptPiece(y: Yard, i: number): KeptPiece {
  const r = holderOf(y, i);
  const item = y.item[i] ?? NONE;
  return {
    tile: i,
    kind: y.kind[i] ?? NONE,
    dir: y.dir[i] ?? 0,
    ...(item === NONE ? {} : { item, prog: y.prog[i] ?? 0, via: y.via[i] ?? 0 }),
    ...(r >= 0 ? heldBy(y.holders, r) : {}),
    ...settingsAt(y, i),
    ...spanAt(y, i),
  };
}

/** The yard's pieces as bytes, in tile order: a piece of more than one tile on its own tile alone. */
export const packCells = (y: Yard): Uint8Array => packKept(keptPieces(y));

/** Every piece of the yard as kept, in tile order, each once, by its own tile: all but the depot. */
export function keptPieces(y: Yard): KeptPiece[] {
  const pieces: KeptPiece[] = [];
  for (let i = 0; i < y.kind.length; i++) {
    const kind = y.kind[i] ?? NONE;
    if (kind !== NONE && FIXED[kind] !== 1 && (y.part[i] === 0 || y.part[i] === OWN)) pieces.push(keptPiece(y, i));
  }
  return pieces;
}

// ---------- writing ----------

/** Which parts follow a kept piece's first byte: those it has. */
function partsOf(p: KeptPiece): number {
  let flags = 0;
  if (p.held !== undefined) flags |= 2;
  for (const [bit, key] of EARLY) if (p[key] !== undefined) flags |= bit;
  if (p.span !== undefined) flags |= 128;
  if (p.closed) flags |= 256;
  for (const [bit, key] of LATE) if (p[key] !== undefined) flags |= bit;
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

/** Writes those of a kept piece's parts of one number each that it has: a byte each, but work a varint. */
function writeNumbers(o: Writer, p: KeptPiece, parts: typeof EARLY | typeof LATE): void {
  for (const [, key] of parts) {
    const v = p[key];
    if (v === undefined) continue;
    if (key === "work") o.varint(v);
    else o.byte(v);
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
  writeNumbers(o, p, EARLY);
  if (p.span !== undefined) writeSpan(o, p);
  writeNumbers(o, p, LATE);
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
  const pairs = f & 2 ? heldOf(r) : [];
  if (!pairs) return false;
  if (f & 2) p.held = pairs;
  for (const [bit, key] of EARLY) if (f & bit) p[key] = key === "work" ? r.varint() : r.byte();
  if (f & 128) readSpan(r, p);
  for (const [bit, key] of LATE) if (f & bit) p[key] = r.byte();
  Object.assign(p, f & 256 ? { closed: true } : {}, f & 1024 ? { free: true } : {});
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
  if (c === null || isFull(c)) return;
  const h = y.holders;
  h.num[r] = c.n;
  h.den[r] = c.d;
  h.carry[r] = whole(o.carry, c.d - 1) ?? 0;
}
