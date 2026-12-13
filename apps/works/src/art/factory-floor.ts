/** The deck stays clear for the player's line. Everything on the wall, the
 * walkways and down in the service trenches is painted once, at art scale. */
import { CREAM, INK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, rng } from "@sequoia-leaf/kit/util.ts";

import type { Hall } from "../era.ts";
import { backdrop, SIDE } from "../interiors/floor.ts";
import { TILE } from "./belts.ts";
import { glow } from "./clockwork.ts";
import { gear } from "./machines.ts";
import { skyline, strut } from "./skyline.ts";
import { beacon, copper, hazard, plate, steel, trim, truss } from "./steel.ts";

function deck(g: Ctx, w: number, h: number, hall: Hall, r: () => number) {
  const { plate: colour, stripe, rim, lamp } = trim[hall];
  R(g, 0, 0, w, h, rim);
  for (let y = 16; y < h - 16; y += 32)
    for (let x = 16; x < w - 16; x += 32) {
      const high = Math.min(h - y - 16, 32);
      R(g, x, y, 31, high - 1, colour);
      R(g, x, y, 31, high - 1, r() > 0.52 ? "#090e2021" : "#bbbbe217");
      R(g, x, y, 30, 1, "#e0e6f02e");
      R(g, x, y, 1, high - 2, "#acb8d122");
      R(g, x, y + high - 2, 31, 1, "#1c102940");
      for (const a of [2, 27])
        for (const b of [2, high - 5]) {
          R(g, x + a, y + b, 2, 2, "#1b142958");
          R(g, x + a, y + b, 1, 1, "#d1e1ea42");
        }
      for (let i = 0; i < 5; i++) {
        const u = x + Math.floor(r() * 20),
          v = y + Math.floor(r() * (high - 6)) + 3;
        R(g, u, v, Math.floor(r() * 9) + 1, 1, i % 2 ? "#1b14292b" : "#d4acc117");
      }
    }
  // The posts along the outer tile line up with the conveyor mouths.
  for (let y = 0; y < h; y += 16)
    for (let x = 0; x < w; x += 16) {
      if (x > 0 && y > 0 && x < w - 16 && y < h - 16) continue;
      R(g, x, y, 16, 16, steel[0]);
      R(g, x, y, 15, 14, steel[2]);
      R(g, x + 1, y + 1, 13, 12, steel[1]);
      for (let k = 3; k < 14; k += 3) R(g, x + 2, y + k, 11, 2, steel[0]);
      if ((x + y) % 48 === 0) R(g, x + 4, y + 1, 7, 1, lamp);
    }
  const pad = 96,
    low = Math.min(208, h - 16);
  const mid = w / 2;
  // Worn safety paint around the first work bay.
  R(g, mid - pad, 18, pad * 2, low - 20, "#0c182e2f");
  for (const s of [-1, 1]) {
    g.save();
    g.translate(mid, 0);
    g.scale(s, 1);
    R(g, pad - 4, 38, 2, low - 58, stripe + "44");
    for (const y of [20, low - 26]) {
      R(g, pad - 5, y, 4, 20, stripe + "ae");
      hazard(g, pad - 34, y === 20 ? 20 : low - 10, 4, stripe);
    }
    for (let y = 32; y < h - 16; y += 64) {
      R(g, mid - 25, y, 5, 39, rim);
      for (let i = 0; i < 5; i++) R(g, mid - 24, y + 3 + i * 8, 3, 4, i === 1 ? lamp : stripe + "70");
    }
    g.restore();
  }
  const depth = g.createLinearGradient(0, 0, 0, h);
  depth.addColorStop(0, "#140e209f");
  depth.addColorStop(0.23, "#121c3000");
  depth.addColorStop(0.75, "#121c3000");
  depth.addColorStop(1, "#0b132683");
  g.fillStyle = depth;
  g.fillRect(0, 0, w, h);
}

function gantry(g: Ctx, w: number, hall: Hall) {
  const mid = w / 2;
  const { lamp, pipe, stripe } = trim[hall];
  const hot = hall === "foundry" || hall === "launch";
  const metal = hot ? copper : steel;
  R(g, -9, -85, w + 18, 10, INK);
  for (let x = mid - 352; x < w; x += 64) plate(g, x, -84, 64, 8, metal);
  for (let x = mid - 320; x < w; x += 128) {
    if (x < 0) continue;
    // The shafts through the high windows catch on the seams of the metalwork.
    const light = g.createLinearGradient(0, 0, 0, 145);
    light.addColorStop(0, (hall === "foundry" ? "#ff8739" : hall === "launch" ? "#ffe7a1" : lamp) + "59");
    light.addColorStop(1, lamp + "00");
    g.fillStyle = light;
    for (let y = 0; y < 145; y++) {
      if (y % 42 < 3) continue;
      for (let i = -2; i < 2; i++) g.fillRect(x + Math.floor(y / 3) + i * 13, y, 11, 1);
    }
    for (const dx of [-28, 28]) {
      R(g, x + dx, -75, 2, 59, steel[1]);
      R(g, x + dx, -75, 1, 59, pipe + "91");
    }
    R(g, x - 53, -60, 106, 2, steel[1]);
    R(g, x - 53, -59, 106, 1, "#f7d8ac6a");
    if (hall === "signal") {
      for (const sign of [-1, 1])
        for (let i = 0; i < 28; i++) {
          const d = 26 - Math.floor(Math.sqrt(28 * 28 - i * i));
          R(g, x + sign * i, -77, sign, d, steel[1]);
          R(g, x + sign * i, -77 + d, sign, 2, pipe);
        }
    }
  }
  for (let x = mid - 256; x <= w; x += 128) {
    if (x < 0) continue;
    for (const sign of [-1, 1]) {
      strut(g, x, -46, 27 * sign, -29, 5, INK);
      strut(g, x + 1, -46, 27 * sign, -29, 2, metal[3]);
      strut(g, x + 1, -46, 27 * sign, -29, 1, metal[4]);
    }
    if (x === mid && hall !== "foundry") continue;
    truss(g, x, -76, 61, hot);
    for (const y of [-73, -34]) plate(g, x - 9, y, 19, 7, metal);
    if (x !== mid) {
      for (const dx of [-21, 16]) {
        R(g, x + dx, -74, 2, 23, INK);
        R(g, x + dx + 1, -74, 1, 20, pipe);
      }
      plate(g, x - 25, -56, 48, 8);
      R(g, x - 22, -51, 42, 3, lamp);
      R(g, x - 18, -51, 34, 2, CREAM);
      glow(g, x, -47, 34, lamp + "8f");
    }
  }
  // The catwalk has open railings above the sill.
  R(g, 0, -20, w, 2, INK);
  R(g, 0, -20, w, 1, stripe);
  R(g, 0, -14, w, 1, INK);
  for (let x = 3; x < w; x += 12) R(g, x, -20, 2, 12, steel[1]);
  R(g, 0, -10, w, 10, INK);
  for (let x = 0; x < w; x += 32) {
    plate(g, x, -9, 32, 8);
    if (x % 64 === 0) hazard(g, x + 8, -7, 2, stripe);
  }
  R(g, 0, -11, w, 2, metal[4]);
}

function trench(g: Ctx, h: number, hall: Hall) {
  const { lamp, pipe, stripe } = trim[hall];
  R(g, 0, -84, SIDE, h + 96, "#16182a");
  for (let y = -48; y < h + 28; y += 76) {
    gear(g, 45, y, 29, 25, 0, steel[2], steel[1]);
    gear(g, 74, y + 27, 15, 13, 0, steel[2], steel[1]);
    R(g, 0, y + 33, 90, 7, INK);
    hazard(g, 23, y + 34, 8, stripe);
  }
  for (const x of [18, 30, 73]) {
    R(g, x, -79, 10, h + 80, INK);
    R(g, x + 1, -79, 6, h + 80, steel[3]);
    R(g, x + 2, -79, 2, h + 80, pipe);
    for (let y = -67; y < h; y += 56) plate(g, x - 1, y, 12, 6);
  }
  const edge = g.createLinearGradient(0, 0, SIDE, 0);
  edge.addColorStop(0, "#100e1d20");
  edge.addColorStop(0.83, "#120e1c");
  g.fillStyle = edge;
  g.fillRect(0, -84, SIDE, h + 96);
  R(g, 0, -84, 14, h + 95, INK);
  R(g, 1, -84, 10, h + 95, steel[2]);
  R(g, 2, -84, 2, h + 95, steel[4]);
  for (let y = -62; y < h - 4; y += 80) {
    plate(g, -2, y, 18, 14);
    beacon(g, 7, y + 6, lamp);
  }
}

export function factoryFloor(w: number, h: number, hall: Hall, seed: number) {
  const { c, g } = backdrop(w, h);
  const width = w * TILE,
    height = h * TILE,
    mid = width / 2;
  deck(g, width, height, hall, rng(seed));
  skyline(g, width, hall, seed);
  gantry(g, width, hall);
  for (const s of [-1, 1]) {
    g.save();
    g.translate(s === 1 ? width : 0, 0);
    g.scale(s, 1);
    trench(g, height, hall);
    g.restore();
  }
  for (let x = 0; x < width; x += 32) plate(g, x, height, 32, 10);
  // A lit lift leading back to the yard.
  R(g, mid - 20, height - 6, 40, 33, INK);
  for (let i = 0; i < 6; i++) plate(g, mid - 16, height - 3 + i * 4, 32, 6);
  for (const x of [mid - 22, mid + 16]) {
    R(g, x, height - 8, 6, 36, steel[1]);
    beacon(g, x + 3, height - 6, trim[hall].lamp);
  }
  hazard(g, mid - 16, height + 20, 4);
  for (let i = 0; i < 6; i++) R(g, mid - 6 + i, height - 28 + i, 12 - i * 2, 1, CREAM);
  return c;
}
