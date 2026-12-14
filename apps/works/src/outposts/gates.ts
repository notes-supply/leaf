/**
 * An outpost gate as the map shows it (the lead designer's calls of 12-13, "Seams and loads" and "Outposts"): what its
 * seams hold and how big a load is there, as the rules lay its land (`gateSeams`, the one answer the page and Leaf's
 * land record share), how far it is from your home by road, when its first load would come home, the rate each of its
 * things gives worked full, its price, and what stops you taking it. Every number from the rules' own.
 */
import { type DepositName, SEAMS_BY_HOUSE } from "@sequoia-leaf/country";
import { gateSeams } from "@sequoia-leaf/country/world";
import {
  CARTS_WAIT,
  forAt,
  GATHERER,
  gathers,
  groundOutposts,
  item,
  oneWay,
  outpostPrice,
  type OutpostRefusal,
  outpostRefusal,
  type Yard,
} from "@sequoia-leaf/factory";
import { roadLengths, type Site, type World } from "@sequoia-leaf/world";

/** Ticks a second. */
const TICKS = 10;

// Sorting the free gates and showing their cards use one search. Replace it on a move or a new map.
const fromHome = new WeakMap<World, { from: number; length: ReturnType<typeof roadLengths> }>();

/** The road between two nodes of the world, in tiles: none where no road joins them. */
export function roadBetween(w: World, from: number, to: number): number | null {
  let roads = fromHome.get(w);
  if (roads?.from !== from) {
    roads = { from, length: roadLengths(w, from) };
    fromHome.set(w, roads);
  }
  return roads.length(to);
}

/** Seconds from a route's joining to its first load at the far end, `road` tiles away: its carts' wait, then one way. */
export const firstLoadSeconds = (road: number): number => (CARTS_WAIT + oneWay(road)) / TICKS;

/**
 * Things a minute one of a member's gatherers gives on a seam tile of `thing` with loads of `load`: at the thing's own
 * pace (`gathers`: star crystal is slower) and the best grade the member may build.
 */
export function seamRate(home: Pick<Yard, "open">, thing: DepositName, load: number): number {
  return gathers(item(thing), home.open.kinds[GATHERER] ?? 0) * load;
}

/** A thing a gate's seams hold: its name, its seam tiles, and the things a minute it gives worked full. */
export interface Seam {
  readonly thing: DepositName;
  /** Its seam tiles with every plot cleared, and those on the house's plot, which comes with the gate (`SEAMS_BY_HOUSE`). */
  readonly tiles: number;
  readonly first: number;
  /** Things a minute with every one of its seam tiles worked. */
  readonly rate: number;
  /** What it is for at your tier (`forAt`), so nobody carts it home to find out. */
  readonly for: string;
}

/** A gate as its card and mark show it. */
export interface Gate {
  readonly site: Site;
  /** Its town's name. */
  readonly town: string;
  /** Its two things' seams, as the rules lay them (`gateSeams`). */
  readonly seams: readonly Seam[];
  readonly things: readonly DepositName[];
  /** The things in each of its loads: its seams' richness, by its road from the capital. */
  readonly load: number;
  /** The road from your home's gate, in tiles, and the seconds to its first load home; none with no road. */
  readonly road: number | null;
  readonly first: number | null;
  /** What the next outpost costs you, and what stops you taking one now (none). */
  readonly next: number;
  readonly price: number;
  readonly stops: OutpostRefusal | null;
}

/** A gate (`site`, an outpost site of the world) as your yard (`yard`, with `coins` to spend) sees it from `home`, your home's site. */
export function gateOf(w: World, site: Site, home: Pick<Site, "node"> | undefined, yard: Yard, coins: number): Gate {
  const laid = gateSeams(w, site);
  const held = groundOutposts(yard);
  const road = home === undefined ? null : roadBetween(w, home.node, site.node);
  const seams = laid.tiles.map(([thing, tiles]) => ({
    thing,
    tiles,
    first: Math.min(SEAMS_BY_HOUSE, tiles),
    rate: tiles * seamRate(yard, thing, laid.rich),
    for: forAt(item(thing), yard.open.tier),
  }));
  return {
    site,
    town: w.towns[site.town]?.name ?? "the country",
    seams,
    things: seams.map((x) => x.thing),
    load: laid.rich,
    road,
    first: road === null ? null : firstLoadSeconds(road),
    next: held + 1,
    price: outpostPrice(held),
    stops: outpostRefusal(yard, coins),
  };
}

/** The world's outpost gates nobody holds (`held`, the public list's sites, yours among them), nearest your home by road first. */
export function freeGates(w: World, held: ReadonlySet<number>, home: Pick<Site, "node"> | undefined): Site[] {
  const free = w.sites.filter((s) => s.kind === "outpost" && !held.has(s.id));
  if (home === undefined) return free;
  const road = new Map(free.map((s) => [s.id, roadBetween(w, home.node, s.node) ?? Number.POSITIVE_INFINITY]));
  return free.toSorted((a, b) => (road.get(a.id) ?? 0) - (road.get(b.id) ?? 0) || a.id - b.id);
}
