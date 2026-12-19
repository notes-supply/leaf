import type { Animation } from "@sequoia-leaf/core/craft.ts";
import type { Fixture, Interior } from "@sequoia-leaf/core/places.ts";
import type { Plan } from "@sequoia-leaf/country/city/plan.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { brush } from "../art/brush.ts";
import { CLAY, IRON, LILAC, type Sprite, STEEL } from "../art/pal.ts";
import { bar, boards, bookshelf, dial, lamp, planter, pool, type Ramp } from "./woodwork.ts";

export interface Layer {
  feet: number;
  hz: number;
  frames: readonly Sprite[];
}
export interface RoomArt {
  base: Sprite;
  layers: Layer[];
}

export function detail(p: Plan, left: number, top: number, w: number, h: number, paint: (g: Ctx) => void): Sprite {
  const { c, g } = makeCanvas(w, h);
  if (p.mirror) {
    g.translate(w, 0);
    g.scale(-1, 1);
  }
  paint(g);
  return { c, ax: p.w / 2 - (p.mirror ? p.w - left - w : left), ay: p.h - top };
}

export function animation(p: Plan, layers: Layer[], feet: number, offset = 0): Animation {
  return (u, v, w, h, count, hz, draw) => {
    const frames = Array.from({ length: count }, (_, i) => detail(p, u + offset, v, w, h, (g) => draw(brush(g), i)));
    layers.push({ feet, hz, frames });
  };
}

export function fitting(p: Plan, layers: Layer[], f: Fixture, supper: boolean, colour: Ramp, stage: number) {
  const { x, y, w, h } = f;
  const left = Math.max(x - 15, 0),
    top = Math.max(y - 33, 0);
  const feet = y + h;
  const still = layers.length;
  const frame = detail(p, left, top, Math.min(p.w, x + w + 15) - left, Math.min(p.h, feet + 15) - top, (g) => {
    g.translate(-left, -top);
    const desk: Interior = {
      ...brush(g),
      supper,
      stage,
      colour,
      metal: STEEL,
      clay: CLAY,
      iron: IRON,
      violet: LILAC,
      rail: (u, v, width, height) => bar(g, u, v, width, height),
      boards: (u, v, width, height, size) => boards(g, u, v, width, height, size),
      shelves: (u, v, width) => bookshelf(g, u, v, width),
      clock: (u, v) => dial(g, u, v),
      lamp: (u, v) => lamp(g, u, v),
      flowers: (u, v, width) => planter(g, u, v, width),
      light: (u, v, r) => pool(g, u, v, r),
      animation: animation(p, layers, feet),
    };
    R(g, x - 1, y + 4, w + 4, h - 1, "#1b0e2545");
    f.kind.draw(desk, x, y, w, h);
  });
  layers.splice(still, 0, { feet, hz: 0, frames: [frame] });
}
