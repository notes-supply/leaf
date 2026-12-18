/**
 * The yard keeps two stacks of the same entries. An Undo reverses the newest change in `history`
 * and keeps the inverse in `redo`. Redo does the same going the other way. Both follow the named
 * entry to its site. Both keep just the player's settings and the cost, never a tick of production.
 * A fresh edit starts a new branch. A refusal changes neither stack.
 *
 * An entry is named by the command that made it: its id, the page's, unique among the player's
 * commands to the Works, which Leaf answers it by. Page and Leaf both hand it to the rules (`play`),
 * so a command Leaf turned down has no entry there, and an Undo naming it is refused. A stroke of the
 * brush is many commands and one entry, named by its first: each after it says that name (`onto`).
 *
 * Each command with an Undo (`REACH`) keeps one entry: the tiles it changed; what stood on them before,
 * as the player set it and nothing the yard was doing (`Setting`: the settings `stand`, copies and
 * blueprints keep, `keptAt`, with whether it was one of the pieces to hand); which of those pieces it
 * took up (taken away, or another stood in its place, however like it: the tile's `made` moved on)
 * and which settings it changed on each of the rest; and the Coins it moved, but for the till paid in.
 *
 * The history holds by construction. Undo takes the newest entry first; ticks change no setting, only
 * what pieces hold, carry and are doing; and every other command that changes a piece or the Coins
 * (`FORGETS`) forgets the whole history. A check of what the command left on its tiles (`sum`) still
 * refuses an entry that no longer matches the yard, which should never happen.
 *
 * Undo puts back what the player set, never what the yard was doing:
 * - a piece the command changed where it stands (turned, raised, coloured, its ways or side set, a
 *   sorter set to everything but its thing or back, a crate told the most it holds) has
 *   back the settings the command changed, and only those, each as the command's own setter sets it,
 *   so that what it holds, carries and is doing (a splitter's next way, beside its ways in) is its own;
 * - a piece the command set down, or set in the place of another, is taken away, as the spade takes it;
 * - a piece the command took up (took away, or set another in the place of, even one like it) is
 *   stood again as new: its
 *   settings, holding nothing, doing nothing; one of the pieces to hand as one. Putting back is not
 *   building: nothing asks whether it may be built now, and its Coins are the recorded opposite;
 * - pieces moved are moved back as one, with what they hold now.
 * Felling a redwood is never undone: it forgets every entry, as buying a plot does.
 * The Coins go the other way: what the command cost is given back, and what it gave back is taken.
 * All or none: everything that can refuse (the entry's name, its check, the Coins; a move's own
 * refusal) is asked before anything changes, and nothing after that can refuse.
 *
 * An entry's bytes: its id (a count, then a byte each), what it is (a byte: 1 a move, 2 a stroke of
 * the brush, 4 too much to keep), the Coins it moved (a varint, zigzag), the check of its tiles after
 * it (four bytes), the tiles it changed that held nothing before (a count, then each as the tiles
 * since the last less one), for a move the turns and corner that move the pieces back (a byte each),
 * for each piece that stood there, a word of what the command did to it (a count, then a varint each:
 * `UP` for one it took up, else the settings it changed where it stands, a bit each after `UP`, in
 * `SETTINGS`' order, none for one whose settings came back to how they were), and last what stood
 * there (`packSettings`).
 *
 * The history never outlives the rules or the land it was made under: it is kept stamped with both
 * (`stampOf`: the history revision and the land's own bytes), and a
 * yard read under another stamp has none, alike on the page and on Leaf. What an entry would put back,
 * and what it would cost, were the rules' and the land's when it was made.
 *
 * An entry may be as large as `UNDO_ENTRY`: room for the largest thing a player can do at once, a
 * plan of the whole yard put back over another yard on the guild's land, every tile of it changed
 * (`test/whole.test.ts` measures it). At most `UNDO_MOST` entries and `UNDO_BYTES` bytes per stack,
 * room for two of those, the oldest let go first. A command whose own entry is over `UNDO_ENTRY`
 * (on a land larger than the guild's) is still done, and kept, under its id, as one that cannot be
 * undone; a stroke over it goes on as one, so that no part of it is undone.
 */
import type { CoinChange } from "@sequoia-leaf/core";

import { boxRun } from "./boxes.ts";
import { at, type Dir, insTo, isDir, occupied, otherMouth, takeAway, tunnelExit } from "./build.ts";
import { fromBase64, NEWER, type Newer, Reader, spanByte, spanOfByte, toBase64, Writer } from "./bytes.ts";
import { type Clock, restoreClocks } from "./clocks.ts";
import type { Act, ActOf } from "./commands.ts";
import { factoryLand, makeFactory } from "./floors.ts";
import { detach, joinedTiles, joinTiles, linksOf, restoreJoined } from "./joined.ts";
import { laterHop, savedHop } from "./kinds/hop.ts";
import { SIDE_MOST } from "./land.ts";
import { lineOf } from "./lines.ts";
import { yardAt } from "./outposts.ts";
import {
  blueprintAt,
  boxOf,
  copyOf,
  type Kept,
  keptAt,
  keptOf,
  move,
  packWays,
  piecesAt,
  tilesOf,
  unpackWays,
} from "./pieces.ts";
import { PAID_IN } from "./reasons.ts";
import { legPiece } from "./route.ts";
import { OWN, pieceOf, piecesTiles, tilesAt } from "./sizes.ts";
import { stampsOf } from "./stamps.ts";
import type { Steps } from "./steps.ts";
import {
  BOX,
  FIXED,
  gradeOf,
  isFactory,
  isKind,
  JOINABLE,
  keptKind,
  type Kind,
  LEAPFROG,
  NONE,
  SHUTS,
  SPAN_MOST,
  SPANS,
} from "./tables.ts";
import { ground } from "./tiles.ts";
import {
  changed,
  cover,
  type Entry,
  holderOf,
  place,
  redwoodAt,
  shutTo,
  tunnelRow,
  uncover,
  type Yard,
} from "./yard.ts";

/** The most entries a yard keeps; the most bytes one may take, and all of them together. */
export const UNDO_MOST = 20;
export const UNDO_ENTRY = 16 * 1024;
export const UNDO_BYTES = 2 * UNDO_ENTRY;

/** The commands that change a piece or the Coins with no Undo, which forget every entry. */
const FORGETS: ReadonlySet<string> = new Set([
  "recipe",
  "sort",
  "crate",
  "buyPlot",
  "fundStage",
  "openDeck",
  "fell",
  "shares",
  "studyGoods",
  "swapBox",
  "forgetDesign",
]);

/** In what a command did to a piece (`masks`): it took it up. The settings it changed are the bits above. */
const UP = 1;

/** What an entry is, a bit each. */
const MOVED = 1;
const STROKE = 2;
const TOO_BIG = 4;
/** The bits of an entry's flags this Leaf keeps: any other is a newer Leaf's. */
export const ENTRY_FLAGS = MOVED | STROKE | TOO_BIG;
/** The bits of the byte saying which parts of a piece's settings follow (`packSettings`): any other is a newer Leaf's. */
export const SETTING_PARTS = 255;
/** In that byte: a clock follows, its numerator and denominator (varints), after the parts of a byte each. */
const CLOCK_PART = 128;

export type HistoryDirection = "undo" | "redo";

/** A command's id, as Leaf takes one: up to 64 letters, digits and `_ . : -`; none for a test's. */
export const isId = (v: unknown): v is string => typeof v === "string" && /^[\w.:-]{0,64}$/.test(v);

type Name = Act["do"];

/** How a piece stood on a tile: as the player set it (`keptAt`), and whether it was one of the pieces to hand. */
interface Setting {
  readonly tile: number;
  readonly kind: Kind;
  readonly dir: Dir;
  /** For a tunnel's mouth, the tiles it passes under: positive at its way in, negative at its way out. */
  readonly span: number;
  readonly free: boolean;
  readonly kept: Kept;
  /** A removed shell must regain the same floor. Earlier edits still name that site. */
  readonly interior?: {
    readonly id: number;
    readonly walls: boolean;
    readonly paid: number;
    readonly plan: number;
    readonly version: number;
    readonly pieces: readonly Setting[];
  };
}

/** An entry read back from its bytes. */
interface Undoing {
  readonly id: string;
  readonly flags: number;
  /** The Coins the command moved to the player: below nothing for what it cost. */
  readonly coins: number;
  readonly sum: number;
  /** Every tile it changed, in order. */
  readonly tiles: readonly number[];
  /** How the pieces stood on those of them that held one before, and what the command did to each: `UP`, or the settings it changed. */
  readonly was: readonly Setting[];
  readonly masks: readonly number[];
  /** For a move, the turns and the corner that move the pieces back. */
  readonly back: { readonly turns: number; readonly x: number; readonly y: number } | null;
}

/** A command about to be done: every tile it may change, in order, and how the pieces stood on them. */
export interface Before {
  readonly tiles: readonly number[];
  readonly was: ReadonlyMap<number, Setting>;
  /** Each tile's `made` before it, in the order of `tiles`: one that moved on had its piece taken up. */
  readonly made: readonly number[];
  /** For a move, the turns and the corner that move the pieces back. */
  readonly back: Undoing["back"];
}

// ---------- settings ----------

/** How the piece on a tile stands, as the player set it; null for none, or the depot. */
function settingAt(y: Yard, i: number, contents = false): Setting | null {
  const k = y.kind[i] ?? NONE;
  const d = y.dir[i] ?? 0;
  // A piece of more than one tile stands as its own tile has it; its other tiles hold none of it.
  if (!isKind(k) || FIXED[k] === 1 || !isDir(d) || (y.part[i] !== 0 && y.part[i] !== OWN)) return null;
  const piece = { tile: i, kind: k, dir: d, span: y.span[i] ?? 0, free: y.free[i] === 1, kept: keptAt(y, i) };
  const f = isFactory(k) && y.factories.get(i);
  if (!f) return piece;
  const pieces: Setting[] = [];
  if (contents)
    for (let t = 0; t < f.floor.kind.length; t++) {
      const s = settingAt(f.floor, t);
      if (s) pieces.push(s);
    }
  return {
    ...piece,
    interior: { id: -(f.floor.site ?? 0), paid: f.paid, walls: f.walls, plan: f.plan, version: f.version, pieces },
  };
}

/** A clock is put back by the Undo as a whole, once every other setting is (`restoreClocks`), never one setting at a time. */
const clockLater = (): void => undefined;

// An Arm keeps the origin of its load in first. Delivery clears it without changing a setting.
const keptFirst = (y: Yard, i: number): number => (y.kind[i] === LEAPFROG ? 0 : (y.first[i] ?? 0));

/**
 * The settings a command may change on a piece where it stands, each as the yard holds it on a tile
 * (`at`), as a kept piece has it (`of`), and set back as the command that changes it sets it (`to`):
 * a splitter's ways in by `insTo`, as turning a way in or out does, so that its next way is its own.
 */
const SETTINGS: readonly {
  readonly at: (y: Yard, i: number) => number;
  readonly of: (s: Setting) => number;
  readonly to: (y: Yard, i: number, v: number, s: Setting) => void;
}[] = [
  // A piece of more than one tile is laid over the tiles it covers that way by `putBack`, once all are set.
  { at: (y, i) => y.dir[i] ?? 0, of: (s) => s.dir, to: (y, i, v) => (y.dir[i] = v) },
  { at: (y, i) => y.grade[i] ?? 0, of: (s) => s.kept.grade ?? gradeOf(s.kind), to: (y, i, v) => (y.grade[i] = v) },
  { at: (y, i) => y.tint[i] ?? 0, of: (s) => s.kept.tint ?? 0, to: (y, i, v) => (y.tint[i] = v) },
  { at: (y, i) => y.set[i] ?? NONE, of: (s) => s.kept.recipe ?? NONE, to: (y, i, v) => (y.set[i] = v) },
  { at: (y, i) => y.shut[i] ?? 0, of: (s) => s.kept.shut ?? 0, to: shutTo },
  {
    at: keptFirst,
    of: (s) => (s.kept.first ?? -1) + 1,
    to: (y, i, v) => (y.first[i] = v),
  },
  { at: (y, i) => y.ins[i] ?? 0, of: (s) => s.kept.ins ?? 0, to: insTo },
  {
    at: (y, i) => (SHUTS[y.kind[i] ?? NONE] === 1 ? (y.holders.open[holderOf(y, i)] ?? 1) : 1),
    of: (s) => (s.kept.open === false ? 0 : 1),
    to: (y, i, v) => {
      if (SHUTS[y.kind[i] ?? NONE] === 1) y.holders.open[holderOf(y, i)] = v;
    },
  },
  // A clock, as its numerator and denominator, both 0 for none (`clocks.ts`): set back whole, as the clock command sets it, what it carries kept.
  { at: (y, i) => y.holders.num[holderOf(y, i)] ?? 0, of: (s) => s.kept.clock?.n ?? 0, to: clockLater },
  { at: (y, i) => y.holders.den[holderOf(y, i)] ?? 0, of: (s) => s.kept.clock?.d ?? 0, to: clockLater },
];
/** The bits of what a command did to a piece (`masks`, past `UP`) that are its clock's: the last two settings. */
const CLOCK_BITS = (1 << (SETTINGS.length - 1)) | (1 << (SETTINGS.length - 2));
/** The bits of what a command did to a piece (`masks`) this Leaf keeps: `UP`, and one for each setting. */
export const MASK_BITS = (2 << SETTINGS.length) - 1;

/** The settings of the piece on a tile that differ from how one stood (`s`), a bit each by its place in `SETTINGS`. */
const changedOf = (y: Yard, s: Setting): number =>
  SETTINGS.reduce((m, part, n) => (part.at(y, s.tile) === part.of(s) ? m : m | (1 << n)), 0);

/** Whether the piece on a tile stands as one stood (or, with none, the tile is bare as it was). */
function standsAs(y: Yard, i: number, s: Setting | undefined): boolean {
  const now = settingAt(y, i);
  if (!now || !s) return now === null && s === undefined;
  return now.kind === s.kind && now.span === s.span && now.free === s.free && changedOf(y, s) === 0;
}

/** Writes how pieces stood (in tile order): each as the tiles since the last less one, then its kind, way and the settings it has; a kind past 15 has its high bits in a part of its own. */
function packSettings(o: Writer, was: readonly Setting[]): void {
  o.varint(was.length);
  let last = -1;
  for (const s of was) {
    o.varint(s.tile - last - 1);
    last = s.tile;
    const k = s.kept;
    const ways = packWays(k.shut ?? 0, (k.first ?? -1) + 1, k.ins ?? 0);
    const parts: readonly [number, number | undefined][] = [
      [1, k.recipe],
      [2, k.open === false ? 0 : undefined],
      [4, k.tint],
      [8, ways === 0 ? undefined : ways],
      [16, k.grade],
      [32, s.span === 0 ? undefined : spanByte(s.span)],
      [64, s.kind > 15 ? s.kind >> 4 : undefined],
    ];
    const f = parts.reduce((m, [bit, v]) => (v === undefined ? m : m | bit), k.clock ? CLOCK_PART : 0);
    o.byte((keptKind(s.kind) & 15) | (s.dir << 4) | (s.free ? 64 : 0) | (f === 0 ? 0 : 128));
    if (f !== 0) o.byte(f);
    for (const [, v] of parts) if (v !== undefined) o.byte(v);
    if (k.clock) {
      o.varint(k.clock.n);
      o.varint(k.clock.d);
    }
    // A box, last, the design it does (`boxes.ts`): every box has one, so it needs no part of its own.
    if (s.kind === BOX) o.varint(k.design ?? 0);
    if (s.interior) {
      // Zero was never a site. It introduces a receipt and the floor's geometry.
      if (s.interior.paid) {
        o.varint(0);
        o.varint(s.interior.paid);
        o.byte(Number(s.interior.walls));
      }
      o.varint(s.interior.id);
      o.varint(s.interior.plan);
      o.varint(s.interior.version);
      packSettings(o, s.interior.pieces);
    }
  }
}

/** What a piece in a history names, known here or not: its kind, its span, the thing it is told to make, its grade above the first, and its packed ways byte. */
export interface Named {
  readonly paidFactory?: boolean;
  readonly kind: number;
  readonly span: number;
  readonly recipe: number | undefined;
  readonly grade: number | undefined;
  readonly ways: number | undefined;
  /** Whether it keeps a clock (`clocks.ts`). */
  readonly clock: boolean;
}
/** Told each piece an entry names, and `NEWER` for a bit no reader here knows. */
type Seen = (piece: Named | Newer) => void;

/** Whether Undo may stand a piece of a kind and span again: a kind there is, not the depot, and no longer than tunnels go. */
const standsBack = (kind: number, span: number): kind is Kind =>
  isKind(kind) && FIXED[kind] !== 1 && Math.abs(span) <= SPAN_MOST;

/**
 * One piece's settings read back, after its tile; null for bytes that are not a piece's, and for a
 * kind or span this Leaf does not know. What it names is told to `seen` first, known here or not, for
 * what asks what a history names (`historyNamed`); and a part no reader here knows, as `NEWER`.
 */
function readSetting(r: Reader, tile: number, seen?: Seen, inside = false): Setting | null {
  const kd = r.byte();
  const f = kd & 128 ? r.byte() : 0;
  if (f > SETTING_PARTS) {
    seen?.(NEWER);
    return null;
  }
  const [recipe, closed, tint, ways, grade, span, high = 0] = [1, 2, 4, 8, 16, 32, 64].map((bit) =>
    f & bit ? r.byte() : undefined,
  );
  // A kind's bits past four that are none no Leaf keeps; past 15 they make a kind no Leaf here has.
  const clock = f & CLOCK_PART ? { n: r.varint(), d: r.varint() } : undefined;
  const [kind, dir] = [(kd & 15) | (high << 4), (kd >> 4) & 3];
  const design = kind === BOX ? r.varint() : undefined;
  if (r.over || (f & 64 && high === 0) || !isDir(dir)) return null;
  const spans = span === undefined ? 0 : spanOfByte(span);
  const first = isFactory(kind) && !inside ? r.varint() : undefined;
  seen?.({
    kind,
    span: spans,
    recipe,
    grade,
    ways,
    clock: clock !== undefined,
    ...(first === 0 ? { paidFactory: true } : {}),
  });
  if (!standsBack(kind, spans)) return null;
  const kept = keptOf(
    { ...unpackWays(ways ?? 0), recipe, tint, grade, open: closed === undefined ? undefined : false, clock, design },
    kind,
  );
  const piece = { tile, kind, dir, span: spans, free: (kd & 64) !== 0, kept };
  if (!isFactory(kind)) return piece;
  if (inside) return null;
  const paid = first === 0 ? r.varint() : 0;
  const wall = first === 0 ? r.byte() : 0;
  if (wall > 1 || (first === 0 && !paid)) return null;
  const walls = wall === 1;
  const id = first || r.varint(),
    plan = r.varint(),
    version = r.varint();
  const land = factoryLand(kind, walls);
  const pieces = readSettings(r, land.w * land.h, seen, true);
  if (!id || !pieces || pieces.some((p) => p.kind === BOX || land.plot[p.tile] === NONE)) return null;
  return { ...piece, interior: { id, paid, walls, plan, version, pieces } };
}

/** How pieces stood, read back, for a yard of so many tiles; null for bytes that are not pieces'. */
function readSettings(r: Reader, tiles: number, seen?: Seen, inside = false): Setting[] | null {
  const n = r.varint();
  const out: Setting[] = [];
  for (let k = 0, tile = -1; k < Math.min(n, tiles) && !r.over; k++) {
    tile += r.varint() + 1;
    const s = tile < tiles ? readSetting(r, tile, seen, inside) : null;
    if (!s) return null;
    out.push(s);
  }
  return n > tiles || r.over || (!inside && !r.done) ? null : out;
}

// ---------- keeping ----------

const tileOf = (y: Yard, p: { readonly x: number; readonly y: number }): number => at(y, p.x, p.y);
/** The tile a command names. */
const one = (y: Yard, a: { readonly x: number; readonly y: number }): number[] => [tileOf(y, a)];
/** The tiles of the pieces on some tiles: a tunnel's both mouths. */
const inArea = (y: Yard, a: { readonly tiles: readonly number[] }): number[] => tilesOf(y, piecesAt(y, a.tiles));
/** Every tile the piece on the tile a turn names would cover turned: a piece of more than one tile's new tiles. */
function turnedTo(y: Yard, a: ActOf<"turn">): number[] {
  const own = pieceOf(y, tileOf(y, a));
  const W = y.land.w;
  return own < 0 ? [] : tilesAt(y.kind[own] ?? NONE, own % W, Math.floor(own / W), a.dir, W, y.land.h);
}
/** A new tunnel's far mouth, where it would come up. */
function tunnelEnd(y: Yard, a: ActOf<"build">): number[] {
  const exit = SPANS[a.kind] === 1 ? tunnelExit(y, a.x, a.y, a.dir) : null;
  return exit ? [tileOf(y, exit)] : [];
}

/**
 * The commands with an Undo, each with the tiles it may change, worked out before it is done: never
 * fewer than it changes, as random play undone back to its start shows (`undo.test.ts`). Beside
 * these, the mouths of a tunnel on any of them go too (`before`).
 */
const REACH: { readonly [D in Name]?: (y: Yard, a: ActOf<D>) => readonly number[] } = {
  build: (y, a) => [tileOf(y, a), ...tunnelEnd(y, a), ...tilesAt(a.kind, a.x, a.y, a.dir, y.land.w, y.land.h)],
  lay: (y, a) => [...tilesOf(y, a.legs.map(legPiece)), ...(a.turn ? [tileOf(y, a.turn)] : [])],
  stand: (y, a) => tilesOf(y, a.pieces),
  // A plan of the whole yard may change every tile.
  placeBlueprint: (y, a) =>
    y.blueprints[a.slot]?.whole
      ? Array.from({ length: y.kind.length }, (_, i) => i)
      : tilesOf(y, blueprintAt(y, a.slot, a.turns, a.x, a.y) ?? []),
  move: (y, a) => [...inArea(y, a), ...tilesOf(y, copyOf(y, a.tiles, a.turns, a.x, a.y) ?? [])],
  copy: (y, a) => tilesOf(y, copyOf(y, a.tiles, a.turns, a.x, a.y) ?? []),
  remove: one,
  dispatch: one,
  clear: inArea,
  upgrade: inArea,
  turn: (y, a) => [tileOf(y, a), ...turnedTo(y, a)],
  clock: inArea,
  clocks: inArea,
  paint: (y, a) => lineOf(y, tileOf(y, a)),
  side: one,
  sortBut: one,
  hop: one,
  crateHolds: one,
  joinMachines: (y, a) => joinTiles(y, tileOf(y, a)),
  frontInputs: one,
  way: one,
  first: one,
  wayIn: one,
  mouth: one,
};

/** The tiles a command may change, or null for one with no Undo (`REACH`). */
function reach<D extends Name>(y: Yard, a: ActOf<D>): readonly number[] | null {
  const tiles: ((y: Yard, a: ActOf<D>) => readonly number[]) | undefined = REACH[a.do];
  return tiles ? tiles(y, a) : null;
}

/** What a command needs kept to be undone, taken before it is done: nothing for a command with no Undo. */
export function before(y: Yard, a: Act): Before | null {
  const near = reach(y, a);
  if (!near) return null;
  // A tunnel's mouths go together, and every tile of a piece of more than one; the depot never changes.
  const mouths = joinedTiles(y, near).flatMap((i) => (i < 0 ? [] : piecesTiles(y, i).concat(otherMouth(y, i))));
  const tiles = [...new Set(mouths)].filter((i) => i >= 0 && FIXED[y.kind[i] ?? NONE] !== 1).toSorted((i, j) => i - j);
  const contents = (a.do === "remove" || a.do === "clear") && !!a.dismantle;
  const was = new Map(tiles.flatMap((i) => [settingAt(y, i, contents) ?? []].flat().map((s) => [i, s] as const)));
  const made = tiles.map((i) => y.made[i] ?? 0);
  if (a.do !== "move") return { tiles, was, made, back: null };
  const box = boxOf(piecesAt(y, a.tiles));
  return { tiles, was, made, back: { turns: (4 - a.turns) & 3, x: box.x, y: box.y } };
}

/**
 * 32 bits of how the pieces on some tiles stand, and whether a redwood does: everything a command
 * sets, nothing ticks change. A tile of a piece of more than one counts as its piece: where the
 * piece's own tile is, and how it stands there; so a tile is as it was when the same piece covers it.
 */
function sumOf(y: Yard, tiles: readonly number[]): number {
  let h = 0x811c9dc5 | 0;
  const mix = (v: number): void => {
    h = Math.imul(h ^ v, 0x01000193);
  };
  for (const i of tiles) {
    const own = pieceOf(y, i);
    mix(redwoodAt(y, i) ? ~i : i);
    if (own !== i) mix(0x40000 | (y.part[i] ?? 0));
    for (const part of ["kind", "dir", "grade", "tint", "shut", "first", "ins", "set", "free", "span"] as const)
      mix(part === "first" ? keptFirst(y, own) : (y[part][own] ?? 0));
    mix(SHUTS[y.kind[own] ?? NONE] === 1 ? (y.holders.open[holderOf(y, own)] ?? 1) : -1);
  }
  return h >>> 0;
}

/** Writes a command's id: its length, then a byte each. */
function writeId(o: Writer, id: string): void {
  o.varint(id.length);
  for (let c = 0; c < id.length; c++) o.byte(id.charCodeAt(c));
}
/** Reads a command's id; null for bytes that are not one. */
function readId(r: Reader): string | null {
  const n = r.varint();
  if (n > 64) return null;
  const id = String.fromCharCode(...Array.from({ length: n }, () => r.byte()));
  return !r.over && isId(id) ? id : null;
}

/** What an entry asks of each piece it would stand again: its span, kind and grade (above the first, where it is kept). */
type Asked = Pick<Named, "paidFactory" | "span" | "kind" | "grade" | "recipe" | "ways"> & { readonly joined?: boolean };
function hopKept(pieces: readonly Asked[]): Entry["hop"] {
  let hop: Entry["hop"] = null;
  for (const p of pieces) {
    if (p.kind !== LEAPFROG) continue;
    hop = laterHop(hop, savedHop(p.ways ?? 0, p.recipe !== undefined));
  }
  return hop;
}
/** An entry of the pieces it would stand again, made in the yard of `site`, its id read from its first bytes. */
const entry = (bytes: Uint8Array, pieces: readonly Asked[], site: number | null): Entry => ({
  id: readId(new Reader(bytes)) ?? "",
  bytes,
  site,
  span: pieces.reduce((most, p) => Math.max(most, Math.abs(p.span)), 0),
  top: pieces.reduce((most, p) => Math.max(most, p.kind), -1),
  hop: hopKept(pieces),
  ...(pieces.some((p) => p.joined || (JOINABLE[p.kind] && p.ways)) ? { joined: true } : {}),
  ...(pieces.some((p) => p.paidFactory) ? { paidFactory: true } : {}),
  grade: pieces.reduce((most, p) => Math.max(most, p.grade ?? 1), 1),
});
/** What an entry asks of a piece as it stood. */
const asked = (s: Setting): Asked => ({
  ...(s.interior?.pieces.some((p) => linksOf({ kind: p.kind, ...p.kept })) ? { joined: true } : {}),
  ...(s.interior?.paid ? { paidFactory: true } : {}),
  span: s.span,
  kind: s.kind,
  grade: s.kept.grade,
  recipe: s.kept.recipe,
  ways: packWays(s.kept.shut ?? 0, (s.kept.first ?? -1) + 1, s.kept.ins ?? 0),
});
/** An entry that cannot be undone, under its id: a command's own entry over the cap, or a stroke's. */
function overCap(id: string, flags: number, site: number | null): Entry {
  const o = new Writer();
  writeId(o, id);
  o.byte(TOO_BIG | (flags & STROKE));
  return entry(o.bytes(), [], site);
}

/** An entry's bytes, of the yard after its command (`y`); `was` is how the pieces on its tiles stood before. */
/** An entry as a command done makes it, before it is written: its tiles, how they stood, and which pieces it took up. */
type Undone = Omit<Undoing, "sum" | "masks"> & {
  /** The tiles of the pieces it took up: taken away, or another stood in their place, however like them. */
  readonly up: ReadonlySet<number>;
};

function written(y: Yard, u: Undone): Uint8Array {
  const o = new Writer();
  writeId(o, u.id);
  o.byte(u.flags);
  o.varint(u.coins < 0 ? -u.coins * 2 - 1 : u.coins * 2);
  const sum = sumOf(y, u.tiles);
  for (let k = 0; k < 4; k++) o.byte((sum >>> (8 * k)) & 255);
  const had = new Set(u.was.map((s) => s.tile));
  const fresh = u.tiles.filter((i) => !had.has(i));
  o.varint(fresh.length);
  fresh.forEach((i, k) => o.varint(i - (fresh[k - 1] ?? -1) - 1));
  if (u.back) for (const v of [u.back.turns, u.back.x, u.back.y]) o.byte(v);
  o.varint(u.was.length);
  // A piece taken up is stood again new, whatever it is like; one changed where it stands always has a setting changed.
  for (const s of u.was) o.varint(u.up.has(s.tile) ? UP : changedOf(y, s) << 1);
  packSettings(o, u.was);
  return o.bytes();
}

/** The entries kept within `UNDO_MOST` and `UNDO_BYTES`, the oldest let go first. */
function capped(history: readonly Entry[]): Entry[] {
  const out = history.slice(-UNDO_MOST);
  let bytes = out.reduce((n, e) => n + e.bytes.length, 0);
  while (bytes > UNDO_BYTES) bytes -= out.shift()?.bytes.length ?? bytes;
  return out;
}

function pushEntry(y: Yard, kept: readonly Entry[], u: Undone): Entry[] {
  const bytes = written(y, u);
  return bytes.length > UNDO_ENTRY
    ? [overCap(u.id, u.flags, y.site)]
    : capped([...kept, entry(bytes, u.was.map(asked), y.site)]);
}

/** The stroke of the brush a command adds to: the newest entry, if it is a stroke's and the command names it (`onto`). */
function strokeOf(y: Yard, a: Act): Undoing | null {
  const top = y.history.at(-1);
  if (a.do !== "paint" || a.onto === undefined || top?.id !== a.onto || top.site !== y.site) return null;
  const u = readEntry(top.bytes, y.kind.length);
  return u && (u.flags & STROKE) !== 0 ? u : null;
}

/** What an entry is, a bit each, by what its command was (`name`, `b` taken before it). */
const flagsOf = (b: Before, name: Name): number => (b.back ? MOVED : 0) | (name === "paint" ? STROKE : 0);

/** What a command done (`b` taken before it, `id` its id, `name` what it was) changed, with the stroke it adds to: its entry, but for the check. */
function undoing(y: Yard, b: Before, id: string, stroke: Undoing | null, coins: number, name: Name): Undone {
  // The pieces it took up: their tiles' `made` moved on. A stroke takes none up, but keeps what it had.
  const took = b.tiles.filter((i, k) => b.was.has(i) && y.made[i] !== b.made[k]);
  const up = new Set([
    ...took,
    ...(stroke?.was.flatMap((s, k) => ((stroke.masks[k] ?? 0) & UP ? [s.tile] : [])) ?? []),
  ]);
  // A move's tiles are all its own.
  const flags = flagsOf(b, name);
  const done = flags & MOVED ? b.tiles : b.tiles.filter((i) => up.has(i) || !standsAs(y, i, b.was.get(i)));
  // How the stroke's lines stood before it, over how this command found them.
  const was = new Map([...done.flatMap((i) => b.was.get(i) ?? []), ...(stroke?.was ?? [])].map((s) => [s.tile, s]));
  return {
    id: stroke?.id ?? id,
    flags,
    coins: (stroke?.coins ?? 0) + coins,
    tiles: [...new Set([...done, ...(stroke?.tiles ?? [])])].toSorted((i, j) => i - j),
    was: [...was.values()].toSorted((p, q) => p.tile - q.tile),
    back: b.back,
    up,
  };
}

/**
 * Keeps an entry for a command done (`a`, its id `id`, `b` taken before it), which made `changes` to
 * the Coins: what was paid in with them (the till, and research gone with smog: `PAID_IN`) is not undone. A command with no Undo that changes a piece or
 * the Coins forgets them all. A stroke of the brush that names the newest entry (`onto`) adds to it.
 */
export function after(y: Yard, a: Act, b: Before | null, changes: readonly CoinChange[], id: string): void {
  if (!b) {
    if (FORGETS.has(a.do)) {
      y.history = [];
      y.redo = [];
    }
    return;
  }
  const stroke = strokeOf(y, a);
  // A stroke over the cap goes on as one that cannot be undone: no part of it is undone.
  if (stroke && stroke.flags & TOO_BIG) return;
  const coins = changes.reduce((n, c) => n + (PAID_IN.has(c.reason) ? 0 : c.amount), 0);
  const u = undoing(y, b, id, stroke, coins, a.do);
  if (u.tiles.length === 0 && u.coins === 0) return;
  y.history = pushEntry(y, stroke ? y.history.slice(0, -1) : y.history, u);
  y.redo = [];
}

// ---------- reading ----------

/** Tiles in order after their count, as each tile since the last less one; null for any past `tiles`. */
function readTiles(r: Reader, tiles: number): number[] | null {
  const n = r.varint();
  const out: number[] = [];
  for (let k = 0, i = -1; k < Math.min(n, tiles) && !r.over; k++) {
    i += r.varint() + 1;
    out.push(i);
  }
  return n > tiles || out.some((i) => i >= tiles) ? null : out;
}

/** What a command did to each piece that stood on an entry's tiles, after their count: `UP` alone, or settings changed; null past `most`. */
/**
 * What an entry did to each piece, read back; null for bytes that are not that, and for a bit past
 * the settings this Leaf has (`MASK_BITS`), which is told to `seen` as `NEWER` first.
 */
function readMasks(r: Reader, most: number, seen?: Seen): number[] | null {
  const n = r.varint();
  const out: number[] = [];
  for (let k = 0; k < Math.min(n, most) && !r.over; k++) out.push(r.varint());
  if (!r.over && out.some((m) => (m & ~MASK_BITS) !== 0 || m > MASK_BITS)) {
    seen?.(NEWER);
    return null;
  }
  return n > most || out.some((m) => m & UP && m !== UP) ? null : out;
}

/** The rest of an entry's bytes, after its Coins and check: its tiles, the way back, the settings changed and how the pieces stood. */
function readBody(
  r: Reader,
  flags: number,
  tiles: number,
  seen?: Seen,
): Pick<Undoing, "tiles" | "was" | "masks" | "back"> | null {
  const fresh = readTiles(r, tiles);
  const back = flags & MOVED ? { turns: r.byte(), x: r.byte(), y: r.byte() } : null;
  const masks = readMasks(r, tiles, seen);
  const was = fresh && masks && !r.over && (back?.turns ?? 0) <= 3 ? readSettings(r, tiles, seen) : null;
  if (!fresh || !masks || !was || masks.length !== was.length) return null;
  const all = [...new Set([...fresh, ...was.map((s) => s.tile)])].toSorted((i, j) => i - j);
  return all.length === fresh.length + was.length ? { tiles: all, was, masks, back } : null;
}

/** An entry read back from its bytes, for a yard of so many tiles; null for bytes that are not an entry. What each piece in it names is told to `seen`. */
function readEntry(bytes: Uint8Array, tiles: number, seen?: Seen): Undoing | null {
  const r = new Reader(bytes);
  const id = readId(r);
  const flags = r.byte();
  if (id === null) return null;
  // A flag no reader here knows: what follows is past reading, and the entry a newer Leaf's.
  if (r.over) return null;
  if ((flags & ~(MOVED | STROKE | TOO_BIG)) !== 0) {
    seen?.(NEWER);
    return null;
  }
  if (flags & TOO_BIG) {
    const big = r.done && (flags & MOVED) === 0;
    return big ? { id, flags, coins: 0, sum: 0, tiles: [], was: [], masks: [], back: null } : null;
  }
  const zig = r.varint();
  const sum = (r.byte() | (r.byte() << 8) | (r.byte() << 16) | (r.byte() << 24)) >>> 0;
  const body = readBody(r, flags, tiles, seen);
  return body && { id, flags, coins: zig % 2 === 1 ? -(zig + 1) / 2 : zig / 2, sum, ...body };
}

/**
 * What the pieces in a history's entries name (each as base64, `kept`), known here or not, on a land
 * of so many tiles, and `NEWER` for a bit no reader here knows: what a reader asks before it reads
 * them. An entry stops at the first piece that names something not known here, which is told first.
 */
export function historyNamed(kept: unknown, tiles: number): (Named | Newer)[] {
  const named: (Named | Newer)[] = [];
  for (const b of Array.isArray(kept) ? kept : []) {
    const e = b instanceof Uint8Array ? { site: null, bytes: b } : keptBytes(b);
    // An outpost's entry is on its own land, not at hand here: read on as many tiles as any land has.
    if (e) readEntry(e.bytes, e.site === null ? tiles : SIDE_MOST * SIDE_MOST, (p) => named.push(p));
  }
  return named;
}

/** An entry as `keptEntry` wrote it: the site of the outpost it is of (null for the home's) and its bytes; null for one that is not. */
function keptBytes(b: unknown): { readonly site: number | null; readonly bytes: Uint8Array } | null {
  const [, whose, text] = typeof b === "string" ? (/^(?:(-?\d{1,10}):)?([^:]*)$/.exec(b) ?? []) : [];
  const bytes = text === undefined ? null : fromBase64(text);
  return bytes && { site: whose === undefined ? null : Number(whose), bytes };
}

/** An entry as kept: its bytes as base64, after its yard's site and a colon for an outpost's. */
export const keptEntry = (e: Entry): string => (e.site === null ? "" : `${e.site}:`) + toBase64(e.bytes);

/**
 * The player's history read back from what it kept (each entry as `keptEntry` wrote it, the oldest
 * first) and the stamp it was kept under (`stampsOf`), on the home and its outposts as they now are:
 * each entry, read on its own yard's land; or none at all for any that is not one, or names a yard
 * the player has not, or for a history kept under other rules or other lands, or none kept.
 */
export function* historyOf(kept: unknown, stamp: unknown, home: Yard): Steps<Entry[]> {
  if (!Array.isArray(kept) || stamp !== (yield* stampsOf(home))) return [];
  const read: Entry[] = [];
  for (const b of kept) {
    const e = keptBytes(b);
    const on = e && yardAt(home, e.site);
    const named: Named[] = [];
    const seen = (p: Named | Newer): void => void (p !== NEWER && named.push(p));
    // A shell may itself be waiting in Undo or Redo. Its earlier edits become reachable
    // again when the shell is put back. The actual floor bounds are checked by reverse.
    const tiles = on?.kind.length ?? (e?.site && e.site < 0 ? SIDE_MOST * SIDE_MOST : 0);
    if (!e || !tiles || !readEntry(e.bytes, tiles, seen)) return [];
    read.push(entry(e.bytes, named, e.site));
    if (read.length % 8 === 0) yield;
  }
  return capped(read);
}

// ---------- undoing ----------

const stack = (y: Yard, direction: HistoryDirection): Entry[] => (direction === "undo" ? y.history : y.redo);

/** The own tiles of the pieces an entry's command changed where they stand: each still stands, and Undo keeps it. */
const keptOn = (u: Undoing): Set<number> =>
  new Set(u.was.flatMap((s, k) => (((u.masks[k] ?? 0) & UP) === 0 ? [s.tile] : [])));

/** The own tiles of the pieces on an entry's tiles that Undo takes away: every one it does not keep (`keptOn`), whole. */
function goneFrom(y: Yard, u: Undoing, kept: ReadonlySet<number>): Set<number> {
  const gone = new Set<number>();
  for (const i of u.tiles) {
    const own = pieceOf(y, i);
    if (y.kind[own] !== NONE && !kept.has(own)) gone.add(own);
  }
  return gone;
}

/** The pieces Undo would take up in the entry's yard. A move keeps the routes of its docks. */
export function removedByUndo(y: Yard, direction: HistoryDirection = "undo"): number[] {
  const top = stack(y, direction).at(-1);
  if (!top || top.site !== y.site) return [];
  const u = readEntry(top.bytes, y.kind.length);
  return u && !u.back ? [...goneFrom(y, u, keptOn(u))] : [];
}

/** Read the same entry a press will apply. A move keeps its pieces, even when it returns to bare ground. */
export function undoneOf(y: Yard, direction: HistoryDirection = "undo") {
  const top = stack(y, direction).at(-1);
  if (!top || top.site !== y.site) return null;
  const u = readEntry(top.bytes, y.kind.length);
  if (u === null) return null;
  const kept = keptOn(u);
  const gone = u.back ? [] : [...goneFrom(y, u, kept)].map((i) => y.kind[i] ?? NONE);
  const back = u.back ? [] : u.was.filter((s) => !kept.has(s.tile)).map((s) => s.kind);
  const keptKinds = u.was.filter((s) => u.back || kept.has(s.tile)).map((s) => s.kind);
  return {
    gone,
    back,
    changed: keptKinds,
    tiles: u.tiles,
    coins: -u.coins,
    move: u.back,
    setting: settingChanged(u),
    tooBig: (u.flags & TOO_BIG) !== 0,
  };
}

/** The bits past UP are in SETTINGS order. A turn can also change the ways in. */
function settingChanged(u: Undoing) {
  if (u.back) return "move";
  if (u.flags & STROKE) return "paint";
  const bits = u.masks.reduce((m, n) => m | (n >> 1), 0);
  if (bits & 1) return "turn";
  if (bits & 2) return "grade";
  if (bits & CLOCK_BITS) return "clock";
  return "settings";
}

/**
 * Whether every piece an entry knows stood before its command stands again where it stood, as Undo
 * puts it: each tile of it as it stood (its own tile, kind and way) on the land, the yard's own ground,
 * no other's of them, and bare once Undo has taken away the pieces it takes away and let the pieces it
 * keeps off the tiles they cover, but their own tiles. The one rule for an entry of every command.
 */
function fitsBack(y: Yard, u: Undoing): boolean {
  const kept = keptOn(u);
  const gone = goneFrom(y, u, kept);
  if (!u.back && y.factories.size)
    for (const t of gone) {
      const f = y.factories.get(t);
      if (!f) continue;
      if (f.ports.some((p) => p.count)) return false;
      for (let i = 0; i < f.floor.kind.length; i++) if (occupied(f.floor, i)) return false;
    }
  const { w, h } = y.land;
  const taken = new Set<number>();
  return u.was.every((s) =>
    tilesAt(s.kind, s.tile % w, Math.floor(s.tile / w), s.dir, w, h).every((t) => {
      if (t < 0 || taken.has(t) || ground(y, t % w, Math.floor(t / w)) !== null) return false;
      taken.add(t);
      const own = pieceOf(y, t);
      return y.kind[t] === NONE || gone.has(own) || (kept.has(own) && (t !== own || own === s.tile));
    }),
  );
}

/**
 * Stands a piece taken away again on its bare tile, as new: its settings as the player set them,
 * holding nothing, doing nothing; one of the pieces to hand only if it was one. Putting back is not
 * building: what the yard had is put back without asking whether it may be built now (an unlock, a
 * price), so nothing here can refuse. Each of a tunnel's mouths is stood with its own settings, and
 * its way-in mouth has its row.
 */
function standBack(y: Yard, s: Setting, clocks: (readonly [number, Clock | null])[]): void {
  place(y, s.tile, s.kind, s.dir, s.kept.grade ?? 1);
  if (s.interior) {
    const { id, paid, walls, plan, version, pieces } = s.interior;
    const f = makeFactory(y, s.tile, s.kind, -id, walls, paid);
    if (y.factoryPlans.some((p) => p.id === plan)) {
      f.plan = plan;
      f.version = version;
    }
    const inside: [number, Clock | null][] = [];
    for (const p of pieces) standBack(f.floor, p, inside);
    restoreJoined(
      f.floor,
      pieces.map((p) => p.tile),
    );
    restoreClocks(f.floor, inside);
  }
  if (s.kind === BOX && s.kept.design !== undefined) y.boxes.set(s.tile, boxRun(y, s.kept.design));
  for (const part of SETTINGS) part.to(y, s.tile, part.of(s), s);
  if (s.kept.clock) clocks.push([s.tile, s.kept.clock]);
  y.span[s.tile] = s.span;
  if (s.span > 0) tunnelRow(y, s.tile);
  if (s.free) {
    y.free[s.tile] = 1;
    y.spare[s.kind] = Math.max(0, (y.spare[s.kind] ?? 0) - 1);
  }
}

/**
 * Puts back how the pieces on an entry's tiles stood: every piece on them it does not keep is taken
 * away whole; each the command changed where it stands is kept, off the tiles it covers, has back the
 * settings it changed, and is laid over its tiles again as it then faces; and each piece the command
 * took up is stood again as new, however like it what stands there now is. Every tile a piece is
 * stood on is bare by then (`fitsBack`), and no step can refuse: it is done whole once begun.
 */
function putBack(y: Yard, u: Undoing): void {
  if (y.joined.size)
    for (const i of u.tiles) {
      const g = y.joined.get(i);
      if (g) detach(y, g);
    }
  const kept = keptOn(u);
  const clocks: (readonly [number, Clock | null])[] = [];
  for (const own of goneFrom(y, u, kept)) takeAway(y, own);
  for (const own of kept) uncover(y, own);
  u.was.forEach((s, k) => {
    const mask = u.masks[k] ?? 0;
    if (!kept.has(s.tile)) return standBack(y, s, clocks);
    SETTINGS.forEach((part, n) => (mask >> 1) & (1 << n) && part.to(y, s.tile, part.of(s), s));
    if ((mask >> 1) & CLOCK_BITS) clocks.push([s.tile, s.kept.clock ?? null]);
    cover(y, s.tile, s.kind, y.dir[s.tile] ?? 0);
  });
  restoreJoined(y, u.tiles);
  restoreClocks(y, clocks);
}

/** Take the opposite snapshot before lifting anything. The checksum and setting masks are written afterwards. */
function inverse(y: Yard, u: Undoing, id: string): Undone {
  const { flags, tiles } = u;
  const up = goneFrom(y, u, keptOn(u));
  const was = tiles.flatMap((i) => settingAt(y, i, !u.back && up.has(i)) ?? []);
  const box = u.back && boxOf(piecesAt(y, tiles));
  const back = u.back && box ? { turns: (4 - u.back.turns) & 3, x: box.x, y: box.y } : null;
  return { id, flags, tiles, was, up, back, coins: -u.coins };
}

/** Undo and Redo differ only in which stack gives the entry and which takes its inverse. */
export function reverse(
  y: Yard,
  direction: HistoryDirection,
  name: string,
  coins: number,
  id: string,
): { ok: true; coins: number } | { ok: false; why: string } {
  const from = stack(y, direction);
  const top = from.at(-1);
  if (!top) return { ok: false, why: `Nothing to ${direction}` };
  if (top.id !== name || top.site !== y.site)
    return { ok: false, why: `Cannot ${direction}: that is no longer the last thing done` };
  const u = readEntry(top.bytes, y.kind.length);
  if (!u || u.flags & TOO_BIG) return { ok: false, why: `Cannot ${direction}: that changed too much at once` };
  const why = `Cannot ${direction}: it has changed since`;
  if (sumOf(y, u.tiles) !== u.sum || !fitsBack(y, u)) return { ok: false, why };
  if (u.coins > coins) return { ok: false, why: `Not enough Coins: ${u.coins - coins} short` };
  const other = inverse(y, u, id);
  if (u.back) {
    // The pieces moved, from where they stand now, as one: the move's own refusal leaves all as it was.
    const now = u.tiles.filter((i) => y.kind[i] !== NONE);
    if (move(y, now, u.back.turns, u.back.x, u.back.y) !== null) return { ok: false, why };
  } else putBack(y, u);
  from.pop();
  if (direction === "undo") y.redo = pushEntry(y, y.redo, other);
  else y.history = pushEntry(y, y.history, other);
  changed(y);
  y.powered = false;
  return { ok: true, coins: -u.coins };
}
