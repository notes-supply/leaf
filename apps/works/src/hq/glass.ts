/** The same faults that obstruct the floor change the light, planting and
 * plumbing of the room. Each repair also opens up its own two-by-two patch. */
import { type Damage, REPAIRS, type Room } from "@sequoia-leaf/core/interiors.ts";
import { BARK, CREAM, GOLD, GREEN, INK, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, rng, vnoise } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { CLAY, DEEP, IRON } from "../art/pal.ts";
import { leaves, pump } from "./loft.ts";

/** Bays of a few widths, as the old frames were bought: where each glazing bar stands. */
function bays(w: number, seed: number) {
  const bars = [0];
  while ((bars[bars.length - 1] ?? w) < w - 20)
    bars.push((bars[bars.length - 1] ?? w) + 26 + Math.floor(hash(bars.length, 1, seed) * 13));
  bars[bars.length - 1] = w;
  return bars;
}

/** The dusk outside the glass: the yard's sky in dithered bands, far hills and a line of trees. */
function dusk(g: Ctx, w: number, seed: number, broken: boolean) {
  const bands = [SKY[2], SKY[3], SKY[4], SKY[5], SKY[6]] as const;
  for (let y = -82; y < -14; y++) {
    const at = Math.min(4, (y + 82) / 13);
    const band = Math.floor(at);
    for (let x = 0; x < w; x++) {
      const next = at - band > 0.7 && (x + y) % 2 === 0 ? band + 1 : band;
      R(g, x, y, 1, 1, bands[Math.min(4, next)] ?? SKY[6]);
    }
  }
  for (const [rise, colour, wave] of [
    [-44, SKY[3], 0.05],
    [-36, SKY[2], 0.09],
    [-29, SKY[1], 0.15],
  ] as const)
    for (let x = 0; x < w; x++) {
      const y = Math.floor(rise + 7 * (vnoise(x * wave, rise, seed) - 0.5));
      R(g, x, y, 1, -14 - y, colour);
    }
  for (let x = -2; x < w + 2; x += 3 + Math.floor(hash(x, 3, seed) * 4)) {
    const top = -27 + Math.floor(hash(x, 4, seed) * 7);
    for (let y = top; y < -14; y++) {
      const half = Math.min(3, Math.floor((y - top) / 2));
      R(g, x - half, y, half * 2 + 1, 1, DEEP[1]);
    }
  }
  if (broken) R(g, 0, -82, w, 68, SKY[0] + "40");
}

export function canopy(g: Ctx, w: number, h: number, room: Room, seed: number, outside: boolean) {
  const broken = room.damage.includes("glass"),
    wild = room.damage.includes("roots");
  if (outside) dusk(g, w, seed, broken);
  else {
    // An inner conservatory looks onto the dark of the house; the panes only catch the room's own lamps.
    R(g, 0, -82, w, 82, SKY[0]);
    for (let y = -78; y < -14; y += 3) R(g, 0, y, w, 1, SKY[1] + "55");
  }
  const bars = bays(w, seed);
  // Each pane a little different: one replaced in greener glass, one clouded, a streak of last light on a few.
  for (let i = 0; i < bars.length - 1; i++) {
    const x0 = bars[i] ?? w,
      x1 = bars[i + 1] ?? w;
    for (const [top, foot] of [
      [-80, -58],
      [-57, -31],
      [-30, -15],
    ] as const) {
      const v = hash(i, top, seed);
      if (v > 0.9) R(g, x0, top, x1 - x0, foot - top, GREEN[1] + "44");
      else if (v < 0.1) R(g, x0, top, x1 - x0, foot - top, STONE[3] + "33");
      if (outside && hash(top, i, seed) > 0.55)
        for (let k = 0; k < Math.min(10, foot - top - 2); k++) R(g, x1 - 6 - k, top + 2 + k, 1, 2, CREAM + "2a");
    }
    if (outside) {
      // The bay's light on the floor, stopped at each bar and at the plinth.
      for (let y = 6; y < Math.min(h, 120); y++) {
        if ((y + i * 7) % 41 < 4) continue;
        const u = x0 + 4 + Math.floor(y * 0.3);
        if (u < w) R(g, u, y, Math.min(w - u, x1 - x0 - 7), 1, GOLD[1] + (broken ? "12" : "26"));
      }
    }
  }
  for (const x of bars) {
    R(g, x - 2, -82, 4, 70, INK);
    R(g, x - 1, -82, 2, 70, IRON[2]);
    R(g, x - 1, -82, 1, 70, IRON[4]);
  }
  for (const y of [-82, -58, -31]) {
    R(g, 0, y, w, 3, INK);
    R(g, 0, y + 1, w, 1, IRON[3]);
  }
  // A brick plinth carries the glass, capped in stone.
  for (let r = 0, y = -14; y < 0; r++, y += 5) {
    let x = -Math.floor(hash(r, 1, seed) * 10);
    while (x < w) {
      const long = 9 + Math.floor(hash(x, r, seed) * 6);
      R(g, x + 1, y + 1, long - 1, 4, hash(r, x, seed) > 0.4 ? CLAY[0] : BARK[2]);
      x += long;
    }
  }
  R(g, 0, -15, w, 4, INK);
  R(g, 0, -14, w, 2, STONE[2]);
  R(g, 0, -14, w, 1, STONE[3]);
  if (broken) {
    // Two bays took the storm: a starred pane in one, a pane gone and a plank nailed over in the other.
    const hit = 1 + Math.floor(hash(seed, 5, 3) * Math.max(1, bars.length - 3));
    const at = ((bars[hit] ?? w) + (bars[hit + 1] ?? w)) / 2;
    for (const [dx, dy] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-2, 0],
      [0, 2],
    ] as const)
      for (let k = 1; k < 10; k++) R(g, Math.round(at + dx * k), -45 + dy * k, 1, 1, k % 3 ? WATER[3] : CREAM);
    const gone = Math.min(bars.length - 2, hit + 2);
    const gx = bars[gone] ?? w,
      gw = (bars[gone + 1] ?? w) - gx;
    R(g, gx + 2, -56, gw - 4, 24, SKY[0] + "88");
    for (let k = 0; k < gw - 2; k++) {
      R(g, gx + 1 + k, -50 + Math.floor(k * 0.35), 1, 5, INK);
      R(g, gx + 1 + k, -49 + Math.floor(k * 0.35), 1, 3, BARK[2]);
    }
    R(g, gx + 3, -48, 1, 1, IRON[4]);
    R(g, gx + gw - 4, -40, 1, 1, IRON[4]);
  }
  if (wild) {
    // Brambles from the broken corner: a clump at the plinth and roots running in along the floor from it.
    const root = 12 + Math.floor(hash(seed, 6, 3) * Math.max(1, w - 40));
    for (let i = 0; i < 4; i++) {
      let x = root + i * 5,
        y = 2;
      const long = 18 + Math.floor(hash(i, 7, seed) * 30);
      for (let j = 0; j < long; j++) {
        R(g, x, y, 2, 1, BARK[1]);
        R(g, x, y - 1, 1, 1, BARK[3]);
        if (hash(i, j, seed) > 0.6) y += 1;
        else x += hash(j, i, seed) > 0.5 ? 1 : -1;
      }
    }
    for (let k = 0; k < 9; k++) {
      const lx = root - 6 + Math.floor(hash(k, 8, seed) * 26),
        ly = -18 + Math.floor(hash(8, k, seed) * 16);
      R(g, lx - 1, ly, 5, 3, DEEP[2]);
      R(g, lx, ly, 3, 2, k % 3 ? GREEN[2] : GREEN[1]);
      R(g, lx, ly, 1, 1, GREEN[3]);
    }
  }
}

export function rubble(g: Ctx, fault: Damage) {
  const pt = REPAIRS[fault],
    x = pt.x * TILE,
    y = pt.y * TILE;
  const random = rng(x);
  ell(g, x, y + 7, 16, 8, SKY[0] + "75");
  if (fault === "pump") return pump(g, x, y, true);
  for (let i = 0; i < 23; i++) {
    const a = x - 11 + Math.round(random() * 22),
      b = y - 9 + Math.round(random() * 20);
    if (fault === "roots") {
      const col = i % 3 ? BARK[2] : BARK[4];
      for (let j = 0; j < 7; j++) {
        const z = b + Math.round(3 * Math.sin(j * 0.6));
        R(g, a + j - 4, z, 2, 3, IRON[2]);
        R(g, a + j - 4, z, 2, 1, col);
      }
      if (i % 3 === 0) leaves(g, a, b - 5, 10, i);
    } else {
      const k = 3 + Math.floor(random() * 5);
      for (let j = 0; j < k; j++) {
        R(g, a - Math.floor(j / 2), b - j, j + 1, 2, IRON[2]);
        R(g, a - Math.floor(j / 2), b - j, j, 1, i % 3 ? WATER[3] : WATER[2]);
        R(g, a - Math.floor(j / 2), b - j, 1, 1, CREAM);
      }
    }
  }
}

/** Small loops confined to the pump or a clear patch of air. */
export function garden(g: Ctx, room: Room, mid: number, time: number) {
  if (room.damage.includes("pump")) {
    const v = Math.floor(time * 15) % 30;
    if (v < 9) R(g, REPAIRS.pump.x * TILE - 9, REPAIRS.pump.y * TILE - 4 + v, 1, 2, WATER[3]);
  }
  if (room.wall !== "glass" || room.damage.length || !room.items.some((p) => p.kind === "roses" || p.kind === "citrus"))
    return;
  for (let i = 0; i < 5; i++) {
    const a = Math.round(mid + mid * 0.73 * Math.cos(0.42 * time + i * 23)),
      b = Math.round(((room.plot.h * TILE) / 2) * (1 + 0.72 * Math.sin(0.63 * time + i * 12)));
    const flap = Math.sin(time * 13 + i) > 0 ? 2 : 1;
    for (const s of [-1, 1]) ell(g, a + flap * s, b - flap, flap, 2, i % 2 ? SKY[5] : GOLD[2]);
    R(g, a, b - 1, 1, 3, INK);
  }
}
