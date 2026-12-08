/**
 * An outpost's first lessons (the owner's call, 12-08), said in the lessons' own way (`teach.ts`'s
 * `nudge`), each the one next thing, pointing where, and each taken by doing it:
 *
 * 1. At the outpost, with no gatherer: put one on the nearest heap of what this land holds, a thing
 *    wanted by now first.
 * 2. With a gatherer and no loading dock: put a loading dock where the gatherer points.
 * 3. With a loading dock sending nowhere: press it, then Send to… and choose your home. A route is
 *    joined only to a free cart dock in the yard it goes to (Leaf says "Build a cart dock there first"
 *    otherwise), so where your home has none free it says that first: go home and build one.
 * 4. At home, while an outpost of yours has a loading dock sending nowhere and your home has no cart
 *    dock free: build one beside the depot, facing it, which takes what the carts bring.
 *
 * An outpost that sends home by a route already is taught none of it. Nothing here draws or changes
 * the yard; `outpostLine` is the gatherer's card's word on what to put where it points.
 */
import {
  CARTDOCK,
  FIRST_WANTED,
  GATHERER,
  GATHERING,
  ITEM_INFO,
  type Kind,
  litOf,
  LOADING,
  nextOf,
  NONE,
  refusal,
  routeAt,
  type Yard,
} from "@sequoia-leaf/factory";

/** A lesson as `nudge` says it: its name, its words, the tile it is about and the tool it wants. */
export interface Lesson {
  readonly id: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly tool: Kind | null;
  readonly lasting: true;
  /** Out of view, what it says over the member, with which way and how far its tile is. */
  readonly away: (where: string) => string;
}

/** What is said to a gatherer at an outpost with nothing where it points (`outpostLine`). */
export const DOCK_THERE = "Put a Loading dock there to cart it home.";

const xy = (w: Yard, i: number): { x: number; y: number } => ({ x: i % w.land.w, y: Math.floor(i / w.land.w) });
const tiles = (w: Yard): number[] => Array.from({ length: w.kind.length }, (_, i) => i);
const owned = (w: Yard, i: number): boolean => {
  const plot = w.land.plots[w.land.plot[i] ?? NONE];
  return plot !== undefined && w.plots.includes(plot.plot);
};
/** How far a tile is from the house (an outpost's) or the depot (a home's). */
const fromMiddle = (w: Yard, i: number): number => {
  const [cx, cy] = w.land.depot;
  const p = xy(w, i);
  return Math.hypot(p.x - cx, p.y - cy);
};
const nearestOf = (w: Yard, found: readonly number[]): number | undefined =>
  found.toSorted((a, b) => fromMiddle(w, a) - fromMiddle(w, b))[0];
const named = (n: number): string => (ITEM_INFO[n]?.name ?? "").toLowerCase();
/** "stone", "stone and coal", "stone, ore and coal". */
const listed = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;

/** Whether an outpost sends anything by a route: none of its lessons then. */
export const sendsHome = (o: Yard): boolean => o.routes.some((r) => r.from === o.site);

/** The loading docks of a yard that send nowhere yet. */
const unjoinedDocks = (w: Yard): number[] =>
  tiles(w).filter((i) => w.kind[i] === LOADING && routeAt(w, i, true) === null);

/** Whether a home has a cart dock that no route comes to: one a route from an outpost may be joined to. */
export const freeCartDock = (home: Yard): boolean =>
  tiles(home).some((i) => home.kind[i] === CARTDOCK && routeAt(home, i, false) === null);

/** The gatherer lesson: the nearest heap a gatherer may go on, of a thing wanted by now where there is one. */
function gathererLesson(w: Yard): Lesson | null {
  const lit = litOf(w);
  const heaps = tiles(w).filter((i) => {
    const p = xy(w, i);
    return (
      (w.land.deposit[i] ?? NONE) !== NONE &&
      owned(w, i) &&
      lit[i] === 1 &&
      w.kind[i] === NONE &&
      refusal(w, GATHERER, p.x, p.y, Number.POSITIVE_INFINITY) === null
    );
  });
  const wanted = heaps.filter(
    (i) => (FIRST_WANTED[w.land.deposit[i] ?? NONE] ?? Number.POSITIVE_INFINITY) <= w.open.tier,
  );
  const at = nearestOf(w, wanted.length > 0 ? wanted : heaps);
  if (at === undefined) return null;
  const things = [
    ...new Set(
      tiles(w)
        .filter((i) => owned(w, i))
        .map((i) => w.land.deposit[i] ?? NONE),
    ),
  ]
    .filter((n) => n !== NONE)
    .map(named);
  const thing = named(w.land.deposit[at] ?? NONE);
  const holds = things.length > 1 ? ` This land holds ${listed(things)}.` : "";
  return {
    id: "outpost-gatherer",
    text: `Put a Gatherer on this ${thing}.${holds}`,
    ...xy(w, at),
    tool: GATHERER,
    lasting: true,
    away: (where) => `The ${thing} is ${where}: put a Gatherer on it.`,
  };
}

/** The loading dock lesson: where a gatherer points at nothing yet. */
function loadingLesson(w: Yard): Lesson | null {
  const ahead = tiles(w)
    .filter((i) => w.kind[i] === GATHERING)
    .map((i) => nextOf(w, i))
    .find((to) => to >= 0 && w.kind[to] === NONE);
  if (ahead === undefined) return null;
  return {
    id: "outpost-loading",
    text: "Put a Loading dock where the Gatherer points: it loads what is gathered onto carts.",
    ...xy(w, ahead),
    tool: LOADING,
    lasting: true,
    away: (where) => `Your Gatherer is ${where}: put a Loading dock where it points.`,
  };
}

/** An outpost's lesson now (`o`, the outpost you stand in), or none. */
export function outpostLesson(o: Yard): Lesson | null {
  const home = o.home;
  if (home === null || sendsHome(o)) return null;
  if (!tiles(o).some((i) => o.kind[i] === GATHERING)) return gathererLesson(o);
  const docks = unjoinedDocks(o);
  if (!tiles(o).some((i) => o.kind[i] === LOADING)) return loadingLesson(o);
  const dock = docks[0];
  if (dock === undefined) return null;
  return freeCartDock(home)
    ? {
        id: "outpost-send",
        text: "Press this Loading dock, then Send to… and choose your home.",
        ...xy(o, dock),
        tool: null,
        lasting: true,
        away: (where) => `Your Loading dock is ${where}: press it, then Send to… and choose your home.`,
      }
    : {
        id: "outpost-cartdock-first",
        text: "Carts unload into a Cart dock at your home, and it has none free. Go Home and build one, then come back to this Loading dock.",
        ...xy(o, dock),
        tool: null,
        lasting: true,
        away: () => "Carts unload into a Cart dock at your home, and it has none free. Go Home and build one first.",
      };
}

/** At home: a cart dock beside the depot, while an outpost has a loading dock sending nowhere and the home has no cart dock free. */
export function homeCartDockLesson(home: Yard): Lesson | null {
  if (home.home !== null || freeCartDock(home)) return null;
  if (!home.outposts.some((o) => !sendsHome(o) && unjoinedDocks(o).length > 0)) return null;
  const [cx, cy] = home.land.depot;
  // Beside the depot (3 by 3 round its middle), never on the path south from its door.
  const beside = tiles(home).filter((i) => {
    const p = xy(home, i);
    const dx = Math.abs(p.x - cx);
    const dy = Math.abs(p.y - cy);
    const touching = (dx === 2 && dy <= 1) || (dy === 2 && dx <= 1);
    return (
      touching && !(p.x === cx && p.y > cy) && refusal(home, CARTDOCK, p.x, p.y, Number.POSITIVE_INFINITY) === null
    );
  });
  // West of the depot first: a cart dock is built facing east (the page's way to start), so into the depot.
  const west = beside.filter((i) => xy(home, i).x === cx - 2);
  const at = nearestOf(home, west.length > 0 ? west : beside);
  if (at === undefined) return null;
  return {
    id: "outpost-cartdock",
    text: "Build a Cart dock here, its arrow toward the depot: the carts from your outpost unload into it.",
    ...xy(home, at),
    tool: CARTDOCK,
    lasting: true,
    away: (where) => `Your depot is ${where}: build a Cart dock beside it, for the carts from your outpost.`,
  };
}

/** A gatherer's card's line at an outpost: with nothing where it points, what to put there. At home, the rules' words as they are. */
export function outpostLine(w: Yard, i: number, line: string | null): string | null {
  if (line === null || w.home === null || w.kind[i] !== GATHERING) return line;
  const to = nextOf(w, i);
  return to >= 0 && w.kind[to] === NONE && line.endsWith("nothing is on the tile it points at.")
    ? `${line} ${DOCK_THERE}`
    : line;
}
