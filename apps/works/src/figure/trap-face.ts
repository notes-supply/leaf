/**
 * The eight ways a pony trap is drawn: the kit's four (down, left, right, up: `Dir`) and the four
 * between. A trap faces the way it heads, nearest of the eight, and keeps the way it faces through a
 * little wandering, so a winding road does not turn it back and forth.
 */
import type { Dir } from "@sequoia-leaf/kit/skin.ts";

/** Down, left, right, up, then down-left, down-right, up-left, up-right. */
export type Face = Dir | 4 | 5 | 6 | 7;

/** Each face's way, in radians from east (down is south). */
const ANGLES: readonly number[] = [
  Math.PI / 2,
  Math.PI,
  0,
  -Math.PI / 2,
  (3 * Math.PI) / 4,
  Math.PI / 4,
  (-3 * Math.PI) / 4,
  -Math.PI / 4,
];
/** How far past the half-way to the next face a heading must go before the face changes, in radians. */
const KEEP = 0.12;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const isFace = (n: number): n is Face => Number.isInteger(n) && n >= 0 && n < 8;

/** The face for a heading, keeping `was` through a little wandering. */
export function faceOf(head: number, was: Face | null): Face {
  if (was !== null && Math.abs(wrap(head - (ANGLES[was] ?? 0))) < Math.PI / 8 + KEEP) return was;
  let best: Face = 0;
  for (let f = 0; f < 8; f++)
    if (isFace(f) && Math.abs(wrap(head - (ANGLES[f] ?? 0))) < Math.abs(wrap(head - (ANGLES[best] ?? 0)))) best = f;
  return best;
}

/** A face as a message says it (0 to 7); a number of no face is down. */
export const faceFrom = (n: number): Face => (isFace(n) ? n : 0);

const isDir = (f: Face): f is Dir => f < 4;

/** The kit's way (of four) a figure in the trap faces: across, on a diagonal. */
export const sideOf = (f: Face): Dir => (isDir(f) ? f : f === 4 || f === 6 ? 1 : 2);

/** A face's way, in radians from east. */
export const angleOf = (f: Face): number => ANGLES[f] ?? 0;
