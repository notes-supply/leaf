/**
 * The sagging lines between pylons, with a glint running along each. The lines are worked out once
 * for each change to the yard, as the pixels along each sag: on WebGL the static dark lines are
 * baked onto a cached Sheet so every frame draws them in one quad plus only the glints, on Canvas
 * 2D consecutive same-row or same-column pixels are merged into spans, and on a plain Pen every
 * pixel is drawn individually. A pixel two stretches of line lie on is drawn for each, and so is
 * darker.
 */

import { Painter, type Sheet } from "@sequoia-leaf/kit/painter.ts";
import { CREAM, GOLD } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { isSpark } from "./era.ts";
import type { Box } from "./ground-source.ts";
import type { Layout } from "./layout.ts";
import { S } from "./state.ts";

const WIRE = "#2a1519";
/** How solid a line is drawn. */
const FAINT = 0.6;
/** Glint opacity when overlaid on top of pre-baked static dark wire pixels. */
const GLINT_OVER = 0.78;

/** A line between two pylons: each pixel along its sag in the yard's pixels, merged spans, and its bounding box. */
interface Line {
  readonly xs: Int16Array;
  readonly ys: Int16Array;
  /** Merged horizontal/vertical runs `[x, y, w, h, ...]` for fast Canvas 2D / fallback drawing. */
  readonly runs: Int16Array;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Extends a 1D contiguous run along `axis` while `fixed` stays constant. */
function scanAxis(fixed: Int16Array, axis: Int16Array, k: number): readonly [number, number, number] {
  const fix = fixed[k] ?? 0;
  let lo = axis[k] ?? 0;
  let hi = lo;
  let j = k + 1;
  while (j < fixed.length && fixed[j] === fix) {
    const v = axis[j] ?? 0;
    if (v === hi + 1) hi = v;
    else if (v === lo - 1) lo = v;
    else break;
    j++;
  }
  return [lo, hi, j];
}

/** Merges consecutive pixels sharing the same row (contiguous x) or column (contiguous y) into rects `[x, y, w, h]`. */
function mergeRuns(xs: Int16Array, ys: Int16Array): Int16Array {
  const out: number[] = [];
  for (let k = 0; k < xs.length;) {
    const x = xs[k] ?? 0;
    const y = ys[k] ?? 0;
    const [x0, x1, jx] = scanAxis(ys, xs, k);
    if (jx > k + 1) {
      out.push(x0, y, x1 - x0 + 1, 1);
      k = jx;
      continue;
    }
    const [y0, y1, jy] = scanAxis(xs, ys, k);
    out.push(x, y0, 1, y1 - y0 + 1);
    k = jy;
  }
  return Int16Array.from(out);
}

/** A line from its two ends: a pixel for every 1.2 of its length, sagging most in the middle. */
function strung(ax: number, ay: number, bx: number, by: number): Line {
  const len = Math.hypot(bx - ax, by - ay);
  const n = Math.max(2, Math.round(len / 1.2));
  const sag = Math.min(9, len * 0.07);
  const xs = new Int16Array(n + 1);
  const ys = new Int16Array(n + 1);
  let x0 = Math.round(ax);
  let y0 = Math.round(ay);
  let x1 = x0;
  let y1 = y0;
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    const px = Math.round(ax + (bx - ax) * u);
    const py = Math.round(ay + (by - ay) * u + sag * 4 * u * (1 - u));
    xs[k] = px;
    ys[k] = py;
    if (px < x0) x0 = px;
    if (px > x1) x1 = px;
    if (py < y0) y0 = py;
    if (py > y1) y1 = py;
  }
  return { xs, ys, runs: mergeRuns(xs, ys), x0, y0, x1, y1 };
}

/** Whether any of a line's box shows in a view. */
const shows = (line: Line, view: Box): boolean =>
  line.x1 >= view.x && line.x0 < view.x + view.w && line.y1 >= view.y && line.y0 < view.y + view.h;

/** Cached WebGL sheet holding all static dark wire pixels inside their tight bounding box. */
interface Baked {
  readonly painter: Painter;
  readonly sheet: Sheet;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Tight bounding box covering all wire pixels. */
function wireBounds(lines: readonly Line[]): Box {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const line of lines) {
    if (line.x0 < minX) minX = line.x0;
    if (line.y0 < minY) minY = line.y0;
    if (line.x1 > maxX) maxX = line.x1;
    if (line.y1 > maxY) maxY = line.y1;
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Paints all static dark wire pixels onto an offscreen canvas sized to `b`. */
function paintWires(lines: readonly Line[], b: Box): HTMLCanvasElement {
  const { c, g } = makeCanvas(b.w, b.h);
  g.fillStyle = WIRE;
  g.globalAlpha = FAINT;
  for (const { xs, ys } of lines) {
    for (let k = 0; k < xs.length; k++) g.fillRect((xs[k] ?? 0) - b.x, (ys[k] ?? 0) - b.y, 1, 1);
  }
  return c;
}

/** The lines of the yard, kept until where they are made fast changes. */
export class Wires {
  #of: Layout | null = null;
  #ends = "";
  #lines: Line[] = [];
  #baked: Baked | null = null;
  #dirty = true;
  /** What stops each painter telling these lines the card came back (`drop`). */
  readonly #hearing = new Map<Painter, () => void>();

  /** The lines of a layout: strung again only when its ends are not those of the layout before. */
  #strung(L: Layout): readonly Line[] {
    if (this.#of === L) return this.#lines;
    this.#of = L;
    const ends = L.wires.join();
    if (ends === this.#ends) return this.#lines;
    this.#ends = ends;
    this.#lines = [];
    for (let w = 0; w + 3 < L.wires.length; w += 4)
      this.#lines.push(strung(L.wires[w] ?? 0, L.wires[w + 1] ?? 0, L.wires[w + 2] ?? 0, L.wires[w + 3] ?? 0));
    this.#dirty = true;
    return this.#lines;
  }

  /** Lets go of everything these lines keep on the card or ask of a painter: a neighbour's still let go (`scene.ts`, `letStillGo`). */
  drop(): void {
    this.#dropBaked();
    for (const stop of this.#hearing.values()) stop();
    this.#hearing.clear();
  }

  #dropBaked(): void {
    if (!this.#baked) return;
    this.#baked.painter.drop(this.#baked.sheet);
    this.#baked = null;
  }

  /** Bakes all static dark wire pixels once into a tight-bounds `Sheet` on WebGL. */
  #bake(g: Painter, lines: readonly Line[]): Baked | null {
    if (!this.#hearing.has(g))
      this.#hearing.set(
        g,
        g.restored(() => {
          this.#dirty = true;
        }),
      );
    if (this.#baked && this.#baked.painter !== g) {
      this.#dropBaked();
      this.#dirty = true;
    }
    if (!this.#dirty) return this.#baked;
    this.#dirty = false;
    const b = wireBounds(lines);
    if (b.w <= 0 || b.h <= 0 || b.w > g.most || b.h > g.most) {
      this.#dropBaked();
      return null;
    }
    const sheet =
      this.#baked && this.#baked.w === b.w && this.#baked.h === b.h
        ? this.#baked.sheet
        : (this.#dropBaked(), g.sheet(b.w, b.h));
    sheet.put(paintWires(lines, b), 0, 0);
    return (this.#baked = { painter: g, sheet, ...b });
  }

  /** Draws only the 3 moving glint pixels along each visible wire. */
  #glints(g: Pen, lines: readonly Line[], view: Box, L: Layout, corner: { x: number; y: number }, glint: string): void {
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n];
      if (!line || !shows(line, view)) continue;
      const at = hash((L.wires[n * 4] ?? 0) - view.x + corner.x, (L.wires[n * 4 + 1] ?? 0) - view.y + corner.y, 9);
      const spot = Math.floor(((S.t * 0.7 + at) % 1) * (line.xs.length - 1));
      const from = Math.max(0, spot - 1);
      const to = Math.min(line.xs.length - 1, spot + 1);
      for (let k = from; k <= to; k++)
        g.rect((line.xs[k] ?? 0) - view.x, (line.ys[k] ?? 0) - view.y, 1, 1, glint, GLINT_OVER);
    }
  }

  /** Draws merged dark wire runs plus moving glints (Canvas 2D / oversized WebGL fallback). */
  #drawRuns(
    g: Pen,
    lines: readonly Line[],
    view: Box,
    L: Layout,
    corner: { x: number; y: number },
    glint: string,
  ): void {
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n];
      if (!line || !shows(line, view)) continue;
      const runs = line.runs;
      for (let r = 0; r + 3 < runs.length; r += 4)
        g.rect((runs[r] ?? 0) - view.x, (runs[r + 1] ?? 0) - view.y, runs[r + 2] ?? 1, runs[r + 3] ?? 1, WIRE, FAINT);
    }
    this.#glints(g, lines, view, L, corner, glint);
  }

  /**
   * Draws the lines on a picture whose corner is (`view.x`, `view.y`) of the yard; `corner` is where
   * the picture's corner is in the view, for where each glint starts.
   */
  draw(g: Pen | Painter, view: Box, L: Layout, corner: { x: number; y: number }): void {
    const lines = this.#strung(L);
    if (lines.length === 0) {
      if (this.#baked) this.#dropBaked();
      return;
    }
    // The glint is gold, or from the Spark era cream.
    const glint = isSpark(L.yard) ? CREAM : GOLD[2];
    if (g instanceof Painter) {
      if (g.webgl) {
        const baked = this.#bake(g, lines);
        if (baked) {
          const x0 = Math.max(view.x, baked.x);
          const y0 = Math.max(view.y, baked.y);
          const x1 = Math.min(view.x + view.w, baked.x + baked.w);
          const y1 = Math.min(view.y + view.h, baked.y + baked.h);
          if (x1 > x0 && y1 > y0)
            g.from(baked.sheet, x0 - baked.x, y0 - baked.y, x1 - x0, y1 - y0, x0 - view.x, y0 - view.y);
          this.#glints(g, lines, view, L, corner, glint);
          return;
        }
      }
      this.#drawRuns(g, lines, view, L, corner, glint);
      return;
    }
    lines.forEach((line, n) => {
      if (!shows(line, view)) return;
      // The glint starts from a different place on every line, by where the line is on the screen.
      const at = hash((L.wires[n * 4] ?? 0) - view.x + corner.x, (L.wires[n * 4 + 1] ?? 0) - view.y + corner.y, 9);
      const spot = Math.floor(((S.t * 0.7 + at) % 1) * (line.xs.length - 1));
      for (let k = 0; k < line.xs.length; k++) {
        const col = Math.abs(k - spot) < 2 ? glint : WIRE;
        g.rect((line.xs[k] ?? 0) - view.x, (line.ys[k] ?? 0) - view.y, 1, 1, col, FAINT);
      }
    });
  }
}
