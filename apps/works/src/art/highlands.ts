/** The islands above the Works. One small plate per open telescope. The island number
 * alone sets the light and the land, so a visitor can paint it without an owner's seed. */
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, pick, rng } from "@sequoia-leaf/kit/util.ts";

import { glow } from "./glow.ts";
import { strut } from "./skyline.ts";

export const WIDTH = 216;
export const HEIGHT = 128;
export const LOOKOUT = 133;
export const GARDEN = 78;
export const LAWN = 77;

const skies = [
  ["#100f31", "#302665", "#574588", "#c9729b", "#ffba81", "#764582", "#462e6a", "#251c50"],
  ["#101634", "#17315b", "#166079", "#57b5ab", "#ffdd9b", "#4b939e", "#2e5a80", "#1a2854"],
  ["#220f36", "#4b1b59", "#973170", "#ee625e", "#ffdb80", "#b94f63", "#692550", "#331842"],
  ["#0f153f", "#283680", "#646ab2", "#ac99d0", "#ffcbcb", "#8067ae", "#4a4387", "#211e54"],
] as const;

/** A banded planet with a dust ring passing behind the pole and in front of the equator. */
function planet(g: Ctx, n: number, x: number, y: number, r: number): void {
  glow(g, x, y, r * 2.5, "#ffaf7466");
  const ring = (front: boolean) => {
    for (let i = 0; i < 160; i++) {
      const t = (i / 160 + (front ? 0 : 1)) * Math.PI;
      const dx = Math.round(r * 1.9 * Math.cos(t));
      const dy = Math.round(r * 0.29 * Math.sin(t) - dx * 0.35);
      R(g, x + dx, y + dy, 1, 2, "#f2ae93");
      R(g, x + dx, y + dy, 1, 1, CREAM);
    }
  };
  if (n % 3 !== 2) ring(false);
  ell(g, x, y, r + 1, r + 1, "#ffe7ab");
  ell(g, x, y, r, r, "#d67183");
  ell(g, x - 2, y - 2, r - 2, r - 2, "#ffaf7a");
  ell(g, x - 4, y - 4, r - 4, r - 4, "#ffe099");
  if (n % 3 === 2) {
    ell(g, x + 4, y - 3, r, r, "#3b3166");
  } else {
    strut(g, x - r + 1, y + 1, r + 2, -4, 2, "#fff0bc");
    strut(g, x - 3, y + r - 3, r + 1, -3, 1, "#ffb27b");
    ring(true);
  }
}

export function star(g: Ctx, x: number, y: number, colour: string): void {
  R(g, x, y - 2, 1, 5, colour);
  R(g, x - 1, y, 3, 1, colour);
  R(g, x, y, 1, 1, CREAM);
}

function above(g: Ctx, n: number): void {
  const rand = rng(n * 7919);
  const c = skies[(n - 1) % skies.length] ?? skies[0];
  const sky = g.createLinearGradient(0, 0, 0, 97);
  [c[0], c[1], c[2], c[3], c[4]].forEach((stop, i) => sky.addColorStop(i / 4, stop));
  g.fillStyle = sky;
  g.fillRect(0, 0, WIDTH, HEIGHT);
  // A diagonal star field with brighter points at the rim.
  for (let i = 0; i < 270; i++) {
    const x = Math.floor(rand() * WIDTH);
    const y = Math.floor(i < 130 ? rand() * 86 : 56 - x / 4 + (rand() - 0.5) * 24);
    if (i % 37 === 0) star(g, x, y, i % 2 ? GOLD[2] : "#c2eeff");
    else R(g, x, y, 1, 1, pick(["#ffecbe88", "#cae3ff70", "#a1c7ff70", CREAM], rand()));
  }
  planet(g, n, 184, 20 + Math.round(7 * rand()), 11 + Math.floor(5 * rand()));
  // Thin streaks catch the last sun. Behind them the lower ranges fade into the haze.
  for (let i = 0; i < 38; i++) {
    const x = Math.floor(rand() * WIDTH);
    R(g, x, 49 + Math.floor(rand() * 42), 4 + Math.floor(rand() * 26), 1, "#ffdcc04c");
  }
  for (let x = 0; x < WIDTH; x++) {
    const peak = Math.round(89 + Math.sin(x / 8 + n) * 5 + Math.cos(x / 17) * 6 + rand() * 3);
    R(g, x, peak, 1, HEIGHT - peak, c[5]);
  }
  for (const [y, light, shade] of [
    [97, c[3], c[5]],
    [108, c[5], c[6]],
    [125, c[6], c[7]],
  ] as const) {
    for (let x = -6; x <= WIDTH + 10; x += 6) {
      const h = Math.round(rand() * 8 + 4 + Math.sin(x / 8) * 3);
      ell(g, x, y, h + 4, h, light);
      ell(g, x, y + 2, h + 4, h, shade);
      R(g, x, y, 7, HEIGHT - y, shade);
    }
  }
}

function islet(g: Ctx, x: number, y: number, r: number, rand: () => number): void {
  const rock = ["#231b38", "#392443", "#55304e", "#743950", "#98555a"];
  for (let i = -r; i < r; i += 2) {
    const depth = 1 + Math.round((r - Math.abs(i)) * (0.46 + rand() * 0.38));
    R(g, x + i, y, 2, depth + 1, INK);
    R(g, x + i, y, 2, depth, pick(rock, rand() * 0.75));
    R(g, x + i, y, 1, Math.ceil(depth / 2), pick(rock, 0.35 + rand() * 0.65));
  }
  ell(g, x, y, r + 1, Math.max(1, r / 7), INK);
  ell(g, x, y - 1, r, Math.max(1, r / 7), "#72945a");
  for (let i = 0; i < r; i++) {
    const high = Math.floor((rand() * r) / 3);
    R(g, x + Math.floor((rand() - 0.5) * r * 1.6), y - high - 1, 1, high + 1, "#325967");
  }
}

/** The upper terraces, broken columns of rock, and two waterfalls that fall out of the picture. */
export function highland(g: Ctx, n: number): void {
  above(g, n);
  const rand = rng(n * 241);
  islet(g, 26, 66 + Math.round(rand() * 15), 10, rand);
  islet(g, 195, 86 + Math.round(rand() * 15), 13, rand);
  const x = WIDTH / 2;
  for (let i = -61; i <= 61; i += 3) {
    const bank = Math.round(Math.sqrt(1 - (i / 62) ** 2) * 9);
    const depth = Math.round((63 - Math.abs(i)) * (0.31 + rand() * 0.37)) + bank;
    const top = LAWN + bank;
    R(g, x + i, LAWN, 4, depth + 1, INK);
    R(g, x + i, top, 3, depth - bank, pick(["#302047", "#472750", "#62345a"], rand()));
    R(g, x + i, top, 1, Math.ceil((depth - bank) * 0.72), pick(["#71375e", "#a25262", "#945778"], rand()));
    if (i % 2 === 0) R(g, x + i, top + 2, 2, 4, "#543453");
    if (i % 4 === 0) {
      R(g, x + i, top + 3, 1, Math.round(rand() * 12), "#277680");
      R(g, x + i + 1, top + 1, 1, Math.round(rand() * 7), "#51b594");
    }
    if (rand() < 0.17) R(g, x + i, top + 6, 1, 2, "#fdb966");
  }
  ell(g, x, LAWN, 62, 11, "#254150");
  ell(g, x, LAWN - 1, 62, 10, "#387362");
  ell(g, x, LAWN - 3, 60, 8, "#6aac60");
  ell(g, x, LAWN - 4, 56, 7, "#a4c665");
  for (let i = 0; i < 115; i++) {
    const dx = Math.round((rand() - 0.5) * 112);
    const y = LAWN + Math.round((rand() - 0.5) * 12 * Math.sqrt(1 - (dx / 60) ** 2));
    R(g, x + dx, y, 2, 1, pick(["#6aab59", "#e6de80", "#c9d16f"], rand()));
  }
  // The footpath follows the lip of the stream with a little wooden crossing.
  ell(g, 111, LAWN + 1, 35, 3, "#d69c5c");
  R(g, 97, LAWN - 7, 8, 18, "#3c9eb2");
  R(g, 98, LAWN - 7, 3, 16, "#87e4d7");
  for (let i = 92; i < 110; i += 3) {
    R(g, i, LAWN + 1, 3, 5, "#5b3736");
    R(g, i, LAWN, 2, 4, "#fad27a");
  }
  for (const [a, top, w] of [
    [95, 86, 10],
    [150, 84, 5],
  ] as const) {
    for (let i = 0; i < w; i++) {
      const len = 19 + Math.floor(rand() * 21);
      const col = pick(["#a6ffed", "#70d5e5", "#339ebb", "#427cb0"], rand());
      R(g, a + i, top, 1, len, col);
      R(g, a + i, top + Math.floor(len * 0.52), 1, len, "#635bafaa");
      R(g, a + i, top, 1, 1 + Math.round(rand() * 4), "#c9ffec");
    }
  }
  for (const edge of [51, 60, 151, 161, 167]) {
    const h = Math.floor(rand() * 10) + 4;
    R(g, edge, LAWN - h, 1, h + 1, INK);
    for (let j = 0; j < h - 1; j++) {
      const w = Math.round(j / 4);
      R(g, edge - w, LAWN - h + j, w * 2 + 1, 1, j % 3 === 0 ? "#417854" : "#23574c");
    }
  }
  // Small path lights.
  for (const i of [63, 91, 109, 152]) {
    R(g, i, LAWN - 1, 1, 6, INK);
    R(g, i - 1, LAWN - 3, 3, 3, "#7a463a");
    R(g, i, LAWN - 3, 1, 2, CREAM);
    glow(g, i, LAWN - 2, 6, "#ffbf4499");
  }
}
