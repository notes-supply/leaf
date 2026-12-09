/**
 * A site's ground as its land is made from it (`siteLand`): the seed's land over the site's box, tile
 * by tile and row by row, with what of it the rule reads. A site's box is read once, when the site is
 * taken; the rest of the work never asks the land again, so it can be tried on ground drawn by hand.
 */
import { hashU } from "@sequoia-leaf/core/plane.ts";
import {
  fieldOf,
  groundNumber,
  groundsOf,
  type Land,
  LAND_CHUNK,
  MORE,
  type Parcel,
  type Region,
} from "@sequoia-leaf/land";

/** The seed's grounds by name, as numbers (`GROUNDS`). */
export const SEED = {
  grass: groundNumber("grass"),
  trees: groundNumber("trees"),
  clay: groundNumber("clay"),
  stone: groundNumber("stone"),
  water: groundNumber("water"),
  road: groundNumber("road"),
  sand: groundNumber("sand"),
  shallows: groundNumber("shallow-water"),
  marsh: groundNumber("marsh"),
  rock: groundNumber("bare-rock"),
  face: groundNumber("rock-face"),
} as const;

export interface SiteGround {
  /** The site's box, in tiles. */
  readonly w: number;
  readonly h: number;
  /** The seed's ground of each tile (`SEED`). */
  readonly ground: Uint8Array;
  /** 1 on each tile of the site's outline. The plan's outline holds no water, shallows, rock face or road. */
  readonly inside: Uint8Array;
  /** How high each tile lies among the outline's: 0 for its lowest, 255 for its highest. */
  readonly high: Uint8Array;
  /** How wet each tile is, 0 to 3, as the land says (`MORE.land.wet`); 0 on water. */
  readonly wet: Uint8Array;
  /** The site's gate, in tiles of the box. */
  readonly gate: readonly [number, number];
  /** Where the world says its yard stands (x, y, w, h in tiles of the box), its stamp whole inside, if it says. */
  readonly yard?: readonly [number, number, number, number];
  /** A number of the site's own, from its id, which every choice made by chance is salted with. */
  readonly salt: number;
}

/** A site's outline as a byte a tile of its box (1 on its own tiles), and its gate in the box: all the stamp asks (`holds`). */
export function outlineOf(region: Region, site: Parcel): Pick<SiteGround, "w" | "h" | "inside" | "gate"> {
  const outline = region.layout.outline(site);
  if (outline.tiles !== site.area || outline.w !== site.w || outline.h !== site.h)
    throw new Error(`The plan does not know site ${site.n}: add its town's part first.`);
  const gate = site.gate ?? { x: site.x + site.w / 2, y: site.y + site.h / 2 };
  return { w: site.w, h: site.h, inside: outline.box(), gate: [gate.x - site.x, gate.y - site.y] };
}

/** A site's ground, read from its region, whose plan must hold the site's town's part. */
export function siteGround(region: Region, site: Parcel): SiteGround {
  const { w, h, inside, gate } = outlineOf(region, site);
  const ground = groundsOf(region.land, site.x, site.y, w, h);
  const { height, wet } = moreOf(region.land, site.x, site.y, w, h);
  let [low, top] = [Infinity, -Infinity];
  for (let i = 0; i < w * h; i++)
    if (inside[i] === 1) [low, top] = [Math.min(low, height[i] ?? 0), Math.max(top, height[i] ?? 0)];
  const span = Math.max(1, top - low);
  const high = Uint8Array.from(height, (v) => Math.max(0, Math.min(255, Math.round(((v - low) * 255) / span))));
  return { w, h, ground, inside, high, wet, gate, salt: hashU(site.n % 4294967296, Math.floor(site.n / 4294967296)) };
}

/** Each tile's height (`MORE.height`, 16 bits) and wetness, read a chunk at a time. */
function moreOf(land: Land, x0: number, y0: number, w: number, h: number): { height: Uint16Array; wet: Uint8Array } {
  const height = new Uint16Array(w * h);
  const wet = new Uint8Array(w * h);
  const { water, shallows } = land.parts;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [tx, ty] = [x0 + x, y0 + y];
      const [cx, cy] = [Math.floor(tx / LAND_CHUNK), Math.floor(ty / LAND_CHUNK)];
      const at = ((ty - cy * LAND_CHUNK) * LAND_CHUNK + tx - cx * LAND_CHUNK) * MORE.bytes;
      const more = land.more(cx, cy);
      const i = y * w + x;
      height[i] = ((more[at + MORE.height] ?? 0) << 8) | (more[at + MORE.height + 1] ?? 0);
      const g = land.chunk(cx, cy)[at / MORE.bytes];
      if (g !== water && g !== shallows) wet[i] = fieldOf(more[at + MORE.kind] ?? 0, MORE.land.wet);
    }
  return { height, wet };
}

/** How many of the tiles within `r` of each tile, across and down, are the seed's trees: of the (2r + 1) by (2r + 1) round it. */
export function treesAround(g: Pick<SiteGround, "w" | "h" | "ground">, r: number): Uint8Array {
  const { w, h, ground } = g;
  const sum = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += ground[y * w + x] === SEED.trees ? 1 : 0;
      sum[(y + 1) * (w + 1) + x + 1] = row + (sum[y * (w + 1) + x + 1] ?? 0);
    }
  }
  const at = (x: number, y: number): number =>
    sum[Math.max(0, Math.min(h, y)) * (w + 1) + Math.max(0, Math.min(w, x))] ?? 0;
  return Uint8Array.from({ length: w * h }, (_, i) => {
    const [x, y] = [i % w, Math.floor(i / w)];
    return at(x + r + 1, y + r + 1) - at(x - r, y + r + 1) - at(x + r + 1, y - r) + at(x - r, y - r);
  });
}
