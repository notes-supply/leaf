/** The same furniture works along either wall. Draw in floor pixels with
 * (0,0) at the middle of the front feet, matching the rest of the catalogue. */
import { BARK, CREAM, EARTH, GOLD, GREEN, INK, PAPER, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash } from "@sequoia-leaf/kit/util.ts";

import { CLAY, IRON, LILAC, TEAL } from "../art/pal.ts";

const cherry = BARK[1],
  honey = BARK[3],
  pine = BARK[4],
  linen = PAPER[1];

function post(g: Ctx, x: number, y: number) {
  R(g, x - 2, y, 5, -y, INK);
  R(g, x - 1, y + 1, 3, -y - 3, cherry);
  R(g, x - 1, y + 1, 1, -y - 4, honey);
  R(g, x - 1, y + 1, 3, 2, pine);
}

function pillow(g: Ctx, x: number, y: number, w: number, h: number) {
  R(g, x + 1, y + 1, w, h, BARK[1]);
  R(g, x, y, w, h, EARTH[2]);
  R(g, x + 1, y, w - 2, h - 2, linen);
  R(g, x + 2, y, w - 4, 2, CREAM);
  R(g, x, y + 1, 1, 2, PAPER[0]);
  R(g, x + w - 2, y + h - 4, 2, 1, PAPER[0]);
}

export function bed(g: Ctx, w: number, h: number, tucked: boolean) {
  const x = -w / 2,
    y = -h - 4,
    end = w / 2 - 2,
    side = w > h;
  R(g, x, y - 4, w, h + 6, INK);
  R(g, x + 2, y - 3, w - 4, h + 1, cherry);
  R(g, x + 1, y - 2, w - 2, 3, honey);
  R(g, x + 2, y + 2, w - 4, h - 7, PAPER[0]);
  if (side) pillow(g, x + 4, y + 5, 9, h - 14);
  else for (const i of [x + 4, 17 + x]) pillow(g, i, y + 3, 11, 7);
  const a = side ? x + (tucked ? 22 : 14) : x + 2,
    b = side ? y + 3 : y + (tucked ? 21 : 11);
  // A patchwork quilt from what was to hand: pieces of several sizes, a few repeated, one darned.
  const scraps = [CLAY[0], WATER[1], CLAY[1], PAPER[0], GREEN[1], SKY[2], EARTH[1]] as const;
  for (let j = b, r = 0; j < -9; r++) {
    const tall = Math.min(4 + Math.floor(hash(r, 1, w) * 3), -9 - j);
    for (let i = a, n = 0; i < end; n++) {
      const wide = Math.min(4 + Math.floor(hash(n, r, w + 1) * 5), end - i);
      const v = hash(r, n, w + 2);
      R(g, i, j, wide, tall, scraps[Math.floor(v * scraps.length)] ?? cherry);
      R(g, i, j, wide, 1, INK + "33");
      R(g, i, j, 1, tall, INK + "33");
      if (v > 0.93 && wide > 3)
        for (let k = 0; k < wide - 2; k += 2) R(g, i + 1 + k, j + 1 + (k % 4 ? 1 : 0), 1, 1, linen);
      i += wide;
    }
    j += tall;
  }
  if (side) R(g, a, b, 3, -9 - b, linen);
  else R(g, a, b, w - 4, 3, linen);
  R(g, x + 2, -12, w - 4, 3, CLAY[0] + "77");
  R(g, x, -10, w, 3, INK);
  R(g, x + 2, -9, w - 4, 5, cherry);
  R(g, x + 1, -9, w - 2, 2, honey);
  for (const z of [x + 1, end]) post(g, z, side && z < 0 ? y - 6 : -12);
  for (const i of [-4, 0, 4]) R(g, i - 1, -6, 2, 1, GOLD[1]);
}

export function bunks(g: Ctx, w: number, h: number, curtains: boolean) {
  const x = -w / 2,
    side = h > w,
    top = -h - 18;
  R(g, x, top + 2, w, -top - 5, INK);
  const depth = side ? 28 : 10;
  for (const y of [-depth - 4, top + 2]) {
    R(g, x + 2, y, w - 4, depth, IRON[3]);
    R(g, x + 2, y, w - 4, 2, TEAL);
    if (side) pillow(g, x + 3, y, 10, 6);
    else pillow(g, x + 3, y + 1, 10, 6);
    R(g, x + (side ? 3 : 16), y + depth - 2, w - (side ? 6 : 19), 1, linen);
    R(g, x, y + depth, w, 4, INK);
    R(g, x + 1, y + depth, w - 2, 2, honey);
    if (curtains || !side) {
      const n = curtains ? w - 4 : 7;
      R(g, x + 2, y, n, depth, SKY[0]);
      // The curtain hangs in folds of uneven width, bunched toward the head.
      R(g, x + 2, y, n, depth - 1, CLAY[0]);
      for (let j = 2, k = 0; j < n; k++) {
        const fold = 2 + Math.floor(hash(k, y, n) * 3) + (j > n / 2 ? 1 : 0);
        R(g, x + j, y, 1, depth - 2, CLAY[1]);
        R(g, x + j + fold - 1, y, 1, depth - 1, BARK[0]);
        j += fold;
      }
      R(g, x + 2, y + depth - 3, n, 1, BARK[1]);
    }
  }
  for (const a of [x + 1, -x - 2]) post(g, a, top);
  const ladder = -x - 8;
  R(g, ladder - 4, -23, 10, 22, INK + "93");
  for (let i = -21; i < -2; i += 5) R(g, ladder - 3, i, 8, 2, pine);
  for (const a of [ladder - 3, ladder + 4]) R(g, a, -23, 2, 22, honey);
}

export function cabinet(g: Ctx, w: number, h: number, tall: boolean, open: boolean) {
  const x = 1 - w / 2,
    y = -h - (tall ? 17 : open ? 12 : 5),
    n = w - 2;
  for (const u of [x + 2, -x - 3]) post(g, u, -6);
  R(g, x, y + 2, n, -y - 4, INK);
  R(g, x + 2, y + 1, n - 4, -y - 5, cherry);
  for (let i = x + 3, k = 0; i < -x - 3; k++) {
    R(g, i, y + 1, 1, -y - 6, BARK[2]);
    i += 3 + Math.floor(hash(k, w, h) * 3);
  }
  for (const z of [y + 1, -6]) {
    R(g, x - 1, z, n + 2, 4, INK);
    R(g, x, z + 1, n, 2, honey);
    R(g, x + 1, z + 1, n - 2, 1, pine);
  }
  if (tall) {
    for (const a of [x + 2, 1]) {
      R(g, a, y + 6, -x - 3, -y - 14, BARK[0]);
      R(g, a + 1, y + 7, -x - 5, -y - 16, CLAY[1]);
      R(g, a + 1, y + 8, 1, -y - 19, honey);
    }
    for (const a of [-3, 2]) R(g, a, -16, 2, 3, GOLD[1]);
    R(g, x - 2, y, n + 4, 3, INK);
    R(g, x - 1, y + 1, n + 2, 1, pine);
  } else {
    R(g, x, y + 6, n, -15 - y, open ? SKY[0] : BARK[4]);
    if (open) {
      for (const [i, c] of [CLAY[1], TEAL, SKY[6]].entries()) {
        const a = x + Math.floor(n / 4) * (i + 1);
        ell(g, a, -15, 3, 3, c);
        R(g, a - 1, -17, 2, 1, CREAM);
      }
    }
    R(g, x, -14, n, 3, INK);
    R(g, x + 1, -13, n - 2, 1, honey);
    for (const a of [x + 2, -x - 4]) {
      R(g, a, open ? -14 : y + 1, 2, open ? 9 : -y - 6, IRON[2]);
      R(g, a, -11, 2, 2, GOLD[1]);
    }
    R(g, -3, -14, 6, 6, INK);
    R(g, -2, -13, 4, 4, GOLD[1]);
    R(g, -1, -12, 2, 1, cherry);
  }
}

export function worktop(g: Ctx, w: number, h: number, low = false) {
  const x = 1 - w / 2,
    base = low ? -4 : -9,
    y = base - h + 3;
  for (const z of [x + 2, -x - 3]) post(g, z, base - 3);
  R(g, x - 1, y - 1, w, h, INK);
  R(g, x, y, w - 2, h - 2, cherry);
  for (let j = y; j < base; j += 6) {
    R(g, x, j, w - 2, Math.min(5, base - j), honey);
    R(g, x, j, w - 2, 1, pine);
    R(g, x + 3, j + 2, w - 7, 1, CLAY[0] + "4a");
  }
  R(g, x, base, w - 2, 1, GOLD[0]);
  for (const a of [x + 1, -x - 3]) R(g, a, base + 1, 2, 1, GOLD[0]);
}

function loaf(g: Ctx, x: number, y: number) {
  ell(g, x, y, 6, 4, cherry);
  ell(g, x, y - 1, 6, 3, GOLD[0]);
  for (const i of [-4, -1, 2]) {
    R(g, x + i, y - 3, 2, 2, linen);
    R(g, x + i - 1, y - 2, 2, 1, linen);
  }
}

export function supper(g: Ctx, w: number, h: number, on: boolean, counter: boolean) {
  worktop(g, w, h);
  const y = -Math.floor(h / 2) - 7;
  if (counter) {
    const a = w > h ? -6 : 0;
    R(g, a - 7, y - 5, 14, 10, BARK[2]);
    R(g, a - 7, y - 6, 14, 10, linen);
    loaf(g, a, y - 1);
    const u = w > h ? 9 : 0,
      v = w > h ? y : y + 9;
    for (const i of [-2, 1]) {
      ell(g, u + i, v, 3, 3, CLAY[0]);
      ell(g, u + i, v - 1, 2, 2, CLAY[1]);
      R(g, u + i - 2, v - 4, 3, 2, GREEN[3]);
      R(g, u + i - 1, v - 2, 1, 1, CREAM);
    }
    return;
  }
  R(g, -5, -h - 6, 10, h - 1, PAPER[0]);
  R(g, -4, -h - 6, 8, h - 1, CLAY[1]);
  for (let j = -h - 5; j < -9; j += 4) R(g, -1, j, 2, 1, linen);
  if (!on) return;
  for (const x of [6 - w / 2, w / 2 - 6])
    for (const z of [-h, -14]) {
      ell(g, x, z, 5, 4, cherry);
      ell(g, x, z - 1, 5, 4, GOLD[3]);
      ell(g, x, z - 1, 3, 2, TEAL);
      R(g, x - 2, z - 3, 3, 1, CREAM);
      R(g, x + 5, z - 3, 1, 6, SKY[6]);
    }
  loaf(g, 0, y);
}

export function range(g: Ctx, w: number, h: number, on: boolean) {
  const x = -w / 2,
    y = -h - 8;
  R(g, x, y, w, -y - 1, INK);
  R(g, x + 1, y + 1, w - 2, -y - 4, LILAC[0]);
  R(g, x + 1, y + 2, w - 2, 3, IRON[4]);
  R(g, x + 2, y + 6, w - 4, -y - 20, IRON[3]);
  for (const a of [x + 2, -x - 4]) {
    R(g, a, -14, 2, 9, BARK[4]);
    R(g, a, -14, 2, 1, GOLD[1]);
  }
  R(g, -5, -11, 10, 7, INK);
  for (let j = -3; j <= 3; j += 2) R(g, j, -9, 1, 4, on ? GOLD[1] : CLAY[0]);
  R(g, x, -15, w, 2, honey);
  ell(g, 0, -20, 7, 6, INK);
  ell(g, 0, -21, 6, 4, CLAY[0]);
  R(g, -6, -22, 2, 3, BARK[4]);
  ell(g, 0, -23, 7, 3, INK);
  ell(g, 0, -23, 5, 2, on ? GOLD[0] : EARTH[0]);
  if (on) for (const a of [-3, 1, 3]) R(g, a, -24, 2, 1, a === 1 ? GREEN[4] : GOLD[2]);
}
