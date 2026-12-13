/** The last flight brings a resident to the island's sky. Coordinates are relative to its centre. */
import type { SkyChoice } from "@sequoia-leaf/factory";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { glow } from "./glow.ts";
import { strut } from "./skyline.ts";

function whale(g: Ctx, t: number): void {
  const wave = Math.round(Math.sin(t * 2.7) * 3);
  const c = "#437ac4";
  // A forked tail. The flukes lead the stroke and the belly follows.
  for (let i = 0; i < 16; i++) {
    const y = Math.round((-2 + wave) * Math.cos(i / 12) + 2 * Math.sin(i / 6));
    const r = 1 + Math.floor((i * i) / 50);
    R(g, i - 20, y - r - 1, 2, 2 * r + 3, INK);
    R(g, i - 20, y - r, 2, 2 * r + 1, c);
    R(g, i - 20, y + r, 2, 1, "#98e6ee");
  }
  for (const s of [-1, 1]) {
    strut(g, -20, -2 + wave, -5, s * 6, 2, INK);
    strut(g, -19, -2 + wave, -5, s * 5, 2, "#8acfe8");
    strut(g, -17, -3 + wave, 1, s * 5, 1, INK);
    strut(g, -19, -3 + wave, 1, s * 5, 2, c);
  }
  ell(g, 4, 0, 17, 10, INK);
  ell(g, 4, 0, 16, 9, "#a9ede2");
  ell(g, 4, -2, 16, 7, c);
  ell(g, 6, -3, 14, 6, "#5998e1");
  ell(g, 6, -6, 9, 3, "#86cfeb");
  R(g, 3, -8, 7, 1, CREAM);
  R(g, 11, -7, 3, 1, CREAM);
  for (let i = 0; i < 6; i++) R(g, -6 + i * 2, -4 + (i % 2), 1, 1, "#a5e1fa");
  R(g, 13, -1, 3, 3, INK);
  R(g, 14, -1, 1, 1, CREAM);
  R(g, 10, 2, 3, 1, "#ff9ea9");
  R(g, 15, 4, 5, 1, "#234576");
  strut(g, 1, 3, -7, 5 + wave, 3, INK);
  strut(g, 1, 3, -7, 5 + wave, 2, "#7ab7ed");
  // A tiny spout.
  const up = Math.floor(t * 8) % 18;
  if (up < 10) {
    for (const dir of [-1, 1]) {
      const x = dir * Math.floor(up / 2);
      R(g, 4 + x, -10 - Math.round(Math.sin(up / 4) * 6), 2, 1, CREAM);
      R(g, 4 + x, -9 - Math.round(Math.sin(up / 4) * 5), 1, 1, "#71dff9");
    }
  }
}

function airship(g: Ctx, t: number): void {
  for (const y of [-12, -4]) {
    R(g, -21, y, 7, 7, INK);
    R(g, -20, y + 1, 6, 5, "#de4f4f");
    R(g, -19, y + 1, 1, 5, CREAM);
  }
  for (const i of [-1, 1]) strut(g, i * 10, 1, -i * 6, 9, 1, INK);
  ell(g, 1, -4, 19, 10, INK);
  ell(g, 1, -4, 18, 9, "#9f3347");
  ell(g, 1, -6, 18, 7, "#ff8250");
  ell(g, 1, -9, 15, 4, "#ffce72");
  for (let i = -1; i < 2; i++) {
    ell(g, 1 + i * 8, -4, 3, 9, CREAM);
    R(g, i * 8, 0, 3, 4, "#e6956b");
  }
  R(g, -16, -4, 35, 1, "#a65437");
  R(g, -8, 7, 17, 6, INK);
  R(g, -6, 13, 13, 2, INK);
  R(g, -7, 9, 15, 3, "#b85c41");
  for (let x = -5; x < 8; x += 4) R(g, x, 8, 2, 3, GOLD[2]);
  R(g, -11, 9, 4, 1, INK);
  R(g, -11, 7, 1, Math.floor(t * 12) % 2 ? 6 : 3, GOLD[2]);
  glow(g, 7, 9, 6, "#fdb94699");
}

function moth(g: Ctx, t: number): void {
  const flap = Math.round((1 + Math.cos(t * 3)) * 3);
  for (const sign of [-1, 1]) {
    g.save();
    g.scale(sign, 1);
    const w = 17 - flap;
    for (let i = 0; i < w; i++) {
      const y = Math.round(-4 - i * 0.68);
      R(g, i, y, 2, 9 + Math.min(i, w - 1 - i), INK);
      R(g, i, y, 1, 8 + Math.min(i, w - 1 - i), "#d273bd");
      R(g, i, y + 1, 1, 4, CREAM);
      R(g, i, y + 6, 1, 2, "#ffbfa2");
    }
    strut(g, w - 2, -10, 3, -5, 1, GOLD[2]);
    ell(g, w - 6, -3, 4, 4, INK);
    ell(g, w - 6, -3, 3, 3, GOLD[1]);
    ell(g, w - 5, -3, 2, 2, INK);
    R(g, w - 6, -4, 1, 1, CREAM);
    ell(g, 6, 5, 5, 5, INK);
    ell(g, 6, 5, 4, 4, "#9f7dd9");
    strut(g, 5, 5, 6, 8, 2, CREAM);
    R(g, 11, 13, 2, 2, GOLD[1]);
    strut(g, 0, -6, 4, -6, 1, GOLD[2]);
    g.restore();
  }
  ell(g, 0, 1, 3, 7, INK);
  R(g, -1, -5, 2, 10, CREAM);
  ell(g, 0, -6, 3, 3, GOLD[2]);
  glow(g, 0, -6, 10, "#ffc54f88");
}

export function skyfarer(g: Ctx, choice: SkyChoice["id"], x: number, y: number, t: number): void {
  g.save();
  g.translate(x, y);
  switch (choice) {
    case "whale":
      whale(g, t);
      break;
    case "airship":
      airship(g, t);
      break;
    case "moth":
      moth(g, t);
      break;
    case "observatory":
    case "windmill":
    case "beacon":
    case "redwood":
    case "orchard":
    case "glasshouse":
      break; // Already on the island.
  }
  g.restore();
}
