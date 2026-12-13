/** Riveted sections, striped edges and service lights shared by the halls. */
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import type { Hall } from "../era.ts";
import { glow } from "./clockwork.ts";
import { strut } from "./skyline.ts";

export const steel = ["#19172b", "#29263c", "#3a3b54", "#505970", "#748297", "#a4b1b5"] as const;
export const copper = ["#351b2a", "#6f3130", "#974332", "#c46338", "#f29c4d", "#ffd385"] as const;
export const trim = {
  signal: { lamp: "#bda3ff", plate: "#524b71", rim: "#392e56", pipe: "#a694d6", stripe: "#cbb0ff" },
  launch: { lamp: "#96ffcd", plate: "#43576a", rim: "#31354c", pipe: "#96d9c9", stripe: "#ffcb71" },
  foundry: { lamp: "#ffad4b", plate: "#514351", rim: "#372234", pipe: "#f98c52", stripe: "#ffb249" },
  assembly: { lamp: "#5ce9e7", plate: "#3f5063", rim: "#1d3148", pipe: "#79cadd", stripe: "#f5ac51" },
} as const satisfies Record<Hall, object>;

export function plate(g: Ctx, x: number, y: number, w: number, h: number, metal: typeof steel | typeof copper = steel) {
  R(g, x, y, w, h, INK);
  R(g, x + 1, y + 1, w - 2, h - 2, metal[1]);
  R(g, x + 1, y + 1, w - 2, h - 4, metal[3]);
  R(g, x + 2, y + 1, w - 4, 1, metal[4]);
  for (const a of [x + 2, x + w - 4]) {
    R(g, a, y + 2, 2, 2, metal[1]);
    R(g, a, y + 2, 1, 1, metal[5]);
  }
}
export function hazard(g: Ctx, x: number, y: number, n: number, c: string = GOLD[1]) {
  R(g, x, y, n * 8, 5, "#201928");
  for (let i = 0; i < n; i++) for (let a = 0; a < 4; a++) R(g, x + i * 8 + a, y + a, 4, 1, c);
}
export function beacon(g: Ctx, x: number, y: number, c: string) {
  R(g, x - 4, y - 4, 8, 7, INK);
  R(g, x - 3, y - 5, 6, 6, INK);
  R(g, x - 3, y - 3, 6, 4, c);
  R(g, x - 2, y - 4, 4, 4, c);
  R(g, x - 2, y - 3, 2, 2, CREAM);
  R(g, x - 5, y + 2, 10, 2, steel[2]);
  glow(g, x, y, 15, c + "9e");
}
export function truss(g: Ctx, x: number, y: number, h: number, hot = false) {
  const col = hot ? copper : steel;
  for (let a = y; a < y + h - 7; a += 8) {
    strut(g, x - 4, a, 7, 7, 2, col[1]);
    strut(g, x + 3, a, -7, 7, 1, col[4]);
  }
  for (const xx of [x - 7, x + 4]) {
    R(g, xx, y, 4, h, INK);
    R(g, xx + 1, y, 2, h, col[3]);
    R(g, xx + 1, y, 1, h, col[4]);
  }
  plate(g, x - 8, y + h - 6, 17, 7, col);
}
