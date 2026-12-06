/**
 * How near a map of the country looks, as pixel art: a ladder of steps (`LEVELS`), each a picture made
 * at so many tiles a pixel and shown at a whole number of the screen's pixels to each of its own,
 * nearest neighbour. Far out the picture is the town's far map (16 tiles a texel: `townmap.ts`) shown
 * 1, 2, 4 or 8 times; near in it is the land's own tiles (`tiles.ts`), 2, 3, 4, 6 or 8 pixels a tile. So
 * every pixel of every step lands on whole pixels of the screen, and no step between is ever shown
 * stretched by a fraction or smoothed.
 *
 * The view is one value: the tile at the middle of the canvas, its step, and the canvas's size in its
 * own (device) pixels. Where it is drawn from is worked out to a whole pixel (`corner`), so a pan moves
 * the land by whole pixels and the pictures and the marks over them stay in register.
 */
import { REGION } from "@sequoia-leaf/land";

/** Tiles to a pixel of the picture a step is drawn from: the town's far map's, or the land's own. */
export type Grain = 16 | 1;

/** A step of the zoom: the picture's grain, and screen pixels to each of its pixels (whole). */
export interface Level {
  readonly grain: Grain;
  readonly k: number;
}

/** Far to near: the town whole on its far map, then the land's tiles. */
export const LEVELS: readonly Level[] = [
  { grain: 16, k: 1 },
  { grain: 16, k: 2 },
  { grain: 16, k: 4 },
  { grain: 16, k: 8 },
  { grain: 1, k: 2 },
  { grain: 1, k: 3 },
  { grain: 1, k: 4 },
  { grain: 1, k: 6 },
  { grain: 1, k: 8 },
];

/** The first step drawn from the land's own tiles. */
export const LAND_LEVEL = LEVELS.findIndex((l) => l.grain === 1);

/** A box of tiles. */
export interface Bounds {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** The map's view: the tile at the middle (`x`, `y`), the step (`level`), and the canvas's size in its own pixels. */
export interface MapView {
  readonly x: number;
  readonly y: number;
  readonly level: number;
  readonly w: number;
  readonly h: number;
}

export const levelOf = (v: MapView): Level => LEVELS[v.level] ?? { grain: 16, k: 1 };

/** Screen pixels a tile is at a view's step. */
export const perTile = (v: MapView): number => {
  const l = levelOf(v);
  return l.k / l.grain;
};

/** The pixel of the country's grid at the canvas's top left corner at this step: whole, so all drawn lands on whole pixels. */
export function corner(v: MapView): { readonly x: number; readonly y: number } {
  const s = perTile(v);
  return { x: Math.round(v.x * s - v.w / 2), y: Math.round(v.y * s - v.h / 2) };
}

/** The tile under a pixel of the canvas. */
export function tileAt(v: MapView, sx: number, sy: number): { readonly x: number; readonly y: number } {
  const [c, s] = [corner(v), perTile(v)];
  return { x: (c.x + sx) / s, y: (c.y + sy) / s };
}

/** The pixel of the canvas a tile is on. */
export function pixelOf(v: MapView, x: number, y: number): { readonly x: number; readonly y: number } {
  const [c, s] = [corner(v), perTile(v)];
  return { x: Math.floor(x * s) - c.x, y: Math.floor(y * s) - c.y };
}

/** The box of tiles a view shows. */
export function shown(v: MapView): Bounds {
  const a = tileAt(v, 0, 0);
  const b = tileAt(v, v.w, v.h);
  return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
}

/** A view kept on the ladder, its middle on the land (within `b`, where it is kept to a box). */
export function kept(v: MapView, b: Bounds = { x0: 0, y0: 0, x1: REGION, y1: REGION }): MapView {
  const level = Math.max(0, Math.min(LEVELS.length - 1, Math.round(v.level)));
  return { ...v, level, x: Math.max(b.x0, Math.min(b.x1, v.x)), y: Math.max(b.y0, Math.min(b.y1, v.y)) };
}

/** The view moved by a drag of `dx`, `dy` of the canvas's pixels: the land follows the finger. */
export function panned(v: MapView, dx: number, dy: number, b?: Bounds): MapView {
  const s = perTile(v);
  return kept({ ...v, x: v.x - dx / s, y: v.y - dy / s }, b);
}

/** The view `steps` steps nearer (fewer: further) about a pixel of the canvas, which stays over the same tile. */
export function stepped(v: MapView, steps: number, sx: number, sy: number, b?: Bounds): MapView {
  const at = tileAt(v, sx, sy);
  const next = kept({ ...v, level: v.level + steps }, b);
  const s = perTile(next);
  return kept({ ...next, x: at.x - (sx - v.w / 2) / s, y: at.y - (sy - v.h / 2) / s }, b);
}

/**
 * The nearest step at which a box of tiles is seen whole with room round it (`room` of the canvas;
 * `inset` canvas pixels at the bottom or right kept clear), its middle at the middle of what is clear;
 * never nearer than `most`.
 */
export function showing(
  v: MapView,
  box: Bounds,
  b?: Bounds,
  most: number = LEVELS.length - 1,
  inset: { readonly right: number; readonly bottom: number } = { right: 0, bottom: 0 },
  room = 0.8,
): MapView {
  const [w, h] = [Math.max(1, v.w - inset.right), Math.max(1, v.h - inset.bottom)];
  const [bw, bh] = [Math.max(1, box.x1 - box.x0), Math.max(1, box.y1 - box.y0)];
  let level = 0;
  for (let k = Math.min(most, LEVELS.length - 1); k >= 0; k--) {
    const s = perTile({ ...v, level: k });
    if (bw * s <= w * room && bh * s <= h * room) {
      level = k;
      break;
    }
  }
  const s = perTile({ ...v, level });
  return kept(
    { ...v, level, x: (box.x0 + box.x1) / 2 + inset.right / 2 / s, y: (box.y0 + box.y1) / 2 + inset.bottom / 2 / s },
    b,
  );
}

/**
 * A pinch's or a wheel's zoom, which comes as a factor, turned into whole steps: the factor gathered
 * (`held`) until it reaches the next step's, then that step taken and the rest kept.
 */
export function pinched(v: MapView, held: number, by: number): { readonly steps: number; readonly held: number } {
  let [gathered, steps] = [held * by, 0];
  for (let guard = 0; guard < LEVELS.length; guard++) {
    const here = perTile({ ...v, level: v.level + steps });
    const up = LEVELS[v.level + steps + 1];
    const down = LEVELS[v.level + steps - 1];
    if (up !== undefined && gathered >= up.k / up.grain / here) {
      gathered /= up.k / up.grain / here;
      steps++;
    } else if (down !== undefined && gathered <= down.k / down.grain / here) {
      gathered /= down.k / down.grain / here;
      steps--;
    } else break;
  }
  return { steps, held: gathered };
}

/** A view as the map's drawing takes it (`draw.ts`): screen pixels a tile, its corner on the country's grid, and its size. */
export const scaleOf = (v: MapView): { s: number; c: { x: number; y: number }; w: number; h: number } => ({
  s: perTile(v),
  c: corner(v),
  w: v.w,
  h: v.h,
});
