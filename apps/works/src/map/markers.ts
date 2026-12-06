import type { Yard } from "@sequoia-leaf/factory";
/**
 * You, your trap and the people about at the country's far rungs (`far.ts`): markers in the Works' hand
 * at a fixed whole size (the words' pixels, `plates.ts`) that does not shrink with the ground, each
 * with a nose the way it goes. You on foot are cream, nosed the way you face; the trap is a larger
 * wooden one nosed the way it heads (one of eight), with you cream on it while you drive; other
 * people are gold. A yard alone keeps its own dots (`far.ts`).
 */
import { BARK, CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";

import { visibleOthers } from "../figure/others.ts";
import { out } from "../figure/out.ts";
import { you } from "../figure/you.ts";
import { eachLamp } from "../lamps.ts";
import type { Layout } from "../layout.ts";
import { GLOW, glowRuns, LAMPLIGHT } from "./pixels.ts";

/** A figure's way (down, left, right, up) as a step across and down. */
const WAYS: readonly (readonly [number, number])[] = [
  [0, 1],
  [-1, 0],
  [1, 0],
  [0, -1],
];

/** A heading in radians from east as the nearest of eight ways. */
function eighth(head: number): readonly [number, number] {
  const a = Math.round(head / (Math.PI / 4)) * (Math.PI / 4);
  return [Math.round(Math.cos(a)), Math.round(Math.sin(a))];
}

/** A marker at (`x`, `y`): a square `half` pixels each way of `col` edged ink, `u` screen pixels a pixel, its nose the way it goes. */
function marker(
  g: Pen,
  at: { x: number; y: number },
  u: number,
  half: number,
  col: string,
  way: readonly [number, number] | null,
  alpha = 1,
): void {
  const { x, y } = at;
  g.rect(x - (half + 1) * u, y - (half + 1) * u, (2 * half + 2) * u, (2 * half + 2) * u, INK, alpha);
  g.rect(x - half * u, y - half * u, 2 * half * u, 2 * half * u, col, alpha);
  if (way === null) return;
  const n = half + 2;
  g.rect(x + way[0] * n * u - u, y + way[1] * n * u - u, 2 * u, 2 * u, INK, alpha);
}

/** The markers over the map, the yard's corner at (`dx`, `dy`) on the picture, `k` of its pixels to one of the page's. */
export function countryMarkers(g: Pen, dx: number, dy: number, k: number, u: number): void {
  const on = (x: number, y: number): { x: number; y: number } => ({
    x: Math.round(dx + x * k),
    y: Math.round(dy + y * k),
  });
  for (const f of visibleOthers()) marker(g, on(f.x, f.y), u, 2, GOLD[2], eighth(f.head), f.alpha);
  const abroad = out()?.abroad;
  const trap = abroad?.trap ?? null;
  const driving = abroad?.phase === "riding" && trap !== null;
  // Where each is drawn this frame (between its last two steps), through the one rounding the view's corner is on.
  if (trap !== null) marker(g, on(trap.drawX, trap.drawY), u, 3, BARK[1], eighth(trap.head));
  const c = you();
  if (c === null) return;
  if (driving) marker(g, on(trap.drawX, trap.drawY), u, 1, CREAM, null);
  else marker(g, on(c.drawX, c.drawY), u, 2, CREAM, WAYS[c.way] ?? null);
}

/** The yard's own lamps' light over its plan, its corner at (`dx`, `dy`), `k` of the picture's pixels to one of the yard's: power's reach is not light. */
export function yardLamplight(g: Pen, y: Yard, L: Layout, dx: number, dy: number, k: number): void {
  const all = { x: 0, y: 0, w: y.land.w * 16, h: y.land.h * 16 };
  eachLamp(
    y,
    L,
    all,
    1,
    () => true,
    () => false,
    (l) => {
      if (l.reach) return;
      const [x, top] = [Math.round(dx + l.x * k), Math.round(dy + l.y * k)];
      glowRuns(l.r * k, (rx, ry, w, band) => g.rect(x + rx, top + ry, w, 1, LAMPLIGHT, (GLOW[band] ?? 0) * l.power));
    },
  );
}
