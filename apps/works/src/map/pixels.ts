/**
 * A map's marks as pixel art: lines a whole number of pixels wide stepped a pixel at a time (never a
 * stroke), a site far out as a picture of its own tiles with its fence a pixel wide, and small pictures
 * drawn from a few rows of letters (a town's hall on its square, the marks a map puts on places), each
 * pixel a whole number of the screen's. Nothing is smoothed.
 */
import { BARK, CREAM, GOLD, GREEN, INK, PAPER, SKY, STONE } from "@sequoia-leaf/kit/palette.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Outline, Parcel } from "@sequoia-leaf/land";

import { CLAY } from "../art/pal.ts";

/** A place on the canvas. */
interface Px {
  readonly x: number;
  readonly y: number;
}

/**
 * A line from one pixel to another, `w` pixels wide, a square of `w` at every pixel it passes, in the
 * colour set on `g`: the line as pixel art draws it, never a stroke.
 */
export function pixelLine(g: Ctx, a: Px, b: Px, w: number): void {
  const [ax, ay, bx, by] = [Math.round(a.x), Math.round(a.y), Math.round(b.x), Math.round(b.y)];
  const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
  const back = Math.floor(w / 2);
  for (let k = 0; k <= steps; k++) {
    const t = steps === 0 ? 0 : k / steps;
    g.fillRect(Math.round(ax + (bx - ax) * t) - back, Math.round(ay + (by - ay) * t) - back, w, w);
  }
}

/** A site's colours: its fence, and what its land is tinted with (0 for nothing), packed. */
export interface Fenced {
  readonly fence: number;
  readonly tint: number;
}

/**
 * A site far out as a picture at `s` of the screen's pixels a tile (under one): a pixel for each
 * `1 / s` tiles, lit where the tile at the pixel's middle is the site's, its edge (a pixel of it beside
 * one that is not) its fence, the rest its tint. `x`, `y`: where its corner lies on the country's grid
 * of pixels at that scale.
 */
export function sitePicture(
  p: Parcel,
  outline: Outline,
  s: number,
  look: Fenced,
): { canvas: HTMLCanvasElement; x: number; y: number } {
  const [x0, y0] = [Math.floor(p.x * s), Math.floor(p.y * s)];
  const [w, h] = [Math.max(1, Math.ceil((p.x + p.w) * s) - x0), Math.max(1, Math.ceil((p.y + p.h) * s) - y0)];
  const inside = new Uint8Array((w + 2) * (h + 2));
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [lx, ly] = [Math.floor((x0 + i + 0.5) / s) - p.x, Math.floor((y0 + j + 0.5) / s) - p.y];
      inside[(j + 1) * (w + 2) + i + 1] = outline.has(lx, ly) ? 1 : 0;
    }
  const { c, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  const px = new Uint32Array(img.data.buffer);
  const at = (i: number, j: number): number => inside[(j + 1) * (w + 2) + i + 1] ?? 0;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (at(i, j) === 0) continue;
      const rim = at(i - 1, j) === 0 || at(i + 1, j) === 0 || at(i, j - 1) === 0 || at(i, j + 1) === 0;
      px[j * w + i] = rim ? look.fence : look.tint;
    }
  g.putImageData(img, 0, 0);
  return { canvas: c, x: x0, y: y0 };
}

/** The small pictures, a letter a pixel: `k` ink, `w` cream, `y` gold, `r` clay, `R` dark clay, `B` dark bark, `p` paper, `.` nothing. */
const SPRITES = {
  /** A town's hall on its square: a roof of clay, lit windows and a door. */
  hall: [
    "....kkk....",
    "...kRrRk...",
    "..kRrrrRk..",
    ".kRrrrrrRk.",
    "kRRRRRRRRRk",
    ".kpppppppk.",
    ".kpypBpypk.",
    ".kpypBpypk.",
    ".kppBBBppk.",
    ".kkkkkkkkk.",
  ],
  /** A town far out, and the capital. */
  town: ["kkkkk", "kwwwk", "kwrwk", "kwwwk", "kkkkk"],
  capital: ["kkkkkkk", "kwwwwwk", "kwyyywk", "kwyrywk", "kwyyywk", "kwwwwwk", "kkkkkkk"],
} as const;
const LETTERS: Readonly<Record<string, string>> = {
  k: INK,
  w: CREAM,
  y: GOLD[1],
  r: CLAY[2],
  R: CLAY[1],
  B: BARK[1],
  p: PAPER[1],
  g: GREEN[3],
  v: SKY[2],
  s: STONE[2],
};
export type Sprite = keyof typeof SPRITES;

/** Sprites drawn once, by name and size. */
const sprites = new Map<string, HTMLCanvasElement>();

/** A small picture, `px` of the screen's pixels to each of its own. */
export function sprite(name: Sprite, px: number): HTMLCanvasElement {
  const key = `${name}|${px}`;
  let c = sprites.get(key);
  if (c === undefined) {
    const rows = SPRITES[name];
    const w = Math.max(...rows.map((r) => r.length));
    const made = makeCanvas(w * px, rows.length * px);
    rows.forEach((row, j) =>
      row.split("").forEach((ch, i) => {
        const colour = LETTERS[ch];
        if (colour === undefined) return;
        made.g.fillStyle = colour;
        made.g.fillRect(i * px, j * px, px, px);
      }),
    );
    c = made.c;
    sprites.set(key, c);
  }
  return c;
}

/** Draws a small picture with its middle at a pixel (whole). */
export function drawSprite(g: Ctx, name: Sprite, px: number, at: Px): void {
  const c = sprite(name, px);
  g.drawImage(c, Math.round(at.x - c.width / 2), Math.round(at.y - c.height / 2));
}
