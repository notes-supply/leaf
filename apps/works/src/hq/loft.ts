/** The back wall of a room, drawn as the yard draws a building: the bark
 * browns, an ink edge, one lit face. A beam carries the floor above, boards
 * run along the foot of the wall, and the face between is what the owner chose.
 * Nothing on a wall is spaced evenly or mirrored: posts, joists and worn
 * places fall where a builder would have put them. */
import { type Fixture, RAIL, type Wall } from "@sequoia-leaf/core/interiors.ts";
import { BARK, CREAM, EARTH, GOLD, GREEN, INK, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas, rng, vnoise } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glow } from "../art/glow.ts";
import { CLAY, DEEP, IRON, TEAL } from "../art/pal.ts";
import { pendant } from "./lamp.ts";
import { atlas } from "./stars.ts";

const brass = GOLD[0];

/** The view out at dusk: the yard's sky, the far hills, the near woods and somebody's lit window. */
function valley(seed: number, outside: boolean) {
  const { c, g } = makeCanvas(50, 56);
  if (!outside) {
    R(g, 0, 0, 50, 56, SKY[0]);
    for (let y = 30; y < 56; y++) if (y % 2) R(g, 0, y, 50, 1, SKY[1]);
    for (const [x, y] of [
      [9, 12],
      [31, 7],
      [40, 21],
    ] as const)
      R(g, x, y, 1, 1, CREAM);
    return c;
  }
  // Bands of the dusk ramp, each edge broken into a one-pixel dither.
  const bands = [SKY[2], SKY[3], SKY[4], SKY[5], SKY[6]] as const;
  for (let y = 0; y < 56; y++) {
    const at = Math.min(4, y / 7);
    const band = Math.floor(at);
    for (let x = 0; x < 50; x++) {
      const next = at - band > 0.7 && (x + y) % 2 === 0 ? band + 1 : band;
      R(g, x, y, 1, 1, bands[Math.min(4, next)] ?? SKY[6]);
    }
  }
  const sun = 14 + Math.floor(hash(seed, 1, 5) * 20);
  ell(g, sun, 31, 5, 5, GOLD[2]);
  ell(g, sun, 31, 3, 3, GOLD[3]);
  for (const [rise, colour, wave] of [
    [27, SKY[3], 0.12],
    [33, SKY[2], 0.21],
    [38, SKY[1], 0.33],
  ] as const) {
    for (let x = 0; x < 50; x++) {
      const y = Math.floor(rise + 5 * (vnoise(x * wave, rise, seed) - 0.5));
      R(g, x, y, 1, 56 - y, colour);
    }
  }
  // A roof among the trees, one window lit.
  const roof = 6 + Math.floor(hash(seed, 2, 5) * 30);
  R(g, roof, 37, 9, 6, SKY[0]);
  for (let i = 0; i < 4; i++) R(g, roof - 1 + i, 37 - i, 11 - i * 2, 1, SKY[0]);
  R(g, roof + 5, 39, 2, 2, GOLD[1]);
  for (let x = -2; x < 52; x += 3 + Math.floor(hash(x, 3, seed) * 3)) {
    const top = 41 + Math.floor(hash(x, 4, seed) * 6);
    for (let y = top; y < 56; y++) {
      const half = Math.min(3, Math.floor((y - top) / 2));
      R(g, x - half, y, half * 2 + 1, 1, y > 50 ? DEEP[0] : DEEP[1]);
    }
  }
  return c;
}

/** A round-headed window in a timber casing, three lights and a sill with a jar left on it. */
function windowBay(g: Ctx, x: number, seed: number, outside: boolean): void {
  const top = -64,
    foot = -10,
    r = 23;
  // The reveal is shadowed on the side away from the lamp-lit room, never both alike.
  for (const [grow, colour] of [
    [4, INK],
    [3, BARK[1]],
    [1, BARK[2]],
  ] as const) {
    ell(g, x, top + r, r + grow, r + grow, colour);
    R(g, x - r - grow, top + r, 2 * (r + grow), foot - top - r, colour);
  }
  const sky = valley(seed, outside);
  for (let y = top; y < foot; y++) {
    const dy = Math.max(0, top + r - y);
    const reach = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
    if (reach > 0) g.drawImage(sky, 25 - reach, y - top, reach * 2, 1, x - reach, y, reach * 2, 1);
  }
  R(g, x - r, top + r, 2, foot - top - r, BARK[0] + "88");
  // Glazing bars: two mullions, a transom where the arch springs, and small panes above.
  for (const a of [-8, 7]) R(g, x + a, top + 2, 2, foot - top - 2, BARK[1]);
  R(g, x - r, top + r, r * 2, 2, BARK[1]);
  R(g, x - r, foot - 16, r * 2, 1, BARK[1]);
  for (let a = 0; a < 9; a++) R(g, x - 1 - Math.floor(a * 1.4), top + 4 + a * 2, 1, 2, BARK[1]);
  for (const a of [-8, 7]) R(g, x + a, top + 2, 1, foot - top - 2, BARK[2]);
  if (outside) {
    // One pane catches the last light; its neighbour is in shadow.
    for (let i = 0; i < 6; i++) R(g, x + 10 + i, foot - 13 - i, 1, 3, CREAM + "38");
    glow(g, x, top + 30, 44, GOLD[1] + "26");
  }
  R(g, x - 2, top - 5, 5, 4, INK);
  R(g, x - 1, top - 4, 3, 2, BARK[3]);
  // The sill stands proud of the casing, worn pale where elbows rest.
  R(g, x - r - 7, foot, 2 * r + 13, 5, INK);
  R(g, x - r - 6, foot, 2 * r + 11, 3, BARK[3]);
  R(g, x - r - 6, foot, 2 * r + 11, 1, BARK[4]);
  R(g, x - 6, foot, 9, 1, PAPER[0]);
  R(g, x - r - 5, foot + 3, 2 * r + 9, 1, BARK[1]);
  const jar = x + 12 + Math.floor(hash(seed, 9, 2) * 6);
  R(g, jar - 2, foot - 6, 5, 6, INK);
  R(g, jar - 1, foot - 5, 3, 5, CLAY[1]);
  R(g, jar - 1, foot - 5, 1, 4, CLAY[3]);
  R(g, jar - 1, foot - 7, 3, 1, BARK[1]);
}

export function leaves(g: Ctx, x: number, y: number, length: number, seed: number): void {
  const random = rng(seed);
  for (let n = -2; n <= 2; n++) {
    let a = x + n * 4;
    const size = length * (random() * 0.7 + 0.3);
    for (let i = 0; i < size; i += 3) {
      a += Math.floor(random() * 3) - 1;
      const b = y + i;
      const side = i % 2 ? 1 : -1;
      R(g, a, b, 1, 4, GREEN[1]);
      R(g, a + side - 2, b, 5, 3, DEEP[2]);
      R(g, a + side - 1, b + 2, 3, 2, DEEP[2]);
      R(g, a + side - 1, b, 3, 2, i % 3 || random() < 0.6 ? GREEN[3] : GREEN[2]);
      R(g, a + side - 1, b, 2, 1, random() > 0.7 ? GOLD[2] : GREEN[4]);
    }
  }
}

/** Bindings a reader collects: sets bound alike, odd volumes, a few left lying flat. */
const BINDINGS = [
  CLAY[0],
  CLAY[1],
  WATER[0],
  WATER[1],
  GREEN[0],
  GREEN[1],
  SKY[1],
  SKY[2],
  EARTH[1],
  BARK[3],
  PAPER[0],
];

function book(g: Ctx, x: number, foot: number, w: number, h: number, colour: string, band: boolean) {
  R(g, x, foot - h, w, h, colour);
  R(g, x, foot - h, 1, h, colour === PAPER[0] ? PAPER[1] : INK + "44");
  R(g, x + w - 1, foot - h, 1, h, INK + "66");
  if (band) R(g, x + 1, foot - h + 2, Math.max(1, w - 2), 1, GOLD[0]);
}

/** Books, a jar and a pot on one shelf board. The run is read from the shelf's own seed. */
export function shelf(g: Ctx, x: number, y: number, w: number, seed: number): void {
  R(g, x, y, w, 3, INK);
  R(g, x, y, w, 1, BARK[3]);
  R(g, x + 1, y + 1, w - 2, 1, BARK[2]);
  let i = 1 + Math.floor(hash(seed, 0, 3) * 3),
    n = 0;
  while (i < w - 2) {
    const kind = hash(seed, n, 4);
    const room = w - 1 - i;
    if (kind < 0.12 && room >= 7) {
      // A stack lying flat, the top one a different set.
      const deep = 2 + Math.floor(hash(seed, n, 5) * 2);
      for (let k = 0; k < deep; k++)
        book(g, x + i + (k % 2), y - k * 2, 6, 2, BINDINGS[Math.floor(hash(seed + k, n, 6) * 11)] ?? INK, false);
      i += 8;
    } else if (kind < 0.2 && room >= 5) {
      R(g, x + i, y - 5, 4, 5, INK);
      R(g, x + i + 1, y - 4, 2, 4, hash(seed, n, 7) > 0.5 ? CLAY[1] : WATER[2]);
      R(g, x + i + 1, y - 6, 2, 1, BARK[1]);
      i += 6;
    } else if (kind < 0.27 && room >= 4) {
      i += 2 + Math.floor(hash(seed, n, 8) * 3);
    } else {
      // A set: one binding, nearly one height, a band on the spine if it is a good one.
      const colour = BINDINGS[Math.floor(hash(seed, n, 9) * 11)] ?? INK;
      const tall = 6 + Math.floor(hash(seed, n, 10) * 4);
      const band = hash(seed, n, 11) > 0.55;
      const count = 2 + Math.floor(hash(seed, n, 12) * 5);
      for (let k = 0; k < count && i < w - 3; k++) {
        const bw = hash(seed + k, n, 13) > 0.7 ? 3 : 2;
        const bh = tall - (hash(seed + k, n, 14) > 0.75 ? 1 : 0);
        book(g, x + i, y, bw, bh, colour, band);
        i += bw;
      }
      // The last of a short set leans on the next.
      if (count < 4 && i < w - 5) {
        for (let k = 0; k < tall - 1; k++) R(g, x + i + Math.floor(k / 3), y - 1 - k, 2, 1, colour);
        i += 3;
      }
      i += hash(seed, n, 15) > 0.6 ? 1 : 0;
    }
    n++;
  }
}

function stove(g: Ctx, x: number): void {
  R(g, x - 7, -78, 14, 56, INK);
  R(g, x - 5, -78, 10, 56, IRON[2]);
  R(g, x - 4, -78, 2, 56, IRON[4]);
  for (const y of [-66, -45]) {
    R(g, x - 8, y, 16, 5, INK);
    R(g, x - 7, y, 14, 3, STONE[1]);
    R(g, x - 7, y, 14, 1, brass);
  }
  ell(g, x, -22, 16, 15, INK);
  ell(g, x, -22, 14, 13, CLAY[1]);
  ell(g, x, -21, 12, 12, BARK[1]);
  R(g, x - 16, -24, 32, 22, INK);
  R(g, x - 14, -24, 28, 19, IRON[2]);
  for (const y of [-25, -6]) R(g, x - 17, y, 34, 3, BARK[4]);
  R(g, x - 10, -21, 20, 14, INK);
  for (let i = -7; i <= 7; i++) {
    const h = 2 + (((i + 11) * 5) % 9);
    R(g, x + i, -9 - h, 1, h, CLAY[1]);
    R(g, x + i, -10 - (h >> 1), 1, (h >> 1) + 1, SKY[6]);
  }
  for (let i = -6; i <= 6; i += 4) R(g, x + i, -21, 1, 14, CLAY[0]);
  glow(g, x, -12, 34, GOLD[0] + "94");
}

/** A wall cut through, seen from above: the timber sill and the joints where one length met the next. */
export function rafter(g: Ctx, x: number, top: number, h: number): void {
  R(g, x - 6, top, 12, h, INK);
  R(g, x - 5, top, 10, h, BARK[1]);
  R(g, x - 4, top, 1, h, BARK[2]);
  R(g, x + 2, top, 2, h, BARK[0]);
  let y = top + 10 + Math.floor(hash(x, top, 61) * 30);
  while (y < top + h - 10) {
    R(g, x - 5, y, 10, 1, INK);
    R(g, x - 5, y + 1, 10, 1, BARK[2]);
    // An iron strap ties the two lengths, a bolt through each.
    R(g, x - 6, y - 4, 12, 10, INK);
    R(g, x - 5, y - 3, 10, 8, IRON[2]);
    R(g, x - 5, y - 3, 10, 1, IRON[3]);
    for (const b of [-3, 2]) {
      R(g, x + b, y - 1 + (b > 0 ? 3 : 0), 2, 2, IRON[0]);
      R(g, x + b, y - 1 + (b > 0 ? 3 : 0), 1, 1, IRON[4]);
    }
    y += 46 + Math.floor(hash(x, y, 62) * 60);
  }
}

export function pump(g: Ctx, x: number, y: number, broken: boolean) {
  ell(g, x, y + 7, 15, 6, IRON[2]);
  ell(g, x, y + 6, 13, 5, GOLD[0]);
  ell(g, x, y + 5, 12, 4, IRON[3]);
  ell(g, x, y + 5, 9, 3, WATER[3]);
  R(g, x - 4, y - 15, 9, 20, INK);
  R(g, x - 2, y - 14, 6, 18, GREEN[1]);
  R(g, x - 2, y - 14, 2, 18, TEAL);
  for (const v of [-15, -10, 0]) {
    R(g, x - 5, y + v, 11, 4, INK);
    R(g, x - 4, y + v + 1, 9, 2, GOLD[0]);
    R(g, x - 4, y + v, 9, 1, GOLD[1]);
  }
  R(g, x - 10, y - 9, 8, 4, INK);
  R(g, x - 10, y - 8, 8, 2, GOLD[0]);
  R(g, x - 10, y - 7, 3, 4, GOLD[0]);
  for (let i = 0; i < 10; i++) {
    const dx = broken ? -2 : 4;
    R(g, x + i + dx, y + (broken ? -i + 6 : -17 + Math.floor(i / 2)), 2, 3, INK);
    R(g, x + i + dx, y + (broken ? -i + 6 : -17 + Math.floor(i / 2)), 1, 1, broken ? SKY[5] : GOLD[1]);
  }
  if (broken) {
    for (let i = 0; i < 3; i++) R(g, x - 9 + i * 4, y + 9 + i, 3, 1, WATER[3]);
  }
}

/** String lights pinned at two nails of different heights, the bulbs where the string was bought with them. */
function garland(g: Ctx, mid: number, width: number) {
  const left = -76,
    right = -71;
  let next = -width + 3;
  for (let u = -width; u <= width; u++) {
    const t = (u + width) / (2 * width);
    const y = Math.round(left + (right - left) * t + 11 * Math.sin(Math.PI * t) ** 1.3);
    R(g, mid + u, y, 1, 1, INK);
    if (u >= next && u < width - 2) {
      const lit = hash(u, 1, mid) > 0.12;
      R(g, mid + u - 1, y + 1, 3, 3, INK);
      R(g, mid + u, y + 1, 1, 2, lit ? GOLD[2] : BARK[2]);
      if (lit) glow(g, mid + u, y + 2, 7, GOLD[1] + "70");
      next = u + 6 + Math.floor(hash(u, 2, mid) * 5);
    }
  }
  for (const [x, y] of [
    [mid - width, left],
    [mid + width, right],
  ] as const)
    R(g, x - 1, y - 1, 2, 2, IRON[3]);
}

/** A clay pot hung from the beam on a cord, its plant spilling further down one side than the other. */
function hanging(g: Ctx, x: number, top: number, length: number, seed: number) {
  const foot = top + Math.min(26, length);
  R(g, x, top, 1, foot - top - 6, BARK[2]);
  for (const d of [-4, 4]) for (let i = 0; i < 5; i++) R(g, x + Math.round((d * i) / 5), foot - 10 + i, 1, 1, BARK[2]);
  R(g, x - 6, foot - 5, 13, 6, INK);
  R(g, x - 5, foot - 5, 11, 4, CLAY[1]);
  R(g, x - 5, foot - 5, 11, 1, CLAY[2]);
  R(g, x - 4, foot - 1, 9, 1, CLAY[0]);
  const reach = [9, 15, 5, 22, 11];
  for (const [i, long] of reach.entries()) {
    const sx = x - 5 + i * 3 + (hash(i, 1, seed) > 0.5 ? 1 : 0);
    const run = Math.round(long * (0.6 + 0.6 * hash(i, 2, seed)));
    for (let k = 0; k < run; k += 2) {
      const lx = sx + Math.round(Math.sin(k / 4 + i) * 1.5);
      R(g, lx, foot - 6 + k, 1, 2, GREEN[0]);
      if (k % 4 === 0) {
        R(g, lx + (k % 8 ? 1 : -2), foot - 5 + k, 2, 2, GREEN[2]);
        R(g, lx + (k % 8 ? 1 : -2), foot - 5 + k, 1, 1, GREEN[3]);
      }
    }
  }
  for (let i = -6; i <= 6; i += 2) R(g, x + i, foot - 8 - (Math.abs(i) < 3 ? 2 : 0), 2, 3, i % 4 ? GREEN[2] : GREEN[1]);
}

/** Lime plaster laid by hand: broad lighter sweeps of the trowel, a hairline crack, and
 * one place low down where it has fallen away from the brick behind. */
function limewash(g: Ctx, width: number, seed: number) {
  const face = EARTH[1],
    light = EARTH[2];
  R(g, 0, -77, width, 52, face);
  // Trowel strokes run along the wall: short lighter sweeps, the odd darker drag.
  for (let y = -76; y < -27; y += 2)
    for (let x = 0; x < width; x++) {
      const v = vnoise(x / 19, y / 4, seed);
      if (v > 0.7 && hash(x, y, seed) > 0.25) R(g, x, y, 1, 1, light);
      else if (v < 0.12 && hash(x, y, seed + 1) > 0.5) R(g, x, y + 1, 1, 1, EARTH[0]);
    }
  if (width < 64) return;
  const fall = 12 + Math.floor(hash(seed, width, 71) * (width - 40));
  for (const [dx, dy, w] of [
    [2, -34, 9],
    [0, -32, 14],
    [1, -30, 16],
    [4, -28, 11],
  ] as const) {
    R(g, fall + dx, dy, w, 2, CLAY[0]);
    for (let b = (dy % 4 === 0 ? 0 : 3) + dx; b < dx + w; b += 6) R(g, fall + b, dy, 1, 2, BARK[0]);
    R(g, fall + dx, dy, w, 1, CLAY[1]);
  }
  R(g, fall - 1, -35, 1, 9, EARTH[0]);
  const crack = width - 20 - Math.floor(hash(seed, 2, 72) * (width / 3));
  let cx = crack;
  for (let y = -76; y < -58; y++) {
    R(g, cx, y, 1, 1, EARTH[0]);
    if (hash(cx, y, seed) > 0.62) cx += hash(y, cx, seed) > 0.5 ? 1 : -1;
  }
}

/** Painted boards, each a slightly different width, the paint gone thin at hand height. */
function boarded(g: Ctx, width: number, seed: number) {
  const base = GREEN[0],
    face = GREEN[1],
    light = GREEN[2];
  R(g, 0, -77, width, 52, base);
  let x = 0,
    n = 0;
  while (x < width) {
    const w = 6 + Math.floor(hash(n, 1, seed) * 4);
    R(g, x + 1, -77, w - 1, 52, face);
    R(g, x + 1, -77, 1, 52, light);
    for (let y = -74; y < -26; y++)
      if (vnoise((x + 3) / 3, y / 9, seed + n) > 0.78) R(g, x + 2 + ((y + n) % (w - 3)), y, 1, 1, base);
    if (hash(n, 2, seed) > 0.8) R(g, x + 2, -44 + Math.floor(hash(n, 3, seed) * 10), w - 3, 6, BARK[2]);
    x += w;
    n++;
  }
}

/** The posts of the frame stand where the builder needed them, never on a grid. */
function posts(g: Ctx, width: number, seed: number) {
  let x = 34 + Math.floor(hash(seed, 1, 81) * 60);
  while (x < width - 34) {
    R(g, x - 1, -77, 7, 52, INK);
    R(g, x, -77, 5, 52, BARK[1]);
    R(g, x, -77, 1, 52, BARK[2]);
    R(g, x + 4, -77, 1, 52, BARK[0]);
    for (const y of [-70, -36 - Math.floor(hash(x, 2, seed) * 8)]) R(g, x + 2, y, 1, 1, BARK[3]);
    x += 80 + Math.floor(hash(x, 3, seed) * 90);
  }
}

/** Lower boards, nailed up one at a time: widths differ, and the odd one is newer. */
function wainscot(g: Ctx, width: number, seed: number) {
  R(g, 0, -25, width, 21, BARK[0]);
  let x = 0,
    n = 0;
  while (x < width) {
    const w = 5 + Math.floor(hash(n, 4, seed) * 4);
    const newer = hash(n, 5, seed) > 0.9;
    R(g, x + 1, -24, w - 1, 19, newer ? BARK[3] : BARK[2]);
    R(g, x + 1, -24, 1, 19, newer ? BARK[4] : BARK[3]);
    R(g, x + w - 1, -24, 1, 19, BARK[1]);
    for (const y of [-22, -8]) if (hash(n, y, seed) > 0.25) R(g, x + 2 + (n % 2), y, 1, 1, BARK[0]);
    x += w;
    n++;
  }
  R(g, 0, -27, width, 3, INK);
  R(g, 0, -27, width, 1, BARK[3]);
  R(g, 0, -26, width, 1, BARK[2]);
  R(g, 0, -6, width, 6, INK);
  R(g, 0, -5, width, 4, BARK[1]);
  R(g, 0, -5, width, 1, BARK[2]);
}

/** Panelling to the beam, boards of a few widths with the grain running up them, knots where they fell. */
function panelled(g: Ctx, width: number, seed: number) {
  R(g, 0, -77, width, 77, BARK[0]);
  let x = 0,
    n = 0;
  while (x < width) {
    const w = 7 + Math.floor(hash(n, 1, seed) * 6);
    const face = hash(n, 2, seed) > 0.8 ? BARK[2] : BARK[1];
    R(g, x + 1, -77, w - 1, 77, face);
    R(g, x + 1, -77, 1, 77, face === BARK[2] ? BARK[3] : BARK[2]);
    for (let q = 0; q < 2; q++) {
      const lane = x + 2 + Math.floor(hash(n, q + 3, seed) * (w - 3));
      const from = -76 + Math.floor(hash(q, n, seed) * 40);
      for (let y = from; y < from + 18 + Math.floor(hash(n, q, seed + 1) * 20); y++)
        R(g, lane + (vnoise(n, y / 9, seed) > 0.6 ? 1 : 0), y, 1, 1, BARK[0]);
    }
    if (hash(n, 5, seed) > 0.85) {
      const ky = -60 + Math.floor(hash(n, 6, seed) * 40);
      R(g, x + 2, ky, 3, 2, BARK[0]);
      R(g, x + 3, ky, 1, 1, BARK[3]);
    }
    x += w;
    n++;
  }
  R(g, 0, -42, width, 2, INK);
  R(g, 0, -42, width, 1, BARK[3]);
  skirting(g, width);
}

/** Brick laid course by course: lengths vary, a header now and then, a few spalled faces, soot near the beam. */
function brickwork(g: Ctx, width: number, seed: number) {
  R(g, 0, -77, width, 77, BARK[0]);
  for (let r = 0, y = -77; y < 0; r++, y += 6) {
    let x = -Math.floor(hash(r, 0, seed) * 12);
    while (x < width) {
      const long = hash(x, r, seed + 1) > 0.86 ? 6 : 11 + Math.floor(hash(r, x, seed + 2) * 5);
      const v = hash(x, r, seed + 3);
      const face = v > 0.9 ? BARK[2] : v > 0.55 ? CLAY[0] : v > 0.2 ? BARK[3] : CLAY[1];
      R(g, x + 1, y + 1, long - 1, 5, face);
      R(g, x + 1, y + 1, long - 1, 1, face === CLAY[1] ? CLAY[2] : face === BARK[2] ? BARK[3] : CLAY[1]);
      if (v < 0.06) R(g, x + 3, y + 3, Math.min(4, long - 4), 2, BARK[1]);
      x += long;
    }
  }
  for (let y = -77; y < -55; y++)
    for (let x = 0; x < width; x++)
      if (vnoise(x / 23, y / 6, seed) > 0.55 + (y + 77) / 40) R(g, x, y, 1, 1, SKY[0] + "66");
  skirting(g, width);
}

/** Glazed tiles set by hand: rows not quite true, crazing on a few, three replaced in a paler glaze. */
function tiled(g: Ctx, width: number, seed: number) {
  R(g, 0, -77, width, 77, IRON[3]);
  for (let r = 0, y = -77; y < -8; r++, y += 9) {
    const shift = r % 2 ? 0 : Math.floor(hash(r, 1, seed) * 2);
    for (let x = shift - 9; x < width; x += 9) {
      const v = hash(x, r, seed);
      const face = v > 0.95 ? WATER[3] : v > 0.4 ? TEAL : STONE[3];
      R(g, x + 1, y + 1, 8, 8, face);
      R(g, x + 1, y + 1, 8, 1, face === TEAL ? WATER[3] : PAPER[2]);
      R(g, x + 8, y + 2, 1, 7, IRON[4]);
      if (v < 0.07) {
        for (let k = 0; k < 5; k++) R(g, x + 2 + k, y + 3 + ((k * 3) % 4), 1, 1, IRON[4]);
      }
    }
  }
  // A band of darker tiles at the foot, where the mop reaches.
  R(g, 0, -10, width, 4, IRON[2]);
  R(g, 0, -10, width, 1, IRON[4]);
  skirting(g, width);
}

/** Paper hung in strips, each a little off the last; sprigs printed by hand, some faded where the sun reached. */
function papered(g: Ctx, width: number, seed: number) {
  R(g, 0, -77, width, 52, SKY[1]);
  let x = 0,
    n = 0;
  while (x < width) {
    const w = 22 + Math.floor(hash(n, 1, seed) * 5);
    R(g, x + 1, -77, w - 1, 52, SKY[1]);
    R(g, x, -77, 1, 52, SKY[0]);
    const drop = Math.floor(hash(n, 2, seed) * 8);
    for (let y = -74 + drop, k = 0; y < -30; y += 13 + Math.floor(hash(n, k, seed + 3) * 4), k++) {
      for (const [dx, lean] of [
        [4 + (k % 3), 0],
        [13 + ((k + n) % 4), 1],
      ] as const) {
        if (x + dx + 3 >= width) continue;
        const faded = hash(n, k + dx, seed + 4) > 0.8;
        const leaf = faded ? SKY[2] : GREEN[1];
        R(g, x + dx + lean, y, 1, 5, faded ? SKY[2] : BARK[2]);
        R(g, x + dx - 1, y + 1, 1, 2, leaf);
        R(g, x + dx + 1 + lean, y + 2, 2, 1, leaf);
        R(g, x + dx + lean, y - 1, 2, 2, faded ? SKY[3] : CLAY[1]);
      }
    }
    x += w;
    n++;
  }
  // One strip has lifted at the top seam.
  const lift = 20 + Math.floor(hash(seed, 7, 2) * Math.max(1, width - 50));
  for (let i = 0; i < 5; i++) R(g, lift + i, -77, 5 - i, 1, PAPER[0]);
}

function skirting(g: Ctx, width: number) {
  R(g, 0, -6, width, 6, INK);
  R(g, 0, -5, width, 4, BARK[1]);
  R(g, 0, -5, width, 1, BARK[2]);
}

const plaster = {
  timber: BARK[0],
  sage: GREEN[0],
  tile: IRON[3],
  brick: BARK[0],
  paper: SKY[0],
  plaster: EARTH[0],
  glass: IRON[2],
  atlas: SKY[0],
} as const;

function panels(g: Ctx, width: number, wall: Wall, seed: number) {
  R(g, -8, -84, width + 16, 84, plaster[wall]);
  if (wall === "plaster") limewash(g, width, seed);
  else if (wall === "sage") boarded(g, width, seed);
  else if (wall === "timber") panelled(g, width, seed);
  else if (wall === "brick") brickwork(g, width, seed);
  else if (wall === "tile") tiled(g, width, seed);
  else if (wall === "paper") papered(g, width, seed);
  if (wall === "plaster") posts(g, width, seed);
  // The lamp is below the beam, so the top of the wall falls into shadow.
  const shade = g.createLinearGradient(0, -78, 0, -26);
  shade.addColorStop(0, SKY[0] + "b0");
  shade.addColorStop(0.45, SKY[0] + "38");
  shade.addColorStop(1, SKY[0] + "00");
  g.fillStyle = shade;
  g.fillRect(0, -78, width, 52);
  for (const [x, w] of [
    [0, 10],
    [width - 6, 6],
  ] as const) {
    R(g, x, -78, w, 78, SKY[0] + "40");
    R(g, x, -78, Math.ceil(w / 2), 78, SKY[0] + "30");
  }
  if (wall === "plaster" || wall === "sage" || wall === "paper" || wall === "atlas") wainscot(g, width, seed);
}

function library(g: Ctx, x: number, n: number, seed: number) {
  R(g, x, -72, n, 70, INK);
  R(g, x + 1, -71, n - 2, 68, BARK[0]);
  for (let k = 0; k < n - 6; k += 7) R(g, x + 3 + k, -71, 1, 68, SKY[0]);
  const boards = [-56, -41, -26, -10];
  for (const [j, y] of boards.entries()) shelf(g, x + 3, y, n - 6, seed * 7 + j);
  for (const dx of [0, n - 4]) {
    R(g, x + dx, -72, 4, 70, INK);
    R(g, x + dx + 1, -72, 2, 70, BARK[2]);
    R(g, x + dx + 1, -72, 1, 70, BARK[3]);
  }
  R(g, x - 2, -76, n + 4, 5, INK);
  R(g, x - 1, -75, n + 2, 3, BARK[2]);
  R(g, x - 1, -75, n + 2, 1, BARK[4]);
  R(g, x + 2, -3, n - 4, 3, INK);
}

/** A close look at the clue keeps the hidden room out of the catalogue. */
export function looseBook(g: Ctx, mid: number, foot: number) {
  g.save();
  g.translate(mid, foot);
  library(g, -43, 86, 17);
  R(g, -40, -70, 80, 66, SKY[0] + "63");
  glow(g, 4, -33, 32, SKY[6] + "69");
  for (let i = 0; i < 16; i++) {
    const x = Math.floor(i / 4);
    R(g, x, -39 + i, 8, 2, INK);
    R(g, x + 1, -39 + i, 6, 1, CLAY[1]);
    R(g, x + 2, -39 + i, 2, 1, i === 2 || i === 12 ? CREAM : SKY[5]);
  }
  for (const [x, y] of [
    [-5, -31],
    [14, -42],
    [0, -49],
    [17, -27],
  ] as const) {
    R(g, x - 1, y, 3, 1, GOLD[1]);
    R(g, x, y - 1, 1, 3, CREAM);
  }
  g.restore();
}

export function fixture(g: Ctx, kind: Fixture, mid: number, seed: number, rise: number, outside: boolean) {
  const width = RAIL[kind].w * TILE;
  switch (kind) {
    case "window":
      return windowBay(g, mid, seed, outside);
    case "shelves":
      return library(g, mid - width / 2, width, seed);
    case "hearth":
      return stove(g, mid);
    case "ivy":
      return hanging(g, mid, -rise + 9, rise - 20, seed);
    case "pendant":
      return pendant(g, mid, -Math.floor(rise * 0.42));
    case "garland":
      g.save();
      g.translate(0, 88 - rise);
      garland(g, mid, width / 2);
      g.restore();
      return;
    case "basin":
      return pump(g, mid, -15, false);
  }
}

/** The beam that carries the floor above, with the ends of its joists showing where they were cut. */
function beam(g: Ctx, width: number, seed: number) {
  R(g, -9, -88, width + 18, 12, INK);
  R(g, -8, -87, width + 16, 9, BARK[1]);
  R(g, -8, -87, width + 16, 1, BARK[2]);
  R(g, -8, -79, width + 16, 1, BARK[0]);
  for (let x = 4; x < width - 8;) {
    const k = 6 + Math.floor(hash(x, 5, seed) * 3);
    R(g, x, -86, k, 7, INK);
    R(g, x + 1, -85, k - 2, 5, BARK[2]);
    R(g, x + 2, -84, k - 4, 3, BARK[3]);
    R(g, x + 3, -83, 1, 1, BARK[1]);
    x += k + 26 + Math.floor(hash(x, 6, seed) * 30);
  }
  R(g, -8, -77, width + 16, 2, INK + "88");
}

export function loft(g: Ctx, width: number, wall: Wall, seed: number) {
  panels(g, width, wall, seed);
  if (wall === "atlas") atlas(g, width, seed);
  beam(g, width, seed);
}
