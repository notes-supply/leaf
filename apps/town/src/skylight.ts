import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { CREAM } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { G } from "./game.ts";
import { SKYLINE } from "./ground.ts";
import { town } from "./leaf.ts";

const BEACON = "sky-beacon";
const CROSS = 38;
const EVERY = 55;
const PATH = { from: -10, to: SKYLINE.w + 10, low: SKYLINE.horizon - 26, high: SKYLINE.horizon - 58 } as const;

const along = (u: number): readonly [number, number] => [
  Math.round(PATH.from + (PATH.to - PATH.from) * u),
  Math.round(PATH.low + (PATH.high - PATH.low) * Math.sin(Math.PI * u)),
];

function point(g: Ctx, x: number, y: number, alpha: number): void {
  g.globalAlpha = alpha * 0.3;
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const)
    R(g, x + dx, y + dy, 1, 1, CREAM);
  g.globalAlpha = alpha;
  R(g, x, y, 1, 1, CREAM);
  g.globalAlpha = 1;
}

export function drawSkyLights(g: Ctx, cx: number, cy: number): void {
  if (!(town().doors.works?.sky ?? []).includes(BEACON)) return;
  const u = lessMotion() ? 0.62 : (G.t % EVERY) / CROSS;
  if (u > 1) return;
  const [x, y] = along(u);
  const left = SKYLINE.worldX - cx;
  const top = SKYLINE.worldY - SKYLINE.horizon - cy;
  for (let k = 3; k >= 1; k--) {
    const [wx, wy] = along(Math.max(0, u - k * 0.004));
    if (wx !== x) point(g, left + wx, top + wy, 0.12 * (4 - k));
  }
  point(g, left + x, top + y, 0.85);
}
