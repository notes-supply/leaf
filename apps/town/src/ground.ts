/**
 * The big painted pieces, each worked out a pixel at a time and kept: the clearing's floor, the
 * sunset behind the far trees, the enormous trunks, and the ferns along the near edge, parted by the way
 * out under Guild Town's gate while the town has it.
 */

import { BARK, CREAM, EARTH, GOLD, GREEN, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { R, rgb } from "@sequoia-leaf/kit/pix.ts";
import { clamp, type Ctx, hash, makeCanvas, type Pt, vnoise } from "@sequoia-leaf/kit/util.ts";
import { BOUNDS, gateway, hedgeY, pathD, piece, pondD } from "@sequoia-leaf/town/map/map.ts";

import { putRgb, rgbList } from "./gpu.ts";

/** The town's edges, in its pixels. */
const LEFT = BOUNDS.x;
const RIGHT = BOUNDS.x + BOUNDS.w;
const TOP = BOUNDS.y;
const FOOT = BOUNDS.y + BOUNDS.h;

/** Deep forest floor, where nobody walks. */
export const DEEP = ["#141f1c", "#19291f", "#1e3324"] as const;

const DEEP_RGB = rgbList(DEEP);
const WATER_RGB = rgbList(WATER);
const EARTH_RGB = rgbList(EARTH);
const STONE_RGB = rgbList(STONE);
const GREEN_RGB = rgbList(GREEN);
const SKY_RGB = rgbList(SKY);
const CREAM_RGB = rgb(CREAM);
const GOLD1_RGB = rgb(GOLD[1]);
const GOLD2_RGB = rgb(GOLD[2]);
const clampIdx = (i: number, max: number): number => clamp(Math.round(i), 0, max);

const writeTuple = (d: Uint8ClampedArray, off: number, c: readonly [number, number, number]): void => {
  d[off] = c[0];
  d[off + 1] = c[1];
  d[off + 2] = c[2];
  d[off + 3] = 255;
};

/** Where the floor's picture sits in the world: the town, and the forest floor a way out from it. */
export const GROUND = { x: LEFT - 72, y: TOP + 48, w: BOUNDS.w + 144, h: BOUNDS.h + 24 };

/** The dark ferns along the near edge, drawn over everything that walks. */
export const NEAR = { x: LEFT - 72, y: FOOT - 34, w: BOUNDS.w + 144, h: 106 };
/** The near edge's floor going dark, in its rows: clear at `from`, wholly dark from `to`. */
export const NEAR_DARK = { from: 30, to: 70 } as const;

/**
 * Whether the ground at (x, y) is the deep forest's floor: beside the town, and below its foot only where
 * the near edge has made the floor wholly dark. Down to there the clearing's floor runs on, so at the
 * lowest view, under the dock, it goes dark evenly, with no straight line where the forest's begins.
 */
export const deepFloor = (x: number, y: number): boolean => x < LEFT || x >= RIGHT || y > NEAR.y + NEAR_DARK.to;

function paintGroundPixel(d: Uint8ClampedArray, off: number, x: number, y: number, top: number, inGate: boolean): void {
  if (inGate) {
    if (y < top + 1) return writeTuple(d, off, CREAM_RGB);
    if (y < top + 3) return writeTuple(d, off, GOLD1_RGB);
    if (y < top + 7) return putRgb(d, off, EARTH_RGB, 2);
  } else if (y < top + 5) return putRgb(d, off, DEEP_RGB, clampIdx((y - top) / 3 + hash(x >> 1, y, 71) * 0.8, 2));
  if (deepFloor(x, y)) return putRgb(d, off, DEEP_RGB, clampIdx(vnoise(x / 12, y / 9, 72) * 2.4, 2));

  const pd = pondD(x, y);
  if (pd < 0) {
    if (pd > -2.4) return putRgb(d, off, WATER_RGB, 2);
    if (pd > -11 + vnoise(x / 8, y / 5, 51) * 5) return putRgb(d, off, WATER_RGB, 1);
    return putRgb(d, off, WATER_RGB, (y & 3) === 0 && hash(x >> 2, y, 52) > 0.86 ? 1 : 0);
  }
  if (pd < 4.6) {
    if (pd > 3.4) return putRgb(d, off, EARTH_RGB, 0);
    const peb = hash(x >> 1, y >> 1, 53);
    return peb > 0.9
      ? putRgb(d, off, STONE_RGB, 2)
      : peb > 0.8
        ? putRgb(d, off, STONE_RGB, 1)
        : putRgb(d, off, EARTH_RGB, 2);
  }

  const td = pathD(x, y);
  if (td < 0) {
    if (td > -2.2) return putRgb(d, off, EARTH_RGB, 0);
    if (hash(x >> 1, y, 43) > 0.994) return putRgb(d, off, STONE_RGB, 1);
    if (hash(x, y >> 1, 44) > 0.985) return putRgb(d, off, EARTH_RGB, 0);
    return putRgb(d, off, EARTH_RGB, vnoise(x / 15, y / 8, 41) > 0.62 ? 2 : 1);
  }

  paintGrassPixel(d, off, x, y, td);
}

function paintGrassPixel(d: Uint8ClampedArray, off: number, x: number, y: number, td: number): void {
  const n = vnoise(x / 34, y / 13, 3);
  let idx = n > 0.7 ? 3 : n < 0.27 ? 1 : 2;
  const edge = Math.min(x - LEFT - 30, RIGHT - 30 - x, (y - TOP - 80) * 1.4, (FOOT - 14 - y) * 1.2);
  if (edge < 6 + vnoise(x / 26, y / 20, 8) * 44) idx -= 1;
  if (td < 1.6) idx -= 1;
  idx = clamp(idx, 0, 3);
  const gx = Math.floor(x / 13);
  const gy = Math.floor(y / 9);
  if (hash(gx, gy, 31) > 0.62) {
    const dx = x - (gx * 13 + 1 + Math.floor(hash(gx, gy, 32) * 9));
    const dy = y - (gy * 9 + 3 + Math.floor(hash(gx, gy, 33) * 5));
    if ((dx === 0 && dy === 0) || (dx === 2 && dy === 0))
      return putRgb(d, off, GREEN_RGB, clamp(idx - 1, 0, GREEN.length - 1));
    if (dx === 1 && dy === -1) return putRgb(d, off, GREEN_RGB, clamp(idx + 1, 0, GREEN.length - 1));
  }
  putRgb(d, off, GREEN_RGB, idx);
}

function groundColumns(w: number): { tops: Float32Array; gates: Uint8Array } {
  const tops = new Float32Array(w);
  const gates = new Uint8Array(w);
  for (let px = 0; px < w; px++) {
    const x = px + GROUND.x;
    tops[px] = hedgeY(x);
    gates[px] = gateway(x) > 0.5 ? 1 : 0;
  }
  return { tops, gates };
}

function paintGroundRows(
  d: Uint8ClampedArray,
  w: number,
  tops: Float32Array,
  gates: Uint8Array,
  fromY: number,
  toY: number,
): void {
  for (let py = fromY; py < toY; py++) {
    const y = py + GROUND.y;
    const rowOff = py * w * 4;
    for (let px = 0; px < w; px++) {
      const top = tops[px] ?? 0;
      if (y < top) continue;
      paintGroundPixel(d, rowOff + px * 4, px + GROUND.x, y, top, gates[px] === 1);
    }
  }
}

export function paintGround(): HTMLCanvasElement {
  const w = GROUND.w;
  const h = GROUND.h;
  const { c, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  const { tops, gates } = groundColumns(w);
  paintGroundRows(img.data, w, tops, gates, 0, h);
  g.putImageData(img, 0, 0);
  return c;
}

/** Paints the clearing floor across short row slices so first load stays under the frame budget. */
export async function paintGroundSliced(pause: () => Promise<void>): Promise<HTMLCanvasElement> {
  const w = GROUND.w;
  const h = GROUND.h;
  const { c, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  const { tops, gates } = groundColumns(w);
  const step = Math.ceil(h / 4);
  for (let py = 0; py < h; py += step) {
    paintGroundRows(img.data, w, tops, gates, py, Math.min(h, py + step));
    if (py + step < h) await pause(); // oxlint-disable-line no-await-in-loop -- slice boot
  }
  g.putImageData(img, 0, 0);
  return c;
}

// ---------- the sunset ----------

const GATE = piece("gate");

/**
 * The backdrop's picture, the sun at `sunX` across it: it hangs with the sun behind the gate, its row
 * `horizon` at world height `SKYLINE.worldY`.
 */
export const SKYLINE = { w: 760, h: 300, horizon: 252, worldX: GATE.x - 380, worldY: GATE.y - 12, sunX: 380 };

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const dither = (x: number, y: number): number => ((BAYER[(y & 3) * 4 + (x & 3)] ?? 0) + 0.5) / 16;

const SKY_STOPS = [0, 0.3, 0.47, 0.6, 0.73, 0.85, 0.94, 1.2];
const CLOUDS: readonly (readonly [number, number, number, number, number])[] = [
  [150, 158, 78, 3, 4],
  [470, 182, 96, 3, 5],
  [330, 128, 58, 2, 3],
  [600, 150, 66, 2, 4],
  [90, 208, 64, 2, 5],
  [660, 214, 70, 2, 6],
];

/** Precomputes minimum distance from each column to the nearest trunk edge (negative = inside trunk at flare=0). */
function farTrunkGap(w: number, spacing: number, thin: number, wide: number, seed: number): Float32Array {
  const gap = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    let best = 9999;
    const k0 = Math.floor(x / spacing) - 1;
    for (let k = k0; k <= k0 + 2; k++) {
      if (hash(k, seed, 61) < 0.18) continue;
      const cx = k * spacing + hash(k, seed, 62) * spacing * 0.6;
      const half = (thin + hash(k, seed, 63) * (wide - thin)) / 2;
      const g = Math.abs(x - cx) - half;
      if (g < best) best = g;
    }
    gap[x] = best;
  }
  return gap;
}

function paintSkyPixel(d: Uint8ClampedArray, off: number, x: number, y: number, horizon: number, sunX: number): void {
  const sun = Math.hypot(x - sunX, (y - horizon) * 1.05);
  if (sun < 13) return writeTuple(d, off, CREAM_RGB);
  if (sun < 21) return writeTuple(d, off, GOLD2_RGB);
  for (const [cx, cy, rx, ry, col] of CLOUDS) {
    const e = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
    if (e < 0.75 + vnoise(x / 7, y / 2, 69) * 0.5) return putRgb(d, off, SKY_RGB, clampIdx(col, SKY.length - 1));
  }
  const v = y / horizon + Math.max(0, 1 - sun / 110) * 0.16;
  let band = 0;
  while (band < SKY_STOPS.length - 2 && v >= (SKY_STOPS[band + 1] ?? 9)) band++;
  const lo = SKY_STOPS[band] ?? 0;
  const hi = SKY_STOPS[band + 1] ?? 1;
  const t = (v - lo) / (hi - lo);
  if (band === 0 && hash(x, y, 70) > 0.9984) return writeTuple(d, off, CREAM_RGB);
  const idx = t > 0.55 && dither(x, y) < (t - 0.55) / 0.45 ? band + 1 : band;
  putRgb(d, off, SKY_RGB, clampIdx(idx, SKY.length - 1));
}

export function paintBackdrop(): HTMLCanvasElement {
  const { w, h, horizon, sunX } = SKYLINE;
  const { c, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  const d = img.data;
  const canopyBase = new Float32Array(w);
  const canopyBand = new Float32Array(w);
  const lowBand = new Float32Array(w);
  const gapNear = farTrunkGap(w, 58, 13, 24, 2);
  const gapFar = farTrunkGap(w, 37, 6, 12, 1);
  for (let x = 0; x < w; x++) {
    canopyBase[x] = 64 + vnoise(x / 34, 0, 64) * 56 + vnoise(x / 9, 1, 65) * 16;
    canopyBand[x] = 13 + vnoise(x / 6, 2, 67) * 9;
    lowBand[x] = horizon - 5 - vnoise(x / 44, 4, 68) * 9;
  }
  for (let y = 0; y < h; y++) {
    const rowOff = y * w * 4;
    if (y >= horizon) {
      for (let x = 0; x < w; x++) putRgb(d, rowOff + x * 4, DEEP_RGB, 0);
      continue;
    }
    const flare = Math.max(0, y - (horizon - 12)) * 0.4;
    for (let x = 0; x < w; x++) {
      const off = rowOff + x * 4;
      const canopy = (canopyBase[x] ?? 64) + vnoise(x / 3, y / 3, 66) * 5;
      if (y < canopy) {
        putRgb(d, off, SKY_RGB, 0);
        continue;
      }
      const open = Math.abs(x - sunX) < 30;
      if (!open && (gapNear[x] ?? 99) < flare) {
        putRgb(d, off, SKY_RGB, 0);
        continue;
      }
      if (y < canopy + (canopyBand[x] ?? 13) || (!open && (y > (lowBand[x] ?? horizon) || (gapFar[x] ?? 99) < flare))) {
        putRgb(d, off, SKY_RGB, 1);
        continue;
      }
      paintSkyPixel(d, off, x, y, horizon, sunX);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

// ---------- the enormous trunks ----------

const TRUNK_RAMP = ["#1c1019", "#2a1519", ...BARK];
const TRUNK_RGB = rgbList(TRUNK_RAMP);
const TRUNK_MAX = TRUNK_RAMP.length - 1;

export interface Painted {
  c: HTMLCanvasElement;
  /** Where the picture's foot is: this pixel goes on the trunk's spot in the world. */
  ax: number;
  ay: number;
}

/**
 * How far a trunk's bark reaches either side of its middle on row `y` of its picture (`paintTrunk`):
 * `hw` up the trunk, spreading into the roots near the foot.
 */
export function trunkHalf(hw: number, height: number, seed: number, y: number): number {
  const flare = Math.round(hw * 0.5);
  const rootH = hw * 1.5;
  return hw + flare * clamp((y - (height - rootH)) / rootH, 0, 1) ** 2.6 + Math.sin(y * 0.021 + seed) * 1.4;
}

/** The great trunks round the clearing, by their look in the map: half their width above the roots, and their bark's seed. */
export const TRUNKS: readonly { hw: number; seed: number }[] = [
  { hw: 44, seed: 1 },
  { hw: 26, seed: 2 },
  { hw: 26, seed: 3 },
  { hw: 44, seed: 4 },
  { hw: 40, seed: 5 },
  { hw: 40, seed: 6 },
  { hw: 44, seed: 7 },
  { hw: 46, seed: 8 },
];

/** How tall a trunk's picture is, by the y of its foot: from there to well past the top of the map. */
export const trunkTall = (y: number): number => y + 210;

/**
 * A redwood trunk seen from its foot upwards: round, deeply furrowed, spreading into roots.
 * `dim` is how many rows from the top are lost in the canopy's shade; `above` more rows of it
 * go on over its top, further into that shade.
 */
const trunkCache = new Map<string, Painted>();

/** A great trunk by its look, painted from its foot (`y`) to well past the top of the map; none for a look there is not. */
export const trunkPicture = (p: { readonly look: number; readonly y: number }): Painted | null => {
  const t = TRUNKS[p.look];
  return t ? paintTrunk(t.hw, trunkTall(p.y), t.seed, 250) : null;
};

export function paintTrunk(hw: number, height: number, seed: number, dim: number, above = 0): Painted {
  const key = `${hw}:${height}:${seed}:${dim}:${above}`;
  const cached = trunkCache.get(key);
  if (cached) return cached;
  const flare = Math.round(hw * 0.5);
  const w = (hw + flare) * 2 + 4;
  const h = height + above;
  const cx = w / 2;
  const feet = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    feet[x] =
      height - 2 - 3.2 * (0.5 + 0.5 * Math.sin(x * 0.2 + seed * 2.1)) - 2 * (0.5 + 0.5 * Math.sin(x * 0.57 + seed));
  }
  const { c, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  const d = img.data;
  for (let row = 0; row < h; row++) {
    const y = row - above;
    const hf = trunkHalf(hw, height, seed, y);
    const invHf = 1 / hf;
    const rowWave = 0.3 * Math.sin(y * 0.03 + seed);
    const shade = clamp((dim - y) / 46, 0, 4);
    const yHalf = y >> 1;
    const xStart = Math.max(0, Math.floor(cx - hf - 0.5));
    const xEnd = Math.min(w - 1, Math.ceil(cx + hf - 0.5));
    const rowOff = row * w * 4;
    for (let x = xStart; x <= xEnd; x++) {
      const ft = feet[x] ?? height;
      const dx = x + 0.5 - cx;
      const off = Math.abs(dx);
      if (off >= hf || y > ft) continue;
      const u = dx * invHf;
      let idx = 4.9 - 2.5 * Math.abs(u + 0.28) ** 1.4;
      const stripe = dx / 6.5 + 0.7 * vnoise(x * 0.09, y * 0.014, seed) + rowWave;
      const f = stripe - Math.floor(stripe);
      if (f < 0.24) idx -= 1.5;
      else if (f > 0.66 && f < 0.86) idx += 0.8;
      idx += (hash(x, yHalf, seed) - 0.5) * 0.7 - shade;
      if (off > hf - 1.3 || y > ft - 1) idx = Math.min(idx, 1.4);
      putRgb(d, rowOff + x * 4, TRUNK_RGB, clampIdx(idx, TRUNK_MAX));
    }
  }
  g.putImageData(img, 0, 0);
  const res = { c, ax: Math.round(cx), ay: h - 1 };
  if (trunkCache.size >= 32) trunkCache.clear();
  trunkCache.set(key, res);
  return res;
}

// ---------- ferns ----------

/** A fern: fronds arching out from one foot, each with its rows of leaflets. */
export function drawFern(g: Ctx, bx: number, by: number, size: number, cols: readonly string[], seed: number): void {
  const n = 5 + Math.floor(hash(seed, 1, 81) * 3);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + ((i - (n - 1) / 2) * 2.3) / n + (hash(seed, i, 82) - 0.5) * 0.25;
    const len = size * (0.72 + hash(seed, i, 83) * 0.4);
    let x = bx;
    let y = by;
    const vx = Math.cos(a);
    let vy = Math.sin(a);
    const col = cols[i % cols.length] ?? "#000000";
    for (let s = 0; s < len; s++) {
      x += vx;
      y += vy;
      vy += (0.9 / size) * (1 + Math.abs(vx));
      R(g, Math.round(x), Math.round(y), 1, 1, col);
      if (s % 2 === 1 && s > 1) {
        const reach = Math.max(1, Math.round((1 - s / len) * size * 0.24));
        const k = Math.hypot(vx, vy) || 1;
        for (let q = 1; q <= reach; q++) {
          R(g, Math.round(x - (vy / k) * q), Math.round(y + (vx / k) * q), 1, 1, col);
          R(g, Math.round(x + (vy / k) * q), Math.round(y - (vx / k) * q), 1, 1, col);
        }
      }
    }
  }
}

/** A row of the way out (`wayOut`): its row of the near strip, its middle, and how far it reaches each way. */
export interface WayRow {
  readonly y: number;
  readonly x: number;
  readonly half: number;
}

/**
 * The way out under Guild Town's gate (`countrygate.ts`), while the town has it: the gate's path going on
 * south through the near ferns and out of the picture, wider as it comes nearer, each row of the strip
 * from the gate's foot down (in the strip's pixels). With the country shut there is no gate, and none.
 */
export function wayOut(gate: Pt | null): WayRow[] {
  if (gate === null) return [];
  const top = Math.round(gate.y) - NEAR.y;
  const rows = Math.max(0, NEAR.h - top);
  return Array.from({ length: rows }, (_, k) => ({
    y: top + k,
    x: Math.round(gate.x) - NEAR.x,
    half: 7 + Math.round((k * 6) / rows),
  }));
}

/** A fern of the near edge: its foot in the strip's pixels, its size, its two shades and its seed. */
export interface NearFern {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly cols: readonly string[];
  readonly seed: number;
}

/** The near edge's ferns, a row behind and a row in front, but none whose fronds would close the way out (`way`). */
export function nearFerns(way: readonly WayRow[]): NearFern[] {
  const ferns: NearFern[] = [];
  for (let i = 0; i < Math.ceil(NEAR.w / 22); i++) {
    const x = 6 + i * 22 + Math.round((hash(i, 2, 84) - 0.5) * 10);
    const size = 20 + hash(i, 3, 85) * 12;
    ferns.push({ x, y: 56 + Math.round(hash(i, 4, 86) * 8), size, cols: [DEEP[1], DEEP[2]], seed: 100 + i });
  }
  for (let i = 0; i < Math.ceil(NEAR.w / 34); i++) {
    const x = i * 34 + Math.round(hash(i, 5, 87) * 16);
    const size = 26 + hash(i, 7, 89) * 10;
    ferns.push({ x, y: 78 + Math.round(hash(i, 6, 88) * 6), size, cols: [DEEP[0], DEEP[1]], seed: 200 + i });
  }
  return ferns.filter((f) => !way.some((r) => r.y === f.y && Math.abs(f.x - r.x) <= r.half + f.size / 2));
}

/** The way out drawn: the path's earth, its edges darker, going dark into the forest floor as it comes nearer. */
function paintWay(g: Ctx, way: readonly WayRow[]): void {
  for (const [k, r] of way.entries())
    for (let dx = -r.half; dx <= r.half; dx++) {
      const x = r.x + dx;
      const dark = hash(x, r.y, 48) < (k / way.length) ** 2 * 0.6;
      const edge = Math.abs(dx) >= r.half - 1;
      const earth = edge ? EARTH[0] : hash(x >> 1, r.y, 47) > 0.86 ? EARTH[2] : EARTH[1];
      R(g, x, r.y, 1, 1, dark ? (edge ? DEEP[1] : DEEP[2]) : earth);
    }
}

/** The near edge: its floor going dark, the way out where the town has the country's gate (`gate`, its foot), and its ferns. */
export function paintNear(gate: Pt | null = null): HTMLCanvasElement {
  const { c, g } = makeCanvas(NEAR.w, NEAR.h);
  const floor = g.createLinearGradient(0, NEAR_DARK.from, 0, NEAR_DARK.to);
  floor.addColorStop(0, "rgba(20,31,28,0)");
  floor.addColorStop(1, "rgba(20,31,28,1)");
  g.fillStyle = floor;
  g.fillRect(0, NEAR_DARK.from, NEAR.w, NEAR.h - NEAR_DARK.from);
  const way = wayOut(gate);
  paintWay(g, way);
  for (const f of nearFerns(way)) drawFern(g, f.x, f.y, f.size, f.cols, f.seed);
  return c;
}
