// What a site-land job carries to the page's worker (`site-lands.ts` to `site-land.worker.ts`): the site as the land
// maker reads it, its yard box included, and read back on the worker's side.
import { isRecord } from "@sequoia-leaf/kit/net.ts";
import type { Site } from "@sequoia-leaf/world";

/** A site as the land maker reads it (`siteLandText`). */
export type JobSite = Pick<Site, "id" | "x" | "y" | "w" | "h" | "gate" | "yard">;

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const boxOf = (v: unknown): Site["yard"] | null =>
  isRecord(v) && isNum(v.x) && isNum(v.y) && isNum(v.w) && isNum(v.h) ? { x: v.x, y: v.y, w: v.w, h: v.h } : null;

/** The site as a job sends it. */
export const jobOf = ({ id, x, y, w, h, gate, yard }: Site): JobSite => ({
  id,
  x,
  y,
  w,
  h,
  gate: { x: gate.x, y: gate.y },
  yard: { x: yard.x, y: yard.y, w: yard.w, h: yard.h },
});

/** A job's site read back; null for anything else. */
export function siteOf(v: unknown): JobSite | null {
  const box = boxOf(v);
  if (!isRecord(v) || box === null || !isNum(v.id) || !isRecord(v.gate)) return null;
  const { x: gx, y: gy } = v.gate;
  const yard = boxOf(v.yard);
  if (!isNum(gx) || !isNum(gy) || yard === null) return null;
  return { id: v.id, ...box, gate: { x: gx, y: gy }, yard };
}

/** A job's site moved by (`dx`, `dy`): a grown region's site set in that region's own tiles, as its pictures are. */
export const movedJob = (j: JobSite, dx: number, dy: number): JobSite => ({
  ...j,
  x: j.x + dx,
  y: j.y + dy,
  gate: { x: j.gate.x + dx, y: j.gate.y + dy },
  yard: { ...j.yard, x: j.yard.x + dx, y: j.yard.y + dy },
});
