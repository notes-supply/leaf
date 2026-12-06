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
 *   begun, the redwoods felled; and for the player, the blueprints and their names, Undo's history, how
 *   far back the board draws, and the levels of endless research; the same for each outpost.
 *
 * - Two commands in one tick: the second leaves `seen` as the first set it (its tick, and the till and
 *   depot if it moved neither). So where Leaf kept the yard between them, and the second changed only
 *   what ticks change too (research in hand or in line, the board's orders, what rides a line), the
 *   two states read as the same hand, and a page's running copy is that much out until its owner's
 *   next command. Accepted: it takes Leaf keeping a yard inside one tenth of a second, between two
 *   commands, and a count of commands beside `seen` would be a new kept version for it.
 *
 * What ticks change (the clock, what pieces hold and carry, smog, the till and the depot, goals got
 * and done, the board's orders, launches made) is left out: `test/hand.test.ts` runs a busy yard on
 * and finds its hand the same, and gives every command the rules have and finds it changed.
 */
import { setAt } from "./cells.ts";
import { keptLandOf } from "./keptland.ts";
import { keptPrint } from "./prints.ts";
import { OWN } from "./sizes.ts";
import { FIXED, NONE } from "./tables.ts";
import type { Yard } from "./yard.ts";

/** One yard of a player's state (the home, or an outpost) as its owner has set it. */
function setOf(y: Yard): unknown[] {
  const pieces: unknown[] = [];
  for (let i = 0; i < y.kind.length; i++) {
    const k = y.kind[i] ?? NONE;
    if (k === NONE || FIXED[k] === 1 || (y.part[i] !== 0 && y.part[i] !== OWN)) continue;
    pieces.push([i, k, y.dir[i] ?? 0, y.span[i] ?? 0, setAt(y, i)]);
  }
  const clearing = y.clearing && [y.clearing.plot, y.clearing.start];
  return [y.land.id ?? keptLandOf(y.land), y.site, y.plots, y.cleared, clearing, y.begun, [...y.felled], pieces];
}

/** Everything of a player's state that a command or Leaf changes and a tick does not, as text. */
export function handOf(y: Yard): string {
  return JSON.stringify([
    [y.seen.tick, y.seen.till, [...y.seen.depot]],
    setOf(y),
    y.outposts.map(setOf),
    y.blueprints.map((b) => b && [keptPrint(b), b.name ?? null]),
    y.history.map((e) => [e.id, e.site]),
    y.boardBack,
    [...y.launches.levels],
  ]);
}

/** Whether two states of a player are the same in their owner's hand: the later is the earlier run on, and nothing more. */
export const sameHand = (a: Yard, b: Yard): boolean => handOf(a) === handOf(b);
