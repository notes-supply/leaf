/** A section through the mill. The brass rail is the exact edge of the usable floor.
 * The windows, frame and their shadows are baked once per floor size and age. */
import type { Land } from "@sequoia-leaf/factory";
import { BARK, CREAM, GOLD, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./belts.ts";
import { CLAY, IRON, LILAC, STEEL, TEAL } from "./pal.ts";

export const SCANTLING = 36;
export const BEYOND_WALL = "#221f2a";
export const millBounds = (land: Land) => ({ x: -12, y: -24, w: land.w * TILE + 24, h: land.h * TILE + 32 });

function light(g: Ctx, x: number, y: number, r: number, colour: string): void {
  const fall = g.createRadialGradient(x, y, 0, x, y, r);
  fall.addColorStop(0, colour);
  fall.addColorStop(1, "rgba(255,209,139,0)");
  g.fillStyle = fall;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Short panes over a deep sill. Bars in the windows interrupt the light on the floor. */
function windowBay(g: Ctx, x: number, w: number): void {
  const end = x + w;
  R(g, x - 2, -30, w + 4, 20, IRON[0]);
  R(g, x - 1, -31, w + 2, 1, BARK[3]);
  R(g, x, -29, w, 17, "#bb8d63");
  R(g, x, -28, w, 13, "#ffdd9c");
  R(g, x, -28, w, 6, "#fff0bd");
  for (let i = x + 1; i < end; i += 6) {
    R(g, i, -20, 1, 7, "#ffefb0");
    R(g, i + 1, -28, 1, 6, "#fff7da");
    R(g, i + 4, -29, 1, 17, IRON[1]);
  }
  R(g, x, -22, w, 1, IRON[1]);
  R(g, x - 2, -12, w + 4, 2, BARK[2]);
  R(g, x - 2, -12, w + 4, 1, "#e9b875");
  R(g, x - 1, -10, w + 2, 2, IRON[0]);
  for (let d = 0; d < 76; d++) {
    g.globalAlpha = 0.16 * (1 - d / 76);
    const start = x + Math.floor(d * 0.52);
    R(g, start, d + 1, w, 1, "#ffdf95");
    if (d >= 7 && d <= 9) continue;
    for (let i = 0; i < w - 1; i += 6) R(g, start + i, d + 1, 4, 1, "#fff1c4");
  }
  g.globalAlpha = 1;
  light(g, x + (w >> 1), -20, 34, "rgba(255,196,98,0.27)");
}

function pillar(g: Ctx, x: number, metal: readonly string[], accent: string): void {
  R(g, x - 4, -35, 8, 35, IRON[0]);
  R(g, x - 3, -34, 6, 32, metal[1] ?? IRON[1]);
  R(g, x - 2, -34, 1, 28, metal[2] ?? IRON[2]);
  for (const z of [-35, -28, -8]) {
    R(g, x - 4, z, 8, 5, IRON[0]);
    R(g, x - 4, z, 8, 1, metal[2] ?? IRON[2]);
    for (const a of [-3, 2]) R(g, x + a, z + 2, 1, 1, metal[1] ?? IRON[1]);
  }
  R(g, x - 2, -15, 4, 4, IRON[0]);
  R(g, x - 1, -14, 2, 1, accent);
}

function rail(g: Ctx, x: number, y: number, span: number, side: number, accent: string): void {
  g.save();
  g.translate(x, y);
  g.rotate((side * Math.PI) / 2);
  R(g, -16, -16, span + 32, 16, IRON[0]);
  R(g, -16, -14, span + 32, 9, IRON[2]);
  R(g, -16, -14, span + 32, 1, IRON[4]);
  for (let i = -16; i < span + 16; i += 16) {
    R(g, i, -13, 1, 10, IRON[1]);
    R(g, i + 2, -12, 1, 1, IRON[4]);
    R(g, i + 13, -7, 1, 1, IRON[4]);
    if (i > 0 && i < span - 16 && i % 64 === 32) for (let j = 0; j < 4; j++) R(g, i + 4 + j * 2, -11, 1, 5, IRON[1]);
  }
  R(g, 0, -4, span, 2, BARK[2]);
  R(g, 0, -4, span, 1, accent);
  R(g, 0, -1, span, 1, INK);
  for (let i = 0; i < span; i += 32) R(g, i + 15, -4, 2, 2, IRON[1]);
  g.restore();
}

function made(land: Land, age: number): HTMLCanvasElement {
  const w = (land.w - 2) * TILE,
    h = (land.h - 2) * TILE;
  const edge = SCANTLING + TILE;
  const { c, g } = makeCanvas(w + 2 * edge, h + 2 * edge);
  const metal = age === 0 ? BARK : age === 1 ? IRON : STEEL;
  const accent = age === 0 ? GOLD[0] : age === 1 ? LILAC[3] : TEAL;
  g.translate(edge, edge);

  // The cut corners of the masonry and its cast shadow.
  R(g, -19, -36, w + 38, h + 60, INK);
  R(g, -22, -33, w + 44, h + 54, INK);
  R(g, -19, -32, w + 38, h + 51, IRON[1]);
  R(g, -18, -34, w + 36, 33, "#493640");
  for (let y = -32; y < -2; y += 4)
    for (let x = -16 + (y % 8 === 0 ? 5 : 0); x < w + 10; x += 10) {
      const noise = hash(x, y, 132);
      R(g, x, y, 9, 3, noise < 0.29 ? "#634447" : noise < 0.73 ? "#785349" : "#815949");
    }
  for (const y of [-36, -34, -6]) {
    R(g, -17, y, w + 34, 3, IRON[0]);
    R(g, -17, y, w + 34, 1, metal[2]);
  }
  // Two-tile slabs. The centres stay quiet so that a single ingot is legible.
  R(g, 0, 0, w, h, "#64565a");
  for (let y = 0; y < h; y += 32)
    for (let x = 0; x < w; x += 32) {
      const n = hash(x, y, 44);
      R(g, x + 1, y + 1, 31, 31, n < 0.25 ? "#89776c" : n < 0.63 ? "#8b796e" : "#8d7b70");
      R(g, x + 1, y + 1, 31, 1, "#9d8978");
      R(g, x + 1, y + 2, 1, 30, "#948071");
      R(g, x + 1, y + 31, 31, 1, "#7e6c65");
      for (const a of [3, 29])
        for (const b of [3, 29]) {
          R(g, x + a, y + b, 1, 1, "#705f5a");
          R(g, x + a, y + b + 1, 1, 1, "#9d887a");
        }
      for (let i = 0; i < 6; i++)
        R(
          g,
          x + 3 + Math.floor(hash(x, i, y) * 24),
          y + 4 + Math.floor(hash(i, y, x) * 23),
          1 + (i % 3),
          1,
          i % 2 ? "#857468" : "#907f70",
        );
      for (const a of [0, 16]) for (const b of [0, 16]) if (a + b) R(g, x + a, y + b, 1, 1, "#675d59");
    }
  rail(g, w, 0, h, 1, accent);
  rail(g, w, h, w, 2, accent);
  rail(g, 0, h, h, 3, accent);
  R(g, 0, -3, w, 2, BARK[2]);
  R(g, 0, -3, w, 1, accent);
  R(g, 0, -1, w, 1, INK);
  for (let d = 0; d < 10; d++) {
    g.globalAlpha = 0.31 * (1 - d / 10);
    R(g, 0, d, w, 1, IRON[0]);
    if (d < 6) {
      R(g, d, 0, 1, h, IRON[0]);
      R(g, w - d - 1, 0, 1, h, IRON[0]);
    }
  }
  g.globalAlpha = 1;
  // A pair of narrow windows in each bay, a girder between bays.
  const bays = Math.round(w / 80);
  const span = w / bays;
  for (let n = 0; n < bays; n++) {
    const x = Math.floor(span * (n + 0.5));
    const win = 6 * Math.max(2, Math.floor((span / 2 - 14) / 6));
    windowBay(g, x - win - 3, win);
    windowBay(g, x + 3, win);
  }
  for (let n = 0; n <= bays; n++) pillar(g, Math.round(n * span), metal, accent);
  // Enamelled bus bar down each wall. A small caged light every few bays.
  for (const x of [-19, w + 16]) {
    R(g, x, -31, 3, h + 46, IRON[0]);
    R(g, x + 1, -30, 1, h + 44, CLAY[1]);
    for (let y = -9; y < h + 16; y += 24) R(g, x, y, 3, 2, IRON[4]);
    for (let y = 0; y <= h; y += 96) {
      const a = x < 0 ? -10 : w + 10;
      R(g, a - 4, y - 4, 9, 9, IRON[0]);
      R(g, a - 3, y - 3, 7, 7, IRON[3]);
      R(g, a - 2, y - 2, 5, 5, GOLD[0]);
      R(g, a - 1, y - 2, 3, 4, CREAM);
      R(g, a - 3, y, 7, 1, BARK[1]);
      light(g, a, y, 29, "rgba(255,185,69,0.32)");
    }
  }
  R(g, -17, h + 16, w + 34, 3, IRON[1]);
  R(g, -17, h + 16, w + 34, 1, metal[2]);
  // The socket from which pylons draw. It is paint and never takes a building tile.
  const [dx, dy] = land.depot;
  const sx = (dx - 1) * TILE + 8,
    sy = (dy - 1) * TILE + 8;
  R(g, sx - 6, sy - 6, 12, 12, "#695956");
  R(g, sx - 5, sy - 5, 10, 10, "#786661");
  for (let i = 0; i < 4; i++) {
    R(g, sx - Math.floor(i / 2), sy - 4 + i, 3, 1, PAPER[0]);
    R(g, sx - Math.floor(i / 2), sy + i, 2, 1, GOLD[1]);
  }
  return c;
}

const floors = new WeakMap<Land, Map<number, HTMLCanvasElement>>();
export function millFloor(land: Land, tier: number): HTMLCanvasElement {
  const age = tier >= 9 ? 2 : tier >= 7 ? 1 : 0;
  let sizes = floors.get(land);
  if (!sizes) floors.set(land, (sizes = new Map()));
  const kept = sizes.get(age);
  if (kept) return kept;
  const picture = made(land, age);
  sizes.set(age, picture);
  return picture;
}
