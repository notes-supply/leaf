/** The same chassis seen from every bearing. Bake the two planes either side of the
 * driver's seat separately so every skin fits without keeping per-member pictures. */
import type { Finish } from "@sequoia-leaf/country/city/buggy.ts";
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
function chassis() {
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
  // Tub, strapped seat and a vented engine cover. The nose is narrower than the rear.
  box(-15, -7, 4, 30, 15, 3, pipe);
  box(-14, -7, 7, 10, 15, 4, paint);
  for (let i = 0; i < 4; i++) box(-12, -5 + 3 * i, 11, 6, 1, 1, pipe);
  box(-5, -5, 7, 10, 11, 1, seat);
  box(-5, -5, 8, 2, 11, 7, seat);
  box(-4, -3, 9, 2, 1, 5, pipe);
  box(-4, 3, 9, 2, 1, 5, pipe);
  box(5, -6, 7, 10, 13, 4, paint);
  box(6, -1, 11, 9, 3, 1, stripe);
  box(15, -3, 6, 1, 7, 4, tyre);
  box(4, -5, 11, 1, 11, 2, pipe);
  for (let y = -2; y <= 2; y += 2) box(16, y, 7, 1, 1, 3, steel);
  for (const s of [-1, 1]) {
    // Wide tyres, inset alloy hubs, fenders and a running board.
    for (const hub of [-11, 11]) {
      for (let x = -5; x <= 5; x++)
        for (let z = -5; z <= 5; z++) {
          const d = x * x + z * z;
          if (d > 29) continue;
          box(hub + x, s * 10 - 2, z + 5, 1, 5, 1, tyre);
          if (d < 10) box(hub + x, s * 13, z + 5, 1, 1, 1, d < 3 ? steel : pipe);
        }
      box(hub - 5, s * 9 - 2, 11, 11, 5, 1, paint);
      box(hub - 3, s * 9 - 2, 12, 7, 5, 1, paint);
      box(hub - 4, s * 11, 10, 9, 1, 1, pipe);
    }
    box(-6, s * 7 - 1, 6, 13, 3, 3, paint);
    box(-5, s * 8, 9, 11, 1, 1, steel);
    box(-5, s * 9, 4, 11, 1, 1, pipe);
    box(-2, s * 8, 7, 4, 1, 1, stripe);
    // Roll hoop and rear braces.
    box(-6, s * 6 - 1, 10, 2, 2, 12, pipe);
    for (let i = 0; i < 9; i++) box(-13 + i, s * 6, 12 + i, 2, 1, 2, pipe);
    box(-6, s * 6 - 1, 19, 2, 2, 3, steel);
    box(15, s * 5 - 1, 8, 2, 3, 3, pipe);
    box(16, s * 5 - 1, 9, 2, 3, 2, head);
    box(-15, s * 5 - 1, 8, 2, 3, 2, tail);
    box(13, s * 4, 4, 6, 2, 2, pipe);
  }
  box(-6, -6, 21, 2, 13, 2, pipe);
  box(-6, -5, 22, 2, 11, 1, steel);
  box(18, -7, 5, 2, 15, 1, steel);
  box(-18, -7, 5, 2, 15, 1, pipe);
  // A spare rides upright on the back.
  for (let y = -5; y <= 5; y++)
    for (let z = -5; z <= 5; z++) {
      const d = y * y + z * z;
      if (d <= 26) box(-18, y, 11 + z, 4, 1, 1, d < 9 ? (d < 2 ? steel : pipe) : tyre);
    }
  return parts;
}
const parts = chassis();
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
export function axles(colour: Finish, heading: number): Axles {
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

export function sample(colour: Finish): HTMLCanvasElement {
  const { rear, front } = axles(colour, 3);
  const { g, c } = makeCanvas(48, 34);
  g.drawImage(rear.c, -2, -10);
  g.drawImage(front.c, -2, -10);
  return c;
}
