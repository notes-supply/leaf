/**
 * The check: one pass over the yard into 32 bits, for Leaf and the page to compare their copies at a
 * tick without sending the yard. It mixes in everything `decode` keeps of the rules' state: the
 * clock, the power put by, the till and its counter, the goals (those done, in order, the node in
 * hand and those in line after it, the line of research, and what each goal not done has been
 * given) and the board (each order's wants, what came in, its pay, its words and when it began to
 * count), the plots owned, cleared and being cleared (with what it has been given), and the redwoods felled, the launches and levels (`launches.ts`), the depot's books (what awards and the standing are read from), what was seen at the
 * owner's last command, the pieces to hand, the blueprints, what Undo would undo (each entry's bytes:
 * its id is worked out from them), and every part of every piece, tile by
 * tile, numbered by the tables. Every tile it mixes in (a piece's, a redwood felled, a piece of a plan
 * of the whole yard) is mixed in as how far it is from the yard plot's corner (`fromCorner`), so the
 * same yard has the same check on a land of any size: more land round it changes nothing. Every number that may pass 32 bits (the clock, the counters, the
 * Coins, the books) is mixed in by both halves of its 64.
 *
 * It leaves out only what a yard read back from its kept form works out again or never had, so that
 * one gives the same check: what only Leaf holds and moves (the seed and `serial`, the orders ever
 * hung, and the orders hung that do not count yet, which the page may not have heard of; its clock's
 * moment; the letter); news no screen has taken, and the count of changes (`rev`); what is worked out from the rest (what is open,
 * where power reaches and the plumbing, a machine's note that it found nothing to start on); the
 * recipe a machine last began, which only a screen reads and nothing keeps; and which row of a side
 * table holds a piece's parts, which reading a yard back may change.
 * `test/codec.test.ts` changes every other part of a yard in turn and fails if the check does not
 * change with it.
 */
import { spanByte } from "./bytes.ts";
import { DESIGN_WINDOW } from "./content/machines.ts";
import { STAGES } from "./content/projects.ts";
import { RETIRED_AT } from "./content/research.ts";
import type { Design } from "./designs.ts";
import { fromCorner, tileFromCorner } from "./keptland.ts";
import type { Land } from "./land.ts";
import { mixLaunches } from "./launches.ts";
import { counting } from "./orders.ts";
import { yardAt } from "./outposts.ts";
import { waysOn } from "./pieces.ts";
import { RETIRED_RESEARCH } from "./retired.ts";
import { mixRoutes } from "./routes.ts";
import { stackAt } from "./stock.ts";
import { BLUEPRINTS_BEFORE, HALF_POWER, ITEM_COUNT, NODE_COUNT, NONE, SPAN_MOST, STUDY } from "./tables.ts";
import { sendingTo } from "./towns.ts";
import { type Counts, holderOf, type Holders, PIECE_PARTS, tunnelOf, type Tunnels, type Yard } from "./yard.ts";

/** The kinds a kind's first four bits name: what every yard's check was taken over before kinds went past them. */
const FOUR_BITS = 16;
/**
 * How many tiles of a tunnel's row under the ground the check mixes in at least, empty or not: as
 * many as a tunnel could run under when every check kept today was made, so that a deeper culvert
 * changes no yard's check. A tunnel that runs under more mixes in each tile it runs under.
 */
const ROW_MIXED = 5;

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);

/**
 * The piece on a tile as a number: its kind (8 bits), way (2), place among those to hand (1),
 * what it carries (8), how far across (5 bits, 0..24), side entered (3), and grade (4 bits, 0..9).
 */
const pieceWord = (y: Yard, i: number): number =>
  (y.kind[i] ?? 0) |
  ((y.dir[i] ?? 0) << 8) |
  ((y.free[i] ?? 0) << 10) |
  ((y.item[i] ?? 0) << 11) |
  ((y.prog[i] ?? 0) << 19) |
  ((y.via[i] ?? 0) << 24) |
  ((y.grade[i] ?? 0) << 27);
/** The settings of the piece on a tile as a number: its line's colour, its next way, its ways, its span and what it is set to. */
const settingsWord = (y: Yard, i: number): number =>
  (y.tint[i] ?? 0) |
  ((y.turn[i] ?? 0) << 4) |
  (waysOn(y, i) << 8) |
  (spanByte(y.span[i] ?? 0) << 16) |
  ((y.set[i] ?? 0) << 24);

/** What a holder is at as a number: the thing it has made, what it is making, its fuel and whether it is open. */
const doingWord = (hs: Holders, r: number): number =>
  (hs.out[r] ?? 0) | ((hs.making[r] ?? 0) << 8) | ((hs.fuel[r] ?? 0) << 16) | ((hs.open[r] ?? 0) << 24);
/** How much a holder holds as a number: how many kinds of thing, and how many things. */
const heldWord = (hs: Holders, r: number): number => (hs.kinds[r] ?? 0) | ((hs.count[r] ?? 0) << 8);
/** A tile under a tunnel as a number: what is there, and how far along it is. */
const underWord = (ts: Tunnels, s: number): number => (ts.under[s] ?? 0) | ((ts.along[s] ?? 0) << 8);

/** Mixes in some bytes, how many and then four at a time: a plan of the whole yard is some 16,000 of them. */
function mixBytes(b: Uint8Array | Uint16Array, mix: (v: number) => void): void {
  mix(b.length);
  for (let k = 0; k < b.length; k += 4)
    mix((b[k] ?? 0) | ((b[k + 1] ?? 0) << 8) | ((b[k + 2] ?? 0) << 16) | ((b[k + 3] ?? 0) << 24));
}

/**
 * Mixes in a plan of the whole yard's pieces (`PIECE_PARTS` each: its kind, x, y, then its other
 * parts), how many bytes and then each piece, part by part, its x and y as one word of how far it is
 * from the yard plot's corner.
 */
function mixPlan(land: Land, b: Uint16Array, mix: (v: number) => void): void {
  mix(b.length);
  for (let k = 0; k + PIECE_PARTS <= b.length; k += PIECE_PARTS) {
    mix(b[k] ?? 0);
    mix(fromCorner(land, b[k + 1] ?? 0, b[k + 2] ?? 0));
    for (let part = 3; part < PIECE_PARTS; part++) mix(b[k + part] ?? 0);
  }
}

/**
 * Mixes in the yard's kept bytes: each of its blueprints (or none) and whether it is a plan of the
 * whole yard, then what Undo would undo, how many entries and each one's bytes (its id among them).
 */
function mixKept(y: Yard, mix: (v: number) => void): void {
  for (let s = 0; s < y.blueprints.length; s++) {
    const b = y.blueprints[s] ?? null;
    // A place past those every yard had (`BLUEPRINTS_BEFORE`) is mixed in, by its number, only where it holds something.
    if (s >= BLUEPRINTS_BEFORE) {
      if (b === null) continue;
      mix(0x40000 | s);
    }
    if (b === null) mix(-1);
    else if (b.whole) {
      mix(-2);
      // A plan of an outpost's says which first, and its tiles are of that outpost's land.
      if (b.site !== undefined) mixNum(mix, b.site);
      mixPlan(yardAt(y, b.site)?.land ?? y.land, b.pieces, mix);
    } else {
      mix(-3);
      mixBytes(b.pieces, mix);
    }
    // Its clocks, where any piece has one (`clocks.ts`).
    const clocks = b?.clocks;
    if (clocks) {
      mix(-11);
      for (let k = 0; k < clocks.length; k++) mix(clocks[k] ?? 0);
    }
    // Its boxes' designs, where it keeps a box (`designs.ts`).
    const boxes = b?.boxes;
    if (boxes && boxes.length > 0) {
      mix(-14);
      mix(boxes.length);
      for (let k = 0; k < boxes.length; k++) {
        const o = boxes[k];
        if (!o) continue;
        mix(o.x);
        mix(o.y);
        mixNum(mix, o.design);
        mixNum(mix, o.mark);
      }
    }
  }
  // The player's designs, only where they have ever kept one, so a player with none checks as before (`designs.ts`).
  if (y.designsMade > 0) {
    mix(-12);
    mixNum(mix, y.designsMade);
    mix(y.designs.length);
    for (let k = 0; k < y.designs.length; k++) mixDesign(mix, y.designs[k]);
  }
  // Their measures on the way are not mixed in until they land (`designs.ts`), as an order hung counts only from its
  // tick: Leaf has them before the page hears of them (`hear`).
  mixEntries(y.history, mix);
  if (y.redo.length) {
    mix(-5);
    mixEntries(y.redo, mix);
  }
}

function mixEntries(entries: Yard["history"], mix: (v: number) => void): void {
  mix(entries.length);
  for (const { bytes, site } of entries) {
    // An outpost's entry says whose it is first; the home's are as they always were.
    if (site !== null) {
      mix(-4);
      mixNum(mix, site);
    }
    mixBytes(bytes, mix);
  }
}

/** Mixes in a design: its number and box, each piece as it keeps it, where lines crossed it, and what it measured. */
function mixDesign(mix: (v: number) => void, d: Design | undefined): void {
  if (!d) return;
  mix(d.id);
  mix(d.w);
  mix(d.h);
  mix(d.pieces.length);
  for (let k = 0; k < d.pieces.length; k++) {
    const p = d.pieces[k];
    if (!p) continue;
    mix(p.kind);
    mix(p.x);
    mix(p.y);
    mix(p.dir);
    mix(p.span);
    mix(p.recipe ?? -1);
    mix(p.open === false ? 0 : 1);
    mix(p.tint ?? 0);
    mix(p.shut ?? 0);
    mix(p.first ?? -1);
    mix(p.ins ?? 0);
    mixNum(mix, p.shares ?? 0);
    mix(p.grade ?? 1);
    mixNum(mix, p.clock?.n ?? 0);
    mixNum(mix, p.clock?.d ?? 0);
  }
  mix(d.edges.length);
  for (let k = 0; k < d.edges.length; k++) {
    const e = d.edges[k];
    if (!e) continue;
    mix(e.x);
    mix(e.y);
    mix(e.dir);
    mix(e.feeds ? 1 : 0);
  }
  mixText(mix, d.made.stamp);
  if (d.made.why !== undefined) mixText(mix, d.made.why);
  mixTally(mix, d.made.ins);
  mixTally(mix, d.made.outs);
  mixNum(mix, d.made.draw);
  // A measure over a window, as every one was before spans, mixes as it did.
  if (d.made.span !== DESIGN_WINDOW) mixNum(mix, d.made.span);
  if (d.made.cut !== undefined) mixTally(mix, d.made.cut);
}

/** Mixes in some text: how long it is, then each of its characters. */
function mixText(mix: (v: number) => void, text: string): void {
  mix(text.length);
  for (let k = 0; k < text.length; k++) mix(text.charCodeAt(k));
}

/**
 * Mixes in the plots owned, in the order they were bought; those cleared, in the order they were
 * handed over, how many were begun, and the one being cleared with its name, what it asks for and
 * what it has been given, only where there are any; and
 * each redwood felled by its first tile; making nothing. A plot is mixed in by its number, its place on its land.
 * A yard on a land record mixes in the record's id first, so two copies on different lands differ.
 */
function mixLand(y: Yard, mix: (v: number) => void): void {
  if (y.land.id !== undefined) mixText(mix, y.land.id);
  for (let k = 0; k < y.plots.length; k++) mix((y.plots[k] ?? 0) + 32);
  for (let k = 0; k < y.cleared.length; k++) mix(0x20000 + (y.cleared[k] ?? 0));
  if (y.begun > 0) mix(0x60000 + y.begun);
  if (y.clearing) {
    mix(0x30000 + y.clearing.plot);
    mixText(mix, y.clearing.start);
    mixTally(mix, y.clearing.want);
    mixTally(mix, y.clearing.filled);
    if (y.clearing.queued) mix(0x70000);
  }
  // The clearing queue, only where there is one, so a yard with none checks as before (`clearing.ts`).
  for (let k = 0; k < y.clearQueue.length; k++) mix(0x80000 + (y.clearQueue[k] ?? 0));
  for (let k = 0; k < y.queueCleared.length; k++) mix(0x90000 + (y.queueCleared[k] ?? 0));
  for (let t = 0; t < y.felled.length; t++)
    if (y.felled[t] === 1) {
      mix(0x10000);
      mix(tileFromCorner(y.land, y.land.trees[t]?.[0] ?? 0));
    }
}

/**
 * Mixes in the pieces to hand, by kind: of the sixteen kinds a kind's four bits once held, how many
 * and each, as they always were; of a kind past them, only where there is one, so that a kind a yard
 * has none of changes nothing.
 */
function mixSpare(spare: Uint8Array, mix: (v: number) => void): void {
  mix(Math.min(spare.length, FOUR_BITS));
  for (let k = 0; k < spare.length; k++)
    if (k < FOUR_BITS) mix(spare[k] ?? 0);
    else if ((spare[k] ?? 0) > 0) mix(0x30000 | (k << 8) | (spare[k] ?? 0));
}

/** Mixes in a number, as its 64 bits. */
function mixNum(mix: (v: number) => void, x: number): void {
  f64[0] = x;
  mix(u32[0] ?? 0);
  mix(u32[1] ?? 0);
}

/** Mixes in counts of things: each thing there is some of and how many, then -1. */
function mixTally(mix: (v: number) => void, c: Counts): void {
  for (let n = 0; n < ITEM_COUNT; n++)
    if ((c[n] ?? 0) !== 0) {
      mix(n);
      mixNum(mix, c[n] ?? 0);
    }
  mix(-1);
}

/** Mixes in some text: how long, and each of its characters. */
function mixWords(mix: (v: number) => void, s: string): void {
  mix(s.length);
  for (let c = 0; c < s.length; c++) mix(s.charCodeAt(c));
}

/**
 * How many nodes the tables had when every yard's check was first taken over its goals: tiers 0 to
 * 4's. The tables number the nodes first and research after them, so a node added since moves every
 * piece of research along; the check mixes in each goal by the number it had then (`goalWord`), so
 * that a yard's check does not change with nodes it has nothing to do with.
 */
const NODES_THEN = 31;
/** Where a node added since is mixed in: above every number a piece of research may have. */
const LATER_NODES = 0x10000;
/** How many pieces of research went on 2026-12-12 (`retired.ts`), from `RETIRED_AT`: the research after them is mixed in by the number it had before. */
const RETIRED = Object.keys(RETIRED_RESEARCH).length;
/** A piece of research, by its place among the research, as the check mixes it in. */
const researchWord = (r: number): number => NODES_THEN + (r < RETIRED_AT ? r : r + RETIRED);
/** A goal as the check mixes it in: by the number it had among the nodes there were then, and -1 for none. */
const goalWord = (g: number): number =>
  g < NODES_THEN ? g : g < NODE_COUNT ? LATER_NODES + g - NODES_THEN : researchWord(g - NODE_COUNT);

/** Mixes in the goals done, in hand, queued and in line, and what was got for each, then what was handed and paid. */
function mixGoals(y: Yard, mix: (v: number) => void): void {
  for (const g of y.done) mix(goalWord(g));
  mix(-1);
  mix(goalWord(y.hand));
  for (const g of y.queue) mix(goalWord(g));
  mix(-1);
  for (const g of y.line) mix(goalWord(g));
  if (y.makerNotes?.length) {
    mix(-1 - y.makerNotes.length);
    for (const note of y.makerNotes) mixText(mix, note);
  }
  mix(-1);
  y.got.forEach((got, g) => {
    if (got === null) return;
    mix(goalWord(g));
    mixTally(mix, got);
  });
  mix(y.handed);
  for (const id of y.retired.done) mixText(mix, id);
  // By key, so the check makes nothing for it (`test/budgets.test.ts`).
  const { got, depot } = y.retired;
  if (depot)
    for (const name in depot) {
      mixText(mix, name);
      mixNum(mix, depot[name] ?? 0);
    }
  for (const id in got) {
    const given = got[id];
    if (!given) continue;
    mixText(mix, id);
    for (const name in given) {
      mixText(mix, name);
      mixNum(mix, given[name] ?? 0);
    }
  }
}

/** Mixes in the orders on the board that count, each with its pay, words, what it wants and what it has; then how far back the board is set, if it is. */
function mixBoard(y: Yard, mix: (v: number) => void): void {
  for (const o of y.board) {
    if (!counting(o, y.tick)) continue;
    mix(o.id);
    mixNum(mix, o.starts);
    mixNum(mix, o.pay);
    mixWords(mix, o.title);
    mixWords(mix, o.from);
    mixWords(mix, o.line);
    mixTally(mix, o.want);
    mixTally(mix, o.filled);
  }
  if (y.boardBack > 0) mix(0xa0000 | y.boardBack);
}

/** The yard in 32 bits. */
export function check(y: Yard): number {
  let h = 0x811c9dc5 | 0;
  const mix = (v: number): void => {
    h = Math.imul(h ^ v, 0x01000193);
  };
  mixNum(mix, y.tick);
  mixCharge(mix, y.charge);
  mixNum(mix, y.till);
  mixNum(mix, y.bank);
  mix(y.told);
  mixGoals(y, mix);
  mixNum(mix, y.swapAt);
  mixNum(mix, y.sold);
  mixNum(mix, y.paid);
  mixNum(mix, y.seen.tick);
  mixNum(mix, y.seen.till);
  mixTally(mix, y.seen.depot);
  mixLand(y, mix);
  mixLaunches(y.launches, mix);
  if (y.projects) {
    mix(0x90400);
    const kept = y.projects.continued;
    if (kept)
      for (let i = 0; i < kept.length; i++) {
        const name = kept[i];
        if (name) mixText(mix, name);
      }
    for (let i = 0; i < STAGES.length; i++) {
      const s = STAGES[i];
      if (!s) continue;
      const row = y.projects.stages[s.key];
      if (row === undefined) continue;
      mixText(mix, s.key);
      if (row === null) mix(-1);
      else
        for (let k = 0; k < s.flights.length; k++) {
          const f = s.flights[k];
          if (f) mix(row[f.rocket] ?? 0);
        }
    }
  }
  if (y.sky.flights || y.sky.show) {
    mix(0x90300);
    mix(y.sky.show);
    for (let n = 0; n < y.sky.flights.length; n++) mix(y.sky.flights.charCodeAt(n));
  }
  mixSpare(y.spare, mix);
  mixKept(y, mix);
  mixTally(mix, y.depot);
  mixBoard(y, mix);
  mixPieces(y, mix);
  // Each outpost after its home, in the order taken, by its site: its own power put by, land and pieces (`outposts.ts`).
  for (let k = 0; k < y.outposts.length; k++) {
    const o = y.outposts[k];
    if (!o) continue;
    mix(-5);
    mixNum(mix, o.site ?? 0);
    mixCharge(mix, o.charge);
    mixLand(o, mix);
    mixPieces(o, mix);
  }
  if (y.factorySerial) {
    mix(-20);
    mixNum(mix, y.factorySerial);
    for (let j = 0; j < y.factoryPlans.length; j++) {
      const plan = y.factoryPlans[j];
      if (!plan) continue;
      mixNum(mix, plan.id);
      mixNum(mix, plan.version);
      mix(plan.kind);
      if (plan.walls) mix(-22);
      mixBytes(plan.print.pieces, mix);
      const clocks = plan.print.clocks;
      if (clocks) for (let k = 0; k < clocks.length; k++) mixNum(mix, clocks[k] ?? 0);
    }
  }
  mixRoutes(y, mix);
  if (y.townHelp.earned || y.townHelp.used) {
    mix(-15);
    mixNum(mix, y.townHelp.earned);
    mixNum(mix, y.townHelp.used);
  }
  if (y.townPickup) {
    mix(-16);
    mix(y.townPickup.town);
    mix(y.townPickup.n);
  }
  // What the player has given the towns' orders.
  for (let i = 0; i < y.gifts.length; i++) {
    const g = y.gifts[i];
    if (!g) continue;
    mix(-8);
    mix(g.town);
    mix(g.n);
    const { gave } = g;
    for (let k = 0; k < gave.length; k++) if ((gave[k] ?? 0) > 0) mix(k * 65_536 + (gave[k] ?? 0));
  }
  // What the player has sold to the towns' building.
  for (let i = 0; i < y.built.length; i++) {
    const b = y.built[i];
    if (!b) continue;
    mix(-12);
    mix(b.town);
    mixTally(mix, b.sold);
  }
  // An idle destination is a quote on the map. Only an order the yard can supply affects a tick.
  const { orders } = y.towns;
  for (let i = 0; i < orders.length; i++) {
    const o = orders[i];
    if (o === null || o === undefined) continue;
    if (o.limit !== undefined && !sendingTo(y, i)) continue;
    mix(-9);
    mix(i);
    mix(o.n);
    if (o.limit !== undefined) mix(o.limit);
  }
  return h >>> 0;
}

/** Mixes in every piece of a yard: where it stands from the yard plot's corner, how, and what it holds or carries under the ground. */
function mixPieces(y: Yard, mix: (v: number) => void): void {
  const { kind, holders: hs, tunnels: ts } = y;
  for (let i = 0; i < kind.length; i++) {
    const k = kind[i] ?? NONE;
    if (k === NONE) continue;
    mix(tileFromCorner(y.land, i));
    mix(pieceWord(y, i));
    mix(settingsWord(y, i));
    // A splitter's shares and its place in their round, only where it has them, so a yard with none checks as before.
    const s = y.shares.size === 0 ? undefined : y.shares.get(i);
    if (s !== undefined) {
      mix(0x90000 | s.packed);
      mix(s.dealt);
    }
    // A Study that takes any goods, only where its switch is on, so a yard with none checks as before.
    if (k === STUDY && y.holders.goods[holderOf(y, i)] === 1) mix(0xa0001);
    // A box's design and what it has made waiting, only where one stands, so a yard with none checks as before.
    const b = y.boxes.size === 0 ? undefined : y.boxes.get(i);
    if (b !== undefined) {
      mix(-13);
      mixNum(mix, b.design);
      for (let m = 0; m < b.made.length; m++) mixNum(mix, b.made[m] ?? 0);
    }
    const f = y.factories.size ? y.factories.get(i) : undefined;
    if (f) {
      mix(-21);
      mixNum(mix, f.floor.site ?? 0);
      mixNum(mix, f.plan);
      mixNum(mix, f.version);
      if (f.paid) {
        mix(f.walls ? -22 : -23);
        mixNum(mix, f.paid);
      }
      for (let n = 0; n < f.ports.length; n++) {
        const p = f.ports[n];
        if (!p) continue;
        mix(p.inward ? -p.count : p.count);
        for (let j = 0; j < p.count; j++) mix(p.cargo[j] ?? NONE);
      }
      mixPieces(f.floor, mix);
    }
    const t = tunnelOf(y, i);
    if (t >= 0) {
      const row = Math.max(ROW_MIXED, y.span[i] ?? 0);
      for (let s = t * SPAN_MOST; s < t * SPAN_MOST + row; s++) mix(underWord(ts, s));
      continue;
    }
    const r = holderOf(y, i);
    if (r >= 0) mixHolder(hs, r, mix);
  }
}

/**
 * What a holder's row has that only some pieces do, each mixed in only where there is one, so a yard
 * of pieces that have none checks as before: a by-product held; more finished things waiting behind
 * the first (`Holders.more`, only an assembler); and a place in a mix past its first (a breaker).
 */
function mixExtras(hs: Yard["holders"], r: number, mix: (n: number) => void): void {
  if (hs.also[r] !== NONE) mix(0x10000 | (hs.also[r] ?? 0));
  if ((hs.more[r] ?? 0) > 0) mix(0x20000 | (hs.more[r] ?? 0));
  if ((hs.mix[r] ?? 0) !== 0) mix(0x50000 | (hs.mix[r] ?? 0));
  if ((hs.den[r] ?? 0) !== 0) {
    mix(0x70000);
    mix(hs.num[r] ?? 0);
    mix(hs.den[r] ?? 0);
    mix(hs.carry[r] ?? 0);
  }
}

/** Mixes in a store of power: in halves, as every yard's was before the clock, while it is a whole number of them; else in thousandths, after a mark. */
function mixCharge(mix: (v: number) => void, charge: number): void {
  if (charge % HALF_POWER === 0) mix(charge / HALF_POWER);
  else {
    mix(-10);
    mixNum(mix, charge);
  }
}

/** A holder's row: what it is doing and holding, its work, and how many of each thing. */
function mixHolder(hs: Yard["holders"], r: number, mix: (n: number) => void): void {
  mix(doingWord(hs, r));
  mixExtras(hs, r, mix);
  mix(heldWord(hs, r));
  mix(hs.work[r] ?? 0);
  let word = 0;
  for (let i = 0; i < (hs.kinds[r] ?? 0); i++) {
    word = stackAt(hs, r, i, word);
    mix(word);
  }
}
