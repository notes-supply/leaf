/** Each cargo lands with its foot at (0,0). The controls and the sky use the same pictures. */
import type { SkyChoice } from "@sequoia-leaf/factory";
import { BARK, CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, rng } from "@sequoia-leaf/kit/util.ts";

import { glow } from "./glow.ts";
import { strut } from "./skyline.ts";

const TEAL = ["#163045", "#204d64", "#24859a", "#4bbebc", "#a7f4df"] as const;
const PLASTER = ["#663946", "#b36151", "#e49660", "#ffd682"] as const;

function windowAt(g: Ctx, x: number, y: number, h: number): void {
  R(g, x - 1, y - 1, 5, h + 2, INK);
  R(g, x, y, 3, h, GOLD[1]);
  R(g, x, y, 2, h - 2, CREAM);
  R(g, x - 1, y + 2, 5, 1, BARK[2]);
  glow(g, x + 1, y + 1, 7, "#ffab4266");
}

function flag(g: Ctx, x: number, y: number): void {
  R(g, x, y - 7, 1, 7, INK);
  R(g, x + 1, y - 7, 7, 2, "#f15750");
  R(g, x + 1, y - 5, 5, 1, "#e33d53");
  R(g, x, y - 8, 1, 1, CREAM);
}

function stone(g: Ctx, w: number, h: number): void {
  ell(g, 0, 0, w + 3, 2, "#234639");
  R(g, -w, -h, 2 * w + 1, h, INK);
  R(g, 1 - w, 1 - h, 2 * w - 1, h - 2, PLASTER[0]);
  R(g, 1 - w, 2 - h, w + 2, h - 3, PLASTER[1]);
  R(g, 2 - w, 2 - h, 3, h - 3, PLASTER[3]);
  for (let i = 0; i < 3; i++) R(g, -w - i, -3 + i, 2 * w + i * 2 + 1, 1, i === 0 ? GOLD[0] : BARK[1]);
  R(g, -w - 2, -h, 2 * w + 5, 3, INK);
  R(g, -w - 1, -h, 2 * w + 3, 1, GOLD[1]);
  R(g, -2, -6, 5, 6, INK);
  R(g, -1, -5, 3, 5, GOLD[2]);
}

function observatory(g: Ctx): void {
  stone(g, 15, 12);
  for (const x of [-10, 7]) windowAt(g, x, -8, 4);
  R(g, -12, -23, 25, 11, INK);
  R(g, -11, -23, 23, 9, TEAL[1]);
  for (let i = -9; i <= 9; i += 5) windowAt(g, i, -20, 5);
  // Ribs converging on a copper crown.
  for (let j = 0; j <= 13; j++) {
    const half = Math.round(Math.sqrt(196 - (13 - j) ** 2));
    R(g, -half, -36 + j, 2 * half + 1, 1, INK);
    R(g, -half + 1, -36 + j, 2 * half - 1, 1, TEAL[1]);
    R(g, -half + 1, -36 + j, half + 3, 1, TEAL[2]);
    R(g, -half + 2, -36 + j, Math.floor(half / 2), 1, TEAL[3]);
    for (const rib of [-0.64, -0.13, 0.5])
      R(g, Math.round(half * rib), -36 + j, 1, 1, rib === -0.64 ? TEAL[4] : GOLD[0]);
  }
  R(g, -16, -23, 33, 3, INK);
  R(g, -15, -23, 31, 1, GOLD[1]);
  R(g, -11, -35, 5, 1, TEAL[4]);
  R(g, -4, -38, 9, 2, INK);
  R(g, -3, -38, 7, 1, GOLD[1]);
  flag(g, 0, -38);
  // The barrel and its glass point up at the planet.
  strut(g, 5, -29, 12, -10, 7, INK);
  strut(g, 6, -29, 12, -10, 5, GOLD[0]);
  strut(g, 6, -29, 12, -10, 2, GOLD[2]);
  strut(g, 15, -39, 6, 6, 3, INK);
  strut(g, 16, -39, 6, 6, 1, GOLD[1]);
  strut(g, 17, -40, 5, 5, 2, TEAL[4]);
  R(g, 20, -38, 2, 2, CREAM);
  glow(g, 21, -38, 7, "#71efef77");
}

function beacon(g: Ctx): void {
  stone(g, 10, 9);
  for (let i = 0; i < 26; i++) {
    const r = 5 + Math.floor(i / 7);
    R(g, -r, i - 35, r * 2 + 1, 1, INK);
    const red = Math.floor(i / 5) % 2;
    R(g, 1 - r, i - 35, r * 2 - 1, 1, red ? "#da4e42" : "#ffeaba");
    R(g, 1, i - 35, r - 1, 1, red ? "#98374c" : "#ca7e70");
    R(g, 3, i - 35, r - 3, 1, red ? "#602445" : "#94616a");
  }
  for (const i of [15, 25]) R(g, -1, -i, 2, 3, INK);
  R(g, -8, -38, 17, 5, INK);
  R(g, -7, -37, 15, 3, GOLD[0]);
  R(g, -12, -36, 25, 2, INK);
  R(g, -12, -37, 25, 1, GOLD[2]);
  R(g, -6, -45, 13, 9, INK);
  R(g, -5, -45, 11, 8, GOLD[1]);
  R(g, -3, -45, 7, 7, CREAM);
  for (let i = 0; i < 7; i++) R(g, i - 8, -45 - i, 17 - 2 * i, 1, i === 0 ? INK : TEAL[2]);
  R(g, 0, -53, 1, 7, GOLD[2]);
  glow(g, 0, -41, 18, "#ffc54fca");
  ell(g, 0, -41, 3, 3, CREAM);
}

function mill(g: Ctx): void {
  stone(g, 10, 22);
  for (let h = 0; h < 15; h++) {
    R(g, h - 14, -22 - h, 29 - h * 2, 1, INK);
    R(g, h - 12, -23 - h, 25 - h * 2, 1, h % 4 === 0 ? "#a4343f" : "#d45a40");
  }
  R(g, -13, -13, 27, 3, INK);
  R(g, -14, -13, 29, 1, PLASTER[3]);
  for (let i = -10; i < 13; i += 4) R(g, i, -16, 1, 4, INK);
  for (const x of [-7, 5]) windowAt(g, x, -8, 4);
  for (let k = 0; k < 4; k++) {
    g.save();
    g.translate(0, -24);
    g.rotate((Math.PI / 2) * k);
    strut(g, 0, 0, 16, -14, 2, INK);
    strut(g, 0, 0, 16, -14, 1, GOLD[2]);
    for (let i = 6; i < 17; i++) strut(g, i, -i + 1, 4, 4, 2, i % 4 === 0 ? BARK[3] : CREAM);
    g.restore();
  }
  ell(g, 0, -24, 4, 4, INK);
  ell(g, -1, -25, 2, 2, GOLD[1]);
}

function glasshouse(g: Ctx): void {
  stone(g, 17, 13);
  for (const x of [-13, -7, 4, 10]) windowAt(g, x, -9, 6);
  for (let j = 0; j <= 16; j++) {
    const w = Math.round(Math.sqrt(17 ** 2 - (16 - j) ** 2));
    R(g, -w, j - 30, w * 2 + 1, 1, INK);
    R(g, -w + 1, j - 30, w * 2 - 1, 1, j % 6 === 4 ? TEAL[0] : TEAL[2]);
    R(g, -w + 2, j - 30, Math.floor(w * 0.65), 1, j % 6 === 4 ? TEAL[1] : TEAL[3]);
  }
  for (let x = -12; x <= 12; x += 6) {
    ell(g, x, -16 - (x % 4), 4, 4, "#42754d");
    ell(g, x - 1, -17 - (x % 4), 3, 3, "#a4ce65");
    R(g, x, -18 - (x % 4), 2, 2, "#fbd486");
  }
  for (let i = 0; i < 17; i++) {
    const w = Math.sqrt(17 ** 2 - (16 - i) ** 2);
    for (const step of [-0.8, -0.43, 0, 0.43, 0.8]) R(g, Math.round(w * step), i - 30, 1, 1, GOLD[2]);
  }
  R(g, -18, -14, 37, 2, INK);
  R(g, -18, -14, 37, 1, GOLD[2]);
  R(g, -3, -32, 7, 2, INK);
  flag(g, -1, -32);
  glow(g, -2, -17, 13, "#eeff4d66");
}

function tree(g: Ctx, orchard: boolean): void {
  const rand = rng(991);
  const c = orchard
    ? (["#53264b", "#a03862", "#ee6b86", "#ffbdad"] as const)
    : (["#172d40", "#106058", "#288458", "#7dba58"] as const);
  const h = orchard ? 19 : 35;
  ell(g, 0, 0, 13, 2, c[0]);
  for (let i = -1; i <= 1; i++) {
    strut(g, -2, -10, i * 8, 7, 4, BARK[1]);
    strut(g, -1, -10, i * 8, 7, 1, BARK[4]);
    strut(g, 0, -11, i * 10, -7, 2, BARK[1]);
  }
  R(g, -3, -h, 7, h, INK);
  R(g, -2, -h, 5, h, BARK[3]);
  R(g, -2, -h, 1, h, PLASTER[2]);
  R(g, 1, -h, 2, h, BARK[1]);
  const tiers = orchard ? 2 : 6;
  for (let i = 0; i < tiers; i++) {
    const width = orchard ? 16 - i * 6 : 16 - i * 2;
    const y = orchard ? -18 - i * 7 : -14 - i * 6;
    ell(g, 0, y, width + 2, 6, c[0]);
    for (let j = 0; j < 20; j++) {
      const dx = Math.round((rand() - 0.5) * width * 2);
      const dy = y + Math.round(Math.abs(dx) * 0.28 + rand() * 5) - 6;
      ell(g, dx, dy, 5, 4, c[0]);
      ell(g, dx, dy - 1, 5, 4, c[1]);
      ell(g, dx - 1, dy - 2, 4, 3, c[2]);
      R(g, dx - 3, dy - 4, 3, 1, c[3]);
      if (j % 3 === 0) R(g, dx, dy + 1, 1, 1, GOLD[2]);
    }
    for (let j = -width; j <= width; j += 7) {
      const py = y + Math.round(4 * Math.cos(j / width));
      R(g, j, py, 1, 3, BARK[1]);
      R(g, j, py + 3, 2, 2, GOLD[2]);
      glow(g, j, py + 3, 3, "#ffaf3190");
    }
  }
}

export function building(g: Ctx, choice: SkyChoice["id"], x: number, y: number): void {
  g.save();
  g.translate(x, y);
  switch (choice) {
    case "observatory":
      observatory(g);
      break;
    case "windmill":
      mill(g);
      break;
    case "beacon":
      beacon(g);
      break;
    case "redwood":
      tree(g, false);
      break;
    case "orchard":
      tree(g, true);
      break;
    case "glasshouse":
      glasshouse(g);
      break;
    case "whale":
    case "airship":
    case "moth":
      break; // Drawn on the moving layer.
  }
  g.restore();
}
