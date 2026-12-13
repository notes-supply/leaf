/** The same faults that obstruct the floor change the light, planting and
 * plumbing of the room. Each repair also opens up its own two-by-two patch. */
import { type Damage, REPAIRS, type Room } from "@sequoia-leaf/core/interiors.ts";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, pick, rng } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glow } from "../art/glow.ts";
import { leaves } from "./loft.ts";

export function flagstones(g: Ctx, w: number, h: number, seed: number) {
  const random = rng(seed);
  R(g, 0, 0, w, h, "#253548");
  for (let y = 0; y < h; y += 16)
    for (let x = 0; x < w; x += 16) {
      R(g, x, y, 15, 15, pick(["#607b76", "#5c686b", "#677a73", "#546e70"], random()));
      R(g, x, y, 15, 1, "#9ca68c");
      R(g, x + 1, y + 1, 1, 13, "#afbe922c");
      R(g, x, y + 14, 15, 1, "#3d5059");
      for (let i = 0; i < 5; i++)
        R(g, x + Math.floor(random() * 12), y + Math.floor(random() * 12), 2, 1, i % 3 ? "#c5bf9926" : "#41475c4d");
    }
  for (const x of [6, w - 9]) {
    R(g, x, 0, 3, h, "#26414b");
    R(g, x, 0, 1, h, "#e7b96a");
    for (let y = 0; y < h; y += 12) R(g, x, y, 3, 3, GOLD[1]);
  }
}

function vine(g: Ctx, x: number, y: number, n: number, spring: boolean) {
  leaves(g, x, y, n, x * y);
  if (!spring) return;
  for (let i = 2; i < n; i += 9) {
    const a = x + Math.round(Math.sin(x + i) * 4);
    ell(g, a, y + i, 3, 2, "#a73743");
    ell(g, a - 1, y + i - 1, 2, 2, x % 3 ? "#ffa078" : "#f45c66");
    R(g, a, y + i - 1, 1, 1, "#fff495");
  }
}

function pump(g: Ctx, x: number, y: number, broken: boolean) {
  ell(g, x, y + 7, 15, 6, "#2c3b4e");
  ell(g, x, y + 6, 13, 5, "#cd8546");
  ell(g, x, y + 5, 12, 4, "#36586b");
  ell(g, x, y + 5, 9, 3, "#55babe");
  R(g, x - 4, y - 15, 9, 20, INK);
  R(g, x - 2, y - 14, 6, 18, "#347769");
  R(g, x - 2, y - 14, 2, 18, "#7da67f");
  for (const v of [-15, -10, 0]) {
    R(g, x - 5, y + v, 11, 4, INK);
    R(g, x - 4, y + v + 1, 9, 2, GOLD[0]);
    R(g, x - 4, y + v, 9, 1, GOLD[1]);
  }
  R(g, x - 10, y - 9, 8, 4, INK);
  R(g, x - 10, y - 8, 8, 2, "#cd8546");
  R(g, x - 10, y - 7, 3, 4, "#cd8546");
  for (let i = 0; i < 10; i++) {
    const dx = broken ? -2 : 4;
    R(g, x + i + dx, y + (broken ? -i + 6 : -17 + Math.floor(i / 2)), 2, 3, INK);
    R(g, x + i + dx, y + (broken ? -i + 6 : -17 + Math.floor(i / 2)), 1, 1, broken ? "#ee6648" : GOLD[1]);
  }
  if (broken) {
    for (let i = 0; i < 3; i++) R(g, x - 9 + i * 4, y + 9 + i, 3, 1, "#88e0d9");
  }
}

export function canopy(g: Ctx, w: number, h: number, room: Room, seed: number) {
  const random = rng(seed);
  const broken = room.damage.includes("glass"),
    wild = room.damage.includes("roots"),
    dry = room.damage.includes("pump");
  const sky = g.createLinearGradient(0, -82, 0, -12);
  sky.addColorStop(0, broken ? "#4a5976" : "#6499b4");
  sky.addColorStop(0.7, broken ? "#bc9e92" : "#ffdc88");
  sky.addColorStop(1, "#e8897a");
  g.fillStyle = sky;
  g.fillRect(0, -82, w, 82);
  glow(g, 74, -52, 49, broken ? "#ffe68f5f" : "#ffef9adc");
  ell(g, 74, -52, 8, 8, broken ? "#ffdb98" : "#fff7b2");
  for (let i = 0; i < 30; i++) {
    const x = Math.floor(random() * w),
      y = Math.floor(random() * 29) - 71;
    R(g, x, y, 12, 1, "#ffeabe6a");
    R(g, x + 6, y - 2, 9, 2, "#ffeabe3f");
  }
  for (const [j, col] of ["#967793", "#597082", "#426469", "#304950"].entries()) {
    for (let x = 0; x < w; x++) {
      const n = Math.floor(39 - j * 7 + Math.sin(0.06 * x + j * 1.5) * 5 + 3 * random());
      R(g, x, -n, 1, n, col);
    }
  }
  // Light through a bay ends at the sill and breaks at every mullion.
  const glass = broken ? "#ffdc8c17" : "#fff3883f";
  for (let x = 0; x < w; x += 32) {
    for (let i = 0; i < 26; i++) R(g, x + 26 - i, -74 + i, 2, 4, "#fff6b42f");
    R(g, x - 2, -82, 5, 80, INK);
    R(g, x - 1, -81, 3, 78, "#297267");
    R(g, x - 1, -81, 1, 78, "#83b288");
    for (const dir of [-1, 1]) for (let i = 0; i < 13; i++) R(g, x + i * dir, -60 - i, 2, 3, "#2b4a4b");
    for (let y = 22; y < 130; y++) {
      if (y % 43 < 5) continue;
      const u = x + 3 + Math.floor(y * 0.32);
      if (u < w) R(g, u, y, Math.min(w - u, 27), 1, glass);
    }
  }
  for (const y of [-81, -58, -31, -10]) {
    R(g, 0, y, w, 5, INK);
    R(g, 0, y + 1, w, 2, "#3a7266");
    R(g, 0, y + 1, w, 1, "#afbc89");
    for (let x = 0; x < w; x += 32) R(g, x - 1, y + 1, 3, 2, GOLD[1]);
  }
  R(g, 0, -7, w, 7, INK);
  R(g, 0, -6, w, 2, "#b57345");
  if (broken) {
    for (const x of [80, 176]) {
      for (let j = 0; j < 21; j++) {
        const d = Math.round(3 * Math.sin(j / 3));
        R(g, x - 8 + j, -53 + j + d, 2, 2, INK);
        R(g, x - 7 + j, -53 + j + d, 1, 1, "#fffdda");
        if (j > 8) R(g, x + 6 - j, -54 + j - d, 2, 1, "#352c3f");
      }
      for (let i = 0; i < 34; i++) {
        R(g, x - 17 + i, -40 - Math.round(i * 0.32), 1, 6, INK);
        R(g, x - 17 + i, -39 - Math.round(i * 0.32), 1, 3, "#9c6746");
      }
    }
  }
  for (let x = 6; x < w - 3; x += wild ? 13 : 21) {
    const length = Math.floor((wild ? 33 : 15) * random()) + 4;
    vine(g, x, -84, length, !dry && !wild);
    if (wild || x % 2 === 0) vine(g, x, -20, Math.floor(length * 0.65), !dry);
  }
  if (!dry) {
    for (const x of [w / 2 - 27, w / 2 + 27]) vine(g, x, -42, 32, true);
    pump(g, w / 2, -13, false);
  }
  if (wild) {
    for (let i = 0; i < 8; i++) {
      const origin = 24 + Math.floor(random() * (w - 48)),
        start = 25 + Math.floor(random() * (h - 62));
      let x = origin,
        y = start;
      for (let j = 0; j < 21; j++) {
        R(g, x, y, 2, 2, "#aac5a755");
        R(g, x, y, 2, 1, "#20334588");
        if (random() > 0.6) y += random() > 0.3 ? 1 : -1;
        else x++;
      }
    }
  }
  if (!dry)
    for (const edge of [2, w - 9]) {
      R(g, edge, 2, 7, h - 4, INK);
      R(g, edge + 1, 2, 5, h - 4, "#3d999f");
      for (let y = 5; y < h - 5; y += 6) {
        R(g, edge + 1, y, 2, 1, "#7dded5");
        R(g, edge + 3, y + 1, 2, 1, "#438093");
      }
    }
  if (!wild && !dry) {
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 14; i++) {
        const x = dir > 0 ? w - 11 : 11;
        const y = 7 + Math.floor((i * (h - 16)) / 13);
        const a = x + Math.floor(random() * 6) - 3;
        for (let j = 0; j < 7; j++) {
          const u = a + Math.floor(random() * 10) - 4,
            v = y + Math.floor(random() * 10) - 4;
          ell(g, u, v, 5, 4, "#214137");
          ell(g, u, v - 1, 4, 3, j % 2 ? "#4a8843" : "#35735a");
          R(g, u - 2, v - 3, 3, 1, "#8cb646");
        }
        ell(g, a, y, 4, 4, "#933549");
        ell(g, a, y - 1, 4, 3, i % 2 ? "#ff8b67" : "#f04c66");
        R(g, a - 1, y - 2, 2, 2, "#ffdf78");
        R(g, a - 3, y - 3, 2, 1, CREAM);
      }
    }
  }
  if (wild)
    for (let i = 0; i < 125; i++) {
      const x = Math.round(20 * random()),
        y = Math.round(h * random());
      ell(g, i % 2 ? x : w - x, y, 3, 2, i % 3 ? "#395840" : "#6c874b");
    }
}

export function rubble(g: Ctx, fault: Damage) {
  const pt = REPAIRS[fault],
    x = pt.x * TILE,
    y = pt.y * TILE;
  const random = rng(x);
  ell(g, x, y + 7, 16, 8, "#1e193775");
  if (fault === "pump") return pump(g, x, y, true);
  for (let i = 0; i < 23; i++) {
    const a = x - 11 + Math.round(random() * 22),
      b = y - 9 + Math.round(random() * 20);
    if (fault === "roots") {
      const col = i % 3 ? "#7c4837" : "#ad7142";
      for (let j = 0; j < 7; j++) {
        const z = b + Math.round(3 * Math.sin(j * 0.6));
        R(g, a + j - 4, z, 2, 3, "#423238");
        R(g, a + j - 4, z, 2, 1, col);
      }
      if (i % 3 === 0) leaves(g, a, b - 5, 10, i);
    } else {
      const k = 3 + Math.floor(random() * 5);
      for (let j = 0; j < k; j++) {
        R(g, a - Math.floor(j / 2), b - j, j + 1, 2, "#284154");
        R(g, a - Math.floor(j / 2), b - j, j, 1, i % 3 ? "#8bccce" : "#457891");
        R(g, a - Math.floor(j / 2), b - j, 1, 1, CREAM);
      }
    }
  }
}

/** Small loops confined to the pump or a clear patch of air. */
export function garden(g: Ctx, room: Room, mid: number, time: number) {
  if (room.kind !== "glasshouse") return;
  const dry = room.damage.includes("pump");
  const x = dry ? REPAIRS.pump.x * TILE : mid;
  const y = dry ? REPAIRS.pump.y * TILE : -13;
  for (let i = 0; i < (dry ? 1 : 3); i++) {
    const v = (Math.floor(time * 15) + i * 4) % (dry ? 30 : 10);
    if (v < 9) R(g, x - 9, y - 4 + v, 1, 2, "#b6f9ee");
  }
  if (room.damage.length) return;
  for (let i = 0; i < 5; i++) {
    const a = Math.round(mid + mid * 0.73 * Math.cos(0.42 * time + i * 23)),
      b = Math.round(60 + 54 * Math.sin(0.63 * time + i * 12));
    const flap = Math.sin(time * 13 + i) > 0 ? 2 : 1;
    for (const s of [-1, 1]) ell(g, a + flap * s, b - flap, flap, 2, i % 2 ? "#ff996a" : "#fff7a4");
    R(g, a, b - 1, 1, 3, INK);
  }
}
