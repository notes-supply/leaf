/**
 * Owned plot borders and per-plot corner plates (`S.borders`), so a player can see exact plot
 * seams and manage smog production and clearing across plots.
 *
 * - Near view (`drawPlotBorders`): pre-baked dashed strips and L-bracket corners with a dark ink
 *   backing behind each dash only, uploaded once to the painter's atlas and drawn at integer
 *   coordinates (8 batched quads per visible owned plot, zero `g.disc` flushes).
 * - Far view and map (`drawPlanBorders`): crisp 1-pixel dashed perimeters inset inside each owned
 *   plot so adjacent clean and smoky plots keep their own border colour without fighting on shared edges.
 * - Labels (`plotLabelsKey`, `drawPlotLabels`): compact pixel-art plates tucked in each visible
 *   owned plot's top-left corner on `#words`, showing the plot's name and (from tier 5) its live
 *   smog pace and balance, cached once a second so steady frames do zero tile scans.
 */
import {
  BURNS,
  isKind,
  madeOn,
  NONE,
  pieceOf,
  shareAt,
  SMOG_OF,
  smogClearsRate,
  smogRate,
  stepOf,
  type Yard,
} from "@sequoia-leaf/factory";
import { CORAL, CREAM, GOLD, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { perMinute, whole } from "@sequoia-leaf/kit/say.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import { isSpark } from "./era.ts";
import { type HazeSurface, overHaze } from "./haze.ts";

/** Smog level at which a plot's border warms to amber before step 1 slows its machines. */
const WARN_FROM = 400;
/** Length of one pre-baked dashed edge strip in art pixels (one 16-tile plot is 256 px). */
const STRIP = 256;
/** Size of a corner L-bracket sprite in art pixels. */
const CORNER = 6;

export type BorderTone = "clean" | "warn" | "heavy";

/** Border tone by plot smog level: parchment when clean, amber from 400 or step 1, coral at step 2+. */
export function borderTone(level: number): BorderTone {
  const step = stepOf(level);
  if (step >= 2) return "heavy";
  if (step === 1 || level >= WARN_FROM) return "warn";
  return "clean";
}

const TONE_STYLE: Readonly<
  Record<BorderTone, { readonly colour: string; readonly alpha: number; readonly text: string }>
> = {
  clean: { colour: PAPER[1], alpha: 0.78, text: "#c9bda8" },
  warn: { colour: GOLD[1], alpha: 0.9, text: GOLD[2] },
  heavy: { colour: CORAL, alpha: 0.95, text: "#f4a08c" },
};

interface ToneSprites {
  readonly hTop: HTMLCanvasElement;
  readonly hBot: HTMLCanvasElement;
  readonly vLeft: HTMLCanvasElement;
  readonly vRight: HTMLCanvasElement;
  readonly tl: HTMLCanvasElement;
  readonly tr: HTMLCanvasElement;
  readonly bl: HTMLCanvasElement;
  readonly br: HTMLCanvasElement;
}

/** Paints a horizontal dashed strip (4px dash, 4px gap) with `INK` backing only behind each dash. */
function paintHStrip(colour: string, inkTop: boolean): HTMLCanvasElement {
  const { c, g } = makeCanvas(STRIP, 2);
  for (let x = 0; x < STRIP; x += 8) {
    const len = Math.min(4, STRIP - x);
    g.fillStyle = INK;
    g.fillRect(x, inkTop ? 0 : 1, len, 1);
    g.fillStyle = colour;
    g.fillRect(x, inkTop ? 1 : 0, len, 1);
  }
  return c;
}

/** Paints a vertical dashed strip (4px dash, 4px gap) with `INK` backing only behind each dash. */
function paintVStrip(colour: string, inkLeft: boolean): HTMLCanvasElement {
  const { c, g } = makeCanvas(2, STRIP);
  for (let y = 0; y < STRIP; y += 8) {
    const len = Math.min(4, STRIP - y);
    g.fillStyle = INK;
    g.fillRect(inkLeft ? 0 : 1, y, 1, len);
    g.fillStyle = colour;
    g.fillRect(inkLeft ? 1 : 0, y, 1, len);
  }
  return c;
}

/** Paints one 6x6 corner L-bracket with a 1px outer `INK` backing and 1px inner coloured arms. */
function paintCorner(colour: string, right: boolean, bottom: boolean): HTMLCanvasElement {
  const { c, g } = makeCanvas(CORNER, CORNER);
  const ox = right ? CORNER - 1 : 0;
  const oy = bottom ? CORNER - 1 : 0;
  const ix = right ? CORNER - 2 : 1;
  const iy = bottom ? CORNER - 2 : 1;
  g.fillStyle = INK;
  g.fillRect(0, oy, CORNER, 1);
  g.fillRect(ox, 0, 1, CORNER);
  g.fillStyle = colour;
  g.fillRect(right ? 0 : 1, iy, CORNER - 1, 1);
  g.fillRect(ix, bottom ? 0 : 1, 1, CORNER - 1);
  return c;
}

function makeToneSprites(colour: string): ToneSprites {
  return {
    hTop: paintHStrip(colour, true),
    hBot: paintHStrip(colour, false),
    vLeft: paintVStrip(colour, true),
    vRight: paintVStrip(colour, false),
    tl: paintCorner(colour, false, false),
    tr: paintCorner(colour, true, false),
    bl: paintCorner(colour, false, true),
    br: paintCorner(colour, true, true),
  };
}

/** Lazy cache of border sprites per tone (created once, uploaded once to the painter's atlas). */
const borderCache: Partial<Record<BorderTone, ToneSprites>> = {};
function spritesOf(tone: BorderTone): ToneSprites {
  return (borderCache[tone] ??= makeToneSprites(TONE_STYLE[tone].colour));
}

/** Draws a dashed horizontal strip from `x0` spanning `len` pixels in `STRIP`-sized chunks. */
function drawHRun(g: HazeSurface, strip: HTMLCanvasElement, x0: number, y: number, len: number, alpha: number): void {
  for (let off = 0; off < len; off += STRIP) {
    const w = Math.min(STRIP, len - off);
    g.part(strip, 0, 0, w, 2, x0 + off, y, alpha);
  }
}

/** Draws a dashed vertical strip from `y0` spanning `len` pixels in `STRIP`-sized chunks. */
function drawVRun(g: HazeSurface, strip: HTMLCanvasElement, x: number, y0: number, len: number, alpha: number): void {
  for (let off = 0; off < len; off += STRIP) {
    const h = Math.min(STRIP, len - off);
    g.part(strip, 0, 0, 2, h, x, y0 + off, alpha);
  }
}

/** Draws crisp surveyor borders around every owned plot in view (near view, after lamps and before marks). */
export function drawPlotBorders(g: HazeSurface, y: Yard, cx: number, cy: number, W: number, H: number): void {
  const { land } = y;
  for (let n = 0; n < land.plots.length; n++) {
    const plot = land.plots[n];
    if (!plot || !y.plots.includes(plot.plot)) continue;
    const x = Math.round(plot.x * TILE - cx);
    const top = Math.round(plot.y * TILE - cy);
    const w = plot.w * TILE;
    const h = plot.h * TILE;
    if (x > W || top > H || x + w < 0 || top + h < 0) continue;
    const tone = borderTone(y.smog.level[n] ?? 0);
    const spr = spritesOf(tone);
    const a = TONE_STYLE[tone].alpha;
    const spanW = w - CORNER * 2 - 4;
    const spanH = h - CORNER * 2 - 4;
    if (spanW > 0) {
      drawHRun(g, spr.hTop, x + CORNER + 2, top, spanW, a);
      drawHRun(g, spr.hBot, x + CORNER + 2, top + h - 2, spanW, a);
    }
    if (spanH > 0) {
      drawVRun(g, spr.vLeft, x, top + CORNER + 2, spanH, a);
      drawVRun(g, spr.vRight, x + w - 2, top + CORNER + 2, spanH, a);
    }
    g.pic(spr.tl, x, top, a);
    g.pic(spr.tr, x + w - CORNER, top, a);
    g.pic(spr.bl, x, top + h - CORNER, a);
    g.pic(spr.br, x + w - CORNER, top + h - CORNER, a);
  }
}

/** Whether the yard has multiple plots or smog unlocked, so plot borders are offered and drawn. */
export const bordersAvailable = (y: Yard): boolean => y.plots.length > 1 || isSpark(y);

/** Atmospheric smog over the yard, plus owned plot borders when toggled on (`S.borders`) and offered. */
export function overYard(
  g: HazeSurface,
  y: Yard,
  cx: number,
  cy: number,
  W: number,
  H: number,
  t: number,
  borders: boolean,
): void {
  overHaze(g, y, cx, cy, W, H, t);
  if (borders && bordersAvailable(y)) drawPlotBorders(g, y, cx, cy, W, H);
}

/** Cached 1-pixel dashed horizontal/vertical strip sprites for far plans and maps (4 quads per visible plot). */
const planStrips = new Map<string, HTMLCanvasElement>();

function planStrip(tone: BorderTone, len: number, vertical: boolean, dash: number): HTMLCanvasElement {
  const key = `${tone}:${vertical ? "v" : "h"}:${len}:${dash}`;
  const hit = planStrips.get(key);
  if (hit) return hit;
  const { c, g } = makeCanvas(vertical ? 1 : len, vertical ? len : 1);
  g.fillStyle = TONE_STYLE[tone].colour;
  for (let off = 0; off < len; off += dash * 2) {
    const seg = Math.min(dash, len - off);
    if (vertical) g.fillRect(0, off, 1, seg);
    else g.fillRect(off, 0, seg, 1);
  }
  planStrips.set(key, c);
  return c;
}

/** Draws 1-pixel dashed owned plot borders over a far plan or the yard's map, culling plots outside `view`. */
export function drawPlanBorders(
  g: Pen,
  y: Yard,
  dx: number,
  dy: number,
  px: number,
  view?: readonly [number, number],
): void {
  if (!bordersAvailable(y)) return;
  const { land } = y;
  const dash = Math.max(2, Math.round(px / 2));
  for (let n = 0; n < land.plots.length; n++) {
    const plot = land.plots[n];
    if (!plot || !y.plots.includes(plot.plot)) continue;
    const x = dx + plot.x * px;
    const top = dy + plot.y * px;
    const w = plot.w * px;
    const h = plot.h * px;
    if (view && (x > view[0] || top > view[1] || x + w < 0 || top + h < 0)) continue;
    const tone = borderTone(y.smog.level[n] ?? 0);
    const a = TONE_STYLE[tone].alpha;
    const hStrip = planStrip(tone, w, false, dash);
    const vStrip = planStrip(tone, h, true, dash);
    g.pic(hStrip, x, top, a);
    g.pic(hStrip, x, top + h - 1, a);
    g.pic(vStrip, x, top, a);
    g.pic(vStrip, x + w - 1, top, a);
  }
}

/** One owned plot's corner plate contents: plot name, optional smog detail line, and border tone. */
export interface PlotLabel {
  readonly name: string;
  readonly detail: string | null;
  readonly tone: BorderTone;
}

/** What an owned plot's corner plate says when plot borders are shown. */
export function plotLabel(y: Yard, n: number, made = madeOn(y, n), clears = smogClearsRate(y, n)): PlotLabel | null {
  const plot = y.land.plots[n];
  if (!plot || !y.plots.includes(plot.plot)) return null;
  const level = y.smog.level[n] ?? 0;
  const step = stepOf(level);
  const tone = borderTone(level);
  if (!isSpark(y) && level === 0 && made === 0) return { name: plot.name, detail: null, tone };
  let detail: string;
  if (step > 0) detail = `${Math.floor(shareAt(step) * 100)}% pace · ${whole(made)} / ${perMinute(clears)}`;
  else if (made > 0 || level > 0) detail = `Smog ${whole(made)} / ${perMinute(clears)}`;
  else detail = `Clears ${perMinute(clears)}`;
  return { name: plot.name, detail, tone };
}

/** Per-plot smog production and clearing cache, refreshed at most once a second or when the yard changes. */
const rateCache: {
  yard: Yard | null;
  rev: number;
  sec: number;
  made: Float32Array;
  clears: Float32Array;
} = { yard: null, rev: -1, sec: -1, made: new Float32Array(0), clears: new Float32Array(0) };

function sumMade(y: Yard, made: Float32Array): void {
  made.fill(0);
  for (let i = 0; i < y.kind.length; i++) {
    const k = y.kind[i] ?? NONE;
    if ((SMOG_OF[k] === 0 && !BURNS[k]) || !isKind(k) || pieceOf(y, i) !== i) continue;
    const p = y.land.plot[i] ?? NONE;
    if (p !== NONE && p < made.length) made[p] = (made[p] ?? 0) + smogRate(y, i);
  }
}

function cachedRates(y: Yard): { readonly made: Float32Array; readonly clears: Float32Array } {
  const sec = Math.floor(y.tick / 10);
  if (rateCache.yard === y && rateCache.rev === y.rev && rateCache.sec === sec) return rateCache;
  const plots = y.land.plots.length;
  if (rateCache.made.length !== plots) {
    rateCache.made = new Float32Array(plots);
    rateCache.clears = new Float32Array(plots);
  }
  sumMade(y, rateCache.made);
  for (let n = 0; n < plots; n++) {
    const plot = y.land.plots[n];
    rateCache.clears[n] = plot && y.plots.includes(plot.plot) ? smogClearsRate(y, n) : 0;
  }
  rateCache.yard = y;
  rateCache.rev = y.rev;
  rateCache.sec = sec;
  return rateCache;
}

interface PlacedLabel {
  readonly label: PlotLabel;
  readonly left: number;
  readonly top: number;
  readonly maxW: number;
}

interface ViewBox {
  readonly cx: number;
  readonly cy: number;
  readonly z: number;
  readonly px: number;
  readonly wide: number;
  readonly high: number;
}

function placeLabel(y: Yard, n: number, v: ViewBox, made: number, clears: number): PlacedLabel | null {
  const plot = y.land.plots[n];
  if (!plot || !y.plots.includes(plot.plot)) return null;
  const pw = Math.round(plot.w * TILE * v.z);
  const ph = Math.round(plot.h * TILE * v.z);
  if (pw < 90 * v.px || ph < 32 * v.px) return null;
  const x0 = Math.round((plot.x * TILE - v.cx) * v.z);
  const y0 = Math.round((plot.y * TILE - v.cy) * v.z);
  if (x0 + pw < 0 || y0 + ph < 0 || x0 > v.wide || y0 > v.high) return null;
  const pad = Math.round(5 * v.z);
  const label = plotLabel(y, n, made, clears);
  return label ? { label, left: x0 + pad, top: y0 + pad, maxW: pw - pad * 2 } : null;
}

/** Visible owned plot labels ready to draw on `#words`, skipping plots too small on screen to hold text cleanly. */
function visibleLabels(y: Yard, v: ViewBox): PlacedLabel[] {
  const out: PlacedLabel[] = [];
  const rates = cachedRates(y);
  for (let n = 0; n < y.land.plots.length; n++) {
    const placed = placeLabel(y, n, v, rates.made[n] ?? 0, rates.clears[n] ?? 0);
    if (placed) out.push(placed);
  }
  return out;
}

/** Cache key for `#words` (`drawWords`) covering every visible owned plot plate. */
export function plotLabelsKey(
  y: Yard,
  cx: number,
  cy: number,
  z: number,
  px: number,
  wide: number,
  high: number,
): string {
  const placed = visibleLabels(y, { cx, cy, z, px, wide, high });
  return placed
    .map((p) => `|B:${p.label.name}:${p.label.detail ?? ""}:${p.label.tone}@${p.left},${p.top},${p.maxW}`)
    .join("");
}

/** Draws every visible owned plot's corner plate on `#words`, matching Works' dark pixel plates. */
export function drawPlotLabels(
  ctx: Ctx,
  y: Yard,
  cx: number,
  cy: number,
  z: number,
  px: number,
  wide: number,
  high: number,
): void {
  for (const p of visibleLabels(y, { cx, cy, z, px, wide, high })) {
    const { name, detail, tone } = p.label;
    const nameW = widthOf(ctx, name, px);
    const detW = detail ? widthOf(ctx, detail, px) : 0;
    const showDetail = detail !== null && detW + 8 * px <= p.maxW;
    const w = Math.max(nameW, showDetail ? detW : 0) + 8 * px;
    if (w > p.maxW) continue;
    const h = ((showDetail ? 2 : 1) * 11 + 5) * px;
    const style = TONE_STYLE[tone];
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = INK;
    ctx.fillRect(p.left - px, p.top, w + 2 * px, h);
    ctx.fillRect(p.left, p.top - px, w, h + 2 * px);
    ctx.fillStyle = "#1f1226";
    ctx.fillRect(p.left, p.top, w, h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = style.colour;
    ctx.fillRect(p.left, p.top, w, px);
    write(ctx, name, p.left + 4 * px, p.top + 3 * px, { px, colour: CREAM, shadow: false });
    if (showDetail && detail)
      write(ctx, detail, p.left + 4 * px, p.top + 14 * px, { px, colour: style.text, shadow: false });
  }
}

/** Adds visible owned plot plates to `drawWords`'s queue when borders are on, returning their cache key. */
export function plotWords(
  ctx: Ctx,
  y: Yard,
  cx: number,
  cy: number,
  z: number,
  px: number,
  borders: boolean,
  todo: (() => void)[],
): string {
  if (!borders || !bordersAvailable(y)) return "";
  const { width, height } = ctx.canvas;
  todo.push(() => drawPlotLabels(ctx, y, cx, cy, z, px, width, height));
  return plotLabelsKey(y, cx, cy, z, px, width, height);
}
