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
 * An empty carrier has the same room every tick until a thing comes in. It still opens in
 * order. Where a fast merge can pull from its neighbours, every carrier steps in full.
 *
 * This is the hot path: it loops over the plumbing's lists, which hold only tiles where something
 * stands, and makes no arrays, objects, closures or strings (but for the rare order filled). A kind's
 * step in handing on is chosen when the plumbing is worked out (`handSteps`).
 */
import { queueOn } from "./clearing.ts";
import { landedNow } from "./designs.ts";
import { heatOn } from "./heat.ts";
import { workJoined } from "./joinedwork.ts";
import { RULES } from "./kinds/list.ts";
import { begin, finish, work as make } from "./kinds/maker.ts";
import { moveCarts } from "./routes.ts";
import { lit, outsOf } from "./sizes.ts";
import { NONE, PACE, RECIPE, TIMES_MOST, timesOf } from "./tables.ts";
import { otherMouth } from "./tiles.ts";
import { crossed } from "./traffic.ts";
import {
  catchUp,
  type Delivery,
  drain,
  EMPTY_LINE,
  EMPTY_TUNNEL,
  MERGING,
  stepJunction,
  stepSegment,
  stepTunnel,
} from "./transport.ts";
import {
  deliveryOf,
  JUNCTION,
  KIT,
  offer,
  OUTPUT,
  portTo,
  rewire,
  roomAt,
  SEGMENT,
  sendJoined,
  sendOut,
  stepTile,
  wireOf,
} from "./wire.ts";
import { type Factory, held, holderOf, type Holders, take, type Wire, type Yard } from "./yard.ts";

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
  let supply = generate(y, wire, waiting);
  y.supply = supply;
  let demand = wire.demand;
  const floors = wire.factories;
  for (let j = 0; j < floors.length; j++) {
    const f = floors[j];
    if (!f) continue;
    const i = f.tile;
    const r = holderOf(y, i);
    f.running = lit(y, y.lit, i) === 1 && (!y.holders.den[r] || earn(y.holders, r, 1) > 0);
    if (!f.running) continue;
    const room = wireOf(f.floor);
    f.floor.supply = generate(f.floor, room, waitingOf(f.floor, room));
    supply += f.floor.supply;
    demand += room.demand;
  }
  const store = y.charge + supply;
  const works = store >= demand;
  y.charge = supply >= demand ? 0 : works ? store - demand : store;
  runPieces(y, wire, waiting, works);
  for (let j = 0; j < floors.length; j++) {
    const f = floors[j];
    if (!f?.running) continue;
    // Research can change the available recipes during the parent's tick.
    const room = wireOf(f.floor);
    runPieces(f.floor, room, room.waiting, works);
    passWall(f, wire, room);
  }
}

/** Finish both yards' normal deliveries before offering anything across the wall.
 * Either end may be blocked. Only release the sender when its cargo actually moved. */
function passWall(f: Factory, outside: Wire, inside: Wire): void {
  const edges = outsOf(f.yard, f.tile);
  for (let j = 0; j < f.ports.length; j++) {
    const p = f.ports[j];
    if (!p?.count) continue;
    const y = p.inward ? f.floor : f.yard;
    const wire = p.inward ? inside : outside;
    const to = p.inward ? p.inner : portTo(y, f.tile, j);
    const side = p.inward ? p.side : ((edges[j]?.way ?? 0) + 2) & 3;
    let sent = 0;
    while (sent < p.count && offer(y, to, p.cargo[sent] ?? NONE, side, wire)) sent++;
    if (sent === 0) continue;
    if (f.meter) for (let n = 0; n < sent; n++) crossed(f.meter, f.yard.tick, j, p.inward, p.cargo[n] ?? NONE);
    p.cargo.copyWithin(0, sent, p.count);
    p.count -= sent;
    roomAt(f.yard, f.tile, outside.waiting);
    roomAt(f.floor, p.wall, inside.waiting);
  }
}

function runPieces(y: Yard, wire: Wire, waiting: Uint8Array, works: boolean): void {
  if (works) {
    working(y, wire);
    if (wire.paced.clocked.length > 0) clocked(y, wire);
    for (let j = 0; j < wire.joined.length; j++) {
      const group = wire.joined[j];
      if (group) workJoined(KIT, y, group, wire);
    }
  }
  handOn(y, wire, waiting, works);
  if (beats(y)) beat(y, wire);
  // A queued clearing with all it wants is handed over, and the next lined up begun (`clearing.ts`).
  if (y.clearing !== null && (y.clearing.queued === true || y.clearQueue.length > 0)) queueOn(y);
}

/**
 * Power: what burns for power burns what it holds, as its kind says it burns (`KindDef.burns`): once
 * the last piece has burned out it takes another (`takeFuel`), and gives its power each tick one
 * burns. What there is is set against what is drawn. Says whether the pieces that work work this tick.
 */
function generate(y: Yard, wire: Wire, waiting: Uint8Array): number {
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
  return supply;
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
    if (!fuel || held(h, r, fuel.fuel) === 0) continue;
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
    if (!fuel || held(h, r, fuel.fuel) === 0) continue;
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

/** After a fast carrier more than one thing hands into steps, those of one tile behind it step (`drain`): a belt's, at its tail. */
function drainAt(y: Yard, wire: Wire, node: number, i: number, del: Delivery): void {
  drain(y, node < wire.segCount ? (wire.segTiles[wire.segStart[node] ?? 0] ?? i) : i, wire, del);
}

/** Step every carrier after the tiles it hands to. Drain the inputs to a fast
 * merge as soon as it has stepped, and try the blocked exits again at the end. */
function handOn(y: Yard, wire: Wire, waiting: Uint8Array, powered: boolean): void {
  if (wire.unpacking) {
    wire.unpacking.sent.fill(0);
    wire.unpacking.powered = powered;
  }
  wire.phase = (wire.phase + 1) & 255;
  if (wire.phase === 0) {
    wire.nodeStepped.fill(0);
    wire.nodeDraw.fill(0);
    // The stamps of what came in and what is owed this tick, as `nodeStepped`'s (`transport/arrival.ts`).
    wire.nodeIn.fill(0);
    wire.nodeOwed.fill(0);
    wire.nodeHeld.fill(0);
    wire.phase = 1;
  }
  const { handSteps, nodeOf, waysIn } = wire;
  const del = deliveryOf(wire);
  const out = y.holders.out;
  const rows = y.row;
  const merging = waysIn.length !== 0;
  for (let o = 0; o < handSteps.length; o++) {
    const entry = handSteps[o] ?? 0;
    const i = stepTile(entry);
    const state = waiting[i];
    if (state === 1) continue;
    if (state === EMPTY_LINE || state === EMPTY_TUNNEL) {
      // Room and pull are unchanged. Mark them available at the same
      // point in the order, so a cycle cannot use next tick's room.
      wire.nodeStepped[nodeOf[i] ?? -1] = wire.phase;
      if (state === EMPTY_TUNNEL) wire.nodeStepped[nodeOf[otherMouth(y, i)] ?? -1] = wire.phase;
      continue;
    }
    const action = entry & 3;
    if (action === SEGMENT) stepSegment(y, nodeOf[i] ?? -1, wire, waiting, del);
    else if (action === OUTPUT) {
      const r = rows[i] ?? -1;
      if (r >= 0 && out[r] !== NONE) sendOut(y, i, r, wire);
    } else if (action === JUNCTION) stepJunction(y, i, wire, del);
    else if ((nodeOf[i] ?? -1) >= 0) stepTunnel(y, i, wire, waiting, del);
    else {
      const group = y.joined.get(i);
      if (group) sendJoined(y, group, wire);
      else HANDS[y.kind[i] ?? NONE]?.(KIT, y, i, wire, powered);
    }
    if (merging) {
      const node = nodeOf[i] ?? -1;
      if (node >= 0 && ((waysIn[node] ?? 0) & MERGING) !== 0) drainAt(y, wire, node, i, del);
    }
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
