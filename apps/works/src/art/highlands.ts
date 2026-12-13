/** The sky, the planet and the valley stay with the name, even as the ground changes. */
import { CREAM, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, pick, rng } from "@sequoia-leaf/kit/util.ts";

import { glow } from "./glow.ts";
import { strut } from "./skyline.ts";

export const WIDTH = 216;
export const HEIGHT = 128;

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

export function above(g: Ctx, n: number): void {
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
