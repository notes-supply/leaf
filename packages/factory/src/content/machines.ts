/**
 * The numbers every kind of piece shares: how long gathering, burning and studying take, the grades,
 * how far power reaches, and what a machine, a boiler and a Study keep by them. What each kind is,
 * costs and does is its own module's (`kinds/<kind>.ts`), numbered in `kinds/list.ts`.
 */

/** Ticks in a minute, shared by the planner and the pieces' descriptions. */
export const MINUTE = 600;

/**
 * Ticks for a gatherer to gather one thing, for a boiler to burn one piece, and for a Study to take
 * in one folio, at grade 1; a belt at grade 1 carries a thing across a tile in 4. A gatherer is a
 * little slower than the mill it feeds (see the recipes), so at first it is the gatherer that sets a
 * line's pace; gatherers and machines of higher grades then take turns at being what holds a line back.
 */
export const TICKS = { gather: 15, burn: 20, study: 50 } as const;
/**
 * Ticks a boiler burns one coal: 24 seconds, twelve times a piece of deadfall (13-12, the lead's "coal burns"). An
 * outpost's coal comes home by the load, so a row of boilers on it runs off one slow belt where deadfall needs a
 * gatherer for each boiler or so. A burner keeps the ticks it has left in a byte (`Holders.fuel`, kept as one), so no
 * piece burns longer than 255.
 */
export const COAL_BURN = 240;
/** Twenty-fourths of a tile across: a thing on a belt has crossed its tile at so many. */
export const ACROSS = 24;

/**
 * Grades 1 to 9, against grade 1: how fast a piece that works works and what it costs (`pace`,
 * `price`), how far a piece of a line carries in a tick in twenty-fourths of a tile (`carry`,
 * `linePrice`: a belt, tunnel, splitter, joiner or sorter), and the power it draws. Machines unlock
 * up to grade 3, gatherers up to grade 4, and lines unlock one grade per tier across tiers 0 to 8
 * (150 to 2,400 items a minute).
 */
export const GRADES = [
  { pace: 1, price: 1, carry: 6, linePrice: 1, draw: 1 },
  { pace: 1.5, price: 3, carry: 9, linePrice: 2, draw: 1.5 },
  { pace: 2, price: 8, carry: 12, linePrice: 4, draw: 2 },
  { pace: 2.5, price: 20, carry: 18, linePrice: 8, draw: 3 },
  { pace: 2.5, price: 20, carry: 24, linePrice: 15, draw: 3 },
  { pace: 2.5, price: 20, carry: 36, linePrice: 30, draw: 3 },
  { pace: 2.5, price: 20, carry: 48, linePrice: 60, draw: 3 },
  { pace: 2.5, price: 20, carry: 72, linePrice: 120, draw: 3 },
  { pace: 2.5, price: 20, carry: 96, linePrice: 250, draw: 3 },
] as const;
/** How far power reaches from the depot and from a pylon, and how far apart two joined pylons may stand, in hundredths of a tile. */
export const REACH = { depot: 660, wall: 700, pylon: 460, link: 810 } as const;
/** How many recipes' worth of each part a machine keeps by it, how much fuel a boiler holds, and how many of each folio a Study holds. */
export const BUFFER = 4;
export const JOINED = { pace: 1, inputs: 1, outputs: 1, power: 1 } as const;
export const FUEL = 8;
export const STUDY_HOLDS = 20;
/** The most tiles across and down a blueprint holds. */
export const BLUEPRINT = { w: 32, h: 24 } as const;
/**
 * What a design may be once a tier's commission is finished (`designs.ts`): the most tiles across and
 * down (either way about), and the most kinds of things it takes in and gives out. The lead, 12-13.
 */
export const DESIGN_ROOMS = [
  { tier: 6, w: 16, h: 12, ins: 3, outs: 1 },
  { tier: 7, w: 24, h: 18, ins: 6, outs: 2 },
  { tier: 8, w: 32, h: 24, ins: 9, outs: 3 },
] as const;

/** The floor has a single middle tile. Price is for the first shell of this size.
 * Each paid shell of that size still standing doubles the next price. */
export const FACTORY_SIZES = [
  { tier: 6, w: 17, h: 13, side: 1, kind: "factory", price: 30_000 },
  { tier: 7, w: 25, h: 19, side: 2, kind: "factory2", price: 150_000 },
  { tier: 8, w: 33, h: 25, side: 3, kind: "factory3", price: 500_000 },
] as const;
/** Bound the price even for a whole estate filled by one paste. Every possible group
 * quote and refund must remain an exact whole number of Coins. */
export const SHELL_PRICE = { multiplier: 2, limit: 100_000_000_000 } as const;
/** Enough space in an opening for one tick of the fastest line. */
export const HATCH_CAPACITY = Math.max(...GRADES.map((g) => Math.ceil(g.carry / ACROSS)));
/** Bound the extra cells a single estate can bring into the tick and the save. */
export const FACTORY_TILES = 65_536;
/**
 * The kinds a design may hold, by name: those whose whole work is things in, things out and power
 * drawn. No gatherer, dock, stop, depot, launch pad, maker of power, crate or Study; a kind added
 * later is kept out until it is named here.
 */
export const DESIGN_KINDS = [
  "belt",
  "mill",
  "bench",
  "workshop",
  "splitter",
  "joiner",
  "leapfrog",
  "tunnel",
  "pylon",
  "sorter",
  "assembler",
  "breaker",
  "still",
  "cracker",
  "grower",
  "charger",
  "airworks",
  "furnace",
  "smelter",
  "unpacker",
] as const;
/** The ticks a design is run before it is counted, two minutes. */
export const DESIGN_WARM = 1_200;
/** Twelve minutes: what a design measured before spans (`Measured.span`) was counted over, and what piling up is judged by. */
export const DESIGN_WINDOW = 7_200;
/** The longest a design's whole state may take to come round again for a box to do it exactly: an hour. */
export const DESIGN_SPAN_MOST = 36_000;
/**
 * The work a design that never comes round is run for, in piece-ticks (its pieces and crates, each a tick): the longer
 * it runs, the less what it may hold is a part of what it did (`measure.ts`), and it runs two hours at least. Measured
 * (12-13) at 130 to 200 ns a piece-tick: the largest of `measure-version.test.ts`, 156 pieces and crates, runs 8.9 hours
 * of ticks in some 7 seconds of a worker.
 */
export const DESIGN_BUDGET = 60_000_000;
/**
 * The version of how pieces behave as a design is measured, kept by hand: a change to how pieces carry, make or hand
 * things on moves it, and every design is measured again (`designStamp`). `measure-version.test.ts` fails until it moves.
 */
export const MEASURE_VERSION = 2;
/** The highest number a design is given (`Yard.designsMade`). */
export const DESIGN_ID_MOST = 1_000_000_000;
/**
 * How many designs a player keeps at most: measured (12-13) at about 1.6 KB of save and 3.5 KiB held for a design of
 * 100 pieces, so 64 of them add some 100 KB to a save, 0.5 ms to writing it and 220 KiB to a yard held.
 */
export const DESIGNS_MOST = 64;
/** The most pieces one `stand` command carries: Leaf reads a command of at most 16 KiB. */
export const STAND_MOST = 160;
