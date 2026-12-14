/** The stroke is a draft. Interpolate sparse pointer events and record one
 * edit per lift, including every reflected tile of a symmetrical pattern. */
import {
  contains,
  type Flooring,
  type Mosaic,
  type Mount,
  type Plot,
  RAIL,
  type Tile,
  trimMosaic,
} from "@sequoia-leaf/core/interiors.ts";

export function stroke(plot: Plot, start: Tile, box: boolean, mirror: boolean) {
  const tiles = new Map<number, Tile>();
  let last = start;
  function dab(x: number, y: number) {
    if (!contains(plot, { x, y })) return;
    const nx = x - plot.x,
      ny = y - plot.y;
    for (const i of mirror ? [nx, plot.w - nx - 1] : [nx])
      for (const j of mirror ? [ny, plot.h - ny - 1] : [ny]) tiles.set(j * plot.w + i, { x: i, y: j });
  }
  dab(start.x, start.y);
  return {
    tiles,
    to(p: Tile) {
      if (box) {
        tiles.clear();
        for (let x = Math.min(start.x, p.x); x <= Math.max(start.x, p.x); x++)
          for (let y = Math.min(start.y, p.y); y <= Math.max(start.y, p.y); y++) dab(x, y);
      } else {
        const dx = p.x - last.x,
          dy = p.y - last.y;
        const steps = Math.max(Math.abs(dx), Math.abs(dy));
        for (let i = 1; i <= steps; i++)
          dab(last.x + Math.round((i * dx) / steps), last.y + Math.round((i * dy) / steps));
        last = p;
      }
    },
    apply(under: Mosaic, material: Flooring | null) {
      const next = Array.from({ length: plot.h }, (_, y) =>
        Array.from({ length: plot.w }, (_tile, x) => under[y]?.[x] ?? null),
      );
      for (const { x, y } of tiles.values()) {
        const row = next[y];
        if (row) row[x] = material;
      }
      return trimMosaic(next);
    },
  };
}

export function fixtureAt(mounts: readonly Mount[], x: number) {
  return mounts.find((m) => m.x <= x && m.x + RAIL[m.kind].w > x);
}
