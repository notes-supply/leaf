/**
 * A site's outline as the map draws it: the edge of its tiles as closed rings of corner points, and
 * each ring made plainer for a far view. The land keeps an outline as the runs of its tiles along
 * each row (`Outline`); the edge is found from the runs alone, never a byte a tile: the ends of every
 * run, and the stretches of a row's runs that the row above or below does not cover.
 *
 * Every edge is walked with the site on its right (east along a top, south down an east side, west
 * along a bottom, north up a west side), and edges that meet end to start are joined into rings, so
 * a hole in a site is a ring the other way round and an even-odd fill leaves it out. Where two tiles
 * meet only at a corner, the walk turns right, keeping each ring to one piece of the site.
 */
import type { Outline } from "@sequoia-leaf/land";

/** A ring of corner points, `x` and `y` by turns, in tiles from the site's box corner. */
export type Ring = Float64Array;

/** The runs of each row of an outline, `x0` and `x1` by turns. */
function rowsOf(o: Outline): number[][] {
  const rows: number[][] = Array.from({ length: o.h }, () => []);
  o.walk((ly, x0, x1) => {
    rows[ly]?.push(x0, x1);
  });
  return rows;
}

/** The parts of the runs `a` that `b` does not cover, both in order along a row. */
function minus(a: readonly number[], b: readonly number[]): number[] {
  const out: number[] = [];
  let k = 0;
  for (let i = 0; i + 1 < a.length; i += 2) {
    let x = a[i] ?? 0;
    const end = a[i + 1] ?? 0;
    while (k + 1 < b.length && (b[k + 1] ?? 0) <= x) k += 2;
    for (let j = k; j + 1 < b.length && (b[j] ?? 0) < end; j += 2) {
      const [b0, b1] = [b[j] ?? 0, b[j + 1] ?? 0];
      if (b0 > x) out.push(x, b0);
      x = Math.max(x, b1);
    }
    if (x < end) out.push(x, end);
  }
  return out;
}

/** A corner point as one number: its row and column. */
const keyOf = (x: number, y: number): number => y * 65_536 + x;

/** The edges of an outline: from and to, four numbers an edge, each one tile long or a stretch along a row. */
function edgesOf(o: Outline): number[] {
  const rows = rowsOf(o);
  const edges: number[] = [];
  for (let y = 0; y < o.h; y++) {
    const runs = rows[y] ?? [];
    const top = minus(runs, rows[y - 1] ?? []);
    const bottom = minus(runs, rows[y + 1] ?? []);
    for (let i = 0; i + 1 < top.length; i += 2) edges.push(top[i] ?? 0, y, top[i + 1] ?? 0, y);
    for (let i = 0; i + 1 < bottom.length; i += 2) edges.push(bottom[i + 1] ?? 0, y + 1, bottom[i] ?? 0, y + 1);
    for (let i = 0; i + 1 < runs.length; i += 2) {
      const [x0, x1] = [runs[i] ?? 0, runs[i + 1] ?? 0];
      edges.push(x1, y, x1, y + 1, x0, y + 1, x0, y);
    }
  }
  return edges;
}

/** Which way an edge goes: 0 east, 1 south, 2 west, 3 north. */
function heading(e: readonly number[], k: number): number {
  const [dx, dy] = [(e[k + 2] ?? 0) - (e[k] ?? 0), (e[k + 3] ?? 0) - (e[k + 1] ?? 0)];
  return dx > 0 ? 0 : dy > 0 ? 1 : dx < 0 ? 2 : 3;
}

/** How a turn ranks, by the change of heading (0 straight on, 1 right, 2 back, 3 left): a right turn first, then straight on, then a left. */
const RANK = [1, 0, 3, 2] as const;

/** The edge from a point that turns most to the right of `from`, among those not walked yet. */
function nextEdge(
  e: readonly number[],
  starts: ReadonlyMap<number, number[]>,
  at: number,
  from: number,
  walked: Uint8Array,
): number {
  let best = -1;
  let bestTurn = 9;
  for (const k of starts.get(at) ?? []) {
    if (walked[k / 4] === 1) continue;
    const turn = RANK[(heading(e, k) - from + 4) % 4] ?? 3;
    if (turn < bestTurn) [best, bestTurn] = [k, turn];
  }
  return best;
}

/** The ring that starts with the edge `first`, its points where it turns. */
function walk(e: readonly number[], starts: ReadonlyMap<number, number[]>, first: number, walked: Uint8Array): Ring {
  const points: number[] = [];
  let k = first;
  let was = -1;
  while (k >= 0) {
    walked[k / 4] = 1;
    const way = heading(e, k);
    if (way !== was) points.push(e[k] ?? 0, e[k + 1] ?? 0);
    was = way;
    k = nextEdge(e, starts, keyOf(e[k + 2] ?? 0, e[k + 3] ?? 0), way, walked);
  }
  return Float64Array.from(points);
}

/** The rings of an outline's edge: the site's outer edge first (it holds the first run), then any holes. */
export function ringsOf(o: Outline): Ring[] {
  const e = edgesOf(o);
  const starts = new Map<number, number[]>();
  for (let k = 0; k < e.length; k += 4) {
    const at = keyOf(e[k] ?? 0, e[k + 1] ?? 0);
    const list = starts.get(at);
    if (list) list.push(k);
    else starts.set(at, [k]);
  }
  const walked = new Uint8Array(e.length / 4);
  const rings: Ring[] = [];
  for (let k = 0; k < e.length; k += 4) if (walked[k / 4] !== 1) rings.push(walk(e, starts, k, walked));
  return rings;
}

/** How far a point lies from the line through two others, squared. */
function apartSq(r: Ring, p: number, a: number, b: number): number {
  const [ax, ay, bx, by, px, py] = [r[a] ?? 0, r[a + 1] ?? 0, r[b] ?? 0, r[b + 1] ?? 0, r[p] ?? 0, r[p + 1] ?? 0];
  const [dx, dy] = [bx - ax, by - ay];
  const len = dx * dx + dy * dy;
  if (len === 0) return (px - ax) ** 2 + (py - ay) ** 2;
  const cross = (px - ax) * dy - (py - ay) * dx;
  return (cross * cross) / len;
}

/** Marks the points of a stretch of a ring to keep: the one furthest off the line between its ends, while it is further than `tol`. */
function keep(r: Ring, a: number, b: number, tol: number, kept: Uint8Array): void {
  let far = -1;
  let most = tol * tol;
  for (let p = a + 2; p < b; p += 2) {
    const d = apartSq(r, p, a, b % r.length);
    if (d > most) [far, most] = [p, d];
  }
  if (far < 0) return;
  kept[far / 2] = 1;
  keep(r, a, far, tol, kept);
  keep(r, far, b, tol, kept);
}

/** A ring made plainer: no point left out lies further than `tol` tiles from the ring kept; at least three points stay. */
export function plainer(r: Ring, tol: number): Ring {
  const n = r.length / 2;
  if (n <= 4 || tol <= 0) return r;
  // Split at the first point and the point furthest from it, and keep what each half needs.
  let half = 1;
  for (let p = 1; p < n; p++) if (apartSq(r, p * 2, 0, 0) > apartSq(r, half * 2, 0, 0)) half = p;
  const kept = new Uint8Array(n);
  kept[0] = 1;
  kept[half] = 1;
  keep(r, 0, half * 2, tol, kept);
  keep(r, half * 2, n * 2, tol, kept);
  const out: number[] = [];
  for (let p = 0; p < n; p++) if (kept[p] === 1) out.push(r[p * 2] ?? 0, r[p * 2 + 1] ?? 0);
  return out.length >= 6 ? Float64Array.from(out) : r;
}
