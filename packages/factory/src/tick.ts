import { beat, beats } from "./beat.ts";
import { BURNS, type Burns } from "./burns.ts";
/**
 * Moving the yard on by one tick. Ten ticks are a second.
 *
 * A tick has three parts. Power: what burns for power burns (a boiler), and what there is is set
 * against what is drawn. Work: things on belts move along their tile, and every piece that works does
 * its work (a gatherer gathers, a machine makes, a Study studies). Handing on: every tile hands on
 * what it has finished with, each after the tile it hands to (`wire.ts`), so a full belt moves as one.
 * Then, on the beat, every 600 ticks in a yard that knows the charger, every charged cell loses a bar
 * (`beat.ts`). A player with outposts has each of their
 * yards do all of that in turn, on one clock (`step`).
 * Each step of a piece is its kind's (`kinds/`): this runs down the plumbing's lists and asks each
 * piece's kind for its step, and names no kind.
 *
 * Every number is whole. Work is counted in half-ticks: a machine at grade 1 does 2 a tick, at grade
 * 2 3 and at grade 3 4, a gatherer at grade 4 5 (`PACE`), and a recipe of 12 ticks wants 24. A line
 * carries in twenty-fourths of a tile (`CARRY`). Power is counted in thousandths. A piece with a clock
 * runs apart from the rest, after them (`clocks.ts`). When the yard is short of power the machines work on only some
 * ticks: each tick the power there is goes into a store (`charge`), and when the store holds all
 * that is drawn it is spent and every gatherer and machine works that tick. So with 3 power of every
 * 4 drawn they work 3 ticks in 4, exactly, and nothing is lost over time; a clocked piece's share of
 * the ticks it works multiplies that. A yard with power enough works every tick and keeps nothing in
 * the store.
 *
 * A machine makes, and takes parts in for, only the recipes the plumbing says it may (`Wire.recipes`,
 * asked of `locked` when the plumbing is worked out).
 *
 * A tile that could not hand on what it holds because the tile it hands to has no room waits
 * (`Wire.waiting`), and handing on passes it over: tried again, it would be refused again, and
 * nothing would change. It waits until a tile beside it may have room (`roomBeside`): something
 * handed on from it, taken from what it holds, or given to it, for a thing given to a machine may
 * narrow the recipes it keeps parts for and so make room for more of another part. A tunnel's
 * way-in mouth waits while it is full under the ground behind a far mouth with no room, until that
 * far mouth hands on. Nothing else in a tick changes what a waiting tile holds or
 * whether the tiles it hands to have room but a goal finished in it, which may let a crate hold more:
 * that lets the plumbing go (`changed`), and every waiting tile with it, at once, so no tile later in
 * the tick is passed over. A change from outside the tick works the plumbing out again, or is a
 * command, and either forgets every waiting tile. A thing refused by a tile whose ways in take turns,
 * or by a fast one more than one thing hands into, does not wait (`waitsOn`): there the refusal is
 * itself part of the tick. So a tile passed over does nothing a step would, and a yard read back, which
 * knows of no tile that waits, runs on as the one kept (`parity.test.ts`).
 *
 * This is the hot path: it loops over the plumbing's lists, which hold only tiles where something
 * stands, and makes no arrays, objects, closures or strings (but for the rare order filled). A kind's
 * step is looked up in a table by the kind's number, one call for each piece that has a step.
 */
import { queueOn } from "./clearing.ts";
import { landedNow } from "./designs.ts";
import { heatOn } from "./heat.ts";
import { handOut } from "./kinds/holder.ts";
import { carryOn } from "./kinds/line.ts";
import { RULES } from "./kinds/list.ts";
import { begin, finish, work as make } from "./kinds/maker.ts";
import { moveCarts } from "./routes.ts";
import { ITEM_COUNT, NONE, PACE, RECIPE, SPANS, SPLITTER, TIMES_MOST, timesOf } from "./tables.ts";
import {
  catchUp,
  type Delivery,
  drain,
  MERGING,
  stepJunction,
  stepSegment,
  stepSegmentPlain,
  stepTunnel,
  stepTunnelPlain,
} from "./transport.ts";
import { deliveryOf, KIT, rewire, roomAt, sendOut } from "./wire.ts";
import { holderOf, type Holders, take, type Wire, type Yard } from "./yard.ts";

/**
 * Each kind's steps, by its number: in work and in handing on. A step many kinds share (a
 * belt's, a machine's) is called by its own name where a kind has it, not through the table: one
 * call site for a dozen kinds' steps costs the tick more than the steps.
 */
const WORK = RULES.map((r) => r.work);
const HANDS = RULES.map((r) => r.hands);

/**
 * Moves the player's state on by one tick: the clock, then the home, then each outpost in the order
 * it was taken (`outposts.ts`), each its own power, work and handing on, so a state of several yards
 * is the same whoever runs it. A state of one yard runs as it always has. Given the home.
 */
export function step(y: Yard): void {
  const wire = y.wire ?? rewire(y);
  const waiting = waitingOf(y, wire);
  y.tick++;
  // A design's measure landing at this tick (`designs.ts`), before anything runs on it.
  if (y.landing.length > 0 && (y.landing[0]?.at ?? Infinity) <= y.tick) landedNow(y);
  run(y, wire, waiting);
  const { outposts } = y;
  for (let k = 0; k < outposts.length; k++) {
    const o = outposts[k];
    if (!o) continue;
    const ours = o.wire ?? rewire(o);
    run(o, ours, waitingOf(o, ours));
  }
  // The routes' carts, once every yard has had its tick (`routes.ts`).
  if (y.routes.length > 0) moveCarts(y);
}

/** One yard's part of a tick, at the tick its clock now says. */
function run(y: Yard, wire: Wire, waiting: Uint8Array): void {
  const works = power(y, wire, waiting);
  if (works) {
    working(y, wire);
    if (wire.paced.clocked.length > 0) clocked(y, wire);
  }
  handOn(y, wire, waiting);
  if (beats(y)) beat(y, wire);
  // A queued clearing with all it wants is handed over, and the next lined up begun (`clearing.ts`).
  if (y.clearing !== null && (y.clearing.queued === true || y.clearQueue.length > 0)) queueOn(y);
}

/**
 * Power: what burns for power burns what it holds, as its kind says it burns (`KindDef.burns`): once
 * the last piece has burned out it takes another (`takeFuel`), and gives its power each tick one
 * burns. What there is is set against what is drawn. Says whether the pieces that work work this tick.
 */
function power(y: Yard, wire: Wire, waiting: Uint8Array): boolean {
  let supply = wire.steady;
  const h = y.holders;
  const burners = wire.paced.burners;
  for (let b = 0; b < burners.length; b++) {
    const i = burners[b] ?? 0;
    const burns = BURNS[y.kind[i] ?? NONE];
    if (!burns) continue;
    const r = holderOf(y, i);
    if ((h.fuel[r] ?? 0) <= 0) takeFuel(y, i, r, burns, waiting);
    if ((h.fuel[r] ?? 0) > 0) {
      h.fuel[r] = (h.fuel[r] ?? 1) - 1;
      supply += burns.gives;
    }
  }
  if (wire.paced.fired.length > 0) supply += fire(y, wire, waiting);
  if (wire.heat.reactors.length > 0 || wire.heat.generators.length > 0) supply += heatOn(y, wire.heat, waiting);
  y.supply = supply;
  const demand = wire.demand;
  const store = y.charge + supply;
  const works = store >= demand;
  y.charge = supply >= demand ? 0 : works ? store - demand : store;
  return works;
}

/**
 * A burner with nothing burning takes a piece of the first of its fuels it holds, if it holds any: it
 * burns for that fuel's ticks, and one with more than one fuel notes which it burns (`Holders.making`), for its words:
 * none for its first, so a boiler on deadfall keeps what it kept before it took coal too.
 */
function takeFuel(y: Yard, i: number, r: number, burns: Burns, waiting: Uint8Array): void {
  const h = y.holders;
  const { fuels } = burns;
  for (let f = 0; f < fuels.length; f++) {
    const fuel = fuels[f];
    if (!fuel || (h.stock[r * ITEM_COUNT + fuel.fuel] ?? 0) === 0) continue;
    take(h, r, fuel.fuel);
    h.fuel[r] = fuel.ticks;
    if (fuels.length > 1) h.making[r] = f === 0 ? NONE : fuel.fuel;
    roomAt(y, i, waiting);
    return;
  }
}

/**
 * What the burners with a clock give (`Paced.fired`): one burns a share of a tick's fuel a tick, its
 * clock's, in units of `1/den` of a tick: what it has left is its whole ticks (`Holders.fuel`) less
 * what it has burned of the last (`Holders.carry`). It takes another piece of fuel when that does not
 * cover a tick's share, and burns a tick's share, giving its power times its clock (`Paced.gives`),
 * only when it has it: so the fuel burned is never less than the power given. Each says whether it
 * gave (`Paced.gave`), for the power book.
 */
function fire(y: Yard, wire: Wire, waiting: Uint8Array): number {
  const h = y.holders;
  const { fired, gives, gave } = wire.paced;
  let supply = 0;
  for (let b = 0; b < fired.length; b++) {
    const i = fired[b] ?? 0;
    const burns = BURNS[y.kind[i] ?? NONE];
    const r = holderOf(y, i);
    const n = h.num[r] ?? 0;
    const d = h.den[r] ?? 1;
    let left = (h.fuel[r] ?? 0) * d - (h.carry[r] ?? 0);
    if (left < n && burns && addFuel(y, i, r, burns, waiting)) left = (h.fuel[r] ?? 0) * d - (h.carry[r] ?? 0);
    gave[b] = left >= n ? 1 : 0;
    if (left < n) continue;
    supply += gives[b] ?? 0;
    left -= n;
    const ticks = Math.ceil(left / d);
    h.fuel[r] = ticks;
    h.carry[r] = ticks * d - left;
  }
  return supply;
}

/** A clocked burner takes a piece of the first of its fuels it holds onto what it has left, as `takeFuel` does: says whether it took one. */
function addFuel(y: Yard, i: number, r: number, burns: Burns, waiting: Uint8Array): boolean {
  const h = y.holders;
  const { fuels } = burns;
  for (let f = 0; f < fuels.length; f++) {
    const fuel = fuels[f];
    if (!fuel || (h.stock[r * ITEM_COUNT + fuel.fuel] ?? 0) === 0) continue;
    take(h, r, fuel.fuel);
    h.fuel[r] = (h.fuel[r] ?? 0) + fuel.ticks;
    if (fuels.length > 1) h.making[r] = f === 0 ? NONE : fuel.fuel;
    roomAt(y, i, waiting);
    return true;
  }
  return false;
}

/** Whether a piece holds as many finished things as it may, so does no work: one, or one for each machine it stands in for (`Holders.more`). */
const full = (h: Holders, r: number, k: number): boolean =>
  h.out[r] !== NONE && (h.more[r] ?? 0) + 1 >= (TIMES_MOST[k] ?? 1);

/** The work a clocked row earns this tick, at `per` a tick unclocked: the whole units of it, the rest carried. */
function earn(h: Holders, r: number, per: number): number {
  const d = h.den[r] ?? 1;
  const all = per * (h.num[r] ?? 0) + (h.carry[r] ?? 0);
  const whole = Math.floor(all / d);
  h.carry[r] = all - whole * d;
  return whole;
}

/** The most steps a clocked machine that holds several finished things takes in a tick: each is at most an unclocked tick's work, and 250% is two and a half. */
const STEPS = 3;

/**
 * The pieces with a clock do their work, after the rest, in the plumbing's order (`Paced.clocked`):
 * each earns its unclocked tick's work times its clock (`earn`), but one holding as many finished
 * things as it may, which does nothing, as in `working`, and one with nothing to work on, which earns
 * nothing (its step says so, given what it earned). A machine works in units of its recipe's work
 * (`clockedMaker`); any other does what it earned in one call of its kind's step, which finishes at
 * most one thing and keeps what is past it in its work for the next: none earns more than one thing's
 * work a tick, even at 250% at its highest grade (`clocks.test.ts`), so what it keeps stays under one.
 */
function clocked(y: Yard, wire: Wire): void {
  const workers = wire.paced.clocked;
  const h = y.holders;
  for (let c = 0; c < workers.length; c++) {
    const i = workers[c] ?? 0;
    const r = holderOf(y, i);
    const k = y.kind[i] ?? NONE;
    if (full(h, r, k)) continue;
    const speed = PACE[y.grade[i] ?? 0] ?? 0;
    const work = WORK[k];
    if (work === make) clockedMaker(y, wire, i, r, k, speed);
    else {
      // Earned only if it works: one with nothing to work on (a mix with none of its thing) earns nothing.
      const d = h.den[r] ?? 1;
      const all = speed * (h.num[r] ?? 0) + (h.carry[r] ?? 0);
      const whole = Math.floor(all / d);
      if (work?.(KIT, y, i, r, whole, wire)) h.carry[r] = all - whole * d;
    }
  }
}

/**
 * A clocked machine's work: it earns in its recipe's own units (half-ticks times the machines it
 * stands in for, `timesOf`), so the carry is exact for an assembler too. One that holds a single
 * finished thing adds it all and finishes at most one; one that holds several (an assembler) works in
 * steps of an unclocked tick's work, at most `STEPS`, each finishing at most one, and before each
 * after the first asks again that it has room for what it makes and the parts to begin the next,
 * and that the next is a recipe of the same pace. What a step stopped would have done is not carried.
 */
function clockedMaker(y: Yard, wire: Wire, i: number, r: number, k: number, speed: number): void {
  const h = y.holders;
  if (h.making[r] === NONE && (h.idle[r] === 1 || !begin(KIT, y, i, r, wire))) return;
  const rec = RECIPE[h.making[r] ?? NONE];
  if (!rec) return;
  const times = timesOf(k, rec);
  const tickWork = speed * times;
  let left = earn(h, r, tickWork);
  const most = (TIMES_MOST[k] ?? 1) > 1 ? tickWork : left;
  for (let s = 0; left > 0 && s < STEPS; s++) {
    if (s > 0 && (full(h, r, k) || (h.making[r] === NONE && (h.idle[r] === 1 || !begin(KIT, y, i, r, wire))))) return;
    const now = RECIPE[h.making[r] ?? NONE];
    if (!now || timesOf(k, now) !== times) return;
    const w = Math.min(left, most);
    left -= w;
    h.work[r] = (h.work[r] ?? 0) + w;
    if ((h.work[r] ?? 0) >= now.work) finish(KIT, y, i, r, now, wire);
  }
}

/** Fast-path maker step: advances mid-craft progress inline and skips idle machines. */
function stepFastMaker(y: Yard, wire: Wire, i: number, r: number, k: number, speed: number): void {
  const h = y.holders;
  const m = h.making[r] ?? NONE;
  if (m === NONE) {
    if (h.idle[r] !== 1) make(KIT, y, i, r, speed, wire);
    return;
  }
  const rec = RECIPE[m];
  if (!rec) return;
  const next = (h.work[r] ?? 0) + speed * timesOf(k, rec);
  if (next < rec.work) {
    h.work[r] = next;
    return;
  }
  make(KIT, y, i, r, speed, wire);
}

/**
 * Every piece that works does its work, at its own grade's pace, in the plumbing's order: but one
 * holding as many finished things as it may (one, or for a machine that stands in for several, one for
 * each: `Holders.more`).
 */
function working(y: Yard, wire: Wire): void {
  const workers = wire.paced.plain;
  const h = y.holders;
  const out = h.out;
  const more = h.more;
  const kinds = y.kind;
  const grades = y.grade;
  for (let c = 0; c < workers.length; c++) {
    const i = workers[c] ?? 0;
    const r = holderOf(y, i);
    const k = kinds[i] ?? NONE;
    if (out[r] !== NONE && (more[r] ?? 0) + 1 >= (TIMES_MOST[k] ?? 1)) continue;
    const speed = PACE[grades[i] ?? 0] ?? 0;
    const work = WORK[k];
    if (work === make) stepFastMaker(y, wire, i, r, k, speed);
    else work?.(KIT, y, i, r, speed, wire);
  }
}

/** Dispatches a single non-segment tile in `handOn` without extra trampoline indirection. */
function stepOrderTile(y: Yard, wire: Wire, waiting: Uint8Array, i: number, del: Delivery): void {
  const k = y.kind[i] ?? NONE;
  if (SPANS[k] === 1 && (y.span[i] ?? 0) < 0) {
    stepTunnel(y, i, wire, waiting, del);
    return;
  }
  const hands = HANDS[k];
  if (hands === carryOn || k === SPLITTER) stepJunction(y, i, wire, del);
  else if (hands === handOut) {
    const r = holderOf(y, i);
    if (r >= 0 && y.holders.out[r] !== NONE) sendOut(y, i, r, wire);
  } else hands?.(KIT, y, i, wire);
}

/**
 * `stepOrderTile` where nothing merges fast: a tunnel steps by `transport/plain.ts`. A copy, not a
 * flag, so that it stays small enough to be folded into `handOn`'s loop, as `stepOrderTile` is.
 */
function stepPlainTile(y: Yard, wire: Wire, waiting: Uint8Array, i: number, del: Delivery): void {
  const k = y.kind[i] ?? NONE;
  if (SPANS[k] === 1 && (y.span[i] ?? 0) < 0) {
    stepTunnelPlain(y, i, wire, waiting, del);
    return;
  }
  const hands = HANDS[k];
  if (hands === carryOn || k === SPLITTER) stepJunction(y, i, wire, del);
  else if (hands === handOut) {
    const r = holderOf(y, i);
    if (r >= 0 && y.holders.out[r] !== NONE) sendOut(y, i, r, wire);
  } else hands?.(KIT, y, i, wire);
}

/** After a fast carrier more than one thing hands into steps, those of one tile behind it step (`drain`): a belt's, at its tail. */
function drainAt(y: Yard, wire: Wire, node: number, i: number, del: Delivery): void {
  drain(y, node < wire.segCount ? (wire.segTiles[wire.segStart[node] ?? 0] ?? i) : i, wire, del);
}

/**
 * `handOn`'s steps where a fast carrier more than one thing hands into stands: the carriers of one
 * tile behind each such step right after it (`drainAt`), and the fast ones catch up at the end.
 */
function stepMerging(y: Yard, wire: Wire, waiting: Uint8Array, del: Delivery): void {
  const { order, nodeOf, segCount, waysIn } = wire;
  for (let o = 0; o < order.length; o++) {
    const i = order[o] ?? 0;
    if (waiting[i] === 1) continue;
    const node = nodeOf[i] ?? -1;
    if (node >= 0 && node < segCount) stepSegment(y, node, wire, waiting, del);
    else stepOrderTile(y, wire, waiting, i, del);
    if (node >= 0 && ((waysIn[node] ?? 0) & MERGING) !== 0) drainAt(y, wire, node, i, del);
  }
  if (wire.fast.length > 0) catchUp(y, wire, del);
}

/**
 * Every tile hands on what it has finished with, each after the tiles it hands to: belt segments
 * advance as 1D transport lines (`stepSegment`), tunnels as unified underground chains (`stepTunnel`),
 * and junctions/holders directly without extra trampolines; where nothing merges fast, belts and
 * tunnels by `transport/plain.ts`'s steps, which make no check that only a merge needs. Fast
 * (`v > ACROSS`) carriers of one tile then send again what they were refused and take in what waits,
 * downstream first (`catchUp`).
 */
function handOn(y: Yard, wire: Wire, waiting: Uint8Array): void {
  wire.phase = (wire.phase + 1) & 255;
  if (wire.phase === 0) {
    wire.nodeStepped.fill(0);
    wire.nodePulled.fill(0);
    // The stamps of what came in and what is owed this tick, as `nodeStepped`'s (`transport/arrival.ts`).
    wire.nodeIn.fill(0);
    wire.nodeOwed.fill(0);
    wire.nodeHeld.fill(0);
    wire.phase = 1;
  }
  const del = deliveryOf(wire);
  const order = wire.order;
  const nodeOf = wire.nodeOf;
  const segCount = wire.segCount;
  const hasNodes = nodeOf.length > 0;
  if (wire.waysIn.length !== 0) {
    stepMerging(y, wire, waiting, del);
    return;
  }
  for (let o = 0; o < order.length; o++) {
    const i = order[o] ?? 0;
    if (waiting[i] === 1) continue;
    const node = hasNodes ? (nodeOf[i] ?? -1) : -1;
    if (node >= 0 && node < segCount) stepSegmentPlain(y, node, wire, waiting, del);
    else stepPlainTile(y, wire, waiting, i, del);
  }
  if (wire.fast.length > 0) catchUp(y, wire, del);
}

// ---------- waiting ----------

/** The tiles that wait: none, if a command has changed the yard since they were last forgotten. */
function waitingOf(y: Yard, wire: Wire): Uint8Array {
  if (wire.waitingFrom !== y.rev) {
    wire.waiting.fill(0);
    wire.waitingFrom = y.rev;
  }
  return wire.waiting;
}
