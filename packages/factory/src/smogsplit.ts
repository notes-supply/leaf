/**
 * How the smog a piece makes is split between the plots it stands on (`smogged` in `smog.ts` adds it).
 * A piece wholly on one plot gives that plot all of it, as every piece did before. A piece across
 * more than one gives each plot a share by how many of its tiles are on it, in whole units: every unit
 * goes to exactly one plot, so what one finish makes is added in full.
 *
 * The units are dealt by time, so nothing has to be kept for it. Each counting window (`SMOG.every`
 * ticks) is cut into as many equal parts as the piece has tiles, the parts of each plot in one run (the
 * plot of the piece's own tile first, then the others as its tiles come): a plot with 6 of its 9 tiles
 * has two thirds of the window, in one stretch. A unit made in a part goes to that part's plot, and
 * the units of one finish are spread through the window as if made evenly, so a powerhouse's 4 for a
 * piece of pitch go one to each part. A piece that works steadily so gives each plot its share in
 * every window, within a unit across one border and within two for a piece three by three on a
 * four-plot corner, however its beat falls and whatever works beside it.
 *
 * From window to window the parts turn round, by whole runs of the plots' smallest common share
 * (`commonShare`: 2 for a piece two by two across one border, 3 for one three by three, 1 on a corner),
 * so that a run breaks across the window's end only where it must. In each set of windows, one for
 * each turn, every turn comes once, in an order mixed from the set's number, the piece's own tile and
 * the turn (`turnOf`), which follows no line a beat could keep step with. The tile is mixed in as how
 * far it is from the yard plot's corner (`tileFromCorner`), as the check mixes tiles, so that the same
 * piece deals the same on a land of any size: more land round the yard changes nothing. So a piece whose beat
 * divides the window shares exactly over each set, the parts' lengths (a tick apart where the window
 * does not divide by its tiles) even out over it, and a piece that finishes less than once a window,
 * or in step with it, still shares fairly over time. What a window leaves over (half a unit of 33
 * finishes across two plots) falls to either plot as the turns fall: over a minute a plot may be half
 * a unit a window from its share, and over many it has its share.
 *
 * Not dealt by what its plots have made so far this window: other pieces add to that, and a row of
 * machines finishing together (one across a border, one beside it) would move it by 2 from one finish
 * to the next, and the piece across would give one plot everything. Not by the tick alone either: a
 * grade II breaker finishes every 4 ticks, so the tick's place in any 4 never moves.
 *
 * The cards split what a piece makes a minute the same way (`smogTilesOn`, `smogParts`, read by
 * `smogwords.ts`). The tick reaches all of this, and it makes nothing (`test/budgets.test.ts`).
 */
import { SMOG } from "./content/smog.ts";
import { tileFromCorner } from "./keptland.ts";
import { FACING, type Facing } from "./sizes.ts";
import { NONE } from "./tables.ts";
import type { Yard } from "./yard.ts";

/** What the split reads of a yard. */
type Plotted = Pick<Yard, "kind" | "dir" | "land">;

/** The tiles of the piece standing on its own tile `i`, as it faces, from that tile, its own first. */
const facingAt = (y: Plotted, i: number): Facing | undefined => FACING[y.kind[i] ?? NONE]?.[(y.dir[i] ?? 0) & 3];

/** The plot the `t`th tile of the piece on its own tile `i` is on, by its place in the land's plots, or `NONE`. */
const plotOfTile = (y: Plotted, i: number, f: Facing, t: number): number =>
  y.land.plot[i + (f.dx[t] ?? 0) + (f.dy[t] ?? 0) * y.land.w] ?? NONE;

/** Whether every tile of the piece on its own tile `i` is on plot `p`, as a piece of one tile always is. */
export function wholly(y: Plotted, i: number, p: number): boolean {
  const f = facingAt(y, i);
  if (!f) return true;
  for (let t = 1; t < f.dx.length; t++) if (plotOfTile(y, i, f, t) !== p) return false;
  return true;
}

/** How many tiles of the piece on its own tile `i` are on plot `p`. */
export function smogTilesOn(y: Plotted, i: number, p: number): number {
  const f = facingAt(y, i);
  if (!f) return y.land.plot[i] === p ? 1 : 0;
  let on = 0;
  for (let t = 0; t < f.dx.length; t++) if (plotOfTile(y, i, f, t) === p) on++;
  return on;
}

/** How many tiles of the piece on its own tile `i` are on a plot: the parts its smog is dealt in. */
export function smogParts(y: Plotted, i: number): number {
  const f = facingAt(y, i);
  if (!f) return y.land.plot[i] === NONE ? 0 : 1;
  let parts = 0;
  for (let t = 0; t < f.dx.length; t++) if (plotOfTile(y, i, f, t) !== NONE) parts++;
  return parts;
}

/** Whether the `t`th tile of a piece is the first of its tiles on plot `p`. */
function firstOn(y: Plotted, i: number, f: Facing, t: number, p: number): boolean {
  for (let s = 0; s < t; s++) if (plotOfTile(y, i, f, s) === p) return false;
  return true;
}

/** The greatest whole number that divides both. */
function gcd(a: number, b: number): number {
  let m = a;
  let n = b;
  while (n !== 0) {
    const r = m % n;
    m = n;
    n = r;
  }
  return m;
}

/** The plots' smallest common share: the greatest number that divides the piece's tiles on each plot. */
function commonShare(y: Plotted, i: number, f: Facing): number {
  let share = 0;
  for (let t = 0; t < f.dx.length; t++) {
    const p = plotOfTile(y, i, f, t);
    if (p !== NONE && firstOn(y, i, f, t, p)) share = gcd(share, smogTilesOn(y, i, p));
  }
  return share;
}

/** The plot whose run holds part `k`: the plots' runs laid end to end, the plot of the piece's own tile first. */
function plotOfPart(y: Plotted, i: number, f: Facing, k: number): number {
  let end = 0;
  for (let t = 0; t < f.dx.length; t++) {
    const p = plotOfTile(y, i, f, t);
    if (p === NONE || !firstOn(y, i, f, t, p)) continue;
    end += smogTilesOn(y, i, p);
    if (k < end) return p;
  }
  return NONE;
}

/** A number's bits mixed through (MurmurHash3's finish): numbers next to each other come out far apart, and no two alike. */
function mixed(n: number): number {
  const a = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  const b = Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
  return (b ^ (b >>> 16)) >>> 0;
}

/**
 * How many parts the window `w` is turned by, for the piece whose own tile is `at` from the yard
 * plot's corner (`tileFromCorner`), dealt in `parts` by runs of `share`: one of the turns by whole
 * runs, each once in a set of windows, one for each. The turns of a set come in the order of a mix of
 * the set's number, the tile and the turn, the lowest first: the window's place in its set is how
 * many turns' mixes are below its own turn's.
 */
function turnOf(w: number, at: number, parts: number, share: number): number {
  const turns = parts / share;
  const seed = Math.imul(Math.floor(w / turns), 0x9e3779b9) ^ Math.imul(at, 0x85ebca6b);
  const place = w % turns;
  for (let t = 0; t < turns; t++) {
    const own = mixed(seed + t);
    let below = 0;
    for (let o = 0; o < turns; o++) if (mixed(seed + o) < own) below++;
    if (below === place) return share * t;
  }
  return 0;
}

/**
 * The plot the `u`th of `n` units of smog the piece on its own tile `i` makes at once goes to, at the
 * yard's tick, for a piece across more than one plot: the part of the window it falls in, the units
 * spread through the window, turned as the window is, and that part's plot. `NONE` for a piece on none.
 */
export function dealt(y: Plotted & Pick<Yard, "tick">, i: number, n: number, u: number): number {
  const f = facingAt(y, i);
  const parts = smogParts(y, i);
  if (!f || parts === 0) return NONE;
  const every = SMOG.every;
  // The window counted next and how far into it this tick is (a count follows a tick's work).
  const t = y.tick > 0 ? y.tick - 1 : 0;
  const into = ((t % every) * n + every * u) % (every * n);
  const turn = turnOf(Math.floor(t / every), tileFromCorner(y.land, i), parts, commonShare(y, i, f));
  const part = Math.floor((parts * into) / (every * n)) + turn;
  return plotOfPart(y, i, f, part % parts);
}
