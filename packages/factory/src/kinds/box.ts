/**
 * The box, 3 by 3 tiles: one of its player's designs (`designs.ts`) done in one piece, ticking no inside
 * (`boxes.ts` says how it keeps to its design's span). It takes the things its design took in on the
 * nine tile-sides of its back and sides, holding up to a minute's worth of each, and gives each thing
 * its design gave out by its own way out of its front: the middle for one, the ends for two, all three
 * for three. It holds up to a minute's worth of each it has made, and goes on no further while one is
 * full or a thing it takes is short. It has one grade, so a clock, which it runs below 100% at most
 * (`clocks.ts`); it draws its design's draw on the clock's curve.
 */
import type { Lay } from "../build.ts";
import type { KeptPiece } from "../cells.ts";
import { DESIGN_SPAN_MOST } from "../content/machines.ts";
import type { Design } from "../designs.ts";
import type { Kept, Piece } from "../pieces.ts";
import type { Item } from "../tables.ts";
import type { BoxRun, Counts, Holders, Pace, Wire, Yard } from "../yard.ts";
import { keep, stockOnto } from "./holder.ts";
import { kind, type Unchecked, type Words } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { front, machinePorts } from "./ports.ts";
import { as, holding, many, NO_POWER } from "./say.ts";

/** The most it hands out of one way a tick onto a line, as any holder of more than one tile (`big.ts`). */
const SENDS_MOST = 8;

/** The place among what a box takes in of the thing `n`, or -1. */
function inAt(p: Pace, n: number): number {
  for (let a = 0; a < p.ins.length; a++) if (p.ins[a] === n) return a;
  return -1;
}

/** How many of `each` a span of `w` half-ticks falls due in its half-tick from `t` to `t + 1`: floor((t + 1) × each / w) less floor(t × each / w). */
const due = (each: number, t: number, w: number): number =>
  Math.floor(((t + 1) * each) / w) - Math.floor((t * each) / w);

/**
 * Goes on one half-tick from `t`, where it holds every thing falling due in it and has room for every
 * thing it makes in it: takes them, and counts what it made. Says whether it went on.
 */
function goes(k: Kit, h: Holders, r: number, run: BoxRun, p: Pace, t: number): boolean {
  if (!may(k, h, r, run, p, t)) return false;
  for (let a = 0; a < p.ins.length; a++) {
    const d = due(p.inEach[a] ?? 0, t, p.halves);
    if (d > 0) k.take(h, r, p.ins[a] ?? 0, d);
  }
  for (let a = 0; a < p.outs.length; a++) run.made[a] = (run.made[a] ?? 0) + due(p.outEach[a] ?? 0, t, p.halves);
  return true;
}

/** Whether it may go on one half-tick from `t`: it holds every thing falling due in it, and has room for every thing it makes in it. */
function may(k: Kit, h: Holders, r: number, run: BoxRun, p: Pace, t: number): boolean {
  for (let a = 0; a < p.ins.length; a++)
    if (k.held(h, r, p.ins[a] ?? 0) < due(p.inEach[a] ?? 0, t, p.halves)) return false;
  for (let a = 0; a < p.outs.length; a++)
    if ((run.made[a] ?? 0) + due(p.outEach[a] ?? 0, t, p.halves) > (p.outMost[a] ?? 0)) return false;
  return true;
}

/**
 * Its work this tick: as many half-ticks of its span as it earned (`speed`), each while it may go on.
 * Says whether its work went on: that it went on at all, or with nothing earned yet (a clock below 50%),
 * that it may, so that what it earns is carried (`tick.ts`'s `clocked`).
 */
function work(k: Kit, y: Yard, i: number, r: number, speed: number, wire: Wire): boolean {
  const run = y.boxes.get(i);
  const p = run?.pace;
  if (!run || !p) return false;
  const h = y.holders;
  // Where its design was measured again over another span, it goes on in the new one from where it is.
  let t = (h.work[r] ?? 0) % p.halves;
  if (speed === 0) return may(k, h, r, run, p, t);
  let went = false;
  for (let s = 0; s < speed && goes(k, h, r, run, p, t); s++) {
    t = t + 1 === p.halves ? 0 : t + 1;
    went = true;
  }
  h.work[r] = t;
  if (went) k.roomBeside(y, i, wire.waiting);
  return went;
}

/** It hands what it has made of each thing by that thing's way out: as many as the line there takes, up to `SENDS_MOST`, or one. */
function hands(k: Kit, y: Yard, i: number, wire: Wire): void {
  const run = y.boxes.get(i);
  const p = run?.pace;
  if (!run || !p) return;
  for (let a = 0; a < p.outs.length; a++) {
    const port = p.ports[a] ?? 0;
    const sends = k.carries(y.kind[k.portTo(y, i, port)] ?? k.NONE) ? SENDS_MOST : 1;
    for (let sent = 0; sent < sends && (run.made[a] ?? 0) >= 1; sent++) {
      if (!k.sendMade(y, i, port, p.outs[a] ?? 0, wire)) break;
      run.made[a] = (run.made[a] ?? 0) - 1;
    }
  }
}

/** Whether it has made something for the tile `to`: by the way out to it. */
function ready(k: Kit, y: Yard, i: number, to: number): boolean {
  const run = y.boxes.get(i);
  const p = run?.pace;
  if (!run || !p) return false;
  for (let a = 0; a < p.outs.length; a++)
    if ((run.made[a] ?? 0) >= 1 && k.portTo(y, i, p.ports[a] ?? 0) === to) return true;
  return false;
}

/** Whether it takes the thing `n`: one its design took in. */
function wants(_k: Kit, y: Yard, i: number, n: number): boolean {
  const p = y.boxes.get(i)?.pace;
  return p !== null && p !== undefined && inAt(p, n) >= 0;
}

/** How many of the thing `n` it takes in at most: a minute's worth of what its design took in; none of anything else. */
function takesUpTo(y: Yard, i: number, n: number): number {
  const p = y.boxes.get(i)?.pace;
  const a = p ? inAt(p, n) : -1;
  return p && a >= 0 ? (p.inMost[a] ?? 0) : 0;
}

/** Whether it has room for the thing `n`: while it holds fewer than it takes in at most. */
const room = (k: Kit, y: Yard, i: number, n: number): boolean =>
  k.held(y.holders, k.holderOf(y, i), n) < takesUpTo(y, i, n);

/**
 * How many of a thing a kept box is put back holding: all it held, whatever it was. A beat may turn a
 * charged cell it took into a cell of fewer bars, past what it takes in of that, and a box read back is
 * the box kept (`parity.test.ts`).
 */
const most = (): number => STOCK_MOST;
/** The most of one thing a holder's row counts. */
const STOCK_MOST = 65_535;

function condition(k: Kit, y: Yard, i: number, lit: boolean): number {
  if (!lit) return as("unpowered", true);
  const run = y.boxes.get(i);
  const p = run?.pace;
  if (!run || !p) return as("idle");
  for (let a = 0; a < p.outs.length; a++) if ((run.made[a] ?? 0) >= (p.outMost[a] ?? 0)) return as("blocked", true);
  const h = y.holders;
  const r = k.holderOf(y, i);
  for (let a = 0; a < p.ins.length; a++) if (k.held(h, r, p.ins[a] ?? 0) === 0) return as("waiting");
  return as("working");
}

function words(k: Kit, y: Yard, i: number, state: string): Words {
  if (state === "unpowered") return { line: NO_POWER };
  const run = y.boxes.get(i);
  const p = run?.pace;
  if (!run || !p) return { line: "Its player keeps no such design." };
  const r = k.holderOf(y, i);
  const held = (y.holders.count[r] ?? 0) > 0 ? ` Holds ${holding(k, y, r)}.` : "";
  const missing = Array.from(p.ins).filter((n): n is Item => k.isItem(n) && k.held(y.holders, r, n) === 0);
  if (state === "blocked") {
    const stuck = Array.from(p.outs).find(
      (n, a): n is Item => k.isItem(n) && (run.made[a] ?? 0) >= (p.outMost[a] ?? 0),
    );
    return {
      line: `Full of ${stuck === undefined ? "what it makes" : many(k, stuck)}: nothing takes it.`,
      ...(stuck === undefined ? {} : { stuck }),
    };
  }
  if (state === "waiting") return { line: `Waiting for ${missing.map((n) => many(k, n)).join(", ")}.${held}`, missing };
  return { line: `Does design ${run.design}.${held}` };
}

/** What it adds a minute: its design's counts in and out, a span's to a minute's, at its clock. */
function flow(k: Kit, y: Yard, i: number, made: Counts, needed: Counts): void {
  const p = y.boxes.get(i)?.pace;
  if (!p) return;
  const c = k.clockAt(y.holders, k.holderOf(y, i));
  const per = (k.MINUTE / (p.halves / 2)) * (c ? c.n / c.d : 1);
  p.outs.forEach((n, a) => (made[n] = (made[n] ?? 0) + (p.outEach[a] ?? 0) * per));
  p.ins.forEach((n, a) => (needed[n] = (needed[n] ?? 0) + (p.inEach[a] ?? 0) * per));
}

/** Slots belong to the machines standing in the yard. A design may keep a slower clock. */
export const boosted = (p: Piece): boolean => !!p.clock && p.clock.n > p.clock.d;

/** A design kept before the clock limit still runs where it stood, but cannot give its boost to another Factory. */
export function boxWhy(d: Design): string | null {
  if (d.made.stamp === "") return "Its design is still being measured";
  if (d.made.why !== undefined) return d.made.why;
  return d.pieces.some(boosted) ? "Step inside and save a copy at 100% before placing another Modular Machine" : null;
}

/** Why it cannot be set down: it does one of its player's designs, by its number. */
function refusal(_k: Kit, y: Yard, _i: number, _d: number, lay: Lay): string | null {
  if (lay.design === undefined) return "Choose a design for the Modular Machine";
  const d = (y.home ?? y).designs.find((o) => o.id === lay.design);
  if (!d) return "There is no such design";
  // Saved and not yet measured (`designs.ts`'s `isMeasuring`), or measured to nothing: no box is set down to do it,
  // but one standing is read back as it stood.
  if (lay.kept === true) return null;
  return boxWhy(d);
}

/** Set down, it does the design it was set down with, and has made nothing yet. */
function laid(k: Kit, y: Yard, i: number, lay: Lay): void {
  if (lay.design !== undefined) y.boxes.set(i, k.boxRun(y, lay.design));
}

/** A kept box: its design, what it held, how far through its span it was, and what it had made waiting. */
function onto(k: Kit, y: Yard, i: number, r: number, o: KeptPiece): void {
  const id = k.whole(o.design, 1e9);
  if (id !== null) y.boxes.set(i, k.boxRun(y, id, o.made));
  stockOnto(k, y, i, r, o, 1e6);
  y.holders.work[r] = k.whole(o.work, 2 * DESIGN_SPAN_MOST - 1) ?? 0;
}

/** What a box keeps in a copy: the design it does. */
function keeps(k: Kit, _kind: number, v: Unchecked): Kept {
  const id = k.whole(v.design, 1e9);
  return id === null || id === 0 ? {} : { design: id };
}

export const box = kind({
  name: "box",
  info: {
    name: "Modular Machine",
    cost: 0,
    draw: 0,
    gives: 0,
    what: "Does one of your designs in 3 by 3 tiles: takes in and gives out what its block did, evenly. It costs what its design's pieces cost. Its clock may slow it, never speed it.",
  },
  graded: true,
  holds: true,
  size: [3, 3],
  ports: machinePorts(3, 3, [
    { at: front(3, 0), sends: "out" },
    { at: front(3, 1), sends: "out" },
    { at: front(3, 2), sends: "out" },
  ]),
  rules: {
    next: (k, y, i) => k.portTo(y, i, 1),
    wants,
    room,
    give: keep,
    hands,
    ready,
    work,
    condition,
    words,
    flow,
    refusal,
    laid,
    over: () => "A Modular Machine stands here",
    most,
    onto,
    keeps,
  },
});
