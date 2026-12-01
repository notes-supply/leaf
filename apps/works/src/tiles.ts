/**
 * What the piece on a tile says of the things it carries, as the picture draws them: which way it
 * faces, the side a thing came in by, and whether a thing is under a tunnel's hood.
 */
import { BACK, type Dir, farDir, NONE, SPANS, type Yard } from "@sequoia-leaf/factory";

/** The way the piece on a tile faces. */
export const dirAt = (y: Yard, i: number): Dir => {
  const d = y.dir[i] ?? 0;
  return d === 1 ? 1 : d === 2 ? 2 : d === 3 ? 3 : 0;
};

/** Whether tile `i` holds a tunnel's far mouth. */
export const isFarMouth = (y: Yard, i: number): boolean => SPANS[y.kind[i] ?? NONE] === 1 && (y.span[i] ?? 0) < 0;

/** The way a belt tile's middle carries things: a turned far mouth's exit, else the tile's facing. */
export const beltDir = (y: Yard, i: number): Dir => (isFarMouth(y, i) ? farDir(y, i) : dirAt(y, i));

/** The side a thing on a tile came in by: the side it was handed over on, else the tile's back. */
export const cameFrom = (y: Yard, i: number): number => {
  const via = y.via[i] ?? 0;
  return via > 0 ? (via - 1) & 3 : (BACK[dirAt(y, i)] ?? 2);
};

/**
 * Whether a thing on a tunnel's mouth, so far across its tile (`prog`), is under the mouth's hood:
 * the half of the tile toward the other mouth, where it goes in or comes up. Drawn there, it would
 * show past the hood, between the mouths. A thing entering a way-in mouth from its front (behind
 * the hood, with wide mouths) passes straight under the hood. A thing handed into a far mouth from
 * either of its two open input sides rides in along that side, never under the hood.
 */
export const hooded = (y: Yard, i: number, prog: number): boolean =>
  SPANS[y.kind[i] ?? NONE] === 1 &&
  ((y.span[i] ?? 0) > 0
    ? prog > 0.5 || cameFrom(y, i) === dirAt(y, i)
    : prog < 0.5 && cameFrom(y, i) === BACK[dirAt(y, i)]);
