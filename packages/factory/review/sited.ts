/**
 * Lands for review, until site lands exist (`packages/country`): the guild land's stamp, out to a
 * ring, laid at an offset inside a larger land (`docs/COUNTRY.md`, section 6), with irregular plots
 * round it, some ground in them, and a stream. Each is made as a land record (`landText`) and read
 * back from it under the SHA-256 of its text, as Leaf names one, so a yard placed on it is a yard on
 * a record (`SITED`).
 *
 * The plots round the stamp are the cells of a jittered grid of points about `CELL` tiles apart,
 * each tile on the nearest point's: about 400 tiles each by default, any shape but a rectangle.
 */
import * as F from "../src/index.ts";

/** About how far apart the points the plots round the stamp grow from are, in tiles. */
const DEFAULT_CELL = 20;

/** What a review land is made of. */
export interface SitedLand {
  /** Its size. */
  readonly w: number;
  readonly h: number;
  /** The ring of the guild land the stamp goes out to: 1 the homestead, up to 4 all of it. */
  readonly ring: number;
  /** Where the guild land's corner of the stamp's box lies on it. */
  readonly at: readonly [number, number];
  /** Ids of the stamp's plots left out: their tiles are plots of the land round it. */
  readonly without?: readonly string[];
  /** A number that moves the points round the stamp. */
  readonly seed?: number;
  /** About how far apart the points the plots round the stamp grow from are: `CELL` unless said. */
  readonly cell?: number;
}

/** A number from 0 below 1, the same for the same three. */
const noise = (a: number, b: number, c: number): number => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b ^ 0xc2b2ae35, 0x27d4eb2f) ^ Math.imul(c, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
};

/** The guild land's box out to a ring, on the guild land: its corner and size. */
export function stampBox(ring: number): { x: number; y: number; w: number; h: number } {
  const [ox, oy] = F.LAND.origin;
  return {
    x: ox - ring * F.PLOT_W,
    y: oy - ring * F.PLOT_H,
    w: (2 * ring + 1) * F.PLOT_W,
    h: (2 * ring + 1) * F.PLOT_H,
  };
}

/** The parts of a review land (`SitedLand`). */
export function sitedParts(s: SitedLand): F.LandParts {
  const { w, h } = s;
  const box = stampBox(s.ring);
  const [ax, ay] = s.at;
  const deposit = new Uint8Array(w * h).fill(F.NONE);
  const [water, ford, trunk, plot] = [
    new Uint8Array(w * h),
    new Uint8Array(w * h),
    new Uint8Array(w * h),
    new Uint8Array(w * h).fill(F.NONE),
  ];
  const kept = F.LAND.plots.filter((p) => p.ring <= s.ring && !(s.without ?? []).includes(p.id));
  const plots: F.PlotParts[] = kept.map((p) => ({
    id: p.id,
    name: p.name,
    why: p.why,
    price: p.price,
    ring: p.ring,
    step: p.step,
    ...(p.clearing ? { clearing: wantsOf(p.clearing) } : {}),
  }));
  const placeOf = new Map<number, number>(kept.map((p, n) => [p.plot, n]));
  // The stamp: the guild land's tiles, each at its offset from the box's corner.
  for (let y = 0; y < box.h; y++)
    for (let x = 0; x < box.w; x++) {
      const from = (box.y + y) * F.LAND.w + box.x + x;
      const to = (ay + y) * w + ax + x;
      const n = placeOf.get(F.LAND.plot[from] ?? F.NONE);
      if (n === undefined) continue;
      plot[to] = n;
      deposit[to] = F.LAND.deposit[from] ?? F.NONE;
      [water[to], ford[to]] = [F.LAND.water[from] ?? 0, F.LAND.ford[from] ?? 0];
      trunk[to] = (F.LAND.tree[from] ?? -1) >= 0 ? 1 : 0;
    }
  roundStamp(s, { deposit, water, trunk, plot }, plots);
  const [dx, dy] = F.LAND.depot;
  return { w, h, deposit, water, ford, trunk, plot, plots, depot: [dx - box.x + ax, dy - box.y + ay] };
}

/** A clearing's counts by name. */
const wantsOf = (counts: Float64Array): F.Wants =>
  Object.fromEntries(F.ALL_ITEMS.flatMap((k) => ((counts[k] ?? 0) > 0 ? [[F.itemName(k), counts[k] ?? 0]] : [])));

/** The land round the stamp: its tiles on the plots of a jittered grid of points, with patches of clay and stone, woods and a stream. */
function roundStamp(
  s: SitedLand,
  t: { deposit: Uint8Array; water: Uint8Array; trunk: Uint8Array; plot: Uint8Array },
  plots: F.PlotParts[],
): void {
  const { w, h } = s;
  const seed = s.seed ?? 1;
  const CELL = s.cell ?? DEFAULT_CELL;
  const cols = Math.ceil(w / CELL);
  const point = (gx: number, gy: number): [number, number] => [
    gx * CELL + noise(gx, gy, seed) * CELL,
    gy * CELL + noise(gy, gx, seed + 1) * CELL,
  ];
  const placeOf = new Map<number, number>();
  const [clay, stone] = [F.item("clay"), F.item("stone")];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (t.plot[i] !== F.NONE) continue;
      // The nearest point, among those of the cells round the tile's.
      const [cx, cy] = [Math.floor(x / CELL), Math.floor(y / CELL)];
      let best = 0;
      let near = Infinity;
      for (let gy = cy - 1; gy <= cy + 1; gy++)
        for (let gx = cx - 1; gx <= cx + 1; gx++) {
          if (gx < 0 || gy < 0 || gx >= cols) continue;
          const [px, py] = point(gx, gy);
          const d = (px - x) ** 2 + (py - y) ** 2;
          if (d < near) [near, best] = [d, gy * cols + gx];
        }
      let n = placeOf.get(best);
      if (n === undefined) {
        n = plots.length;
        placeOf.set(best, n);
        plots.push({
          id: `n${best}`,
          name: `Wild plot ${best}`,
          why: "Land round the yard.",
          price: 300_000,
          ring: 5,
          step: 6,
        });
      }
      t.plot[i] = n;
      const r = noise(x >> 2, y >> 2, seed + 7);
      if (r < 0.04) t.deposit[i] = clay;
      else if (r < 0.07) t.deposit[i] = stone;
      else if (r > 0.97) t.trunk[i] = 1;
      // A stream down the land's west side, two tiles wide.
      if (Math.abs(x - (12 + Math.round(4 * Math.sin(y / 9)))) <= 1)
        [t.water[i], t.deposit[i], t.trunk[i]] = [1, F.NONE, 0];
    }
}

/** A review land as Leaf would hold it: made as a record, and read back under the SHA-256 of its text. */
export function sitedLand(s: SitedLand): { land: F.Land; text: string } {
  const text = F.landText(sitedParts(s));
  const id = new Bun.CryptoHasher("sha256").update(text).digest("hex");
  const land = F.landFromRecord(text, id);
  if (!land) throw new Error("a review land does not read back from its record");
  return { land, text };
}
