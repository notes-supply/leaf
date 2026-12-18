/**
 * A town's market street (13-12, for the towns' remake): plots just outside its square, nearest first, each facing the
 * square with a door in the middle of that side and a short straight footpath from the door back to the square's edge.
 * Pure: it reads the world and its ground and changes nothing. A plot lies on the town's own ground (open land, no
 * road, water, marsh, rock face or shallows), a tile clear of every site, stand, feature and other plot; its footpath
 * crosses no water, stand, pond or site. Everything it looks at lies in the town's own region, so a region grown later
 * never changes a town's street.
 */
import { REGION } from "./regions.ts";
import { GROUNDS, type Point, type Rect, SIZE, STAND, type Town, type World } from "./world.ts";

/** A plot of a market street: its box, its door (a tile of the plot on the side facing the square), the way back. */
export interface MarketPlot extends Rect {
  /** The side of the square it stands on, the way its door looks back. */
  readonly side: "n" | "e" | "s" | "w";
  readonly door: Point;
  /** The footpath's tiles from beside the door to the square's edge, the last just inside the square: door first. */
  readonly path: readonly Point[];
}

/** A plot's size across its door (`w`, along the street) and back from it (`h`). */
export interface MarketSize {
  readonly w: number;
  readonly h: number;
}

/** The plot size that fits round every town of the live seed, 4 to 8 each (`market.test.ts`). */
export const MARKET_PLOT: MarketSize = { w: 6, h: 4 };
/** Plots a street has, at most. */
export const MARKET_MOST = 8;
/** How far from the square a plot may stand, in tiles: the footpath back is no longer. */
export const MARKET_REACH = 16;

/** Ground no plot is built on: the ways, and what is not dry land. */
const NOT_BUILT = new Set(["road", "water", "shallows", "marsh", "face"]);
/** Ground no footpath crosses. */
const NOT_WALKED = new Set(["water", "shallows", "face"]);
const groundName = (byte: number | undefined): string => GROUNDS[(byte ?? 0) & 15] ?? "grass";

/** The box of the region a town lies in: the first region's, or its grown square's. */
function regionOf(t: Town): Rect {
  const [x, y] = [t.square.x + t.square.w / 2, t.square.y + t.square.h / 2];
  if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) return { x: 0, y: 0, w: SIZE, h: SIZE };
  return { x: Math.floor(x / REGION) * REGION, y: Math.floor(y / REGION) * REGION, w: REGION, h: REGION };
}

const meets = (a: Rect, b: Rect, gap = 0): boolean =>
  a.x - gap < b.x + b.w && b.x - gap < a.x + a.w && a.y - gap < b.y + b.h && b.y - gap < a.y + a.h;
const holds = (a: Rect, p: Point): boolean => p.x >= a.x && p.y >= a.y && p.x < a.x + a.w && p.y < a.y + a.h;

/**
 * The market street of `town` (its place in `world.towns`): up to `MARKET_MOST` plots of `size`, nearest the square
 * first. `groundAt` reads the ground byte at a world tile (ground.png's, or a grown region's), undefined off the world.
 */
export function marketStreet(
  world: Pick<World, "towns" | "sites" | "stands" | "features">,
  town: number,
  groundAt: (x: number, y: number) => number | undefined,
  size: MarketSize = MARKET_PLOT,
): MarketPlot[] {
  const t = world.towns[town];
  if (t === undefined) return [];
  const sq = t.square;
  const region = regionOf(t);
  const reach = MARKET_REACH + Math.max(size.w, size.h) + 1;
  const around = { x: sq.x - reach, y: sq.y - reach, w: sq.w + 2 * reach, h: sq.h + 2 * reach };
  // What a plot keeps a tile clear of: the region's sites, stands (with the picture rising north of the foot) and
  // features near the square.
  const blocks: Rect[] = [
    ...world.sites.filter((s) => meets(s, around) && meets(s, region)),
    ...world.features.filter((f) => meets(f, around) && meets(f, region)),
    ...world.stands
      .filter((s) => meets(s, around) && meets(s, region))
      .map((s) => ({ x: s.x, y: s.y - STAND[s.kind].reach, w: s.w, h: s.h + STAND[s.kind].reach })),
  ];
  // What a footpath may not cross: stands' feet, ponds and sites.
  const walls: Rect[] = [
    ...world.sites.filter((s) => meets(s, around) && meets(s, region)),
    ...world.features.filter((f) => f.kind === "pond" && meets(f, around) && meets(f, region)),
    ...world.stands.filter((s) => meets(s, around) && meets(s, region)),
  ];
  const ground = (x: number, y: number): string | null => (holds(region, { x, y }) ? groundName(groundAt(x, y)) : null);

  type Candidate = MarketPlot & { readonly far: number; readonly off: number; readonly order: number };
  const candidates: Candidate[] = [];
  const sides = ["n", "e", "s", "w"] as const;
  sides.forEach((side, order) => {
    const across = side === "n" || side === "s";
    // Plot box across and back as it lies on this side.
    const [pw, ph] = across ? [size.w, size.h] : [size.h, size.w];
    const span = across ? sq.w : sq.h;
    const centre = across ? sq.x + sq.w / 2 : sq.y + sq.h / 2;
    for (let d = 1; d <= MARKET_REACH; d++)
      // The door's place along the square's side: within it, so the footpath runs straight back.
      for (let a = 0; a < span; a++) {
        const along = (across ? sq.x : sq.y) + a;
        const lo = along - Math.floor((across ? pw : ph) / 2);
        const box: Rect =
          side === "n"
            ? { x: lo, y: sq.y - d - ph, w: pw, h: ph }
            : side === "s"
              ? { x: lo, y: sq.y + sq.h + d, w: pw, h: ph }
              : side === "w"
                ? { x: sq.x - d - pw, y: lo, w: pw, h: ph }
                : { x: sq.x + sq.w + d, y: lo, w: pw, h: ph };
        const door: Point =
          side === "n"
            ? { x: along, y: box.y + ph - 1 }
            : side === "s"
              ? { x: along, y: box.y }
              : side === "w"
                ? { x: box.x + pw - 1, y: along }
                : { x: box.x, y: along };
        const step: Point =
          side === "n"
            ? { x: 0, y: 1 }
            : side === "s"
              ? { x: 0, y: -1 }
              : side === "w"
                ? { x: 1, y: 0 }
                : { x: -1, y: 0 };
        const path: Point[] = [];
        for (let k = 1; k <= d + 1; k++) path.push({ x: door.x + step.x * k, y: door.y + step.y * k });
        candidates.push({ ...box, side, door, path, far: d, off: Math.abs(along + 0.5 - centre), order });
      }
  });
  candidates.sort((a, b) => a.far - b.far || a.off - b.off || a.order - b.order || a.x - b.x || a.y - b.y);

  const fits = (c: Candidate): boolean => {
    if (!meets(c, region) || c.x < region.x || c.y < region.y) return false;
    if (c.x + c.w > region.x + region.w || c.y + c.h > region.y + region.h) return false;
    if (blocks.some((b) => meets(c, b, 1))) return false;
    for (let y = c.y; y < c.y + c.h; y++)
      for (let x = c.x; x < c.x + c.w; x++) {
        const g = ground(x, y);
        if (g === null || NOT_BUILT.has(g)) return false;
      }
    return c.path.every((p) => {
      const g = ground(p.x, p.y);
      return g !== null && !NOT_WALKED.has(g) && !walls.some((w) => holds(w, p));
    });
  };
  const chosen: Candidate[] = [];
  for (const c of candidates) {
    if (chosen.length >= MARKET_MOST) break;
    // A tile clear of every plot chosen, and no footpath through another plot.
    if (chosen.some((o) => meets(c, o, 1) || o.path.some((p) => holds(c, p)) || c.path.some((p) => holds(o, p))))
      continue;
    if (fits(c)) chosen.push(c);
  }
  return chosen.map(({ x, y, w, h, side, door, path }) => ({ x, y, w, h, side, door, path }));
}
