/**
 * The sagging lines between pylons, with a glint running along each. The lines are worked out once
 * for each change to the yard, as the pixels along each sag: on WebGL the static dark lines are
 * baked onto one cached Sheet so every frame draws just the visible strips and the glints, on Canvas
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

/** One horizontal strip of the sheet, in yard pixels. */
interface Strip extends Box {
  readonly sx: number;
  readonly sy: number;
}

interface Baked {
  readonly painter: Painter;
  readonly sheet: Sheet;
  readonly strips: readonly Strip[];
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

// One yard tile. A network across a whole site can span 35 MB of mostly
// transparent pixels. Pack occupied squares in reading order on the same
// sheet, so neighbouring squares still draw together in one strip.
const SIDE = 16;

function pack(lines: readonly Line[], b: Box, most: number) {
  // A small sheet (up to 1 MiB) or a dense network is cheaper in one piece.
  if (b.w * b.h <= 512 * 512) return null;
  const cols = Math.ceil(b.w / SIDE);
  const rows = Math.ceil(b.h / SIDE);
  const slots = new Int32Array(cols * rows);
  let count = 0;
  for (const { xs, ys } of lines) {
    for (let k = 0; k < xs.length; k++) {
      const col = Math.floor(((xs[k] ?? 0) - b.x) / SIDE);
      const row = Math.floor(((ys[k] ?? 0) - b.y) / SIDE);
      const at = row * cols + col;
      if (slots[at] === 0) {
        slots[at] = 1;
        count++;
      }
    }
  }
  const w = cols * SIDE;
  const h = Math.ceil(count / cols) * SIDE;
  if (w > most || h > most || w * h * 2 > b.w * b.h) return null;

  const strips: Strip[] = [];
  let slot = 0;
  for (let at = 0; at < slots.length;) {
    if (!slots[at]) {
      at++;
      continue;
    }
    const col = at % cols;
    const x = col * SIDE;
    const y = Math.floor(at / cols) * SIDE;
    const sx = (slot % cols) * SIDE;
    const sy = Math.floor(slot / cols) * SIDE;
    const limit = at + Math.min(cols - col, cols - (slot % cols));
    const start = at;
    while (at < limit && slots[at]) slots[at++] = slot++;
    strips.push({
      x: b.x + x,
      y: b.y + y,
      w: Math.min((at - start) * SIDE, b.w - x),
      h: Math.min(SIDE, b.h - y),
      sx,
      sy,
    });
  }
  return { w, h, cols, slots, strips };
}

/** Keep all coats of ink on a pixel together, even across a strip boundary. */
function paintWires(lines: readonly Line[], b: Box, packed: ReturnType<typeof pack>): HTMLCanvasElement {
  const { c, g } = makeCanvas(packed?.w ?? b.w, packed?.h ?? b.h);
  g.fillStyle = WIRE;
  g.globalAlpha = FAINT;
  // Use the same contiguous spans as the direct drawing path. Keep each line separate:
  // a crossing or a shared post gets its second coat of translucent ink.
  for (const { runs } of lines) {
    for (let k = 0; k + 3 < runs.length; k += 4) {
      let x = (runs[k] ?? 0) - b.x;
      let y = (runs[k + 1] ?? 0) - b.y;
      let w = runs[k + 2] ?? 1;
      let h = runs[k + 3] ?? 1;
      if (!packed) {
        g.fillRect(x, y, w, h);
        continue;
      }
      // A run is only ever one pixel wide or one pixel high.
      const { slots, cols } = packed;
      for (;;) {
        const slot = slots[Math.floor(y / SIDE) * cols + Math.floor(x / SIDE)] ?? 0;
        const dx = x % SIDE;
        const dy = y % SIDE;
        const dw = Math.min(w, SIDE - dx);
        const dh = Math.min(h, SIDE - dy);
        g.fillRect((slot % cols) * SIDE + dx, Math.floor(slot / cols) * SIDE + dy, dw, dh);
        if (w > dw) {
          x += dw;
          w -= dw;
        } else if (h > dh) {
          y += dh;
          h -= dh;
        } else break;
      }
    }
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
  }

  #dropBaked(): void {
    if (!this.#baked) return;
    this.#baked.painter.drop(this.#baked.sheet);
    this.#baked = null;
  }

  /** Bakes all static dark wire pixels once into a sheet on WebGL. */
  #bake(g: Painter, lines: readonly Line[]): Baked | null {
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
    const packed = pack(lines, b, g.most);
    const { w, h } = packed ?? b;
    const sheet =
      this.#baked && this.#baked.sheet.w === w && this.#baked.sheet.h === h
        ? this.#baked.sheet
        : (this.#dropBaked(),
          g.sheet(w, h, () => {
            // The card took the lines back: baked again at the next frame.
            this.#dirty = true;
          }));
    sheet.put(paintWires(lines, b, packed), 0, 0);
    return (this.#baked = { painter: g, sheet, strips: packed?.strips ?? [{ ...b, sx: 0, sy: 0 }] });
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
          for (const s of baked.strips) {
            if (s.y >= view.y + view.h) break;
            if (s.y + s.h <= view.y || s.x >= view.x + view.w || s.x + s.w <= view.x) continue;
            const x0 = Math.max(view.x, s.x);
            const y0 = Math.max(view.y, s.y);
            const x1 = Math.min(view.x + view.w, s.x + s.w);
            const y1 = Math.min(view.y + view.h, s.y + s.h);
            g.from(baked.sheet, s.sx + x0 - s.x, s.sy + y0 - s.y, x1 - x0, y1 - y0, x0 - view.x, y0 - view.y);
          }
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
