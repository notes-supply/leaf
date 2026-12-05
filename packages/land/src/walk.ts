/**
 * How fast a character goes, and the pace a world holds a mover to. A character's place is where
 * its feet are, in pixels of the art, sixteen to a tile.
 *
 * A world lets a stretch stand if it is no longer than running allows (`inPace`, `atARun`); a
 * vehicle's stretches are paced the same way (`vehicles.ts`).
 *
 * Outworks' `walk.ts` also held the walking rule itself (feet that fit, a way blocked, the clear
 * ground nearest), and `way.ts` the way-finder on it. Leaf walks by its own copies of those, tuned
 * for the Works (`packages/factory/src/footing.ts`, `apps/works/src/figure/way.ts`), so they are not
 * copied here: one walking rule, the yard's, for the yard and the country alike.
 */
/** Pixels a second: four tiles, the town hub's pace. */
export const WALK = 64;
/** Eight tiles a second, the most the world allows. */
export const RUN = 128;
/** Seconds, so that a late message is not a refusal. */
const BANKED_SECONDS = 1.5;

/** The character has gone further than running allows. */
export const TOO_FAST = "too-fast";

/** Feet, in pixels of the art. */
export interface Place {
  readonly x: number;
  readonly y: number;
}

/** Seconds of it, and when they were last counted. */
export interface Pace {
  left: number;
  at: number;
}

/** Milliseconds. */
export const freshPace = (now: number): Pace => ({ left: BANKED_SECONDS, at: now });

/**
 * Whether a character may have done `seconds` of going by `now` (milliseconds), and if so takes them
 * from what it has in hand: a second is earned each second. For a walker a stretch's seconds are
 * its length at a run (`atARun`); for a vehicle, what its kind takes over it (`driven`). Going not
 * done is kept for a moment and no longer, so a message that comes late is let pass and a leap is not.
 */
export function inPace(pace: Pace, now: number, seconds: number): boolean {
  pace.left = Math.min(BANKED_SECONDS, pace.left + Math.max(0, now - pace.at) / 1000);
  pace.at = now;
  if (seconds > pace.left) return false;
  pace.left -= seconds;
  return true;
}

/** At a run. */
export const atARun = (far: number): number => far / RUN;
