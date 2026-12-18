/**
 * Keeping a yard, and reading it back. The yard is written as a small JSON record of its numbers,
 * goals and orders, with its pieces packed into bytes (`cells`, base64, as `cells.ts` packs them) and
 * each of its blueprints the same (`prints.ts`; a plan of the whole yard as `{ "whole": ... }`), and
 * what Undo would put back (`history.ts`). Reading is by shape first: a record of the wrong shape or
 * version is refused whole, and nothing else is. Inside a good one, every piece is built again through
 * the rules (`vouch`), and anything that depends on today's tuning (how much a piece holds, how far a
 * tunnel goes, which goals, plots and grades open when) is clamped or carried, never a reason to
 * refuse the yard; nothing a player has is lost. Goals done, plots owned, redwoods felled (each by
 * its first tile, and only on a plot the yard owns), orders on the board, blueprints and line
 * colours are carried as kept. A piece that cannot stand at the grade it was kept
 * at stands at the highest grade the yard may build of its kind, and one that cannot stand at all
 * (land it is not on, ground it cannot work, a kind not opened) is paid back into the till at today's
 * price for the grade it was kept at; one of the pieces to hand goes back to hand. What a machine is
 * told to make, and the way a splitter puts first, are kept only where the yard may set them.
 *
 * Every tile a yard keeps (its pieces, the redwoods it felled, a plan of the whole yard) is a tile of
 * the land it says it was kept on (`land`, `keptland.ts`), and is read onto the tile as far from the
 * yard plot's corner on the land it is read on: more land round the yard moves nothing. One kept
 * before yards said (version 8 and before) was kept on the guild's first land, three plots by three.
 *
 * A yard kept by the Works' first design (version 3, its pieces a list) is brought over as far as is
 * cheap (`fromFirst`): it is a new yard at the tier its story had reached. One kept by version 8
 * reads as this version's (`UNPLACED`); one kept by version 7 too, with every redwood standing
 * (`UNFELLED`); one kept by version 6 too, but for the grades it did not keep (`UNGRADED`).
 */
import { isDir, plotState } from "./build.ts";
import { fromBase64, toBase64 } from "./bytes.ts";
import { type KeptPiece, keptPieces, packCellSteps, packKept, unpackCells } from "./cells.ts";
import { here } from "./clock.ts";
import { chargeOf, keptCharge } from "./clocks.ts";
import { DESIGNS_MOST } from "./content/machines.ts";
import { NODES } from "./content/nodes.ts";
import { PROJECTS_OPEN } from "./content/projects.ts";
import { tally, untally } from "./counted.ts";
import { designsRead, isSpanned, keptDesign, keptLanding, landingRead, packedLayout, readLayout } from "./designs.ts";
import { floorSize } from "./floors.ts";
import { historyOf, keptEntry } from "./history.ts";
import { readSky } from "./islands.ts";
import { boardBackOf, keptBoardBack, keptOrder, standing } from "./keptboard.ts";
import {
  FIRST_LAND,
  holdsFirst,
  isLandId,
  type KeptLand,
  keptLandOf,
  keptOn,
  type Lands,
  piecesOn,
} from "./keptland.ts";
import {
  felledTiles,
  floorsOnto,
  keepsQueue,
  keptClearing,
  keptFloors,
  keptOutposts,
  landOnto,
  outpostsOnto,
  roomFor,
  stand,
} from "./keptplace.ts";
import { fullPlotPrice, LAND, type Land, plotName, plotNamed, XY_MOST } from "./land.ts";
import { anyLaunches, keptLaunches, launchesOnto, needsLargeLaunches } from "./launches.ts";
import {
  gradePast,
  hopsIn,
  isGoalAt10,
  type KeptNames,
  keptNames,
  knownAt10,
  knownHere,
  needsClocks,
  needsCrateSizes,
  needsFrontInputs,
  needsGoods,
  needsJoined,
  needsMouths,
  needsMouthWays,
  needsShares,
  needsSortBut,
  needsTransport,
  pastTen,
  regraded,
  WIDER,
} from "./named.ts";
import { emptyYard } from "./newyard.ts";
import { arrivalOf, fillBoard, goalsOnto } from "./orders.ts";
import { boxOf, type Interior, keptOf, type Piece, placed, printOf, unpackWays } from "./pieces.ts";
import { cleanName, keptNames as keptPrintNames, namesOnto } from "./printname.ts";
import { type KeptBlueprint, keptBlueprint, keptPrint } from "./prints.ts";
import { newBook, readProjects } from "./projects.ts";
import { retiredOf, toldKept } from "./retired.ts";
import { keptRoutes, routesOnto } from "./routes.ts";
import { stampsOf } from "./stamps.ts";
import { type Steps, together } from "./steps.ts";
import {
  ALL_GOALS,
  BLUEPRINTS_BEFORE,
  BLUEPRINTS_MOST,
  BOX,
  FIXED,
  type Goal,
  goalNamed,
  GOALS,
  isFactory,
  isGoal,
  isKind,
  itemNamed,
  kindNamed,
  LINED,
  MILLI,
  nextHand,
  NONE,
  ready,
  REGRADED,
} from "./tables.ts";
import { builtKept, builtRead, giftsKept, giftsRead, townsKept, townsRead } from "./towns.ts";
import { type Away, earn, hold, type Print, reopen, TILL_MOST, type Yard } from "./yard.ts";

/**
 * 11: a yard naming anything the last Leaf of version 10 did not know, anywhere in it (`knownAt10`:
 * a goal, a thing, a kind past its 16, a plot, or a tunnel past its 5 tiles). A yard naming nothing
 * past it is kept as `PLACED`, byte for byte as before, so that Leaf reads it; and that Leaf leaves
 * one of this version as a newer Leaf's, rather than read it with what it does not know let go.
 */
export const VERSION = 11;
/**
 * 12: a yard keeping launches or levels (tier 8, `launches.ts`), a field no Leaf of version 11 keeps,
 * which that Leaf leaves as a newer Leaf's; every other yard is kept as before.
 */
export const LAUNCHED = 12;
/**
 * 13: a yard keeping a piece at grade 4 anywhere in it (`gradePast`): standing, in a blueprint or a
 * plan, or in what Undo would stand again. Its bytes are a grade 3 piece's with a 4 for the 3, but a
 * Leaf of version 12 clamps every grade to 3: it would stand the piece at grade 3 and pay nothing
 * back for it. So that Leaf leaves this as a newer Leaf's. Every other yard is kept as before. The
 * newest this Leaf writes and reads.
 */
export const FOURTH = 13;
/**
 * 14: transport-line belt engine (`ACROSS = 24`, line grades 1..9). Written when a yard keeps a
 * piece above grade 4, a carrying piece at grade 4 (so `v <= 13` saves can safely promote their old
 * 600/min grade 4 lines to grade 5), or any carried/tunnel progress not divisible by 3. The newest
 * version this Leaf writes and reads.
 */
export const TRANSPORT = 14;
/**
 * 15: turned tunnel far mouths (wide mouths). Written when a yard keeps a tunnel with a sideways
 * exit (left or right) standing, in a blueprint or whole-yard plan, or in Undo, so an earlier Leaf
 * leaves it alone instead of resetting it to straight ahead.
 */
export const MOUTHS = 15;
/**
 * 16: per-side tunnel mouth toggles (wide mouths). Written when a yard keeps a tunnel with any
 * toggled intake side (`shut` or `ins` non-zero) standing, in a blueprint or whole-yard plan, or
 * in Undo, so a version-15 Leaf leaves it alone instead of clearing its mouth toggles.
 */
export const MOUTH_WAYS = 16;
/**
 * 17: a board set back a tier (`boardBack`), a field no Leaf of version 16 keeps, which that Leaf
 * leaves as a newer Leaf's rather than put the board back to the yard's tier; every other yard is
 * kept as before.
 */
export const BOARD_BACK = 17;
/**
 * 18: a sorter set to send everything but its thing (`sortBut`), standing, in a blueprint or a plan
 * of the whole yard, or in Undo. Its bytes are as before, but a Leaf of version 17 would read the
 * sorter as sending only its thing, and keep it so. That Leaf leaves this yard as a newer Leaf's.
 * Every other yard is kept as before. Each version reads all the ones before it, so a yard that also
 * has its board set back is kept as this one, and keeps both.
 */
export const SORT_BUT = 18;
/**
 * 19: a blueprint with a name its owner gave it (`printname.ts`), kept beside the blueprints as
 * `names`, a field no Leaf of version 18 keeps: that Leaf leaves this yard as a newer Leaf's rather
 * than let the names go. Every other yard, a visitor's view among them, is kept as before. A yard
 * that also has its board set back or a sorter sending everything but its thing keeps those too. The
 * newest version this Leaf writes and reads.
 */
export const BLUEPRINT_NAMES = 19;
/**
 * 20: a yard that stands on a land of its own, a land record (`landrecord.ts`): it keeps the record's
 * id where any other yard keeps the size of the land it was kept on (`land`), and is read with that
 * record (`landsNamed`, `decode`). A Leaf of version 19 leaves it as a newer Leaf's. A yard on the
 * guild land is kept as before, at the lowest version that holds what it keeps. Every version before
 * it reads as its own, so a yard on its own land keeps whatever else it keeps. The newest version
 * this Leaf writes and reads.
 */
export const SITED = 20;
/**
 * 21: a player with outposts (`outposts.ts`): the home's record as any yard's, and beside it each
 * outpost's place, by its site, on its own land record (`outposts`, `keptplace.ts`); Undo's entries of
 * an outpost name it, and the history is stamped with every land. A Leaf of version 20 leaves it as a
 * newer Leaf's. A state with no outpost is kept exactly as before. The newest version this Leaf writes
 * and reads.
 */
export const OUTPOSTS = 21;
/**
 * 22: a player with cart routes between their yards (`routes.ts`): version 21's state and beside it
 * each route's ends, length, carts and what waits, rides and has arrived (`routes`). A Leaf of version
 * 21 leaves it as a newer Leaf's. A state with no route is kept as before. Read still; no longer written:
 * version 23 keeps each route's name.
 */
export const ROUTES = 22;
/**
 * 23: version 22's routes each kept with its own name (`id`), and how many the player has ever joined
 * (`routesMade`, kept though every route has ended), so a route is named by nothing that moves: not its
 * place among the routes, nor its home's dock's tile. A Leaf of version 22 leaves it as a newer Leaf's;
 * version 22 read here names each route by its place.
 */
export const NAMED_ROUTES = 23;
/**
 * 24: a crate told the most it holds (`kinds/cratesize.ts`), standing in the home or an outpost, in a
 * blueprint or a plan of the whole yard, or in Undo. Its bytes are as before, a crate's size in what
 * it is set to, but a Leaf of version 23 would read the crate as holding all a crate holds, and keep
 * it so. That Leaf leaves this yard as a newer Leaf's. Every other yard is kept as before. Each version
 * reads all the ones before it, so a player with outposts or routes keeps them too. The newest version
 * this Leaf writes and reads.
 */
export const CRATE_SIZE = 24;
/**
 * 25: a player with a cart route to a town (`towns.ts`): each such route kept with its `town` in place
 * of a cart dock's yard and tile. A Leaf of version 24 would read no such route, and let it go; it
 * leaves this state as a newer Leaf's. Every other state is kept as before. Each version reads all the
 * ones before it. The newest version this Leaf writes and reads.
 */
export const TO_TOWNS = 25;
/**
 * 26: a player with a route to a town keeping what Leaf told it of the towns' orders (`towns`), or keeping gifts to an
 * order (`gifts`), so that catching up gives what it gave. A Leaf of version 25 would let both go; it leaves this state
 * as a newer Leaf's. Every other state is kept as before. The newest version this Leaf writes and reads.
 */
export const TOWN_GIFTS = 26;
/**
 * 27: a player with a piece's clock anywhere (`clocks.ts`): standing in the home or an outpost, in a
 * blueprint or a plan of the whole yard, or in Undo (`needsClocks`); or with a store of power that is
 * not a whole number of halves, as only a clock leaves. Its pieces keep their clocks, and its stores
 * of power (`charge`, an outpost's too) are kept in thousandths of a power, where every version
 * before keeps them in halves. A Leaf of version 26 would run every clocked piece at 100% and let its
 * clock go; it leaves this state as a newer Leaf's. Every other state is kept as before. The newest
 * version this Leaf writes and reads.
 */
export const CLOCKED = 27;
/**
 * 28: a player who has sold anything to a town's building (`built`, `towns.ts`), kept as version 27 keeps a state, with
 * what it has sold. A Leaf of version 27 would let the count go, and Leaf would count the town's building from nothing
 * again; it leaves this state as a newer Leaf's. Every other state is kept as before. The newest version this Leaf
 * writes and reads.
 */
export const TOWN_BUILT = 28;
/**
 * 29: a player with a splitter's shares (`shares.ts`) standing in the home or an outpost (`needsShares`), kept as version 28 keeps a state, its splitters with their shares and their place in their
 * rounds. A Leaf of version 28 would send their things in turn and let the shares go; it leaves this state as a
 * newer Leaf's. Every other state is kept as before. The newest version this Leaf writes and reads.
 */
export const SHARES_KEPT = 29;
/**
 * 30: a player with a clearing queue (`clearing.ts`): plots lined up to clear, a clearing the queue began, or plots it
 * handed over that are not bought yet, in the home or an outpost (`keepsQueue`), kept as version 29 keeps a state. A
 * Leaf of version 29 would let the queue go, and a clearing it began would wait to be handed over by hand; it leaves
 * this state as a newer Leaf's. Every other state is kept as before. The newest version this Leaf writes and reads.
 */
export const QUEUED = 30;
/**
 * 31: a player who has kept a design (`designs.ts`), kept as version 30 keeps a state, with their designs and how many
 * they have ever kept. A Leaf of version 30 would let them go; it leaves this state as a newer Leaf's. Every other state
 * is kept as before. The newest version this Leaf writes and reads.
 */
export const DESIGNS = 31;
/**
 * 32: a player with a box standing (`boxes.ts`) in the home or an outpost, kept as version 31 keeps a state, each box
 * with its design and what it has made waiting. A Leaf of version 31 knows no box; it leaves this state as a newer
 * Leaf's. Every other state is kept as before. The newest version this Leaf writes and reads.
 */
export const BOXES = 32;
/**
 * 33: a player with a blueprint or plan that keeps a box (`designs.ts`), kept as version 32 keeps a state, the
 * blueprint with each box's design beside its pieces. A Leaf of version 32 would read the blueprint as no blueprint;
 * it leaves this state as a newer Leaf's. Every other state is kept as before. The newest version this Leaf writes and reads.
 */
export const PRINT_BOXES = 33;
/** 34: a machine set to accept beside its outlets. Older readers would drop that setting from its ways byte. */
export const EVERY_SIDE = 34;
/**
 * 35: a player with a design's measure on its way (`designs.ts`, `Yard.landing`), kept as version 34 keeps a state,
 * with each measure and the tick it lands at. A Leaf of version 34 would let it go; it leaves this state as a newer
 * Leaf's. Every other state is kept as before.
 */
export const LANDING = 35;
/**
 * 36: a player with a design measured over a span other than twelve minutes (`Measured.span`), or rounded (`cut`), kept
 * as version 35 keeps a state, with the span and cut beside its counts. A Leaf of version 35 would read its counts as
 * twelve minutes'; it leaves this state as a newer Leaf's. Every other state is kept as before. The newest version this
 * Leaf writes and reads.
 */
export const SPANNED = 36;
/**
 * 37: a player with a Study that takes any goods, not folios alone (`Holders.goods`, `needsGoods`), in the home or an
 * outpost, kept as version 36 keeps a state, the Study with its switch on. A Leaf of version 36 would let it take
 * folios alone; it leaves this state as a newer Leaf's. Every other state is kept as before.
 */
export const GOODS_STUDIED = 37;
/** Version 38 keeps a Leapfrog. Older readers must leave even a design with one alone. */
export const HOPPING = 38;
/** Version 39 keeps Sky Islands. A yard only needs it from its first paid flight. */
export const SKY_ISLANDS = 39;
/** Earlier readers would lose large launch and depot counts or reject the yard on its total sales. */
export const LARGE_TOTALS = 40;
/** Older readers must not drop a spring's extra reach, chosen item or longer flight. */
export const HOP_CHOICES = 41;
/** Funded stages, including any special load in a pad and the places they open. */
export const PROJECT_BOOK = 42;
/** Only a yard with something to redo needs a reader that keeps the second stack. */
export const REDO = 43;
/** Older readers would drop a longer pickup or shorten an item already in flight. */
export const ARM_PICKUP = 44;
/** Only an adjacent drop, a fourth pickup or its load needs the new interpretation of the ways byte. */
export const ARM_ENDS = 45;
/** Older readers must not forget a pickup or a match already used, or give each choice its own limit. */
export const TOWN_HELP = 46;
/** Each placed Factory owns a real floor and ordered cargo at each opening. */
const SOCKET_FLOORS = 47;
/** Purchased shells keep their price. An older reader would also shift every row of a wall-powered floor. */
export const FACTORY_FLOORS = 48;
/** A reader must keep the distinction between loads in flight and loads ready to unload. */
export const DOCK_QUEUES = 49;
export const JOINED_MACHINES = 50;
/** Whether a state is kept as version 27 keeps one: its stores of power in thousandths (`CLOCKED`, `TOWN_BUILT`, `SHARES_KEPT`). */
const inThousandths = (v: unknown): boolean =>
  v === CLOCKED ||
  v === TOWN_BUILT ||
  v === SHARES_KEPT ||
  v === QUEUED ||
  v === DESIGNS ||
  v === BOXES ||
  v === PRINT_BOXES ||
  v === EVERY_SIDE ||
  v === LANDING ||
  v === SPANNED ||
  v === GOODS_STUDIED ||
  v === HOPPING ||
  v === SKY_ISLANDS ||
  v === LARGE_TOTALS ||
  v === HOP_CHOICES ||
  v === PROJECT_BOOK ||
  v === REDO ||
  v === ARM_PICKUP ||
  v === ARM_ENDS ||
  v === TOWN_HELP ||
  v === SOCKET_FLOORS ||
  v === FACTORY_FLOORS ||
  v === DOCK_QUEUES ||
  v === JOINED_MACHINES;
/** The highest grade a Leaf of version 12 builds: a yard keeping one past it is kept as `FOURTH`. */
const GRADE_AT_12 = 3;
/** 10: a kind past 15 kept anywhere. It still reads; nothing keeps a yard as it now. */
const WIDE = 10;
/** 9: the land a yard was kept on, so that its tiles stay where they are as the land grows. */
export const PLACED = 9;
/**
 * The version before a yard said the land it was kept on: whole numbers, grades (a splitter's, a
 * joiner's and a sorter's too), goals, research and redwoods felled, on the guild's first land. It
 * still reads. A Leaf that knows no later one refuses a yard this one keeps, rather than read its
 * tiles on a land they are not of.
 */
const UNPLACED = 8;
/**
 * The version before redwoods could be felled. It still reads, with every redwood standing. A Leaf
 * that knows no later one refuses a yard this one keeps, rather than read it with its felled
 * redwoods standing again and what was built where they stood taken away.
 */
const UNFELLED = 7;
/**
 * The version before splitters, joiners and sorters had grades, which it kept with none. It still
 * reads: each it kept in the yard stands at the highest grade the yard may build of its kind, for
 * nothing, so that no line goes slower than it went; one kept in a blueprint, at the highest grade
 * of the belts and tunnels in that blueprint (`regraded`).
 */
const UNGRADED = 6;

const isPreTransport = (v: unknown): boolean => typeof v !== "number" || v < TRANSPORT;
/** A goal's id, as kept. */
const goalId = (g: Goal): string => GOALS[g]?.id ?? "";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, most: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : null;

export { isLandId, type Lands, tally, untally };

// ---------- writing ----------

export interface Keep {
  /** Whether to keep the seed: never in what the page is shown. */
  readonly seed?: boolean;
  /** What the yard did while its owner was away, for the page's letter. */
  readonly away?: Away | null;
  /** Whether to keep its blueprints' names: never in what a visitor is shown, where each is called by its place. */
  readonly names?: boolean;
  /** Whether to say what Leaf told it of the towns (`towns.ts`) where it has no route to one: in what a page is shown. */
  readonly towns?: boolean;
}

/**
 * A yard as text: its numbers and orders as JSON, its pieces and blueprints packed; kept as version 9
 * while it names nothing the last Leaf of version 10 did not know (`knownAt10`), as version 11 once it
 * does, as version 12 once it keeps launches (`LAUNCHED`), as version 13 once it keeps a piece at
 * grade 4 (`FOURTH`), and so on to version 19 once it keeps a blueprint's name (`BLUEPRINT_NAMES`),
 * and 20 for a yard on a land record (`SITED`).
 */
export function encode(y: Yard, keep: Keep = {}): string {
  return together(encodeSteps(y, keep));
}

export function* encodeSteps(y: Yard, keep: Keep = {}): Steps<string> {
  // Only versions before SITED need the list to choose a save version.
  const pieces = y.land.id === undefined ? keptPieces(y) : undefined;
  const spanned = y.designs.some((d) => isSpanned(d.made)) || y.landing.some((l) => l.made && isSpanned(l.made));
  const landing = spanned || y.landing.length > 0;
  const printed = landing || y.blueprints.some((b) => (b?.boxes?.length ?? 0) > 0);
  const boxed = printed || y.boxes.size > 0 || y.outposts.some((o) => o.boxes.size > 0);
  const designed = boxed || y.designsMade > 0;
  const queued = designed || keepsQueue(y) || y.outposts.some(keepsQueue);
  const hopping = hopsIn(y);
  const studied = hopping !== null || needsGoods(y);
  const shared = studied || queued || needsShares(y);
  const built = y.built.length > 0;
  const frontInputs = needsFrontInputs(y);
  const large =
    y.sold > 1e15 ||
    y.paid > 1e15 ||
    needsLargeLaunches(y.launches) ||
    y.depot.some((v) => v > 1e12) ||
    y.seen.depot.some((v) => v > 1e12);
  const townHelp =
    y.townHelp.earned > 0 || y.townPickup !== null || (toTown(y) && y.towns.orders.some((o) => o?.limit !== undefined));
  const dockQueues = y.routes.some((r) => r.queued);
  const joined = needsJoined(y);
  const clocked =
    joined ||
    dockQueues ||
    y.factorySerial > 0 ||
    townHelp ||
    y.redo.length > 0 ||
    y.projects !== null ||
    large ||
    !!y.sky.flights ||
    frontInputs ||
    shared ||
    built ||
    needsClocks(y);
  const rec = yield* record(y, keep, pieces, clocked);
  const v = hopping
    ? HOPPING
    : studied
      ? GOODS_STUDIED
      : spanned
        ? SPANNED
        : landing
          ? LANDING
          : frontInputs
            ? EVERY_SIDE
            : printed
              ? PRINT_BOXES
              : boxed
                ? BOXES
                : designed
                  ? DESIGNS
                  : queued
                    ? QUEUED
                    : shared
                      ? SHARES_KEPT
                      : built
                        ? TOWN_BUILT
                        : clocked
                          ? CLOCKED
                          : versionFor(y, rec, pieces ?? []);
  if (y.factorySerial > 0) {
    const floors = yield* keptFloors(y);
    const purchased =
      floors.some((f) => f.paid) ||
      y.factoryPlans.some((p) => p.walls) ||
      y.history.some((e) => e.paidFactory) ||
      y.redo.some((e) => e.paidFactory);
    return JSON.stringify({
      v: joined ? JOINED_MACHINES : dockQueues ? DOCK_QUEUES : purchased ? FACTORY_FLOORS : SOCKET_FLOORS,
      ...rec,
      factorySerial: y.factorySerial,
      floors,
      factoryPlans: y.factoryPlans.map(({ id, name, kind, version, print, walls }) => ({
        id,
        ...(walls ? { walls } : {}),
        kind,
        version,
        ...(keep.names === false ? {} : { name }),
        print: keptPrint(print),
      })),
    });
  }
  if (joined) return JSON.stringify({ v: JOINED_MACHINES, ...rec });
  if (dockQueues) return JSON.stringify({ v: DOCK_QUEUES, ...rec });
  if (townHelp) return JSON.stringify({ v: TOWN_HELP, ...rec });
  if (hopping === "ends") return JSON.stringify({ v: ARM_ENDS, ...rec });
  if (hopping === "pickup") return JSON.stringify({ v: ARM_PICKUP, ...rec });
  if (y.redo.length) return JSON.stringify({ v: REDO, ...rec });
  if (y.projects !== null) return JSON.stringify({ v: PROJECT_BOOK, ...rec });
  if (hopping === "set") return JSON.stringify({ v: HOP_CHOICES, ...rec });
  return JSON.stringify({ v: large ? LARGE_TOTALS : y.sky.flights ? SKY_ISLANDS : v, ...rec });
}

/**
 * The version a yard, kept as `rec` with its `pieces`, is kept as: 13 keeping a piece at grade 4; 12
 * keeping launches; 11 keeping anything the last Leaf of version 10 did not know, asked cheaply, of
 * what these tables have past it (`pastTen`), or while they have a thing, kind or plot past it, by
 * the whole scan (`WIDER`); else 9.
 */
function versionFor(y: Yard, rec: Rec, pieces: readonly KeptPiece[]): number {
  if (y.gifts.length > 0 || (toTown(y) && y.towns.orders.length > 0)) return TOWN_GIFTS;
  if (toTown(y)) return TO_TOWNS;
  if (needsCrateSizes(y, rec)) return CRATE_SIZE;
  const several = severalVersion(y);
  if (several !== null) return several;
  if (y.land.id !== undefined) return SITED;
  if (rec.names !== undefined) return BLUEPRINT_NAMES;
  if (needsSortBut(y, rec)) return SORT_BUT;
  if (y.boardBack > 0) return BOARD_BACK;
  if (needsMouthWays(y, rec)) return MOUTH_WAYS;
  if (needsMouths(y, rec)) return MOUTHS;
  if (needsTransport(y, rec, pieces)) return TRANSPORT;
  if (gradePast(y, GRADE_AT_12)) return FOURTH;
  if (anyLaunches(y.launches)) return LAUNCHED;
  // A yard that has begun a clearing keeps the count of them, which that Leaf would let go.
  if (y.begun > 0) return VERSION;
  if (!WIDER) return pastTen(y) ? VERSION : PLACED;
  return knownAt10(keptNames(rec, pieces, keptPrints(rec), y.land.w * y.land.h)) ? PLACED : VERSION;
}

/**
 * Whether a player's state holds anything of outposts: an outpost, or a plan of an outpost's whole
 * yard, kept after its outpost was given up, whose site a reader of version 20 would drop.
 */
const ofOutposts = (y: Yard): boolean => y.outposts.length > 0 || y.blueprints.some((b) => b?.site !== undefined);

/** How many records a kept list holds: none for what is not a list. */
const keptCount = (v: unknown): number => (Array.isArray(v) ? v.length : 0);

/** The version of a player with outposts: 23 once they have joined a cart route, else 21 (`ofOutposts`); none for a player without. */
const severalVersion = (y: Yard): number | null =>
  y.routes.length > 0 || y.routesMade > 0 ? NAMED_ROUTES : ofOutposts(y) ? OUTPOSTS : null;

/** Whether a player has a route to a town. */
const toTown = (y: Yard): boolean => y.routes.some((r) => r.town !== null);

/** A kept record's blueprints, each as kept (`keptBlueprint`). */
const keptPrints = (raw: Rec): KeptBlueprint[] =>
  (Array.isArray(raw.blueprints) ? raw.blueprints : []).map(keptBlueprint);

// Printed floors are immutable. Reuse the same compact layout as designs, including clocks and splitter shares.
const layouts = new WeakMap<Interior, ReturnType<typeof packedLayout>>();
function keptFloor([index, f]: readonly [number, Interior]) {
  const layout = layouts.get(f) ?? packedLayout(f.pieces);
  layouts.set(f, layout);
  return { index, walls: f.walls, plan: f.plan, version: f.version, ...layout };
}

/** A blueprint as kept by its owner, including the floor of each Modular Machine. */
export function ownerPrint(print: Print) {
  const outer = keptPrint(print);
  if (!print.interiors) return outer;
  return {
    ...(typeof outer === "string" ? { print: outer } : outer),
    interiors: print.interiors.map(keptFloor),
  };
}

// A single place can hold a plan of a whole factory. Do not have a
// neighbour's first picture repack every plan on one turn.
function* printSteps(y: Yard, owner: boolean): Steps<{ blueprints?: unknown[] }> {
  const end = y.blueprints.findLastIndex((b) => b !== null) + 1;
  if (!end) return {};
  // Keep the four original places even when the last ones are empty.
  const blueprints = [];
  for (const print of y.blueprints.slice(0, Math.max(BLUEPRINTS_BEFORE, end))) {
    if (print) yield;
    // A visit never gets private floor snapshots.
    blueprints.push(print && (owner ? ownerPrint(print) : keptPrint(print)));
  }
  return { blueprints };
}

/** A yard as kept, but for its version: `clocked`, as version 27 keeps it (`CLOCKED`). */
function* record(y: Yard, keep: Keep, pieces: readonly KeptPiece[] | undefined, clocked: boolean): Steps<Rec> {
  const away = keep.away === undefined ? y.away : keep.away;
  return {
    land: y.land.id ?? keptLandOf(y.land),
    ...(y.seed === null || keep.seed === false ? {} : { seed: y.seed }),
    tick: y.tick,
    charge: keptCharge(y.charge, clocked),
    at: y.at,
    till: y.till,
    bank: y.bank,
    told: y.told,
    ...(away === null ? {} : { away: { seconds: away.seconds, coins: away.coins, made: tally(away.made) } }),
    seen: { tick: y.seen.tick, till: y.seen.till, depot: tally(y.seen.depot) },
    plots: y.plots.map((p) => plotName(y.land, p)),
    ...(y.felled.includes(1) ? { felled: felledTiles(y) } : {}),
    ...keptClearing(y),
    ...keptLaunches(y.launches),
    ...(y.projects === null ? {} : { projects: y.projects }),
    ...(y.sky.flights ? { sky: y.sky } : {}),
    done: [...y.done.map(goalId), ...y.retired.done],
    hand: y.hand === -1 ? null : goalId(y.hand),
    ...(y.queue.length > 0 ? { queue: y.queue.map(goalId) } : {}),
    line: y.line.map(goalId),
    ...(y.makerNotes ? { makerNotes: y.makerNotes } : {}),
    got: {
      ...Object.fromEntries(y.got.flatMap((got, g) => (got && isGoal(g) ? [[goalId(g), tally(got)]] : []))),
      ...y.retired.got,
    },
    board: y.board.map(keptOrder),
    serial: y.serial,
    handed: y.handed,
    swapAt: y.swapAt,
    ...keptBoardBack(y),
    depot: tally(y.depot),
    sold: y.sold,
    paid: y.paid,
    cells: toBase64(pieces ? packKept(pieces) : yield* packCellSteps(y)),
    ...(yield* printSteps(y, keep.names !== false)),
    ...(keep.names === false ? {} : keptPrintNames(y)),
    ...(y.designsMade > 0 ? { designs: y.designs.map(keptDesign), designsMade: y.designsMade } : {}),
    ...(y.landing.length > 0 ? { landing: y.landing.map(keptLanding) } : {}),
    ...(y.history.length > 0 ? { history: y.history.map(keptEntry) } : {}),
    ...(y.redo.length > 0 ? { redo: y.redo.map(keptEntry) } : {}),
    ...(y.history.length || y.redo.length ? { stamp: yield* stampsOf(y) } : {}),
    ...(yield* keptOutposts(y, clocked)),
    ...keptRoutes(y),
    ...((y.towns.ways.length > 0 || y.towns.between !== undefined) &&
    (keep.towns === true || toTown(y) || y.townPickup !== null)
      ? { towns: townsKept(y.towns) }
      : {}),
    ...(y.townHelp.earned ? { townHelp: y.townHelp } : {}),
    ...(y.townPickup ? { townPickup: y.townPickup } : {}),
    ...(y.gifts.length > 0 ? { gifts: giftsKept(y.gifts) } : {}),
    ...(y.built.length > 0 ? { built: builtKept(y.built) } : {}),
  };
}

/** What a kept yard, read as JSON, names, on `land` (`keptNames`); nothing for one whose pieces are not pieces, or kept on more land. */
export function namesOf(raw: unknown, land: Land = LAND): KeptNames | null {
  if (!isRec(raw) || typeof raw.cells !== "string") return null;
  const on = keptOn(raw, land);
  const bytes = fromBase64(raw.cells);
  const pieces = on && bytes ? unpackCells(bytes, on.w * on.h) : null;
  return on && pieces ? keptNames(raw, pieces, keptPrints(raw), on.w * on.h) : null;
}

/**
 * Whether a kept yard, read as JSON, names anything this Leaf does not know, or a tunnel longer than
 * its longest, on `land` (`keptLater` asks): a newer Leaf's (`knownHere`).
 */
export function keptUnknown(raw: unknown, land: Land = LAND): boolean {
  const names = namesOf(raw, land);
  return names !== null && !knownHere(names, land);
}

// ---------- reading ----------

/** The version of the yards the Works' first design kept. */
const FIRST = 3;
/** How many of the first design's twenty story orders a yard had filled to begin a tier: tier 1 from 4, tier 2 from 10. */
const FIRST_TIERS = [4, 10] as const;

/**
 * A yard the first design kept, brought over: what is cheap to bring, and the rest let go. It is a
 * new yard with every goal below a tier done, the tier its story had reached (2 at most, so that
 * the Study and research are still to come). The plots it owned that the tier sells are its own
 * again; its pieces stand where they stood, as far as the tier lets them (not a kind it has not
 * opened, nor on a plot it does not own), and each project of its tier that opens a kind it had
 * standing is done. A plot or a piece that cannot be its own yet is paid back
 * into the till, at what it would cost again, beside what the till held. What it was paid, what the
 * depot sold for it and how many side orders it handed over stay its totals, so its place on the
 * board holds, and it counts its Coins entries on from where it was. What its pieces held, its
 * orders and its blueprints are let go; its Coins were never in it, and are its owner's as they were.
 */
function fromFirst(raw: Rec, land: Land): Yard | null {
  const story = whole(raw.story, 1000);
  const paid = typeof raw.paid === "number" && Number.isFinite(raw.paid) && raw.paid >= 0 ? raw.paid : null;
  const sold = typeof raw.sold === "number" && Number.isFinite(raw.sold) && raw.sold >= 0 ? raw.sold : null;
  if (story === null || paid === null || sold === null || !Array.isArray(raw.plots)) return null;
  const y = emptyYard(land, FIRST_TIERS.filter((from) => story >= from).length);
  y.done = y.done.filter((g) => isGoalAt10(GOALS[g]?.id ?? ""));
  reopen(y);
  y.seed = (whole(raw.seed, 2 ** 32 - 1) ?? 1) >>> 0;
  y.at = whole(raw.at, Number.MAX_SAFE_INTEGER) ?? 0;
  y.paid = Math.round(paid * MILLI);
  y.sold = Math.round(sold * MILLI);
  y.handed = whole(raw.done, 1e9) ?? 0;
  // Each Coins entry the yard makes is named by this count: begun again, it would name entries that are already in the ledger.
  const bank = whole(raw.bank, Number.MAX_SAFE_INTEGER);
  if (bank === null) return null;
  y.bank = bank;
  // What its till held, not yet paid in, is still its own.
  const till = typeof raw.till === "number" && Number.isFinite(raw.till) && raw.till >= 0 ? raw.till : 0;
  earn(y, Math.floor(till * MILLI));
  for (const name of raw.plots) {
    const p = plotNamed(y.land, name);
    if (p === null || y.plots.includes(p)) continue;
    if (plotState(y, p).state === "for sale") y.plots.push(p);
    // A plot the tier does not sell yet is paid back, in the till, at what it would cost again.
    else earn(y, fullPlotPrice(y, p) * MILLI);
  }
  const cells: unknown[] = Array.isArray(raw.cells) ? raw.cells : [];
  // Its tiles were the guild's first land's.
  const kept = cells.map(firstPiece).filter((o) => o !== null);
  const pieces = piecesOn(FIRST_LAND, land, kept);
  // A project of its tier that opens a kind it had standing is done, so that what it had still
  // stands (its boilers, its tunnels, its waterwheels); the commission and research are still to do.
  const had = new Set(pieces.map((o) => o.kind));
  for (let more = true; more;) {
    more = false;
    for (const g of ALL_GOALS) {
      const node = NODES[g];
      if (node?.kind !== "project" || node.tier !== y.open.tier || y.done.includes(g) || !ready(y.open, g)) continue;
      if (!(GOALS[g]?.unlocks.kinds ?? []).some((name) => had.has(kindNamed(name) ?? NONE))) continue;
      y.done.push(g);
      reopen(y);
      more = true;
    }
  }
  y.told = y.done.length;
  if (y.hand !== -1 && y.done.includes(y.hand)) hold(y, nextHand(y.open));
  // Its pieces where they stood, as far as the tier lets them stand; each that cannot is paid back.
  earn(y, together(stand(y, pieces, undefined, true, true)));
  // What the till holds was not earned while away.
  y.seen = here(y);
  fillBoard(y);
  return y;
}

/**
 * A piece as the first design kept it (`{ i, k, d }` and the parts not as new), as this design keeps
 * one: how it stands and what it is set to (its way, a tunnel's span, its recipe, a crate shut, its
 * line's colour, its shut ways, one of those to hand), not what it held or was doing.
 */
function firstPiece(v: unknown): KeptPiece | null {
  if (!isRec(v) || typeof v.k !== "string") return null;
  const kind = kindNamed(v.k);
  const tile = whole(v.i, 1e6);
  const dir = whole(v.d, 3);
  if (kind === null || FIXED[kind] === 1 || tile === null || dir === null) return null;
  const span = typeof v.s === "number" && Number.isInteger(v.s) ? v.s : 0;
  const recipe = typeof v.r === "string" ? itemNamed(v.r) : null;
  const tint = whole(v.h, 255) ?? 0;
  const ways = whole(v.x, 255) ?? 0;
  return {
    tile,
    kind,
    dir,
    ...(span === 0 ? {} : { span }),
    ...(recipe === null ? {} : { recipe }),
    ...(v.c === 1 ? { closed: true } : {}),
    ...(v.g === 1 ? { free: true } : {}),
    ...(tint === 0 ? {} : { tint }),
    ...(ways === 0 ? {} : { ways }),
  };
}

/** The versions this one reads as its own. */
const READS: ReadonlySet<unknown> = new Set([
  JOINED_MACHINES,
  DOCK_QUEUES,
  FACTORY_FLOORS,
  SOCKET_FLOORS,
  TOWN_HELP,
  ARM_ENDS,
  ARM_PICKUP,
  REDO,
  PROJECT_BOOK,
  HOP_CHOICES,
  LARGE_TOTALS,
  SKY_ISLANDS,
  HOPPING,
  GOODS_STUDIED,
  SPANNED,
  LANDING,
  EVERY_SIDE,
  PRINT_BOXES,
  BOXES,
  DESIGNS,
  QUEUED,
  SHARES_KEPT,
  TOWN_BUILT,
  CLOCKED,
  TOWN_GIFTS,
  TO_TOWNS,
  CRATE_SIZE,
  NAMED_ROUTES,
  ROUTES,
  OUTPOSTS,
  SITED,
  BLUEPRINT_NAMES,
  SORT_BUT,
  BOARD_BACK,
  MOUTH_WAYS,
  MOUTHS,
  TRANSPORT,
  FOURTH,
  LAUNCHED,
  VERSION,
  WIDE,
  PLACED,
  UNPLACED,
  UNFELLED,
  UNGRADED,
]);

/** Text as JSON, or nothing for text that is none. */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * The land records a kept yard names, by id, which it is read with (`decode`): a yard on a land of
 * its own (`SITED`) names its one; a yard on the guild land, and text that is no yard, none. Leaf
 * asks it of every yard it reads, so a text with no land kept as an id (`"land":"`, which a string
 * the yard keeps cannot hold unescaped) is not read at all.
 */
export function landsNamed(text: string): string[] {
  if (!text.includes('"land":"')) return [];
  const raw = parsed(text);
  if (!isRec(raw)) return [];
  // A player with outposts names each outpost's land too, after the home's (`OUTPOSTS`).
  const outposts = Array.isArray(raw.outposts)
    ? raw.outposts.flatMap((o) => (isRec(o) && isLandId(o.land) ? [o.land] : []))
    : [];
  return [...(isLandId(raw.land) ? [raw.land] : []), ...outposts];
}

/** What the home owns, without opening the factory or reading any of its outposts. */
export function savedHome(text: string) {
  const raw = parsed(text);
  if (!isRec(raw) || !isLandId(raw.land)) return null;
  const plots = Array.isArray(raw.plots) && READS.has(raw.v) ? raw.plots : [];
  return { land: raw.land, plots: new Set<string>(plots.filter((p) => typeof p === "string")) };
}

/**
 * The land a kept yard is read on: the record it names, from `given` (lands by id, or the one land
 * a caller holds, which must be that record), or none if it is not given; for a yard that names
 * none, the land given, or the guild land where lands by id are.
 */
function landFor(raw: Rec, given: Land | Lands): Land | null {
  const named = isLandId(raw.land) ? raw.land : null;
  if ("plots" in given) return named === null || given.id === named ? given : null;
  return named === null ? LAND : (given.get(named) ?? null);
}

/**
 * A yard read back from text, on the land it names (`landsNamed`), from those given, or on the land
 * given (the guild land unless another is); nothing if the text is not a yard, or names a land
 * record it is not given.
 */
export function decode(text: string | null | undefined, given: Land | Lands = LAND): Yard | null {
  return together(decodeSteps(text, given));
}

export function* decodeSteps(text: string | null | undefined, given: Land | Lands): Steps<Yard | null> {
  const raw = text ? parsed(text) : null;
  if (!isRec(raw)) return null;
  const land = landFor(raw, given);
  if (!land) return null;
  // A yard of the first design was kept on the first land, and is not read on less (`holdsFirst`).
  if (raw.v === FIRST && Array.isArray(raw.cells)) return holdsFirst(land) ? fromFirst(raw, land) : null;
  if (typeof raw.cells !== "string" || !READS.has(raw.v)) return null;
  // A yard kept on more land is not read on less (`keptOn`).
  const on = keptOn(raw, land);
  const bytes = fromBase64(raw.cells);
  // Pieces with a part this Leaf does not know are a newer Leaf's (`NEWER`): not read, as bytes that are not pieces.
  const pieces = on && bytes ? unpackCells(bytes, on.w * on.h) : null;
  if (!on || !Array.isArray(pieces)) return null;
  yield;
  const kept = keptPrints(raw);
  // Anything this Leaf does not know, anywhere: a newer Leaf's yard (`keptLater`), not read with it let go.
  if (!knownHere(keptNames(raw, pieces, kept, on.w * on.h), land)) return null;
  yield;
  return yield* vouchSteps(raw, piecesOn(on, land, pieces), kept, land, on, landsIn(given));
}

/** No lands by id: a yard read on one land given reads no outpost. */
const NO_LANDS: Lands = new Map();
/** The lands by id given, for outposts: none where one land is given. */
const landsIn = (given: Land | Lands): Lands => ("plots" in given ? NO_LANDS : given);

/** Where a kept blueprint's tiles go from: a plan of the home's whole yard by `shift`, from the land it was kept on; any other where it was kept. */
const planShift = (print: KeptBlueprint, shift: readonly [number, number]): readonly [number, number] =>
  print.whole && print.site === undefined ? shift : [0, 0];
/** A plan of an outpost's whole yard keeps its site (`OUTPOSTS`). */
const planSite = (print: KeptBlueprint): { site?: number } => (print.site === undefined ? {} : { site: print.site });

/**
 * A kept blueprint read back as it was kept: its pieces, each of a real kind and way, or nothing; a
 * plan of the whole yard's on the tiles as far from the yard plot's corner as they were kept on (`shift`
 * takes them there). Whether the yard may set it down now is
 * the rules' to say when it does. A splitter, joiner or sorter kept in it with no grade by a version
 * that gave them none (`ungraded`) is at the highest grade of the belts and tunnels it is kept with.
 */
function blueprint(
  print: KeptBlueprint | undefined,
  ungraded: boolean,
  preTransport: boolean,
  shift: readonly [number, number],
): Print | null {
  const v = print?.pieces;
  if (!v) return null;
  // A plan of the whole yard's tiles are the land's it was kept on (an outpost's, its own land's); a blueprint's, from the corner of its box.
  const [sx, sy] = planShift(print, shift);
  const line = (): number => Math.max(1, ...v.flatMap((p) => (LINED[p.kind] === 1 ? [p.grade ?? 1] : [])));
  const pieces: Piece[] = [];
  for (const { kind: k, x: kx, y: ky, dir: d, span, recipe, open: lets, tint, ways, grade: kept, clock } of v) {
    const grade = regraded(k, kept, ungraded, preTransport, REGRADED, line);
    const [x, z] = [kx + sx, ky + sy];
    if (!isKind(k) || FIXED[k] === 1 || !isDir(d)) return null;
    if (whole(x, XY_MOST) === null || whole(z, XY_MOST) === null || whole(span, 255) === null) return null;
    pieces.push({
      kind: k,
      x,
      y: z,
      dir: d,
      span,
      ...keptOf({ recipe, open: lets ? undefined : false, tint, ...unpackWays(ways), grade, clock }, k),
    });
  }
  if (pieces.length === 0) return null;
  if (print.interiors !== undefined) {
    if (!Array.isArray(print.interiors)) return null;
    for (const f of print.interiors) {
      if (!isRec(f) || typeof f.walls !== "boolean") return null;
      const i = whole(f.index, pieces.length - 1);
      const plan = whole(f.plan, 0xffffffff);
      const version = whole(f.version, 0xffffffff);
      if (i === null || plan === null || version === null || !!plan !== !!version) return null;
      const shell = pieces[i];
      if (!shell || shell.interior || !isFactory(shell.kind)) return null;
      const size = floorSize(shell.kind, f.walls);
      if (!size) return null;
      const floor = f.pieces === "" ? [] : readLayout(f, size.w + 1, size.h + 1);
      if (!floor || floor.some((p) => isFactory(p.kind) || p.kind === BOX || !p.x || !p.y)) return null;
      pieces[i] = { ...shell, interior: { walls: f.walls, plan, version, pieces: floor } };
    }
  }
  const all = print.whole;
  // Its boxes on the tiles its pieces are kept on: a plan's shifted as they are, a blueprint's from the corner of its box.
  const corner = all ? { x: 0, y: 0 } : boxOf(pieces);
  const boxes = (print.boxes ?? []).map((b) => ({
    x: b.x + sx - corner.x,
    y: b.y + sy - corner.y,
    design: b.design,
    mark: b.mark,
  }));
  return {
    ...printOf(all ? pieces : placed(pieces, 0, 0, 0), all),
    ...planSite(print),
    ...(boxes.length > 0 ? { boxes } : {}),
  };
}

/** Read a current blueprint from its owner's record without moving it or upgrading old grades. */
export function readOwnerPrint(text: string): Print | null {
  return blueprint(keptBlueprint(parsed(text)), false, false, [0, 0]);
}

function keptAway(v: unknown): Away | null {
  if (!isRec(v)) return null;
  const seconds = whole(v.seconds, 1e9);
  const coins = whole(v.coins, 1e12);
  return seconds === null || coins === null ? null : { seconds, coins, made: untally(v.made, 1e12) };
}

/**
 * A yard from a kept record: its numbers as JSON gives them, its pieces (on tiles of `land`), and its
 * blueprints' pieces, which, with the redwoods it felled, are on tiles of the land it was kept on (`on`).
 * Every field's shape is checked, and every piece built again through the rules; what depends on
 * today's tuning is clamped or carried, and what cannot stand is paid back.
 */
export function vouch(
  raw: Rec,
  pieces: readonly KeptPiece[],
  prints: readonly KeptBlueprint[],
  land: Land,
  on: KeptLand,
  lands: Lands = NO_LANDS,
): Yard | null {
  return together(vouchSteps(raw, pieces, prints, land, on, lands));
}

function* vouchSteps(
  raw: Rec,
  pieces: readonly KeptPiece[],
  prints: readonly KeptBlueprint[],
  land: Land,
  on: KeptLand,
  lands: Lands,
): Steps<Yard | null> {
  const seed = "seed" in raw ? whole(raw.seed, 0xffffffff) : null;
  const charge = chargeOf(raw.charge, inThousandths(raw.v));
  const tick = whole(raw.tick, 1e12);
  const at = whole(raw.at, 8.64e15);
  const till = whole(raw.till, TILL_MOST);
  const bank = whole(raw.bank, 1e12);
  const told = whole(raw.told, 1e9);
  const serial = whole(raw.serial, 1e9);
  const handed = whole(raw.handed, 1e9);
  const swapAt = whole(raw.swapAt, 1e13);
  const sold = whole(raw.sold, Number.MAX_SAFE_INTEGER);
  const paid = whole(raw.paid, Number.MAX_SAFE_INTEGER);
  if (
    ("seed" in raw && seed === null) ||
    tick === null ||
    charge === null ||
    at === null ||
    till === null ||
    bank === null ||
    told === null ||
    serial === null ||
    handed === null ||
    swapAt === null ||
    sold === null ||
    paid === null ||
    !Array.isArray(raw.plots) ||
    !Array.isArray(raw.done) ||
    !Array.isArray(raw.board) ||
    pieces.length > land.w * land.h
  )
    return null;

  const y = roomFor(land, pieces);
  Object.assign(y, { seed, tick, charge, at, till, bank, away: keptAway(raw.away) });
  Object.assign(y, {
    serial,
    handed,
    swapAt,
    sold,
    paid,
    board: [],
    depot: untally(raw.depot, Number.MAX_SAFE_INTEGER),
  });
  y.boardBack = boardBackOf(raw.boardBack);

  // Goals in the order they were done, each that today's tables have; and the launches, whose track
  // levels raise what is open (`tracks.ts`), before anything is read against it: a crate's size first.
  for (const id of raw.done) {
    const g = goalNamed(id);
    if (g !== null && !y.done.includes(g)) y.done.push(g);
  }
  launchesOnto(y.launches, raw.launches);
  if (raw.v === PROJECT_BOOK || raw.projects !== undefined) {
    y.projects = readProjects(raw.projects);
    if (!y.projects) return null;
  } else if (PROJECTS_OPEN) y.projects = newBook(raw);
  if (raw.v === SKY_ISLANDS || raw.sky !== undefined) {
    const sky = readSky(raw.sky);
    if (!sky) return null;
    y.sky = sky;
  }
  // The docks of cart routes are open to a player with outposts before the home's pieces stand.
  reopen(y, keptCount(raw.outposts));
  // Research gone with smog is kept as it was named, to be paid for by the next command that pays the till in (`retired.ts`).
  y.retired = retiredOf(raw, (name) => arrivalOf(itemNamed(name) ?? NONE, y.open.tier));
  y.told = Math.min(toldKept(raw.done, told), y.done.length);
  for (const o of raw.board) {
    const order = standing(o, tick, y.board.at(-1)?.id ?? -1, serial);
    if (order) y.board.push(order);
  }
  const studied = goalsOnto(y, raw, untally);
  // goalsOnto starts the line and replays its exact credits. A visit already
  // included in those counts must never be credited a second time on load.
  if (
    Array.isArray(raw.makerNotes) &&
    raw.makerNotes.length &&
    raw.makerNotes.every((s: unknown) => typeof s === "string")
  )
    y.makerNotes = raw.makerNotes;
  const ungraded = raw.v === UNGRADED;
  const preTransport = isPreTransport(raw.v);
  const shift = [land.origin[0] - on.x, land.origin[1] - on.y] as const;
  for (let k = 0; k < BLUEPRINTS_MOST; k++) {
    if (prints[k]?.pieces) yield;
    y.blueprints[k] = blueprint(prints[k], ungraded, preTransport, shift);
  }
  namesOnto(y, raw.names);

  // Plots in the order they were bought, each that the land has.
  for (const name of raw.plots) {
    const p = plotNamed(land, name);
    if (p !== null && !y.plots.includes(p)) y.plots.push(p);
  }

  // The redwoods it felled and its clearing, before its pieces stand where they stood; and the player's designs, which
  // its boxes do, each measured again where the rules have changed since it was (`designs.ts`).
  landOnto(y, raw, on);
  Object.assign(y, designsRead(raw.designs, raw.designsMade));
  yield;
  earn(y, yield* stand(y, pieces, studied, ungraded, preTransport));
  // Its outposts, each on its own land, before its board is filled and its history read (`OUTPOSTS`).
  if (!(yield* outpostsOnto(y, raw.outposts, lands, studied, inThousandths(raw.v)))) return null;
  const purchased = raw.v === FACTORY_FLOORS || raw.v === DOCK_QUEUES || raw.v === JOINED_MACHINES;
  if (raw.factorySerial !== undefined) {
    const serial = whole(raw.factorySerial, 0xffffffff);
    if (
      !serial ||
      (!purchased && raw.v !== SOCKET_FLOORS) ||
      !Array.isArray(raw.factoryPlans) ||
      raw.factoryPlans.length > DESIGNS_MOST
    )
      return null;
    for (const p of raw.factoryPlans) {
      if (!isRec(p)) return null;
      const id = whole(p.id, serial),
        kind = whole(p.kind, NONE),
        version = whole(p.version, 0xffffffff);
      if (
        !id ||
        y.factoryPlans.some((b) => b.id === id) ||
        !version ||
        kind === null ||
        !isKind(kind) ||
        !isFactory(kind)
      )
        return null;
      const print = blueprint(keptBlueprint(p.print), false, false, [0, 0]);
      if (!print?.whole || print.boxes || print.interiors || print.site !== undefined) return null;
      if (p.walls !== undefined && (!purchased || p.walls !== true)) return null;
      y.factoryPlans.push({
        id,
        kind,
        walls: p.walls === true,
        version,
        name: typeof p.name === "string" ? cleanName(p.name) : "",
        print,
      });
    }
  }
  if (!(yield* floorsOnto(y, raw, studied, purchased))) return null;
  yield;
  return yield* finished(y, raw, tick);
}

/** A yard read back made whole, once its pieces and its outposts stand: its board filled, when its owner last saw it, its history and no news. */
function* finished(y: Yard, raw: Rec, tick: number): Steps<Yard | null> {
  fillBoard(y);
  // A yard kept before it knew its owner's last command is taken as last seen at its last tick.
  const seen = isRec(raw.seen) ? raw.seen : {};
  const last = whole(seen.tick, tick);
  const had = whole(seen.till, 1e12);
  y.seen =
    last === null || had === null
      ? here(y)
      : { tick: last, till: had, depot: untally(seen.depot, Number.MAX_SAFE_INTEGER) };
  // The player's routes between their yards, once every yard stands (`routes.ts`).
  routesOnto(y, raw.routes, raw.routesMade);
  y.towns = townsRead(raw.towns);
  y.gifts = giftsRead(raw.gifts);
  if (isRec(raw.townHelp)) {
    const earned = whole(raw.townHelp.earned, Number.MAX_SAFE_INTEGER);
    const used = whole(raw.townHelp.used, earned ?? 0);
    if (earned === null || used === null) return null;
    y.townHelp = { earned, used };
  }
  if (isRec(raw.townPickup)) {
    const town = whole(raw.townPickup.town, y.towns.orders.length - 1);
    const n = whole(raw.townPickup.n, 1e9);
    if (town !== null && n !== null && y.towns.orders[town]?.n === n) y.townPickup = { town, n };
  }
  y.built = builtRead(raw.built);
  // The measures on their way to the player's designs (`designs.ts`).
  y.landing = landingRead(raw.landing, y.designs);
  // What Undo would undo, as kept: none for a yard kept before it had any, or under other rules or other lands.
  yield;
  y.history = yield* historyOf(raw.history, raw.stamp, y);
  if (
    raw.v === REDO ||
    raw.v === ARM_PICKUP ||
    raw.v === ARM_ENDS ||
    raw.v === TOWN_HELP ||
    raw.v === SOCKET_FLOORS ||
    raw.v === FACTORY_FLOORS ||
    raw.v === DOCK_QUEUES ||
    raw.v === JOINED_MACHINES
  )
    y.redo = yield* historyOf(raw.redo, raw.stamp, y);
  y.news = [];
  return y;
}
