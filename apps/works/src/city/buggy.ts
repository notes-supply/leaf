import type { Finish } from "@sequoia-leaf/country/city/buggy.ts";
/** The same chassis seen from every bearing. Bake the two planes either side of the
 * driver's seat separately so every skin fits without keeping per-member pictures. */
import { patterns, unmarkedModel, type VehicleId } from "@sequoia-leaf/factory/field.ts";
import { BARK, CREAM, GOLD, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { CLAY, HULL, IRON, spr, type Sprite, STEEL } from "../art/pal.ts";
import type { Ramp } from "./woodwork.ts";

const coats: Record<Finish, Ramp> = {
  Cherry: CLAY,
  Juniper: ["#194348", "#286562", "#448781", "#78b6a2"],
  Marigold: ["#703a21", "#b25828", "#e49435", "#f8c763"],
};
const rubber = [INK, "#231d29", "#39333d", "#4a4450"] as const;
const frame = [IRON[0], IRON[2], IRON[4], STEEL[2]] as const;
const chrome = [HULL[1], HULL[2], HULL[3], HULL[4]] as const;
const leather = [BARK[0], BARK[1], BARK[3], BARK[4]] as const;
const lights = [GOLD[0], GOLD[2], CREAM, CREAM] as const;
const stop = [CLAY[0], CLAY[2], CLAY[2], GOLD[1]] as const;
const trim = [PAPER[0], PAPER[1], PAPER[2], CREAM] as const;

const width = 44,
  depth = 30,
  high = 28;
const index = (x: number, y: number, z: number) => x + 22 + (y + 15 + z * depth) * width;
const bodies = new Map<VehicleId, Uint8Array>();
function chassis(model: VehicleId) {
  const cached = bodies.get(model);
  if (cached) return cached;
  const parts = new Uint8Array(width * depth * high);
  const paint = 1,
    tyre = 2,
    pipe = 3,
    steel = 4,
    seat = 5,
    head = 6,
    tail = 7,
    stripe = 8;
  function box(x: number, y: number, z: number, w: number, d: number, h: number, colour: number) {
    for (let k = z; k < z + h; k++)
      for (let j = y; j < y + d; j++) {
        const i = index(x, j, k);
        parts.fill(colour, i, i + w);
      }
  }
  patterns[model].vehicle.body.shape({ box, paint, tyre, pipe, steel, seat, head, tail, stripe });
  bodies.set(model, parts);
  return parts;
}

export const headings = 32;
export const bearing = (angle: number) => (Math.round((angle * headings) / (2 * Math.PI)) + headings) % headings;
export interface Axles {
  rear: Sprite;
  front: Sprite;
}
const side = 52,
  ox = 26,
  oy = 32;
/** Orthographic rays through the kit's pixel grid. Neighbour samples light the top and the west face.
 * A heading is drawn once, regardless of how many drivers are in view. */
export function axles(model: VehicleId, colour: Finish, heading: number): Axles {
  const parts = chassis(model);
  const angle = (heading * 2 * Math.PI) / headings,
    c = Math.cos(angle),
    s = Math.sin(angle);
  const colours = [rubber, coats[colour], rubber, frame, chrome, leather, lights, stop, trim];
  const rear = makeCanvas(side, side),
    front = makeCanvas(side, side);
  const mask = new Uint8Array(side * side);
  const stride = depth * width;
  for (let v = -28; v < 15; v++)
    for (let u = -23; u <= 23; u++) {
      for (let d = Math.min(23, (v + 23) / 0.56); d >= Math.max(-23, (v - 0.5) / 0.56); d -= 0.5) {
        const x = Math.round(c * u + s * d),
          y = Math.round(c * d - s * u),
          z = Math.round((0.56 * d - v) / 0.83);
        if (Math.abs(x) > 20 || Math.abs(y) > 13 || z < 0 || z >= high) continue;
        const i = index(x, y, z),
          part = parts[i];
        if (!part) continue;
        const swatch = colours[part] ?? rubber;
        const lit = !parts[i + stride];
        const edge = !parts[i + (c >= 0 ? -1 : 1)] || !parts[i + (s >= 0 ? width : -width)];
        const ink = swatch[lit ? (edge ? 3 : 2) : edge ? 1 : 0];
        const near = d > 2 || z <= 5;
        const a = ox + u,
          b = oy + v;
        mask[a + side * b] = near ? 2 : 1;
        R(near ? front.g : rear.g, a, b, 1, 1, ink);
        break;
      }
    }
  for (let i = side; i < mask.length - side; i++) {
    if (mask[i]) continue;
    const edge = mask[i - 1] || mask[i + 1] || mask[i - side] || mask[i + side];
    if (edge) R(edge === 2 ? front.g : rear.g, i % side, Math.floor(i / side), 1, 1, INK);
  }
  return { rear: spr(rear.c, ox, oy), front: spr(front.c, ox, oy) };
}

export function sample(colour: Finish, model: VehicleId = unmarkedModel()): HTMLCanvasElement {
  const { rear, front } = axles(model, colour, 3);
  const { g, c } = makeCanvas(48, 34);
  g.drawImage(rear.c, -2, -10);
  g.drawImage(front.c, -2, -10);
  return c;
}
