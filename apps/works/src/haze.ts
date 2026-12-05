/**
 * Smog over the yard, in the town's dusk-muted pixel-art look:
 * - On the ground (`haze`, via `onGround`): a soft sooty tint over each smoky plot so open ground
 *   dulls before machines stand on it.
 * - Over the yard (`overHaze`, drawn after lamps and before marks): a low-opacity atmospheric veil,
 *   a faint ash rim along the plot edge, and soft pre-baked pixel-art smoke wisps that drift slowly
 *   east and clip cleanly at the plot's border via `g.part` (zero `g.disc` flushes, single atlas
 *   batch). Even densely packed plots read clearly without obscuring belts or items.
 * - From 400 smog below step 1, faint wisps warn that smog is building before machines slow down.
 * - With motion reduced (`lessMotion`), wisps hold still at their deterministic spots.
 */
import { type Land, levelOn, stepOf, type Yard } from "@sequoia-leaf/factory";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { CORAL, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import type { Art } from "./art/index.ts";
import { IRON } from "./art/pal.ts";
import { drawShades } from "./trees.ts";

/** Ground wash at each smog step (0..3). */
const GROUND_WASH = [0, 0.14, 0.24, 0.34] as const;
/** Overhead atmospheric veil at each smog step (0..3). */
const OVER_WASH = [0, 0.08, 0.14, 0.2] as const;
/** Soft inner plot-edge ash rim opacity at each smog step (0..3). */
const EDGE_ALPHA = [0, 0.14, 0.22, 0.32] as const;
/** Drifting wisp count and opacity at warning (400..999) and steps 1..3. */
const WISP_COUNT = [0, 5, 7, 9] as const;
const WISP_ALPHA = [0, 0.2, 0.28, 0.36] as const;
/** Smog level at which faint early-warning wisps appear before step 1 slows machines, on a plot of 192 tiles (`levelOn`). */
const WARN_FROM = 400;
const WARN_WISPS = 3;
const WARN_ALPHA = 0.13;
/** How long the wash takes to reach a new step's value, in seconds. */
const EASE = 2;
/** How fast wisps drift east, in art pixels per second. */
const DRIFT = 2.8;
/** Muted dusk-lit ash/smoke colours matching Works' iron & dusk palette. */
const VEIL = "#463e52";
const RIM = "#8b8196";
const WISP_BODY = [110, 101, 122] as const;
const WISP_LIT = [156, 146, 168] as const;

/** Pure visual parameters for a plot's smog level (step 0..3, washes, edge rim, wisps). */
export interface SmogVisual {
  readonly step: number;
  readonly groundWash: number;
  readonly overWash: number;
  readonly edgeAlpha: number;
  readonly wispCount: number;
  readonly wispAlpha: number;
}

/**
 * Visual strength for plot `n`'s smog level: clean below its warning mark (400 on a plot of 192 tiles),
 * faint wisps from it, full atmosphere at its steps 1..3; every mark the plot's own (`levelOn`).
 */
export function smogVisual(land: Land, n: number, level: number): SmogVisual {
  const step = stepOf(land, n, level);
  if (step === 0) {
    const warn = level >= levelOn(land, n, WARN_FROM);
    return {
      step: 0,
      groundWash: 0,
      overWash: 0,
      edgeAlpha: 0,
      wispCount: warn ? WARN_WISPS : 0,
      wispAlpha: warn ? WARN_ALPHA : 0,
    };
  }
  return {
    step,
    groundWash: GROUND_WASH[step] ?? 0,
    overWash: OVER_WASH[step] ?? 0,
    edgeAlpha: EDGE_ALPHA[step] ?? 0,
    wispCount: WISP_COUNT[step] ?? 0,
    wispAlpha: WISP_ALPHA[step] ?? 0,
  };
}

/**
 * By plot index: the eased step intensity (0..3) and when it last changed on screen time.
 * Both ground wash and overhead veil read this eased value so they fade smoothly together.
 */
const eased = {
  from: new Float32Array(256),
  to: new Float32Array(256),
  at: new Float64Array(256),
  seen: new Uint8Array(256),
};

/** Clears eased wash history (for tests). */
export function resetHaze(): void {
  eased.seen.fill(0);
}

/** Eased ground and overhead wash strength (0..1 of step's target), interpolating cleanly across step changes. */
function easedStrength(n: number, target: number, t: number): number {
  const shown = (): number => {
    const from = eased.from[n] ?? 0;
    return from + ((eased.to[n] ?? 0) - from) * Math.min(1, Math.max(0, (t - (eased.at[n] ?? 0)) / EASE));
  };
  if (eased.seen[n] !== 1) {
    eased.seen[n] = 1;
    eased.from[n] = target;
    eased.to[n] = target;
  } else if (eased.to[n] !== Math.fround(target)) {
    eased.from[n] = shown();
    eased.to[n] = target;
    eased.at[n] = t;
  }
  return shown();
}

/** Stepped pixel-art smoke wisp shapes: overlapping flattened lobes in 1:1 art pixels. */
interface Lobe {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}
const WISP_SPECS: readonly { readonly w: number; readonly h: number; readonly lobes: readonly Lobe[] }[] = [
  {
    w: 56,
    h: 18,
    lobes: [
      { cx: 22, cy: 10, rx: 19, ry: 6.5 },
      { cx: 36, cy: 8.5, rx: 17, ry: 5.5 },
      { cx: 14, cy: 11, rx: 11, ry: 4.5 },
    ],
  },
  {
    w: 72,
    h: 22,
    lobes: [
      { cx: 24, cy: 12, rx: 21, ry: 7.5 },
      { cx: 44, cy: 10, rx: 23, ry: 7 },
      { cx: 56, cy: 13, rx: 13, ry: 5 },
    ],
  },
  {
    w: 44,
    h: 15,
    lobes: [
      { cx: 17, cy: 8, rx: 14, ry: 5.2 },
      { cx: 29, cy: 7.5, rx: 13, ry: 4.8 },
    ],
  },
];

/** Ordered 2x2 Bayer matrix thresholds for crisp pixel-art feathered edges. */
const BAYER = [0.15, 0.65, 0.85, 0.35] as const;

/** Paints one pixel-art smoke wisp sprite with subtle lit crest and ordered pixel dither at its rim. */
function paintWisp(spec: (typeof WISP_SPECS)[number]): HTMLCanvasElement {
  const { c, g } = makeCanvas(spec.w, spec.h);
  const img = g.createImageData(spec.w, spec.h);
  const data = img.data;
  for (let y = 0; y < spec.h; y++) {
    for (let x = 0; x < spec.w; x++) {
      let field = 0;
      for (const l of spec.lobes) {
        const dx = (x + 0.5 - l.cx) / l.rx;
        const dy = (y + 0.5 - l.cy) / l.ry;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1) field = Math.max(field, 1 - d2);
      }
      if (field <= 0.04) continue;
      const dither = BAYER[((y & 1) << 1) | (x & 1)] ?? 0.5;
      // Quantize into three crisp pixel-art opacity tiers with ordered rim dither.
      let alpha = 0;
      if (field > 0.62) alpha = 0.88;
      else if (field > 0.32) alpha = field > 0.32 + dither * 0.14 ? 0.62 : 0.38;
      else if (field > 0.08 + dither * 0.18) alpha = 0.28;
      if (alpha === 0) continue;
      const top = Math.max(0, Math.min(1, 1 - y / spec.h));
      const [r, gr, b] = top > 0.45 && field > 0.38 ? WISP_LIT : WISP_BODY;
      const p = (y * spec.w + x) * 4;
      data[p] = r;
      data[p + 1] = gr;
      data[p + 2] = b;
      data[p + 3] = Math.round(alpha * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Lazy cache of the pre-baked wisp sprites (created once, uploaded once to the painter's atlas). */
const wispCache: { sprites: HTMLCanvasElement[] | null } = { sprites: null };
function wisps(): readonly HTMLCanvasElement[] {
  wispCache.sprites ??= WISP_SPECS.map(paintWisp);
  return wispCache.sprites;
}

/** Drawing surface needed by haze passes: batched quads only, never `disc()` flushes. */
export type HazeSurface = Pick<Painter, "rect" | "part" | "pic">;

/** Draws a single wisp clipped strictly to the plot's horizontal and vertical bounds via `g.part`. */
function drawClippedWisp(
  g: HazeSurface,
  pic: HTMLCanvasElement,
  plotX: number,
  plotY: number,
  plotW: number,
  plotH: number,
  atX: number,
  atY: number,
  alpha: number,
): void {
  const sx0 = Math.max(0, plotX - atX);
  const sy0 = Math.max(0, plotY - atY);
  const sx1 = Math.min(pic.width, plotX + plotW - atX);
  const sy1 = Math.min(pic.height, plotY + plotH - atY);
  if (sx1 <= sx0 || sy1 <= sy0) return;
  g.part(pic, sx0, sy0, sx1 - sx0, sy1 - sy0, atX + sx0, atY + sy0, alpha);
}

/** Draws drifting smoke wisps clipped inside one plot; static when motion is reduced. */
function drawWisps(
  g: HazeSurface,
  n: number,
  x: number,
  top: number,
  w: number,
  h: number,
  t: number,
  count: number,
  alpha: number,
  still: boolean,
): void {
  const pics = wisps();
  const drift = still ? 0 : t * DRIFT;
  for (let b = 0; b < count; b++) {
    const pic = pics[(n + b) % pics.length];
    if (!pic) continue;
    const speed = 0.72 + hash(n, b, 71) * 0.56;
    const span = w + pic.width;
    const rawX = ((hash(n, b, 72) * span + drift * speed) % span) - pic.width;
    // Spread wisps across vertical bands so plots haze evenly without clumping.
    const band = ((b + 0.5) / count) * (h - pic.height);
    const jitter = (hash(n, b, 73) - 0.5) * Math.max(6, h / count);
    const bob = still ? 0 : Math.sin(t * 0.45 + hash(n, b, 74) * 6.28) * 1.5;
    const atY = Math.round(top + Math.max(2, Math.min(h - pic.height - 2, band + jitter + bob)));
    const atX = Math.round(x + rawX);
    drawClippedWisp(g, pic, x, top, w, h, atX, atY, alpha * (0.85 + hash(n, b, 75) * 0.3));
  }
}

/** Lays the ground-level smog tint over the yard's floor, under belts and machines. */
export function haze(g: HazeSurface, y: Yard, cx: number, cy: number, W: number, H: number, t: number): void {
  const { land } = y;
  for (let n = 0; n < land.plots.length; n++) {
    const plot = land.plots[n];
    if (!plot || !y.plots.includes(plot.plot)) continue;
    const level = y.smog.level[n] ?? 0;
    const vis = smogVisual(land, n, level);
    const k = easedStrength(n, vis.step, t);
    if (k <= 0.01) continue;
    const [x, top, w, h] = [plot.x * TILE - cx, plot.y * TILE - cy, plot.w * TILE, plot.h * TILE];
    if (x > W || top > H || x + w < 0 || top + h < 0) continue;
    const wash = washAt(GROUND_WASH, k);
    if (wash > 0.002) g.rect(x, top, w, h, IRON[1], wash);
  }
}

/** Interpolates a 4-entry step table smoothly for eased step value `k` in 0..3. */
function washAt(table: readonly [number, number, number, number], k: number): number {
  const lo = Math.max(0, Math.min(3, Math.floor(k)));
  const hi = Math.min(3, lo + 1);
  const f = k - lo;
  return (table[lo] ?? 0) * (1 - f) + (table[hi] ?? 0) * f;
}

/**
 * Lays the atmospheric smog over the yard (after lamps, before marks): a gentle haze veil,
 * a soft inner plot-edge mist, and drifting pixel-art smoke wisps clipped to each smoky plot.
 */
export function overHaze(
  g: HazeSurface,
  y: Yard,
  cx: number,
  cy: number,
  W: number,
  H: number,
  t: number,
  still = lessMotion(),
): void {
  const { land } = y;
  for (let n = 0; n < land.plots.length; n++) {
    const plot = land.plots[n];
    if (!plot || !y.plots.includes(plot.plot)) continue;
    const level = y.smog.level[n] ?? 0;
    const vis = smogVisual(land, n, level);
    const k = easedStrength(n, vis.step, t);
    if (k <= 0.01 && vis.wispCount === 0) continue;
    const [x, top, w, h] = [plot.x * TILE - cx, plot.y * TILE - cy, plot.w * TILE, plot.h * TILE];
    if (x > W || top > H || x + w < 0 || top + h < 0) continue;
    const veil = washAt(OVER_WASH, k);
    if (veil > 0.002) g.rect(x, top, w, h, VEIL, veil);
    const edge = washAt(EDGE_ALPHA, k);
    if (edge > 0.005) {
      g.rect(x, top, w, 2, RIM, edge);
      g.rect(x, top + h - 2, w, 2, RIM, edge);
      g.rect(x, top + 2, 2, h - 4, RIM, edge);
      g.rect(x + w - 2, top + 2, 2, h - 4, RIM, edge);
    }
    if (vis.wispCount > 0) drawWisps(g, n, x, top, w, h, t, vis.wispCount, vis.wispAlpha, still);
  }
}

/** What lies over the ground of the view before anything flat: the trees' shade (`trees.ts`), and the ground smog tint. */
export function onGround(g: Painter, art: Art, y: Yard, cx: number, cy: number, W: number, H: number, t: number): void {
  drawShades(g, art, cx, cy, W, H);
  haze(g, y, cx, cy, W, H, t);
}

/** A plot's wash on the map and far plan, at step 1 or more: 22, 36 and 48%. */
const MAP_WASH = [0, 0.22, 0.36, 0.48] as const;
/** Bar colours on the map by smog step (1 ash, 2 amber, 3 coral). */
const MAP_BAR = ["", "#c4b8cf", GOLD[1], CORAL] as const;

/**
 * Lays the smog on a plan laid at (`dx`, `dy`), `px` pixels to a tile: each of the yard's plots at step
 * 1 or more washed grey-violet, with its step as one, two or three crisp ink-edged bars in its corner.
 */
export function hazeOnPlan(g: Pen, y: Yard, dx: number, dy: number, px: number): void {
  const { land } = y;
  const bar = Math.max(1, Math.round(px / 2));
  const tall = Math.max(3, bar * 3);
  for (let n = 0; n < land.plots.length; n++) {
    const plot = land.plots[n];
    const s = stepOf(land, n, y.smog.level[n] ?? 0);
    if (!plot || s === 0 || !y.plots.includes(plot.plot)) continue;
    const x = dx + plot.x * px;
    const top = dy + plot.y * px;
    g.rect(x, top, plot.w * px, plot.h * px, IRON[2], MAP_WASH[s] ?? 0);
    const col = MAP_BAR[s] ?? IRON[4];
    for (let b = 0; b < s; b++) {
      const bx = x + px + b * (bar + 2);
      g.rect(bx - 1, top + px - 1, bar + 2, tall + 2, INK);
      g.rect(bx, top + px, bar, tall, col);
    }
  }
}
