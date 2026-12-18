import type { Brush } from "@sequoia-leaf/core/craft.ts";
import * as colours from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

export function stitch(g: Ctx, x: number, y: number, u: number, v: number, shade: string, size = 1) {
  const n = Math.max(Math.abs(x - u), Math.abs(y - v), 1);
  for (let i = 0; i <= n; i++)
    R(g, Math.round(x + ((u - x) * i) / n), Math.round(y + ((v - y) * i) / n), size, size, shade);
}

export function brush(g: Ctx): Brush {
  return {
    ...colours,
    rect: (...p) => R(g, ...p),
    oval: (...p) => ell(g, ...p),
    line: (...p) => stitch(g, ...p),
    save: () => g.save(),
    restore: () => g.restore(),
    translate: (x, y) => g.translate(x, y),
    scale: (x, y) => g.scale(x, y),
  };
}
