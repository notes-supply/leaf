/**
 * Straight stretches between two points, as rivers are drawn and checked of them: how far a point is
 * from one, whether two cross, how far apart two are, and rounding a line of them.
 */
import { apart } from "./noise.ts";

/** Where it starts and where it ends. */
export type Line = readonly [number, number, number, number];

/** How far a point is from the stretch from `ax`, `ay` to `bx`, `by`. */
export function fromLine(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const [vx, vy] = [bx - ax, by - ay];
  const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1)));
  return apart(x - ax - vx * t, y - ay - vy * t);
}

/** Its sign. */
const sideOf = (px: number, py: number, qx: number, qy: number, rx: number, ry: number): number =>
  (qx - px) * (ry - py) - (qy - py) * (rx - px);

/** Each passing strictly between the other's ends. */
export function crosses(a: Line, b: Line): boolean {
  const [ax, ay, bx, by] = a;
  const [cx, cy, dx, dy] = b;
  return (
    sideOf(ax, ay, bx, by, cx, cy) * sideOf(ax, ay, bx, by, dx, dy) < 0 &&
    sideOf(cx, cy, dx, dy, ax, ay) * sideOf(cx, cy, dx, dy, bx, by) < 0
  );
}

/** 0 where they cross. */
export function linesApart(a: Line, b: Line): number {
  const [ax, ay, bx, by] = a;
  const [cx, cy, dx, dy] = b;
  if (crosses(a, b)) return 0;
  return Math.min(
    fromLine(ax, ay, cx, cy, dx, dy),
    fromLine(bx, by, cx, cy, dx, dy),
    fromLine(cx, cy, ax, ay, bx, by),
    fromLine(dx, dy, ax, ay, bx, by),
  );
}

/** How far apart the boxes round two stretches are, across or down, whichever is further: never more than how far apart the stretches are, and cheap. */
export function boxesApart(a: Line, b: Line): number {
  const across = Math.max(Math.min(a[0], a[2]) - Math.max(b[0], b[2]), Math.min(b[0], b[2]) - Math.max(a[0], a[2]));
  const down = Math.max(Math.min(a[1], a[3]) - Math.max(b[1], b[3]), Math.min(b[1], b[3]) - Math.max(a[1], a[3]));
  return Math.max(0, across, down);
}

/** The radius of the circle through three points (each `x`, `y` first): the product of the sides over twice the area; as far as wanted where they lie in a line. */
export function roundBy(a: readonly number[], b: readonly number[], c: readonly number[]): number {
  const [ux, uy] = [(b[0] ?? 0) - (a[0] ?? 0), (b[1] ?? 0) - (a[1] ?? 0)];
  const [vx, vy] = [(c[0] ?? 0) - (b[0] ?? 0), (c[1] ?? 0) - (b[1] ?? 0)];
  const cross = Math.abs(ux * vy - uy * vx);
  return cross > 1e-9
    ? (apart(ux, uy) * apart(vx, vy) * apart(ux + vx, uy + vy)) / (2 * cross)
    : Number.POSITIVE_INFINITY;
}

/** Rounds a line once, keeping its ends (Chaikin's corners cut a quarter in from each end of every stretch). */
export function rounded(line: number[][]): number[][] {
  const out: number[][] = [line[0] ?? []];
  for (let k = 0; k + 1 < line.length; k++) {
    const a = line[k] ?? [];
    const b = line[k + 1] ?? [];
    const q = a.map((v, i) => v * 0.75 + (b[i] ?? 0) * 0.25);
    const r = a.map((v, i) => v * 0.25 + (b[i] ?? 0) * 0.75);
    if (k > 0) out.push(q);
    if (k + 2 < line.length) out.push(r);
  }
  out.push(line.at(-1) ?? []);
  return out;
}
