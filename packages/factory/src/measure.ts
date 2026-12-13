/**
 * A lifted block run and measured (`lift.ts`): warmed, then counted a window at a time until it settles (`run`), off
 * the thread that serves, in Leaf's worker (`measureText`); and a block against one box of it (`runBlock`, `runBox`).
 */
import { beat } from "./beat.ts";
import { paceOf } from "./boxes.ts";
import type { Dir } from "./build.ts";
import { keptPieces, packKept } from "./cells.ts";
import { DESIGN_WARM, DESIGN_WINDOW, DESIGN_WINDOWS_MOST } from "./content/machines.ts";
import { type Design, designRead, designStamp, type Edge, keptMeasured, type Measured, parsed } from "./designs.ts";
import { BEAT, EVERYTHING, FILL, fill, left, lift, type Lifted, QUIET } from "./lift.ts";
import type { Piece } from "./pieces.ts";
import {
  ALL_ITEMS,
  BELT,
  BOX,
  CARRIES,
  isItem,
  type Item,
  ITEM_COUNT,
  ITEM_INFO,
  NONE,
  SPAN_MOST,
  TOP,
} from "./tables.ts";
import { step } from "./tick.ts";
import { wireOf } from "./wire.ts";
import { type Counts, counts, held, take } from "./yard.ts";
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

/** How many ticks a lifted design runs between each word to whoever paces it (`measureDesign`): a worker resting as it goes. */
const PACED = 100;

/**
 * Runs a lifted design, warmed, then counted a window at a time until it settles: until the window
 * just counted left it as the one before did, so that every window after runs alike, and what it took
 * in and gave out in that window it does in every one. Says, where it does not settle in
 * `DESIGN_WINDOWS_MOST` windows, what piles up in it most, or none where nothing does but it never runs alike.
 */
function run(l: Lifted, pace?: () => void): { ins: Counts; outs: Counts } | { piles: Item | null } {
  const h = l.y.holders;
  for (const f of l.feeds) for (const n of f.things) fill(h, f.row, n, FILL);
  for (let t = 0; t < DESIGN_WARM; t++) {
    tick(l, null, null);
    if (t % PACED === 0) pace?.();
  }
  const first = holdings(l);
  let state = stateOf(l);
  for (let w = 0; w < DESIGN_WINDOWS_MOST; w++) {
    const ins = counts();
    const outs = counts();
    for (let t = 0; t < DESIGN_WINDOW; t++) {
      tick(l, ins, outs);
      if (t % PACED === 0) pace?.();
    }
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

/** A lifted design measured under these rules, or why it cannot be: what piles up in it, or that it never runs alike. */
function measured(l: Lifted, stamp: string, pace?: () => void): Measured | string {
  const draw = wireOf(l.y).demand;
  const ran = run(l, pace);
  if ("ins" in ran) return { stamp, ins: ran.ins, outs: ran.outs, draw };
  const thing = ran.piles === null ? null : ITEM_INFO[ran.piles]?.name;
  return thing ? `${thing} piles up inside it with no way out` : "It never settles: no two 12 minutes of it run alike";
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
  return typeof l === "string" ? l : measured(l, designStamp(d), pace);
}

/** A design as Leaf's worker is handed it (`keptDesign`, as text) measured (`measureDesign`): as text, what it measured or why not. */
export function measureText(text: string, pace?: () => void): string {
  const d = designRead(parsed(text));
  if (!d) return JSON.stringify({ why: "That is not a design" });
  const made = measureDesign(d, pace);
  return JSON.stringify(typeof made === "string" ? { why: made } : keptMeasured(made));
}
