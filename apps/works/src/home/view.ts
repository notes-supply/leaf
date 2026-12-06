/**
 * Where the chooser's map looks: the tile at the middle of its canvas and how many screen pixels a
 * tile is, kept to the town (`Bounds`): never further out than the whole town in view, never nearer
 * than a street's few sites, and its middle never off the town. One value, changed only by the steps
 * here, so a pan, a pinch, a wheel and a jump to a site all keep to the same limits.
 */

/** The box of tiles the map keeps to: the town's home sites with a little room round them. */
export interface Bounds {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** The map's view: the tile at the middle (`x`, `y`), CSS pixels a tile (`scale`), and the canvas's size in CSS pixels. */
export interface View {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly w: number;
  readonly h: number;
}

/** CSS pixels a tile at the nearest: a site of 128 tiles is more than a phone across. */
export const NEAREST = 4;

/** The furthest out: the whole town in view. */
export const furthest = (b: Bounds, w: number, h: number): number =>
  Math.min(w / Math.max(1, b.x1 - b.x0), h / Math.max(1, b.y1 - b.y0));

/** A view kept to the town: its scale between the furthest and `NEAREST`, its middle on the town. */
export function kept(v: View, b: Bounds): View {
  const scale = Math.min(NEAREST, Math.max(furthest(b, v.w, v.h), v.scale));
  return {
    ...v,
    scale,
    x: Math.min(b.x1, Math.max(b.x0, v.x)),
    y: Math.min(b.y1, Math.max(b.y0, v.y)),
  };
}

/** The tile under a point of the canvas, in CSS pixels from its corner. */
export const tileAt = (v: View, sx: number, sy: number): { readonly x: number; readonly y: number } => ({
  x: v.x + (sx - v.w / 2) / v.scale,
  y: v.y + (sy - v.h / 2) / v.scale,
});

/** The view moved by a drag of `dx`, `dy` CSS pixels: the land follows the finger. */
export const panned = (v: View, b: Bounds, dx: number, dy: number): View =>
  kept({ ...v, x: v.x - dx / v.scale, y: v.y - dy / v.scale }, b);

/** The view zoomed by `by` about a point of the canvas, which stays over the same tile. */
export function zoomed(v: View, b: Bounds, by: number, sx: number, sy: number): View {
  const at = tileAt(v, sx, sy);
  const scale = Math.min(NEAREST, Math.max(furthest(b, v.w, v.h), v.scale * by));
  return kept({ ...v, scale, x: at.x - (sx - v.w / 2) / scale, y: at.y - (sy - v.h / 2) / scale }, b);
}

/** The view that shows a box of tiles whole with room round it, as near as `NEAREST` at most; `inset` CSS pixels of the canvas covered at the bottom or right are kept clear. */
export function showing(
  v: View,
  b: Bounds,
  box: Bounds,
  inset: { readonly right: number; readonly bottom: number } = { right: 0, bottom: 0 },
): View {
  const [w, h] = [Math.max(1, v.w - inset.right), Math.max(1, v.h - inset.bottom)];
  const scale = Math.min(NEAREST, (w * 0.8) / Math.max(1, box.x1 - box.x0), (h * 0.8) / Math.max(1, box.y1 - box.y0));
  const s = Math.max(furthest(b, v.w, v.h), scale);
  // The box's middle goes to the middle of what is left clear.
  const x = (box.x0 + box.x1) / 2 + inset.right / 2 / s;
  const y = (box.y0 + box.y1) / 2 + inset.bottom / 2 / s;
  return kept({ ...v, scale: s, x, y }, b);
}

/** The box of tiles a view shows. */
export const seen = (v: View): Bounds => ({
  x0: v.x - v.w / 2 / v.scale,
  y0: v.y - v.h / 2 / v.scale,
  x1: v.x + v.w / 2 / v.scale,
  y1: v.y + v.h / 2 / v.scale,
});
