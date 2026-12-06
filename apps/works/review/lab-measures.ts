/**
 * The movement lab's numbers, from the frames a scene was seen in (`lab.ts`): how far the mover went,
 * how steady its pace was, how it was drawn against the ground, and how long it stood.
 *
 * - **Pace**: the mover's true speed (the way it went over the last quarter of a second, not what it
 *   says of itself), its least, most and mean over a stretch of the scene, and its swing: the most
 *   less the least, over the mean.
 * - **Against the ground**: a frame in which the mover's step across the screen, measured against a
 *   fixed point of the ground drawn beside it, is a screen pixel or more off its true step in the
 *   world (`off`): the mover and the ground stepping by different amounts. And a frame in which the
 *   mover, drawn on the screen, goes back the way it last went within a quarter of a second
 *   (`shake`): a figure that the view goes with, shaking on the spot.
 * - **Stood**: seconds within a stretch in which the mover went slower than a tenth of `pace`.
 */
import type { Seen } from "./lab.ts";

/** A stretch of the scene, in its seconds. */
export interface Span {
  readonly from: number;
  readonly to: number;
}

const WINDOW = 0.25;

/** The mover's true speed at each frame: the way it went over the last quarter of a second, a second of it. */
export function trueSpeeds(seen: readonly Seen[]): number[] {
  const out: number[] = [];
  let [back, far] = [0, 0];
  const step = (k: number): number => {
    const [a, b] = [seen[k - 1], seen[k]];
    return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
  };
  for (let k = 0; k < seen.length; k++) {
    far += step(k);
    while (back < k && (seen[k]?.t ?? 0) - (seen[back]?.t ?? 0) > WINDOW) far -= step(++back);
    const over = (seen[k]?.t ?? 0) - (seen[back]?.t ?? 0);
    out.push(over > 0 ? far / over : 0);
  }
  return out;
}

const within = (s: Seen, span: Span): boolean => s.t > span.from + 1e-9 && s.t <= span.to + 1e-9;

/** The least, most and mean of the true speed over a stretch, and the swing. */
export function pace(seen: readonly Seen[], span: Span): { least: number; most: number; mean: number; swing: number } {
  const speeds = trueSpeeds(seen).filter((_, k) => {
    const s = seen[k];
    return s !== undefined && within(s, span);
  });
  if (speeds.length === 0) return { least: 0, most: 0, mean: 0, swing: 0 };
  const [least, most] = [Math.min(...speeds), Math.max(...speeds)];
  const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
  return { least, most, mean, swing: mean > 0 ? (most - least) / mean : 0 };
}

/** How far the mover went from the first frame of a stretch to its last, straight, in pixels. */
export function gone(seen: readonly Seen[], span: Span = { from: -1, to: Number.POSITIVE_INFINITY }): number {
  const kept = seen.filter((s) => within(s, span));
  const [a, b] = [kept[0], kept.at(-1)];
  return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
}

/** How far the mover went along its way, every frame's step added, in pixels. */
export function walked(seen: readonly Seen[]): number {
  let out = 0;
  for (let k = 1; k < seen.length; k++) {
    const [a, b] = [seen[k - 1], seen[k]];
    if (a && b) out += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return out;
}

/** Frames whose step against the ground is a screen pixel off, and frames that shake; and how many frames moved. */
export function againstGround(seen: readonly Seen[]): { off: number; shake: number; moved: number } {
  let [off, shake, moved] = [0, 0, 0];
  const last = { x: { way: 0, t: -1 }, y: { way: 0, t: -1 } };
  for (let k = 1; k < seen.length; k++) {
    const [a, b] = [seen[k - 1], seen[k]];
    if (a === undefined || b === undefined) continue;
    if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-6) moved++;
    let [isOff, shook] = [false, false];
    for (const axis of ["x", "y"] as const) {
      const [s, g, w] =
        axis === "x" ? [b.sx - a.sx, b.gx - a.gx, (b.x - a.x) * b.z] : [b.sy - a.sy, b.gy - a.gy, (b.y - a.y) * b.z];
      if (Math.abs(s - g - w) >= 1 - 1e-6) isOff = true;
      const was = last[axis];
      if (s !== 0) {
        if (was.way !== 0 && Math.sign(s) !== was.way && b.t - was.t <= WINDOW) shook = true;
        [was.way, was.t] = [Math.sign(s), b.t];
      }
    }
    if (isOff) off++;
    if (shook) shake++;
  }
  return { off, shake, moved };
}

/** Seconds within a stretch in which the mover went slower than a tenth of `full`. */
export function stood(seen: readonly Seen[], span: Span, full: number): number {
  const speeds = trueSpeeds(seen);
  let out = 0;
  seen.forEach((s, k) => {
    if (within(s, span) && (speeds[k] ?? 0) < full / 10) out += s.dt;
  });
  return out;
}

/** The share of a stretch's frames in which the mover was on a road or a lane. */
export function onRoad(seen: readonly Seen[], span: Span): number {
  const kept = seen.filter((s) => within(s, span));
  return kept.length === 0 ? 0 : kept.filter((s) => s.road).length / kept.length;
}
