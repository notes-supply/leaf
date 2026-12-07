/**
 * A neighbour's still brought on to Leaf's now, by the rules' own calls as Leaf brings a stored
 * state on (its play service: `Game.tend` in slices while there is time, then `Game.advance`): the
 * yard runs a tick at a time toward a little short of Leaf's clock (`LEAD`), never past where it
 * stands still for its owner's time away (`stillAt`, read again at every tick). So what the page
 * reaches is what Leaf reaches for the same yard at the same moment, cut into slices or not. Nothing
 * here belongs to the page: the worker beside it (`now.worker.ts`) runs it, as does the page where it
 * has no worker (`now.ts`).
 */
import type { Ctx } from "@sequoia-leaf/core";
import { FACTORY, type Yard } from "@sequoia-leaf/factory";

/** How long a worker brings a yard on before it hears the page again, ms (on a small device it rests as long after each). */
export const SLICE_MS = 50;

/** A moment of Leaf's clock as a game's call is told it: nobody's call, with nothing to pay or award. */
export const ctxAt = (now: number): Ctx => ({
  now,
  player: { id: "", guest: true },
  seed: 0,
  room: 0,
  awards: [],
  postcards: {},
});

/**
 * Brings a yard on toward Leaf's clock (`now()`, milliseconds, asked at each call): the rules' tend
 * while `more` says, and once there is nothing further, their advance. Says whether it is brought.
 */
export function bringOn(y: Yard, now: () => number, more: () => boolean): boolean {
  if (FACTORY.tend?.(y, ctxAt(now()), more) === true) return false;
  FACTORY.advance(y, ctxAt(now()));
  return true;
}
