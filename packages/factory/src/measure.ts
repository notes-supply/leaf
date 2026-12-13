/**
 * A lifted block run and measured (`lift.ts`): warmed, then counted until it comes round, or for long where it never does
 * (`run`), off the thread that serves, in Leaf's worker (`measureText`); and a block against one box of it (`runBlock`,
 * `runBox`).
 */
import { beat } from "./beat.ts";
import { paceOf } from "./boxes.ts";
import type { Dir } from "./build.ts";
import { keptPieces, packKept } from "./cells.ts";
import { DESIGN_BUDGET, DESIGN_SPAN_MOST, DESIGN_WARM, DESIGN_WINDOW } from "./content/machines.ts";
import { type Design, designRead, designStamp, type Edge, keptMeasured, type Measured, parsed } from "./designs.ts";
import { RULES } from "./kinds/list.ts";
import { BEAT, EVERYTHING, FILL, fill, left, lift, type Lifted, QUIET } from "./lift.ts";
import type { Piece } from "./pieces.ts";
import { pieceOf } from "./sizes.ts";
import { condition, STATES, TROUBLE } from "./status.ts";
import {
  ALL_ITEMS,
  BELT,
  BOX,
  CARRIES,
  isItem,
  type Item,
  ITEM_COUNT,
  LEAPFROG,
  NONE,
  RECIPE,
  type Recipe,
  recipesFor,
  SPAN_MOST,
  TIMES_MOST,
  TOP,
} from "./tables.ts";
import { step } from "./tick.ts";
import { at } from "./tiles.ts";
import { KIT, wireOf } from "./wire.ts";
import { type Counts, counts, held, take } from "./yard.ts";
/**
 * One tick of a lifted design: what each feeding crate let in and what came out into each emptied
 * crate are counted (where `ins` and `outs` are given), each feeding crate filled again as it runs low,
 * each emptied one emptied. On a tick its cells lose a bar, they do in the design, and not in its feeding
 * crates: what comes in from beside it is fed as it is asked for.
 */
function tick(
  l: Lifted,
  ins: Counts | null,
  outs: Counts | null,
  collected?: (row: number, item: Item, count: number) => void,
): void {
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
      collected?.(r, n, c);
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

/** How many ticks a lifted design runs between each word to whoever paces it (`measureDesign`): a worker resting as it goes. */
const PACED = 100;

/** A piece's states (`condition`) in which it is not making: short of something, full, or with nothing to do. */
const STALLS = new Set<string>(["idle", "waiting", "blocked", "starved", "unpowered", "cold", "shut"]);

/** The state a lifted design was in at a tick it was counted to, what it had taken in and given out by then, and a hash to find it by. */
interface Seen {
  readonly t: number;
  readonly hash: number;
  readonly state: Uint8Array;
  readonly ins: Counts;
  readonly outs: Counts;
}

/** 32 bits of a state, to find one alike by. */
function hashOf(b: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let k = 0; k < b.length; k++) h = Math.imul(h ^ (b[k] ?? 0), 0x01000193);
  return h >>> 0;
}

/** A count less another, thing by thing. */
const less = (a: Counts, b: Counts): Counts => a.map((v, n) => v - (b[n] ?? 0));

/** How many of a thing a lifted design may hold at most, on its carriers, under the ground and in its pieces, but its crates. */
function roomFor(l: Lifted, n: Item, makes: ReadonlyMap<number, Recipe>): number {
  const { y, ours } = l;
  let c = 0;
  for (let i = 0; i < y.kind.length; i++) if (CARRIES[y.kind[i] ?? NONE] === 1) c++;
  c += y.tunnels.size * SPAN_MOST;
  const h = y.holders;
  for (let r = 0; r < h.size; r++) {
    const t = h.tile[r] ?? -1;
    if (ours.has(t)) continue;
    const kind = y.kind[t] ?? NONE;
    const told = makes.get(t);
    // What it holds to work on, and its ways out: as many as it makes at once of what it is told to make, one else.
    const out = !told || told.out === n || told.also === n ? (TIMES_MOST[kind] ?? 1) + 1 : 1;
    c += KIT.mostHeld(y, t, n) + out;
  }
  return c;
}

/** What a design that came round measured; or, where it never did, what it did over the ticks counted and how it ran. */
type Ran =
  | { readonly span: number; readonly ins: Counts; readonly outs: Counts }
  | { readonly ticks: number; readonly ins: Counts; readonly outs: Counts; readonly stalled: ReadonlySet<number> };

/**
 * Runs a lifted design, warmed, then counted, comparing its whole state each beat (`BEAT`, the one rhythm its pieces
 * keep by the tick) with each it was in over the last `DESIGN_SPAN_MOST` ticks: where it comes round, what it did
 * since it was last so it does again and again, exactly. Where it never does in `DESIGN_BUDGET` piece-ticks (two hours
 * at least), what it did in all of them, and which of its told machines ever stood not making (`STALLS`). A thing
 * piling up inside with no way out fills what holds it long before: then it comes round, or runs on unevenly.
 */
function run(l: Lifted, units: number, makes: ReadonlyMap<number, Recipe>, pace?: () => void): Ran {
  const h = l.y.holders;
  for (const f of l.feeds) for (const n of f.things) fill(h, f.row, n, FILL);
  for (let t = 0; t < DESIGN_WARM; t++) {
    tick(l, null, null);
    if (t % PACED === 0) pace?.();
  }
  const most = Math.max(2 * DESIGN_SPAN_MOST, Math.floor(DESIGN_BUDGET / units / BEAT) * BEAT);
  const ins = counts();
  const outs = counts();
  const first = stateOf(l);
  const seen: Seen[] = [{ t: 0, hash: hashOf(first), state: first, ins: counts(), outs: counts() }];
  const stalled = new Set<number>();
  for (let t = 1; t <= most; t++) {
    tick(l, ins, outs);
    for (const i of makes.keys())
      if (!stalled.has(i) && STALLS.has(STATES[condition(l.y, i) % TROUBLE] ?? "idle")) stalled.add(i);
    if (t % PACED === 0) pace?.();
    if (t % BEAT !== 0) continue;
    const state = stateOf(l);
    const hash = hashOf(state);
    for (let k = seen.length - 1; k >= 0; k--) {
      const s = seen[k];
      if (s && s.hash === hash && alike(s.state, state))
        return { span: t - s.t, ins: less(ins, s.ins), outs: less(outs, s.outs) };
    }
    seen.push({ t, hash, state, ins: ins.slice(), outs: outs.slice() });
    // Only what was in the last `DESIGN_SPAN_MOST` ticks can be what it comes round to.
    while ((seen[0]?.t ?? t) < t + BEAT - DESIGN_SPAN_MOST) seen.shift();
  }
  return { ticks: most, ins, outs, stalled };
}

/** The words a design is refused with where, rounded, nothing would come out of it. */
export const UNEVEN = "It runs unevenly: feed its machines more";

/**
 * A lifted design measured under these rules, or why it cannot be. One that came round is measured over the span it
 * came round in, exactly. One that never does is measured an hour (`DESIGN_SPAN_MOST`) of what it did over all the
 * ticks it ran, each thing out rounded down and each thing in up, by as many as could have been put by or drawn on
 * inside it once in all of them: for a thing out whose every maker was told what to make and never stood, one batch
 * of each, as each made it at its clock's pace; for any other, all the design may hold of it (`roomFor`). By how
 * many an hour each thing out was rounded down it says as `cut`.
 */
function measured(
  l: Lifted,
  stamp: string,
  pieces: readonly Piece[],
  units: number,
  pace?: () => void,
): Measured | string {
  const draw = wireOf(l.y).demand;
  const makes = new Map<number, Recipe>();
  for (const p of pieces) {
    const r = p.recipe === undefined ? null : RECIPE[p.recipe];
    const i = at(l.y, p.x + 1, p.y + 1);
    if (r && i >= 0) makes.set(pieceOf(l.y, i), r);
  }
  const ran = run(l, units, makes, pace);
  if ("span" in ran) {
    // One that comes round within a window is said over the window, as every design was before spans (`SPANNED`).
    const k = DESIGN_WINDOW % ran.span === 0 ? DESIGN_WINDOW / ran.span : 1;
    return { stamp, span: ran.span * k, ins: ran.ins.map((v) => v * k), outs: ran.outs.map((v) => v * k), draw };
  }
  const hour = DESIGN_SPAN_MOST;
  const share = hour / ran.ticks;
  const ins = counts();
  const outs = counts();
  const cut = counts();
  for (const n of ALL_ITEMS) {
    const o = ran.outs[n] ?? 0;
    if (o > 0) {
      const by = [...makes].filter(([, r]) => r.out === n || r.also === n);
      // Only where every maker of it is told (no grower, no airworks) and none ever stood.
      const told = by.length > 0 && !hasUntold(l, makes, n) && by.every(([i]) => !ran.stalled.has(i));
      const once = told
        ? by.reduce((sum, [i]) => sum + (TIMES_MOST[l.y.kind[i] ?? NONE] ?? 1), 0)
        : roomFor(l, n, makes);
      outs[n] = Math.max(0, Math.floor((o - once) * share));
      cut[n] = Math.ceil(o * share - (outs[n] ?? 0));
    }
    const i = ran.ins[n] ?? 0;
    if (i > 0) ins[n] = Math.ceil((i + roomFor(l, n, makes)) * share);
  }
  if (ALL_ITEMS.every((n) => (outs[n] ?? 0) === 0)) return UNEVEN;
  return { stamp, span: hour, ins, outs, draw, cut };
}

/**
 * Whether a piece in a lifted design that works and is told nothing may make a thing: an airworks that makes it, or a
 * grower, an unpacker or a charger, whose makings are not recipes, any thing.
 */
function hasUntold(l: Lifted, makes: ReadonlyMap<number, Recipe>, n: Item): boolean {
  const { y, ours } = l;
  const h = y.holders;
  for (let r = 0; r < h.size; r++) {
    const t = h.tile[r] ?? -1;
    const kind = y.kind[t] ?? NONE;
    if (kind === LEAPFROG || ours.has(t) || makes.has(t) || !RULES[kind]?.work) continue;
    const recipes = recipesFor(EVERYTHING, kind);
    if (recipes.length === 0 || recipes.some((rec) => rec.out === n || rec.also === n)) return true;
  }
  return false;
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
  const lines = Array.from(pace.inEach, (each) => Math.max(1, Math.ceil(each / (pace.halves / 2) / TOP_CARRY)));
  const things: Item[][] = [];
  pace.ins.forEach((n, a) => {
    for (let k = 0; k < (lines[a] ?? 1); k++) if (isItem(n)) things.push([n]);
  });
  if (things.length > sides.length) return "It takes in more than a Factory's sides bring";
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

/**
 * A design measured, as Leaf's worker measures it (`measureText`): what it takes in and gives out each window,
 * stamped (`designStamp`), or why it cannot be measured. `pace` is told every so many ticks, so a worker may rest.
 */
export function measureDesign(d: Design, pace?: () => void): Measured | string {
  const l = lift(d.pieces, d.w, d.h, d.edges);
  return typeof l === "string" ? l : measured(l, designStamp(d), d.pieces, d.pieces.length + d.edges.length, pace);
}

/** A design as Leaf's worker is handed it (`keptDesign`, as text) measured (`measureDesign`): as text, what it measured or why not. */
export function measureText(text: string, pace?: () => void): string {
  const d = designRead(parsed(text));
  if (!d) return JSON.stringify({ why: "That is not a design" });
  const made = measureDesign(d, pace);
  return JSON.stringify(typeof made === "string" ? { why: made } : keptMeasured(made));
}

export { tick as tickInterior };
