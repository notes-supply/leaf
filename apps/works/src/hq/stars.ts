/** A painted chart on the wall. The flecks on the floor are cast by a
 * running orrery, wherever its owner chose to put it. */
import { BARK, CREAM, GOLD, INK, PAPER, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, vnoise } from "@sequoia-leaf/kit/util.ts";

import { glow } from "../art/glow.ts";
import { CLAY, LILAC } from "../art/pal.ts";

const brass = GOLD[0];

function star(g: Ctx, x: number, y: number, r: number, col: string) {
  R(g, x - r, y, 2 * r + 1, 1, col);
  R(g, x, y - r, 1, 2 * r + 1, col);
  if (r > 1) R(g, x, y, 1, 1, GOLD[3]);
}

function circle(g: Ctx, x: number, y: number, r: number, col: string) {
  for (let i = 0; i < r * 8; i++) {
    const a = (i * Math.PI) / (r * 4);
    R(g, x + Math.round(r * Math.cos(a)), y + Math.round(r * Math.sin(a)), 1, 1, col);
  }
}

/** Constellations as somebody copied them from a book: a few stars each, joined by a faint painted line. */
const FIGURES = [
  [
    [0, 0],
    [7, -4],
    [15, -2],
    [21, 5],
    [18, 12],
  ],
  [
    [0, 0],
    [4, 8],
    [11, 9],
    [9, 17],
  ],
  [
    [0, 0],
    [9, 3],
    [6, 10],
    [-3, 12],
    [0, 0],
  ],
  [
    [0, 0],
    [12, -6],
    [20, -5],
  ],
] as const;

function line(g: Ctx, x0: number, y0: number, x1: number, y1: number, col: string) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i += 2)
    R(g, x0 + Math.round(((x1 - x0) * i) / n), y0 + Math.round(((y1 - y0) * i) / n), 1, 1, col);
}

/** A star chart painted over the whole wall in night blues: its figures placed where the painter had room,
 * a brass astrolabe hung off to one side, and one curtain drawn back on the other. */
export function atlas(g: Ctx, w: number, seed: number) {
  for (let y = -77; y < -4; y++) {
    const band = y < -60 ? WATER[0] : y < -38 ? LILAC[1] : SKY[1];
    R(g, 0, y, w, 1, band);
    if (y === -60 || y === -38)
      for (let x = y % 2 ? 0 : 1; x < w; x += 2) R(g, x, y, 1, 1, y === -60 ? WATER[0] : LILAC[1]);
  }
  // Faint stars in the paint, denser across the band of the sky's river.
  for (let y = -76; y < -6; y++)
    for (let x = 0; x < w; x++) {
      const river = vnoise(x / 30 + y / 50, y / 14, seed) > 0.62 ? 0.04 : 0.012;
      if (hash(x, y, seed) < river) R(g, x, y, 1, 1, hash(y, x, seed) > 0.8 ? GOLD[2] : LILAC[3]);
    }
  const side = hash(seed, 1, 2) > 0.5;
  const hub = side ? Math.floor(w * 0.68) : Math.floor(w * 0.3);
  for (const [k, figure] of FIGURES.entries()) {
    const fx = 14 + Math.floor(hash(k, 2, seed) * Math.max(1, w - 50));
    const fy = -70 + Math.floor(hash(k, 3, seed) * 34);
    if (Math.abs(fx + 8 - hub) < 34) continue;
    for (let i = 1; i < figure.length; i++) {
      const [ax, ay] = figure[i - 1] ?? [0, 0];
      const [bx, by] = figure[i] ?? [0, 0];
      line(g, fx + ax, fy + ay, fx + bx, fy + by, LILAC[2]);
    }
    for (const [i, [px, py]] of figure.entries()) star(g, fx + px, fy + py, i === 1 ? 1 : 0, i === 1 ? GOLD[2] : CREAM);
  }
  // The astrolabe on its nail: rings, a rete, and the moon cut from ivory sitting in it.
  const y = -42;
  R(g, hub, y - 34, 1, 4, BARK[2]);
  ell(g, hub, y, 25, 25, INK);
  for (const [r, c] of [
    [24, brass],
    [21, BARK[3]],
    [15, LILAC[2]],
  ] as const)
    circle(g, hub, y, r, c);
  ell(g, hub, y, 20, 20, WATER[0]);
  circle(g, hub, y, 20, brass);
  for (let i = 0; i < 40; i++) {
    const a = (i * Math.PI) / 20;
    const r = i % 5 ? 22 : 23;
    R(g, hub + Math.round(r * Math.cos(a)), y + Math.round(r * Math.sin(a)), 1, 1, i % 5 ? BARK[2] : GOLD[2]);
  }
  for (let i = -13; i <= 13; i++) R(g, hub + i, y + Math.round(i * 0.45), 1, 1, GOLD[0]);
  ell(g, hub + 4, y - 3, 8, 8, PAPER[1]);
  ell(g, hub + 7, y - 5, 7, 7, WATER[0]);
  star(g, hub + 9, y + 6, 1, GOLD[3]);
  glow(g, hub, y, 30, WATER[2] + "40");
  // One curtain, gathered back with a cord.
  const edge = side ? 0 : w - 22;
  for (let yy = -77; yy < -6; yy++) {
    const pinch = yy > -40 && yy < -32 ? 6 : Math.round(4 * Math.sin((yy + 77) / 22));
    const width = 16 - Math.max(0, pinch);
    const at = side ? edge : edge + 22 - width;
    R(g, at, yy, width, 1, CLAY[0]);
    for (let k = 3; k < width - 1; k += 5) R(g, side ? at + k : at + width - 1 - k, yy, 1, 1, BARK[1]);
    R(g, side ? at + width - 1 : at, yy, 1, 1, CLAY[1]);
  }
  R(g, side ? edge + 6 : edge + 6, -37, 10, 2, GOLD[0]);
  R(g, 0, -8, w, 4, INK);
  R(g, 0, -7, w, 1, brass);
}

/** Light through the holes in a turning drum. Only a handful of pixels
 * move. The big pool of light lives on the room's static layer. */
export function starlight(g: Ctx, x: number, y: number, t: number) {
  for (let ring = 0; ring < 3; ring++) {
    const r = 31 + ring * 21;
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * i) / 6 + t * (0.15 - 0.03 * ring) + ring * 4;
      const u = x + Math.round(r * Math.cos(angle)),
        v = y + Math.round(r * 0.68 * Math.sin(angle));
      const bright = Math.cos(angle * 3 + t * 1.5) > 0.82;
      star(g, u, v, bright ? 2 : i % 3 === 0 ? 1 : 0, bright ? GOLD[2] : ring % 2 ? WATER[3] + "d1" : GOLD[2] + "b1");
    }
  }
}
