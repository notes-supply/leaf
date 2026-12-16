/**
 * A player's state in its owner's hand: everything of it that a command or Leaf changes and a tick
 * does not, so that a page running a copy of a neighbour's yard on (`apps/works`'s `stills/run.ts`)
 * can tell whether Leaf's next still of it is the same yard run on, or one its owner has had a hand
 * in since.
 *
 * - Every command reaches a yard through `play`, which marks where its owner was last there (`seen`)
 *   as it does it; a tick never moves `seen`. So `seen` tells the owner's hand from the tick's, even
 *   for a command that changes only what ticks change too: a crate tipped out, the till collected,
 *   goods handed over, research taken or queued, the board's orders swapped. Leaf moves it too as the
 *   owner comes back to a yard that stood still.
 * - Beside it, what Leaf may change without a command, and what commands set that ticks never touch:
 *   each yard's land and site, every piece as it is set (its kind, way, span and settings, `setAt`:
 *   not what it holds, how far it is through its work, or where a splitter sends next), the plots owned and cleared, the clearing
 *   begun, the redwoods felled; and for the player, the blueprints and their names, the designs, Undo's history, how
 *   far back the board draws, the levels of endless research, and each cart route as Leaf set it (its
 *   ends, length, carts and start: `joinDocks`, `buyCart`, a home moved); the same for each outpost.
 *
 * - Two commands in one tick: the second leaves `seen` as the first set it (its tick, and the till and
 *   depot if it moved neither). So where Leaf kept the yard between them, and the second changed only
 *   what ticks change too (research in hand or in line, the board's orders, what rides a line), the
 *   two states read as the same hand, and a page's running copy is that much out until its owner's
 *   next command. Accepted: it takes Leaf keeping a yard inside one tenth of a second, between two
 *   commands, and a count of commands beside `seen` would be a new kept version for it.
 *
 * What ticks change (the clock, what pieces hold and carry, the till and the depot, goals got
 * and done, the board's orders, launches made) is left out: `test/hand.test.ts` runs a busy yard on
 * and finds its hand the same, and gives every command the rules have and finds it changed.
 */
import { setAt } from "./cells.ts";
import { linedUp } from "./clearing.ts";
import { keptLandOf } from "./keptland.ts";
import type { Route } from "./kinds/rings.ts";
import { yardAt } from "./outposts.ts";
import { keptPrint } from "./prints.ts";
import { OWN } from "./sizes.ts";
import { FIXED, NONE } from "./tables.ts";
import { sendingTo } from "./towns.ts";
import type { Yard } from "./yard.ts";

/** One yard of a player's state (the home, or an outpost) as its owner has set it. */
function setOf(y: Yard): unknown[] {
  const pieces: unknown[] = [];
  for (let i = 0; i < y.kind.length; i++) {
    const k = y.kind[i] ?? NONE;
    if (k === NONE || FIXED[k] === 1 || (y.part[i] !== 0 && y.part[i] !== OWN)) continue;
    pieces.push([i, k, y.dir[i] ?? 0, y.span[i] ?? 0, setAt(y, i)]);
    const f = y.factories.size && y.factories.get(i);
    if (f) pieces.push([f.floor.site, f.plan, f.version, setOf(f.floor), ...(f.paid ? [f.paid, f.walls] : [])]);
  }
  // The shell fixes the floor's land. The pieces on it can change independently.
  if (y.inside) return pieces;
  const clearing = y.clearing && [y.clearing.plot, y.clearing.start];
  // With a clearing queue, its plots as lined up, which its ticks hand over and begin (`clearing.ts`); what
  // they move, the clearing being done, the plots it cleared and the count of starts, is left out.
  const lined = linedUp(y);
  if (lined === null)
    return [y.land.id ?? keptLandOf(y.land), y.site, y.plots, y.cleared, clearing, y.begun, [...y.felled], pieces];
  const cleared = y.cleared.filter((p) => !y.queueCleared.includes(p) && p !== y.clearing?.plot);
  return [y.land.id ?? keptLandOf(y.land), y.site, y.plots, cleared, null, null, [...y.felled], pieces, lined];
}

/** A cart route as Leaf and its owner set it (`routes.ts`): its ends (a town's, for one to a town), length, carts and timetable; not what rides it. */
const routeOf = (r: Route): unknown[] => [r.from, r.load, r.to, r.drop, r.town, r.length, r.carts, r.since, r.phase];

/** Everything of a player's state that a command or Leaf changes and a tick does not, as text. */
export function handOf(y: Yard): string {
  return JSON.stringify([
    [y.seen.tick, y.seen.till, [...y.seen.depot]],
    setOf(y),
    y.outposts.map(setOf),
    y.blueprints.map((b) => b && [keptPrint(b), b.name ?? null]),
    // The designs kept, by number: none is changed in place (`designs.ts`).
    y.designs.map((d) => d.id),
    ...(y.factorySerial
      ? [y.factorySerial, y.factoryPlans.map((p) => [p.id, p.version, ...(p.walls ? [true] : [])])]
      : []),
    y.history.map((e) => [e.id, e.site]),
    ...(y.redo.length ? [y.redo.map((e) => [e.id, e.site])] : []),
    y.boardBack,
    [...y.launches.levels],
    ...(y.projects ? [Object.keys(y.projects.stages)] : []),
    ...(y.sky.flights ? [y.sky] : []),
    y.routes.map(routeOf),
    // The towns' orders as Leaf told them, which change what a town's route does.
    y.towns.orders.map((o, town) => (o?.limit === undefined ? (o?.n ?? 0) : sendingTo(y, town) ? [o.n, o.limit] : 0)),
    ...(y.townPickup ? [y.townPickup] : []),
    ...(y.townHelp.earned ? [y.townHelp.earned] : []),
  ]);
}

/** Whether two states of a player are the same in their owner's hand: the later is the earlier run on, and nothing more. */
export const sameHand = (a: Yard, b: Yard): boolean => handOf(a) === handOf(b);

/**
 * One of a player's yards in its owner's hand (the home, `site` null, or the outpost on `site`): what
 * of it a page running a copy of that yard on needs Leaf's next still for, and nothing else. That yard's
 * own set (`setOf`), and of the player's what bears on how every one of their yards runs: where its
 * owner was last there (`seen`'s tick, which sets where the yard stands still: `stillAt`) and the
 * levels of endless research (which set its rates); and each cart route with an end in it (its ends,
 * length, carts and start, which Leaf sets as it joins a route or buys a cart, outside the commands).
 * A command at one of a player's yards changes that
 * yard's hand and, done at a later tick than their last, every yard's (each then stands still later);
 * a tick changes none. Leaf's still of a yard is tagged with it, and a page keeps its running copy
 * while it is the same (`sameYardHand`). The player's other things (blueprints, Undo's history, the
 * board) are in no yard's hand: nothing a yard runs or shows; null for a site none of the yards is on.
 * Two commands in one tick read as one, as for the player's hand above.
 */
export function yardHandOf(home: Yard, site: number | null): string | null {
  const y = yardAt(home, site);
  // The routes with an end in it, as Leaf joins them and buys their carts: its docks give or take by them.
  const routes = home.routes.filter((r) => r.from === site || r.to === site).map(routeOf);
  return y === null
    ? null
    : JSON.stringify([
        home.seen.tick,
        ...(home.townHelp.earned ? [home.townHelp.earned] : []),
        ...(home.townPickup ? [home.townPickup] : []),
        [...home.launches.levels],
        ...(home.projects ? [Object.keys(home.projects.stages)] : []),
        setOf(y),
        routes,
      ]);
}

/** Whether a yard of two states of a player is the same in its owner's hand: the later's that yard is the earlier's run on, and nothing more. */
export const sameYardHand = (a: Yard, b: Yard, site: number | null): boolean => {
  const hand = yardHandOf(a, site);
  return hand !== null && hand === yardHandOf(b, site);
};
