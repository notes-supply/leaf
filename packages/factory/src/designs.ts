/**
 * Designs: a block a member built in their own yard with today's pieces, kept as one (`saveDesign`),
 * lifted out onto a land of its own, fed without limit and measured once: whole counts of what went in
 * and what came out over `DESIGN_WINDOW` ticks, and the power it draws. A box (to come) is one piece
 * that does just what its design measured. A design is the player's for ever: a change of the rules
 * measures it again as it is read (`designsRead`), and none is thrown away but by its owner.
 *
 * Lifted out, each line that came into the block from a piece beside it is fed from a crate that never
 * runs out, of a thing the machines it reaches take (`feedsOf`), as a player brings one thing a line; each line
 * that left it for a piece beside it ends in a shut crate emptied every tick. Everything stands in
 * power. It runs `DESIGN_WARM` ticks, then `DESIGN_WINDOW` ticks counted. What it measures depends on
 * its pieces and the rules alone: it runs with everything open, so one block measures the same for
 * every member.
 */
import { beat } from "./beat.ts";
import { boxesOf, paceOf, piecesPrice, refreshBoxes } from "./boxes.ts";
import { at, type Dir, isDir } from "./build.ts";
import { fromBase64, toBase64 } from "./bytes.ts";
import { keptPieces, packKept } from "./cells.ts";
import { DESIGN_KINDS, DESIGN_WARM, DESIGN_WINDOW, DESIGNS_MOST } from "./content/machines.ts";
import { tally, untally } from "./counted.ts";
import { RULES } from "./kinds/list.ts";
import { type Land, landOf, toward } from "./land.ts";
import { CHARGED } from "./launch.ts";
import { emptyYard } from "./newyard.ts";
import {
  boxOf,
  clocksOf,
  keptOf,
  packPieces,
  type Piece,
  pieceRefusal,
  piecesAt,
  piecesOf,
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
  BELT,
  BOX,
  CARRIES,
  CRATE,
  type DesignRoom,
  FIXED,
  goal,
  GOALS,
  isItem,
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
  RECIPE,
  SPAN_MOST,
  SPANS,
  TOP,
} from "./tables.ts";
import { step } from "./tick.ts";
import { otherMouth, unpackWays } from "./tiles.ts";
import { nextOf, portTo, sendsOf, takes, wants, wayOut, waysOf, wireOf } from "./wire.ts";
import {
  changed,
  type Counts,
  counts,
  held,
  holderOf,
  type Holders,
  place,
  type Print,
  type PrintBox,
  take,
  type Yard,
} from "./yard.ts";

export { DESIGN_WARM, DESIGN_WINDOW } from "./content/machines.ts";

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

/** What a design may be for a member with what is open (`Open.designs`): none before tier 6's commission. */
export const designRoom = (open: Open): DesignRoom | null => open.designs;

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
 * them meets them at more than one tile, or both ways, or where another of them hands toward it: the
 * crate lifted out there would take what the piece beside it did not.
 */
function edgesOf(y: Yard, pieces: readonly Piece[], box: { x: number; y: number }): Edge[] | string {
  const inside = new Set(tilesOf(y, pieces));
  const edges = new Map<number, Edge>();
  const meeting = new Map<number, number>();
  const W = y.land.w;
  for (const t of inside)
    for (let d = 0; d < 4; d++) {
      const o = toward(y.land, t, d);
      if (o < 0 || inside.has(o) || (y.kind[o] ?? NONE) === NONE) continue;
      const feeds = meets(y, o, t);
      const goes = meets(y, t, o);
      if (!feeds && !goes) continue;
      if ((feeds && goes) || edges.has(o)) return MEETS_TWICE;
      const dir = feeds ? (d + 2) & 3 : d;
      if (!isDir(dir)) continue;
      edges.set(o, { x: (o % W) - box.x, y: Math.floor(o / W) - box.y, dir, feeds });
      meeting.set(o, pieceOf(y, t));
    }
  for (const [o, own] of meeting)
    for (let d = 0; d < 4; d++) {
      const t = toward(y.land, o, d);
      if (t >= 0 && inside.has(t) && pieceOf(y, t) !== own && handsTo(y, t).includes(o)) return MEETS_TWICE;
    }
  return [...edges.values()];
}

/** The research a yard knows before its charged cells lose bars, and how often they do (`beat.ts`). */
const CHARGING = goal(CHARGED.known);
const BEAT = CHARGED.beat;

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
/** The same, run on a tick its cells lose a bar, with no beat of its own: the beat is given apart, its feeding crates spared (`tick`). */
const QUIET: Open = { ...EVERYTHING, done: Uint8Array.from(EVERYTHING.done, (v, g) => (g === CHARGING ? 0 : v)) };

/** A feeding crate: its row, what it feeds in turn, and what it had left of each before the tick (`tick`). */
interface Feed {
  readonly row: number;
  readonly things: readonly Item[];
  readonly before: Float64Array;
}

/** A design lifted out: its yard, its feeding crates, its emptied crates' rows, and the tiles of all its crates. */
interface Lifted {
  readonly y: Yard;
  readonly feeds: readonly Feed[];
  readonly sinks: readonly number[];
  readonly ours: ReadonlySet<number>;
}

/**
 * The pieces a line coming in on the tile `from` takes the thing `n` to that take it: along the
 * carriers from it, but the lifted design's own crates (`ours`), by the ways a sorter sends `n`; with
 * no thing, every piece it reaches by any way that is no carrier. By their own tiles.
 */
function reached(y: Yard, from: number, ours: ReadonlySet<number>, n: Item | null): number[] {
  const found: number[] = [];
  const seen = new Set<number>();
  const next = [from];
  for (let t = next.pop(); t !== undefined; t = next.pop()) {
    const i = pieceOf(y, t);
    const k = y.kind[i] ?? NONE;
    if (k === NONE || seen.has(i) || ours.has(i)) continue;
    seen.add(i);
    if (CARRIES[k] !== 1) {
      if (n === null || wants(y, i, n)) found.push(i);
      continue;
    }
    if (SPANS[k] === 1 && (y.span[i] ?? 0) > 0) {
      next.push(otherMouth(y, i));
      continue;
    }
    const ways = waysOf(k) > 0 && n !== null ? sendsOf(y, i, n) : 7;
    const to = waysOf(k) > 0 ? [0, 1, 2].map((w) => ((ways >> w) & 1 ? wayOut(y, i, w) : -1)) : handsTo(y, i);
    for (const o of to) if (o >= 0 && takes(y, o, i)) next.push(o);
  }
  return found;
}

/** How many of the thing `n` the piece on its own tile `i` takes a go: its recipe's, or one. */
function needOf(y: Yard, i: number, n: Item): number {
  const rec = RECIPE[y.set[i] ?? NONE];
  const part = rec ? rec.from.indexOf(n) : -1;
  return rec && part >= 0 ? (rec.need[part] ?? 1) : 1;
}

/**
 * What each line coming in on the tiles `from` is fed, as a player brings things to a block: one thing
 * a line, where lines enough reach. Each piece a line reaches is brought each thing it takes, but those
 * something in the design is told to make, by one line that reaches it with that thing, the line given
 * fewest yet; a line given nothing then brings, of what the pieces it reaches take, the thing they take
 * most of a go. Several things on one line go on in turn.
 */
function feedsOf(y: Yard, from: readonly number[], ours: ReadonlySet<number>): Item[][] {
  const made = new Set<number>();
  for (let i = 0; i < y.kind.length; i++) {
    const rec = RECIPE[y.set[i] ?? NONE];
    if (rec && !ours.has(i) && RULES[y.kind[i] ?? NONE]?.set.recipe) made.add(rec.out);
  }
  const wanted = (i: number): Item[] => ALL_ITEMS.filter((n) => !made.has(n) && wants(y, i, n));
  const reaching = from.map((t) => reached(y, t, ours, null));
  // For each line, each thing it may bring, and to which pieces.
  const brings = reaching.map((pieces, k) => {
    const things = new Map<Item, number[]>();
    for (const n of new Set(pieces.flatMap(wanted))) {
      const to = reached(y, from[k] ?? -1, ours, n);
      if (to.length > 0) things.set(n, to);
    }
    return things;
  });
  const fed: Item[][] = from.map(() => []);
  const consumers = [...new Set(reaching.flat())].toSorted((a, b) => a - b);
  for (const c of consumers) {
    // Each thing it takes with the lines that bring it, those fewest lines bring first: a line that alone may
    // bring one thing is given that, before a line that may bring either is given the one it shares.
    const lined = wanted(c)
      .map((n) => ({ n, lines: brings.flatMap((things, k) => (things.get(n)?.includes(c) ? [k] : [])) }))
      .toSorted((a, b) => a.lines.length - b.lines.length);
    for (const { n, lines } of lined) {
      if (lines.length === 0 || lines.some((k) => fed[k]?.includes(n))) continue;
      const k = lines.reduce((best, l) => ((fed[l]?.length ?? 0) < (fed[best]?.length ?? 0) ? l : best));
      fed[k]?.push(n);
    }
  }
  fed.forEach((things, k) => {
    if (things.length > 0) return;
    let most: Item | null = null;
    let need = 0;
    for (const [n, to] of brings[k] ?? []) {
      const each = Math.max(...to.map((c) => needOf(y, c, n)));
      if (each > need) [most, need] = [n, each];
    }
    if (most !== null) things.push(most);
  });
  return fed.map((things) => things.toSorted((a, b) => a - b));
}

/** Lifts a design's pieces out onto a land of their own with their crates; says why not, which only a change of the rules can. */
function lift(
  pieces: readonly Piece[],
  w: number,
  h: number,
  edges: readonly Edge[],
  designs: readonly Design[] = [],
  given?: readonly (readonly Item[])[],
): Lifted | string {
  const y = emptyYard(bare(w + 2, h + 2), 0, false);
  y.open = EVERYTHING;
  y.designs = [...designs];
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
  wireOf(y);
  const ours = new Set(crates);
  const feeding = edges.flatMap((e, k) => (e.feeds ? [crates[k] ?? -1] : []));
  const things =
    given ??
    feedsOf(
      y,
      feeding.map((i, k) => toward(y.land, i, edges.filter((e) => e.feeds)[k]?.dir ?? 0)),
      ours,
    );
  const feeds: Feed[] = feeding.map((i, k) => ({
    row: holderOf(y, i),
    things: things[k] ?? [],
    before: new Float64Array((things[k] ?? []).length),
  }));
  const sinks = edges.flatMap((e, k) => (e.feeds ? [] : [holderOf(y, crates[k] ?? -1)]));
  return { y, feeds, sinks, ours };
}

/** How many of each thing a feeding crate is filled with, and filled again by once its fewest falls under half. */
const FILL = 1_000;

/** Puts `c` of the thing `n` into a holder's row, or with `c` below 0 takes as many. */
function fill(h: Holders, r: number, n: number, c: number): void {
  const k = r * ITEM_COUNT + n;
  const had = h.stock[k] ?? 0;
  h.kinds[r] = (h.kinds[r] ?? 0) + (had + c > 0 ? 1 : 0) - (had > 0 ? 1 : 0);
  h.stock[k] = had + c;
  h.count[r] = (h.count[r] ?? 0) + c;
}

/** What a feeding crate has not yet let into the design of the thing `n`: what it holds and the one it has out. */
const left = (h: Holders, r: number, n: number): number => held(h, r, n) + (h.out[r] === n ? 1 : 0);

/**
 * One tick of a lifted design: what each feeding crate let in and what came out into each emptied
 * crate are counted (where `ins` and `outs` are given), each feeding crate filled again as it runs low,
 * each emptied one emptied. On a tick its cells lose a bar, they do in the design, and not in its feeding
 * crates: what comes in from beside it is fed as it is asked for.
 */
function tick(l: Lifted, ins: Counts | null, outs: Counts | null): void {
  const { y, feeds, sinks } = l;
  const h = y.holders;
  for (const f of feeds) f.things.forEach((n, j) => (f.before[j] = left(h, f.row, n)));
  if ((y.tick + 1) % BEAT !== 0) step(y);
  else {
    y.open = QUIET;
    step(y);
    y.open = EVERYTHING;
    const kept = feeds.map(
      (f) => [h.stock.slice(f.row * ITEM_COUNT, (f.row + 1) * ITEM_COUNT), h.out[f.row], h.kinds[f.row]] as const,
    );
    beat(y, wireOf(y));
    feeds.forEach((f, k) => {
      const [stock, out, kinds] = kept[k] ?? [];
      if (stock) h.stock.set(stock, f.row * ITEM_COUNT);
      h.out[f.row] = out ?? NONE;
      h.kinds[f.row] = kinds ?? 0;
    });
  }
  for (const f of feeds) {
    f.things.forEach((n, j) => {
      if (ins) ins[n] = (ins[n] ?? 0) + (f.before[j] ?? 0) - left(h, f.row, n);
    });
    // Each thing a crate feeds in turn is filled by as many as the rest, so they go on in turn.
    if (f.things.some((n) => held(h, f.row, n) < FILL / 2)) for (const n of f.things) fill(h, f.row, n, FILL);
  }
  for (const r of sinks) {
    if ((h.count[r] ?? 0) === 0) continue;
    for (const n of ALL_ITEMS) {
      const c = held(h, r, n);
      if (c === 0) continue;
      if (outs) outs[n] = (outs[n] ?? 0) + c;
      take(h, r, n, c);
    }
  }
}

/**
 * The state of a lifted design as a yard keeps its pieces (`cells.ts`), which is all its next ticks
 * read (`parity.test.ts`): each feeding crate first brought to `FILL` of the fewest it holds, a shift
 * alike for every thing it feeds, which changes nothing it does.
 */
function stateOf(l: Lifted): Uint8Array {
  const h = l.y.holders;
  for (const f of l.feeds) {
    const least = Math.min(...f.things.map((n) => held(h, f.row, n)));
    for (const n of f.things) fill(h, f.row, n, FILL - least);
  }
  return packKept(keptPieces(l.y));
}

/** Whether two states are alike, byte for byte. */
const alike = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, k) => v === b[k]);

/** How many of each thing a lifted design holds, on its carriers, under the ground and in its pieces, but its crates. */
function holdings(l: Lifted): Counts {
  const { y, ours } = l;
  const c = counts();
  const add = (n: number, by = 1): void => {
    if (n !== NONE) c[n] = (c[n] ?? 0) + by;
  };
  for (let i = 0; i < y.kind.length; i++) if (CARRIES[y.kind[i] ?? NONE] === 1) add(y.item[i] ?? NONE);
  for (const n of y.tunnels.under.subarray(0, y.tunnels.size * SPAN_MOST)) add(n);
  const h = y.holders;
  for (let r = 0; r < h.size; r++) {
    if (ours.has(h.tile[r] ?? -1)) continue;
    for (const n of ALL_ITEMS) add(n, held(h, r, n));
    add(h.out[r] ?? NONE, 1 + (h.more[r] ?? 0));
    add(h.also[r] ?? NONE);
  }
  return c;
}

/** The most windows a lifted design is counted over before it is found not to settle: an hour, with its warming. */
const WINDOWS_MOST = 5;

/**
 * Runs a lifted design, warmed, then counted a window at a time until it settles: until the window
 * just counted left it as the one before did, so that every window after runs alike, and what it took
 * in and gave out in that window it does in every one. Says, where it does not settle in
 * `WINDOWS_MOST` windows, what piles up in it most, or none where nothing does but it never runs alike.
 */
function run(l: Lifted): { ins: Counts; outs: Counts } | { piles: Item | null } {
  const h = l.y.holders;
  for (const f of l.feeds) for (const n of f.things) fill(h, f.row, n, FILL);
  for (let t = 0; t < DESIGN_WARM; t++) tick(l, null, null);
  const first = holdings(l);
  let state = stateOf(l);
  for (let w = 0; w < WINDOWS_MOST; w++) {
    const ins = counts();
    const outs = counts();
    for (let t = 0; t < DESIGN_WINDOW; t++) tick(l, ins, outs);
    const now = stateOf(l);
    if (alike(now, state)) return { ins, outs };
    state = now;
  }
  const last = holdings(l);
  let piles: Item | null = null;
  for (const n of ALL_ITEMS)
    if ((last[n] ?? 0) - (first[n] ?? 0) > (piles === null ? 0 : (last[piles] ?? 0) - (first[piles] ?? 0))) piles = n;
  return { piles };
}

/** How many kinds of things a count has any of. */
const kindsIn = (c: Counts): number => ALL_ITEMS.reduce((sum, n) => sum + ((c[n] ?? 0) > 0 ? 1 : 0), 0);

/** A lifted design measured under these rules, or why it cannot be: what piles up in it, or that it never runs alike. */
function measured(l: Lifted): Measured | string {
  const draw = wireOf(l.y).demand;
  const ran = run(l);
  if ("ins" in ran) return { stamp: STAMP, ins: ran.ins, outs: ran.outs, draw };
  const thing = ran.piles === null ? null : ITEM_INFO[ran.piles]?.name;
  return thing ? `${thing} piles up inside it with no way out` : "It never settles: no two 12 minutes of it run alike";
}

/** What each line coming into a design is fed as it is measured, by its edges' order (`Design.edges`, those that feed). */
export function designFeeds(d: Design): Item[][] | string {
  const l = lift(d.pieces, d.w, d.h, d.edges);
  return typeof l === "string" ? l : l.feeds.map((f) => Array.from(f.things));
}

/**
 * What a design's block, lifted out and fed as it is measured, takes in and gives out over `ticks` ticks
 * once warmed (a window, unless said); and what one box of it does, fed and emptied the same way: along
 * belts of the top grade into its back and side tiles, as many for each thing as it takes a tick, and from
 * each of its ways out to a crate, at a clock below 100% where given. For telling a box from its block:
 * over any whole number of windows, alike.
 */
export function runBlock(d: Design, ticks: number, warm = DESIGN_WINDOW): { ins: Counts; outs: Counts } | string {
  const l = lift(d.pieces, d.w, d.h, d.edges);
  return typeof l === "string" ? l : counted(l, ticks, warm);
}
export function runBox(
  d: Design,
  ticks: number,
  clock?: { readonly n: number; readonly d: number },
  warm = DESIGN_WINDOW,
): { ins: Counts; outs: Counts } | string {
  const pace = paceOf(d.made);
  // The box facing east, its corner on (L, L); a line of `L` belts of the top grade into each of the nine tiles of
  // its back and sides, from a crate beyond; a crate at each of its ways out.
  const L = LINE;
  const box: Piece = { kind: BOX, x: L + 1, y: L + 1, dir: 0, span: 0, design: d.id, ...(clock ? { clock } : {}) };
  const sides = [
    ...[0, 1, 2].map((r) => ({ to: (k: number) => [k, L + r] as const, dir: 0 as Dir, from: { x: -1, y: L + r } })),
    ...[0, 1, 2].map((r) => ({ to: (k: number) => [L + r, k] as const, dir: 1 as Dir, from: { x: L + r, y: -1 } })),
    ...[0, 1, 2].map((r) => ({
      to: (k: number) => [L + r, 2 * L + 2 - k] as const,
      dir: 3 as Dir,
      from: { x: L + r, y: 2 * L + 3 },
    })),
  ];
  const belts = sides.flatMap((s) =>
    Array.from({ length: L }, (_, k): Piece => {
      const [x, y] = s.to(k);
      return { kind: BELT, x, y, dir: s.dir, span: 0, grade: TOP };
    }),
  );
  // Lines for each thing it takes by how many a tick it takes, a belt of the top grade bringing `TOP_CARRY` a tick.
  const lines = Array.from(pace.inEach, (each) => Math.max(1, Math.ceil(each / DESIGN_WINDOW / TOP_CARRY)));
  const things: Item[][] = [];
  pace.ins.forEach((n, a) => {
    for (let k = 0; k < (lines[a] ?? 1); k++) if (isItem(n)) things.push([n]);
  });
  if (things.length > sides.length) return "It takes in more than a box's sides bring";
  const feeds = sides.slice(0, things.length).map((s): Edge => ({ x: s.from.x, y: s.from.y, dir: s.dir, feeds: true }));
  // Its ways out onto lines of the same, east to a crate each.
  const out = Array.from(pace.ports).flatMap((port) =>
    Array.from({ length: L }, (_, k): Piece => ({
      kind: BELT,
      x: L + 3 + k,
      y: L + port,
      dir: 0,
      span: 0,
      grade: TOP,
    })),
  );
  const outs = Array.from(pace.ports, (port): Edge => ({ x: 2 * L + 3, y: L + port, dir: 0, feeds: false }));
  const l = lift([box, ...belts, ...out], 2 * L + 3, 2 * L + 3, [...feeds, ...outs], [d], things);
  return typeof l === "string" ? l : counted(l, ticks, warm);
}

/** How long a line into a box's side runs, in tiles: long enough for a belt of the top grade to bring all it carries. */
const LINE = 6;

/** How many things a belt of the top grade hands into a holder a tick. */
const TOP_CARRY = 4;

/** Runs a lifted design warmed `warm` ticks, then counts `ticks` ticks of it. */
function counted(l: Lifted, ticks: number, warm: number): { ins: Counts; outs: Counts } {
  const h = l.y.holders;
  for (const f of l.feeds) for (const n of f.things) fill(h, f.row, n, FILL);
  for (let t = 0; t < warm; t++) tick(l, null, null);
  const ins = counts();
  const outs = counts();
  for (let t = 0; t < ticks; t++) tick(l, ins, outs);
  return { ins, outs };
}

/** A design measured again under these rules: as it was where it was measured under them; nothing in or out where it no longer stands or settles. */
export function remeasured(d: Omit<Design, "made"> & { readonly made?: Measured }): Measured {
  if (d.made?.stamp === STAMP) return d.made;
  const l = lift(d.pieces, d.w, d.h, d.edges);
  const made = typeof l === "string" ? l : measured(l);
  return typeof made === "string" ? { stamp: STAMP, ins: counts(), outs: counts(), draw: 0 } : made;
}

/** Whether a design was measured under these rules. */
export const isFresh = (d: Design): boolean => d.made.stamp === STAMP;

/**
 * The player's design of a number measured again where it was measured under other rules, as a box of it
 * is next set down or swapped to it, and every box of it standing made to do it as measured now. A design
 * read under other rules is measured again then, or as it is read where a box of it stands (`freshenInUse`):
 * measuring every design kept as each is read would take seconds of Leaf's time for a player with many.
 */
export function freshen(y: Yard, id: number | undefined): void {
  const home = y.home ?? y;
  const k = home.designs.findIndex((d) => d.id === id);
  const d = home.designs[k];
  if (!d || isFresh(d)) return;
  home.designs[k] = { ...d, made: remeasured(d) };
  refreshBoxes(home, d.id);
}

/** Every design of the player's a box stands of, measured again where it was measured under other rules (`freshen`). */
export function freshenInUse(y: Yard): void {
  for (const d of (y.home ?? y).designs) if (!isFresh(d) && boxesOf(y, d.id) > 0) freshen(y, d.id);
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
  if (typeof made === "string") return made;
  const out = kindsIn(made.outs);
  if (out === 0) return "Nothing came out of it in 12 minutes of running";
  if (out > room.outs) return `It gives out ${out} kinds of things: a design gives out at most ${room.outs}`;
  y.designsMade++;
  y.designs.push({ id: y.designsMade, w: box.w, h: box.h, pieces, edges, made });
  return null;
}

/** Forgets one of the player's designs, by its number: not while boxes of it stand. Says why not, or nothing once it is forgotten. */
export function forgetDesign(y: Yard, id: number): string | null {
  const k = y.designs.findIndex((d) => d.id === id);
  if (k < 0) return "There is no such design";
  const standing = boxesOf(y, id);
  if (standing > 0)
    return `${standing === 1 ? "A box of it stands" : `${standing} boxes of it stand`}: take them up or swap them to another design first`;
  y.designs.splice(k, 1);
  return null;
}

/** What a design's pieces cost, every one at its price: what a box of it costs, and gives back taken away (`boxes.ts`). */
export const designPrice = (d: Design): number => piecesPrice(d);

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

/** A kept design read back, as it was measured; null for one that is not a design. */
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
  // Kept under other rules, it keeps what it measured then until it is used (`freshen`).
  return { id, w, h, pieces, edges, made: made ?? { stamp: "", ins: counts(), outs: counts(), draw: 0 } };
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

// ---------- in blueprints ----------

/** Each design's mark, made once: a design is never changed in place. */
const MARKS = new WeakMap<Design, number>();

/**
 * A design's mark: 32 bits of its pieces and where lines cross it, the same whoever keeps it and whatever its
 * number, which tells a design a blueprint's box does from another of the same number (`printPieces`).
 */
export function designMark(d: Design): number {
  const known = MARKS.get(d);
  if (known !== undefined) return known;
  let h = 0x811c9dc5;
  const mix = (v: number): void => {
    h = Math.imul(h ^ (v & 0xffff), 0x01000193);
    h = Math.imul(h ^ (v >>> 16), 0x01000193);
  };
  for (const v of packPieces(d.pieces)) mix(v);
  for (const p of d.pieces) for (const v of [p.clock?.n ?? 0, p.clock?.d ?? 0, p.shares ?? 0]) mix(v);
  for (const e of d.edges) for (const v of [e.x + 1, e.y + 1, e.dir, e.feeds ? 1 : 0]) mix(v);
  const mark = h >>> 0;
  MARKS.set(d, mark);
  return mark;
}

/** The boxes among some pieces, as a blueprint keeps them: each by its tile, with its design's number and mark; none where none is of a design the player keeps. */
export function printedBoxes(y: Yard, pieces: readonly Piece[]): PrintBox[] | undefined {
  const designs = (y.home ?? y).designs;
  const boxes = pieces.flatMap((p): PrintBox[] => {
    const d = p.kind === BOX ? designs.find((o) => o.id === p.design) : undefined;
    return d ? [{ x: p.x, y: p.y, design: d.id, mark: designMark(d) }] : [];
  });
  return boxes.length > 0 ? boxes : undefined;
}

/**
 * A blueprint's pieces as its player sets them down: each box doing the design of theirs its mark names,
 * of its number first where they keep more than one alike. Says why not where they keep no such design,
 * by its number.
 */
export function printPieces(y: Yard, print: Print): Piece[] | string {
  const designs = (y.home ?? y).designs;
  const pieces = piecesOf(print.pieces, print.clocks);
  for (const [k, p] of pieces.entries()) {
    if (p.kind !== BOX) continue;
    const b = print.boxes?.find((o) => o.x === p.x && o.y === p.y);
    const marked = b ? designs.filter((d) => designMark(d) === b.mark) : [];
    const d = marked.find((o) => o.id === b?.design) ?? marked[0];
    if (!d) return `A box in it does a design you do not keep${b ? ` (design ${b.design})` : ""}`;
    pieces[k] = { ...p, design: d.id };
  }
  return pieces;
}
