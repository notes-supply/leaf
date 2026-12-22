/**
 * What a kept yard names, wherever it names it: the goals it has done, holds, has in line or has
 * given anything; the things it counts, by name, and holds, carries, makes or is told to make, by
 * number; the kinds of its pieces; its plots, those it cleared and the one it is clearing; the most
 * tiles any of its tunnels passes under; and the highest grade any of its pieces is kept at. Its
 * pieces, its blueprints and plans of the whole yard, and what Undo would put back all count.
 *
 * One rule reads it: a yard naming anything this Leaf does not know (a launch's kind or a track among
 * them, `launches.ts`), a tunnel longer than this Leaf's longest, a grade past its highest, or a bit in
 * a piece or an Undo entry that no reader here knows, is a newer Leaf's (`knownHere`, which `decode` and `keptLater` ask), never read with
 * that thing let go or its Coins paid back. And one writes it: a yard naming nothing past what the
 * last Leaf of version 10 knew (`knownAt10`) is kept so that Leaf reads it. Writing asks it before
 * every save, so it asks it cheaply (`pastTen`): of the yard itself, only what these tables have past
 * that Leaf (goals, and tunnels past its 5 tiles), each Undo entry by the span it keeps (`Entry.span`);
 * and the whole scan only once these tables have a thing, kind or plot that Leaf did not (`WIDER`).
 *
 * What it covers, and what it does not: names (goals, things, kinds, plots), how far a tunnel runs
 * and how high a grade goes. A later release that widens anything else a reader takes as kept must
 * widen this too, or a Leaf of version 10 would read its yards and clamp or drop what it does not
 * know: a colour past the 7 tints, a blueprint slot past its 4, or a felled redwood on a tile that
 * Leaf's map has no redwood on. A grade past III is kept as a version of its own (`codec.ts`), as no
 * Leaf of version 12 or before asks it here.
 */
import { NEWER, type Newer } from "./bytes.ts";
import type { KeptPiece } from "./cells.ts";
import { PLOTS } from "./content/plots.ts";
import { historyNamed, keptEntry } from "./history.ts";
import { sizeOfByte } from "./kinds/cratesize.ts";
import { laterHop, savedHop } from "./kinds/hop.ts";
import { ALL_BUT, PASS_WHEN_FULL, passesWhenFull, sortsAllBut } from "./kinds/sorter.ts";
import { KNOWN_AT_10 } from "./known10.ts";
import { type Land, plotNamed } from "./land.ts";
import { anyLaunches, launchNames } from "./launches.ts";
import type { KeptBlueprint } from "./prints.ts";
import { anyRetired, isRetired, retiredGood, retiredItem } from "./retired.ts";
import {
  ALL_ITEMS,
  ALL_KINDS,
  CARRIES,
  CRATE,
  FRONT_INPUTS,
  goalNamed,
  GOALS,
  HALF_POWER,
  isItem,
  isKind,
  itemName,
  itemNamed,
  kindName,
  LEAPFROG,
  NONE,
  SORTER,
  SPAN_MOST,
  SPANS,
  STUDY,
  TOP,
} from "./tables.ts";
import { packWays } from "./tiles.ts";
import { type Entry, PIECE_PARTS, type Print, type Yard } from "./yard.ts";

/** What a kept yard names, as `keptNames` gathers it. */
export interface KeptNames {
  readonly goals: ReadonlySet<string>;
  /** Things by name (in its counts) and by number (in its pieces). */
  readonly things: ReadonlySet<string>;
  readonly items: ReadonlySet<number>;
  readonly kinds: ReadonlySet<number>;
  readonly plots: ReadonlySet<string>;
  /** The most tiles a tunnel in it passes under, from either mouth. */
  readonly span: number;
  /** The highest grade a piece in it is kept at: 1 for none above the first. */
  readonly grade: number;
  /** Whether a piece or an Undo entry in it has a bit no reader here knows (`NEWER`). */
  readonly newer: boolean;
  /** What it keeps of its launches (`launches.ts`): whether any, which no Leaf of version 10 knew, and whether this Leaf knows every part and name of them. */
  readonly launches: { readonly any: boolean; readonly known: boolean };
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Each name a kept count (a record of thing to how many) gives. */
const countNames = (v: unknown): string[] => (isRec(v) ? Object.keys(v) : []);

/** The names a kept yard's own record gives: its goals, its counts' things and its plots. */
function recordNames(raw: Rec, goals: Set<string>, things: Set<string>, plots: Set<string>): void {
  const got = isRec(raw.got) ? raw.got : {};
  for (const id of [...list(raw.done), raw.hand, ...list(raw.queue), ...list(raw.line), ...Object.keys(got)])
    if (typeof id === "string") goals.add(id);
  const seen = isRec(raw.seen) ? raw.seen : {};
  const away = isRec(raw.away) ? raw.away : {};
  const orders = list(raw.board).filter(isRec);
  const clearing = isRec(raw.clearing) ? raw.clearing : {};
  const counted = [
    raw.depot,
    seen.depot,
    away.made,
    ...Object.values(got),
    ...orders.flatMap((o) => [o.want, o.filled]),
    clearing.want,
    clearing.filled,
  ];
  for (const c of counted) for (const name of countNames(c)) things.add(name);
  const queued = [...list(raw.clearQueue), ...list(raw.queueCleared)];
  for (const id of [...list(raw.plots), ...list(raw.cleared), clearing.plot, ...queued])
    if (typeof id === "string") plots.add(id);
}

/** What a piece kept anywhere in a yard names of itself: its kind, how far under it runs and its grade. */
interface Piece {
  readonly kind: number;
  readonly recipe?: number | undefined;
  readonly span?: number | undefined;
  readonly grade?: number | undefined;
}

/** What a kept yard names (its record, its pieces, its blueprints, and its history on a land of so many tiles). */
export function keptNames(
  raw: Rec,
  pieces: readonly KeptPiece[] | Newer,
  prints: readonly KeptBlueprint[],
  tiles: number,
): KeptNames {
  const [goals, things, plots] = [new Set<string>(), new Set<string>(), new Set<string>()];
  const [items, kinds] = [new Set<number>(), new Set<number>()];
  recordNames(raw, goals, things, plots);
  let [span, grade] = [0, 1];
  const piece = (p: Piece): void => {
    kinds.add(p.kind);
    span = Math.max(span, Math.abs(p.span ?? 0));
    grade = Math.max(grade, p.grade ?? 1);
    if (p.recipe !== undefined) items.add(p.recipe);
  };
  let newer = pieces === NEWER;
  if (pieces !== NEWER)
    for (const p of pieces) {
      if (p.item !== undefined) items.add(p.item);
      if (p.out !== undefined) items.add(p.out);
      if (p.also !== undefined) items.add(p.also);
      if (p.making !== undefined) items.add(p.making);
      piece(p);
      if (p.held) for (const [n] of p.held) items.add(n);
      if (p.under) for (const n of p.under) items.add(n);
    }
  for (const b of prints) for (const p of b.pieces ?? []) piece(p);
  for (const entries of [raw.history, raw.redo])
    for (const p of historyNamed(entries, tiles))
      if (p === NEWER) newer = true;
      else piece(p);
  items.delete(NONE);
  return { goals, things, items, kinds, plots, span, grade, newer, launches: launchNames(raw.launches) };
}

const every = <T>(set: ReadonlySet<T>, ok: (v: T) => boolean): boolean => [...set].every(ok);

/** The guild land's plots, by id: every plot this Leaf's own tables have. */
const GUILD_PLOTS: ReadonlySet<string> = new Set(PLOTS.map((p) => p.id));

/**
 * Whether this Leaf knows everything a kept yard names, runs tunnels as long as its longest and builds
 * its highest grade, on `land`: a plot it names is the guild land's or `land`'s own.
 */
export const knownHere = (n: KeptNames, land: Land): boolean =>
  !n.newer &&
  n.launches.known &&
  every(n.goals, (id) => goalNamed(id) !== null || isRetired(id)) &&
  every(n.things, (name) => itemNamed(name) !== null || retiredGood(name)) &&
  every(n.items, (n) => isItem(n) || retiredItem(n)) &&
  every(n.kinds, isKind) &&
  every(n.plots, (id) => GUILD_PLOTS.has(id) || plotNamed(land, id) !== null) &&
  n.span <= SPAN_MOST &&
  n.grade <= TOP;

const AT_10 = {
  goals: new Set<string>(KNOWN_AT_10.goals),
  things: new Set<string>(KNOWN_AT_10.items),
  plots: new Set<string>(KNOWN_AT_10.plots),
};

/**
 * Whether the last Leaf of version 10 knew everything a yard (known here) names, each thing and kind
 * by the number it gave it, ran its tunnels as long and built its highest grade.
 */
export const knownAt10 = (n: KeptNames): boolean =>
  every(n.goals, (id) => AT_10.goals.has(id)) &&
  every(n.things, (name) => AT_10.things.has(name)) &&
  every(n.items, (k) => isItem(k) && KNOWN_AT_10.items[k] === itemName(k)) &&
  every(n.kinds, (k) => isKind(k) && KNOWN_AT_10.kinds[k] === kindName(k)) &&
  every(n.plots, (id) => AT_10.plots.has(id)) &&
  n.span <= KNOWN_AT_10.span &&
  n.grade <= KNOWN_AT_10.grade &&
  !n.launches.any;

/** How many kinds the last Leaf of version 10 had: a kind numbered past them is a later one's. */
const KINDS_AT_10 = KNOWN_AT_10.kinds.length;
/**
 * Whether these tables have a thing or plot the last Leaf of version 10 did not, each by the number
 * it gave it, or number its kinds otherwise than it did: then whether a yard keeps anything past it is
 * the whole scan's to say (`knownAt10`). Kinds added after its own are asked cheaply (`pastTen`).
 */
export const WIDER =
  ALL_ITEMS.some((n) => KNOWN_AT_10.items[n] !== itemName(n)) ||
  ALL_KINDS.some((k) => k < KINDS_AT_10 && KNOWN_AT_10.kinds[k] !== kindName(k)) ||
  ALL_KINDS.length < KINDS_AT_10 ||
  PLOTS.some((p) => !AT_10.plots.has(p.id));
/** 1 for each goal the last Leaf of version 10 did not have. */
const LATER_GOAL = Uint8Array.from(GOALS, (g) => (AT_10.goals.has(g.id) ? 0 : 1));

/**
 * Whether a blueprint's pieces (`PIECE_PARTS` each, the kind first and the span fifth) hold a kind
 * past that Leaf's, or a tunnel past so many tiles.
 */
function printPast(pieces: Uint16Array, most: number): boolean {
  for (let at = 0; at < pieces.length; at += PIECE_PARTS)
    if ((pieces[at] ?? 0) >= KINDS_AT_10 || (pieces[at + 4] ?? 0) > most) return true;
  return false;
}

function hasSubEighth(pieces: readonly KeptPiece[]): boolean {
  for (const p of pieces) {
    if ((p.prog ?? 0) % 3 !== 0) return true;
    if (p.along?.some((a) => a % 3 !== 0)) return true;
  }
  return false;
}

function hasCarrierAt4(y: Yard, rec: Rec): boolean {
  for (let i = 0; i < y.kind.length; i++) if (CARRIES[y.kind[i] ?? NONE] === 1 && (y.grade[i] ?? 0) >= 4) return true;
  for (const b of y.blueprints) {
    const bp = b?.pieces;
    if (!bp) continue;
    for (let at = 0; at + PIECE_PARTS <= bp.length; at += PIECE_PARTS)
      if (CARRIES[bp[at] ?? NONE] === 1 && (bp[at + PIECE_PARTS - 1] ?? 0) >= 4) return true;
  }
  if (!y.history.some((e) => e.grade >= 4)) return false;
  return historyNamed(rec.history, y.land.w * y.land.h).some(
    (p) => p !== NEWER && CARRIES[p.kind] === 1 && (p.grade ?? 1) >= 4,
  );
}

const isTurnedWays = (ways: number | undefined): boolean => (((ways ?? 0) >> 3) & 3) > 1;
const hasMouthWays = (ways: number | undefined): boolean => ((ways ?? 0) & 0xe7) !== 0;

function hasTunnelBlueprint(y: Yard, test: (ways: number | undefined) => boolean): boolean {
  for (const b of y.blueprints) {
    const bp = b?.pieces;
    if (!bp) continue;
    for (let at = 0; at + PIECE_PARTS <= bp.length; at += PIECE_PARTS)
      if (SPANS[bp[at] ?? NONE] === 1 && test(bp[at + 8])) return true;
  }
  return false;
}

/**
 * Whether a yard requires version 16 (`MOUTH_WAYS`): any tunnel with non-default toggled mouth
 * sides (`shut` or `ins` non-zero on either mouth) standing, in a blueprint/plan, or in Undo.
 */
export function needsMouthWays(y: Yard, rec: Rec): boolean {
  for (let i = 0; i < y.kind.length; i++)
    if (SPANS[y.kind[i] ?? NONE] === 1 && ((y.shut[i] ?? 0) !== 0 || (y.ins[i] ?? 0) !== 0)) return true;
  if (hasTunnelBlueprint(y, hasMouthWays)) return true;
  if (y.history.length === 0) return false;
  return historyNamed(rec.history, y.land.w * y.land.h).some(
    (p) => p !== NEWER && SPANS[p.kind] === 1 && hasMouthWays(p.ways),
  );
}

/** Whether a piece kept as its kind and its ways' byte is a sorter set to send everything but its thing. */
const sortsBut = (k: number, ways: number | undefined): boolean =>
  k === SORTER && ((ways ?? 0) & packWays(0, 0, ALL_BUT)) !== 0;

/**
 * Whether a yard requires version 18 (`SORT_BUT`): a sorter set to send everything but its thing
 * standing, kept in a blueprint or a plan of the whole yard, or in an Undo entry.
 */
export function needsSortBut(y: Yard, rec: Rec): boolean {
  for (let i = 0; i < y.kind.length; i++) if (y.kind[i] === SORTER && sortsAllBut(y, i)) return true;
  for (const b of y.blueprints) {
    const bp = b?.pieces;
    if (!bp) continue;
    for (let at = 0; at + PIECE_PARTS <= bp.length; at += PIECE_PARTS)
      if (sortsBut(bp[at] ?? NONE, bp[at + 8])) return true;
  }
  if (y.history.length === 0) return false;
  return historyNamed(rec.history, y.land.w * y.land.h).some((p) => p !== NEWER && sortsBut(p.kind, p.ways));
}

function passingSorter(y: Yard): boolean {
  for (let i = y.kind.indexOf(SORTER); i >= 0; i = y.kind.indexOf(SORTER, i + 1)) if (passesWhenFull(y, i)) return true;
  return false;
}

const keepsPass = (p: { readonly kind: number; readonly ins?: number }): boolean =>
  p.kind === SORTER && ((p.ins ?? 0) & PASS_WHEN_FULL) !== 0;

function passingPrint(b: Print | null | undefined): boolean {
  if (!b) return false;
  for (let at = 0; at < b.pieces.length; at += PIECE_PARTS)
    if (b.pieces[at] === SORTER && (b.pieces[at + 8] ?? 0) & packWays(0, 0, PASS_WHEN_FULL)) return true;
  return b.interiors?.some(([, layout]) => layout.pieces.some(keepsPass)) ?? false;
}

/** An older reader would silently turn off Pass straight on, even in a saved layout or an edit. */
export function needsSortPass(y: Yard): boolean {
  for (const yard of [y, ...y.outposts]) {
    if (passingSorter(yard)) return true;
    for (const f of yard.factories.values()) if (passingSorter(f.floor)) return true;
  }
  return (
    y.history.some((e) => e.sortPass) ||
    y.redo.some((e) => e.sortPass) ||
    y.blueprints.some(passingPrint) ||
    y.factoryPlans.some((p) => passingPrint(p.print)) ||
    y.designs.some((d) => d.pieces.some(keepsPass))
  );
}

/** Whether a piece kept as its kind and what it is set to is a crate told the most it holds. */
const sized = (k: number, recipe: number | undefined): boolean =>
  k === CRATE && recipe !== undefined && sizeOfByte(recipe) !== null;

/**
 * Whether a player requires version 24 (`CRATE_SIZE`): a crate told the most it holds standing in the
 * home or an outpost, kept in a blueprint or a plan of the whole yard, or in an Undo entry.
 */
export function needsCrateSizes(y: Yard, rec: Rec): boolean {
  for (const yard of [y, ...y.outposts])
    for (let i = 0; i < yard.kind.length; i++) if (sized(yard.kind[i] ?? NONE, yard.set[i])) return true;
  for (const b of y.blueprints) {
    const bp = b?.pieces;
    if (!bp) continue;
    for (let at = 0; at + PIECE_PARTS <= bp.length; at += PIECE_PARTS)
      if (sized(bp[at] ?? NONE, bp[at + 5])) return true;
  }
  if (y.history.length === 0) return false;
  return historyNamed(rec.history, y.land.w * y.land.h).some((p) => p !== NEWER && sized(p.kind, p.recipe));
}

/**
 * Whether a player requires version 27 (`CLOCKED`): a piece with a clock standing in the home or an
 * outpost, kept in a blueprint or a plan of the whole yard, or in an Undo entry; or a store of power
 * that is not a whole number of halves, as only a clock leaves.
 */
export function needsClocks(y: Yard): boolean {
  for (const yard of [y, ...y.outposts]) {
    if (yard.charge % HALF_POWER !== 0) return true;
    const h = yard.holders;
    for (let r = 0; r < h.size; r++) if ((h.den[r] ?? 0) !== 0) return true;
  }
  if (y.blueprints.some((b) => b?.clocks !== undefined)) return true;
  if (y.history.length === 0) return false;
  return historyNamed(y.history.map(keptEntry), y.land.w * y.land.h).some((p) => p !== NEWER && p.clock);
}

/** An older Leaf would lose a machine's choice, including one kept only in a plan, a design or Undo. */
export function needsFrontInputs(y: Yard): boolean {
  for (const yard of [y, ...y.outposts])
    for (let i = yard.ins.indexOf(1); i >= 0; i = yard.ins.indexOf(1, i + 1))
      if (FRONT_INPUTS[yard.kind[i] ?? NONE]) return true;
  const open = (k: number, ways: number | undefined): boolean =>
    FRONT_INPUTS[k] === 1 && ((ways ?? 0) & packWays(0, 0, 1)) !== 0;
  for (const b of y.blueprints) {
    if (!b) continue;
    for (let at = 0; at + PIECE_PARTS <= b.pieces.length; at += PIECE_PARTS)
      if (open(b.pieces[at] ?? NONE, b.pieces[at + 8])) return true;
  }
  if (y.designs.some((d) => d.pieces.some((p) => FRONT_INPUTS[p.kind] && p.ins === 1))) return true;
  return (
    y.history.length > 0 &&
    historyNamed(y.history.map(keptEntry), y.land.w * y.land.h).some((p) => p !== NEWER && open(p.kind, p.ways))
  );
}

/** Whether a yard requires version 29 (`SHARES_KEPT`): a splitter's shares, standing in any of its yards (Undo keeps none). */
export const needsShares = (y: Yard): boolean => y.shares.size > 0 || y.outposts.some((o) => o.shares.size > 0);

/** Whether one of a yard's own Studies takes any goods, not folios alone (`Holders.goods`). */
function studiesGoods(y: Yard): boolean {
  const h = y.holders;
  for (let r = 0; r < h.size; r++) if (h.goods[r] === 1 && y.kind[h.tile[r] ?? -1] === STUDY) return true;
  return false;
}
/** Keep the oldest version that can restore every Arm, including one in a plan or history. */
export function hopsIn(y: Yard): Entry["hop"] {
  let hop: Entry["hop"] = null;
  for (const yard of [y, ...y.outposts]) {
    for (let i = yard.kind.indexOf(LEAPFROG); i >= 0; i = yard.kind.indexOf(LEAPFROG, i + 1)) {
      const ways = packWays(yard.shut[i] ?? 0, yard.first[i] ?? 0, yard.ins[i] ?? 0);
      hop = laterHop(hop, savedHop(ways, yard.set[i] !== NONE));
      if (hop === "ends") return hop;
    }
  }
  for (const e of y.redo) hop = laterHop(hop, e.hop);
  for (const e of y.history) hop = laterHop(hop, e.hop);
  for (const d of y.designs)
    for (const p of d.pieces) {
      if (p.kind !== LEAPFROG) continue;
      hop = laterHop(hop, savedHop(packWays(p.shut ?? 0, 0, p.ins ?? 0), p.recipe !== undefined));
    }
  for (const b of y.blueprints) {
    if (!b) continue;
    for (let at = 0; at < b.pieces.length; at += PIECE_PARTS) {
      if (b.pieces[at] !== LEAPFROG) continue;
      hop = laterHop(hop, savedHop(b.pieces[at + 8] ?? 0, b.pieces[at + 5] !== NONE));
    }
  }
  return hop;
}

/** Whether a yard requires version 37 (`GOODS_STUDIED`): a Study that takes any goods, in any of its yards. */
export const needsGoods = (y: Yard): boolean => studiesGoods(y) || y.outposts.some(studiesGoods);

/**
 * Whether a yard requires version 15 (`MOUTHS`): any tunnel with a sideways far mouth (left or
 * right) standing in the yard, kept in a blueprint or plan of the whole yard, or in an Undo entry.
 */
export function needsMouths(y: Yard, rec: Rec): boolean {
  for (let i = 0; i < y.kind.length; i++)
    if (SPANS[y.kind[i] ?? NONE] === 1 && (y.span[i] ?? 0) < 0 && (y.first[i] ?? 0) > 1) return true;
  if (hasTunnelBlueprint(y, isTurnedWays)) return true;
  if (y.history.length === 0) return false;
  return historyNamed(rec.history, y.land.w * y.land.h).some(
    (p) => p !== NEWER && SPANS[p.kind] === 1 && isTurnedWays(p.ways),
  );
}

/**
 * Whether a yard requires version 14 (`TRANSPORT`): a piece above grade 4 anywhere, a carrying piece
 * at grade 4 (which `v <= 13` promotes to grade 8 on read), or any carried/tunnel item whose
 * progress in twenty-fourths is not divisible by 3 (encoded with bit 7 set in `cells.ts`).
 */
export function needsTransport(y: Yard, rec: Rec, pieces: readonly KeptPiece[]): boolean {
  return gradePast(y, 4) || hasSubEighth(pieces) || hasCarrierAt4(y, rec);
}

/** Whether a goal id existed at version 10 (`fromFirst` strips newer goals so legacy v3 saves migrate unchanged). */
export const isGoalAt10 = (id: string): boolean => AT_10.goals.has(id);

/**
 * The grade of a piece kept: as it says, or where it says none, the first; an `UNGRADED` splitter,
 * joiner or sorter goes at `top`; and a `v <= 13` carrying piece at grade 4 (old 600/min, the Star
 * look) goes at grade 8, which `lines4` unlocks now and is drawn in the same look.
 */
export function regraded(
  k: number,
  grade: number | undefined,
  ungraded: boolean,
  preTransport: boolean,
  regradedKinds: Uint8Array,
  top: () => number,
): number {
  const g = grade ?? (ungraded && regradedKinds[k] === 1 ? top() : 1);
  return preTransport && CARRIES[k] === 1 && g === 4 ? 8 : g;
}

/**
 * Whether a yard keeps a piece at a grade past `most`: standing, in a blueprint or plan (the grade a
 * piece's last byte, `PIECE_PARTS`), or in what Undo would stand again (`Entry.grade`).
 */
export function gradePast(y: Yard, most: number): boolean {
  for (const g of y.grade) if (g > most) return true;
  for (const b of y.blueprints) {
    const pieces = b?.pieces ?? new Uint16Array();
    for (let at = PIECE_PARTS - 1; at < pieces.length; at += PIECE_PARTS) if ((pieces[at] ?? 0) > most) return true;
  }
  return y.history.some((e) => e.grade > most);
}

/** Whether a piece of a kind past that Leaf's stands in a yard. */
function kindPast(y: Yard): boolean {
  if (ALL_KINDS.length <= KINDS_AT_10) return false;
  for (const k of y.kind) if (k >= KINDS_AT_10 && k !== NONE) return true;
  return false;
}

/**
 * Whether a yard keeps anything the last Leaf of version 10 did not know, while these tables have no
 * thing or plot past it and number its kinds as it did (`WIDER`): a goal done, held, in line or given
 * anything that Leaf did not have, or a kind past its own, a tunnel past its longest or a grade past
 * its highest, standing, in a blueprint or plan, or in what Undo would stand again. Each part stops at the first it finds; it
 * says what the whole scan says (`knownAt10`).
 */
export function pastTen(y: Yard): boolean {
  if (anyRetired(y.retired)) return true;
  if (anyLaunches(y.launches) || gradePast(y, KNOWN_AT_10.grade)) return true;
  const goals = [...y.done, ...y.line, ...y.queue, y.hand];
  if (goals.some((g) => LATER_GOAL[g] === 1) || y.got.some((got, g) => got && LATER_GOAL[g] === 1)) return true;
  const most = KNOWN_AT_10.span;
  if (SPAN_MOST <= most && ALL_KINDS.length <= KINDS_AT_10) return false;
  if (kindPast(y)) return true;
  for (const s of y.span) if (s > most || s < -most) return true;
  return (
    y.blueprints.some((b) => b !== null && printPast(b.pieces, most)) ||
    y.history.some((e) => e.span > most || e.top >= KINDS_AT_10)
  );
}
