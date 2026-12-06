/**
 * What a frame of the page costs, by part, counted only while somebody is looking: the meter
 * (`?meter`), a review page's bench, or its recording of each frame (`works.record`). Nothing is
 * counted, and the frame pays nothing but a test, while nobody is.
 */

/** The milliseconds a frame's parts have taken, counted only while somebody is looking (`on`): `bench`, or the meter. */
export const spent: {
  on: boolean;
  at: number;
  ms: Record<string, number>;
  /** With a list here (a review page's recording), each frame of the page's own: when it began, and its work by part. */
  frames: { at: number; parts: Record<string, number> }[] | null;
} = { on: false, at: 0, ms: {}, frames: null };
/** The time since the last call belongs to `part`; with no part, a frame's work begins here. */
export function lap(part?: string): void {
  if (!spent.on) return;
  const now = performance.now();
  if (part) {
    spent.ms[part] = (spent.ms[part] ?? 0) + now - spent.at;
    const frame = spent.frames?.at(-1);
    if (frame) frame.parts[part] = (frame.parts[part] ?? 0) + now - spent.at;
  } else spent.frames?.push({ at: now, parts: {} });
  spent.at = now;
}
