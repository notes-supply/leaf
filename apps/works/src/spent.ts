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

/**
 * What a gap of `gap` ms between two frames' beginnings went on, for a page report: the first frame's
 * parts, its work begun `before` ms into the gap, and what came after its work. The four largest of
 * 20 ms or more, as "floor 412, after 80".
 */
export function gapParts(gap: number, before: number, parts: Record<string, number>): string {
  const all: [string, number][] = [["before", before], ...Object.entries(parts)];
  all.push(["after", all.reduce((rest, [, ms]) => rest - ms, gap)]);
  return all
    .filter(([, ms]) => ms >= 20)
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([part, ms]) => `${part} ${Math.round(ms)}`)
    .join(", ");
}
