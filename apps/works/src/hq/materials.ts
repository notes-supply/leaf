/** A material is a small repeating surface. Keep its grain in building
 * coordinates, so a wall can come out without a stripe where it stood. */
import type { Flooring, Mosaic, Tile } from "@sequoia-leaf/core/interiors.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, pick, rng } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";

export const materials: Record<Flooring, string> = {
  oak: "Oak",
  birch: "Birch",
  walnut: "Walnut",
  checker: "Chequer",
  limestone: "Limestone",
  slate: "Slate",
  terracotta: "Terracotta",
  woven: "Wool",
};

const repeat = TILE * 16;
const woods = {
  oak: ["#986045", "#a46a4b", "#a56949", "#aa6e4a", "#a46747"],
  birch: ["#b9835c", "#c99167", "#c58d65", "#cb9168", "#ce986c"],
  walnut: ["#623c39", "#714541", "#6e413c", "#764842", "#71453e"],
} as const;
const stone = {
  limestone: ["#a7957d", "#b8a58d", "#baa992", "#b7a58f", "#beac92"],
  slate: ["#48565c", "#536469", "#56686b", "#556468", "#56666a"],
  terracotta: ["#934d3d", "#a75a44", "#a95d46", "#ab6048", "#a55a45"],
  checker: ["#675656", "#aa9276", "#55696a"],
} as const;

function surface(key: Flooring) {
  const { c, g } = makeCanvas(repeat, repeat);
  const random = rng(297);
  if (key === "woven") {
    R(g, 0, 0, repeat, repeat, "#35545b");
    for (let i = 0; i < 1900; i++)
      R(g, Math.floor(random() * repeat), Math.floor(random() * repeat), 2, 1, i % 3 ? "#304d55" : "#435e61");
  } else if (key === "oak" || key === "walnut" || key === "birch") {
    const [seam, ...shades] = woods[key];
    R(g, 0, 0, repeat, repeat, seam);
    for (let y = 0; y < repeat; y += TILE) {
      const offset = Math.floor(random() * 56);
      for (let x = -offset; x < repeat - offset; x += 64) {
        const colour = pick(shades, random());
        const mark = Math.floor(random() * 40) + 4;
        // Repeat the fragment that starts across the seam with the same grain.
        for (const a of x < 0 ? [x, x + repeat] : [x]) {
          R(g, a, y + 1, 63, 15, colour);
          R(g, a, y + 1, 62, 1, "#ffcf842e");
          R(g, a + 1, y + 2, 1, 13, "#ffe19f12");
          R(g, a + mark, y + 5, 16, 1, "#71322d27");
          R(g, a + mark + 5, y + 6, 7, 1, "#ffd88414");
          R(g, a + 6, y + 11, 21, 1, "#efab701c");
          if (mark % 4 === 0) {
            R(g, a + mark, y + 9, 11, 1, "#652e2a38");
            R(g, a + mark + 4, y + 8, 4, 3, "#652e2a30");
            R(g, a + mark + 3, y + 11, 7, 1, "#ffe49325");
          }
        }
      }
    }
  } else {
    const [seam, ...shades] = stone[key];
    const step = key === "limestone" || key === "slate" ? TILE * 2 : TILE;
    R(g, 0, 0, repeat, repeat, seam);
    for (let y = 0; y < repeat; y += step)
      for (let x = 0; x < repeat; x += step) {
        const colour =
          key === "checker" ? (((x + y) / step) % 2 ? stone.checker[1] : stone.checker[2]) : pick(shades, random());
        R(g, x, y, step - 1, step - 1, colour);
        R(g, x + 1, y, step - 3, 1, "#fff5ce2d");
        R(g, x, y + 1, 1, step - 3, "#fff5ce1c");
        for (let i = 0; i < step / 4; i++)
          R(
            g,
            x + 2 + Math.floor(random() * (step - 6)),
            y + 2 + Math.floor(random() * (step - 5)),
            2,
            1,
            i % 2 ? "#451f301d" : "#fff2c918",
          );
      }
  }
  return c;
}

const cache = new Map<Flooring, HTMLCanvasElement>();
const wrap = (n: number) => ((n % repeat) + repeat) % repeat;

export function material(g: Ctx, key: Flooring, x: number, y: number, u: number, v: number) {
  let picture = cache.get(key);
  if (!picture) {
    picture = surface(key);
    cache.set(key, picture);
  }
  g.drawImage(picture, wrap(u * TILE), wrap(v * TILE), TILE, TILE, x, y, TILE, TILE);
}

export function flooring(g: Ctx, key: Flooring, w: number, h: number, origin: Tile, patches?: Mosaic) {
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) material(g, patches?.[j]?.[i] ?? key, i * TILE, j * TILE, origin.x + i, origin.y + j);
}
