/**
 * The floor of a camp's clearing, painted a pixel at a time like the town's: grass with drifts
 * lying across it, shade under the trees that ring it, the far hedge, and earth trodden bare where
 * people walk (in off the trail, round the fire, up to the cabin door). The trodden earth follows
 * where things stand, so it is painted again when they are moved.
 */

import { EARTH, GREEN, STONE } from "@sequoia-leaf/kit/palette.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import { clamp, hash, makeCanvas, type Pt, vnoise } from "@sequoia-leaf/kit/util.ts";
import { CGH, CGW, TRAIL, YARD } from "@sequoia-leaf/town/camp.ts";
import { CELL, type Trodden, troddenD } from "@sequoia-leaf/town/map/grid.ts";

import { putRgb, rgbList } from "./gpu.ts";

/** The clearing, in art pixels. */
export const CW = CGW * CELL;
export const CH = CGH * CELL;

/** Where the floor's picture sits in the world. */
export const CAMP_GROUND = { x: -72, y: 48, w: CW + 144, h: CH + 24 };

/** The middle of the trail, as it comes in from the east. */
export const TRAIL_Y = ((TRAIL.y0 + TRAIL.y1 + 1) * CELL) / 2;
/** Where somebody on the trail is out of sight among the trees, and where they stand once they are in. */
export const TRAIL_END: Pt = { x: CW + 14, y: TRAIL_Y + 2 };
export const TRAIL_IN: Pt = { x: (TRAIL.x0 + 1) * CELL, y: TRAIL_Y + 2 };

const DEEP = ["#141f1c", "#19291f", "#1e3324"] as const;
const DEEP_RGB = rgbList(DEEP);
const EARTH_RGB = rgbList(EARTH);
const STONE_RGB = rgbList(STONE);
const GREEN_RGB = rgbList(GREEN);
const TRAIL_FADE = rgb("#3a2a22");
const clampIdx = (i: number, max: number): number => clamp(Math.round(i), 0, max);

/**
 * The earth a camp's comings and goings have worn: in off the trail to the fire, a ring round it,
 * and on to the cabin's door. `fire` and `door` are where those are, if the camp has them out.
 */
export function wornPaths(fire: Pt | null, door: Pt | null): Trodden[] {
  const paths: Trodden[] = [[CW + 40, TRAIL_Y, TRAIL_IN.x - 10, TRAIL_Y, 8]];
  const hub = fire ?? { x: CW / 2, y: TRAIL_Y };
  paths.push([TRAIL_IN.x - 10, TRAIL_Y, hub.x, hub.y, 6]);
  if (fire) paths.push([fire.x, fire.y, fire.x, fire.y, 30]);
  if (door) paths.push([hub.x, hub.y, door.x, door.y + 4, 5], [door.x, door.y + 2, door.x, door.y + 2, 9]);
  return paths;
}

/** Where the far hedge tops out; a camp's own number gives it a line of its own. */
export function campHedge(x: number, seed: number): number {
  return Math.round(58 + vnoise(x / 13, 0, 21 + seed) * 7 + vnoise(x / 5, 3, 22 + seed) * 3);
}

const YARD_X0 = YARD.x0 * CELL;
const YARD_X1 = (YARD.x1 + 1) * CELL;
const YARD_Y0 = YARD.y0 * CELL;
const YARD_Y1 = (YARD.y1 + 1) * CELL;

function paintCampGrass(d: Uint8ClampedArray, off: number, x: number, y: number, td: number, seed: number): void {
  const n = vnoise(x / 34, y / 13, 3 + seed);
  let idx = n > 0.7 ? 3 : n < 0.27 ? 1 : 2;
  const edge = Math.min(x - YARD_X0 + 10, YARD_X1 + 10 - x, (y - YARD_Y0 + 16) * 1.4, (YARD_Y1 + 12 - y) * 1.2);
  if (edge < 6 + vnoise(x / 26, y / 20, 8 + seed) * 40) idx -= 1;
  if (td < 1.6) idx -= 1;
  idx = clamp(idx, 0, 3);
  const gx = Math.floor(x / 13);
  const gy = Math.floor(y / 9);
  if (hash(gx, gy, 31 + seed) > 0.62) {
    const dx = x - (gx * 13 + 1 + Math.floor(hash(gx, gy, 32) * 9));
    const dy = y - (gy * 9 + 3 + Math.floor(hash(gx, gy, 33) * 5));
    if ((dx === 0 && dy === 0) || (dx === 2 && dy === 0))
      return putRgb(d, off, GREEN_RGB, clamp(idx - 1, 0, GREEN.length - 1));
    if (dx === 1 && dy === -1) return putRgb(d, off, GREEN_RGB, clamp(idx + 1, 0, GREEN.length - 1));
  }
  putRgb(d, off, GREEN_RGB, idx);
}

function paintCampPixel(
  d: Uint8ClampedArray,
  off: number,
  x: number,
  y: number,
  top: number,
  seed: number,
  paths: readonly Trodden[],
): void {
  if (y < top + 5) return putRgb(d, off, DEEP_RGB, clampIdx((y - top) / 3 + hash(x >> 1, y, 71) * 0.8, 2));
  const td = troddenD(paths, x, y);
  if (x < 0 || x >= CW || y > CH + 10) {
    if (td < 0 && x >= CW) {
      const gone = (x - CW) / 46 + hash(x, y, 73) * 0.35;
      if (gone > 1) return putRgb(d, off, DEEP_RGB, 1);
      if (gone > 0.55) {
        d[off] = TRAIL_FADE[0];
        d[off + 1] = TRAIL_FADE[1];
        d[off + 2] = TRAIL_FADE[2];
        d[off + 3] = 255;
        return;
      }
      return putRgb(d, off, EARTH_RGB, 0);
    }
    return putRgb(d, off, DEEP_RGB, clampIdx(vnoise(x / 12, y / 9, 72 + seed) * 2.4, 2));
  }
  if (td < 0) {
    if (td > -2.2) return putRgb(d, off, EARTH_RGB, 0);
    if (hash(x >> 1, y, 43) > 0.994) return putRgb(d, off, STONE_RGB, 1);
    if (hash(x, y >> 1, 44) > 0.985) return putRgb(d, off, EARTH_RGB, 0);
    return putRgb(d, off, EARTH_RGB, vnoise(x / 15, y / 8, 41 + seed) > 0.62 ? 2 : 1);
  }
  paintCampGrass(d, off, x, y, td, seed);
}

export function paintCampGround(seed: number, paths: readonly Trodden[]): HTMLCanvasElement {
  const w = CAMP_GROUND.w;
  const h = CAMP_GROUND.h;
  const { c, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  const d = img.data;
  const tops = new Float32Array(w);
  for (let px = 0; px < w; px++) tops[px] = campHedge(px + CAMP_GROUND.x, seed);
  for (let py = 0; py < h; py++) {
    const y = py + CAMP_GROUND.y;
    const rowOff = py * w * 4;
    for (let px = 0; px < w; px++) {
      const top = tops[px] ?? 0;
      if (y < top) continue;
      paintCampPixel(d, rowOff + px * 4, px + CAMP_GROUND.x, y, top, seed, paths);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}
