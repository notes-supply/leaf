/**
 * Owned plot borders and per-plot corner plates (`S.borders`), so a player can see exact plot
 * seams.
 *
 * - Near view (`drawPlotBorders`): pre-baked dashed strips and L-bracket corners with a dark ink
 *   backing behind each dash only, uploaded once to the painter's atlas and drawn at integer
 *   coordinates (a quad for each run of the outline and each corner, zero `g.disc` flushes).
 * - Far view and map (`drawPlanBorders`): crisp 1-pixel dashed perimeters inset inside each owned plot.
 * - Both follow the plot's outline, whatever its shape (`shapes.ts`): a strip along each run of it,
 *   just inside the plot, and a bracket at each corner, outer or inner (an L's). Where two owned plots
 *   meet, the seam is one line: each plot draws the half on its own side, and no pixel is drawn by both.
 * - Plots for sale: with borders on, every plot the yard can buy now is outlined the same way in the tone of its price
 *   sign's plate, dimmer than an owned plot's (`SALE`); with them off, the one whose sign is pointed at or whose card is up
 *   (`saleOutlined`). The plots for sale are worked out once for each state of the yard (`forSale`), not each frame.
 * - Labels (`plotLabelsKey`, `drawPlotLabels`): compact pixel-art plates tucked in each visible
 *   owned plot's top-left corner (of its first tile's rectangle) on `#words`, showing the plot's name.
 */
import { plotState, type Yard } from "@sequoia-leaf/factory";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { CREAM, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import { boxSeen, type Corner, NO_SHAPE, type Shape, shapes, stripOf } from "./shapes.ts";

/** What the borders are drawn with over the yard. */
export type BorderSurface = Pick<Painter, "part" | "pic">;

/** Length of one pre-baked dashed edge strip in art pixels (one 16-tile plot is 256 px). */
const STRIP = 256;
/** Size of a corner L-bracket sprite in art pixels. */
const CORNER = 6;
/** Size of an inner corner's bracket: its corner two pixels square, round the point, and arms as long as an outer bracket's. */
const INNER = CORNER + 2;

/** A border's tone: an owned plot's, or a plot for sale's (`SALE`). */
type Tone = "owned" | "sale";
/** The tones of an owned plot's border and of a plot for sale's. */
const [OWNED, SALE] = ["owned", "sale"] as const;

const TONE_STYLE: Readonly<Record<Tone, { readonly colour: string; readonly alpha: number }>> = {
  owned: { colour: PAPER[1], alpha: 0.78 },
  // The price sign's plate, its shaded edge (`signMaker`), dimmer than an owned plot's: ground that is not yours yet.
  sale: { colour: PAPER[0], alpha: 0.65 },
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
  /** Inner corners, by the quarter that is not the plot's: north-west, north-east, south-west, south-east. */
  readonly inner: readonly [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];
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

/**
 * Paints an inner corner's bracket, its arms running east and south (`east`, `south`), else west and
 * north: the colour on the outside of the bend and the `INK` inside it, as a run's strips have the ink
 * on the edge's side, so the two runs' strips meet in it.
 */
function paintInner(colour: string, east: boolean, south: boolean): HTMLCanvasElement {
  const { c, g } = makeCanvas(INNER, INNER);
  const fill = (x: number, y: number, w: number, h: number): void =>
    g.fillRect(east ? x : INNER - x - w, south ? y : INNER - y - h, w, h);
  g.fillStyle = colour;
  fill(0, 0, INNER, 1);
  fill(0, 0, 1, INNER);
  g.fillStyle = INK;
  fill(1, 1, INNER - 1, 1);
  fill(1, 1, 1, INNER - 1);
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
    inner: [
      paintInner(colour, false, false),
      paintInner(colour, true, false),
      paintInner(colour, false, true),
      paintInner(colour, true, true),
    ],
  };
}

/** Lazy cache of border sprites per tone (created once, uploaded once to the painter's atlas). */
const borderCache: Partial<Record<Tone, ToneSprites>> = {};
function spritesOf(tone: Tone): ToneSprites {
  return (borderCache[tone] ??= makeToneSprites(TONE_STYLE[tone].colour));
}

/** Draws a dashed horizontal strip from `x0` spanning `len` pixels in `STRIP`-sized chunks. */
function drawHRun(g: BorderSurface, strip: HTMLCanvasElement, x0: number, y: number, len: number, alpha: number): void {
  for (let off = 0; off < len; off += STRIP) {
    const w = Math.min(STRIP, len - off);
    g.part(strip, 0, 0, w, 2, x0 + off, y, alpha);
  }
}

/** Draws a dashed vertical strip from `y0` spanning `len` pixels in `STRIP`-sized chunks. */
function drawVRun(g: BorderSurface, strip: HTMLCanvasElement, x: number, y0: number, len: number, alpha: number): void {
  for (let off = 0; off < len; off += STRIP) {
    const h = Math.min(STRIP, len - off);
    g.part(strip, 0, 0, 2, h, x, y0 + off, alpha);
  }
}

/**
 * A corner's bracket, its corner at the point between tiles (`x`, `y`) in the picture: an outer corner's
 * reaches into the plot's tile there; an inner corner's has its corner on the plot's side of the point.
 */
function drawCorner(g: BorderSurface, spr: ToneSprites, c: Corner, x: number, y: number, a: number): void {
  if (c.inner) {
    const pic = spr.inner[(c.dy > 0 ? 2 : 0) + (c.dx > 0 ? 1 : 0)];
    if (pic) g.pic(pic, c.dx > 0 ? x - 2 : x + 2 - INNER, c.dy > 0 ? y - 2 : y + 2 - INNER, a);
    return;
  }
  const pic = c.dy > 0 ? (c.dx > 0 ? spr.tl : spr.tr) : c.dx > 0 ? spr.bl : spr.br;
  g.pic(pic, c.dx > 0 ? x : x - CORNER, c.dy > 0 ? y : y - CORNER, a);
}

/**
 * Draws crisp surveyor borders around every owned plot in view (`owned`), and round the plots for sale listed (`sale`,
 * by their place in the land's list) in their own tone (near view, after lamps and before marks).
 */
export function drawPlotBorders(
  g: BorderSurface,
  y: Yard,
  cx: number,
  cy: number,
  W: number,
  H: number,
  sale: readonly number[] = [],
  owned = true,
): void {
  const { land } = y;
  const shaped = shapes(land);
  // Where the land's corner is in the picture, on a whole pixel.
  const [ox, oy] = [Math.round(-cx), Math.round(-cy)];
  const seen = (n: number): boolean => {
    const plot = land.plots[n];
    return plot !== undefined && boxSeen(plot, TILE, ox, oy, W, H);
  };
  for (const n of sale)
    if (seen(n)) drawOutline(g, shaped[n] ?? NO_SHAPE, spritesOf(SALE), TONE_STYLE[SALE].alpha, ox, oy);
  if (!owned) return;
  for (let n = 0; n < land.plots.length; n++) {
    const plot = land.plots[n];
    if (!plot || !y.plots.includes(plot.plot) || !seen(n)) continue;
    drawOutline(g, shaped[n] ?? NO_SHAPE, spritesOf(OWNED), TONE_STYLE[OWNED].alpha, ox, oy);
  }
}

/** One plot's border in its tone's sprites: a dashed strip along each run, stopping short of each corner by its bracket and two pixels more, and the brackets. */
function drawOutline(g: BorderSurface, shape: Shape, spr: ToneSprites, a: number, ox: number, oy: number): void {
  for (const r of shape.runs) {
    const b = stripOf(r, TILE, ox, oy, 2, -CORNER - 2, -CORNER - 2);
    if (r.across && b.w > 0) drawHRun(g, r.inside > 0 ? spr.hTop : spr.hBot, b.x, b.y, b.w, a);
    if (!r.across && b.h > 0) drawVRun(g, r.inside > 0 ? spr.vLeft : spr.vRight, b.x, b.y, b.h, a);
  }
  for (const c of shape.corners) drawCorner(g, spr, c, ox + c.x * TILE, oy + c.y * TILE, a);
}

/** Whether the yard has more than one plot, so plot borders are offered and drawn. */
export const bordersAvailable = (y: Yard): boolean => y.plots.length > 1;

/** The plots for sale of each state of a yard, by their place in the land's list: kept till the yard changes. */
const saleKept = new WeakMap<Yard, { readonly rev: number; readonly sale: readonly number[] }>();

/** The plots a yard can buy now, by their place in the land's list: worked out once for each state of the yard. */
export function forSale(y: Yard): readonly number[] {
  const had = saleKept.get(y);
  if (had?.rev === y.rev) return had.sale;
  const sale = y.land.plots.flatMap((p, n) => (plotState(y, p.plot).state === "for sale" ? [n] : []));
  saleKept.set(y, { rev: y.rev, sale });
  return sale;
}

/**
 * The plots for sale outlined: with borders on (`own`, on and offered), every one; else the one numbered `lit` (the plot
 * whose sign is pointed at or whose card is up, -1 for none), if it is for sale.
 */
export function saleOutlined(y: Yard, own: boolean, lit: number): readonly number[] {
  if (own) return forSale(y);
  return lit >= 0 && forSale(y).includes(lit) ? [lit] : [];
}

/**
 * Owned plot borders and the plots for sale over the yard when toggled on (`S.borders`) and offered; with them off, the
 * plot for sale numbered `lit` alone (`saleOutlined`).
 */
export function overYard(
  g: BorderSurface,
  y: Yard,
  cx: number,
  cy: number,
  W: number,
  H: number,
  borders: boolean,
  lit = -1,
): void {
  const own = borders && bordersAvailable(y);
  const sale = saleOutlined(y, own, lit);
  if (own || sale.length > 0) drawPlotBorders(g, y, cx, cy, W, H, sale, own);
}

/** Cached 1-pixel dashed horizontal/vertical strip sprites for far plans and maps (4 quads per visible plot). */
const planStrips = new Map<string, HTMLCanvasElement>();

function planStrip(tone: Tone, len: number, vertical: boolean, dash: number): HTMLCanvasElement {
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

/**
 * Draws 1-pixel dashed owned plot borders over a far plan or the yard's map (`owned`, when offered), and round the plots
 * for sale listed (`sale`) in their own tone, culling plots outside `view`.
 */
export function drawPlanBorders(
  g: Pen,
  y: Yard,
  dx: number,
  dy: number,
  px: number,
  view?: readonly [number, number],
  sale: readonly number[] = [],
  owned = true,
): void {
  const { land } = y;
  const shaped = shapes(land);
  const dash = Math.max(2, Math.round(px / 2));
  const outline = (n: number, tone: Tone): void => {
    const plot = land.plots[n];
    if (!plot || (view && !boxSeen(plot, px, dx, dy, view[0], view[1]))) return;
    const a = TONE_STYLE[tone].alpha;
    // Each run from corner to corner, and a pixel further round an inner one, as both runs meet at an outer one.
    for (const r of (shaped[n] ?? NO_SHAPE).runs) {
      const b = stripOf(r, px, dx, dy, 1, r.in0 ? 1 : 0, r.in1 ? 1 : 0);
      g.pic(planStrip(tone, r.across ? b.w : b.h, !r.across, dash), b.x, b.y, a);
    }
  };
  for (const n of sale) outline(n, SALE);
  if (!owned || !bordersAvailable(y)) return;
  for (let n = 0; n < land.plots.length; n++) {
    const plot = land.plots[n];
    if (plot && y.plots.includes(plot.plot)) outline(n, OWNED);
  }
}

/**
 * Plot borders over a yard's plan laid with its land's corner at (`dx`, `dy`), `px` pixels a tile: its own plots and the
 * plots for sale with borders on (`borders`) and offered; with them off, the plot for sale numbered `lit` alone.
 */
export function planOutlines(
  g: Pen,
  y: Yard,
  dx: number,
  dy: number,
  px: number,
  view: readonly [number, number] | undefined,
  borders: boolean,
  lit: number,
): void {
  const own = borders && bordersAvailable(y);
  const sale = saleOutlined(y, own, lit);
  if (own || sale.length > 0) drawPlanBorders(g, y, dx, dy, px, view, sale, own);
}

interface PlacedLabel {
  readonly name: string;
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

function placeLabel(y: Yard, n: number, v: ViewBox): PlacedLabel | null {
  const plot = y.land.plots[n];
  if (!plot || !y.plots.includes(plot.plot)) return null;
  // In the corner of the plot's first rectangle, which holds its first tile reading across and down.
  const first = shapes(y.land)[n]?.rects[0] ?? plot;
  const pw = Math.round(first.w * TILE * v.z);
  const ph = Math.round(first.h * TILE * v.z);
  if (pw < 90 * v.px || ph < 32 * v.px) return null;
  const x0 = Math.round((first.x * TILE - v.cx) * v.z);
  const y0 = Math.round((first.y * TILE - v.cy) * v.z);
  if (x0 + pw < 0 || y0 + ph < 0 || x0 > v.wide || y0 > v.high) return null;
  const pad = Math.round(5 * v.z);
  return { name: plot.name, left: x0 + pad, top: y0 + pad, maxW: pw - pad * 2 };
}

/** Visible owned plot labels ready to draw on `#words`, skipping plots too small on screen to hold text cleanly. */
function visibleLabels(y: Yard, v: ViewBox): PlacedLabel[] {
  return y.land.plots.flatMap((_, n) => placeLabel(y, n, v) ?? []);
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
  return placed.map((p) => `|B:${p.name}@${p.left},${p.top},${p.maxW}`).join("");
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
    const w = widthOf(ctx, p.name, px) + 8 * px;
    if (w > p.maxW) continue;
    const h = 16 * px;
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = INK;
    ctx.fillRect(p.left - px, p.top, w + 2 * px, h);
    ctx.fillRect(p.left, p.top - px, w, h + 2 * px);
    ctx.fillStyle = "#1f1226";
    ctx.fillRect(p.left, p.top, w, h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = TONE_STYLE[OWNED].colour;
    ctx.fillRect(p.left, p.top, w, px);
    write(ctx, p.name, p.left + 4 * px, p.top + 3 * px, { px, colour: CREAM, shadow: false });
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
