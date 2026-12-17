/** Field guide and country share the same small, jointed figures. The feet are
 * the origin, even for the moth. The shadow therefore stays on the grass. */
import { type Beast, quarry } from "@sequoia-leaf/core/field.ts";
import { BARK, CORAL, CREAM, GOLD, GREEN, INK, LEAF, PAPER, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, outlineInPlace, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import type { Sprite } from "../art/pal.ts";

const cocoa = "#492937",
  copper = "#ba6841",
  plum = "#743e59",
  spruce = "#28534b",
  brass = "#ba7942";
const wave = (n: number) => Math.sin((Math.PI * n) / 4);
export function stitch(g: Ctx, x: number, y: number, u: number, v: number, shade: string, size = 1) {
  const n = Math.max(Math.abs(x - u), Math.abs(y - v), 1);
  for (let i = 0; i <= n; i++)
    R(g, Math.round(x + ((u - x) * i) / n), Math.round(y + ((v - y) * i) / n), size, size, shade);
}
function paw(g: Ctx, x: number, y: number, far: boolean) {
  R(g, x, -6 + y, 4, 5, far ? cocoa : BARK[2]);
  R(g, x, -2 + y, 5, 2, INK);
  R(g, x + 3, -2 + y, 2, 1, far ? BARK[3] : PAPER[0]);
}
function burr(g: Ctx, n: number, run: boolean, charge: boolean) {
  const feet = run || charge ? Math.round(wave(n) * 2) : 0;
  paw(g, -8 + feet, -Math.abs(feet), true);
  paw(g, 4 - feet, -1, true);
  paw(g, -11 - feet, -1, false);
  paw(g, 5 + feet, -Math.abs(feet), false);
  g.translate(0, charge ? 2 : run ? -Math.abs(feet) : n < 4 ? 0 : -1);
  stitch(g, -10, -10, -16, -13, cocoa, 2);
  R(g, -17, -15 + (n === 5 ? 1 : 0), 3, 3, copper);
  ell(g, -1, -10, 13, 7, cocoa);
  ell(g, -2, -12, 12, 7, BARK[3]);
  R(g, -8, -7, 15, 2, BARK[2]);
  // The armour is a tangle of burrs. They stand on end as it paws the ground.
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 4; i++) {
      const x = -10 + i * 5 + (j % 2) * 2,
        y = -17 + j * 4 + Math.floor(Math.abs(x + 1) * 0.23);
      const h = charge ? 7 + (i % 2) : 4;
      for (let k = 0; k < h; k++) {
        const w = Math.min(5, k + 1);
        R(g, x + Math.floor(k / 3) - 2, y - h + k, w, 1, k < 2 ? GOLD[2] : k === 2 ? GOLD[0] : BARK[4]);
      }
      R(g, x - 2, y - 1, 5, 3, cocoa);
      R(g, x - 1, y - 2, 4, 3, j === 2 ? GREEN[1] : GREEN[2]);
      R(g, x - 1, y - 2, 3, 1, j === 2 ? GREEN[3] : GREEN[4]);
      if (i === 2) R(g, x, y - 3, 1, 1, LEAF);
    }
  }
  g.translate(charge ? 2 : 0, charge ? 3 : n === 6 ? 1 : 0);
  R(g, 12, -16, 3, 5, BARK[1]);
  ell(g, 10, -10, 6, 6, BARK[1]);
  R(g, 6, -14, 8, 7, BARK[3]);
  R(g, 6, -13, 4, 4, copper);
  stitch(g, 5, -12, 3, -17, cocoa, 3);
  R(g, 5, -15, 2, 2, CORAL);
  R(g, 11, -11, 3, 2, INK);
  R(g, 12, -11, 1, 1, charge ? CORAL : CREAM);
  R(g, 11, -7, 8, 4, cocoa);
  R(g, 12, -8, 7, 3, "#d68666");
  R(g, 15, -7, 1, 2, BARK[1]);
  R(g, 18, -7, 1, 2, BARK[1]);
  R(g, 8, -7, 3, 3, PAPER[0]);
  R(g, 8, -9, 2, 4, CREAM);
  R(g, 7, -10, 1, 2, CREAM);
}

function moth(g: Ctx, n: number, run: boolean, charge: boolean) {
  const spread = charge ? 8 + Math.round(wave(n) * 2) : 15 + Math.round(wave(n) * 5);
  g.translate(0, Math.round(wave(n + 2) * (run ? 3 : 2)) - 19);
  for (const sign of [-1, 1]) {
    g.save();
    g.scale(sign, 1);
    const w = spread - 4;
    // Two pairs of silk wings fold separately, the long tails one beat behind.
    for (let y = 0; y < 13; y++) {
      const edge = 2 + Math.round(w * Math.sin((y + 1) * 0.21));
      R(g, 2, y, edge, 1, y < 10 ? SKY[1] : cocoa);
      if (y < 9) R(g, 1, y, Math.max(1, edge - 2), 1, plum);
    }
    const tail = Math.round(spread * 0.52);
    stitch(g, tail, 8, tail + Math.round(wave(n - 1) * 3), 15, copper, 2);
    R(g, tail + Math.round(wave(n - 1) * 3), 14, 2, 3, GOLD[1]);
    ell(g, tail, 6, 2, 3, SKY[1]);
    R(g, tail - 1, 5, 2, 2, CORAL);
    for (let y = 0; y < 16; y++) {
      const side = Math.round(spread * (0.78 + 0.22 * Math.sin(y * 0.31)));
      const start = Math.max(2, Math.round((14 - y) * spread * 0.06));
      const l = Math.max(1, side - start - (y > 9 ? 2 * (y - 9) : 0));
      R(g, start, y - 13, l, 1, SKY[1]);
      if (l > 2) R(g, start, y - 13, l - 2, 1, y < 3 ? CORAL : "#ad5559");
      if (l > 5 && y > 5) R(g, start, y - 13, l - 5, 1, plum);
    }
    const eye = Math.round(spread * 0.67);
    ell(g, eye, -6, Math.max(2, Math.floor(w * 0.28)), 4, SKY[0]);
    ell(g, eye, -6, Math.max(1, Math.floor(w * 0.17)), 2, GOLD[1]);
    R(g, eye - 1, -7, 2, 2, CREAM);
    stitch(g, 1, -2, 6, -13, PAPER[0]);
    R(g, 5, -13, 2, 2, GOLD[2]);
    g.restore();
  }
  ell(g, 0, 2, 4, 7, cocoa);
  R(g, -2, -3, 4, 10, charge ? CREAM : GOLD[0]);
  R(g, -2, 1, 4, 4, GOLD[2]);
  R(g, 0, 1, 1, 3, CREAM);
  ell(g, 0, -4, 4, 3, PAPER[0]);
  R(g, -3, -5, 6, 2, INK);
  R(g, -2, -5, 1, 2, CREAM);
  R(g, 1, -5, 1, 2, CREAM);
}

function tine(g: Ctx, x: number, y: number, near: boolean) {
  const shade = near ? GOLD[0] : BARK[4];
  stitch(g, x, y, x - 5, y - 7, shade, 2);
  stitch(g, x - 5, y - 6, x - 5, y - 12, shade, 2);
  stitch(g, x - 5, y - 7, x - 10, y - 10, shade, 2);
  R(g, x - 11, y - 13, 2, 4, shade);
  R(g, x - 5, y - 14, 1, 4, near ? GOLD[2] : GOLD[0]);
  stitch(g, x - 2, y - 2, x + 2, y - 8, shade, 2);
  R(g, x + 3, y - 10, 1, 3, GOLD[2]);
  R(g, x - 11, y - 14, 1, 3, GOLD[2]);
  if (near) R(g, x - 4, y - 8, 1, 3, GOLD[2]);
}
function hart(g: Ctx, n: number, run: boolean, charge: boolean) {
  for (const far of [true, false]) {
    for (const front of [true, false]) {
      const f = run || charge ? Math.round(wave(n + (front === far ? 0 : 4)) * (run ? 5 : 2)) : 0;
      const x = (front ? 6 : -9) + (far ? 2 : 0);
      const y = -Math.max(0, Math.round(f * 0.75));
      const knee = x + (front ? 2 : -2) + Math.round(f / 2);
      const shade = far ? cocoa : "#8f4d36";
      stitch(g, x, -16, knee, -9, shade, 3);
      stitch(g, knee, -8, x + f, y - 3, shade, 2);
      R(g, x + f, y - 5, 2, 2, far ? brass : PAPER[1]);
      R(g, x + f, y - 2, 3, 2, INK);
    }
  }
  g.translate(0, charge ? 3 : run ? -Math.round(Math.abs(wave(n) * 3)) : n < 4 ? 0 : -1);
  stitch(g, -8, -14, -15, -19, PAPER[2], 3);
  ell(g, -1, -16, 12, 6, cocoa);
  ell(g, -2, -17, 11, 5, "#a25436");
  R(g, -8, -21, 14, 3, copper);
  R(g, -8, -20, 4, 1, GOLD[0]);
  for (const [x, y] of [
    [-9, -18],
    [-7, -16],
    [-6, -19],
    [-3, -17],
    [1, -19],
  ] as const)
    R(g, x, y, 2, 1, PAPER[1]);
  const x = charge ? 15 : 10,
    y = charge ? -14 : -25;
  stitch(g, 5, -19, x - 2, y, cocoa, 6);
  stitch(g, 6, -19, x - 2, y, copper, 4);
  stitch(g, 8, -14, x + 1, y + 2, PAPER[1], 3);
  tine(g, x + 4, y - 1, false);
  ell(g, x + 1, y, 5, 5, BARK[3]);
  R(g, x - 2, y - 3, 7, 5, copper);
  R(g, x + 3, y + 1, 6, 3, PAPER[1]);
  R(g, x + 7, y, 3, 3, cocoa);
  R(g, x + 3, y - 2, 2, 2, INK);
  R(g, x + 3, y - 2, 1, 1, charge ? CORAL : GOLD[2]);
  stitch(g, x, y - 2, x - 6, y - 5, BARK[3], 3);
  R(g, x - 4, y - 4, 3, 1, "#e69b79");
  tine(g, x - 1, y - 3, true);
  R(g, x - 2, y + 5, 4, 2, spruce);
  R(g, x + 1, y + 6, 2, 2, GOLD[1]);
}

function bell(g: Ctx, n: number, run: boolean, charge: boolean) {
  const step = Math.round(wave(n) * (run ? 3 : 1)),
    glow = charge ? CREAM : GOLD[1];
  for (const side of [-1, 1]) {
    g.save();
    g.scale(side, 1);
    const y = side * step,
      x = 14 + step * side;
    stitch(g, 8, -18, x, -9 + y, BARK[2], 5);
    stitch(g, x + 2, -9 + y, x + 4, -4 + Math.min(y, 0), brass, 3);
    ell(g, x + 2, -9 + y, 4, 4, INK);
    ell(g, x + 2, -9 + y, 3, 3, spruce);
    R(g, x + 1, -10 + y, 2, 2, WATER[3]);
    R(g, x + 2, -4 + Math.min(y, 0), 7, 4, cocoa);
    R(g, x + 3, -4 + Math.min(y, 0), 5, 2, brass);
    g.restore();
  }
  g.translate(0, (charge ? -3 : 0) + Math.round(wave(n * 2)));
  const swing = Math.round(wave(n) * (charge ? 6 : 2));
  stitch(g, 0, -13, swing, -6, INK, 2);
  ell(g, swing, -5, 4, 3, brass);
  R(g, swing - 2, -7, 4, 2, GOLD[2]);
  R(g, -2, -35, 4, 7, brass);
  for (const x of [-4, 4]) {
    ell(g, x, -37, 5, 4, GOLD[0]);
    ell(g, x, -37, 3, 2, INK);
  }
  ell(g, 0, -24, 11, 8, cocoa);
  R(g, -11, -24, 22, 10, cocoa);
  ell(g, 0, -25, 10, 6, "#387066");
  R(g, -10, -25, 20, 10, spruce);
  R(g, -8, -29, 14, 1, "#69a18a");
  R(g, -8, -27, 4, 8, "#39766b");
  R(g, -12, -27, 24, 2, brass);
  R(g, -9, -27, 9, 1, GOLD[2]);
  R(g, -8, -23, 16, 6, INK);
  for (const eye of [-5, 3]) {
    R(g, eye, -22, 3, 4, GOLD[0]);
    R(g, eye, -22, 2, 3, glow);
  }
  for (let j = 0; j < 4; j++) R(g, -11 - j, -16 + j, 22 + j * 2, 2, j < 2 ? spruce : brass);
  R(g, -16, -12, 32, 4, cocoa);
  R(g, -16, -12, 32, 2, GOLD[0]);
  R(g, -13, -12, 14, 1, GOLD[2]);
  for (let x = -12; x <= 12; x += 6) R(g, x, -15, 2, 2, glow);
  R(g, 0, -16, 2, 4, glow);
}

const art = { burr, moth, hart, bell };
export function animalFrame(beast: Beast, ms: number, moving: boolean, charging: boolean) {
  return Math.floor(ms / (charging ? 58 : moving || beast === "moth" ? 85 : 173));
}

/** Rehearse the tell next to the instructions. The selected animal alone
 * moves, in the same poses and at the same pace as the one on the trail. */
export function study(beast: Beast, icon: HTMLCanvasElement) {
  const g = icon.getContext("2d");
  const { wind } = quarry[beast];
  let last: HTMLCanvasElement | undefined;
  return (elapsed: number, still: boolean) => {
    if (!g) return;
    const time = still ? 0 : elapsed % (wind + 1840);
    const charging = time < wind;
    const pose = animal(beast, animalFrame(beast, time, false, charging), false, false, charging).c;
    if (pose === last) return;
    last = pose;
    g.clearRect(0, 0, icon.width, icon.height);
    g.drawImage(pose, 0, 0);
  };
}
const kept = new Map<string, Sprite>();
export function animal(beast: Beast, frame: number, left = false, run = false, charge = false): Sprite {
  const n = frame & 7;
  const key = beast + (left ? "L" : "R") + (charge ? "C" : run ? "R" : "I") + n;
  const had = kept.get(key);
  if (had) return had;
  const { c, g } = makeCanvas(64, 56);
  g.translate(32, 49);
  if (left) g.scale(-1, 1);
  art[beast](g, n, run && !charge, charge);
  outlineInPlace(c, g, INK);
  const sprite = { c, ax: 32, ay: 49 };
  kept.set(key, sprite);
  return sprite;
}
