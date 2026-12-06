/**
 * Finding yourself out round a yard on its site (`found.ts`). Your figure, or the trap with you up in
 * it, is drawn again over all that stands, laid together first and then laid once, a little see-through:
 * in the open the very same pixels as without it, the trap's front board over its driver as before;
 * what is not you is left out. And the mark over your head shows at the far near steps of a big screen
 * and a phone, about as big on each, and not nearer in.
 *
 * The pixels are worked on a canvas of numbers standing in for the browser's (`Soft`), which lays one
 * picture on another as a canvas does: each pixel, as solid as the picture's and `globalAlpha` say.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { drawThrough, headMark, MARKED_AT, notYou, SEEN_THROUGH } from "./found.ts";

/** A canvas of numbers: its pixels, four to each, and a 2D context that fills boxes and lays pictures. */
class Soft {
  #w = 1;
  #h = 1;
  px = new Float64Array(4);
  readonly g = {
    globalAlpha: 1,
    imageSmoothingEnabled: false,
    fillStyle: "#000000",
    fillRect: (x: number, y: number, w: number, h: number): void => {
      const n = Number.parseInt(this.g.fillStyle.slice(1), 16);
      const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.#lay(i, j, [...rgb, 255], 1);
    },
    drawImage: (src: Soft, x: number, y: number): void => {
      for (let j = 0; j < src.height; j++)
        for (let i = 0; i < src.width; i++) {
          const k = (j * src.width + i) * 4;
          this.#lay(x + i, y + j, [...src.px.subarray(k, k + 4)], this.g.globalAlpha);
        }
    },
  };
  get width(): number {
    return this.#w;
  }
  set width(w: number) {
    this.#w = w;
    this.px = new Float64Array(w * this.#h * 4);
  }
  get height(): number {
    return this.#h;
  }
  set height(h: number) {
    this.#h = h;
    this.px = new Float64Array(this.#w * h * 4);
  }
  getContext(): Soft["g"] {
    return this.g;
  }
  /** A pixel laid over what is there, as solid as it is and `alpha` says. */
  #lay(x: number, y: number, [r, g, b, a]: number[], alpha: number): void {
    if (x < 0 || y < 0 || x >= this.#w || y >= this.#h) return;
    const k = (y * this.#w + x) * 4;
    const s = ((a ?? 0) / 255) * alpha;
    const d = (this.px[k + 3] ?? 0) / 255;
    const out = s + d * (1 - s);
    for (const [n, v] of [r, g, b].entries())
      this.px[k + n] = out === 0 ? 0 : ((v ?? 0) * s + (this.px[k + n] ?? 0) * d * (1 - s)) / out;
    this.px[k + 3] = out * 255;
  }
  /** Its pixels as whole numbers, as a browser keeps them. */
  whole(): number[] {
    return [...this.px].map((v) => Math.round(v));
  }
}

const page = { real: globalThis.document };
afterEach(() => Object.assign(globalThis, { document: page.real }));

/** Pictures are canvases of numbers from here on. */
function softCanvases(): void {
  Object.assign(globalThis, { document: { createElement: () => new Soft() } });
}

/** A canvas of numbers `w` by `h`, filled with a colour; given back as the page's own canvas type. */
function painted(w: number, h: number, colour: string): HTMLCanvasElement {
  const c: HTMLCanvasElement = document.createElement("canvas");
  Object.assign(c, { width: w, height: h });
  const g = c.getContext("2d");
  if (g === null) throw new Error("no context");
  g.fillStyle = colour;
  g.fillRect(0, 0, w, h);
  return c;
}

/** A view of a screen `cw` by `ch` device pixels, `dpr` of them to a CSS pixel, at `z` of them to an art pixel. */
const view = (cw: number, ch: number, dpr: number, z: number) => ({
  w: Math.ceil(cw / z),
  h: Math.ceil(ch / z),
  z,
  dpr,
});

/** What is put on the frame: a picture at a corner, how near, how solid. */
type Put = [HTMLCanvasElement, number, number, number, number];

/** Lays what is put on a frame, far to near, as the scene does: each picture at its corner, as solid as put. */
function frame(puts: readonly Put[]): number[] {
  const f = painted(24, 24, "#203040");
  const g = f.getContext("2d");
  if (g === null) throw new Error("no context");
  for (const [c, x, y, , a] of puts.toSorted((p, q) => p[3] - q[3])) {
    g.globalAlpha = a;
    g.drawImage(c, x, y);
  }
  g.globalAlpha = 1;
  return f instanceof Soft ? f.whole() : [];
}

describe("finding yourself", () => {
  test("in the open, the trap and its driver drawn a second time are the very same pixels; laid part by part, the driver would show through", () => {
    softCanvases();
    // A trap's back, its driver and its front board, each over the one before, and its shade under all.
    const [back, driver, front, shade] = [
      painted(10, 6, "#8a5a30"),
      painted(4, 8, "#e0c0a0"),
      painted(10, 4, "#5a3a20"),
      painted(12, 2, "#000000"),
    ];
    notYou.add(shade);
    const trap = (put: (c: HTMLCanvasElement, x: number, y: number, z: number, a?: number) => void): void => {
      put(shade, 5, 18, 37);
      put(back, 6, 8, 38);
      put(driver, 9, 6, 40);
      put(front, 6, 12, 42);
    };
    const first: Put[] = [];
    trap((c, x, y, z, a = 1) => void first.push([c, x, y, z, a]));
    const again: Put[] = [];
    drawThrough((c, x, y, z, a = 1) => void again.push([c, x, y, z, a]), trap);
    // One picture, laid over all that stands, as solid as `SEEN_THROUGH`; the shade not again.
    expect(again).toHaveLength(1);
    expect(again[0]?.[3]).toBeGreaterThan(1e6);
    expect(again[0]?.[4]).toBe(SEEN_THROUGH);
    expect(frame([...first, ...again])).toEqual(frame(first));
    // Each part laid again on its own instead: the driver shows through the front board.
    const parts = first.slice(1).map(([c, x, y, z]): Put => [c, x, y, z + 1e6, SEEN_THROUGH]);
    expect(frame([...first, ...parts])).not.toEqual(frame(first));
  });

  test("the picture laid together is made once for each look, and a fading trap is not drawn again", () => {
    softCanvases();
    const [a, b] = [painted(4, 4, "#ffffff"), painted(4, 4, "#ff0000")];
    const lay = (fade: number): Put[] => {
      const out: Put[] = [];
      drawThrough(
        (c, x, y, z, s = 1) => void out.push([c, x, y, z, s]),
        (put) => {
          put(a, 3, 3, 10, fade);
          put(b, 5, 5, 11);
        },
      );
      return out;
    };
    const [one, two] = [lay(1), lay(1)];
    expect(one[0]?.[0]).toBe(two[0]?.[0]);
    // A part fading in or out is left out: the rest is drawn again alone.
    expect(lay(0.5).map((p) => p[0])).toEqual([b]);
  });

  test("the mark over your head: at the far near steps of a big screen and a phone, about as big on each; not nearer in", () => {
    // 2560 by 1440 at one device pixel to a CSS pixel: at 3 and 4 screen pixels an art pixel, not at 5 or 8.
    expect([3, 4, 5, 8].map((z) => headMark(view(2560, 1440, 1, z)))).toEqual([2, 1, 0, 0]);
    // A phone, 412 by 915 CSS pixels at 2.625: at 3, four times as large; not at 4.
    expect([3, 4].map((z) => headMark(view(1081, 2402, 2.625, z)))).toEqual([4, 0]);
    // On the screen, the mark's nine pixels are 36 to 54 CSS pixels wide.
    for (const [cw, ch, dpr, z] of [
      [2560, 1440, 1, 3],
      [2560, 1440, 1, 4],
      [1081, 2402, 2.625, 3],
    ] as const) {
      const css = (9 * headMark(view(cw, ch, dpr, z)) * z) / dpr;
      expect(css).toBeGreaterThanOrEqual(36);
      expect(css).toBeLessThanOrEqual(54);
    }
    expect(MARKED_AT).toBe(16);
  });
});
