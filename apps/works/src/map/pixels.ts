/**
 * A map's marks as pixel art: lines a whole number of pixels wide stepped a pixel at a time (never a
 * stroke), a site far out as a picture of its own tiles with its fence a pixel wide, and small pictures
 * drawn from a few rows of letters (a town's hall on its square, the marks a map puts on places), each
 * pixel a whole number of the screen's. Nothing is smoothed.
 */
import { BARK, CREAM, GOLD, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Outline, Parcel } from "@sequoia-leaf/land";

import { CLAY } from "../art/pal.ts";
import { cssOf, dusk } from "./looks.ts";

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

/** Where a site's picture far out lies on the country's grid of pixels at `s` (`sitePicture`): its corner, and its size. */
export function siteBox(p: Parcel, s: number): { x: number; y: number; w: number; h: number } {
  const [x, y] = [Math.floor(p.x * s), Math.floor(p.y * s)];
  return { x, y, w: Math.max(1, Math.ceil((p.x + p.w) * s) - x), h: Math.max(1, Math.ceil((p.y + p.h) * s) - y) };
}

/** A box of pixels of the country's grid at a scale. */
interface Px4 {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/**
 * A site far out as its picture has it (`sitePicture`), only what lies in a box of the country's grid of
 * pixels at `s` (`from`): written into `out`, a picture of the box `ow` pixels a row; nothing written
 * where the site is not. Whether a pixel is the site's is looked at only within the box and as far round
 * it as its fence (`rim`) looks, so a tile of the map costs what it shows of a site.
 */
export function sitePixels(
  p: Parcel,
  outline: Outline,
  s: number,
  look: Fenced,
  rim: number,
  from: Px4,
  out: Uint32Array,
  ow: number,
): void {
  const b = siteBox(p, s);
  const [i0, j0, i1, j1] = [
    Math.max(0, from.x0 - b.x),
    Math.max(0, from.y0 - b.y),
    Math.min(b.w, from.x1 - b.x),
    Math.min(b.h, from.y1 - b.y),
  ];
  if (i0 >= i1 || j0 >= j1) return;
  // The site's own pixels the box's need looked at: its own, and its fence's depth round it, within its picture.
  const [e0, f0, e1, f1] = [
    Math.max(0, i0 - rim),
    Math.max(0, j0 - rim),
    Math.min(b.w, i1 + rim),
    Math.min(b.h, j1 + rim),
  ];
  const ew = e1 - e0;
  const inside = new Uint8Array(ew * (f1 - f0));
  for (let j = f0; j < f1; j++) {
    const ly = Math.floor((b.y + j + 0.5) / s) - p.y;
    for (let i = e0; i < e1; i++)
      inside[(j - f0) * ew + i - e0] = outline.has(Math.floor((b.x + i + 0.5) / s) - p.x, ly) ? 1 : 0;
  }
  // Past what was looked at is past the site's picture: not the site's.
  const at = (i: number, j: number): number =>
    i < e0 || j < f0 || i >= e1 || j >= f1 ? 0 : (inside[(j - f0) * ew + i - e0] ?? 0);
  for (let j = j0; j < j1; j++)
    for (let i = i0; i < i1; i++)
      if (at(i, j) !== 0)
        out[(b.y + j - from.y0) * ow + b.x + i - from.x0] = edged(at, i, j, rim) ? look.fence : look.tint;
}

/**
 * A site far out as a picture at `s` of the screen's pixels a tile (under one): a pixel for each
 * `1 / s` tiles, lit where the tile at the pixel's middle is the site's, its edge (a pixel of it beside
 * one that is not, `rim` pixels deep) its fence, the rest its tint. `x`, `y`: where its corner lies on the country's grid
 * of pixels at that scale.
 */
export function sitePicture(
  p: Parcel,
  outline: Outline,
  s: number,
  look: Fenced,
  rim = 1,
): { canvas: HTMLCanvasElement; x: number; y: number } {
  const b = siteBox(p, s);
  const { c, g } = makeCanvas(b.w, b.h);
  const img = g.createImageData(b.w, b.h);
  sitePixels(
    p,
    outline,
    s,
    look,
    rim,
    { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h },
    new Uint32Array(img.data.buffer),
    b.w,
  );
  g.putImageData(img, 0, 0);
  return { canvas: c, x: b.x, y: b.y };
}

/** Whether a pixel of a site's picture is within `rim` pixels of its edge (a pixel beside one that is not the site's). */
function edged(at: (i: number, j: number) => number, i: number, j: number, rim: number): boolean {
  for (let d = 1; d <= rim; d++)
    if (at(i - d, j) === 0 || at(i + d, j) === 0 || at(i, j - d) === 0 || at(i, j + d) === 0) return true;
  return false;
}

/** How much of lamplight's warm colour shows in each of its bands, from the lamp out: the outermost a checker. */
export const GLOW = [0.24, 0.14, 0.08] as const;

/** Half a round's run at a row `y` from its middle, `radius` pixels: -1 off it. */
const runWidth = (radius: number, y: number): number =>
  Math.abs(y) > radius ? -1 : Math.floor(Math.sqrt(radius * radius - y * y));

/** How far lamplight of radius `r` reaches, in whole pixels: its round's radius as drawn. */
const glowReach = (r: number): number => Math.max(2, Math.round(r));

/**
 * Whether lamplight about `at` of radius `r` may light a pixel of a picture `w` by `h`, by the reach
 * it is drawn to (`glowReach`): drawn wherever it might, so a map drawn in pieces (`ahead.ts`'s tiles)
 * has every light the map drawn whole has.
 */
export function lit(at: Px, r: number, w: number, h: number): boolean {
  const [x, y, R] = [Math.round(at.x), Math.round(at.y), glowReach(r)];
  return x + R >= 0 && y + R >= 0 && x - R < w && y - R < h;
}

/**
 * Lamplight about a point as runs of whole pixels: a round of radius `r` pixels in three bands, each
 * `emit`ted as a run (`x` from the middle, `y`, its width, its band), the outer band a checker.
 */
export function glowRuns(r: number, emit: (x: number, y: number, w: number, band: number) => void): void {
  const R = glowReach(r);
  for (let y = -R; y <= R; y++) {
    const [a, b, c] = [runWidth(R / 3, y), runWidth((2 * R) / 3, y), runWidth(R, y)];
    if (a >= 0) emit(-a, y, 2 * a + 1, 0);
    if (b >= 0 && a < 0) emit(-b, y, 2 * b + 1, 1);
    else if (b > a) {
      emit(-b, y, b - a, 1);
      emit(a + 1, y, b - a, 1);
    }
    const inner = b >= 0 ? b : -1;
    for (let x = -c; x <= c; x++) if (Math.abs(x) > inner && (x + y) % 2 === 0) emit(x, y, 1, 2);
  }
}

/** Lamplight on a map's canvas about a pixel, `r` pixels round, warm at dusk. */
export function glow(g: Ctx, at: Px, r: number): void {
  const [x, y] = [Math.round(at.x), Math.round(at.y)];
  // Added to the dusk, as the yard's lamps light it.
  g.fillStyle = LAMPLIGHT;
  g.globalCompositeOperation = "lighter";
  glowRuns(r, (dx, dy, w, band) => {
    g.globalAlpha = GLOW[band] ?? 0;
    g.fillRect(x + dx, y + dy, w, 1);
  });
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
}

/** Lamplight's colour. */
export const LAMPLIGHT = GOLD[1];

/** The small pictures, a letter a pixel: `k` ink, `w` cream, `y` gold, `Y` dark gold, `r` clay, `R` dark clay, `S` slate, `s` stone, `B` dark bark, `b` bark, `p` paper, `v` water, `.` nothing. */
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
  /** What stands round a town's square, fully in: houses (their roofs clay, slate or thatch), a shed, a lamp, the well, the sign and crates. */
  house0: ["...kkk...", "..kRrRk..", ".kRrrrRk.", "kRRRRRRRk", ".kpppppk.", ".kpyBypk.", ".kpyBypk.", ".kkkkkkk."],
  house1: ["...kkk...", "..kSsSk..", ".kSsssSk.", "kSSSSSSSk", ".kpppppk.", ".kpyBypk.", ".kpyBypk.", ".kkkkkkk."],
  house2: ["...kkk...", "..kYyYk..", ".kYyyyYk.", "kYYYYYYYk", ".kpppppk.", ".kpyBypk.", ".kpyBypk.", ".kkkkkkk."],
  shed: ["..kkk..", ".kBbBk.", "kBBBBBk", ".kpppk.", ".kpBpk.", ".kkkkk."],
  lamp: [".y.", "kyk", ".k.", ".k.", ".k.", "kkk"],
  well: [".kkk.", "kvvvk", "ksssk", ".kkk."],
  sign: ["kkkkk", "kpppk", "kkkkk", "..k..", "..k.."],
  crates: ["kkkk", "kbbk", "kkkk"],
  /** Your home far out: a house with a gold roof. */
  home: ["...k...", "..kyk..", ".kyyyk.", "kyyyyyk", ".kwwwk.", ".kwBwk.", ".kkkkk."],
  /** The capital far out: its hall under a gold flag, houses either side. */
  capital: [
    ".....y.......",
    ".....yy......",
    ".....k.......",
    "....kRk......",
    "...kRrRk.....",
    "..kkpppkk.k..",
    ".kRkpypkRkSk.",
    "kRrRpppRrSsSk",
    "kpypkBkpypypk",
    "kpppkBkpppppk",
    "kkkkkkkkkkkkk",
  ],
  /** A town far out by its kind (`draw.ts`, `markOf`): its houses, and open fields; a wood's edge; hills; a bridge over its river; a boat in its harbour. */
  townOpen: [
    "...........",
    "...k.......",
    "..kRk..k...",
    ".kRrRkkSk..",
    "kRRRRkSsSk.",
    "kpypkkpypk.",
    "kkkkkkkkkk.",
    "kyykyykyyk.",
    "kkkkkkkkkk.",
  ],
  townWood: [
    "......kkk..",
    ".....kgggk.",
    "..k.kgngngk",
    ".kRkkgggggk",
    "kRrRkkgngk.",
    "kRRRkkkgkk.",
    "kpypk.kBk..",
    "kkkkkkkkkk.",
    "...........",
  ],
  townHills: [
    "......k....",
    ".....ktk...",
    "....ktssk..",
    "...ksssssk.",
    "..k.k..sssk",
    ".kRk.kSk.sk",
    "kRrRkSsSk.k",
    "kpypkpypkkk",
    "kkkkkkkkkk.",
  ],
  townCrossing: [
    "...k.......",
    "..kRk..k...",
    ".kRrRkkSk..",
    "kRRRRkSsSk.",
    "kpypkkpypk.",
    "kkkkkkkkkkk",
    "ksssssssssk",
    "kvkVvvvVkvk",
    ".vvvvvvvvv.",
  ],
  townHarbour: [
    "........k..",
    "...k...kwk.",
    "..kRk.kwwk.",
    ".kRrRkkwwwk",
    "kRRRRkkkkkk",
    "kpypkkbbbbk",
    "kkkkkvkkkkv",
    "vVvvvvvVvvv",
    ".vvVvvvvvV.",
  ],
} as const;
const RAW: Readonly<Record<string, string>> = {
  k: INK,
  w: CREAM,
  y: GOLD[1],
  r: CLAY[2],
  R: CLAY[1],
  B: BARK[1],
  b: BARK[2],
  S: SKY[2],
  Y: GOLD[0],
  p: PAPER[1],
  g: GREEN[3],
  n: GREEN[1],
  v: WATER[1],
  V: WATER[2],
  s: STONE[2],
  t: STONE[3],
};
/** Each letter's colour at dusk, as the map's land is. */
const LETTERS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(RAW).map(([ch, hex]) => [ch, cssOf(dusk(hex))]),
);
export type Sprite = keyof typeof SPRITES;

/** How many pixels tall a small picture is, `px` of the screen's to each of its own. */
export const spriteHeight = (name: Sprite, px: number): number => SPRITES[name].length * px;
/** How many of its own pixels wide a small picture is. */
export const spriteWidth = (name: Sprite): number => Math.max(...SPRITES[name].map((r) => r.length));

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
