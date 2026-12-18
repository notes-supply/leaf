/**
 * Every command a player gives the yard, in one table (`COMMANDS`): for each, what it needs
 * unlocked, the code it is refused with, how it is read off the wire (each field checked), how it is
 * written onto it, and what it does to a yard at its tick. A new command is one entry here.
 *
 * On the wire things, kinds, plots and goals go by their names; everywhere else they are numbers.
 */
import { LOGGED } from "@sequoia-leaf/core";

import {
  at,
  build,
  buyPlot,
  type Dir,
  fell,
  isDir,
  remove,
  setFirst,
  setFrontInputs,
  setHop,
  setIn,
  setMouth,
  setRecipe,
  setSharesAt,
  setWay,
  tipOut,
  turn,
} from "./build.ts";
import {
  clearRefusal,
  handClearing,
  lineUp,
  lineUpRefusal,
  QUEUE_MOST,
  queueResumes,
  stopClearing,
  takeClearing,
} from "./clearing.ts";
import { CLEAR_LINE } from "./clearline.ts";
import {
  asClock,
  type Clock,
  clockIn,
  clocksRefusal,
  eachOn,
  eachRefusal,
  placeClocks,
  setClocks,
  setEach,
} from "./clocks.ts";
import { DESIGN_ID_MOST, STAND_MOST } from "./content/machines.ts";
import { CRATE_COMMANDS, type CrateCarries } from "./crates.ts";
import { DESIGN_COMMANDS, type DesignCarries } from "./designcommands.ts";
import { printPieces } from "./designs.ts";
import { type Did, done, doneUnless, payIn, priced, refunded, spent, type Turned } from "./did.ts";
import { buildFactory, FACTORY_COMMANDS, type FactoryCarries } from "./factoryplans.ts";
import {
  type At,
  type Fields,
  fieldsOf,
  gradeOf,
  handOverOf,
  isRecord,
  itemAt,
  legOnWire,
  listOf,
  named,
  nodeOf,
  oneClearing,
  orderOf,
  readLeg,
  readPiece,
  researchOf,
  spot,
  TILES,
  tilesOnWire,
  whole,
  withWas,
  writeClearing,
  writeHandOver,
  writeItem,
} from "./fields.ts";
import { dismantleIds, shellPrice } from "./floors.ts";
import { isId, reverse } from "./history.ts";
import { joinMachines } from "./joined.ts";
import { type Hop, isHopReach, isPickup } from "./kinds/hop.ts";
import { RULES } from "./kinds/list.ts";
import { isPlotId, plotNamed, XY_MOST } from "./land.ts";
import { paint } from "./lines.ts";
import {
  BOARD_BACK_MOST,
  boardBackRefusal,
  claim,
  queue,
  queueRefusal,
  setBoardBack,
  study,
  studyRefusal,
  swap,
  takeNode,
  takeRefusal,
  unqueue,
  unstudy,
} from "./orders.ts";
import { yardAt } from "./outposts.ts";
import { clear, copyOf, move, type Piece, placed, priceOf, stand } from "./pieces.ts";
import { PRINT_COMMANDS, type PrintCarries } from "./printcommands.ts";
import { FUND_STAGE, OPEN_DECK, type ProjectCarries } from "./projectcommands.ts";
import { type Raise, raiseWire, upgradeAs } from "./raised.ts";
import { RAISE_TRACK, type TrackCarries } from "./raisetrack.ts";
import { REASON } from "./reasons.ts";
import { type Leg, legPiece } from "./route.ts";
import { buyCart, CARTS_MOST, changeDrop, joinYards, queueAtDock, routeNamed, sendToTown } from "./routes.ts";
import { packShares, SHARE_MOST } from "./shares.ts";
import type { SkyCarries } from "./skycommands.ts";
import { SORTER_COMMANDS, type SorterCarries } from "./sorters.ts";
import { STUDY_COMMANDS, type StudyCarries } from "./studies.ts";
import {
  BOX,
  type Goal,
  GOALS,
  isFactory,
  type Item,
  itemName,
  type Kind,
  kindName,
  kindNamed,
  LEAPFROG,
  type Lock,
  locked,
  MILLI,
  type Plot,
  TINTS,
} from "./tables.ts";
import { townPickup } from "./towns.ts";
import { type Buyer, dispatch } from "./trade.ts";
import { placeYard, yardPlan } from "./whole.ts";
import type { Yard } from "./yard.ts";

/** What each command carries, by its name; the sorter's are in `sorters.ts`, the crate's in `crates.ts`, those that keep blueprints in `printcommands.ts`, those that keep designs in `designcommands.ts`, and raising a track of endless research in `raisetrack.ts`. */
interface Carries
  extends
    SorterCarries,
    CrateCarries,
    StudyCarries,
    PrintCarries,
    FactoryCarries,
    DesignCarries,
    ProjectCarries,
    TrackCarries,
    SkyCarries {
  /** `clock`: what the piece runs at, as far as the yard allows it (`placeClocks`): Another's, of the piece it was picked from. */
  build: At &
    Hop & {
      readonly kind: Kind;
      readonly dir: Dir;
      readonly grade: number;
      readonly right?: boolean;
      readonly clock?: Clock;
      /** For a box, the design it does, by its number (`boxes.ts`). */
      readonly design?: number;
      readonly version?: number;
      /** Required for a Factory, whose price changes with each purchase. */
      readonly price?: number;
    };
  lay: { readonly legs: readonly Leg[]; readonly turn?: At & { readonly dir: Dir } };
  stand: { readonly pieces: readonly Piece[]; readonly price?: number };
  placeBlueprint: At & { readonly slot: number; readonly turns: Dir; readonly price?: number };
  move: At & { readonly tiles: readonly number[]; readonly turns: Dir };
  copy: At & { readonly tiles: readonly number[]; readonly turns: Dir; readonly price?: number };
  remove: At & Removal;
  clear: Removal & { readonly tiles: readonly number[] };
  /** Any tile of a belt line: every item riding on the line goes (`clearline.ts`). */
  clearLine: At;
  /**
   * With `grade`, raised to it, not the highest; for one tile (a card's Upgrade) with no tool. At the
   * price the player was shown for the whole of it: refused if it is not the price now.
   */
  upgrade: { readonly tiles: readonly number[]; readonly raise?: Raise; readonly price: number };
  turn: At & { readonly dir: Dir };
  /**
   * Sets the pieces with a clock on some tiles (one, or a selection) to `n/d` of their grade's pace,
   * in its lowest terms (`clocks.ts`): all of them or none.
   */
  clock: { readonly tiles: readonly number[]; readonly n: number; readonly d: number };
  /**
   * Sets pieces each to a clock of its own: the piece on `tiles[k]` to `each[k]` (a card's Match on a
   * selection, each piece to what it did). Every tile a piece with a clock, no piece twice; all of
   * them or none, by the clock command's rule (`clocks.ts`).
   */
  clocks: { readonly tiles: readonly number[]; readonly each: readonly Clock[] };
  /** `onto`: the stroke this adds to, by its first command's id: the newest entry (`history.ts`). */
  paint: At & { readonly tint: number; readonly onto?: string };
  /** `was`: for a launch pad, the rocket its card showed it set to, by what it counts as (`kinds/launchpad.ts`). */
  recipe: At & { readonly item: Item | null; readonly was?: Item };
  tipOut: At & { readonly item: Item | null };
  hop: At & Hop;
  joinMachines: At & { readonly on: boolean };
  frontInputs: At & { readonly on: boolean };
  way: At & { readonly way: number; readonly open: boolean };
  first: At & { readonly way: number | null };
  wayIn: At & { readonly way: number; readonly on: boolean };
  /** A splitter's shares, ahead, left and right, each a whole number to `SHARE_MOST`, or none to send in turn; `spill`: a way that cannot take its thing gives it to the next that can (`shares.ts`). */
  shares: At & { readonly each: readonly [number, number, number] | null; readonly spill: boolean };
  mouth: At & { readonly dir: Dir; readonly open: boolean };
  /** At the price the player was shown: refused if it is not the price now. */
  buyPlot: { readonly plot: string; readonly price: number };
  /**
   * Takes on clearing a plot; hands the clearing over once it has all it wants; or stops it
   * (`clearing.ts`): each of the last two by the clearing's plot and the number it was begun as,
   * refused if that is not the clearing being done.
   */
  clearPlot: { readonly plot: string };
  handClearing: { readonly plot: string; readonly start: string };
  /** The plots to clear after the one being cleared, in order, with the order clerk (`clearing.ts`): none empties the queue. */
  clearQueue: { readonly plots: readonly string[] };
  stopClearing: { readonly plot: string; readonly start: string };
  /** Any tile of the redwood, and the price the player was shown. */
  fell: At & { readonly price: number };
  take: { readonly node: Goal };
  queue: { readonly node: Goal };
  unqueue: { readonly node: Goal };
  study: { readonly research: Goal };
  unstudy: { readonly research: Goal };
  swap: { readonly order: number };
  /**
   * `auto`: sent by the page by itself (`Game.chore`). Refused `locked` unless the yard has unlocked it
   * (`Unlocks.autohand`); done, it does to the yard just what one not marked does.
   */
  handOver: { readonly order: number; readonly auto?: true };
  /** How many tiers back the board draws new orders as: 0, the yard's own tier, up to `BOARD_BACK_MOST`. */
  boardBack: { readonly back: number };
  /** Sends the loading dock on the tile to a town by cart (`routes.ts`, `sendToTown`): the town by its place in the world's towns. */
  send: At & { readonly town: number };
  townPickup: { readonly town: number; readonly n: number; readonly send: boolean };
  dispatch: At & Buyer & { readonly price: number };
  /**
   * Joins the loading dock on the tile to a cart dock in another of the player's yards by cart (`routes.ts`,
   * `joinYards`): that yard by its site (`to`, null the home) and the cart dock by its tile there (`drop`).
   */
  join: At & { readonly to: number | null; readonly drop: At };
  queueAtDock: { readonly route: number };
  changeDock: { readonly route: number; readonly drop: At; readonly swap: number | null };
  /** One or more carts for a route at the total shown. Older pages send no count and buy one. */
  cart: { readonly route: number; readonly price: number; readonly count?: number };
  // Nothing: it pays the till in.
  collect: object;
  /**
   * `entry`: the newest entry, as the page shows it, by the id of the command that made it. On the
   * wire `id` is each command's own, so the entry has a name of its own.
   */
  undo: { readonly entry: string };
  redo: { readonly entry: string };
}
// The retired island rules still describe their acts, but neither is a command the game can send or play.
type Name = Exclude<keyof Carries, keyof SkyCarries>;

/** One command, with things, kinds, plots and goals as numbers. */
export type ActOf<D extends keyof Carries> = { readonly do: D } & Carries[D];
/** Everything a player does to the yard. */
export type Act = { [D in Name]: ActOf<D> }[Name];

/** A command as it goes on the wire: what was done, with every thing, kind, plot and goal by its name. */
export type Wired = { readonly do: Act["do"]; readonly [field: string]: unknown };

/** The code a command is refused with when it needs what the yard has not unlocked: a tool, or putting a way first. */
export const LOCKED = "locked";

const goalId = (g: Goal): string => GOALS[g]?.id ?? "";

/** One command's entry in the table. */
export interface Spec<D extends keyof Carries> {
  /** The code it is refused with, but for wanting an unlock (`LOCKED`); none for one never refused. */
  readonly refused: string | null;
  /** What it needs unlocked (asked of `locked`): its tool, or putting a way first. */
  readonly lock?: (a: ActOf<D>) => Lock | null;
  /** Reads it off the wire, every field checked; null for anything else. */
  readonly read: (v: Record<string, unknown>, f: Fields) => ActOf<D> | null;
  /** What it carries as the wire names it. */
  readonly write: (a: ActOf<D>) => Record<string, unknown>;
  /** Does it to a yard at its tick, with `coins` to spend (the purse's and the till's whole Coins), its id `id` ("" for none). Nothing changes unless it is done. */
  readonly act: (y: Yard, a: ActOf<D>, coins: number, no: (why: string) => Turned, id: string) => Did;
}

const needs = (lock: Lock) => (): Lock | null => lock;

/** Both buttons name the exact entry shown. The inverse takes this press's own id. */
function historyCommand<D extends "undo" | "redo">(direction: D): Spec<D> {
  return {
    refused: `cannot_${direction}`,
    read: (v) => (isId(v.entry) ? { do: direction, entry: v.entry } : null),
    write: (a) => ({ entry: a.entry }),
    act: (y, a, coins, no, id) => {
      const did = reverse(y, direction, a.entry, coins, id);
      return did.ok ? done(priced(y, -did.coins, REASON[direction], REASON[direction])) : no(did.why);
    },
  };
}

/** The highest site or town a command may name: as many as the plan's ids can be. */
const SITE_MOST = 0xffffffff;

interface Removal {
  /** The occupied floors the player agreed to dismantle. Empty machines need no confirmation. */
  readonly dismantle?: readonly number[];
}
function readRemoval(value: unknown, most: number): Removal | null {
  if (value === undefined) return {};
  const ids = listOf(value, most, (v) => (whole(v, SITE_MOST) && v > 0 ? v : null));
  return ids?.length ? { dismantle: ids } : null;
}

function confirmed(y: Yard, tiles: readonly number[], ids: readonly number[]): boolean {
  const now = dismantleIds(y, tiles);
  return now.length === ids.length && now.every((id, i) => ids[i] === id);
}

const changedRemoval = "The machines changed. Check them before removing them.";

/** Does `f` to the plot of the yard's land a command names by its id: refused where the land has none. */
function onPlot(y: Yard, id: string, no: (why: string) => Turned, f: (p: Plot) => Did): Did {
  const p = plotNamed(y.land, id);
  return p === null ? no("There is no such plot") : f(p);
}

/** Another carries both distances and the filter. A card press can change one alone. */
function readHop(v: Record<string, unknown>, f: Fields): Hop | null {
  if (v.pickup !== undefined && !isPickup(v.pickup)) return null;
  if (v.reach !== undefined && !isHopReach(v.reach)) return null;
  if (v.item !== undefined && f.item === undefined) return null;
  return {
    ...(v.pickup === undefined ? {} : { pickup: v.pickup }),
    ...(v.reach === undefined ? {} : { reach: v.reach }),
    ...(f.item === undefined ? {} : { item: f.item }),
  };
}

const writeHop = (a: Hop) => ({
  ...(a.pickup === undefined ? {} : { pickup: a.pickup }),
  ...(a.reach === undefined ? {} : { reach: a.reach }),
  ...(a.item === undefined ? {} : { item: a.item === null ? null : itemName(a.item) }),
});

const changedPrice = "The Modular Machine price changed. Check the cost and place it again.";
const shownPrice = (price: unknown) => (typeof price === "number" && Number.isSafeInteger(price) ? { price } : {});
// Include machines inside the shells, discounts for spare parts and each price step.
// Older pages could only place free shells. Never charge for those presses.
function stalePrice(y: Yard, pieces: readonly Piece[], shown: number | undefined): boolean {
  return pieces.some((p) => isFactory(p.kind)) && shown !== priceOf(y, pieces);
}

/** Every command, by its name. */
export const COMMANDS: { readonly [D in Name]: Spec<D> } = {
  build: {
    refused: "cannot_build",
    read: (v, f) => {
      const k = kindNamed(v.kind);
      const grade = gradeOf(v.grade);
      // Which side a sorter sends to is said for a kind that has a side alone, and kept as it is where it is not said.
      const side = k !== null && RULES[k]?.set.side && typeof v.right === "boolean" ? { right: v.right } : {};
      const hop = k === LEAPFROG ? readHop(v, f) : {};
      const clock = v.clock === undefined ? undefined : clockIn(v.clock);
      // A box names the design it does.
      const modular = k !== null && isFactory(k);
      if (
        modular &&
        v.design !== undefined &&
        (!whole(v.design, 0xffffffff) || !v.design || !whole(v.version, 0xffffffff))
      )
        return null;
      const design =
        modular && typeof v.design === "number" && typeof v.version === "number"
          ? { design: v.design, version: v.version }
          : k === BOX && whole(v.design, DESIGN_ID_MOST)
            ? { design: v.design }
            : {};
      return f.spot && k !== null && isDir(v.dir) && grade !== null && clock !== null && hop !== null
        ? {
            do: "build",
            kind: k,
            dir: v.dir,
            grade,
            ...side,
            ...hop,
            ...(clock ? { clock } : {}),
            ...design,
            ...(modular ? shownPrice(v.price) : {}),
            ...f.spot,
          }
        : null;
    },
    write: (a) => ({
      kind: kindName(a.kind),
      ...spot(a),
      dir: a.dir,
      ...(a.grade === 1 ? {} : { grade: a.grade }),
      ...(a.right === undefined ? {} : { right: a.right }),
      ...writeHop(a),
      ...(a.clock === undefined ? {} : { clock: { n: a.clock.n, d: a.clock.d } }),
      ...(a.design === undefined ? {} : { design: a.design }),
      ...(a.version === undefined ? {} : { version: a.version }),
      ...shownPrice(a.price),
    }),
    act: (y, a, coins, no) => {
      if (isFactory(a.kind) && (a.price === undefined || (a.design === undefined && a.price !== shellPrice(y, a.kind))))
        return no(changedPrice);
      const did =
        isFactory(a.kind) && a.design !== undefined
          ? buildFactory(y, a.kind, a.x, a.y, a.dir, a.design, coins, a.version, a.price)
          : build(y, a.kind, a.x, a.y, a.dir, coins, {
              grade: a.grade,
              ...(a.right === undefined ? {} : { right: a.right }),
              ...(a.pickup === undefined ? {} : { pickup: a.pickup }),
              ...(a.reach === undefined ? {} : { reach: a.reach }),
              ...(a.item === undefined ? {} : { item: a.item }),
              ...(a.design === undefined ? {} : { design: a.design }),
            });
      if (did.ok && a.clock) placeClocks(y, [[at(y, a.x, a.y), a.clock]]);
      return did.ok ? done(priced(y, did.cost, REASON.build)) : no(did.why);
    },
  },
  lay: {
    refused: "cannot_lay",
    read: (v) => {
      const legs = listOf(v.legs, TILES, readLeg);
      if (!legs) return null;
      const t = v.turn;
      if (t === undefined) return { do: "lay", legs };
      if (!isRecord(t) || !whole(t.x, XY_MOST) || !whole(t.y, XY_MOST) || !isDir(t.dir)) return null;
      return { do: "lay", legs, turn: { x: t.x, y: t.y, dir: t.dir } };
    },
    write: (a) => ({
      legs: a.legs.map(legOnWire),
      ...(a.turn ? { turn: { x: a.turn.x, y: a.turn.y, dir: a.turn.dir } } : {}),
    }),
    act: (y, a, coins, no) => {
      // A run stands its legs as pieces made of what a leg holds, and nothing else.
      const did = stand(y, a.legs.map(legPiece), coins, true, a.turn);
      return did.ok ? done(priced(y, did.cost, REASON.lay)) : no(did.why);
    },
  },
  stand: {
    refused: "cannot_stand",
    // One piece stood is a piece built: it is of no tool.
    lock: (a) => (a.pieces.length === 1 ? null : { use: "select" }),
    read: (v) => {
      const pieces = listOf(v.pieces, STAND_MOST, (p) => readPiece(p));
      return pieces && { do: "stand", pieces, ...shownPrice(v.price) };
    },
    write: (a) => ({ pieces: a.pieces.map(named), ...shownPrice(a.price) }),
    act: (y, a, coins, no) => {
      if (stalePrice(y, a.pieces, a.price)) return no(changedPrice);
      const did = stand(y, a.pieces, coins);
      return did.ok ? done(priced(y, did.cost, REASON.build)) : no(did.why);
    },
  },
  placeBlueprint: {
    refused: "cannot_place_blueprint",
    lock: needs({ use: "select" }),
    read: (v, f) =>
      f.spot && f.slot !== null && isDir(v.turns)
        ? { do: "placeBlueprint", slot: f.slot, turns: v.turns, ...f.spot, ...shownPrice(v.price) }
        : null,
    write: (a) => ({ slot: a.slot, turns: a.turns, ...spot(a), ...shownPrice(a.price) }),
    act: (y, a, coins, no) => {
      const print = y.blueprints[a.slot];
      // A plan of the whole yard goes back where it was taken, however it is aimed, and makes the yard its layout.
      if (!print) return no("There is no blueprint there");
      // Each box in it does the player's design its mark names (`designs.ts`).
      const kept = printPieces(y, print);
      if (typeof kept === "string") return no(kept);
      if (print.whole) {
        if ((print.site ?? null) !== y.site) return no("That plan is of another of your yards");
        const plan = yardPlan(y, print, kept);
        if (print.interiors && a.price !== plan.price) return no(changedPrice);
        const did = placeYard(y, print, coins, plan);
        return did.ok ? done(priced(y, did.cost, REASON.build, REASON.remove)) : no(did.why);
      }
      const pieces = placed(kept, a.turns, a.x, a.y);
      if (print.interiors && stalePrice(y, pieces, a.price)) return no(changedPrice);
      const did = stand(y, pieces, coins);
      return did.ok ? done(priced(y, did.cost, REASON.build)) : no(did.why);
    },
  },
  move: {
    refused: "cannot_move",
    lock: needs({ use: "select" }),
    read: (v, f) =>
      f.spot && f.tiles && isDir(v.turns) ? { do: "move", tiles: f.tiles, turns: v.turns, ...f.spot } : null,
    write: (a) => ({ tiles: tilesOnWire(a.tiles), turns: a.turns, ...spot(a) }),
    act: (y, a, _coins, no) => doneUnless(move(y, a.tiles, a.turns, a.x, a.y), no),
  },
  copy: {
    refused: "cannot_copy",
    lock: needs({ use: "select" }),
    read: (v, f) =>
      f.spot && f.tiles && isDir(v.turns)
        ? { do: "copy", tiles: f.tiles, turns: v.turns, ...f.spot, ...shownPrice(v.price) }
        : null,
    write: (a) => ({ tiles: tilesOnWire(a.tiles), turns: a.turns, ...spot(a), ...shownPrice(a.price) }),
    act: (y, a, coins, no) => {
      const pieces = copyOf(y, a.tiles, a.turns, a.x, a.y);
      if (!pieces) return no("There is nothing here to copy");
      if (stalePrice(y, pieces, a.price)) return no(changedPrice);
      const did = stand(y, pieces, coins);
      return did.ok ? done(priced(y, did.cost, REASON.build)) : no(did.why);
    },
  },
  remove: {
    refused: "nothing_to_take_away",
    read: (v, f) => {
      const consent = readRemoval(v.dismantle, 1);
      return f.spot && consent && { do: "remove", ...f.spot, ...consent };
    },
    write: (a) => ({ ...spot(a), ...(a.dismantle && { dismantle: a.dismantle }) }),
    act: (y, a, _coins, no) => {
      if (y.joined.has(at(y, a.x, a.y))) return no("Split these machines first");
      if (a.dismantle && !confirmed(y, [at(y, a.x, a.y)], a.dismantle)) return no(changedRemoval);
      return refunded(y, remove(y, a.x, a.y, !!a.dismantle), no);
    },
  },
  clear: {
    refused: "nothing_to_clear",
    lock: needs({ use: "select" }),
    read: (v, f) => {
      const consent = readRemoval(v.dismantle, f.tiles?.length ?? 0);
      return f.tiles && consent && { do: "clear", tiles: f.tiles, ...consent };
    },
    write: (a) => ({ tiles: tilesOnWire(a.tiles), ...(a.dismantle && { dismantle: a.dismantle }) }),
    act: (y, a, _coins, no) => {
      if (a.dismantle && !confirmed(y, a.tiles, a.dismantle)) return no(changedRemoval);
      return refunded(y, clear(y, a.tiles, !!a.dismantle), no);
    },
  },
  clearLine: CLEAR_LINE,
  upgrade: {
    refused: "cannot_upgrade",
    lock: (a) => (a.raise && a.tiles.length === 1 ? null : { use: "upgrade" }),
    // An Upgrade with no price (from a page before prices were sent) does not read, and is refused, as a fell's.
    read: (_v, f) =>
      f.tiles && f.raise && f.price !== null ? { do: "upgrade", tiles: f.tiles, ...f.raise, price: f.price } : null,
    write: ({ tiles, raise, price }) => ({ tiles: tilesOnWire(tiles), ...raiseWire(raise), price }),
    act: (y, a, coins, no) => spent(y, upgradeAs(y, a.tiles, a.price, coins, a.raise), REASON.upgrade, no),
  },
  ...FACTORY_COMMANDS,
  ...PRINT_COMMANDS,
  ...DESIGN_COMMANDS,
  turn: {
    refused: "cannot_turn",
    read: (v, f) => (f.spot && isDir(v.dir) ? { do: "turn", dir: v.dir, ...f.spot } : null),
    write: (a) => ({ dir: a.dir, ...spot(a) }),
    act: (y, a, _coins, no) => (turn(y, a.x, a.y, a.dir) ? done() : no("That cannot be turned")),
  },
  clock: {
    refused: "cannot_clock",
    lock: (a) => (a.n < a.d ? { underclock: true } : a.n > a.d ? { overclock: true } : null),
    read: (v, f) => {
      const c = asClock(v.n, v.d);
      return f.tiles && c ? { do: "clock", tiles: f.tiles, n: c.n, d: c.d } : null;
    },
    write: (a) => ({ tiles: tilesOnWire(a.tiles), n: a.n, d: a.d }),
    act: (y, a, _coins, no) => doneUnless(clocksRefusal(y, a.tiles, a), no, () => setClocks(y, a.tiles, a)),
  },
  clocks: {
    refused: "cannot_clock",
    // Below 100% first, as the clock command asks; where some are above it too, that is asked as it is done.
    lock: (a) =>
      a.each.some((c) => c.n < c.d) ? { underclock: true } : a.each.some((c) => c.n > c.d) ? { overclock: true } : null,
    read: (v, f) => {
      const each = Array.isArray(v.each) ? v.each.map(clockIn) : [];
      const clocks = each.filter((c) => c !== null);
      return f.tiles && clocks.length === each.length && each.length === f.tiles.length && each.length > 0
        ? { do: "clocks", tiles: f.tiles, each: clocks }
        : null;
    },
    write: (a) => ({ tiles: tilesOnWire(a.tiles), each: a.each.map((c) => ({ n: c.n, d: c.d })) }),
    act: (y, a, _coins, no) => {
      const asked = eachOn(y, a.tiles, a.each);
      if (!asked) return no("There is nothing here with a clock");
      const above = a.each.some((c) => c.n > c.d) ? locked(y.open, { overclock: true }) : null;
      return doneUnless(above ?? eachRefusal(y, asked), no, () => setEach(y, asked));
    },
  },
  paint: {
    refused: "nothing_to_paint",
    lock: needs({ use: "paint" }),
    read: (v, f) =>
      f.spot && whole(v.tint, TINTS) && (v.onto === undefined || isId(v.onto))
        ? { do: "paint", tint: v.tint, ...(v.onto === undefined ? {} : { onto: v.onto }), ...f.spot }
        : null,
    write: (a) => ({ tint: a.tint, ...spot(a), ...(a.onto === undefined ? {} : { onto: a.onto }) }),
    act: (y, a, _coins, no) => (paint(y, at(y, a.x, a.y), a.tint) ? done() : no("Nothing to paint here")),
  },
  recipe: {
    refused: "cannot_set_recipe",
    read: (v, f) => withWas(itemAt("recipe")(v, f), v),
    write: (a) => ({ ...writeItem(a), ...(a.was === undefined ? {} : { was: itemName(a.was) }) }),
    act: (y, a, _coins, no) => doneUnless(setRecipe(y, a.x, a.y, a.item, a.was), no),
  },
  ...SORTER_COMMANDS,
  hop: {
    refused: "not_a_leapfrog",
    read: (v, f) => {
      const hop = readHop(v, f);
      return f.spot && hop && (hop.pickup !== undefined || hop.reach !== undefined || hop.item !== undefined)
        ? { do: "hop", ...f.spot, ...hop }
        : null;
    },
    write: (a) => ({ ...spot(a), ...writeHop(a) }),
    act: (y, a, _coins, no) => (setHop(y, a.x, a.y, a) ? done() : no("There is no Arm there")),
  },
  tipOut: {
    refused: "nothing_to_tip_out",
    read: itemAt("tipOut"),
    write: writeItem,
    act: (y, a, _coins, no) => (tipOut(y, a.x, a.y, a.item) > 0 ? done() : no("There is nothing to tip out")),
  },
  ...CRATE_COMMANDS,
  joinMachines: {
    refused: "cannot_join_machines",
    lock: needs({ joining: true }),
    read: (v, f) => (f.spot && typeof v.on === "boolean" ? { do: "joinMachines", on: v.on, ...f.spot } : null),
    write: (a) => ({ on: a.on, ...spot(a) }),
    act: (y, a, _coins, no) => doneUnless(joinMachines(y, at(y, a.x, a.y), a.on), no),
  },
  frontInputs: {
    refused: "cannot_set_inputs",
    read: (v, f) => (f.spot && typeof v.on === "boolean" ? { do: "frontInputs", on: v.on, ...f.spot } : null),
    write: (a) => ({ on: a.on, ...spot(a) }),
    act: (y, a, _coins, no) => (setFrontInputs(y, a.x, a.y, a.on) ? done() : no("That piece has no choice of inputs")),
  },
  ...STUDY_COMMANDS,
  way: {
    refused: "not_a_splitter",
    read: (v, f) =>
      f.spot && whole(v.way, 2) && typeof v.open === "boolean"
        ? { do: "way", way: v.way, open: v.open, ...f.spot }
        : null,
    write: (a) => ({ way: a.way, open: a.open, ...spot(a) }),
    act: (y, a, _coins, no) => (setWay(y, a.x, a.y, a.way, a.open) ? done() : no("There is no splitter there")),
  },
  first: {
    refused: "cannot_put_first",
    lock: needs({ first: true }),
    read: (v, f) => (f.spot && (v.way === null || whole(v.way, 2)) ? { do: "first", way: v.way, ...f.spot } : null),
    write: (a) => ({ way: a.way, ...spot(a) }),
    act: (y, a, _coins, no) => doneUnless(setFirst(y, a.x, a.y, a.way), no),
  },
  shares: {
    refused: "cannot_set_shares",
    lock: needs({ first: true }),
    read: (v, f) => {
      if (!f.spot || typeof v.spill !== "boolean") return null;
      if (v.each === null) return { do: "shares", each: null, spill: false, ...f.spot };
      if (!Array.isArray(v.each) || v.each.length !== 3) return null;
      const [a, l, r]: unknown[] = v.each;
      return whole(a, SHARE_MOST) && whole(l, SHARE_MOST) && whole(r, SHARE_MOST)
        ? { do: "shares", each: [a, l, r], spill: v.spill, ...f.spot }
        : null;
    },
    write: (a) => ({ each: a.each, spill: a.spill, ...spot(a) }),
    act: (y, a, _coins, no) =>
      doneUnless(setSharesAt(y, a.x, a.y, a.each === null ? null : packShares(a.each, a.spill)), no),
  },
  wayIn: {
    refused: "not_a_splitter",
    lock: needs({ ins: true }),
    read: (v, f) =>
      f.spot && whole(v.way, 2) && typeof v.on === "boolean" ? { do: "wayIn", way: v.way, on: v.on, ...f.spot } : null,
    write: (a) => ({ way: a.way, on: a.on, ...spot(a) }),
    act: (y, a, _coins, no) => (setIn(y, a.x, a.y, a.way, a.on) ? done() : no("There is no splitter there")),
  },
  mouth: {
    refused: "cannot_set_mouth",
    lock: needs({ mouths: true }),
    read: (v, f) =>
      f.spot && isDir(v.dir) && typeof v.open === "boolean"
        ? { do: "mouth", dir: v.dir, open: v.open, ...f.spot }
        : null,
    write: (a) => ({ dir: a.dir, open: a.open, ...spot(a) }),
    act: (y, a, _coins, no) => doneUnless(setMouth(y, a.x, a.y, a.dir, a.open), no),
  },
  buyPlot: {
    refused: "plot_not_for_sale",
    read: (v, f) => (isPlotId(v.plot) && f.price !== null ? { do: "buyPlot", plot: v.plot, price: f.price } : null),
    write: (a) => ({ plot: a.plot, price: a.price }),
    act: (y, a, coins, no) =>
      onPlot(y, a.plot, no, (p) => {
        const did = buyPlot(y, p, a.price, coins);
        if (!did.ok) return no(did.why);
        // A plot lined up to clear that waited for this one may begin now.
        queueResumes(y);
        return done(priced(y, did.cost, REASON.buyPlot), [
          { kind: LOGGED.worksPlot, data: { plot: a.plot, price: did.cost } },
        ]);
      }),
  },
  clearPlot: {
    refused: "cannot_clear",
    read: (v) => (isPlotId(v.plot) ? { do: "clearPlot", plot: v.plot } : null),
    write: (a) => ({ plot: a.plot }),
    act: (y, a, _coins, no, id) =>
      onPlot(y, a.plot, no, (p) => doneUnless(clearRefusal(y, p), no, () => takeClearing(y, p, id))),
  },
  clearQueue: {
    refused: "cannot_queue_clearing",
    lock: needs({ autohand: true }),
    read: (v) =>
      Array.isArray(v.plots) && v.plots.length <= QUEUE_MOST && v.plots.every(isPlotId)
        ? { do: "clearQueue", plots: v.plots.filter(isPlotId) }
        : null,
    write: (a) => ({ plots: a.plots }),
    act: (y, a, _coins, no) => {
      const plots = a.plots.map((id) => plotNamed(y.land, id)).filter((p) => p !== null);
      if (plots.length !== a.plots.length) return no("There is no such plot");
      return doneUnless(lineUpRefusal(y, plots), no, () => lineUp(y, plots));
    },
  },
  handClearing: {
    refused: "not_cleared",
    read: oneClearing("handClearing"),
    write: writeClearing,
    act: (y, a, _coins, no) =>
      onPlot(y, a.plot, no, (p) => doneUnless(handClearing(y, p, a.start), no, () => queueResumes(y))),
  },
  stopClearing: {
    refused: "not_clearing",
    read: oneClearing("stopClearing"),
    write: writeClearing,
    act: (y, a, _coins, no) =>
      onPlot(y, a.plot, no, (p) => doneUnless(stopClearing(y, p, a.start), no, () => queueResumes(y))),
  },
  fell: {
    refused: "cannot_fell",
    lock: needs({ fell: true }),
    // A fell with no price (from a page before prices were sent) does not read, and is refused.
    read: (_v, f) => (f.spot && f.price !== null ? { do: "fell", ...f.spot, price: f.price } : null),
    write: (a) => ({ ...spot(a), price: a.price }),
    act: (y, a, coins, no) => spent(y, fell(y, a.x, a.y, a.price, coins), REASON.fell, no),
  },
  take: {
    refused: "cannot_take",
    read: (v) => nodeOf(v, "take"),
    write: (a) => ({ node: goalId(a.node) }),
    act: (y, a, _coins, no) => doneUnless(takeRefusal(y, a.node), no, () => takeNode(y, a.node)),
  },
  queue: {
    refused: "cannot_queue",
    read: (v) => nodeOf(v, "queue"),
    write: (a) => ({ node: goalId(a.node) }),
    act: (y, a, _coins, no) => doneUnless(queueRefusal(y, a.node), no, () => queue(y, a.node)),
  },
  unqueue: {
    refused: "not_queued",
    read: (v) => nodeOf(v, "unqueue"),
    write: (a) => ({ node: goalId(a.node) }),
    act: (y, a, _coins, no) => (unqueue(y, a.node) ? done() : no("That is not in the line")),
  },
  study: {
    refused: "cannot_study",
    read: (v) => researchOf(v, "study"),
    write: (a) => ({ research: goalId(a.research) }),
    act: (y, a, _coins, no) => doneUnless(studyRefusal(y, a.research), no, () => study(y, a.research)),
  },
  unstudy: {
    refused: "not_studied",
    read: (v) => researchOf(v, "unstudy"),
    write: (a) => ({ research: goalId(a.research) }),
    act: (y, a, _coins, no) => (unstudy(y, a.research) ? done() : no("That is not in the line")),
  },
  swap: {
    refused: "cannot_swap",
    read: (v) => orderOf(v, "swap"),
    write: (a) => ({ order: a.order }),
    act: (y, a, _coins, no) => (swap(y, a.order) ? done() : no("That order cannot be swapped just now")),
  },
  handOver: {
    refused: "not_filled",
    // One the page sends by itself needs the order clerk; one pressed, nothing.
    lock: (a) => (a.auto ? { autohand: true } : null),
    read: handOverOf,
    write: writeHandOver,
    act: (y, a, _coins, no) => {
      const order = y.board.find((o) => o.id === a.order);
      const pay = claim(y, a.order);
      if (pay === null || !order) return no("That order is not filled");
      return done([], [{ kind: LOGGED.worksOrder, data: { order: order.id, title: order.title, pay } }]);
    },
  },
  raiseTrack: RAISE_TRACK,
  fundStage: FUND_STAGE,
  openDeck: OPEN_DECK,
  boardBack: {
    refused: "cannot_set_board",
    read: (v) => (whole(v.back, BOARD_BACK_MOST) ? { do: "boardBack", back: v.back } : null),
    write: (a) => ({ back: a.back }),
    act: (y, a, _coins, no) => doneUnless(boardBackRefusal(y, a.back), no, () => setBoardBack(y, a.back)),
  },
  send: {
    refused: "cannot_send",
    read: (v, f) => (f.spot && whole(v.town, SITE_MOST) ? { do: "send", town: v.town, ...f.spot } : null),
    write: (a) => ({ town: a.town, ...spot(a) }),
    act: (y, a, _coins, no) => doneUnless(sendToTown(y.home ?? y, y.site, at(y, a.x, a.y), a.town), no),
  },
  townPickup: {
    refused: "cannot_send",
    read: (v) =>
      whole(v.town, SITE_MOST) && whole(v.n, 1e9) && typeof v.send === "boolean"
        ? { do: "townPickup", town: v.town, n: v.n, send: v.send }
        : null,
    write: (a) => ({ town: a.town, n: a.n, send: a.send }),
    act: (y, a, _coins, no) => doneUnless(townPickup(y, a.town, a.n, a.send), no),
  },
  dispatch: {
    refused: "cannot_send",
    read: (v, f) =>
      f.spot &&
      f.item != null &&
      f.price !== null &&
      whole(v.town, SITE_MOST) &&
      (v.order === null || whole(v.order, 1e9))
        ? { do: "dispatch", ...f.spot, town: v.town, order: v.order, item: f.item, price: f.price }
        : null,
    write: (a) => ({ ...spot(a), town: a.town, order: a.order, item: itemName(a.item), price: a.price }),
    act: (y, a, coins, no) => {
      const did = dispatch(y, a, coins);
      return did.ok ? done(priced(y, did.cost, REASON.build, REASON.remove)) : no(did.why);
    },
  },
  join: {
    refused: "cannot_join",
    read: (v, f) =>
      f.spot && (v.to === null || whole(v.to, SITE_MOST)) && whole(v.tx, XY_MOST) && whole(v.ty, XY_MOST)
        ? { do: "join", ...f.spot, to: v.to, drop: { x: v.tx, y: v.ty } }
        : null,
    write: (a) => ({ ...spot(a), to: a.to, tx: a.drop.x, ty: a.drop.y }),
    act: (y, a, _coins, no) => {
      const home = y.home ?? y;
      const there = yardAt(home, a.to);
      if (there === null) return no("You have no such yard");
      const ends = { from: y.site, load: at(y, a.x, a.y), to: a.to, drop: at(there, a.drop.x, a.drop.y) };
      return doneUnless(joinYards(home, ends), no);
    },
  },
  queueAtDock: {
    refused: "cannot_queue_at_dock",
    read: (v) => (whole(v.route, 1e9) ? { do: "queueAtDock", route: v.route } : null),
    write: (a) => ({ route: a.route }),
    act: (y, a, _coins, no) => doneUnless(queueAtDock(y.home ?? y, a.route), no),
  },
  changeDock: {
    refused: "cannot_change_dock",
    read: (v) =>
      whole(v.route, 1e9) && whole(v.tx, XY_MOST) && whole(v.ty, XY_MOST) && (v.swap === null || whole(v.swap, 1e9))
        ? { do: "changeDock", route: v.route, drop: { x: v.tx, y: v.ty }, swap: v.swap }
        : null,
    write: (a) => ({ route: a.route, tx: a.drop.x, ty: a.drop.y, swap: a.swap }),
    act: (y, a, _coins, no) => {
      const home = y.home ?? y;
      const r = routeNamed(home, a.route);
      const there = r && yardAt(home, r.to);
      if (!there) return no("That route has ended");
      return doneUnless(changeDrop(home, a.route, at(there, a.drop.x, a.drop.y), a.swap), no);
    },
  },
  cart: {
    refused: "cannot_buy_cart",
    read: (v, f) => {
      if (!whole(v.route, 1e9) || f.price === null) return null;
      if (v.count !== undefined && (!whole(v.count, CARTS_MOST) || v.count < 1)) return null;
      return { do: "cart", route: v.route, price: f.price, ...(v.count === undefined ? {} : { count: v.count }) };
    },
    write: (a) => ({ route: a.route, price: a.price, ...(a.count === undefined ? {} : { count: a.count }) }),
    act: (y, a, coins, no) => {
      const home = y.home ?? y;
      const did = buyCart(home, a.route, coins - Math.floor(home.till / MILLI), a.price, a.count);
      return did.ok ? done(did.coins) : no(did.why);
    },
  },
  collect: {
    refused: null,
    read: () => ({ do: "collect" }),
    write: () => ({}),
    act: (y) => {
      y.away = null;
      return done(payIn(y));
    },
  },
  undo: historyCommand("undo"),
  redo: historyCommand("redo"),
};

/** The code each command is refused with, but for wanting an unlock, by name: every command but those never refused. */
export const REFUSED: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(COMMANDS).flatMap(([name, spec]) => (spec.refused === null ? [] : [[name, spec.refused]])),
);

const isName = (v: unknown): v is Name => typeof v === "string" && Object.hasOwn(COMMANDS, v);

/** A command's act off the wire, every field checked; null for anything else. Fields it does not use are let be. */
export function readAct(v: Record<string, unknown>): Act | null {
  const name = v.do;
  return isName(name) ? COMMANDS[name].read(v, fieldsOf(v)) : null;
}

/** What goes on the wire for an act: `readCommand` reads it back, with its tick, as the same act. */
export const writeAct = (a: Act): Wired => writeOne(a);
function writeOne<D extends Name>(a: ActOf<D>): Wired {
  return { do: a.do, ...COMMANDS[a.do].write(a) };
}
