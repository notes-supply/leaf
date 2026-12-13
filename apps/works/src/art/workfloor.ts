/** A cutaway down to the workings of a Factory. The outermost tiles are the
 * slotted brass rail for hatches. The rug, boards and stair runner are all walkable. */
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, pick, rng } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./belts.ts";
import { glow, pendant } from "./clockwork.ts";
import { loft, rafter } from "./loft.ts";
import { gear } from "./machines.ts";

export const SIDE = 112;
export const TOP = 92;
export const FOOT = 48;
const oak = ["#975038", "#a0573c", "#ad6142", "#995035", "#b0623a", "#a95c3d"] as const;

function boards(g: Ctx, width: number, height: number, random: () => number) {
  R(g, 0, 0, width, height, "#6b3533");
  for (let y = 0; y < height; y += 8) {
    for (let x = -Math.floor(random() * 40); x < width;) {
      const w = Math.floor(random() * 32) + 32;
      R(g, x, y, w - 1, 7, pick(oak, random()));
      R(g, x, y, w - 1, 1, "#f7a05665");
      R(g, x, y + 6, w - 1, 1, "#7439346b");
      for (let i = 0; i < 4; i++) {
        const a = x + Math.floor(random() * (w - 14));
        const b = y + 1 + Math.floor(random() * 5);
        R(g, a, b, 3 + Math.floor(random() * 10), 1, i % 2 ? "#73333042" : "#df925a66");
      }
      if (random() > 0.75) {
        R(g, x + 12, y + 3, 10, 2, "#7b3b334e");
        R(g, x + 15, y + 3, 4, 1, "#7036339c");
      }
      for (const a of [2, w - 3]) R(g, x + a, y + 4, 1, 1, "#743532");
      x += w;
    }
  }
}

function diamond(g: Ctx, x: number, y: number, r: number, colour: string) {
  for (let i = -r; i <= r; i++) {
    const half = r - Math.abs(i);
    R(g, x - half, y + i, 2 * half + 1, 1, colour);
  }
}

/** A worn woven rug with brass-thread trim. The pattern falls away towards the work. */
function rug(g: Ctx, mid: number, height: number, random: () => number) {
  const x = mid - 96,
    y = 19,
    w = 192,
    h = Math.min(196, height - 38);
  R(g, x - 1, y + 2, w + 3, h + 1, "#612a2e8c");
  for (const side of [x - 3, x + w - 1])
    for (let j = y + 2; j < y + h; j += 3) R(g, side, j, 4, 2, random() < 0.2 ? "#955c3e" : "#d89c5f");
  for (const [a, col] of [
    [0, "#3d2334"],
    [1, "#c78748"],
    [2, "#203347"],
    [4, "#754044"],
    [5, "#a85c49"],
    [10, "#263240"],
    [11, "#ce8951"],
    [12, "#1c343e"],
    [14, "#25434d"],
    [16, "#31525b"],
  ] as const)
    R(g, x + a, y + a, w - 2 * a, h - 2 * a, col);
  for (const side of [x + 7, x + w - 8]) {
    for (let j = y + 15; j < y + h - 10; j += 8) diamond(g, side, j, 2, "#dd9e5d");
    for (const edge of [y + 7, y + h - 8]) {
      diamond(g, side, edge, 6, "#472533");
      diamond(g, side, edge, 5, "#e29c5d");
      diamond(g, side, edge, 3, "#224149");
      diamond(g, side, edge, 1, GOLD[1]);
    }
  }
  for (const edge of [y + 7, y + h - 8]) for (let i = x + 15; i < x + w - 13; i += 8) diamond(g, i, edge, 2, "#dd9e5d");
  for (const side of [-1, 1])
    for (const edge of [y + 18, y + h - 19]) {
      const inward = edge < y + h / 2 ? 1 : -1;
      for (let j = 0; j < 20; j++) {
        const a = mid + (77 - j) * side;
        const b = edge + inward * (19 - j);
        R(g, a, b, 2, 2, "#56807b");
        if (j % 5 === 0) diamond(g, a, b, 2, "#d29a5b");
      }
      diamond(g, mid + 71 * side, edge + 6 * inward, 6, "#203442");
      diamond(g, mid + 71 * side, edge + 6 * inward, 4, "#bd8250");
      diamond(g, mid + 71 * side, edge + 6 * inward, 3, "#97463c");
      diamond(g, mid + 71 * side, edge + 6 * inward, 1, GOLD[1]);
    }
  for (let i = 0; i < 850; i++)
    R(
      g,
      x + 16 + Math.floor(random() * (w - 35)),
      y + 16 + Math.floor(random() * (h - 32)),
      1 + (i % 3),
      1,
      i % 2 ? "#f8d2810c" : "#18193617",
    );
}

function rail(g: Ctx, x: number, y: number) {
  R(g, x, y, 16, 16, "#301f2c");
  R(g, x, y + 1, 15, 14, "#744337");
  R(g, x, y + 1, 15, 1, "#b5683c");
  R(g, x + 2, y + 3, 11, 10, "#241b2a");
  for (let i = 0; i < 3; i++) R(g, x + 3, y + 4 + 3 * i, 9, 1, "#59404a");
  for (const dx of [1, 13]) for (const dy of [2, 12]) R(g, x + dx, y + dy, 1, 1, "#de9251");
}

function wing(g: Ctx, width: number, h: number, left: boolean) {
  g.save();
  if (left) g.scale(-1, 1);
  else g.translate(width, 0);
  R(g, 0, -86, SIDE, h + 96, "#1b1423");
  for (let y = -62; y < h; y += 80) {
    for (const [x, r] of [
      [33, 22],
      [70, 18],
      [61, 13],
    ] as const) {
      gear(g, x, y + (x === 61 ? 24 : 0), r, r - 2, 0, "#422d3a", "#302336");
      ell(g, x, y + (x === 61 ? 24 : 0), 4, 4, "#664139");
    }
    R(g, 7, y + 34, 79, 10, INK);
    R(g, 7, y + 35, 79, 3, "#4c2b36");
  }
  for (const x of [18, 30, 75]) {
    R(g, x, -84, 9, h + 92, "#281629");
    R(g, x + 1, -84, 6, h + 92, "#7d3b39");
    R(g, x + 2, -84, 2, h + 92, "#b3603e");
    for (let y = -57; y < h; y += 55) {
      R(g, x - 1, y, 11, 7, INK);
      R(g, x, y + 1, 9, 4, "#5d4c57");
      R(g, x + 2, y + 1, 3, 4, "#857279");
    }
  }
  const shade = g.createLinearGradient(0, 0, SIDE, 0);
  shade.addColorStop(0, "#100e1d20");
  shade.addColorStop(0.9, "#120e1c");
  g.fillStyle = shade;
  g.fillRect(0, -TOP, SIDE, h + TOP + FOOT);
  rafter(g, 4, -84, h + 94);
  for (let y = 25; y < h; y += 96) {
    R(g, 9, y, 23, 8, INK);
    R(g, 9, y, 22, 5, "#8d4133");
    R(g, 9, y, 22, 1, "#bd703e");
    R(g, 9, y + 2, 15, 2, "#793634");
    g.save();
    g.beginPath();
    g.rect(-20, y + 3, 78, 60);
    g.clip();
    pendant(g, 25, y + 25);
    g.restore();
  }
  g.restore();
}

function stair(g: Ctx, mid: number, h: number) {
  R(g, mid - 19, h - 41, 38, 42, "#792d38");
  for (const x of [mid - 18, mid + 15]) {
    R(g, x, h - 41, 3, 42, "#c7783e");
    R(g, x + 1, h - 40, 1, 41, GOLD[2]);
    R(g, x - 3, h, 9, 16, INK);
    R(g, x - 2, h + 1, 7, 9, "#914b35");
    R(g, x - 2, h + 1, 7, 3, GOLD[1]);
  }
  R(g, mid - 16, h, 32, 24, INK);
  for (let i = 0; i < 5; i++) {
    R(g, mid - 14, h + i * 4, 28, 4, i < 2 ? GOLD[0] : "#864236");
    R(g, mid - 14, h + i * 4, 28, 1, i === 0 ? CREAM : GOLD[1]);
    R(g, mid - i, h - 22 + i, i * 2 + 1, 1, GOLD[2]);
  }
  glow(g, mid, h + 8, 36, "#ffbd4c8c");
}

export function workfloor(w: number, h: number, seed: number) {
  const width = w * TILE,
    height = h * TILE;
  const { c, g } = makeCanvas(width + SIDE * 2, height + TOP + FOOT);
  const random = rng(seed);
  R(g, 0, 0, c.width, c.height, "#120e1c");
  g.translate(SIDE, TOP);
  g.save();
  g.beginPath();
  g.rect(0, 0, width, height);
  g.clip();
  boards(g, width, height, random);
  rug(g, width / 2, height, random);
  for (let x = 0; x < width; x += TILE) {
    rail(g, x, 0);
    rail(g, x, height - TILE);
  }
  for (let y = TILE; y < height - TILE; y += TILE) {
    rail(g, 0, y);
    rail(g, width - TILE, y);
  }
  const shade = g.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, "#24132599");
  shade.addColorStop(0.2, "#24132500");
  shade.addColorStop(0.62, "#24132500");
  shade.addColorStop(1, "#24132599");
  g.fillStyle = shade;
  g.fillRect(0, 0, width, height);
  const side = g.createLinearGradient(0, 0, width, 0);
  side.addColorStop(0, "#29122bbe");
  side.addColorStop(0.24, "#29122b00");
  side.addColorStop(0.76, "#29122b00");
  side.addColorStop(1, "#29122bbe");
  g.fillStyle = side;
  g.fillRect(0, 0, width, height);
  // Long shafts of light through each pane.
  for (let x = width / 2 - 192; x < width; x += 128) {
    if (x < 0) continue;
    const light = g.createLinearGradient(0, 0, 0, 154);
    light.addColorStop(0, "#ffe59747");
    light.addColorStop(1, "#ffdb7500");
    g.fillStyle = light;
    for (let y = 0; y < 154; y += 2) {
      if (y % 46 < 4) continue;
      for (let i = -2; i < 2; i++) g.fillRect(x + Math.floor(y / 3) + i * 14, y, 12, 2);
    }
  }
  g.restore();
  loft(g, width, seed);
  wing(g, width, height, true);
  wing(g, width, height, false);
  R(g, -10, height, width + 20, 12, INK);
  R(g, -8, height + 1, width + 16, 7, "#743032");
  R(g, -8, height + 1, width + 16, 2, "#bf683c");
  stair(g, width / 2, height);
  return c;
}
