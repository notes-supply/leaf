import { type Dir, POSE } from "@sequoia-leaf/core/poses.ts";
import type { Hat } from "@sequoia-leaf/country/city/neighbours.ts";
import {
  arms,
  dressed,
  fitOf,
  type Inks,
  isWeapon,
  type Outfit,
  type Weapon,
  type Worn,
} from "@sequoia-leaf/factory/field.ts";
import { BARK, CORAL, CREAM, GOLD, GREEN, INK } from "@sequoia-leaf/kit/palette.ts";
import { outlineInPlace, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { brush } from "../art/brush.ts";
import { glint } from "../art/outfit.ts";
import { CLAY, IRON, LILAC, PAL, type Sprite, STEEL, TEAL } from "../art/pal.ts";
export function inks(g: Ctx): Inks {
  return { ...brush(g), CLAY, IRON, LILAC, STEEL, TEAL, ink: (k) => PAL[k] ?? INK };
}
const cache = new Map<string, Sprite>();
const make = (
  key: string,
  w: number,
  h: number,
  ax: number,
  ay: number,
  paint: (g: Ctx) => void,
  edge = false,
): Sprite => {
  const had = cache.get(key);
  if (had) return had;
  const { c, g } = makeCanvas(w, h);
  g.translate(ax, ay);
  paint(g);
  if (edge) outlineInPlace(c, g, INK);
  const s = { c, ax, ay };
  cache.set(key, s);
  return s;
};

export function headwear(h: Hat): Sprite {
  return make(
    h,
    20,
    14,
    10,
    9,
    (g) => {
      if (h === "pine") {
        R(g, -5, -3, 10, 5, GREEN[1]);
        R(g, -4, -4, 8, 2, GREEN[3]);
        R(g, -4, -6, 5, 3, GREEN[2]);
        R(g, -6, -6, 4, 2, GREEN[2]);
        R(g, -6, -5, 2, 2, GOLD[1]);
        R(g, -3, -5, 3, 1, GREEN[4]);
        R(g, -5, 0, 10, 1, GREEN[3]);
      } else if (h === "rust") {
        R(g, -5, -2, 10, 3, CLAY[1]);
        R(g, -4, -4, 8, 3, CLAY[1]);
        R(g, -3, -4, 5, 1, CORAL);
        R(g, -5, 0, 11, 2, CLAY[0]);
        R(g, -5, 0, 10, 1, CORAL);
      } else {
        R(g, -4, -3, 8, 4, GOLD[0]);
        R(g, -3, -4, 6, 2, GOLD[1]);
        R(g, -4, -1, 8, 1, BARK[2]);
        R(g, -7, 0, 14, 2, GOLD[1]);
        R(g, -6, 0, 7, 1, GOLD[2]);
        R(g, 4, -3, 2, 2, GREEN[3]);
      }
      R(g, -3, -2, 2, 1, CREAM);
    },
    true,
  );
}
export const hatHeight = (dir: Dir, pose: number) =>
  18 - (pose === POSE.sit ? (dir === 0 ? 2 : 5) : pose === POSE.air ? -1 : pose === POSE.breath ? 1 : 0);

/** Cloth follows the kit skin's shoulder, hip and separated feet. The plain shirt
 * leaves the member's whole skin showing, including their own sleeves. */
export function clothing(gear: Outfit, dir: Dir, pose: number): Sprite | null {
  const { appearance, layers } = dressed(gear);
  if (!layers.length) return null;
  return make(appearance + ":" + dir + ":" + pose, 18, 26, 9, 23, (g) => {
    const side = dir === 1 || dir === 2;
    const back = dir === 3;
    const left = pose === 1 ? 1 : pose === 4 ? 2 : pose === 6 ? 1 : 0;
    const right = pose === 2 ? 1 : pose === 5 ? 2 : pose === 6 ? 1 : 0;
    const body = {
      dir,
      side,
      back,
      left,
      right,
      y: 7 - hatHeight(dir, pose),
      sitting: pose === POSE.sit,
      air: pose === POSE.air,
    };
    const pen = inks(g);
    for (const layer of layers) {
      g.save();
      layer(pen, body);
      g.restore();
    }
  });
}
function angled(g: Ctx, w: Weapon, radians: number) {
  const shape = make("cut" + w, 28, 28, 14, 14, (ink) => arms[w].paint(inks(ink), glint(w)));
  g.imageSmoothingEnabled = false;
  g.rotate(radians);
  g.drawImage(shape.c, -14, -14);
}
export function equipmentIcon(p: Worn): HTMLCanvasElement {
  return make(
    "card" + p,
    28,
    28,
    14,
    15,
    (g) => {
      if (isWeapon(p)) {
        g.translate(-1, 1);
        angled(g, p, Math.PI / 4);
      } else fitOf(p).icon?.(inks(g));
    },
    true,
  ).c;
}

export function weapon(w: Weapon, angle: number): Sprite {
  const index = (Math.round((angle / Math.PI) * 16) + 64) % 32;
  return make(
    w + index,
    36,
    36,
    18,
    18,
    (g) => {
      angled(g, w, Math.PI / 2 + (index * Math.PI) / 16);
    },
    true,
  );
}
