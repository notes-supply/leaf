// The share of the way the camera closes on its aim each sixtieth of a second.
const FOLLOW = 0.12;
// How far behind a steady walk the camera trails, in seconds of the walk: the same at any frame rate, and at
// sixty frames a second the trail `FOLLOW` has always given.
export const TRAIL = (1 - FOLLOW) / FOLLOW / 60;

/**
 * One axis of the camera after `dt` seconds, from `cam` aimed at `was` to aimed at `goal`. The gap to the aim
 * closes as `FOLLOW` closes it at sixty frames a second, and the aim's own move in the step is trailed by `TRAIL`
 * seconds, so a steady walk keeps the same distance ahead of the camera whatever the frame rate. Once the aim
 * holds still and the camera is within half a canvas pixel of it (`z` canvas pixels to a world pixel), the
 * camera is on it.
 */
export function follow(cam: number, was: number, goal: number, dt: number, z: number): number {
  const keep = (1 - FOLLOW) ** (dt * 60);
  const lag = (was - cam) * keep + ((goal - was) * (1 - keep) * TRAIL) / dt;
  return goal === was && Math.abs(lag) < 0.5 / z ? goal : goal - lag;
}
