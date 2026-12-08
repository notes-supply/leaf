/**
 * Who holds a site, far out (`map/fences.ts`): told by its fence and its sign in the holder's colour,
 * never by painting its ground; a held site's land is its own as a free site's is, at every rung. Near
 * in, a site is drawn straight on the picture it is on, only what that shows of it: drawn a tile at a
 * time it is the site drawn whole, and what it costs a tile follows the tile, never the site's size.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import type { Parcel } from "@sequoia-leaf/land";

import { site } from "../../test/country.ts";
import { fencedOf, Fences, type Look, paintOf } from "./fences.ts";

describe("a held site's land", () => {
  test("is its own as a free site's is, the holder's colour on its fence alone", () => {
    // Near in (a few pixels a tile): no wash over a held site, as none over a free one.
    expect([paintOf("taken", 2).tint, paintOf("yours", -1).tint, paintOf("free", -1).tint]).toEqual([null, null, null]);
    // Fenced in its holder's colour, and yours in gold: not the free site's fence.
    expect(paintOf("taken", 2).fence).not.toBe(paintOf("free", -1).fence);
    expect(paintOf("yours", -1).fence).not.toBe(paintOf("taken", 2).fence);
    // Far out (a pixel or so a tile): a held site's land is lifted as a free site's there, nothing more.
    expect([fencedOf("taken", 2).tint, fencedOf("yours").tint]).toEqual([fencedOf("afar").tint, fencedOf("afar").tint]);
    expect(fencedOf("taken", 2).fence).not.toBe(fencedOf("afar").fence);
  });
});

/** A box of pixels. */
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * A 2D canvas that keeps, for each pixel, what was laid on it last (a fill's colour, or a picture's own
 * pixel), within its clip: enough of a canvas for what a fence draws. It counts its fills and the
 * pixels they cover.
 */
class Raster {
  readonly px: string[];
  fillStyle = "";
  fills = 0;
  filled = 0;
  #clip: Box;
  readonly #kept: Box[] = [];
  #path: Box | null = null;
  readonly canvas: { readonly width: number; readonly height: number };
  readonly name: string;

  constructor(canvas: { readonly width: number; readonly height: number }, name: string) {
    this.canvas = canvas;
    this.name = name;
    this.px = Array.from({ length: canvas.width * canvas.height }, () => "");
    this.#clip = { x0: 0, y0: 0, x1: canvas.width, y1: canvas.height };
  }

  #lay(x: number, y: number, w: number, h: number, what: (i: number, j: number) => string): void {
    const c = this.#clip;
    for (let j = Math.max(c.y0, y); j < Math.min(c.y1, y + h); j++)
      for (let i = Math.max(c.x0, x); i < Math.min(c.x1, x + w); i++) {
        const v = what(i, j);
        if (v !== "") this.px[j * this.canvas.width + i] = v;
      }
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    this.fills++;
    this.filled += w * h;
    this.#lay(x, y, w, h, () => this.fillStyle);
  }

  drawImage(from: { getContext: () => Raster }, x: number, y: number): void {
    const r = from.getContext();
    const w = r.canvas.width;
    this.#lay(x, y, w, r.canvas.height, (i, j) => {
      const at = r.px[(j - y) * w + (i - x)] ?? "";
      return at === "" ? "" : `${r.name}:${at}`;
    });
  }

  save(): void {
    this.#kept.push(this.#clip);
  }

  restore(): void {
    this.#clip = this.#kept.pop() ?? this.#clip;
  }

  beginPath(): void {
    this.#path = null;
  }

  rect(x: number, y: number, w: number, h: number): void {
    this.#path = { x0: x, y0: y, x1: x + w, y1: y + h };
  }

  clip(): void {
    const [c, p] = [this.#clip, this.#path ?? this.#clip];
    this.#clip = {
      x0: Math.max(c.x0, p.x0),
      y0: Math.max(c.y0, p.y0),
      x1: Math.min(c.x1, p.x1),
      y1: Math.min(c.y1, p.y1),
    };
  }
}

/** A canvas whose 2D context is a `Raster`, made on first asking at the canvas's size then. */
class RasterCanvas {
  width = 300;
  height = 150;
  #g: Raster | null = null;
  readonly name: string;
  constructor(name: string) {
    this.name = name;
  }
  getContext(): Raster {
    this.#g ??= new Raster(this, this.name);
    return this.#g;
  }
}

/** The canvases the page makes (the sign's picture at each size), each a `Raster`. */
const made: RasterCanvas[] = [];
const createElement = (): RasterCanvas => {
  const c = new RasterCanvas(`canvas${made.length}`);
  made.push(c);
  return c;
};
beforeAll(() => {
  Object.defineProperty(globalThis, "document", { value: { createElement }, configurable: true });
});
afterAll(() => void Reflect.deleteProperty(globalThis, "document"));

/** Whether a stand-in draws what a fence draws on a 2D canvas. */
const draws = (g: object): g is CanvasRenderingContext2D => "fillRect" in g && "drawImage" in g;

/** A `Raster` as the 2D context a fence is drawn on. */
function ctxOf(r: Raster): CanvasRenderingContext2D {
  if (!draws(r)) throw new Error("not a canvas");
  return r;
}

/** A picture of `w` by `h` pixels at `k` pixels a tile, its corner at a pixel of the country's grid. */
const pictureAt = (k: number, x: number, y: number, w: number, h: number) => ({ s: k, c: { x, y }, w, h });

/** A site drawn near in on a picture of its own box, or on pieces `side` pixels square cut from it: each pixel as laid. */
function drawn(fences: Fences, p: Parcel, look: Look, k: number, side = Infinity): string[] {
  const [w, h] = [p.w * k, p.h * k];
  const whole = new Raster({ width: w, height: h }, "whole");
  for (let y = 0; y < h; y += Math.min(side, h))
    for (let x = 0; x < w; x += Math.min(side, w)) {
      const [pw, ph] = [Math.min(side, w - x), Math.min(side, h - y)];
      const piece = new Raster({ width: pw, height: ph }, "piece");
      fences.near(ctxOf(piece), p, look, pictureAt(k, p.x * k + x, p.y * k + y, pw, ph), 2);
      piece.px.forEach((v, n) => {
        if (v !== "") whole.px[(y + Math.floor(n / pw)) * w + x + (n % pw)] = v;
      });
    }
  return whole.px;
}

describe("a site near in", () => {
  // A roughly round site, its gate in the middle of its top row.
  const { parcel, outline } = site(32_560, 32_862, 40, 28);
  const fences = new Fences(() => outline);

  test("drawn a piece at a time is the site drawn whole, its gate's gap, posts and sign as one, at every near scale and look", () => {
    const wrong: string[] = [];
    for (const k of [2, 3, 4, 5, 6, 8])
      for (const look of ["free", "taken", "cannot", "picked"] as const) {
        const whole = drawn(fences, parcel, look, k);
        // Pieces of odd sizes, so their edges cut through rails, posts, the gate and the sign.
        for (const side of [37, 64, 101]) {
          const pieces = drawn(fences, parcel, look, k, side);
          const differ = pieces.filter((v, n) => v !== whole[n]).length;
          if (differ > 0) wrong.push(`k ${k} ${look} in ${side}s: ${differ} pixels`);
        }
      }
    expect(wrong).toEqual([]);
  });

  test("has its rails, a post every third tile, the land open in its gate's gap and its sign just inside", () => {
    const k = 6;
    const px = drawn(fences, parcel, "cannot", k);
    const at = (x: number, y: number): string => px[y * parcel.w * k + x] ?? "";
    const paint = paintOf("cannot", 2);
    // On its top row, by its gate (the middle), one tile's rail open: the land showing through, tint and all let go.
    const mid = (parcel.gate?.x ?? 0) - parcel.x;
    const open = [-3, -2, -1, 0, 1, 2, 3].map((d) => mid + d).filter((lx) => at(lx * k + 3, 0) === "");
    expect(open.length).toBe(1);
    const gate = { x: open[0] ?? mid, y: 0 };
    expect(Math.abs(gate.x - mid)).toBeLessThanOrEqual(1);
    // Its sign, a tile inside and a tile along: the page's picture of it, laid within three tiles of the gate.
    const sign = px.flatMap((v, n) =>
      v.startsWith("canvas") ? [{ x: n % (parcel.w * k), y: Math.floor(n / (parcel.w * k)) }] : [],
    );
    expect(sign.length).toBeGreaterThan(0);
    expect(sign.every((q) => Math.abs(q.x / k - gate.x - 1.5) <= 3 && q.y / k <= 3)).toBe(true);
    // The rail along the top a few tiles from the gate, and its tint inside.
    expect(at((gate.x - 4) * k + 2, 0)).toBe(paint.fence);
    expect(at((gate.x - 4) * k + 2, 3 * k)).toStartWith("rgba(");
  });

  test("costs a picture only what it shows of it: a piece inside its fence fills nothing, and none of it is a picture of its own", () => {
    // A site of 208 tiles a side, as the capital's largest, at the driving rung: 1,248 pixels a side.
    const big = site(32_000, 32_000, 208, 208);
    const k = 6;
    const bigFences = new Fences(() => big.outline);
    const before = made.length;
    const cost = (x: number, y: number): { fills: number; filled: number } => {
      const g = new Raster({ width: 256, height: 256 }, "tile");
      bigFences.near(ctxOf(g), big.parcel, "free", pictureAt(k, big.parcel.x * k + x, big.parcel.y * k + y, 256, 256));
      return { fills: g.fills, filled: g.filled };
    };
    // Wholly inside: nothing to draw.
    expect(cost(500, 500)).toEqual({ fills: 0, filled: 0 });
    // On its west edge, where the round outline steps every row or so: a rail and a post for each tile of it there, at most.
    const edge = cost(0, 500);
    expect(edge.fills).toBeGreaterThan(0);
    expect(edge.fills).toBeLessThanOrEqual(2 * Math.ceil(256 / k) * 2);
    expect(edge.filled).toBeLessThan(256 * 256);
    // Not one canvas made for it: no picture of the site, of 1,248 pixels a side or any other.
    expect(made.slice(before)).toEqual([]);
  });
});
