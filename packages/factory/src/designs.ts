/**
 * Designs: a block a member built in their own yard with today's pieces, kept as one (`saveDesign`),
 * lifted out onto a land of its own, fed without limit and measured once: whole counts of what went in
 * and what came out over `DESIGN_WINDOW` ticks, and the power it draws. A box (to come) is one piece
 * that does just what its design measured. A design is the player's for ever: a change of the rules
 * measures it again as it is read (`designsRead`), and none is thrown away but by its owner.
 *
 * Lifted out, each line that came into the block from a piece beside it is fed from a crate that never
 * runs out, of what the machines it reaches take (`feedOf`): one thing, or several in turn; each line
 * that left it for a piece beside it ends in a shut crate emptied every tick. Everything stands in
 * power. It runs `DESIGN_WARM` ticks, then `DESIGN_WINDOW` ticks counted. What it measures depends on
 * its pieces and the rules alone: it runs with everything open, so one block measures the same for
 * every member.
 */
import { at, type Dir, isDir } from "./build.ts";
import { fromBase64, toBase64 } from "./bytes.ts";
import { DESIGN_KINDS, DESIGN_ROOMS, DESIGNS_MOST } from "./content/machines.ts";
import { tally, untally } from "./counted.ts";
import { RULES } from "./kinds/list.ts";
import { type Land, landOf, toward } from "./land.ts";
import { emptyYard } from "./newyard.ts";
import {
  boxOf,
  clocksOf,
  keptOf,
  packPieces,
  type Piece,
  pieceRefusal,
  piecesAt,
  placed,
  stand,
  tilesOf,
} from "./pieces.ts";
import { packPrint, unpackPrint } from "./prints.ts";
import { isBig, outsOf, pieceOf } from "./sizes.ts";
import { RULES as STAMP } from "./stamps.ts";
import {
  ALL_GOALS,
  ALL_ITEMS,
  CARRIES,
  CRATE,
  FIXED,
  GOALS,
  gradeOf,
  isKind,
  type Item,
  ITEM_COUNT,
  ITEM_INFO,
  itemNamed,
  KIND_COUNT,
  KIND_INFO,
  kindNamed,
  makesThing,
  NONE,
  type Open,
  openOf,
  POWER,
  price,
  SPANS,
} from "./tables.ts";
import { step } from "./tick.ts";
import { otherMouth, unpackWays } from "./tiles.ts";
import { nextOf, portTo, takes, wants, wayOut, waysOf, wireOf } from "./wire.ts";
import { changed, type Counts, counts, held, holderOf, type Holders, place, take, type Yard } from "./yard.ts";

/** The ticks a lifted design runs before it is counted, two minutes; and the ticks it is counted over, twelve. */
export const DESIGN_WARM = 1_200;
export const DESIGN_WINDOW = 7_200;

/**
 * A tile beside a design where a line crossed it as it stood in its yard, from the corner of its box
 * (so -1 to its width or height): the crate lifted out there faces `dir`, into the block where things
 * came in (`feeds`), away from it where they went out.
 */
export interface Edge {
  readonly x: number;
  readonly y: number;
  readonly dir: Dir;
  readonly feeds: boolean;
}

/** What a design did, measured under the rules of `stamp`: what went in and came out over `DESIGN_WINDOW` ticks, and its draw, in thousandths. */
export interface Measured {
  readonly stamp: string;
  readonly ins: Counts;
  readonly outs: Counts;
  readonly draw: number;
}

/** A design: its number (never given twice, `Yard.designsMade`), its box, its pieces from the box's corner, where lines crossed it, and what it measured. */
export interface Design {
  readonly id: number;
  readonly w: number;
  readonly h: number;
  readonly pieces: readonly Piece[];
  readonly edges: readonly Edge[];
  readonly made: Measured;
}

/** What a member's finished commissions let a design be (`DESIGN_ROOMS`), and the highest tier of what it may make. */
export interface DesignRoom {
  readonly w: number;
  readonly h: number;
  readonly ins: number;
  readonly outs: number;
  readonly upTo: number;
}

/** The commission of each tier, by tier. */
const COMMISSIONS = ALL_GOALS.reduce<number[]>((by, g) => {
  const info = GOALS[g];
  if (info?.kind === "commission") by[info.tier] = g;
  return by;
}, []);

/** The tier each kind and each thing first opens at: 0 for one open from the start. */
const OPENS = ((): { readonly kinds: Uint8Array; readonly items: Uint8Array } => {
  const kinds = new Uint8Array(KIND_COUNT).fill(255);
  const items = new Uint8Array(ITEM_COUNT).fill(255);
  for (const g of ALL_GOALS) {
    const info = GOALS[g];
    if (!info) continue;
    for (const name of info.unlocks.kinds ?? []) {
      const k = kindNamed(name);
      if (k !== null) kinds[k] = Math.min(kinds[k] ?? 255, info.tier);
    }
    for (const name of info.unlocks.recipes ?? []) {
      const n = itemNamed(name);
      if (n !== null) items[n] = Math.min(items[n] ?? 255, info.tier);
    }
  }
  for (const a of [kinds, items]) for (let k = 0; k < a.length; k++) if (a[k] === 255) a[k] = 0;
  return { kinds, items };
})();

/** The highest tier whose commission is finished, or -1. */
function finished(open: Open): number {
  let top = -1;
  COMMISSIONS.forEach((g, tier) => {
    if (g !== undefined && open.done[g] === 1) top = Math.max(top, tier);
  });
  return top;
}

/** What a design may be for a member with what is open: the largest room their finished commissions open, or none before tier 6's. */
export function designRoom(open: Open): DesignRoom | null {
  const upTo = finished(open);
  const room = DESIGN_ROOMS.findLast((r) => r.tier <= upTo);
  return room ? { w: room.w, h: room.h, ins: room.ins, outs: room.outs, upTo } : null;
}

/** 1 for each kind a design may hold (`DESIGN_KINDS`). */
const HOLDS = (() => {
  const out = new Uint8Array(KIND_COUNT);
  for (const name of DESIGN_KINDS) {
    const k = kindNamed(name);
    if (k !== null) out[k] = 1;
  }
  return out;
})();

/** Why a piece cannot go in a design of a member with what is open, who may make things of tiers up to `upTo`; or nothing. */
function pieceWhy(open: Open, p: Piece, upTo: number): string | null {
  const name = KIND_INFO[p.kind]?.name ?? "piece";
  if (HOLDS[p.kind] !== 1) return `A design cannot hold a ${name}`;
  const locked = pieceRefusal(open, p);
  if (locked !== null) return locked;
  const rules = RULES[p.kind];
  if (rules?.work === null) return null;
  const { kinds, items } = OPENS;
  const tier = kinds[p.kind] ?? 0;
  if (tier > upTo) return `The ${name} is of tier ${tier}: a design makes only what tiers up to ${upTo} make`;
  if (rules?.set.recipe && p.recipe === undefined) return `Tell the ${name} what to make first`;
  if (p.recipe !== undefined && makesThing(p.kind, p.recipe)) {
    const of = items[p.recipe] ?? 0;
    const thing = ITEM_INFO[p.recipe]?.name ?? "That";
    if (of > upTo) return `${thing} is of tier ${of}: a design makes only what tiers up to ${upTo} make`;
  }
  return null;
}

/** Whether a box `w` by `h` fits a room, either way about. */
const fits = (w: number, h: number, r: DesignRoom): boolean => (w <= r.w && h <= r.h) || (w <= r.h && h <= r.w);

/**
 * The tiles the piece on a tile hands things to: a tunnel's way-in mouth its far mouth, under the
 * ground; a piece with ways each way open; a piece of more than one tile each of its ways out; any
 * other the one tile it hands to.
 */
function handsTo(y: Yard, t: number): number[] {
  const i = pieceOf(y, t);
  const k = y.kind[i] ?? NONE;
  if (k === NONE) return [];
  if (SPANS[k] === 1 && (y.span[i] ?? 0) > 0) return [otherMouth(y, i)];
  if (waysOf(k) > 0) return [0, 1, 2].map((w) => wayOut(y, i, w)).filter((o) => o >= 0);
  if (isBig(k)) return outsOf(y, i).flatMap((_, port) => [portTo(y, i, port)].filter((o) => o >= 0));
  const n = nextOf(y, i);
  return n >= 0 ? [n] : [];
}

/** Whether the piece on `from` hands things to the tile beside it `to`, and that takes them from that side. */
const meets = (y: Yard, from: number, to: number): boolean => handsTo(y, from).includes(to) && takes(y, to, from);

const MEETS_TWICE = "A piece just outside it meets it at more than one tile: take it in, or leave it out";

/**
 * Where lines cross a set of pieces in their yard, from the corner of their box: each tile beside them
 * where a piece hands into one of them, or takes from one of them. Says why not where a piece beside
 * them meets them at more than one tile, or both ways.
 */
function edgesOf(y: Yard, pieces: readonly Piece[], box: { x: number; y: number }): Edge[] | string {
  const inside = new Set(tilesOf(y, pieces));
  const edges = new Map<number, Edge>();
  const W = y.land.w;
  for (const t of inside)
    for (let d = 0; d < 4; d++) {
      const o = toward(y.land, t, d);
      if (o < 0 || inside.has(o) || (y.kind[o] ?? NONE) === NONE) continue;
      const feeds = meets(y, o, t);
      const goes = meets(y, t, o);
      if (!feeds && !goes) continue;
      if ((feeds && goes) || edges.has(o)) return MEETS_TWICE;
      const dir = (feeds ? (d + 2) & 3 : d) as Dir;
      edges.set(o, { x: (o % W) - box.x, y: Math.floor(o / W) - box.y, dir, feeds });
    }
  return [...edges.values()];
}

/** The lands designs are lifted onto, by size: all one owned plot, nothing on them. */
const LANDS = new Map<number, Land>();
function bare(w: number, h: number): Land {
  const key = w * 4096 + h;
  const known = LANDS.get(key);
  if (known) return known;
  const n = w * h;
  const land = landOf({
    w,
    h,
    deposit: new Uint8Array(n).fill(NONE),
    water: new Uint8Array(n),
    trunk: new Uint8Array(n),
    plot: new Uint8Array(n),
    plots: [{ id: "yard", name: "The Yard", why: "", price: 0, ring: 0, step: 0 }],
    depot: [0, 0],
  });
  LANDS.set(key, land);
  return land;
}

/** What is open to a lifted design: everything, power without end, and a clock for every piece that keeps one. */
const EVERYTHING: Open = { ...openOf(ALL_GOALS), depot: 1e9, slots: 1e6 };

/** A design lifted out: its yard, its feeding crates' rows with what each feeds, and its emptied crates' rows. */
interface Lifted {
  readonly y: Yard;
  readonly feeds: readonly { readonly row: number; readonly things: readonly Item[] }[];
  readonly sinks: readonly number[];
}

/**
 * What a line coming in on the tile `from` is fed: everything a piece it reaches takes, along the
 * carriers from it, but the lifted design's own crates (`ours`), in their order.
 */
function feedOf(y: Yard, from: number, ours: ReadonlySet<number>): Item[] {
  const want = new Uint8Array(ITEM_COUNT);
  const seen = new Set<number>();
  const next = [from];
  for (let t = next.pop(); t !== undefined; t = next.pop()) {
    const i = pieceOf(y, t);
    const k = y.kind[i] ?? NONE;
    if (k === NONE || seen.has(i) || ours.has(i)) continue;
    seen.add(i);
    if (CARRIES[k] === 1) {
      const under = SPANS[k] === 1 && (y.span[i] ?? 0) > 0;
      for (const o of handsTo(y, i)) if (under || takes(y, o, i)) next.push(o);
    } else for (const n of ALL_ITEMS) if (wants(y, i, n)) want[n] = 1;
  }
  return ALL_ITEMS.filter((n) => want[n] === 1);
}

/** Lifts a design's pieces out onto a land of their own with their crates; says why not, which only a change of the rules can. */
function lift(pieces: readonly Piece[], w: number, h: number, edges: readonly Edge[]): Lifted | string {
  const y = emptyYard(bare(w + 2, h + 2), 0, false);
  y.open = EVERYTHING;
  const did = stand(y, placed(pieces, 0, 1, 1), Infinity);
  if (!did.ok) return did.why;
  const crates = edges.map((e) => {
    const i = at(y, e.x + 1, e.y + 1);
    place(y, i, CRATE, e.dir);
    y.holders.open[holderOf(y, i)] = e.feeds ? 1 : 0;
    return i;
  });
  y.lit.fill(1);
  y.powered = true;
  changed(y);
  const ours = new Set(crates);
  const feeds: { row: number; things: Item[] }[] = [];
  const sinks: number[] = [];
  edges.forEach((e, k) => {
    const i = crates[k] ?? -1;
    if (e.feeds) feeds.push({ row: holderOf(y, i), things: feedOf(y, toward(y.land, i, e.dir), ours) });
    else sinks.push(holderOf(y, i));
  });
  return { y, feeds, sinks };
}

/** How many of each thing a feeding crate is filled with, and filled again by once its fewest falls under half. */
const FILL = 1_000;

/** Puts `c` of the thing `n` into a holder's row. */
function fill(h: Holders, r: number, n: number, c: number): void {
  const k = r * ITEM_COUNT + n;
  if ((h.stock[k] ?? 0) === 0) h.kinds[r] = (h.kinds[r] ?? 0) + 1;
  h.stock[k] = (h.stock[k] ?? 0) + c;
  h.count[r] = (h.count[r] ?? 0) + c;
}

/** What a feeding crate has not yet let into the design of the thing `n`: what it holds and the one it has out. */
const left = (h: Holders, r: number, n: number): number => held(h, r, n) + (h.out[r] === n ? 1 : 0);

/** Runs a lifted design, warmed then counted: what went in from its feeding crates, and what came out into its emptied ones. */
function run(l: Lifted): { ins: Counts; outs: Counts } {
  const { y, feeds, sinks } = l;
  const h = y.holders;
  for (const f of feeds) for (const n of f.things) fill(h, f.row, n, FILL);
  const ins = counts();
  const outs = counts();
  for (let t = 0; t < DESIGN_WARM + DESIGN_WINDOW; t++) {
    const counting = t >= DESIGN_WARM;
    if (t === DESIGN_WARM) for (const f of feeds) for (const n of f.things) ins[n] = (ins[n] ?? 0) + left(h, f.row, n);
    step(y);
    for (const f of feeds) {
      // Each thing a crate feeds in turn is filled by as many as the rest, so they go on in turn.
      if (!f.things.some((n) => held(h, f.row, n) < FILL / 2)) continue;
      for (const n of f.things) {
        fill(h, f.row, n, FILL);
        if (counting) ins[n] = (ins[n] ?? 0) + FILL;
      }
    }
    for (const r of sinks) {
      if ((h.count[r] ?? 0) === 0) continue;
      for (const n of ALL_ITEMS) {
        const c = held(h, r, n);
        if (c === 0) continue;
        if (counting) outs[n] = (outs[n] ?? 0) + c;
        take(h, r, n, c);
      }
    }
  }
  for (const f of feeds) for (const n of f.things) ins[n] = (ins[n] ?? 0) - left(h, f.row, n);
  return { ins, outs };
}

/** How many kinds of things a count has any of. */
const kindsIn = (c: Counts): number => ALL_ITEMS.reduce((sum, n) => sum + ((c[n] ?? 0) > 0 ? 1 : 0), 0);

/** A lifted design measured under these rules. */
function measured(l: Lifted): Measured {
  const draw = wireOf(l.y).demand;
  return { stamp: STAMP, ...run(l), draw };
}

/** A design measured again under these rules: as it was where it was measured under them, and nothing in or out where it no longer stands. */
export function remeasured(d: Omit<Design, "made"> & { readonly made?: Measured }): Measured {
  if (d.made?.stamp === STAMP) return d.made;
  const l = lift(d.pieces, d.w, d.h, d.edges);
  return typeof l === "string" ? { stamp: STAMP, ins: counts(), outs: counts(), draw: 0 } : measured(l);
}

/**
 * Keeps the pieces on some tiles of a yard as a design of its player's, measured: says why not, or
 * nothing once it is kept.
 */
export function saveDesign(y: Yard, tiles: readonly number[]): string | null {
  const room = designRoom(y.open);
  if (room === null) return "Designs open once tier 6's commission is finished";
  const found = piecesAt(y, tiles);
  if (found.length === 0) return "There is nothing here to save";
  if (y.designs.length >= DESIGNS_MOST)
    return `You keep ${DESIGNS_MOST} designs, the most there may be: forget one first`;
  const box = boxOf(found);
  if (!fits(box.w, box.h, room))
    return `A design is at most ${room.w} by ${room.h} tiles: this is ${box.w} by ${box.h}`;
  for (const p of found) {
    const why = pieceWhy(y.open, p, room.upTo);
    if (why !== null) return why;
  }
  const edges = edgesOf(y, found, box);
  if (typeof edges === "string") return edges;
  const pieces = placed(found, 0, 0, 0);
  const l = lift(pieces, box.w, box.h, edges);
  if (typeof l === "string") return l;
  const fed = new Set(l.feeds.flatMap((f) => f.things)).size;
  if (fed > room.ins) return `It would take in ${fed} kinds of things: a design takes in at most ${room.ins}`;
  const made = measured(l);
  const out = kindsIn(made.outs);
  if (out === 0) return "Nothing came out of it in 12 minutes of running";
  if (out > room.outs) return `It gives out ${out} kinds of things: a design gives out at most ${room.outs}`;
  y.designsMade++;
  y.designs.push({ id: y.designsMade, w: box.w, h: box.h, pieces, edges, made });
  return null;
}

/** Forgets one of the player's designs, by its number. Says whether there was one. */
export function forgetDesign(y: Yard, id: number): boolean {
  const k = y.designs.findIndex((d) => d.id === id);
  if (k < 0) return false;
  y.designs.splice(k, 1);
  return true;
}

/** What a design's pieces cost, every one at its price: what a box of it costs, and gives back taken away. */
export const designPrice = (d: Design): number =>
  d.pieces.reduce((sum, p) => sum + price(p.kind, gradeOf(p.kind, p.grade ?? 1), p.span), 0);

/** A design's draw in power, and what it takes in and gives out a minute, as a screen says them. */
export function designReading(d: Design): {
  readonly draw: number;
  readonly ins: readonly { readonly item: Item; readonly a: number }[];
  readonly outs: readonly { readonly item: Item; readonly a: number }[];
} {
  const minutes = DESIGN_WINDOW / 600;
  const each = (c: Counts) =>
    ALL_ITEMS.flatMap((item) => ((c[item] ?? 0) > 0 ? [{ item, a: (c[item] ?? 0) / minutes }] : []));
  return { draw: d.made.draw / POWER, ins: each(d.made.ins), outs: each(d.made.outs) };
}

// ---------- kept ----------

/** Each design as kept, made once: a design is never changed in place. */
const KEPT = new WeakMap<Design, Record<string, unknown>>();

/** A design as a yard keeps it: its pieces packed as a blueprint's are (`prints.ts`), their shares beside them, its edges, and what it measured. */
export function keptDesign(d: Design): Record<string, unknown> {
  const known = KEPT.get(d);
  if (known) return known;
  const shares = d.pieces.flatMap((p, k) => (p.shares === undefined ? [] : [[k, p.shares]]));
  const kept = {
    id: d.id,
    w: d.w,
    h: d.h,
    pieces: toBase64(packPrint(packPieces(d.pieces), false, clocksOf(d.pieces))),
    ...(shares.length > 0 ? { shares } : {}),
    edges: d.edges.map((e) => [e.x, e.y, e.dir, e.feeds ? 1 : 0]),
    stamp: d.made.stamp,
    in: tally(d.made.ins),
    out: tally(d.made.outs),
    draw: d.made.draw,
  };
  KEPT.set(d, kept);
  return kept;
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, least: number, most: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= least && v <= most;
/** The most a design measures of a thing, and its draw in thousandths. */
const COUNT_MOST = 1e9;

/** A kept design read back, measured again where the rules have changed since; null for one that is not a design. */
function designRead(v: unknown): Design | null {
  if (!isRec(v) || !whole(v.id, 1, 1e9) || !whole(v.w, 1, 255) || !whole(v.h, 1, 255)) return null;
  const { id, w, h } = v;
  const print = typeof v.pieces === "string" ? unpackPrint(fromBase64(v.pieces)) : null;
  if (!print || print.length === 0) return null;
  const shares = new Map<number, number>();
  for (const s of Array.isArray(v.shares) ? v.shares : [])
    if (Array.isArray(s) && whole(s[0], 0, print.length - 1) && whole(s[1], 0, 0xffffffff)) shares.set(s[0], s[1]);
  const pieces: Piece[] = [];
  for (const [k, p] of print.entries()) {
    const { kind } = p;
    if (!isKind(kind) || FIXED[kind] === 1 || !isDir(p.dir) || p.x >= w || p.y >= h) return null;
    const { recipe, tint, grade, clock } = p;
    const ways = unpackWays(p.ways);
    const kept = { recipe, open: p.open ? undefined : false, tint, ...ways, grade, clock, shares: shares.get(k) };
    pieces.push({ kind, x: p.x, y: p.y, dir: p.dir, span: p.span, ...keptOf(kept, kind) });
  }
  const edges: Edge[] = [];
  for (const e of Array.isArray(v.edges) ? v.edges : []) {
    if (!Array.isArray(e) || !whole(e[0], -1, w) || !whole(e[1], -1, h) || !isDir(e[2])) return null;
    edges.push({ x: e[0], y: e[1], dir: e[2], feeds: e[3] === 1 });
  }
  const made =
    typeof v.stamp === "string" && whole(v.draw, 0, COUNT_MOST * POWER)
      ? { stamp: v.stamp, ins: untally(v.in, COUNT_MOST), outs: untally(v.out, COUNT_MOST), draw: v.draw }
      : undefined;
  const d = { id, w, h, pieces, edges, ...(made ? { made } : {}) };
  return { ...d, made: remeasured(d) };
}

/** A kept player's designs read back, in their order, each once; and the count of them ever made, never below the highest number of one. */
export function designsRead(v: unknown, made: unknown): { designs: Design[]; designsMade: number } {
  const designs: Design[] = [];
  for (const kept of Array.isArray(v) ? v.slice(0, DESIGNS_MOST) : []) {
    const d = designRead(kept);
    if (d && !designs.some((o) => o.id === d.id)) designs.push(d);
  }
  const most = Math.max(0, ...designs.map((d) => d.id));
  return { designs, designsMade: whole(made, 0, 1e9) ? Math.max(made, most) : most };
}
