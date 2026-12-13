/** A little stand of trees is tall enough to read even on an islet in the corner.
 * From dark to light: the basalt, the turf and the canopy in each country. */
import { CREAM, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { strut } from "./skyline.ts";

export const GROVES = [
  {
    tree: "fir",
    rock: ["#22213f", "#443263", "#75558a", "#b67486"],
    grass: ["#15464c", "#287369", "#65b66b", "#c7dc75"],
    leaf: ["#152f40", "#165256", "#2a9464", "#90d774"],
  },
  {
    tree: "blossom",
    rock: ["#291d4b", "#49306c", "#75588f", "#d891a2"],
    grass: ["#23465c", "#377879", "#68b998", "#dbd381"],
    leaf: ["#57284f", "#a63f68", "#f38299", "#ffd8c1"],
  },
  {
    tree: "mushroom",
    rock: ["#202448", "#333661", "#455d94", "#708fd1"],
    grass: ["#2e2f55", "#624a8d", "#a873bd", "#f1a4c1"],
    leaf: ["#341f4a", "#a73a52", "#fc7149", "#fff1ac"],
  },
  {
    tree: "snow",
    rock: ["#172441", "#30426a", "#526fac", "#82c3d6"],
    grass: ["#215870", "#5a9eb2", "#a4dbe5", "#f1fff8"],
    leaf: ["#182e4a", "#285381", "#66bad9", "#fafff7"],
  },
  {
    tree: "amber",
    rock: ["#332044", "#662e48", "#a3554d", "#de825a"],
    grass: ["#6e3c3a", "#ac653e", "#e59a50", "#ffdb76"],
    leaf: ["#56253b", "#aa323a", "#f77332", "#ffcb47"],
  },
  {
    tree: "crystal",
    rock: ["#251840", "#483177", "#834d9e", "#df8adb"],
    grass: ["#1b4754", "#2b7774", "#5cb3a2", "#a6ebc6"],
    leaf: ["#273160", "#4369a0", "#47c3d3", "#c1fffb"],
  },
] as const;
export type Grove = (typeof GROVES)[number];

export function plant(g: Ctx, grove: Grove, x: number, y: number, h: number, rand: () => number) {
  const [ink, shade, mid, light] = grove.leaf;
  const w = Math.max(2, Math.floor(h / 3));
  const top = y - h;
  ell(g, x, y, w, 1, grove.grass[0]);
  R(g, x - 1, top + 1, 2, h, INK);
  switch (grove.tree) {
    case "snow":
    case "fir":
      for (let j = 0; j < h - 2; j++) {
        const half = Math.floor(j * 0.38 + (j % 4) * 0.44);
        R(g, x - half - 1, top + j, half * 2 + 3, 2, ink);
        R(g, x - half, top + j, half * 2 + 1, 1, shade);
        R(g, x - half, top + j, half + 1, 1, mid);
        if (j % 4 < 2)
          R(g, x - half, top + j, grove.tree === "snow" ? 2 * half + 1 : Math.ceil(half / 2) + 1, 1, light);
      }
      break;
    case "amber":
    case "blossom":
      for (const side of [-1, 1, 0]) {
        const dx = side * Math.round(w * 0.66);
        const yy = top + Math.round((side ? 0.38 : 0.19) * h + rand() * 2);
        const r = Math.max(2, Math.round(w * 0.8));
        strut(g, x - 1, y - 2, dx, yy - y + 2, 2, ink);
        ell(g, x + dx, yy, r + 1, r, ink);
        ell(g, x + dx, yy - 1, r, r - 1, shade);
        ell(g, x + dx - 1, yy - 2, r - 1, r - 1, mid);
        for (let i = 0; i < r; i++)
          R(g, x + dx + Math.floor((rand() - 0.7) * r * 1.6), yy - r + Math.floor(rand() * r), 2, 1, light);
      }
      break;
    case "mushroom":
      R(g, x - 2, top + 2, 4, h - 1, ink);
      R(g, x - 1, top + 2, 2, h - 2, "#fbd898");
      ell(g, x, top + w, w + 3, 2, ink);
      R(g, x - w - 1, top + w, 2 * w + 3, 1, "#fbd898");
      for (let j = 0; j < w; j++) {
        const half = 1 + Math.round(Math.sqrt((2 * w - j) * j));
        R(g, x - half - 1, top + j, half * 2 + 3, 1, ink);
        R(g, x - half, top + j, half * 2 + 1, 1, shade);
        R(g, x - half, top + j, half + 1, 1, mid);
      }
      R(g, x - 1, top, 3, 2, light);
      R(g, x - w, top + w - 2, 2, 1, CREAM);
      R(g, x + w - 2, top + w - 2, 1, 1, light);
      break;
    case "crystal":
      for (const side of [-1, 1, 0]) {
        const dx = side * w;
        const dy = top + (side ? w + Math.floor(rand() * w) : 0);
        strut(g, x - 2, y - 3, dx, dy - y + 3, 4, ink);
        strut(g, x - 1, y - 3, dx, dy - y + 4, 2, shade);
        strut(g, x - 1, y - 3, dx, dy - y + 4, 1, mid);
        R(g, x + dx - 1, dy, 2, 2, light);
      }
  }
}
