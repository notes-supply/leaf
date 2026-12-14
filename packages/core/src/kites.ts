/** An illustrated book the page can open straight to any number. The town's marks
 * are its only record. Nothing to advance on a clock or store for each flight. */
import { below, mix, pick, shuffled } from "./rng.ts";

const FIRST = 9;
export function kiteBook(marks: number) {
  const last = Math.floor(Math.sqrt(Math.floor(marks / FIRST)));
  // Work from this square. The next one might be beyond the last exact integer.
  const at = FIRST * last * last;
  return { last, at, left: FIRST * (2 * last + 1) - (marks - at) };
}

export const COLUMNS = 5;
const ROWS = 3;
type Line = readonly [number, number];

export interface Flight {
  readonly start: number;
  readonly lines: readonly Line[];
}

/** Start with a thread all the way across the sky. Stitch closed loops into it at
 * the knots. The thread itself is a solution, including when a knot is visited
 * twice. Each loop has a free side of a unit square, so the lines can't cross. */
export function constellation(town: number, number: number): Flight {
  const seed = { rng: mix(town, number) };
  const knot = 1 + below(seed, COLUMNS - 2);
  const trail = [COLUMNS + knot];
  for (const step of [-1, 1]) {
    let row = 1;
    for (let x = knot + step; x >= 0 && x < COLUMNS; x += step) {
      row = pick(
        seed,
        [row - 1, row, row + 1].filter((r) => r >= 0 && r < ROWS),
      );
      const star = row * COLUMNS + x;
      if (step < 0) trail.unshift(star);
      else trail.push(star);
    }
  }

  const middle = COLUMNS + knot;
  const others = trail.slice(1, -1).filter((p) => p !== middle);
  const loops = number === 1 ? 1 : 2;
  let sewn = 0;
  for (const p of [middle, ...shuffled(seed, others)]) {
    // At the middle knot there is always room above or below the thread.
    const corners = [-COLUMNS, COLUMNS].flatMap((step) =>
      [-1, 1].map((side) => [p + step, p + step + side, p + side] as const),
    );
    const free = (q: number) => q >= 0 && q < COLUMNS * ROWS && !trail.includes(q);
    const fits = corners.filter(([a, b]) => free(a) && free(b));
    if (!fits.length) continue;
    const [a, b, c] = pick(seed, fits);
    const loop = free(c) && below(seed, 2) ? [a, b, c] : [a, b];
    trail.splice(trail.indexOf(p), 0, p, ...loop);
    if (++sewn === loops) break;
  }
  if (below(seed, 2)) trail.reverse();
  const start = trail[0] ?? 0;
  const lines: Line[] = trail.slice(1).map((to, i) => [trail[i] ?? start, to]);
  return { start, lines };
}

/** A line works in either direction, once. Undo simply removes the last press. */
export function fly(flight: Flight, presses: readonly number[]) {
  const open = flight.lines.slice();
  let at = flight.start;
  for (const to of presses) {
    const i = open.findIndex(([a, b]) => (a === at && b === to) || (b === at && a === to));
    if (i < 0) return null;
    open.splice(i, 1);
    at = to;
  }
  const next = open.flatMap(([a, b]) => (a === at ? [b] : b === at ? [a] : []));
  return { at, open, next, done: !open.length, stuck: open.length > 0 && !next.length };
}
