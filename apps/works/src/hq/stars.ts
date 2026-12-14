/** A painted chart on the wall. The flecks on the floor are cast by a
 * running orrery, wherever its owner chose to put it. */
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, rng } from "@sequoia-leaf/kit/util.ts";

import { glow } from "../art/glow.ts";

const brass = "#d49952";
const starLight = "#93c9f4";

function star(g: Ctx, x: number, y: number, r: number, col: string) {
  R(g, x - r, y, 2 * r + 1, 1, col);
  R(g, x, y - r, 1, 2 * r + 1, col);
  if (r > 1) R(g, x, y, 1, 1, "#fff9c7");
}

function circle(g: Ctx, x: number, y: number, r: number, col: string) {
  for (let i = 0; i < r * 8; i++) {
    const a = (i * Math.PI) / (r * 4);
    R(g, x + Math.round(r * Math.cos(a)), y + Math.round(r * Math.sin(a)), 1, 1, col);
  }
}

/** A brass astrolabe, two blue silk panels and a crescent cut from ivory. */
export function atlas(g: Ctx, w: number, seed: number) {
  const mid = w / 2,
    random = rng(seed);
  R(g, 0, -77, w, 73, "#17152a");
  for (let j = 0; j < 68; j++)
    R(g, 1, -75 + j, w - 2, 1, j < 20 ? "#212047" : j < 42 ? "#272c56" : j < 60 ? "#313562" : "#493b65");
  for (let n = 0; n < Math.floor(w * 0.72); n++) {
    const x = Math.floor(random() * w),
      y = Math.floor(random() * 64) - 73;
    if (n % 14 === 0) star(g, x, y, 1, starLight);
    else R(g, x, y, 1, 1, n % 3 ? "#8b8ec9" : "#ffc974");
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x = mid + s * (39 + i * 8),
        y = -40 + Math.floor(Math.sin(i * 1.6) * 11);
      for (let j = 0; j < 8; j++) {
        const d = Math.floor(Math.sin((i + j / 8) * 1.6) * 11);
        R(g, x + s * j, -40 + d, 1, 1, "#7598b5");
      }
      star(g, x, y, i % 3 === 0 ? 2 : 1, CREAM);
    }
    for (let j = 0; j < 66; j++) {
      const y = -75 + j;
      const n = Math.floor(Math.min(w * 0.2, 7 + Math.pow(Math.abs(j - 45) / 11, 1.9)));
      const a = s < 0 ? 0 : w - n;
      R(g, a, y, n, 1, INK);
      for (let i = 1; i < n - 1; i++) {
        const u = Math.floor((i / n) * 18) % 6;
        R(g, a + i, y, 1, 1, u === 3 ? "#904168" : u > 2 ? "#682955" : "#4d254a");
      }
      R(g, s < 0 ? n - 2 : w - n + 1, y, 1, 1, brass);
      if (j === 44 || j === 47) R(g, a - 1, y, n + 2, 1, "#eeb75f");
    }
    for (const x of [s < 0 ? 8 : w - 8]) {
      R(g, x - 1, -31, 2, 12, brass);
      ell(g, x, -18, 2, 3, "#a15449");
      R(g, x, -20, 1, 5, GOLD[1]);
    }
  }
  ell(g, mid, -41, 33, 33, "#493549");
  ell(g, mid, -41, 31, 31, "#182041");
  for (const [r, c] of [
    [32, brass],
    [29, "#ae7050"],
    [22, "#6b607f"],
    [18, "#474e7a"],
  ] as const)
    circle(g, mid, -41, r, c);
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24,
      x = mid + Math.round(26 * Math.cos(a)),
      y = -41 + Math.round(26 * Math.sin(a));
    if (i % 6 === 0) star(g, x, y, 2, GOLD[2]);
    else R(g, x, y, 1, 1, brass);
  }
  glow(g, mid, -40, 30, "#5aa5ea77");
  ell(g, mid, -41, 13, 13, "#eeae58");
  ell(g, mid, -42, 12, 12, "#ffefaa");
  ell(g, mid + 5, -46, 11, 11, "#25315b");
  star(g, mid + 5, -44, 3, CREAM);
  star(g, mid + 11, -39, 1, starLight);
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
      star(g, u, v, bright ? 2 : i % 3 === 0 ? 1 : 0, bright ? "#fff0a5" : ring % 2 ? "#78d8efd1" : "#ffdc8bb1");
    }
  }
}
