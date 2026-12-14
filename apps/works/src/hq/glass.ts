/** The same faults that obstruct the floor change the light, planting and
 * plumbing of the room. Each repair also opens up its own two-by-two patch. */
import { type Damage, REPAIRS, type Room } from "@sequoia-leaf/core/interiors.ts";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, rng } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glow } from "../art/glow.ts";
import { leaves, pump } from "./loft.ts";

export function canopy(g: Ctx, w: number, h: number, room: Room, seed: number, outside: boolean) {
  const random = rng(seed);
  const broken = room.damage.includes("glass"),
    wild = room.damage.includes("roots");
  if (outside) {
    const sky = g.createLinearGradient(0, -82, 0, -12);
    sky.addColorStop(0, broken ? "#4a5976" : "#6499b4");
    sky.addColorStop(0.7, broken ? "#bc9e92" : "#ffdc88");
    sky.addColorStop(1, "#e8897a");
    g.fillStyle = sky;
    g.fillRect(0, -82, w, 82);
    glow(g, Math.min(74, w / 2), -52, 49, broken ? "#ffe68f5f" : "#ffef9adc");
    ell(g, Math.min(74, w / 2), -52, 8, 8, broken ? "#ffdb98" : "#fff7b2");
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
  } else {
    // An inner conservatory has glass cabinets and grow lamps, not a view outside.
    R(g, 0, -82, w, 82, "#192439");
    for (let x = 0; x < w; x += 32) {
      const mid = x + Math.min(16, (w - x) / 2);
      R(g, x, -55, 32, 49, "#1b4948");
      for (let y = -10; y >= -38; y -= 7) {
        const u = x + 6 + Math.floor(random() * 18);
        ell(g, u, y, 6, 3, "#275748");
        ell(g, u + 2, y - 2, 4, 3, "#397057");
        R(g, u, y - 4, 2, 1, "#86a855");
      }
      R(g, mid - 10, -49, 20, 6, INK);
      R(g, mid - 9, -48, 18, 3, "#d4984e");
      R(g, mid - 7, -46, 14, 2, "#f9ffbe");
      glow(g, mid, -41, 29, "#c0fd9594");
      glow(g, mid, 0, 50, "#a4ff9830");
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
    if (outside)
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
  if (room.damage.includes("pump")) {
    const v = Math.floor(time * 15) % 30;
    if (v < 9) R(g, REPAIRS.pump.x * TILE - 9, REPAIRS.pump.y * TILE - 4 + v, 1, 2, "#b6f9ee");
  }
  if (room.wall !== "glass" || room.damage.length || !room.items.some((p) => p.kind === "roses" || p.kind === "citrus"))
    return;
  for (let i = 0; i < 5; i++) {
    const a = Math.round(mid + mid * 0.73 * Math.cos(0.42 * time + i * 23)),
      b = Math.round(((room.plot.h * TILE) / 2) * (1 + 0.72 * Math.sin(0.63 * time + i * 12)));
    const flap = Math.sin(time * 13 + i) > 0 ? 2 : 1;
    for (const s of [-1, 1]) ell(g, a + flap * s, b - flap, flap, 2, i % 2 ? "#ff996a" : "#fff7a4");
    R(g, a, b - 1, 1, 3, INK);
  }
}
