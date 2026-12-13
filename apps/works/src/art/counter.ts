/** The little stage above the tools at each counter. Drawn only when a player turns a handle. */
import type { KeeperJob } from "@sequoia-leaf/core/keepers.ts";
import { BARK, CREAM, GOLD, GREEN, INK, LEAF, PAPER, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, ell, outlined, R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import { CLAY, LILAC, PAL } from "./pal.ts";
import { duck } from "./signs.ts";
import { printStamp } from "./stamps.ts";

const sparkle = (g: Ctx, x: number, y: number) => {
  R(g, x - 2, y, 5, 1, GOLD[1]);
  R(g, x, y - 2, 1, 5, GOLD[2]);
  R(g, x, y, 1, 1, CREAM);
};

function bench(g: Ctx, night: boolean) {
  R(g, 0, 0, 144, 48, INK);
  R(g, 1, 1, 142, 45, night ? "#242039" : "#392036");
  // Tall panels with a bead along each edge.
  for (let x = 2; x < 142; x += 14) {
    R(g, x, 2, 13, 36, night ? "#2e2a46" : "#45283d");
    R(g, x, 3, 1, 34, night ? "#343050" : "#542e41");
  }
  R(g, 1, 39, 142, 7, BARK[1]);
  R(g, 1, 39, 142, 1, BARK[4]);
  R(g, 1, 40, 142, 2, BARK[3]);
  R(g, 1, 43, 142, 1, BARK[2]);
  for (let x = 8; x < 140; x += 28) {
    R(g, x, 40, 6, 1, BARK[2]);
    R(g, x + 3, 41, 12, 1, BARK[4]);
  }
  for (const x of [2, 139]) {
    R(g, x, 2, 3, 43, BARK[2]);
    R(g, x, 2, 1, 42, BARK[4]);
    for (const y of [4, 41]) {
      R(g, x, y, 2, 2, GOLD[0]);
      R(g, x, y, 1, 1, CREAM);
    }
  }
}

function press(g: Ctx, town: Town, rolls: readonly number[]) {
  const stamp = printStamp(town, "colour");
  R(g, 15, 8, 40, 31, INK);
  R(g, 16, 9, 38, 29, BARK[3]);
  g.drawImage(stamp, 17, 10);
  // A seal holding the proof, and a brass arrow pointing from it to the press.
  ell(g, 35, 8, 4, 4, CLAY[0]);
  ell(g, 35, 7, 3, 3, CLAY[2]);
  R(g, 34, 6, 2, 1, CLAY[3]);
  g.drawImage(
    bitmap(["....y...", "....Yy..", "yyyyYYy.", "YYYYYwwY", "ooooYYy.", "....Yy..", "....o..."], PAL),
    63,
    20,
  );
  R(g, 78, 4, 54, 38, INK);
  R(g, 79, 5, 52, 35, BARK[3]);
  R(g, 80, 5, 50, 1, GOLD[0]);
  R(g, 80, 7, 50, 31, BARK[0]);
  for (const x of [81, 127]) {
    R(g, x, 12, 2, 21, GOLD[0]);
    R(g, x, 13, 1, 19, GOLD[2]);
  }
  for (const [i, roll] of rolls.entries()) {
    const x = 85 + 14 * i;
    const dy = roll * 9;
    R(g, x - 1, 8, 14, 29, INK);
    g.drawImage(stamp, i * 12, dy, 12, 27 - dy, x, 9, 12, 27 - dy);
    if (dy) g.drawImage(stamp, i * 12, 0, 12, dy, x, 36 - dy, 12, dy);
    R(g, x + 2, 38, 8, 3, roll ? GOLD[0] : GREEN[3]);
    R(g, x + 3, 38, 6, 1, roll ? GOLD[2] : LEAF);
  }
}

const thief = [
  ".y.......y.",
  ".yy.....yy.",
  ".yryyyyyry.",
  ".yyyyyyyyy.",
  ".ykyyyyyky.",
  ".yyywwwyyy.",
  ".yywwrwwyy.",
  "..wwwwwww..",
  ".yywwwwwyy.",
];

function scales(g: Ctx, total: number, want: number, on: readonly boolean[]) {
  const tilt = Math.max(-6, Math.min(6, total - want));
  ell(g, 72, 41, 16, 2, BARK[0]);
  R(g, 69, 9, 6, 29, INK);
  R(g, 70, 5, 4, 33, GOLD[0]);
  R(g, 71, 6, 1, 32, GOLD[2]);
  R(g, 61, 36, 22, 5, INK);
  R(g, 62, 37, 20, 2, GOLD[1]);
  for (let d = -37; d <= 37; d++) {
    const y = 12 + Math.round((tilt * d) / 37);
    R(g, 72 + d, y - 1, 1, 5, INK);
    R(g, 72 + d, y, 1, 3, BARK[4]);
    R(g, 72 + d, y, 1, 1, GOLD[2]);
  }
  ell(g, 72, 13, 5, 5, INK);
  ell(g, 72, 13, 4, 4, GOLD[0]);
  ell(g, 72, 12, 3, 3, tilt ? GOLD[1] : LEAF);
  R(g, 71, 11, 2, 1, CREAM);
  for (const d of [-1, 1]) {
    const x = 72 + d * 37;
    const y = 31 + d * tilt;
    for (let k = 0; k < 18; k++) {
      R(g, x - k, y - 17 + k, 1, 1, GOLD[1]);
      R(g, x + k, y - 17 + k, 1, 1, GOLD[1]);
    }
    if (d === -1) {
      ell(g, x, y - 1, 14, 5, PAPER[1]);
      ell(g, x, y - 4, 9, 5, PAPER[2]);
      ell(g, x - 1, y - 7, 5, 3, CREAM);
    } else {
      let left = x - on.filter(Boolean).length * 3;
      for (const [i, picked] of on.entries()) {
        if (!picked) continue;
        const h = 4 + 2 * i;
        R(g, left, y - h, 5, h, GOLD[0]);
        R(g, left + 1, y - h, 2, h, GOLD[1]);
        R(g, left + 1, y - h - 2, 3, 2, GOLD[2]);
        left += 6;
      }
    }
    R(g, x - 19, y, 38, 3, INK);
    R(g, x - 18, y + 1, 36, 1, GOLD[2]);
    R(g, x - 14, y + 2, 28, 2, GOLD[0]);
  }
  if (total > want) g.drawImage(outlined(bitmap(thief, PAL), INK), 50, 28);
}

function clock(g: Ctx, x: number, hour: number) {
  for (const d of [-10, 10]) {
    R(g, x + d - 2, 34, 5, 7, INK);
    R(g, x + d - 1, 34, 3, 6, GOLD[0]);
  }
  ell(g, x, 22, 18, 18, INK);
  ell(g, x, 22, 17, 17, GOLD[0]);
  ell(g, x, 21, 16, 16, GOLD[2]);
  ell(g, x, 22, 15, 15, BARK[1]);
  ell(g, x, 22, 14, 14, PAPER[2]);
  for (let i = 1; i <= 12; i++) {
    const a = (i * Math.PI) / 6;
    const sx = Math.sin(a);
    const sy = -Math.cos(a);
    R(g, x + Math.round(12 * sx) - 1, 21 + Math.round(12 * sy), 2, 2, i % 3 ? BARK[4] : CLAY[1]);
    if (i === hour) {
      for (let h = 0; h <= 9; h++) R(g, x + Math.round(h * sx) - 1, 21 + Math.round(h * sy), 2, 2, INK);
    }
  }
  R(g, x - 1, 21, 3, 3, CLAY[1]);
  R(g, x - 1, 21, 1, 1, GOLD[2]);
}

const dyes = [
  [LILAC[4], LILAC[3], LILAC[2]],
  [GOLD[2], GOLD[0], CLAY[1]],
  [LEAF, GREEN[4], GREEN[2]],
  [CREAM, PAPER[2], PAPER[0]],
] as const;
function ducks(g: Ctx, want: readonly number[], done: number, first: number | null) {
  for (const [i, mix] of want.entries()) {
    const x = 30 + 42 * i;
    const [P, O, H] = dyes[i < done ? mix : 3] ?? dyes[3];
    g.drawImage(outlined(bitmap(duck, { ...PAL, P, O, H }), INK), x - 15, 7, 30, 24);
    R(g, x - 16, 29, 32, 4, INK);
    R(g, x - 13, 32, 26, 9, INK);
    R(g, x - 12, 32, 24, 8, WATER[1]);
    R(g, x - 11, 32, 3, 7, WATER[2]);
    R(g, x - 15, 30, 30, 2, i === done && first !== null ? ([CLAY[2], WATER[2], GOLD[1]][first] ?? CREAM) : WATER[3]);
    R(g, x - 6, 34, 12, 4, dyes[mix]?.[1] ?? CREAM);
    if (i === done) sparkle(g, x - 14, 11);
  }
}
function tree(g: Ctx, x: number, h: number, planted: boolean) {
  const top = 29 - h * 6;
  R(g, x - 2, top + 5, 4, 32 - top, BARK[4]);
  for (let y = top; y <= 30; y++) {
    const half = 1 + Math.floor(((y - top) % 7) / 2) + Math.floor((y - top) / 4);
    R(g, x - half - 1, y, half * 2 + 2, 1, INK);
    R(g, x - half, y, half, 1, (y - top) % 7 < 2 ? GREEN[4] : GREEN[3]);
    R(g, x, y, half, 1, GREEN[1]);
    R(g, x - half, y, 1, 1, LEAF);
  }
  R(g, x - 8, 34, 16, 7, INK);
  R(g, x - 7, 34, 14, 6, planted ? GREEN[1] : CLAY[1]);
  R(g, x - 6, 34, 2, 6, planted ? GREEN[3] : CLAY[2]);
  R(g, x - 9, 33, 18, 2, planted ? LEAF : CLAY[3]);
  if (planted) sparkle(g, x + 7, top + 1);
}

function lamp(g: Ctx, x: number, lit: boolean) {
  if (lit) {
    g.globalAlpha = 0.13;
    ell(g, x, 25, 13, 17, GOLD[1]);
    g.globalAlpha = 1;
  }
  R(g, x - 1, 1, 2, 12, GOLD[0]);
  R(g, x - 4, 10, 8, 4, GOLD[1]);
  R(g, x - 8, 14, 16, 21, INK);
  R(g, x - 9, 14, 18, 3, GOLD[0]);
  R(g, x - 7, 14, 14, 1, GOLD[2]);
  R(g, x - 5, 17, 10, 14, lit ? GOLD[1] : LILAC[1]);
  R(g, x - 4, 19, 3, 10, lit ? GOLD[2] : LILAC[2]);
  R(g, x - 8, 32, 16, 2, GOLD[0]);
  if (lit) {
    ell(g, x, 26, 3, 4, CREAM);
    R(g, x, 21, 1, 5, CREAM);
  }
}

function music(g: Ctx, want: readonly number[], done: number) {
  R(g, 11, 7, 122, 29, INK);
  R(g, 12, 8, 120, 27, PAPER[2]);
  for (let y = 14; y <= 30; y += 4) R(g, 15, y, 114, 1, PAPER[0]);
  for (const [i, key] of want.entries()) {
    const x = 22 + i * 20;
    const y = 29 - key * 4;
    const ink = i < done ? GREEN[2] : i === done ? CLAY[1] : LILAC[1];
    ell(g, x, y, 4, 3, ink);
    R(g, x + 2, y - 8, 2, 9, ink);
    R(g, x + 4, y - 8, 3, 2, ink);
    if (i === done) R(g, x - 7, 36, 14, 2, GOLD[1]);
  }
}

const scoops = [
  [LEAF, GREEN[3]],
  [CLAY[3], SKY[4]],
  [CREAM, PAPER[0]],
  ["#c2835a", BARK[2]],
] as const;
function cone(g: Ctx, x: number, stack: readonly number[]) {
  for (let i = 0; i <= 8; i++) {
    R(g, x - i, 41 - i * 2, i * 2 + 2, 2, INK);
    R(g, x - i + 1, 41 - i * 2, i * 2, 2, GOLD[0]);
    for (let k = 2; k < 2 * i; k += 4) R(g, x - i + k, 41 - i * 2, 2, 1, GOLD[2]);
  }
  for (const [i, index] of stack.entries()) {
    const [top, base] = scoops[index] ?? scoops[0];
    const y = 24 - i * 7;
    ell(g, x + 1, y, 10, 7, INK);
    ell(g, x + 1, y, 9, 6, base);
    ell(g, x, y - 1, 8, 5, top);
    R(g, x - 5, y - 4, 4, 1, CREAM);
    R(g, x + 3, y - 2, 2, 1, base);
    R(g, x + 5, y + 1, 2, 1, base);
  }
}

export function paintJob(g: Ctx, town: Town, job: KeeperJob): void {
  bench(g, job.kind === "lamps" || job.kind === "clocks");
  switch (job.kind) {
    case "press":
      press(g, town, job.rolls);
      break;
    case "flour":
      scales(g, job.total, job.want, job.on);
      break;
    case "clocks":
      clock(g, 40, job.left);
      clock(g, 104, job.right);
      break;
    case "dye":
      ducks(g, job.want, job.done, job.first);
      break;
    case "trees":
      job.heights.forEach((h, i) => tree(g, 24 + i * 32, h, h <= job.planted));
      break;
    case "lamps":
      job.lit.forEach((lit, i) => lamp(g, 20 + i * 26, lit));
      break;
    case "song":
      music(g, job.want, job.done);
      break;
    case "cone":
      cone(g, 40, job.want);
      cone(g, 104, job.want.slice(0, job.done));
      break;
  }
  if (job.solved) {
    sparkle(g, 11, 9);
    sparkle(g, 134, 31);
  }
}
