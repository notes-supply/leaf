import type { Walk } from "@sequoia-leaf/country/city/walk.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { INK } from "@sequoia-leaf/kit/palette.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { framing } from "../view/camera.ts";

const HOME_GOLD = "#ffc247";
const cells: number[] = [];
const points: number[] = [];
type Project = (x: number, y: number) => Pt;

export function traceTrip(p: Painter, toScreen: Project, unit: number, walk: Walk) {
  points.length = 0;
  points.push(walk.body.drawX / TILE, walk.body.drawY / TILE);
  walk.tilesLeft(({ x, y }) => points.push(x / TILE, y / TILE));
  if (points.length < 4) return;
  drawRoute(p, toScreen, unit, points, true);
}

export function drawRoute(p: Painter, toScreen: Project, unit: number, way: ArrayLike<number>, travelling = false) {
  const v = Math.max(1, Math.round(unit / 2));
  const o = toScreen(0, 0);
  const px = TILE * framing.k;
  const [W, H] = [p.canvas.width / p.scale, p.canvas.height / p.scale];
  cells.length = 0;
  let [lx, ly] = [Number.NaN, Number.NaN];
  let travelled = 0;
  for (let step = 2; step < way.length; step += 2) {
    const i = travelling ? way.length - step : step;
    const ax = o.x + (way[i - 2] ?? 0) * px;
    const ay = o.y + (way[i - 1] ?? 0) * px;
    const bx = o.x + (way[i] ?? 0) * px;
    const by = o.y + (way[i + 1] ?? 0) * px;
    const offset = travelled;
    const length = travelling ? Math.hypot(ax - bx, ay - by) / v : 0;
    travelled += length;
    if (Math.max(ax, bx) < -4 * v || Math.max(ay, by) < -4 * v || Math.min(ax, bx) > W || Math.min(ay, by) > H)
      continue;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / v));
    for (let s = 0; s <= n; s++) {
      if (travelling && (offset + length * (1 - s / n)) % 10 >= 5.5) continue;
      const x = Math.floor((ax + ((bx - ax) * s) / n) / v) * v;
      const y = Math.floor((ay + ((by - ay) * s) / n) / v) * v;
      if (x === lx && y === ly) continue;
      [lx, ly] = [x, y];
      cells.push(x, y);
    }
  }
  for (let i = 0; i < cells.length; i += 2) p.rect((cells[i] ?? 0) - v, (cells[i + 1] ?? 0) - v, 4 * v, 4 * v, INK);
  for (let i = 0; i < cells.length; i += 2) p.rect(cells[i] ?? 0, cells[i + 1] ?? 0, 2 * v, 2 * v, HOME_GOLD);
}
