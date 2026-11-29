/**
 * Direct-pixel table and trunk painters for `table.ts`.
 * Produces the exact clearing, stump, cloth, sunset trunks, grass and side trunks using
 * precomputed column/row tables, cached super-ellipse distances (`topD`), and pre-packed RGB
 * writes into `ImageData`, cutting resize and boot repaint time sharply.
 */
import { BARK, GREEN, SKY } from "@sequoia-leaf/kit/palette.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { clamp, hash, makeCanvas, vnoise } from "@sequoia-leaf/kit/util.ts";
import type { ClothId } from "@sequoia-leaf/raid";

import { BOARD_H, BOARD_W, GAP } from "../geometry.ts";
import { nextTick } from "../gpu.ts";
import { BOARD, CHECK, CLOTHS, RIM } from "./board.ts";

export interface PlaceRect {
  readonly w: number;
  readonly h: number;
  readonly bx: number;
  readonly by: number;
}

type Rgb = readonly [number, number, number];

const DEEP = ["#141f1c", "#19291f", "#1e3324"] as const;
const TRUNK_RAMP = ["#1c1019", "#2a1519", ...BARK];

const toRgbs = (cols: readonly string[]): readonly Rgb[] => cols.map((c) => rgb(c));

const BARK_RGB = toRgbs(BARK);
const SKY_RGB = toRgbs(SKY);
const DEEP_RGB = toRgbs(DEEP);
const GREEN_RGB = toRgbs(GREEN);
const TRUNK_RGB = toRgbs(TRUNK_RAMP);
const BARK0_RGB: Rgb = rgb(BARK[0]);
const SKY0_RGB: Rgb = rgb(SKY[0]);
const SKY1_RGB: Rgb = rgb(SKY[1]);
const RIM_DARK_RGB: Rgb = rgb(RIM.dark);
const RIM_PALE_RGB: Rgb = rgb(RIM.pale);
const WOOD_RGB: Rgb = rgb(BOARD.wood);
const RING_RGB: Rgb = rgb(BOARD.ring);
const FLECK_RGB: Rgb = rgb(BOARD.fleck);
const CHECK_RGB: Rgb = rgb(CHECK);

function writeRamp(d: Uint8ClampedArray, off: number, ramp: readonly Rgb[], i: number): void {
  const col = ramp[clamp(Math.round(i), 0, ramp.length - 1)] ?? BARK0_RGB;
  d[off] = col[0];
  d[off + 1] = col[1];
  d[off + 2] = col[2];
  d[off + 3] = 255;
}

interface ClothPalette {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly gingham: boolean;
  readonly edge: Rgb;
  readonly trim: Rgb;
  readonly ground: Rgb;
  readonly nap: Rgb;
}

function clothPalette(cloth: ClothId, p: PlaceRect): ClothPalette | null {
  if (cloth === "bare") return null;
  const t = CLOTHS[cloth];
  return {
    x0: p.bx - 9,
    x1: p.bx + BOARD_W + 9,
    y0: p.by - GAP - 8,
    y1: p.by + BOARD_H + 6,
    gingham: cloth === "gingham",
    edge: rgb(t.near.edge),
    trim: rgb(t.trim),
    ground: rgb(t.ground),
    nap: rgb(t.nap),
  };
}

function writeRgb(d: Uint8ClampedArray, off: number, col: Rgb): void {
  d[off] = col[0];
  d[off + 1] = col[1];
  d[off + 2] = col[2];
  d[off + 3] = 255;
}

function clothColor(c: ClothPalette, x: number, y: number, edge: number): Rgb {
  if (edge < 1) return c.edge;
  if (edge === 2) return c.trim;
  if (c.gingham) {
    const sum = (Math.floor((x - c.x0) / 4) % 2) + (Math.floor((y - c.y0) / 4) % 2);
    return sum === 2 ? CHECK_RGB : sum === 1 ? c.nap : c.ground;
  }
  if (hash(x >> 1, y >> 1, 611) > 0.92) return c.nap;
  return (x - c.x0) % 56 === 55 ? c.edge : c.ground;
}

function writeClothPixel(d: Uint8ClampedArray, off: number, c: ClothPalette, x: number, y: number): boolean {
  if (x < c.x0 || x >= c.x1 || y < c.y0 || y >= c.y1) return false;
  const dx = Math.min(x - c.x0, c.x1 - 1 - x);
  const dy = Math.min(y - c.y0, c.y1 - 1 - y);
  if (dx + dy < 3) return false;
  writeRgb(d, off, clothColor(c, x, y, Math.min(dx, dy)));
  return true;
}

interface FarTrunks {
  readonly kMin: number;
  readonly skip: Uint8Array;
  readonly tx: Float64Array;
  readonly baseHalf: Float64Array;
  readonly dark: Uint8Array;
}

function buildFarTrunks(w: number): FarTrunks {
  const kMin = -1;
  const count = Math.floor((w - 1) / 41) + 2 - kMin;
  const skip = new Uint8Array(count);
  const tx = new Float64Array(count);
  const baseHalf = new Float64Array(count);
  const dark = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const k = kMin + i;
    if (hash(k, 7, 507) < 0.2) {
      skip[i] = 1;
      continue;
    }
    tx[i] = k * 41 + hash(k, 8, 508) * 26;
    baseHalf[i] = 5 + hash(k, 9, 509) * 9;
    dark[i] = hash(k, 4, 510) > 0.5 ? 1 : 0;
  }
  return { kMin, skip, tx, baseHalf, dark };
}

function writeSkyPixel(
  d: Uint8ClampedArray,
  off: number,
  x: number,
  y: number,
  band: number,
  extra: number,
  skyEdge: number,
  trunks: FarTrunks,
): void {
  const baseIdx = Math.floor(x / 41) - 1 - trunks.kMin;
  for (let i = baseIdx; i <= baseIdx + 2; i++) {
    if (trunks.skip[i]) continue;
    if (Math.abs(x - (trunks.tx[i] ?? 0)) < (trunks.baseHalf[i] ?? 0) + extra) {
      writeRgb(d, off, trunks.dark[i] ? SKY0_RGB : SKY1_RGB);
      return;
    }
  }
  if (y > skyEdge) {
    writeRgb(d, off, SKY1_RGB);
    return;
  }
  writeRamp(d, off, SKY_RGB, 2 + band * 4 + (hash(x, y, 506) - 0.5) * 0.6);
}

interface TuftRow {
  gy: number;
  readonly active: Uint8Array;
  readonly tx: Int32Array;
  readonly ty: Int32Array;
}

function refreshTufts(row: TuftRow, gy: number): void {
  row.gy = gy;
  const cols = row.active.length;
  for (let gx = 0; gx < cols; gx++) {
    if (hash(gx, gy, 515) > 0.62) {
      row.active[gx] = 1;
      row.tx[gx] = gx * 13 + 1 + Math.floor(hash(gx, gy, 516) * 9);
      row.ty[gx] = gy * 9 + 3 + Math.floor(hash(gx, gy, 517) * 5);
    } else row.active[gx] = 0;
  }
}

function writeStumpPixel(
  d: Uint8ClampedArray,
  off: number,
  x: number,
  y: number,
  dist: number,
  cloth: ClothPalette | null,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void {
  if (dist > 0.985) {
    writeRgb(d, off, BARK0_RGB);
    return;
  }
  if (dist > 0.95) {
    writeRgb(d, off, hash(x >> 1, y >> 1, 502) > 0.7 ? RIM_DARK_RGB : RIM_PALE_RGB);
    return;
  }
  if (cloth && writeClothPixel(d, off, cloth, x, y)) return;
  const hx = (x - (cx + 14)) / rx;
  const hy = (y - (cy - 6)) / ry;
  const ring = Math.sqrt(hx * hx + hy * hy) * 13 + vnoise(x / 22, y / 22, 503) * 1.1;
  const f = ring - Math.floor(ring);
  if (f < 0.16) writeRgb(d, off, RING_RGB);
  else if (f > 0.9 && hash(x, y, 504) > 0.72) writeRgb(d, off, FLECK_RGB);
  else if (Math.abs(hy * 3 - hx) < 0.012 && hx > 0.05 && hx < 0.5) writeRgb(d, off, RING_RGB);
  else writeRgb(d, off, WOOD_RGB);
}

function tuftShift(x: number, y: number, tufts: TuftRow): number {
  const gx = Math.floor(x / 13);
  if (!tufts.active[gx]) return 0;
  const dy = y - (tufts.ty[gx] ?? 0);
  if (dy !== 0 && dy !== -1) return 0;
  const dx = x - (tufts.tx[gx] ?? 0);
  if (dy === 0 && (dx === 0 || dx === 2)) return -1;
  return dy === -1 && dx === 1 ? 1 : 0;
}

function writeGrassPixel(
  d: Uint8ClampedArray,
  off: number,
  x: number,
  y: number,
  dist: number,
  w: number,
  horizon: number,
  tufts: TuftRow,
): void {
  const n = vnoise(x / 34, y / 13, 513);
  let idx = n > 0.7 ? 3 : n < 0.27 ? 1 : 2;
  const edge = Math.min(x + 6, w + 6 - x, (y - horizon) * 1.6);
  if (edge < 8 || (edge < 38 && edge < 8 + vnoise(x / 26, y / 20, 514) * 30)) idx -= 1;
  if (dist < 1.06) idx -= 1;
  idx = clamp(idx, 0, 3) + tuftShift(x, y, tufts);
  writeRamp(d, off, GREEN_RGB, idx);
}

interface TableCtx {
  readonly d: Uint8ClampedArray;
  readonly topD: Float32Array;
  readonly w: number;
  readonly h: number;
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly horizon: number;
  readonly uxPow: Float64Array;
  readonly skyEdge: Float64Array;
  readonly furrowX: Float64Array;
  readonly trunks: FarTrunks;
  readonly laid: ClothPalette | null;
  readonly tufts: TuftRow;
}

function tryBarkWall(t: TableCtx, x: number, y: number, off: number): boolean {
  if (y <= t.cy) return false;
  const wall =
    y >= 14 ? (t.topD[(y - 14) * t.w + x] ?? 2) : topDistAt(t.topD, t.w, t.h, x, y - 14, t.cx, t.cy, t.rx, t.ry);
  if (wall >= 1) return false;
  let idx = t.furrowX[x] ?? 2;
  const rim = y >= 2 ? (t.topD[(y - 2) * t.w + x] ?? 2) : topDistAt(t.topD, t.w, t.h, x, y - 2, t.cx, t.cy, t.rx, t.ry);
  if (rim < 1) idx -= 1;
  writeRamp(t.d, off, BARK_RGB, idx);
  return true;
}

function paintTableRow(t: TableCtx, y: number, invHorizon: number): void {
  const vyPow = Math.abs((y + 0.5 - t.cy) / t.ry) ** 2.5;
  const rowOff = y * t.w;
  const band = y * invHorizon;
  const extra = Math.max(0, y - (t.horizon - 9)) * 0.5;
  if (y >= t.horizon + 4) {
    const gy = Math.floor(y / 9);
    if (gy !== t.tufts.gy) refreshTufts(t.tufts, gy);
  }
  for (let x = 0; x < t.w; x++) {
    const sum = (t.uxPow[x] ?? 0) + vyPow;
    // Whenever sum >= 1.30, sum^0.4 - 0.0175 >= 1.093 > 1.08, outside stump/rim/flower thresholds.
    const dist = sum >= 1.3 ? 2 : sum ** (1 / 2.5) + (vnoise(x / 9, y / 9, 501) - 0.5) * 0.035;
    t.topD[rowOff + x] = dist;
    const off = (rowOff + x) * 4;
    if (dist < 1) writeStumpPixel(t.d, off, x, y, dist, t.laid, t.cx, t.cy, t.rx, t.ry);
    else if (tryBarkWall(t, x, y, off)) continue;
    else if (y < t.horizon) writeSkyPixel(t.d, off, x, y, band, extra, t.skyEdge[x] ?? t.horizon, t.trunks);
    else if (y < t.horizon + 4) writeRamp(t.d, off, DEEP_RGB, (y - t.horizon) / 2 + hash(x >> 1, y, 512) * 0.8);
    else writeGrassPixel(t.d, off, x, y, dist, t.w, t.horizon, t.tufts);
  }
}

function makeTableCtx(
  p: PlaceRect,
  cloth: ClothId,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  horizon: number,
): { c: HTMLCanvasElement; g: CanvasRenderingContext2D; img: ImageData; ctx: TableCtx } {
  const { w, h } = p;
  const { c, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  const uxPow = new Float64Array(w);
  const skyEdge = new Float64Array(w);
  const furrowX = new Float64Array(w);
  for (let x = 0; x < w; x++) {
    uxPow[x] = Math.abs((x + 0.5 - cx) / rx) ** 2.5;
    skyEdge[x] = horizon - 4 - vnoise(x / 30, 3, 511) * 5;
    const f = hash(x, 3, 505);
    furrowX[x] = 2.6 - ((x - cx) / rx) * 1.2 + (f > 0.72 ? -1.2 : f < 0.2 ? 0.8 : 0);
  }
  const tuftCols = Math.floor((w - 1) / 13) + 1;
  const ctx: TableCtx = {
    d: img.data,
    topD: new Float32Array(w * h),
    w,
    h,
    cx,
    cy,
    rx,
    ry,
    horizon,
    uxPow,
    skyEdge,
    furrowX,
    trunks: buildFarTrunks(w),
    laid: clothPalette(cloth, p),
    tufts: { gy: -999, active: new Uint8Array(tuftCols), tx: new Int32Array(tuftCols), ty: new Int32Array(tuftCols) },
  };
  return { c, g, img, ctx };
}

/** Evaluates `inTop` directly for coordinates outside the cached `topD` grid. */
export function topDistAt(
  topD: Float32Array,
  w: number,
  h: number,
  x: number,
  y: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): number {
  if (x >= 0 && x < w && y >= 0 && y < h) return topD[y * w + x] ?? 2;
  const u = Math.abs((x + 0.5 - cx) / rx);
  const v = Math.abs((y + 0.5 - cy) / ry);
  return (u ** 2.5 + v ** 2.5) ** (1 / 2.5) + (vnoise(x / 9, y / 9, 501) - 0.5) * 0.035;
}

/** Paints the base clearing, stump, bark wall, sky, far trunks and grass directly into `ImageData`. */
export function paintTableBase(
  p: PlaceRect,
  cloth: ClothId,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  horizon: number,
): { canvas: HTMLCanvasElement; topD: Float32Array } {
  const { c, g, img, ctx } = makeTableCtx(p, cloth, cx, cy, rx, ry, horizon);
  const invHorizon = 1 / Math.max(1, horizon);
  for (let y = 0; y < p.h; y++) paintTableRow(ctx, y, invHorizon);
  g.putImageData(img, 0, 0);
  return { canvas: c, topD: ctx.topD };
}

/** Paints the base table in <= 4 ms row slices so boot stays responsive at 1x and 4x CPU throttle. */
export async function paintTableBaseSliced(
  p: PlaceRect,
  cloth: ClothId,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  horizon: number,
  life: Scope,
): Promise<{ canvas: HTMLCanvasElement; topD: Float32Array }> {
  const { c, g, img, ctx } = makeTableCtx(p, cloth, cx, cy, rx, ry, horizon);
  const invHorizon = 1 / Math.max(1, horizon);
  let y = 0;
  while (y < p.h) {
    const t0 = performance.now();
    while (y < p.h && performance.now() - t0 < 4) paintTableRow(ctx, y++, invHorizon);
    if (y < p.h) {
      // oxlint-disable-next-line no-await-in-loop -- intentional frame-budget slicing
      await nextTick(life);
    }
  }
  g.putImageData(img, 0, 0);
  return { canvas: c, topD: ctx.topD };
}

/** Paints a redwood side trunk directly into `ImageData`, hoisting per-row width out of the inner loop. */
export function paintTrunkFast(hw: number, height: number, seed: number): HTMLCanvasElement {
  const flare = Math.round(hw * 0.5);
  const rootH = hw * 1.5;
  const w = (hw + flare) * 2 + 4;
  const cx = w / 2;
  const { c, g } = makeCanvas(w, height);
  const img = g.createImageData(w, height);
  const d = img.data;
  for (let y = 0; y < height; y++) {
    const hf = hw + flare * clamp((y - (height - rootH)) / rootH, 0, 1) ** 2.6 + Math.sin(y * 0.021 + seed) * 1.4;
    const wave = 0.3 * Math.sin(y * 0.03 + seed);
    const x0 = Math.max(0, Math.floor(cx - hf - 0.5));
    const x1 = Math.min(w - 1, Math.ceil(cx + hf - 0.5));
    const rowOff = y * w;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const off = Math.abs(dx);
      if (off >= hf) continue;
      const u = dx / hf;
      let idx = 4.9 - 2.5 * Math.abs(u + 0.28) ** 1.4;
      const stripe = dx / 6.5 + 0.7 * vnoise(x * 0.09, y * 0.014, seed) + wave;
      const f = stripe - Math.floor(stripe);
      if (f < 0.24) idx -= 1.5;
      else if (f > 0.66 && f < 0.86) idx += 0.8;
      idx += (hash(x, y >> 1, seed) - 0.5) * 0.7;
      if (off > hf - 1.3) idx = Math.min(idx, 1.4);
      writeRamp(d, (rowOff + x) * 4, TRUNK_RGB, idx);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}
