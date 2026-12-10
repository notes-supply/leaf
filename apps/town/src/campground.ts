import { BARK, CREAM, EARTH, GOLD, GREEN, SKY, STONE } from "@sequoia-leaf/kit/palette.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import { clamp, type Ctx, hash, makeCanvas, type Pt, vnoise } from "@sequoia-leaf/kit/util.ts";
import { CGH, CGW, COURT, CROSS, ENTRY, MEADOW, STEPS, TRAIL, YARD } from "@sequoia-leaf/town/camp.ts";
import { CELL, type Trodden, troddenD } from "@sequoia-leaf/town/map/grid.ts";

import { putRgb, rgbList } from "./gpu.ts";

export const CW = CGW * CELL;
export const CH = CGH * CELL;

export const CAMP_GROUND = { x: -72, y: 48, w: CW + 144, h: CH + 24 };

export const TRAIL_Y = ((TRAIL.y0 + TRAIL.y1 + 1) * CELL) / 2;
export const TRAIL_END: Pt = { x: CW + 14, y: TRAIL_Y + 2 };
export const TRAIL_IN: Pt = { x: ENTRY.x * CELL + 4, y: TRAIL_Y + 2 };
/** Where the trail comes into the yard: the way in the yard always had. */
const MOUTH_X = (TRAIL.x0 + 1) * CELL;

interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}
const pixels = (b: Box): Box => ({ x0: b.x0 * CELL, y0: b.y0 * CELL, x1: (b.x1 + 1) * CELL, y1: (b.y1 + 1) * CELL });
const YARD_PX = pixels(YARD);
const COURT_PX = pixels(COURT);
const MEADOW_PX = pixels(MEADOW);
/** The upper ground as two boxes that overlap, so that the yard runs into the court with no seam; and the meadow. */
const LEVELS: readonly Box[] = [YARD_PX, { ...COURT_PX, x0: YARD_PX.x0 }, MEADOW_PX];

/** The bank the upper ground ends in, two squares deep: its lip, and the meadow's first row at its foot. */
export const BANK = { top: YARD_PX.y1, foot: MEADOW_PX.y0, x0: YARD_PX.x0, x1: COURT_PX.x1 };
/** The steps down the bank, in pixels across, west to east. */
const STEPS_PX = STEPS.map((s) => ({ x0: s.x0 * CELL, x1: (s.x1 + 1) * CELL }));
const stepsAt = (i: number): number => ((STEPS_PX[i]?.x0 ?? 0) + (STEPS_PX[i]?.x1 ?? 0)) / 2;
/** The path across the court, by its middle. */
export const CROSS_X = ((CROSS.x0 + CROSS.x1 + 1) * CELL) / 2;
/** Where the store stands, at the top of that path: its foot against the trees. */
export const STORE_AT: Pt = { x: CROSS_X, y: COURT_PX.y0 - 2 };
/** The ring of stones on the meadow, below the steps under the fire. */
export const RING = { x: stepsAt(1), y: MEADOW_PX.y0 + 72, r: 21, stones: 10, at: 27 } as const;

const DEEP = ["#141f1c", "#19291f", "#1e3324"] as const;
const DEEP_RGB = rgbList(DEEP);
const EARTH_RGB = rgbList(EARTH);
const STONE_RGB = rgbList(STONE);
const GREEN_RGB = rgbList(GREEN);
const BARK_RGB = rgbList(BARK);
const BLOOM_RGB = rgbList([CREAM, SKY[4], GOLD[1]]);
const TRAIL_FADE = rgb("#3a2a22");
const clampIdx = (i: number, max: number): number => clamp(Math.round(i), 0, max);

/**
 * The camp's worn earth: the trail in from the gate to the yard's own way in and on to the fire, the court worn
 * round where the path from the store to the steps crosses it, the fire's round and the way to the cabin's door,
 * and the ways down the steps to the meadow and its ring of stones.
 */
export function wornPaths(fire: Pt | null, door: Pt | null): Trodden[] {
  const hub = fire ?? { x: stepsAt(1), y: TRAIL_Y };
  const paths: Trodden[] = [
    [CW + 40, TRAIL_Y, MOUTH_X - 10, TRAIL_Y, 8],
    [MOUTH_X - 10, TRAIL_Y, hub.x, hub.y, 6],
    [CROSS_X - 12, TRAIL_Y, CROSS_X + 12, TRAIL_Y, 26],
    [CROSS_X, COURT_PX.y0 + 2, CROSS_X, BANK.top - 1, 6],
    [CROSS_X, BANK.foot, CROSS_X - 6, BANK.foot + 18, 6],
    [hub.x, hub.y, RING.x, BANK.top - 1, 5],
    [RING.x, BANK.foot, RING.x, RING.y, 5],
    [RING.x, RING.y, RING.x, RING.y, RING.r],
    [stepsAt(0), BANK.top - 6, stepsAt(0), BANK.foot + 8, 5],
  ];
  if (fire) paths.push([fire.x, fire.y, fire.x, fire.y, 30]);
  if (door) paths.push([hub.x, hub.y, door.x, door.y + 4, 5], [door.x, door.y + 2, door.x, door.y + 2, 9]);
  return paths;
}

export function campHedge(x: number, seed: number): number {
  return Math.round(58 + vnoise(x / 13, 0, 21 + seed) * 7 + vnoise(x / 5, 3, 22 + seed) * 3);
}

/** How far inside the camp's ground a pixel is: its edges grow dark, and the trees beyond them darker. */
function inside(x: number, y: number): number {
  let best = -999;
  for (const b of LEVELS) {
    const e = Math.min(x - b.x0 + 10, b.x1 + 10 - x, (y - b.y0 + 16) * 1.4, (b.y1 + 12 - y) * 1.2);
    if (e > best) best = e;
  }
  return best;
}

/** The lawn's shade at a pixel, 0 (darkest) to 3: blotches, darker at the camp's edges and beside worn earth. */
function shade(x: number, y: number, td: number, seed: number): number {
  const n = vnoise(x / 34, y / 13, 3 + seed);
  let idx = n > 0.7 ? 3 : n < 0.27 ? 1 : 2;
  if (inside(x, y) < 6 + vnoise(x / 26, y / 20, 8 + seed) * 40) idx -= 1;
  if (td < 1.6) idx -= 1;
  return clamp(idx, 0, 3);
}

/** The yard's and the court's grass: mown, with a tuft here and there. */
function paintLawn(d: Uint8ClampedArray, off: number, x: number, y: number, td: number, seed: number): void {
  const idx = shade(x, y, td, seed);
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

/**
 * The meadow's grass: left long, in blades three pixels high, and in flower in drifts: each drift mostly one colour,
 * thick at its heart and thinning out, with bare grass between the drifts.
 */
function paintMeadow(d: Uint8ClampedArray, off: number, x: number, y: number, td: number, seed: number): void {
  const idx = shade(x, y, td, seed);
  const gx = Math.floor(x / 5);
  const gy = Math.floor(y / 5);
  const dx = x - (gx * 5 + Math.floor(hash(gx, gy, 132) * 4));
  const dy = y - (gy * 5 + 2 + Math.floor(hash(gx, gy, 133) * 3));
  if (dx !== 0 || dy > 0 || dy < -2 || hash(gx, gy, 131 + seed) < 0.3) return putRgb(d, off, GREEN_RGB, idx);
  const drift = vnoise(x / 36, y / 22, 135 + seed);
  if (dy === -2 && td > 5 && drift > 0.56 && hash(gx, gy, 136) < (drift - 0.56) * 5) {
    const kind = vnoise(x / 110, y / 80, 137 + seed) * 3;
    return putRgb(
      d,
      off,
      BLOOM_RGB,
      hash(gx, gy, 134) > 0.8 ? Math.floor(hash(gx, gy, 138) * 3) : clampIdx(kind - 0.5, 2),
    );
  }
  putRgb(d, off, GREEN_RGB, clamp(idx + (dy === 0 ? -1 : 1), 0, GREEN.length - 1));
}

/**
 * Whether a pixel is on one of the flat stones the court is laid with, and which of a stone's three tones: stones
 * in rows, each row half a stone along from the last, with earth between them.
 */
function flagstone(x: number, y: number): number {
  const row = Math.floor(y / 6);
  const sx = x + (row % 2) * 6;
  const col = Math.floor(sx / 11);
  const px = sx - col * 11;
  const py = y - row * 6;
  // Each stone is its own length, and one in seven was never laid.
  const long = 7 + Math.floor(hash(col, row, 143) * 3);
  if (px > long || py > 3 || hash(col, row, 144) > 0.86) return -1;
  if ((px === 0 || px === long) && (py === 0 || py === 3)) return -1;
  return py === 0 ? 2 : py === 3 ? 0 : hash(col, row, 141) > 0.7 ? 2 : 1;
}

/** Whether a pixel is on one of the ring's stones, evenly round it, and which of a stone's tones. */
function ringStone(x: number, y: number): number {
  const rx = x - RING.x;
  const ry = (y - RING.y) / 0.72;
  const far = Math.hypot(rx, ry);
  if (far < RING.at - 6 || far > RING.at + 6) return -1;
  const turn = (Math.PI * 2) / RING.stones;
  const k = Math.round(Math.atan2(ry, rx) / turn);
  const cx = Math.round(RING.x + Math.cos(k * turn) * RING.at);
  const cy = Math.round(RING.y + Math.sin(k * turn) * RING.at * 0.72);
  const dx = Math.abs(x - cx);
  const dy = y - cy;
  if (dx > 3 || dy < -2 || dy > 2 || (dx === 3 && (dy === -2 || dy === 2))) return -1;
  return dy === -2 ? 3 : dy === 2 ? 0 : dy === -1 ? 2 : 1;
}

/** Worn earth: a dark edge, a pebble now and then; and where the court is laid with stones, the stones. */
function paintEarth(d: Uint8ClampedArray, off: number, x: number, y: number, td: number, seed: number): void {
  if (td > -2.2) return putRgb(d, off, EARTH_RGB, 0);
  if (x > COURT_PX.x0 - 8 && Math.abs(y - TRAIL_Y) < 34 && Math.abs(x - CROSS_X) < 44) {
    const flag = flagstone(x, y);
    // Laid whole in the middle, and stone by stone out towards the grass.
    if (
      flag >= 0 &&
      (td < -7 || hash(Math.floor((x + (Math.floor(y / 6) % 2) * 6) / 11), Math.floor(y / 6), 142) > 0.5)
    )
      return putRgb(d, off, STONE_RGB, flag);
  }
  if (hash(x >> 1, y, 43) > 0.994) return putRgb(d, off, STONE_RGB, 1);
  if (hash(x, y >> 1, 44) > 0.985) return putRgb(d, off, EARTH_RGB, 0);
  putRgb(d, off, EARTH_RGB, vnoise(x / 15, y / 8, 41 + seed) > 0.62 ? 2 : 1);
}

/** How far down the bank's lip is at a column: it wanders a few pixels, as the ground does. */
const lipAt = (x: number, seed: number): number => BANK.top - 1 + Math.round(vnoise(x / 23, 0, 91 + seed) * 4);
/** How tall the bank's face is at a column: nothing at its two ends, where it runs out into the trees. */
const faceAt = (x: number, seed: number): number =>
  Math.round((8 + vnoise(x / 9, 1, 92 + seed) * 2) * clamp(Math.min(x - BANK.x0, BANK.x1 - x) / 14, 0, 1));

/** A flight of steps down the bank at a column, if there is one there. */
const stepsOver = (x: number): { x0: number; x1: number } | undefined =>
  STEPS_PX.find((s) => x >= s.x0 - 2 && x < s.x1 + 2);

/**
 * A pixel of a flight of steps: four split logs let into the bank, each lit along its top and dark down its face,
 * each a pixel wider than the one above, between two posts.
 */
function paintSteps(d: Uint8ClampedArray, off: number, x: number, y: number, s: { x0: number; x1: number }): void {
  const row = y - BANK.top;
  const tread = Math.floor(row / 4);
  const half = (s.x1 - s.x0) / 2 - 2 + tread;
  const mid = (s.x0 + s.x1) / 2;
  const out = Math.abs(x + 0.5 - mid) - half;
  if (out > 1) return putRgb(d, off, EARTH_RGB, row < 9 ? 1 : 0);
  if (out > 0) return putRgb(d, off, BARK_RGB, row % 4 === 0 ? 3 : 0);
  const part = row % 4;
  putRgb(d, off, BARK_RGB, part === 0 ? 4 : part === 1 ? 3 : part === 2 ? 2 : 0);
}

/**
 * A pixel of the bank, from just above its lip to its shadow on the meadow; false where the pixel is the lawn's or
 * the meadow's own. Grass hangs over the lip, the face is earth with a stone in it here and there, and the bank's
 * shadow lies on the grass at its foot.
 */
function paintBank(d: Uint8ClampedArray, off: number, x: number, y: number, seed: number): boolean {
  const flight = stepsOver(x);
  if (flight) {
    if (y < BANK.top || y >= BANK.foot) return false;
    paintSteps(d, off, x, y, flight);
    return true;
  }
  const tall = faceAt(x, seed);
  if (tall <= 0) return false;
  const row = y - lipAt(x, seed);
  if (row < 0 || row > tall + 3) return false;
  // Grass hangs over the lip everywhere, and in stretches grows right down the bank, so that the earth shows only
  // here and there along it.
  const grown = vnoise(x / 15, 2, 98 + seed) > 0.47;
  if (row === 0) putRgb(d, off, GREEN_RGB, hash(x, 3, 93 + seed) > 0.3 ? 4 : 3);
  else if (row === 1) putRgb(d, off, GREEN_RGB, hash(x >> 1, 4, 94 + seed) > 0.4 ? 3 : 2);
  else if (row > tall) putRgb(d, off, GREEN_RGB, row === tall + 3 && hash(x, 5, 95 + seed) > 0.5 ? 1 : 0);
  else if (grown)
    putRgb(d, off, GREEN_RGB, clamp(2 - Math.floor((row * 3) / tall) + (hash(x, row, 99) > 0.8 ? 1 : 0), 0, 3));
  else if (row === 2 && hash(x, 7, 100 + seed) > 0.5) putRgb(d, off, GREEN_RGB, 2);
  else if (hash(Math.floor(x / 5), Math.floor(row / 3), 96 + seed) > 0.84)
    putRgb(d, off, STONE_RGB, row % 3 === 0 ? 2 : row % 3 === 1 ? 1 : 0);
  else if (row === tall || hash(x >> 1, 6, 97 + seed) > 0.8) putRgb(d, off, EARTH_RGB, 0);
  else putRgb(d, off, EARTH_RGB, row < 5 ? 1 : 0);
  return true;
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
  const low = y >= BANK.top + 4;
  if (y >= BANK.top - 3 && y < BANK.foot + 6 && x >= BANK.x0 && x < BANK.x1 && paintBank(d, off, x, y, seed)) return;
  const stone = low ? ringStone(x, y) : -1;
  if (stone >= 0) return putRgb(d, off, STONE_RGB, stone);
  if (td < 0) return paintEarth(d, off, x, y, td, seed);
  if (low) return paintMeadow(d, off, x, y, td, seed);
  paintLawn(d, off, x, y, td, seed);
}

/** A box of the ground's picture, in the picture's own pixels: from `x0`, `y0` up to, not including, `x1`, `y1`. */
export interface GroundBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** The pixels of a box of the ground's picture, four numbers a pixel, row by row: nothing above the far hedge. */
export function groundPixels(box: GroundBox, seed: number, paths: readonly Trodden[]): Uint8ClampedArray {
  const wide = box.x1 - box.x0;
  const d = new Uint8ClampedArray(wide * (box.y1 - box.y0) * 4);
  const tops = new Float32Array(wide);
  for (let px = 0; px < wide; px++) tops[px] = campHedge(px + box.x0 + CAMP_GROUND.x, seed);
  for (let py = box.y0; py < box.y1; py++) {
    const y = py + CAMP_GROUND.y;
    const rowOff = (py - box.y0) * wide * 4;
    for (let px = 0; px < wide; px++) {
      const top = tops[px] ?? 0;
      if (y < top) continue;
      paintCampPixel(d, rowOff + px * 4, px + box.x0 + CAMP_GROUND.x, y, top, seed, paths);
    }
  }
  return d;
}

const WHOLE: GroundBox = { x0: 0, y0: 0, x1: CAMP_GROUND.w, y1: CAMP_GROUND.h };

function put(g: Ctx, box: GroundBox, pixels: Uint8ClampedArray): void {
  const img = g.createImageData(box.x1 - box.x0, box.y1 - box.y0);
  img.data.set(pixels);
  g.putImageData(img, box.x0, box.y0);
}

export function paintCampGround(seed: number, paths: readonly Trodden[]): HTMLCanvasElement {
  const { c, g } = makeCanvas(CAMP_GROUND.w, CAMP_GROUND.h);
  put(g, WHOLE, groundPixels(WHOLE, seed, paths));
  return c;
}

/** As far from a stretch of worn earth as it changes the ground: its ragged edge, the dark rim, the grass darker beside it. */
const REACH = 12;

/**
 * The box of the ground a change of worn earth can have changed: round the stretches that are in one list and not
 * the other (the fire moved, or the cabin). Null if nothing differs.
 */
export function movedBox(was: readonly Trodden[], now: readonly Trodden[]): GroundBox | null {
  const key = (t: Trodden): string => t.join();
  const kept = new Set(was.map(key));
  const stays = new Set(now.map(key));
  const moved = [...was.filter((t) => !stays.has(key(t))), ...now.filter((t) => !kept.has(key(t)))];
  if (moved.length === 0) return null;
  const reach = (t: Trodden): number => t[4] + REACH;
  const box = {
    x0: clamp(Math.floor(Math.min(...moved.map((t) => Math.min(t[0], t[2]) - reach(t))) - CAMP_GROUND.x), 0, WHOLE.x1),
    y0: clamp(Math.floor(Math.min(...moved.map((t) => Math.min(t[1], t[3]) - reach(t))) - CAMP_GROUND.y), 0, WHOLE.y1),
    x1: clamp(Math.ceil(Math.max(...moved.map((t) => Math.max(t[0], t[2]) + reach(t))) - CAMP_GROUND.x), 0, WHOLE.x1),
    y1: clamp(Math.ceil(Math.max(...moved.map((t) => Math.max(t[1], t[3]) + reach(t))) - CAMP_GROUND.y), 0, WHOLE.y1),
  };
  return box.x1 > box.x0 && box.y1 > box.y0 ? box : null;
}

/** Paints again only the ground a change of worn earth can have changed (`movedBox`). The rest is as it was painted. */
export function repaintCampGround(
  c: HTMLCanvasElement,
  seed: number,
  was: readonly Trodden[],
  now: readonly Trodden[],
): void {
  const g = c.getContext("2d");
  const box = movedBox(was, now);
  if (g && box) put(g, box, groundPixels(box, seed, now));
}
