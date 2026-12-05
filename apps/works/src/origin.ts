/**
 * Where the running yard's corner lies in the country, in art pixels: the one value that joins the
 * page's own space (the running yard's pixels, which everything on the page works in) to the
 * country's. A yard alone lies at zero, so the two spaces are one. Nothing else holds or works out
 * this value: a place of the country comes to the page through `fromCountry`, and goes back through
 * `toCountry`.
 *
 * When another yard becomes the one that runs, `runAt` moves the origin, and everything that keeps
 * places of the page (the floor, and later the camera, the figure and people) is told how far they
 * moved, so each stays where it was in the country.
 */
import type { Pt } from "@sequoia-leaf/kit/util.ts";

/** The running yard's corner in the country. */
const at = { x: 0, y: 0 };
/** Those told when the page's places move: the old place plus (dx, dy) is the new. */
const told = new Set<(dx: number, dy: number) => void>();

/** The running yard's corner in the country, in art pixels. */
export const origin = (): Pt => ({ x: at.x, y: at.y });

/** A place of the page, as the country has it. */
export const toCountry = (x: number, y: number): Pt => ({ x: x + at.x, y: y + at.y });

/** A place of the country, as the page has it. */
export const fromCountry = (x: number, y: number): Pt => ({ x: x - at.x, y: y - at.y });

/** Tells `move` how far the page's places move each time another yard runs. Gives back how to stop telling it. */
export function onMove(move: (dx: number, dy: number) => void): () => void {
  told.add(move);
  return () => void told.delete(move);
}

/**
 * The yard whose corner lies at `corner` (in the country's art pixels) runs from now: the page's
 * space becomes its pixels, and every place kept in it moves by the difference of the two corners.
 */
export function runAt(corner: Pt): void {
  const dx = at.x - corner.x;
  const dy = at.y - corner.y;
  if (dx === 0 && dy === 0) return;
  at.x = corner.x;
  at.y = corner.y;
  for (const move of told) move(dx, dy);
}
