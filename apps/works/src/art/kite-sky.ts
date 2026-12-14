/** The same landmark as the postmark, seen below a much bigger sky. */
import { CREAM, GOLD, INK, SKY } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import type { Kite } from "../country/kites.ts";
import { dye } from "./silk.ts";
import { landmark } from "./stamps.ts";

export const W = 160;
export const H = 104;

const DUSK = [
  ["#191d40", "#29315e", "#494680", "#786394", "#b57795", "#f4957a", "#ffc783"],
  ["#201939", "#36214d", "#583467", "#8c4776", "#c86078", "#f58764", "#ffcb79"],
  ["#142039", "#1a3457", "#264f72", "#36778a", "#6ca9a2", "#e6b684", "#ffe4a1"],
  ["#1e193b", "#352451", "#51417f", "#805b9b", "#bc86b3", "#f4a8a0", "#ffdfad"],
] as const;

function roofs(g: Ctx, x: number, y: number, howMany: number, r: () => number) {
  for (let i = 0; i < howMany; i++) {
    const at = x + i * 7;
    const h = y - Math.floor(r() * 5);
    R(g, at, h, 9, y - h + 4, SKY[0]);
    R(g, at + 2, h - 5, 2, 5, INK);
    for (let j = 0; j < 5; j++) {
      R(g, at - 1 + j, h - j, 11 - 2 * j, 1, INK);
      R(g, at + 8 - j, h - j, 2, 1, SKY[4]);
    }
    R(g, at + 2, h + 2, 1, 2, GOLD[1]);
    if (r() < 0.6) R(g, at + 5, h + 2, 2, 2, GOLD[2]);
  }
}

export function skyline(town: Town, kite: Kite) {
  const { c, g } = makeCanvas(W, H);
  const { thread } = dye(kite);
  const r = rng(thread);
  const sky = DUSK[thread % DUSK.length] ?? DUSK[0];
  R(g, 0, 0, W, H, sky[0]);
  for (const [i, colour] of sky.entries()) {
    if (!i) continue;
    const y = 12 + i * 11;
    R(g, 0, y, W, H - y, colour);
    for (let j = 0; j < 19; j++)
      R(g, Math.floor(r() * W), y - 1 - Math.floor(r() * 3), 2 + Math.floor(r() * 12), 1, colour);
  }
  for (let i = 0; i < 80; i++) {
    R(g, Math.floor(r() * W), Math.floor(r() * 58), 1, 1, i % 4 ? sky[3] : sky[5]);
  }
  const lights = 26 + Math.floor(r() * 11);
  for (let i = 0; i < 9; i++) {
    const x = Math.floor(r() * W);
    const y = 48 + Math.floor(r() * 30);
    R(g, x - 13, y, 27, 1, sky[4]);
    R(g, x - 8, y - 2, 18, 2, sky[4]);
    R(g, x - 6, y - 4, 8, 2, sky[4]);
    R(g, x - 5, y + 1, 16, 1, sky[6]);
  }

  const sea = town.kind === "harbour" || town.kind === "crossing";
  const high = town.kind === "hills";
  const coast = sea ? 92 : 98;
  for (let x = 0; x < W; x++) {
    const hill = Math.cos((x + town.id * 31) / 18) * (high ? 8 : 5) + Math.cos(x / 6) * 2;
    R(g, x, 80 + Math.round(hill), 1, 26, sky[3]);
    const hillock = (sea ? 90 : 87) + Math.round(Math.cos((x + 25) / 17) * 4);
    R(g, x, hillock, 1, 21, sky[2]);
    if (x % 3 || sea || town.kind === "open") continue;
    const h = Math.floor(r() * (town.kind === "wood-edge" ? 9 : 4));
    for (let i = 0; i < h; i++) R(g, x - Math.floor(i / 3), hillock - h + i, 1 + Math.floor(i / 3) * 2, 1, sky[2]);
  }
  const village = rng(town.id + 19);
  roofs(g, -3, coast - 3, sea ? 5 : 8, village);
  roofs(g, 112, coast - 3, 7, village);
  g.drawImage(landmark(town), 118, coast - 19);
  R(g, 0, coast, W, H - coast, sky[1]);
  R(g, 0, coast, W, 1, sea ? sky[4] : sky[2]);
  if (sea) {
    for (let x = 68; x <= 91; x += 16) {
      R(g, x, coast - 1, 12, 1, INK);
      R(g, x + 1, coast, 10, 1, INK);
      R(g, x + 6, coast - 12, 1, 11, SKY[0]);
      for (let j = 0; j < 5; j++) R(g, x + j + 1, coast - 2 - j * 2, 5 - j, 1 + j * 2, j === 4 ? GOLD[2] : CREAM);
    }
    for (let i = 0; i < 96; i++) {
      const x = Math.floor(r() * W);
      const y = coast + 1 + Math.floor(r() * 11);
      R(g, x, y, 1 + Math.floor(r() * 6), 1, Math.abs(x - lights) < 10 || Math.abs(x - 124) < 6 ? GOLD[1] : sky[2]);
    }
  } else {
    for (let x = 0; x < W; x++) {
      const top = 96 + Math.round(4 * Math.sin(x / 21) - r() * 2);
      R(g, x, top, 1, 10, INK);
      if (r() < 0.16) R(g, x, top - 1, 1, 1, GOLD[1]);
    }
  }
  return c;
}
