/**
 * A new yard, and a new place (`outposts.ts`): what is the player's and what is a place's (`SHARED`,
 * `YardPlace`), a place on a land with nothing on it (`emptyPlace`), and a new yard, a place with
 * everything the player starts with and the depot (`emptyYard`).
 */
import { PROJECTS_OPEN } from "./content/projects.ts";
import { EMPTY_SKY } from "./islands.ts";
import { type Land, ownedFirst } from "./land.ts";
import { noLaunches } from "./launches.ts";
import { newBook, withProjects } from "./projects.ts";
import { NO_RETIRED } from "./retired.ts";
import { BLUEPRINTS_MOST, DEPOT, GOALS, goalsBelow, nextHand, NONE, openOf, STARTING } from "./tables.ts";
import { counts, hold, holders, place, tunnels, type Yard } from "./yard.ts";

/**
 * What a yard has that is the player's and not a place's: one clock, the Coins and the till, the
 * goals and research and what they open, the board, the depot's stock, the pieces to hand, the
 * blueprints, the launches, the news and Undo's history. The home keeps them; an outpost's are the
 * home's (`outposts.ts`). Everything else is a place's own: its land, what stands on it, its power,
 * plots and clearing.
 */
export const SHARED = [
  "factorySerial",
  "factoryPlans",
  "seed",
  "tick",
  "at",
  "till",
  "bank",
  "told",
  "away",
  "seen",
  "spare",
  "launches",
  "projects",
  "sky",
  "blueprints",
  "designs",
  "designsMade",
  "landing",
  "done",
  "hand",
  "queue",
  "line",
  "makerNotes",
  "got",
  "retired",
  "board",
  "serial",
  "handed",
  "swapAt",
  "boardBack",
  "depot",
  "sold",
  "paid",
  "open",
  "news",
  "acted",
  "history",
  "redo",
  "rev",
  "routes",
  "routesMade",
  "towns",
  "gifts",
  "townPickup",
  "townHelp",
  "built",
] as const satisfies readonly (keyof Yard)[];
/** A yard's place: everything it has that is not the player's (`SHARED`). */
export type YardPlace = Omit<Yard, (typeof SHARED)[number]>;

/** A place on `land` with nothing on it but the plots a new yard owns: an outpost's, or a home's before it is given what is the player's. */
export function emptyPlace(land: Land): YardPlace {
  const n = land.w * land.h;
  return {
    factories: new Map(),
    inside: null,
    land,
    kind: new Uint8Array(n).fill(NONE),
    dir: new Uint8Array(n),
    part: new Uint8Array(n),
    item: new Uint8Array(n).fill(NONE),
    prog: new Uint8Array(n),
    via: new Uint8Array(n),
    tint: new Uint8Array(n),
    turn: new Uint8Array(n),
    joined: new Map(),
    shut: new Uint8Array(n),
    ins: new Uint8Array(n),
    first: new Uint8Array(n),
    set: new Uint8Array(n).fill(NONE),
    grade: new Uint8Array(n),
    free: new Uint8Array(n),
    span: new Int8Array(n),
    row: new Int32Array(n).fill(-1),
    made: new Uint8Array(n),
    holders: holders(16),
    shares: new Map(),
    boxes: new Map(),
    tunnels: tunnels(8),
    lit: new Uint8Array(n),
    powered: false,
    wire: null,
    supply: 0,
    demand: 0,
    charge: 0,
    plots: ownedFirst(land),
    clearing: null,
    cleared: [],
    clearQueue: [],
    queueCleared: [],
    begun: 0,
    felled: new Uint8Array(land.trees.length),
    site: null,
    home: null,
    outposts: [],
  };
}

/**
 * A yard with nothing on it but the depot, and the starting pieces to hand; the factory below `tier` learned, for trying later
 * parts. Without `depot`, none stands: a design lifted out to be measured (`designs.ts`).
 */
export function emptyYard(land: Land, tier = 0, depot = true): Yard {
  // A yard started at a later tier has the production lines of the earlier
  // tiers. Its owner still chooses which personal drawings to study.
  const done = goalsBelow(tier).filter((g) => !GOALS[g]?.equipment);
  const projects = PROJECTS_OPEN ? newBook() : null;
  const y: Yard = {
    ...emptyPlace(land),
    factorySerial: 0,
    factoryPlans: [],
    seed: null,
    tick: 0,
    at: 0,
    till: 0,
    bank: 0,
    told: done.length,
    away: null,
    seen: { tick: 0, till: 0, depot: counts() },
    spare: Uint8Array.from(STARTING),
    launches: noLaunches(),
    projects,
    sky: EMPTY_SKY,
    blueprints: Array.from({ length: BLUEPRINTS_MOST }, () => null),
    designs: [],
    designsMade: 0,
    landing: [],
    done,
    hand: -1,
    queue: [],
    line: [],
    got: GOALS.map(() => null),
    retired: NO_RETIRED,
    board: [],
    serial: 0,
    handed: 0,
    swapAt: 0,
    boardBack: 0,
    depot: counts(),
    sold: 0,
    paid: 0,
    open: withProjects(openOf(done), projects),
    news: [],
    acted: null,
    history: [],
    redo: [],
    rev: 0,
    routes: [],
    routesMade: 0,
    towns: { names: [], ways: [], orders: [] },
    gifts: [],
    townPickup: null,
    townHelp: { earned: 0, used: 0 },
    built: [],
  };
  const [cx, cy] = land.depot;
  if (depot) place(y, cy * land.w + cx, DEPOT, 0);
  hold(y, nextHand(y.open));
  return y;
}
