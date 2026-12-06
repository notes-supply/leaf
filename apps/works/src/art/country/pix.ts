/**
 * Pictures kept as numbers, for what lies flat in the country's ground and is painted into its
 * chunks (`flat.ts`): pebbles, flowers, heather, lilies, rocks and lumps of clay. Each is drawn
 * once, a pixel at a time, packed as the ground's pixels are (`pack`), and laid into a chunk's
 * pixels where its own are not clear: the same numbers whichever painter shows the chunk, and no
 * canvas is needed to make or test one. Drawn as Outworks' `art/nature.ts` and `art/land.ts` draw
 * them (at `eff89a0`), which drew them as the Works does.
 */

import { CREAM, GREEN, INK, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { hash, vnoise } from "@sequoia-leaf/kit/util.ts";

import { FLOWERS, pack } from "../ground.ts";
import { rockPixel } from "../nature.ts";
import { CLAY, DEEP, PAL, tone } from "../pal.ts";

/** A picture as numbers (0 is clear), and the pixel of it that goes on its spot. */
export interface Pix {
  readonly w: number;
  readonly h: number;
  readonly px: Uint32Array;
  readonly ax: number;
  readonly ay: number;
}

/** A picture made by asking for each pixel's colour in turn (`null` leaves it clear). */
function drawn(w: number, h: number, fn: (x: number, y: number) => string | null): Uint32Array {
  const px = new Uint32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const col = fn(x, y);
      if (col !== null) px[y * w + x] = pack(col);
    }
  return px;
}

/** A copy one pixel larger all round, with a one-pixel edge of `colour` in the clear pixels that touch it. */
function edged(w: number, h: number, src: Uint32Array, colour: string): Uint32Array {
  const [W, H] = [w + 2, h + 2];
  const out = new Uint32Array(W * H);
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && (src[y * w + x] ?? 0) !== 0;
  const edge = pack(colour);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const own = solid(x - 1, y - 1) ? (src[(y - 1) * w + x - 1] ?? 0) : 0;
      const near = solid(x - 2, y - 1) || solid(x, y - 1) || solid(x - 1, y - 2) || solid(x - 1, y);
      out[y * W + x] = own !== 0 ? own : near ? edge : 0;
    }
  return out;
}

/** A filled ellipse with hard pixel edges, drawn into a picture's numbers as the kit's `ell` draws one. */
function ellIn(px: Uint32Array, w: number, cx: number, cy: number, rx: number, ry: number, colour: string): void {
  const c = pack(colour);
  for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) {
    const k = 1 - (dy * dy) / (ry * ry);
    if (k < 0) continue;
    const half = rx * Math.sqrt(k);
    const y = Math.round(cy + dy);
    for (let x = Math.round(cx - half); x < Math.round(cx + half); x++)
      if (x >= 0 && x < w && y >= 0) px[y * w + x] = c;
  }
}

/** A rock lit from the upper left (the Works' own, `rockPixel`), with its dark edge, its spot its middle. */
function rock(w: number, h: number, seed: number): Pix {
  return {
    w: w + 2,
    h: h + 2,
    px: edged(w, h, drawn(w, h, rockPixel(w, h, seed)), INK),
    ax: (w + 2) >> 1,
    ay: (h + 2) >> 1,
  };
}

/** A lump of red clay in a bank, as the Works drew a clay deposit. */
function lump(k: number): Pix {
  const [w, h] = [14, 9];
  const px = new Uint32Array(w * h);
  const cx = 7 + (k - 1);
  ellIn(px, w, cx, 5, 6, 3.4, CLAY[0]);
  ellIn(px, w, cx, 4, 6 - k * 0.5, 3.2, CLAY[1]);
  ellIn(px, w, cx - 1, 3, 3.6, 1.6, CLAY[2]);
  for (const x of [cx - 3, cx - 2]) px[2 * w + x] = pack(CLAY[3]);
  return { w, h, px, ax: 7, ay: 5 };
}

/** A small flower in the grass (the yard's own, `FLOWERS`). */
function flower(rows: readonly string[]): Pix {
  const w = Math.max(...rows.map((r) => r.length));
  return {
    w,
    h: rows.length,
    px: drawn(w, rows.length, (x, y) => PAL[rows[y]?.charAt(x) ?? "."] ?? null),
    ax: 2,
    ay: 5,
  };
}

/** A lily pad on still water, with its notch; now and then a pale flower on it. */
function lily(seed: number): Pix {
  const w = 5 + Math.floor(hash(seed, 1, 1) * 3);
  const h = 3 + Math.floor(hash(seed, 2, 1) * 2);
  const px = new Uint32Array(w * h);
  ellIn(px, w, w / 2 - 0.5, h / 2 - 0.5, w / 2, h / 2, GREEN[1]);
  ellIn(px, w, w / 2 - 0.5, h / 2 - 1, w / 2 - 0.8, h / 2 - 0.6, GREEN[2]);
  for (let y = 0; y < Math.ceil(h / 2); y++) px[y * w + Math.round(w / 2)] = pack(WATER[1]);
  if (hash(seed, 3, 1) < 0.35)
    px.fill(pack(CREAM), Math.floor(h / 2) * w + Math.round(w / 2) - 2, Math.floor(h / 2) * w + Math.round(w / 2));
  return { w, h, px, ax: Math.round(w / 2), ay: Math.round(h / 2) };
}

/** A few stones lying together: scree under a rock face, pebbles in a road. */
function pebbles(seed: number): Pix {
  const [w, h] = [9, 6];
  const px = new Uint32Array(w * h);
  const n = 3 + Math.floor(hash(seed, 1, 1) * 3);
  for (let i = 0; i < n; i++) {
    const [x, y] = [Math.floor(hash(seed, i, 2) * 7), Math.floor(hash(seed, i, 3) * 4)];
    const wide = 1 + Math.floor(hash(seed, i, 4) * 2);
    px.fill(pack(STONE[1]), (y + 1) * w + x, (y + 1) * w + x + wide);
    px.fill(pack(STONE[3]), y * w + x, y * w + x + wide);
  }
  return { w, h, px, ax: 4, ay: 3 };
}

/** A low mound of heather, its flowers a dusky purple, standing on its spot. */
function heather(seed: number): Pix {
  const w = 10 + Math.floor(hash(seed, 1, 2) * 5);
  const h = 6 + Math.floor(hash(seed, 2, 2) * 2);
  const body = drawn(w, h, (x, y) => {
    const d = Math.hypot((x + 0.5 - w / 2) / (w / 2), (y + 0.5 - h) / h);
    if (d > 0.95 + (vnoise(x / 2, y / 2, seed) - 0.5) * 0.4) return null;
    if (hash(x, y, seed) > 0.8) return y < h / 2 ? SKY[3] : SKY[2];
    return tone([DEEP[2], GREEN[0], GREEN[1]], 1.6 - y / h + (hash(x >> 1, y, seed + 1) - 0.5));
  });
  return { w: w + 2, h: h + 2, px: edged(w, h, body, INK), ax: Math.round(w / 2) + 1, ay: h };
}

/** What lies flat in the country's ground, each list in its fixed order: a tile picks within a list by a hash. */
export const FLAT = {
  rocks: [
    [11, 8],
    [9, 7],
    [12, 9],
    [6, 5],
  ].map(([w = 8, h = 6], i) => rock(w, h, 211 + i * 7)),
  lumps: [0, 1, 2].map(lump),
  flowers: FLOWERS.map(flower),
  lilies: [0, 1, 2].map((i) => lily(781 + i)),
  scree: [0, 1, 2].map((i) => pebbles(801 + i)),
  heather: [0, 1].map((i) => heather(761 + i)),
} as const;

/** Lays a picture into a box's pixels (`w` across), its spot at (`x`, `y`) in the box: its own pixels over what is there, its clear ones leaving it. */
export function lay(out: Uint32Array, w: number, h: number, pic: Pix, x: number, y: number): void {
  const left = x - pic.ax;
  const top = y - pic.ay;
  for (let py = Math.max(0, -top); py < pic.h && top + py < h; py++)
    for (let px = Math.max(0, -left); px < pic.w && left + px < w; px++) {
      const v = pic.px[py * pic.w + px] ?? 0;
      if (v !== 0) out[(top + py) * w + left + px] = v;
    }
}
