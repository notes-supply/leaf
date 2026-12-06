/**
 * The maps a page's view becomes when zoomed right out: one of the whole region, a texel for every
 * 64 tiles; a finer one of the metropolis's surroundings, a texel for every 16 tiles over 8,192 tiles
 * round its square; and the whole country at that grain, for a far rung that is never shown a texel
 * larger than its own pixel (`MapShape`). They are parts of the region's plan: a pure function of the
 * seed and the plan's base (the towns stand on the land, and the roads are drawn), worked out where
 * the plan is, kept and carried as its other parts are, and fetched by a page under the plan's mark.
 *
 * A texel is one byte, which is all the map's shader reads of it (`TEXEL`): which part of the land
 * lies at its middle as a map draws it (`Land.sketchPart`: smooth ground, no speckle), how lit it
 * is by the slope of the land from the texels beside it (in shade, as it is, or in the light; deep
 * sea in shade), and whether a town's own ground ends there. Rivers, roads and the towns' squares
 * are drawn over the parts. Nothing of it changes while the plan does not; what a page marks over a
 * map (the parcels it knows) is the page's own.
 *
 * A map is worked out a row at a time (`MapWork`), so that a page with none can work its own out a
 * few rows a frame; whole at once, it is `workMap`. As bytes it says its seed, which map it is and
 * how it lies, with a check over its texels: whoever is given one finds out when it is not whole
 * or not its own (`readMap`), and works it out itself.
 */
import type { At } from "./cells.ts";
import { KIND, Reader, Writer } from "./columns.ts";
import { HEIGHT_FLOOR, HEIGHT_UNIT, P } from "./cover.ts";
import type { Land, Parts } from "./land.ts";
import { apart, cosine, sine } from "./noise.ts";
import type { PlanBase } from "./plan.ts";
import { REGION } from "./relief.ts";

/** By name: the whole region's, the metropolis's surroundings', and the whole country's at the town's grain. */
export const MAP_KINDS = ["region", "town", "country"] as const;
export type MapKind = (typeof MAP_KINDS)[number];

/** The key of a map among a seed's parts of the plan (`map-region`, `map-town`); a page asks for it with a slash (`map/region`). */
export const mapKey = (kind: MapKind): string => `map-${kind}`;

/** Texels along a side, tiles to a texel, and the tile at its corner. */
export interface MapShape {
  readonly side: number;
  readonly tiles: number;
  readonly x0: number;
  readonly y0: number;
}

/** Texels along a side and tiles to a texel. */
const SIZES: Readonly<Record<MapKind, { readonly side: number; readonly tiles: number }>> = {
  region: { side: REGION / 64, tiles: 64 },
  town: { side: 512, tiles: 16 },
  country: { side: REGION / 16, tiles: 16 },
};

/** How a map lies, the metropolis's square's middle being at `town`: the region's and the country's over all of it, the town's round the town and kept on the region. */
export function mapShape(kind: MapKind, town: At): MapShape {
  const { side, tiles } = SIZES[kind];
  const span = side * tiles;
  const corner = (v: number): number => Math.max(0, Math.min(REGION - span, Math.round(v - span / 2)));
  return { side, tiles, x0: corner(town.x), y0: corner(town.y) };
}

/** As its byte says it. */
export const LIT = { shade: 0, plain: 1, light: 2 } as const;

/**
 * A texel's byte: the land's part in its low four bits (its number in the land's own count,
 * `mapGrounds`), how lit it is in the two above (`LIT`, from bit `lit`), and the bit `own` where a
 * town's own ground ends.
 */
export const TEXEL = { parts: 15, lit: 4, lights: 3, own: 64 } as const;

/** Deep sea. */
export const SEA_TEXEL = P.water | (LIT.shade << TEXEL.lit);

/** The ground of each part of the land, by the part's number in a texel: what a map's shader colours a texel by. */
export const mapGrounds = (p: Parts): number[] => [
  p.open,
  p.wood,
  p.water,
  p.shallows,
  p.shore,
  p.road,
  p.bank,
  p.rock,
  p.face,
];

/** As 16 bits hold it. */
const stepsOf = (h: number): number => Math.max(0, Math.min(65535, Math.round((h - HEIGHT_FLOOR) / HEIGHT_UNIT)));
/** In those steps: a map draws it in shade. */
const DEEP_SEA = stepsOf(-0.012);

/** Its texels so far, read a row at a time, lit from the rows beside, and drawn over at the end. */
export class MapWork {
  readonly shape: MapShape;
  /** Row by row: the sea's until a row is read. */
  readonly texels: Uint8Array<ArrayBuffer>;
  readonly #land: Land;
  readonly #base: PlanBase;
  /** And whether each row has been read. */
  readonly #heights: Uint16Array;
  readonly #rows: Uint8Array;
  readonly #out = { h: 0 };

  /**
   * A map of a region's land (told of its towns, as every region's is) under its plan's base: one of
   * the plan's kinds, or any box of the country at any grain (`MapShape`), for a page that makes the
   * pictures of its far rungs itself (`sketchBox`).
   */
  constructor(land: Land, base: PlanBase, kind: MapKind | MapShape) {
    this.#land = land;
    this.#base = base;
    this.shape = typeof kind === "string" ? mapShape(kind, base.towns[0] ?? { x: REGION / 2, y: REGION / 2 }) : kind;
    const { side } = this.shape;
    this.texels = new Uint8Array(side * side).fill(SEA_TEXEL);
    this.#heights = new Uint16Array(side * side);
    this.#rows = new Uint8Array(side);
  }

  /** Each texel's part and height at its middle; how lit it is comes after (`light`). */
  read(y: number): void {
    const { side, tiles, x0, y0 } = this.shape;
    const half = tiles / 2;
    for (let x = 0; x < side; x++) {
      const part = this.#land.sketchPart(x0 + x * tiles + half, y0 + y * tiles + half, this.#out);
      const at = y * side + x;
      this.#heights[at] = stepsOf(this.#out.h);
      this.texels[at] = ((this.texels[at] ?? 0) & ~TEXEL.parts) | part;
    }
    this.#rows[y] = 1;
  }

  /** How the land falls across a texel, in the steps heights are counted in: from the texel on each side to the one on the other (at the map's edge its own), `north` and `south` being the rows read for those above and below it. */
  #fall(x: number, y: number, north: number, south: number): number {
    const { side } = this.shape;
    const hs = this.#heights;
    const [east, west] = [Math.min(side - 1, x + 1), Math.max(0, x - 1)];
    return (
      (hs[y * side + east] ?? 0) -
      (hs[y * side + west] ?? 0) +
      (hs[south * side + x] ?? 0) -
      (hs[north * side + x] ?? 0)
    );
  }

  /**
   * Says how lit each texel of some rows is (`from` up to but not `to`): by how the land falls
   * across it, from the texel on each side (at the map's edge, and beside a row not yet read, its
   * own), a step up of four fifths of a texel's tiles or more lit and as much down in shade; and
   * deep sea in shade. In whole numbers, so the same on every engine.
   */
  light(from: number, to: number): void {
    const { side, tiles } = this.shape;
    for (let y = Math.max(0, from); y < Math.min(side, to); y++) {
      const north = y > 0 && this.#rows[y - 1] === 1 ? y - 1 : y;
      const south = y < side - 1 && this.#rows[y + 1] === 1 ? y + 1 : y;
      for (let x = 0; x < side; x++) {
        const at = y * side + x;
        const fall = this.#fall(x, y, north, south) * 5;
        const deep = (this.#heights[at] ?? 0) < DEEP_SEA;
        const lit = deep || fall < -tiles * 4 ? LIT.shade : fall > tiles * 4 ? LIT.light : LIT.plain;
        this.texels[at] = ((this.texels[at] ?? 0) & ~(TEXEL.lights << TEXEL.lit)) | (lit << TEXEL.lit);
      }
    }
  }

  /** Or -1 for a tile off the map. */
  #at(x: number, y: number): number {
    const { side, tiles, x0, y0 } = this.shape;
    const [i, j] = [Math.floor((x - x0) / tiles), Math.floor((y - y0) / tiles)];
    return i < 0 || j < 0 || i >= side || j >= side ? -1 : j * side + i;
  }

  /** Lit as it was. */
  #part(x: number, y: number, part: number): void {
    const at = this.#at(x, y);
    if (at >= 0) this.texels[at] = ((this.texels[at] ?? 0) & ~TEXEL.parts) | part;
  }

  /**
   * Draws over the map what its rows do not read: the rivers as water, half as wide as they run;
   * the roads; each town's square; and where each town's own ground ends. Once, when every row is
   * read.
   */
  over(): void {
    const step = this.shape.tiles / 2;
    const { side, tiles, x0, y0 } = this.shape;
    const [x1, y1] = [x0 + side * tiles, y0 + side * tiles];
    const line = (ax: number, ay: number, bx: number, by: number, part: number, wide: number): void => {
      // A line that misses the map's box draws nothing on it: not walked.
      const reach = wide + step;
      if (Math.max(ax, bx) + reach < x0 || Math.min(ax, bx) - reach >= x1) return;
      if (Math.max(ay, by) + reach < y0 || Math.min(ay, by) - reach >= y1) return;
      const steps = Math.max(1, Math.ceil(apart(bx - ax, by - ay) / step));
      for (let s = 0; s <= steps; s++)
        for (let w = -wide; w <= wide; w += step)
          this.#part(ax + ((bx - ax) * s) / steps + w, ay + ((by - ay) * s) / steps, part);
    };
    const p = this.#land.waters.points;
    for (let k = 0; k + 1 < p.x.length; k++)
      if (p.on[k] === 1)
        line(p.x[k] ?? 0, p.y[k] ?? 0, p.x[k + 1] ?? 0, p.y[k + 1] ?? 0, P.water, (p.half[k] ?? 0) * 0.5);
    for (const road of this.#base.roads)
      road.points.forEach((a, k) => {
        const b = road.points[k + 1] ?? a;
        line(a.x, a.y, b.x, b.y, P.road, 0);
      });
    for (const town of this.#base.towns) {
      const [w, h] = town.square;
      for (let dy = -h; dy <= h; dy += step)
        for (let dx = -w; dx <= w; dx += step) this.#part(town.x + dx, town.y + dy, P.road);
      // The town's own ground, kept for it to grow on: its edge, by points round it nearer than a texel apart.
      const round = Math.max(24, Math.ceil((town.ground * 6.3) / this.shape.tiles));
      for (let k = 0; k < round; k++) {
        const a = (k / round) * Math.PI * 2;
        const at = this.#at(town.x + cosine(a) * town.ground, town.y + sine(a) * town.ground);
        if (at >= 0) this.texels[at] = (this.texels[at] ?? 0) | TEXEL.own;
      }
    }
  }
}

/** Worked out whole: its shape and its texels. */
export function workMap(land: Land, base: PlanBase, kind: MapKind): MapWork {
  const work = new MapWork(land, base, kind);
  for (let y = 0; y < work.shape.side; y++) work.read(y);
  work.light(0, work.shape.side);
  work.over();
  return work;
}

/**
 * A box of the country as a map draws it, `side` texels a side of `tiles` tiles each from (`x0`, `y0`):
 * read a row at a time (`read`), then lit and drawn over whole (`light`, `over`). Each texel is the
 * one the plan's own maps would have there at that grain; the box's outermost texels are lit from
 * their own side alone, so whoever wants every texel lit as the map is reads a texel's rim more.
 */
export const sketchBox = (land: Land, base: PlanBase, shape: MapShape): MapWork => new MapWork(land, base, shape);

/** Four texels at a time: another where any bit of them is. */
function checkOf(texels: Uint8Array): number {
  let h = 2166136261;
  for (let k = 0; k + 3 < texels.length; k += 4)
    h = Math.imul(
      h ^
        ((texels[k] ?? 0) | ((texels[k + 1] ?? 0) << 8) | ((texels[k + 2] ?? 0) << 16) | ((texels[k + 3] ?? 0) << 24)),
      16777619,
    );
  return h >>> 0;
}

/** A map as bytes: what it says of itself (its seed, which map it is, how it lies, a check over its texels), then its texels. */
export function mapBytes(seed: number, kind: MapKind, map: MapWork): Uint8Array<ArrayBuffer> {
  const w = new Writer(KIND.map);
  const { side, tiles, x0, y0 } = map.shape;
  w.f64([seed, MAP_KINDS.indexOf(kind), side, tiles, x0, y0, checkOf(map.texels)]);
  w.u8(map.texels);
  return w.bytes();
}

/** A seed's map worked out now and written as bytes: what the plan's work does for one that is neither carried nor kept. */
export const workedMap = (seed: number, land: Land, base: PlanBase, kind: MapKind): Uint8Array<ArrayBuffer> =>
  mapBytes(seed, kind, workMap(land, base, kind));

/**
 * A map's texels from its bytes, if they are whole and are this seed's map of this kind, lying as
 * it does with the metropolis's square's middle at `town`; else null, and whoever reads them works
 * the map out itself. The texels are read where they lie in the bytes.
 */
export function readMap(bytes: Uint8Array, seed: number, kind: MapKind, town: At): Uint8Array | null {
  try {
    const r = new Reader(bytes, KIND.map);
    const [said, texels] = [r.f64(), r.u8()];
    const { side, tiles, x0, y0 } = mapShape(kind, town);
    const lies = [seed, MAP_KINDS.indexOf(kind), side, tiles, x0, y0].every((v, k) => said[k] === v);
    const whole = r.done && said.length === 7 && texels.length === side * side && said[6] === checkOf(texels);
    return lies && whole ? texels : null;
  } catch {
    return null;
  }
}
