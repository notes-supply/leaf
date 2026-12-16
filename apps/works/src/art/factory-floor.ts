/** The deck stays clear for the player's line. Everything on the wall, the
 * walkways and down in the service trenches is painted once, at art scale. */
import { CREAM, INK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";

import type { Hall } from "../era.ts";
import { backdrop, SIDE } from "../interiors/floor.ts";
import { TILE } from "./belts.ts";
import { gantry } from "./gantry.ts";
import { gear } from "./machines.ts";
import { skyline } from "./skyline.ts";
import { beacon, copper, hazard, plate, steel, trim } from "./steel.ts";

function deck(g: Ctx, w: number, h: number, hall: Hall, r: () => number, live: boolean) {
  const { plate: colour, stripe, rim, lamp } = trim[hall];
  R(g, 0, 0, w, h, rim);
  // Cut the odd panel in the middle so the seams mirror across both axes.
  const panel = (x: number, span: number) =>
    live && x === span / 2 - 24 ? 48 : live && x === span / 2 - 8 ? 16 : Math.min(span - x - 16, 32);
  for (let y = 16; y < h - 16; y += panel(y, h))
    for (let x = 16; x < w - 16; x += panel(x, w)) {
      const high = panel(y, h),
        wide = panel(x, w);
      R(g, x, y, wide - 1, high - 1, colour);
      R(g, x, y, wide - 1, high - 1, r() > 0.52 ? "#090e2021" : "#bbbbe217");
      R(g, x, y, wide - 2, 1, "#e0e6f02e");
      R(g, x, y, 1, high - 2, "#acb8d122");
      R(g, x, y + high - 2, wide - 1, 1, "#1c102940");
      for (const a of [2, wide - 5])
        for (const b of [2, high - 5]) {
          R(g, x + a, y + b, 2, 2, "#1b142958");
          R(g, x + a, y + b, 1, 1, "#d1e1ea42");
        }
      for (let i = 0; i < 5; i++) {
        const u = x + Math.floor(r() * (wide - 12)),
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
  if (live) {
    // Leave the entire floor to the member. Mark only its outer corners.
    for (const x of [18, w - 36]) for (const y of [17, h - 21]) hazard(g, x, y, 2, stripe);
  } else {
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
  }
  const depth = g.createLinearGradient(0, 0, 0, h);
  depth.addColorStop(0, "#140e209f");
  depth.addColorStop(0.23, "#121c3000");
  depth.addColorStop(0.75, "#121c3000");
  depth.addColorStop(1, "#0b132683");
  g.fillStyle = depth;
  g.fillRect(0, 0, w, h);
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

/** Copper rails tuck under the belt mouths. The lamps, bolt plates and cable
 * anchor points are all in the wall, leaving every tile of the deck usable. */
function rails(g: Ctx, w: number, h: number, hall: Hall) {
  const { c, g: on } = makeCanvas(w, h);
  for (const y of [8, h - 8]) {
    R(g, 8, y - 3, w - 16, 7, INK);
    R(g, 8, y - 2, w - 16, 4, copper[2]);
    R(g, 8, y - 2, w - 16, 1, copper[4]);
    R(on, 8, y, w - 16, 1, copper[5]);
    for (let x = 24; x < w - 8; x += 32) plate(g, x - 2, y - 4, 5, 9);
  }
  for (const x of [8, w - 8]) {
    R(g, x - 3, 8, 7, h - 16, INK);
    R(g, x - 2, 8, 4, h - 16, copper[2]);
    R(g, x - 2, 8, 1, h - 16, copper[4]);
    R(on, x, 8, 1, h - 16, copper[5]);
    for (let y = 24; y < h - 8; y += 32) plate(g, x - 4, y - 2, 9, 5);
    for (const y of [8, h - 8]) {
      plate(g, x - 8, y - 8, 16, 16, copper);
      R(g, x - 5, y - 5, 10, 11, steel[0]);
      for (const [dy, dx, len] of [
        [-4, -1, 4],
        [-3, -1, 3],
        [-2, -2, 3],
        [-1, -3, 6],
        [0, -3, 6],
        [1, 0, 2],
        [2, -1, 2],
        [3, -2, 2],
      ] as const) {
        R(g, x + dx, y + dy, len, 1, steel[3]);
        R(on, x + dx, y + dy, len, 1, trim[hall].lamp);
      }
    }
  }
  // Alignment marks, worn into the paint, not a piece on the centre tile.
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const x = w / 2 + sx * 7,
        y = h / 2 + sy * 7;
      R(g, x, y, -sx * 4, 1, CREAM + "78");
      R(g, x, y, 1, -sy * 4, CREAM + "78");
    }
  return c;
}

export function factoryFloor(w: number, h: number, hall: Hall, seed: number, live: false | "socket" | "walls" = false) {
  const { c, g } = backdrop(w, h);
  const width = w * TILE,
    height = h * TILE,
    mid = width / 2;
  deck(g, width, height, hall, rng(seed), !!live);
  skyline(g, width, hall, seed);
  const { overhead, sunlight, lights } = gantry(g, width, hall);
  for (const s of [-1, 1]) {
    g.save();
    g.translate(s === 1 ? width : 0, 0);
    g.scale(s, 1);
    trench(g, height, hall);
    g.restore();
  }
  for (let x = 0; x < width; x += 32) plate(g, x, height, Math.min(32, width - x), 10);
  const power = live === "walls" ? rails(g, width, height, hall) : null;
  if (live === "socket") {
    const x = (w >> 1) * TILE + 8,
      y = (h >> 1) * TILE + 8;
    R(g, x - 6, y - 6, 12, 12, steel[1]);
    R(g, x - 5, y - 5, 10, 10, steel[2]);
    for (let i = 0; i < 4; i++) {
      R(g, x - Math.floor(i / 2), y - 4 + i, 3, 1, CREAM);
      R(g, x - Math.floor(i / 2), y + i, 2, 1, trim[hall].stripe);
    }
  }
  if (live) {
    for (let i = (width % 32) / 2; i + 32 <= width; i += 32) hazard(g, i + 8, height + 2, 2, trim[hall].stripe);
  } else {
    // A lit lift leading back to the yard.
    R(g, mid - 20, height - 6, 40, 33, INK);
    for (let i = 0; i < 6; i++) plate(g, mid - 16, height - 3 + i * 4, 32, 6);
    for (const x of [mid - 22, mid + 16]) {
      R(g, x, height - 8, 6, 36, steel[1]);
      beacon(g, x + 3, height - 6, trim[hall].lamp);
    }
    hazard(g, mid - 16, height + 20, 4);
    for (let i = 0; i < 6; i++) R(g, mid - 6 + i, height - 28 + i, 12 - i * 2, 1, CREAM);
  }
  return { floor: c, overhead, sunlight, lights, power };
}
