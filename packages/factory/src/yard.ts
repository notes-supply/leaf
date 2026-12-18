import type { Design, Measured } from "./designs.ts";
/**
 * The yard as flat data. Everything about a tile is a number in an array indexed by the tile;
 * what only some pieces have lives in side tables with a row for each such piece (`row`): the
 * holders (gatherers, mills, benches, workshops, crates, boilers, Studies) and the tunnels' near mouths.
 * Beside them, a few small records: the yard's numbers, its goals and orders, its blueprints, and
 * what is open, worked out from the goals done.
 *
 * The yard keeps no purse: what it earns gathers in `till` until a command pays it in.
 */
import { withDocks } from "./docks.ts";
import type { Heat } from "./heat.ts";
import type { Sky } from "./islands.ts";
import type { Joined } from "./joined.ts";
import type { JoinedWork } from "./joinedwork.ts";
import { pickupTo, reachForHop, retarget } from "./kinds/hop.ts";
import type { Land } from "./land.ts";
import type { Launches } from "./launches.ts";
import type { Interior } from "./pieces.ts";
import { type ProjectBook, withProjects } from "./projects.ts";
import type { Retired } from "./retired.ts";
import type { Route } from "./routes.ts";
import type { Shares } from "./shares.ts";
import { FACING, layOver, pieceOf } from "./sizes.ts";
import { addStock, held, INLINE, mixedStock } from "./stock.ts";
export { held } from "./stock.ts";
import {
  CRATE,
  CRATE_MOST,
  type Goal,
  gradeOf,
  HOLDS,
  INPUT_STACKS,
  ITEM_COUNT,
  type Kind,
  LEAPFROG,
  LOADING,
  MILLI,
  NONE,
  type Open,
  openOf,
  type Plot,
  type Recipe,
  SPAN_MOST,
  SPANS,
} from "./tables.ts";
import type { Built, Gift, Towns } from "./towns.ts";
import { raisedBy } from "./tracks.ts";
import type { WallMeter } from "./traffic.ts";

/** A count of each thing, by its number. */
export type Counts = Float64Array;
export const counts = (): Counts => new Float64Array(ITEM_COUNT);

/** What the gatherers, machines, crates, boilers and Studies hold: a row each. */
export interface Holders {
  size: number;
  /** The tile each row belongs to. */
  tile: Int32Array;
  /** A finished thing waiting to leave, and what is being made next. */
  out: Uint8Array;
  /** What was made beside it (a recipe's by-product), waiting to leave by its own way out, or `NONE` (`KindDef.ports`). */
  also: Uint8Array;
  /**
   * How many more of the finished thing (`out`) it holds beyond the one there, waiting to leave after
   * it: a machine that stands in for several (`TIMES_MOST`, the assembler's 9 benches) holds one for
   * each, so its belt's timing never holds its work up. 0 for every other.
   */
  more: Uint32Array;
  making: Uint8Array;
  /**
   * What a machine last began to make, or `NONE` before it has begun anything (`lastRecipe`). It is
   * the piece's, so it goes when the piece is taken away; it is neither kept in a save nor checked,
   * so a page carries it over to a yard it reads afresh (`keepLast`).
   */
  last: Uint8Array;
  /** The work done on the next piece, in half-ticks (`tick.ts`). */
  work: Uint32Array;
  /** For a piece that breaks one thing into several, its place in its mix: what it gives next (`kinds/mix.ts`). */
  mix: Uint8Array;
  /** 1 while a machine has looked at what it holds and found nothing it can start on. */
  idle: Uint8Array;
  /** 1 while a crate lets things out. */
  open: Uint8Array;
  /** 1 while a Study takes any goods toward research, not folios alone: its card's switch, off till its owner presses it (13-12). */
  goods: Uint8Array;
  /** Ticks a boiler will go on burning what it last took. */
  fuel: Uint8Array;
  /** How many different things it holds, how many in all, and how many of each (stock.ts). */
  kinds: Uint8Array;
  count: Uint32Array;
  stock: Uint32Array;
  mixed: (Uint8Array | Uint16Array | Uint32Array | undefined)[];
  /**
   * Its clock as a fraction of its grade's pace (`clocks.ts`), `den` 0 for none (100%), and the work
   * past the whole units it has done, in `1/den` units, carried to the next tick (for a burner, the
   * fuel it has burned past whole ticks).
   */
  num: Uint32Array;
  den: Uint32Array;
  carry: Uint32Array;
}

/**
 * What a box does each span of its design (`Measured.span`), in half-ticks as a machine of grade 1 works them
 * (`halves`), as its design measured it (`boxes.ts`): its draw in thousandths; each thing it takes in, how many, and
 * how many it holds at most; each thing it gives out, how many, how many it holds made at most, and the way out it
 * leaves by. Short lists, read every tick.
 */
export interface Pace {
  readonly halves: number;
  readonly draw: number;
  readonly ins: Uint8Array;
  readonly inEach: Float64Array;
  readonly inMost: Float64Array;
  readonly outs: Uint8Array;
  readonly outEach: Float64Array;
  readonly outMost: Float64Array;
  readonly ports: Uint8Array;
}

/** A box as it stands: its design's number, the pace it runs at (none where its player keeps no such design), and how many of each thing it gives out it has made that wait to leave, in its outs' order. */
export interface BoxRun {
  readonly design: number;
  readonly pace: Pace | null;
  readonly made: Float64Array;
}

/** A design's measure on its way (`designs.ts`): the tick it lands at, the design by its number, and what it measured, or why it cannot be measured. */
export interface Landing {
  readonly at: number;
  readonly design: number;
  readonly made?: Measured;
  readonly why?: string;
}

/** A box in a blueprint: its tile as the blueprint's pieces have it, and its design's number and mark, which tell the design apart whoever keeps it (`designMark`). */
export interface PrintBox {
  readonly x: number;
  readonly y: number;
  readonly design: number;
  readonly mark: number;
}

/** What is under the ground in each tunnel, a row for each way-in mouth: a thing and its progress for each tile passed under. */
export interface Tunnels {
  size: number;
  tile: Int32Array;
  under: Uint8Array;
  along: Uint8Array;
}

/** A standing order on the board, and the tick from which it counts. */
export interface Standing {
  readonly id: number;
  readonly title: string;
  readonly from: string;
  readonly line: string;
  readonly want: Counts;
  readonly pay: number;
  readonly filled: Counts;
  readonly starts: number;
}

/** Something that happened which a screen will want to make a moment of: a node finished or research known, a standing order filled or handed over, a line cleared, a blueprint named. */
export type News =
  | { readonly kind: "done"; readonly goal: string; readonly title: string; readonly pay: number }
  | { readonly kind: "filled"; readonly id: number; readonly title: string; readonly pay: number }
  | { readonly kind: "standing"; readonly id: number; readonly title: string; readonly pay: number }
  /** A plot being cleared has all it wants: it waits to be handed over (`handClearing`). */
  | { readonly kind: "clearing"; readonly plot: string; readonly title: string; readonly pay: number }
  /** A belt line emptied (`clearLine`): how many things were on it, and on how many carriers. */
  | { readonly kind: "cleared"; readonly items: number; readonly carriers: number }
  /** A blueprint named (`namePrint`, or saved with a name): what it is called now, as the rules keep it. */
  | { readonly kind: "named"; readonly slot: number; readonly name: string }
  /** A design measured, kept with what it measured; or let go, or measured to nothing, and why (`designs.ts`). */
  | { readonly kind: "measured"; readonly design: number }
  | { readonly kind: "unmeasured"; readonly design: number; readonly why: string };

/** A time the yard worked on while its owner was away: for how long, the Coins its till gained, and what its depot took in. */
export interface Away {
  readonly seconds: number;
  readonly coins: number;
  readonly made: Counts;
}

/** The yard at its owner's last command: the tick, what its till held, and what its depot had ever taken in. */
export interface Seen {
  readonly tick: number;
  readonly till: number;
  readonly depot: Counts;
}

/** Compact tile list. Use 32 bits when a tile and any flags would overflow 16 bits. */
export type TileList = Uint16Array | Int32Array;

/**
 * The plumbing's pieces that work and burn as the tick runs them (`tick.ts`): apart by whether they
 * have a clock (`clocks.ts`), so that a piece at 100% runs as it always has. With none clocked the
 * plain lists are `Wire.work` and `Wire.burners` themselves. For each clocked burner, the power it
 * gives a tick it burns, and whether it gave it on the last tick (1), as the tick leaves it, or as
 * it stands (`alight`) when the plumbing is worked out: what the power book counts it by.
 */
export interface Paced {
  readonly plain: TileList;
  readonly clocked: TileList;
  readonly burners: TileList;
  readonly fired: TileList;
  readonly gives: Int32Array;
  readonly gave: Uint8Array;
}

/** The yard's plumbing, worked out from what stands where (`wire.ts`, `transport.ts`). */
export interface Wire {
  readonly joined: readonly JoinedWork[];
  /** Stable tile order, independent of the order the player built them in. */
  readonly factories: readonly Factory[];
  /**
   * Tiles that hand things on, each after the tiles it hands to: each multi-tile belt segment
   * appears once at its head tile, and each tunnel once at its far mouth (`transport.ts`).
   * Entries carry the action in their low two bits. Read the tile with `stepTile`.
   */
  readonly handSteps: TileList;
  /**
   * Every piece that works, and every piece that burns for power, in reach, in the plumbing's order,
   * with a clock or none: what everything but the tick reads of them (`flow`).
   */
  readonly work: TileList;
  readonly burners: TileList;
  /** The same, as the tick runs them (`Paced`): read by the tick, and by the power book for what burned. */
  readonly paced: Paced;
  /** Sides that take from the adjacent outlet in bits 0–3. Bits 4–7 route that outlet to a distant Arm. */
  readonly taken: Uint8Array;
  /** Per active Arm's holder row, pickup tile, passing-belt flag and work (kinds/hop.ts). */
  readonly arms: Int32Array;
  /** How much of each Unpacker's allowance both the belt and its own step
   * have used this tick. Only present in a yard with Unpackers. */
  readonly unpacking: { readonly sent: Uint8Array; powered: boolean } | null;
  /** A bit per direction from a passing belt to a powered Arm. Above bit 3, a longer reach. */
  readonly taps: Uint8Array | null;
  /** A nibble per distance from a source to Arms two, three and four tiles away. */
  readonly pickups: Uint16Array | null;
  /** A carrier hands through an Arm to a distant tile. */
  readonly redirects: boolean;
  /** The Arm that accepted the current handoff at an outlet, cleared by that handoff. */
  receiving: number;
  /** For each kind of machine, the recipes it may make (`recipesFor`): all a machine reads of what is unlocked. */
  readonly recipes: readonly (readonly Recipe[])[];
  /** Bitset (`(ITEM_COUNT + 7) >> 3` bytes per kind) where bit `out` is 1 if kind `k` may make output `out`. */
  readonly allowsRecipe: Uint8Array;
  /** Power always there (the depot, and what gives it steadily: the waterwheels), and power drawn, in thousandths (`POWER`). */
  readonly steady: number;
  readonly demand: number;
  /** The reactors and generators in reach, and which touch which (`heat.ts`). */
  readonly heat: Heat;
  /**
   * 1 for each tile that waits: it holds a thing the tile it hands to has no room for, so handing
   * on passes it over until a tile beside it may have room (`tick.ts`). Forgotten whenever the yard
   * is changed other than by its ticks: with the plumbing, and after a command (`waitingFrom`).
   * Empty lines reuse their room until the next arrival (`EMPTY_LINE` and `EMPTY_TUNNEL`).
   */
  readonly waiting: Uint8Array;
  /** The yard's `rev` when `waiting` was last forgotten. */
  waitingFrom: number;
  /**
   * 1D transport-line plumbing (`transport.ts`): each tile's carrier node index (`-1` for none;
   * `0..segCount-1` for multi-tile belt segments, `segCount..nodeCount-1` for single-tile belts,
   * junctions and tunnel mouths), or empty when the yard has no carriers.
   */
  readonly nodeOf: Int16Array | Int32Array;
  readonly segCount: number;
  readonly segTiles: TileList;
  readonly segStart: TileList;
  /** Length up to the whole land, with LOOP_BIT set for a closed belt loop. */
  readonly segLen: Uint32Array;
  /** Tile ahead of each segment's head (`>= kind.length` or `< 0` for off-map). */
  readonly segOut: TileList;
  readonly segBlocked: Uint32Array;
  readonly tunnelBlocked: Uint32Array;
  /**
   * For each tunnel's row, 1 where something hands into a side of its far mouth (wide mouths): its ways
   * in take turns, as a joiner's do (`transport/tunnel.ts`). A tunnel fed from behind alone plays as one line.
   */
  readonly tunnelTurns: Uint8Array;
  readonly nodeHeadroom: Int16Array;
  readonly nodePull: Uint8Array;
  readonly nodeStepped: Uint8Array;
  /** Which queues may draw their followers up to a released place (transport/compile.ts). */
  readonly queue: Uint8Array;
  /** A queue drawn forward this tick can in turn draw the next one. */
  readonly nodeDraw: Uint8Array;
  /**
   * Carriers of one tile faster than a tile a tick (joiners, splitters, sorters, belts of one tile, far
   * mouths that take turns), downstream first, for the end of handing on (`transport/catchup.ts`).
   */
  readonly fast: TileList;
  /**
   * For each node faster than a tile a tick, its ways in, a bit each, and whether more than one thing
   * hands into it (`transport/shared.ts`'s `FEEDS`, `SINGLES`, `MERGING`); empty where none does.
   */
  readonly waysIn: Uint16Array;
  /** For each fast node more than one thing hands into, the tick (`phase`) a thing last came into it (`transport/pull.ts`'s `packsIn`); empty where none does. */
  readonly nodeIn: Uint8Array;
  /** For each fast node more than one thing hands into, the ways in owed a place this tick, stamped with the tick (`transport/arrival.ts`'s `turnAfter`); empty where none does. */
  readonly nodeOwed: Uint16Array;
  /** For each fast belt more than one thing hands into, the tick (`phase`) its head was last refused by what it hands to (`transport/arrival.ts`'s `goesOn`); empty where none merges. */
  readonly nodeHeld: Uint8Array;
  /** Rolling 1..255 tick stamp for `nodeStepped`, so ticks never touch map-sized arrays. */
  phase: number;
}

/** Something done that Undo would undo, as the rules keep it (`history.ts`): its bytes, and its id, read from them: the id of the command that did it. */
export interface Entry {
  /** True when putting a paid shell back needs the new floor record. */
  readonly paidFactory?: boolean;
  readonly joined?: boolean;
  readonly id: string;
  readonly bytes: Uint8Array;
  /** The yard its command was done in, by its site's number; null for the home (`outposts.ts`). */
  readonly site: number | null;
  /** The most tiles any piece it would stand again passes under: what keeping it asks, without reading it again. */
  readonly span: number;
  /** The highest kind, by its number, of any piece it would stand again, -1 for none: what keeping it asks too. */
  readonly top: number;
  /** A Leapfrog put back by Undo, even in a selection with a higher-numbered kind. */
  readonly hop: "plain" | "set" | "pickup" | "ends" | null;
  /** The highest grade of any piece it would stand again, 1 for none above the first: and this. */
  readonly grade: number;
}

/**
 * A piece kept in a blueprint, 10 numbers of 16 bits: kind, x, y, way, span, recipe, open, tint, a
 * splitter's ways or a sorter's side (`packWays`), grade. 16 bits so that a plan of the whole yard
 * holds a tile past 255 on a land as large as a site's; every other part fits a byte.
 */
export const PIECE_PARTS = 10;

/**
 * A blueprint: its pieces, `PIECE_PARTS` a piece, and whether it is a plan of the whole yard
 * (`whole.ts`), whose pieces are kept on the tiles they stood on and go back there. Any other has its
 * pieces from the corner of their box, and is set down wherever it is aimed.
 */
export interface Print {
  readonly pieces: Uint16Array;
  /** Each box among its pieces, by its tile as the pieces have it, with the number and mark of the design it does (`designs.ts`): none where it has none. */
  readonly boxes?: readonly PrintBox[];
  /** A Modular Machine's layout by piece index. Only the shell counts against blueprint limits. */
  readonly interiors?: readonly (readonly [number, Interior])[];
  /** Its pieces' clocks, a numerator and a denominator each (0 and 0 for none), where any has one (`clocks.ts`). */
  readonly clocks?: Uint32Array;
  readonly whole: boolean;
  /** For a plan of the whole yard taken in an outpost, its site: it is put back only there (`outposts.ts`). */
  readonly site?: number;
  /** What its owner named it, as the rules clean a name (`printname.ts`); none, called by its place. */
  readonly name?: string;
}

export interface Opening {
  /** The wall tile, its neighbour on the floor, and the face of that neighbour. */
  readonly wall: number;
  readonly inner: number;
  readonly side: number;
  readonly lane: number;
  /** A short, ordered queue common to both ends of this one opening. */
  readonly cargo: Uint8Array;
  count: number;
  inward: boolean;
}

/** Kept once per saved layout. A placed floor remembers which edition it started from. */
export interface FactoryPlan {
  /** The original, even layouts connect to the floor socket. */
  readonly walls: boolean;
  readonly id: number;
  readonly version: number;
  readonly name: string;
  readonly kind: Kind;
  readonly print: Print;
}

export interface Factory {
  meter?: WallMeter;
  readonly walls: boolean;
  /** A move keeps the actual price. The first preview's free shells return zero. */
  readonly paid: number;
  plan: number;
  version: number;
  readonly yard: Yard;
  tile: number;
  readonly floor: Yard;
  readonly ports: readonly Opening[];
  /** Used only between the power and hand-off phases of one tick. */
  running: boolean;
}

export interface Yard {
  readonly land: Land;
  /** The live floors on this plot, keyed by their shell's own tile. */
  readonly factories: Map<number, Factory>;
  /** Present only on the other side of a shell. */
  inside: Factory | null;
  factorySerial: number;
  factoryPlans: FactoryPlan[];
  /** What stands on each tile (`NONE` for nothing), and which way it sends things. */
  readonly kind: Uint8Array;
  readonly dir: Uint8Array;
  /**
   * For each tile of a piece of more than one tile, where the piece's own tile is from it (`sizes.ts`:
   * every other part of the piece is kept on its own tile, once); 0 for every other tile.
   */
  readonly part: Uint8Array;
  readonly joined: Map<number, Joined>;
  /** What a belt, splitter, joiner or tunnel mouth carries, and how far across its tile, in eighths. */
  readonly item: Uint8Array;
  readonly prog: Uint8Array;
  /** The side it was handed in from: 0 for none, else 1 and the way to that tile. Only for drawing. */
  readonly via: Uint8Array;
  /**
   * A line's colour, 0 to 6; a splitter's next way out or a joiner's or opposed belt's next way in; a splitter's shut
   * ways, a bit each; and the way a splitter puts first, 1 + the way, or 0 for none, or for a sorter
   * 3 where it sends the thing it is set to to its right and 0 where to its left (`sortWay`).
   */
  readonly tint: Uint8Array;
  readonly turn: Uint8Array;
  readonly shut: Uint8Array;
  readonly first: Uint8Array;
  /**
   * On a machine with room beside its outlets, 1 to accept things there, 0 to leave its front closed.
   * A splitter's ways out turned to take things in, a bit each as `shut` has them (1 ahead, 2 left,
   * 4 right): never a shut way, nor the way it puts first. Things come in by these and from behind
   * in turn, the next of them kept in `turn` over its next way out (`inTurn`).
   * For a Leapfrog, how many tiles it skips beyond the first.
   */
  readonly ins: Uint8Array;
  /** The one thing a machine makes, a sorter sends to its side or a Leapfrog hops, or `NONE`. */
  readonly set: Uint8Array;
  /** A piece's grade, 1 to 4, or 0 for a kind that has none (and for no piece). */
  readonly grade: Uint8Array;
  /** 1 for one of the pieces a new yard has to hand: it cost nothing and gives nothing back. */
  readonly free: Uint8Array;
  /** For a tunnel, the tiles it passes under: positive at the mouth things go in at, negative at the other. */
  readonly span: Int8Array;
  /** The piece's row in `holders` (or for a tunnel's way-in mouth, in `tunnels`), or -1. */
  readonly row: Int32Array;
  /**
   * How many times each tile has been cleared (`vacate`, as taking a piece away and standing one do),
   * counting round from 255 to 0: a piece taken up, whether or not another like it is stood in its
   * place, is told from one that stayed, within a command (`history.ts`). Neither kept nor checked:
   * reading a yard back stands every piece anew.
   */
  readonly made: Uint8Array;
  holders: Holders;
  /** Each splitter's shares, by its tile (`shares.ts`); none for a splitter that sends its things in turn. */
  readonly shares: Map<number, Shares>;
  /** Each box, by its own tile (`kinds/box.ts`): the design it does and what it has made that waits to leave. */
  readonly boxes: Map<number, BoxRun>;
  tunnels: Tunnels;
  /** Which tiles power reaches, 1 for each, while `powered`; worked out again when next read after a change. */
  readonly lit: Uint8Array;
  powered: boolean;
  wire: Wire | null;
  supply: number;
  demand: number;
  /** Power put by toward the next tick the machines work, while the yard is short of it (`tick.ts`). */
  charge: number;

  /** What the board's orders are drawn from; a yard read from a view has none, and hangs no order. */
  seed: number | null;
  tick: number;
  /** The moment of Leaf's clock `tick` stands for. */
  at: number;
  /** Coins earned and not yet paid in, in thousandths; and all the yard has earned from the depot and from orders. */
  till: number;
  /** How many changes to Coins the yard has made, and how many of the goals done it has logged. */
  bank: number;
  told: number;
  away: Away | null;
  seen: Seen;
  /** Plots owned, in the order they were bought. */
  plots: Plot[];
  /**
   * The plot being cleared, one at a time, what it asks for and what has been delivered to it; the plots cleared, in
   * the order they were handed over, for good (`clearing.ts`).
   */
  clearing: {
    readonly plot: Plot;
    /** Its name: the id of the command that took it on, or for one taken on with none, `#` and the count of starts (`begun`). */
    readonly start: string;
    /** What it asks for, as the table had it when it was begun: a later change to the table does not touch it. */
    readonly want: Counts;
    readonly filled: Counts;
    /** Begun by the queue (`clearQueue`): handed over by the rules once it has all it wants. */
    readonly queued?: true;
  } | null;
  cleared: Plot[];
  /**
   * The plots lined up to be cleared after the one being cleared, in order (`clearing.ts`, with the order
   * clerk); and those the queue handed over that are not bought yet, which the page buys with the
   * member's own `buyPlot` when they are next on it.
   */
  clearQueue: Plot[];
  queueCleared: Plot[];
  /**
   * How many clearings the yard has taken on, ever: a start with no command id is named by it
   * (`start` above), so that it too has a name no other start of the yard has.
   */
  begun: number;
  /**
   * 1 for each of the land's redwoods the yard has felled (`fell`), by its place in the land's
   * `trees`. Every rule asks whether one stands on a tile through `redwoodAt`, never the land alone.
   */
  readonly felled: Uint8Array;
  /** The pieces to hand that are not standing, by kind. */
  readonly spare: Uint8Array;
  /** Its launches by kind, ever and spent, and its levels of endless research (`launches.ts`): fifteen numbers. */
  readonly launches: Launches;
  projects: ProjectBook | null;
  /** Flights and the former visitor pin kept by a yard from Sky Islands. */
  sky: Sky;
  blueprints: (Print | null)[];
  /** The player's designs, in the order they were kept (`designs.ts`); and how many they have ever kept: the next one's number. */
  designs: Design[];
  designsMade: number;
  /** What Leaf's worker measured of the player's designs, on its way: each lands at its tick (`landedNow`). */
  landing: Landing[];
  /**
   * The goals done, in the order they were done; the node in hand, or -1; the nodes waiting after it,
   * in the player's order; the research being studied and that waiting after it; and what each goal
   * not done has been given.
   */
  done: Goal[];
  hand: Goal | -1;
  queue: Goal[];
  line: Goal[];
  /** A bit for each maker and specimen discussed in Guild City. Set by Leaf. */
  makerNotes?: readonly string[];
  got: (Counts | null)[];
  /** The research gone with smog the yard was kept naming, not yet paid for (`retired.ts`): kept as it was, paid by the next command that pays the till in. */
  retired: Retired;
  board: Standing[];
  serial: number;
  /** How many standing orders have been handed over. */
  handed: number;
  swapAt: number;
  /** How many tiers back its owner has set the board (`setBoardBack`): 0, the yard's own tier, or 1. */
  boardBack: number;
  depot: Counts;
  sold: number;
  paid: number;
  /** Worked out from the goals done (`reopen`). */
  open: Open;
  news: News[];
  /**
   * The yard the last command was done in (its site; null for the home), as the rules found it before
   * doing it: for an Undo, the yard of the entry it undid. What its echo names (`FACTORY.echo`), so it
   * is told in that yard's room. Never kept.
   */
  acted: number | null;
  /** What Undo would undo, the newest last (`history.ts`). */
  history: Entry[];
  /** The inverse of each Undo, next to redo last. Shared by the home and its outposts. */
  redo: Entry[];
  /**
   * How many changes the rules have made to the yard other than running it on: each command done
   * (`play`), and each time what is open is worked out again (`reopen`, as a goal is finished).
   * Whatever is worked out from the yard and kept is kept by the yard and this. It is not written
   * or checked: a yard read afresh is another yard, and starts again.
   */
  rev: number;
  /** The player's routes between their yards, each with its carts and what they carry (`routes.ts`). */
  routes: Route[];
  /** How many routes the player has ever joined: the next one's name (`Route.id`), so no name is given twice. */
  routesMade: number;
  /** What Leaf told the yard of the world's towns as it last opened it (`towns.ts`): kept while the player has a route to a town. */
  towns: Towns;
  /** What the player has given towns' orders, by town and order (`towns.ts`). */
  gifts: Gift[];
  /** A single collection of spare depot goods before the hall opens loading docks. */
  townPickup: { readonly town: number; readonly n: number } | null;
  /** Lifetime earned and matched, in tenths of worth. Shared with the outposts. */
  townHelp: { earned: number; used: number };
  /** What the player has sold to towns' building for ever, by town (`towns.ts`). */
  built: Built[];
  /** The outpost this yard is, by its site's number; null for the home (`outposts.ts`). */
  readonly site: number | null;
  /** An outpost's home, whose clock, Coins, goals, board, blueprints and history are its own too; null for the home. */
  readonly home: Yard | null;
  /** The home's outposts, in the order they were taken, each a whole yard on its own land; none on an outpost. */
  readonly outposts: Yard[];
}

export const holders = (cap: number): Holders => ({
  size: 0,
  tile: new Int32Array(cap),
  out: new Uint8Array(cap),
  also: new Uint8Array(cap),
  more: new Uint32Array(cap),
  making: new Uint8Array(cap),
  last: new Uint8Array(cap),
  work: new Uint32Array(cap),
  mix: new Uint8Array(cap),
  idle: new Uint8Array(cap),
  open: new Uint8Array(cap),
  goods: new Uint8Array(cap),
  fuel: new Uint8Array(cap),
  kinds: new Uint8Array(cap),
  count: new Uint32Array(cap),
  stock: new Uint32Array(cap * INLINE),
  mixed: [],
  num: new Uint32Array(cap),
  den: new Uint32Array(cap),
  carry: new Uint32Array(cap),
});
export const tunnels = (cap: number): Tunnels => ({
  size: 0,
  tile: new Int32Array(cap),
  under: new Uint8Array(cap * SPAN_MOST),
  along: new Uint8Array(cap * SPAN_MOST),
});

/**
 * Room in a yard's side tables, still empty, for so many holders and tunnels: a yard read back takes
 * the room its pieces need, where rows added one by one would leave a third more as they grow by half.
 */
export function reserve(y: Yard, holderRows: number, tunnelRows: number): void {
  if (y.holders.size === 0) y.holders = holders(Math.max(16, holderRows));
  if (y.tunnels.size === 0) y.tunnels = tunnels(Math.max(8, tunnelRows));
}

/**
 * What is open to a player with so many outposts: what the goals done open, with the docks of cart
 * routes while they hold an outpost (`withDocks`), and each track of endless research raising its
 * number (`tracks.ts`). The one way it is worked out, for `reopen` and as an outpost is taken or given up.
 */
export const openFor = (y: Yard, outposts: number): Open =>
  withProjects(raisedBy(withDocks(openOf(y.done), outposts), y.launches.levels), y.projects);

/**
 * Works out again what is open, from the goals done. The depot's power, how far power reaches, how
 * much a crate holds and what a machine may make may have changed with it, so power and the plumbing
 * are worked out again when next read (`changed`). `outposts`, the player's outposts, opens the docks of
 * cart routes (`withDocks`); a state being read gives its record's count before they are read.
 */
export function reopen(y: Yard, outposts = (y.home ?? y).outposts.length): void {
  const home = y.home ?? y;
  y.open = openFor(y, outposts);
  if (y.townPickup && y.open.kinds[LOADING]) y.townPickup = null;
  // What is open is the player's: every one of their yards works its power and plumbing out again.
  for (const p of [home, ...home.outposts]) {
    p.powered = false;
    changed(p);
    for (const { floor } of p.factories.values()) {
      floor.powered = false;
      changed(floor);
    }
  }
  y.rev++;
}

/** Takes a node into hand, or with -1 none, with somewhere to count what it is given. */
export function hold(y: Yard, g: Goal | -1): void {
  y.hand = g;
  if (g >= 0) y.got[g] ??= counts();
}

/**
 * Marks the yard as changed: its plumbing is worked out afresh when next read. Every tile waiting in
 * the plumbing let go stops waiting at once: a tick under way, when a goal finished in it reopens
 * what is open (a crate may hold more), goes on with the plumbing it read, and passes no later tile
 * over that may now have room (`tick.ts`).
 */
export function changed(y: Yard): void {
  y.wire?.waiting.fill(0);
  y.wire = null;
}

/** The most a till holds, in thousandths of a Coin: past it, no Leaf reads the yard back (`decode`). */
export const TILL_MOST = 1e12;

/**
 * Puts Coins into the till, in thousandths: the one place the till grows. It holds up to `TILL_MOST`, so a yard is
 * never kept with a till its reader refuses; what would pass it (a billion Coins not yet paid in) is not kept.
 */
export function earn(y: Yard, n: number): void {
  y.till = Math.min(TILL_MOST, y.till + n);
}

/** Takes the whole Coins out of the till, and says how many. */
export function collect(y: Yard): number {
  const coins = Math.floor(y.till / MILLI);
  y.till -= coins * MILLI;
  return coins;
}

/** Takes the news a screen has not yet shown. */
export function drain(y: Yard): News[] {
  const news = y.news;
  y.news = [];
  return news;
}

// ---------- redwoods ----------

/** The redwood standing on a tile, as its place in the land's `trees`; -1 where none grows, or the yard felled it. */
export function standingTree(y: Yard, i: number): number {
  const t = y.land.tree[i] ?? -1;
  return t >= 0 && y.felled[t] !== 1 ? t : -1;
}

/** Whether a redwood stands on a tile, as the yard has it: the one way anything asks. */
export const redwoodAt = (y: Yard, i: number): boolean => standingTree(y, i) >= 0;

// ---------- rows ----------

/** Whether a kind of piece holds things, and so has a row in `holders`. */
export const holds = (k: number): boolean => HOLDS[k] === 1;

/** How much a full side table grows by: a half, so a yard of nothing but crates stays under a megabyte. */
const grown = (size: number): number => Math.ceil(size * 1.5);

/**
 * The row in `holders` of the piece on a tile, or -1 for a kind that holds nothing. `row` holds a
 * holder's row for some kinds and a tunnel's for another: it is read only through this and `tunnelOf`.
 */
export const holderOf = (y: Yard, i: number): number => (holds(y.kind[i] ?? NONE) ? (y.row[i] ?? -1) : -1);
/** The row in `tunnels` of the tunnel going in on a tile (its way-in mouth), or -1 for anything else. */
export const tunnelOf = (y: Yard, i: number): number =>
  SPANS[y.kind[i] ?? NONE] === 1 && (y.span[i] ?? 0) > 0 ? (y.row[i] ?? -1) : -1;

/** The holders' parts of one number a row, as `holderRow` grows the table and `dropRow` moves the last row: all but `stock`. */
const ROW_PARTS = [
  "tile",
  "out",
  "also",
  "more",
  "making",
  "last",
  "work",
  "mix",
  "idle",
  "open",
  "goods",
  "fuel",
  "kinds",
  "count",
  "num",
  "den",
  "carry",
] as const;

/** A new row in a side table for the piece on a tile, the table grown if it is full. */
export function holderRow(y: Yard, tile: number): number {
  let h = y.holders;
  if (h.size === h.tile.length) {
    const bigger = holders(grown(h.size));
    for (const key of [...ROW_PARTS, "stock"] as const) bigger[key].set(h[key]);
    bigger.mixed = h.mixed;
    bigger.size = h.size;
    y.holders = h = bigger;
  }
  const r = h.size++;
  h.tile[r] = tile;
  h.out[r] = NONE;
  h.also[r] = NONE;
  h.more[r] = 0;
  h.making[r] = NONE;
  h.last[r] = NONE;
  h.work[r] = 0;
  h.mix[r] = 0;
  h.idle[r] = 0;
  h.open[r] = 1;
  h.goods[r] = 0;
  h.fuel[r] = 0;
  h.kinds[r] = 0;
  h.count[r] = 0;
  h.num[r] = 0;
  h.den[r] = 0;
  h.carry[r] = 0;
  h.stock.fill(0, r * INLINE, (r + 1) * INLINE);
  const kind = y.kind[tile] ?? NONE;
  if (kind === CRATE) h.mixed[r] = mixedStock(Math.max(CRATE_MOST, y.open.crate));
  else if ((INPUT_STACKS[kind] ?? 0) > INLINE) h.mixed[r] = new Uint16Array(ITEM_COUNT);
  return r;
}

/** A new row in `tunnels` for the tunnel going in on a tile, the table grown if it is full. */
export function tunnelRow(y: Yard, tile: number): number {
  let t = y.tunnels;
  if (t.size === t.tile.length) {
    const bigger = tunnels(grown(t.size));
    for (const key of ["tile", "under", "along"] as const) bigger[key].set(t[key]);
    bigger.size = t.size;
    y.tunnels = t = bigger;
  }
  const r = t.size++;
  t.tile[r] = tile;
  t.under.fill(NONE, r * SPAN_MOST, (r + 1) * SPAN_MOST);
  t.along.fill(0, r * SPAN_MOST, (r + 1) * SPAN_MOST);
  y.row[tile] = r;
  return r;
}

export function dropHolder(y: Yard, r: number): void {
  const h = y.holders;
  const last = --h.size;
  if (r !== last) {
    for (const key of ROW_PARTS) h[key][r] = h[key][last] ?? 0;
    h.stock.copyWithin(r * INLINE, last * INLINE, (last + 1) * INLINE);
    if (r < h.mixed.length || last < h.mixed.length) h.mixed[r] = h.mixed[last];
    const tile = h.tile[r] ?? 0;
    if (tile >= 0) y.row[tile] = r;
    else {
      const group = y.joined.get(~tile);
      if (group) group.r = r;
    }
  }
  if (last < h.mixed.length) h.mixed.length = last;
}

/** Gives back the row of the piece on a tile: the last row takes its place, so the rows stay packed. */
export function dropRow(y: Yard, tile: number): void {
  const r = y.row[tile] ?? -1;
  y.row[tile] = -1;
  if (r < 0) return;
  if (holds(y.kind[tile] ?? NONE)) {
    dropHolder(y, r);
  } else {
    const t = y.tunnels;
    const last = --t.size;
    if (r !== last) {
      t.tile[r] = t.tile[last] ?? 0;
      t.under.copyWithin(r * SPAN_MOST, last * SPAN_MOST, (last + 1) * SPAN_MOST);
      t.along.copyWithin(r * SPAN_MOST, last * SPAN_MOST, (last + 1) * SPAN_MOST);
      y.row[t.tile[r] ?? 0] = r;
    }
  }
}

/** Add a delivery or restore a stack from a save. */
export function put(h: Holders, r: number, n: number, c = 1): void {
  addStock(h, r, n, c);
  h.idle[r] = 0;
}
export function take(h: Holders, r: number, n: number, c = 1): void {
  if (c > 0) addStock(h, r, n, -c);
}
/** Whether a holder's row holds all a recipe takes. */
export function enough(h: Holders, r: number, recipe: Recipe): boolean {
  for (let p = 0; p < recipe.from.length; p++)
    if (held(h, r, recipe.from[p] ?? 0) < (recipe.need[p] ?? 1)) return false;
  return true;
}

// ---------- pieces on tiles ----------

/**
 * Sets a new piece of a kind down on a tile, facing a way, at a grade if its kind has one, with a row
 * if it needs one; one of more than one tile over every tile it covers (`cover`), which are on the map.
 */
export function place(y: Yard, i: number, k: Kind, d: number, g = 1): void {
  vacate(y, i);
  y.kind[i] = k;
  y.dir[i] = d;
  y.grade[i] = gradeOf(k, g);
  if (holds(k)) y.row[i] = holderRow(y, i);
  if ((FACING[k]?.[d & 3]?.dx.length ?? 1) > 1) cover(y, i, k, d & 3);
}

/** Lays the piece of more than one tile standing on its own tile `i` over the rest of its tiles, each cleared first: each takes its kind and where its own tile is, and nothing else (`layOver`). */
export function cover(y: Yard, i: number, k: number, d: number): void {
  const f = FACING[k]?.[d & 3];
  if (!f) return;
  const w = y.land.w;
  for (let t = 1; t < f.dx.length; t++) vacate(y, i + (f.dx[t] ?? 0) + (f.dy[t] ?? 0) * w);
  layOver(y.kind, y.part, w, i, k, d);
}

/**
 * Lets go of the tiles the piece of more than one tile on its own tile `i` covers, but its own, which
 * keeps all of it, what it holds and its row: to be laid over its tiles again (`cover`) as it then faces.
 */
export function uncover(y: Yard, i: number): void {
  const f = FACING[y.kind[i] ?? NONE]?.[(y.dir[i] ?? 0) & 3];
  for (let t = 1; t < (f?.dx.length ?? 0); t++) clearTile(y, i + (f?.dx[t] ?? 0) + (f?.dy[t] ?? 0) * y.land.w);
}

/**
 * Turns the piece on its own tile `i` to face `d`, what it holds and its row kept: the one way a
 * standing piece is turned, by a turn and by one of its kind laid over it. One of more than one tile
 * comes off the tiles it covered and over those it covers turned, which are clear.
 */
export function face(y: Yard, i: number, d: number): void {
  uncover(y, i);
  cover(y, i, y.kind[i] ?? NONE, d & 3);
  y.dir[i] = d;
}

/** Takes whatever stands on a tile away, row and all, leaving it as new ground: every tile of a piece of more than one. */
export function vacate(y: Yard, i: number): void {
  if ((y.part[i] ?? 0) === 0) {
    clearTile(y, i);
    return;
  }
  const own = pieceOf(y, i);
  const f = FACING[y.kind[own] ?? NONE]?.[(y.dir[own] ?? 0) & 3];
  for (let t = 1; t < (f?.dx.length ?? 0); t++) clearTile(y, own + (f?.dx[t] ?? 0) + (f?.dy[t] ?? 0) * y.land.w);
  clearTile(y, own);
}

/** Clears one tile, its row given back. */
function clearTile(y: Yard, i: number): void {
  dropRow(y, i);
  y.part[i] = 0;
  y.made[i] = ((y.made[i] ?? 0) + 1) & 255;
  y.kind[i] = NONE;
  y.dir[i] = 0;
  y.item[i] = NONE;
  y.prog[i] = 0;
  y.via[i] = 0;
  y.tint[i] = 0;
  y.turn[i] = 0;
  y.shut[i] = 0;
  y.first[i] = 0;
  y.ins[i] = 0;
  y.set[i] = NONE;
  y.grade[i] = 0;
  y.free[i] = 0;
  y.span[i] = 0;
  y.shares.delete(i);
  y.boxes.delete(i);
  y.factories.delete(i);
}

/** An Arm keeps its pickup in the bits a splitter uses for its shut ways. */
export function shutTo(y: Yard, i: number, shut: number): void {
  if (y.shut[i] === shut) return;
  if (y.kind[i] === LEAPFROG) {
    pickupTo(y, i, holderOf(y, i), shut, NONE);
    changed(y);
  } else y.shut[i] = shut;
}

/** Sets a machine's front inputs or a splitter's ways in; with none left, its next way in goes from `turn` too (`kinds/splitter.ts`). Who takes from whom changes, so the plumbing is worked out again. */
export function insTo(y: Yard, i: number, ins: number): void {
  if (y.ins[i] === ins) return;
  if (y.kind[i] === LEAPFROG) retarget(y, i, holderOf(y, i), reachForHop(ins), NONE);
  y.ins[i] = ins;
  if (ins === 0 && !y.part[i]) y.turn[i] = (y.turn[i] ?? 0) & 3;
  changed(y);
}

/**
 * The bytes a yard holds in memory: every typed array it reaches, through its side tables, its
 * plumbing, its orders and its records, each once; not its land, which yards share.
 */
export function bytesHeld(y: Yard): number {
  const seen = new Set<ArrayBufferView>();
  // Not the land, which every yard on it shares, nor an outpost's way back to its home: its outposts are walked from it.
  const walk = (v: unknown): void => {
    if (ArrayBuffer.isView(v)) seen.add(v);
    else if (Array.isArray(v)) for (const part of v) walk(part);
    else if (typeof v === "object" && v !== null)
      for (const [key, part] of Object.entries(v)) {
        if (key === "factories" && part instanceof Map) {
          for (const f of part.values()) walk(f);
        } else if (key !== "land" && key !== "home" && key !== "inside" && key !== "yard" && key !== "factories")
          walk(part);
      }
  };
  walk(y);
  let n = 0;
  for (const a of seen) n += a.byteLength;
  return n;
}
