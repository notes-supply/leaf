/** The country seen from the gantry. The full span is painted as one vista
 * before the window frames go in, so the horizon continues between bays. */
import { CREAM } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, rng } from "@sequoia-leaf/kit/util.ts";

import type { Hall } from "../era.ts";
import { glow } from "./glow.ts";

const colours = {
  brick: ["#111639", "#272357", "#473975", "#835691", "#ec91a3", "#ffc490", "#984889", "#553975", "#292953"],
  brass: ["#173555", "#396693", "#7488aa", "#f2ae94", "#ffcf97", "#ffedac", "#ec9978", "#b96c68", "#6d5168"],
  riveted: ["#422438", "#803345", "#ba4643", "#ef6d3e", "#ffab4a", "#ffe079", "#bc4541", "#722e41", "#432137"],
  glass: ["#101c33", "#162c49", "#175075", "#398392", "#eba685", "#ffde8a", "#346680", "#203954", "#171d3a"],
} as const;

/** A thin tie or a diagonal bracket stepped onto the pixel grid. */
export function strut(g: Ctx, x: number, y: number, dx: number, dy: number, w: number, c: string) {
  const count = Math.max(Math.abs(dx), Math.abs(dy));
  for (let i = 0; i <= count; i++) R(g, x + Math.round((dx * i) / count), y + Math.round((dy * i) / count), w, w, c);
}

function crane(g: Ctx, x: number, y: number, col: string) {
  for (let i = 0; i < 4; i++) {
    R(g, x + i * 4, y + 2, 1, 2, col);
    strut(g, x, y + 6 * i, 5, 5, 1, col);
  }
  R(g, x, y, 1, 32, col);
  R(g, x + 5, y, 1, 32, col);
  R(g, x - 8, y, 37, 2, col);
  R(g, x - 7, y, 6, 5, col);
  R(g, x - 1, y - 4, 9, 4, col);
  R(g, x + 2, y - 12, 2, 9, col);
  R(g, x + 21, y + 2, 1, 9, col);
  R(g, x + 20, y + 11, 3, 3, col);
  strut(g, x + 3, y - 11, 23, 11, 1, col);
  strut(g, x + 2, y - 11, -9, 11, 1, col);
  R(g, x + 2, y - 13, 1, 1, "#ffbe77");
}

function stack(g: Ctx, x: number, y: number, col: string) {
  R(g, x, y, 5, 40, col);
  R(g, x - 1, y, 7, 2, col);
  R(g, x - 1, y + 7, 7, 1, col);
  R(g, x + 1, y + 3, 1, 24, "#ff784e70");
  R(g, x - 3, y + 15, 11, 2, col);
  for (let i = 0; i < 11; i++) {
    const radius = 2 + Math.floor(i / 2);
    ell(g, x + 2 + Math.floor(i * i * 0.22), y - 2 - i * 2, radius, radius, "#5b23354a");
  }
}

export function skyline(g: Ctx, w: number, hall: Hall, seed: number) {
  const sky = colours[hall];
  const r = rng(seed);
  const mid = w / 2;
  g.save();
  g.translate(0, -79);
  g.beginPath();
  g.rect(0, 0, w, 70);
  g.clip();
  const light = g.createLinearGradient(0, 0, 0, 51);
  for (let i = 0; i < 6; i++) light.addColorStop(i / 5, sky[i] ?? CREAM);
  g.fillStyle = light;
  g.fillRect(0, 0, w, 70);
  {
    for (let i = 0; i < w / 3; i++) {
      const x = Math.floor(r() * w),
        y = Math.floor(r() * 18);
      R(g, x, y, 1, 1, i % 3 ? "#ffefcc96" : "#cabfff");
      if (i % 13 === 0) {
        R(g, x - 1, y, 3, 1, "#ffc9ca8a");
        R(g, x, y - 1, 1, 3, "#ffe7ac99");
      }
    }
  }
  // The same low sun as the yard, seen through the different panes.
  const sun = mid - 71;
  glow(g, sun, 32, 32, "#ffd695cf");
  ell(g, sun, 32, 8, 8, "#fff3b1");
  R(g, sun - 11, 34, 19, 1, "#ffaa79ad");
  for (let i = 0; i < w / 5; i++) {
    const x = Math.floor(r() * w),
      y = Math.floor(r() * 29) + 14;
    const c = y < 25 ? "#cbcaff31" : "#ffd69160";
    R(g, x - 2, y, 3 + Math.floor(r() * 31), 1, c);
    R(g, x + 1, y - 1, 2 + Math.floor(r() * 14), 1, c);
  }
  for (let layer = 0; layer < 3; layer++) {
    const col = sky[layer + 6] ?? sky[8];
    const y = 43 + layer * 9;
    let ridge = 0;
    for (let x = 0; x < w; x++) {
      ridge = Math.min(4, Math.max(-3, ridge + Math.floor(r() * 3) - 1));
      const top = y + ridge + Math.round(4 * Math.sin(x * 0.09 + layer) + 2 * Math.cos(x * 0.23));
      R(g, x, top, 1, 70 - top, col);
    }
    if (layer === 1) {
      // The skyline carries on through successive bays. Keep the left
      // window clear of tall structures so the sun can reach the floor.
      for (let x = mid - 310; x < w + 42; x += 116) {
        if (Math.abs(x - sun) < 70) continue;
        if (x > mid + 120) crane(g, x - 15, 32, col);
        else {
          stack(g, x, 28 + Math.floor(r() * 6), col);
          stack(g, x + 10, 23 + Math.floor(r() * 5), col);
        }
      }
    }
    for (let x = 0; x < w;) {
      const size = 4 + Math.floor(r() * 14);
      const top = y - Math.floor(r() * 10);
      R(g, x, top, size, y + 11 - top, col);
      R(g, x + 2, top - 2, size - 3, 3, col);
      if (r() > 0.5) R(g, x + 2, top - 7, 1, 6, col);
      for (let i = 1; i < size - 1; i += 3) if (r() > 0.56) R(g, x + i, top + 2, 2, 1, "#ffce87");
      x += size + Math.floor(r() * 4);
    }
  }
  g.restore();
}
