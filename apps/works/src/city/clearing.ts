import type { Beast } from "@sequoia-leaf/core/field.ts";
import { type Clearing, rim } from "@sequoia-leaf/country/city/range.ts";
import { BARK, CORAL, CREAM, GOLD, GREEN, INK, PAPER, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, outlineInPlace, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";

import { drawFern } from "../art/nature.ts";
import type { Sprite } from "../art/pal.ts";
import { stitch } from "./fauna.ts";

const tints = {
  burr: [GOLD[0], GOLD[2], "#98674422"],
  moth: ["#c08294", PAPER[2], "#70527b26"],
  hart: ["#d67548", GOLD[2], "#97543327"],
  bell: [WATER[2], WATER[3], "#284c5645"],
} as const;
const tau = Math.PI * 2;
const finds = new Map<Beast, Sprite>();
/** The thing that flies into your pack is the thing the maker asks to see. */
export function specimen(b: Beast): Sprite {
  const cached = finds.get(b);
  if (cached) return cached;
  const { c, g } = makeCanvas(20, 20);
  if (b === "burr") {
    ell(g, 10, 12, 7, 5, BARK[2]);
    for (let i = 0; i < 5; i++) {
      const x = 4 + i * 3,
        y = 4 + Math.abs(i - 2) * 2;
      R(g, x - 1, y, 3, 7, GREEN[1]);
      R(g, x, y, 2, 5, GREEN[3]);
      R(g, x, y - 1, 1, 3, GOLD[1]);
      R(g, x - 1, y + 3, 2, 1, GREEN[4]);
    }
    R(g, 6, 14, 7, 1, BARK[4]);
    R(g, 8, 7, 3, 2, CREAM);
  } else if (b === "moth") {
    R(g, 6, 5, 8, 11, SKY[2]);
    for (const y of [3, 14]) {
      R(g, 4, y, 12, 3, GOLD[0]);
      R(g, 5, y, 9, 1, GOLD[2]);
    }
    for (let i = 0; i < 3; i++) stitch(g, 5, 8 + i * 3, 14, 6 + i * 3, i === 1 ? CREAM : SKY[4], 2);
    R(g, 14, 10, 2, 5, CORAL);
    R(g, 15, 14, 3, 1, CORAL);
  } else if (b === "hart") {
    for (const [x, y, a, z] of [
      [4, 15, 14, 9],
      [13, 10, 16, 3],
      [8, 12, 8, 4],
      [12, 10, 12, 5],
    ] as const) {
      stitch(g, x, y, a, z, "#984535", 3);
      stitch(g, x, y - 1, a, z - 1, CORAL, 2);
      R(g, a, z - 1, 1, 3, GOLD[2]);
    }
    R(g, 4, 13, 3, 4, GOLD[0]);
    R(g, 4, 13, 2, 2, CREAM);
  } else {
    ell(g, 10, 10, 7, 7, WATER[1]);
    ell(g, 10, 10, 6, 6, WATER[3]);
    ell(g, 10, 10, 5, 5, GOLD[0]);
    ell(g, 10, 9, 3, 3, GOLD[2]);
    R(g, 9, 7, 2, 4, CREAM);
    R(g, 4, 10, 3, 2, SKY[4]);
    R(g, 14, 7, 2, 2, CREAM);
    R(g, 8, 15, 4, 2, GOLD[1]);
  }
  outlineInPlace(c, g, INK);
  const s = { c, ax: 10, ay: 10 };
  finds.set(b, s);
  return s;
}

/** Clumps at the rim leave the entrance and the warning line clear. */
function fringe(g: Ctx, b: Beast, x: number, y: number, n: number) {
  const [flower, pollen] = tints[b];
  ell(g, x, y, 14, 5, "#201a284a");
  ell(g, x, y - 2, 10, 6, "#29302765");
  for (let i = 0; i < 4; i++) {
    const px = x - 9 + i * 5,
      py = y + (i % 2) * 2;
    const h = 7 + ((n * 31 + i * 5) % 9);
    drawFern(g, px, py, h, [GREEN[0], GREEN[1], GREEN[3]], n + i);
    const top = py - h;
    if (b === "moth") {
      stitch(g, px, py, px + 2, top - 5, GREEN[3]);
      R(g, px + 1, top - 4, 3, 7, "#754564");
      R(g, px + 1, top - 4, 2, 4, flower);
      R(g, px + 1, top - 5, 1, 1, pollen);
    } else if (b === "bell") {
      const w = 4 + (i % 3);
      R(g, px, top, w, h, "#3d3740");
      R(g, px, top, w - 1, h - 2, "#605355");
      R(g, px, top, w - 1, 2, "#958570");
      R(g, px + 1, top + 3, 1, h - 6, flower);
    } else if (b === "burr") {
      ell(g, px, top + 2, 5, 4, GREEN[0]);
      ell(g, px - 1, top + 1, 4, 3, GREEN[2]);
      R(g, px - 3, top, 3, 1, GREEN[4]);
      R(g, px + 1, top, 2, 3, n % 2 ? CORAL : GOLD[0]);
      R(g, px + 1, top, 1, 1, pollen);
    } else {
      stitch(g, px, py, px - 2, top, "#9d5736");
      for (let j = 0; j < 3; j++) R(g, px - 3 + (j % 2) * 3, top + j * 3, 3, 2, j ? flower : GOLD[1]);
    }
  }
}
export function trackMark(g: Ctx, beast: Beast, x: number, y: number, light: string) {
  g.save();
  g.translate(x, y);
  if (beast === "burr") {
    ell(g, 0, 2, 3, 2, light);
    R(g, -4, -2, 2, 2, light);
    R(g, -1, -4, 2, 3, light);
    R(g, 2, -2, 2, 2, light);
  } else if (beast === "moth") {
    R(g, -1, -3, 2, 7, light);
    for (const i of [-5, 2]) {
      R(g, i, -4, 3, 4, light);
      R(g, i, 1, 3, 2, light);
    }
  } else if (beast === "hart") {
    for (const s of [-1, 1]) {
      g.save();
      g.scale(s, 1);
      stitch(g, 0, 1, 3, -2, light, 2);
      R(g, 4, -5, 1, 4, light);
      R(g, 1, -4, 1, 4, light);
      g.restore();
    }
    R(g, -1, 1, 2, 4, light);
  } else {
    R(g, -3, -3, 6, 6, light);
    R(g, -1, -5, 2, 2, light);
    R(g, -4, 2, 8, 1, light);
    R(g, -1, 4, 2, 1, light);
  }
  g.restore();
}
export function trailSign(p: Clearing): Sprite {
  const { c, g } = makeCanvas(44, 40);
  const gold = p.danger ? CORAL : GOLD[1];
  ell(g, 22, 36, 13, 3, "#1b102963");
  R(g, 19, 3, 6, 34, INK);
  R(g, 20, 4, 4, 32, BARK[2]);
  R(g, 20, 4, 1, 31, BARK[4]);
  for (const x of [6, 17]) {
    R(g, x, 11, 21, 15, INK);
    R(g, x + 1, 12, 19, 12, BARK[2]);
  }
  R(g, 7, 13, 30, 1, BARK[4]);
  R(g, 7, 19, 30, 1, BARK[1]);
  R(g, 9, 16, 2, 2, PAPER[0]);
  R(g, 33, 16, 2, 2, PAPER[0]);
  R(g, 13, 8, 18, 19, INK);
  R(g, 14, 9, 16, 17, gold);
  R(g, 15, 10, 14, 15, p.danger ? "#632535" : "#31433a");
  trackMark(g, p.beast, 22, 17, CREAM);
  R(g, 17, 2, 10, 7, INK);
  R(g, 18, 3, 8, 5, BARK[3]);
  R(g, 20, 2, 4, 6, gold);
  R(g, 21, 3, 2, 3, CREAM);
  R(g, 18, 30, 8, 2, BARK[1]);
  R(g, 18, 29, 8, 1, BARK[4]);
  if (p.danger) {
    stitch(g, 28, 28, 34, 34, PAPER[2], 2);
    stitch(g, 28, 34, 34, 28, PAPER[2], 2);
    R(g, 30, 29, 4, 5, CORAL);
  }
  drawFern(g, 11, 37, 8, [GREEN[1], GREEN[2], GREEN[3]], 33);
  return { c, ax: 22, ay: 36 };
}
export function marker(red: boolean, frame: number): Sprite {
  const { c, g } = makeCanvas(28, 37);
  ell(g, 10, 33, 8, 2, "#21102466");
  R(g, 7, 3, 4, 31, INK);
  R(g, 8, 3, 2, 30, BARK[3]);
  R(g, 8, 4, 1, 24, BARK[4]);
  R(g, 7, 2, 4, 3, BARK[2]);
  R(g, 8, 1, 2, 2, GOLD[1]);
  for (let i = 0; i < 14; i++) {
    const y = 7 + Math.round((Math.sin((frame + i) * 0.58) * i) / 10);
    const h = 10 - (i > 9 ? 2 : 0) - (i > 12 ? 2 : 0);
    R(g, 11 + i, y, 1, h + 1, INK);
    R(g, 11 + i, y, 1, h - 1, red ? "#973743" : "#32604b");
    R(g, 11 + i, y, 1, 1, red ? CORAL : GREEN[3]);
  }
  if (red) {
    stitch(g, 13, 9, 18, 14, PAPER[2]);
    stitch(g, 13, 14, 18, 9, PAPER[2]);
    R(g, 7, 20, 4, 3, CORAL);
    R(g, 7, 24, 4, 2, CORAL);
  } else {
    R(g, 14, 10, 4, 4, PAPER[1]);
    R(g, 15, 9, 2, 6, GOLD[1]);
  }
  return { c, ax: 9, ay: 33 };
}

/** A thin trail of disturbed ground, tracks, clumps of cover and the remains
 * of a nest. The surrounding grass, trees and slope still show through. */
export function litter(p: Clearing): Sprite {
  const r = Math.ceil(p.radius * 1.16) + 56;
  const { c, g } = makeCanvas(2 * r, 2 * r);
  const random = rng(731 + p.id * 941);
  const [flower, pollen, stain] = tints[p.beast];
  // The sign stands on the old approach. Let the worn centre fade into
  // the nest, leaving the flag line and combat cues above it.
  const approach = Math.atan2(p.post.y - p.y, p.post.x - p.x);
  const length = Math.hypot(p.post.x - p.x, p.post.y - p.y);
  const path = rng(327 + p.id * 283);
  for (let d = 0; d < 72; d++) {
    const bend = 5 * Math.sin(d / 14) + 1.5 * (path() - 0.5);
    const x = r + Math.round((length - d) * Math.cos(approach) - bend * Math.sin(approach));
    const y = r + Math.round((length - d) * Math.sin(approach) + bend * Math.cos(approach));
    const width = Math.ceil((5 + path() * 4) * Math.min(1, (72 - d) / 26));
    ell(g, x, y, width, width, "#af855314");
    if (path() < 0.4) R(g, x + Math.floor((path() - 0.5) * 10), y, 2, 1, "#ecd09e59");
    if (d % 8 === 0) {
      const step = d % 16 ? 2 : -2;
      ell(g, x - Math.round(step * Math.sin(approach)), y + Math.round(step * Math.cos(approach)), 2, 2, "#38232d47");
    }
  }
  const steps = Math.ceil((tau * p.radius) / 7);
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * tau;
    if (Math.sin(a * 5 + p.id) + Math.cos(a * 7 - 1) + random() * 1.1 < 1.38) continue;
    const d = rim(p, a) + 14 + random() * 11;
    const x = Math.round(d * Math.cos(a)),
      y = Math.round(d * Math.sin(a));
    if (Math.hypot(p.x + x - p.post.x, p.y + y - p.post.y) > 51) fringe(g, p.beast, r + x, r + y, i);
  }
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * tau;
    const d = rim(p, a);
    const x = r + Math.round(d * Math.cos(a)),
      y = r + Math.round(d * Math.sin(a));
    ell(g, x, y, 6, 4, p.danger ? "#bc493448" : "#e4b7702b");
    ell(g, x + 1, y + 1, 3, 2, "#1b172544");
    R(g, x - 1, y, 3, 1, p.danger ? "#d26856" : "#e3c28f88");
    if (i % 3 === 0) drawFern(g, x, y + 3, 4 + Math.floor(random() * 6), [GREEN[1], GREEN[2], GREEN[3]], i);
  }
  for (let i = 0; i < p.radius * 1.5; i++) {
    const a = tau * random(),
      d = rim(p, a) * Math.sqrt(random());
    const x = r + Math.round(Math.cos(a) * d),
      y = r + Math.round(Math.sin(a) * d);
    const size = 4 + Math.floor(random() * 16);
    ell(g, x, y, size, Math.ceil(size * 0.52), random() < 0.45 ? stain : "#27312821");
    if (random() < 0.46) {
      R(g, x, y, 3, 1, "#e3b46b48");
      R(g, x + 2, y - 2, 2, 2, "#3d242d65");
    }
    if (i % 5 === 0) {
      const h = 4 + Math.floor(random() * 6);
      drawFern(g, x, y, h, [GREEN[0], GREEN[2], GREEN[3]], i * 7);
      R(g, x - 3, y - h + 1, 3, 2, flower);
      R(g, x - 2, y - h + 1, 1, 1, pollen);
    }
  }
  // An old resting place at the heart of the clearing. Each beast leaves its own trace.
  for (let i = 0; i < 86; i++) {
    const a = random() * tau;
    const d = 9 + random() * 27;
    const x = r + Math.round(Math.cos(a) * d * 1.4),
      y = r + Math.round(Math.sin(a) * d * 0.72);
    if (p.beast === "bell") {
      ell(g, x, y, 5, 3, "#30232a65");
      R(g, x - 3, y - 3, 6, 3, "#515456");
      R(g, x - 2, y - 3, 4, 1, "#857769");
      if (i % 6 === 0) R(g, x, y - 2, 1, 3, flower);
    } else if (p.beast === "hart") {
      ell(g, x, y, 7, 4, "#9f593523");
      R(g, x, y, 3, 1, i % 4 ? "#a35d3b88" : "#d4864880");
    } else if (p.beast === "moth") {
      ell(g, x, y, 6, 3, "#35355326");
      if (i % 4 === 0) R(g, x, y - 1, 2, 1, i % 3 ? SKY[4] : GOLD[2]);
    } else {
      ell(g, x, y, 4, 2, "#3b272f40");
      stitch(g, x, y, x + Math.round(Math.sin(a) * 6), y + Math.round(Math.cos(a) * 4), i % 4 ? BARK[3] : PAPER[0]);
    }
  }
  return { c, ax: r, ay: r };
}
