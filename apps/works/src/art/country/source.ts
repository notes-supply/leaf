/**
 * The country's ground with nothing on it, as a ground source of the floor (`ground-source.ts`): the
 * seeded land of a region (`packages/land`), painted a box at a time (`paint.ts`) in the Works' own
 * hand. It goes on every way (`bounds` null); places of the page become the country's through
 * `toCountry` (`origin.ts`), so a box's key is where it lies in the country.
 *
 * The region's plan grows as its parts come (`CountryRegion`, `country.ts`): a town's part lays its
 * lanes and cuts its sites. Each part's box of land is told to the source (`changed`), and every box
 * whose pixels read that land then has another key, so the floor paints it again; `revision` moves
 * with it, for `Hands.whose`, so the floor looks for such boxes. Yards are laid over it by a source
 * that asks this one for the boxes, or the parts of boxes, no yard covers.
 */

import type { Region, TileBox } from "@sequoia-leaf/land";

import type { GroundSource } from "../../ground-source.ts";
import { toCountry } from "../../origin.ts";
import { G, ROUGH, SHIFT } from "./looks.ts";
import { painted } from "./paint.ts";
import { BORDER } from "./patch.ts";

/** Tiles past a box that its pixels may read: its patch's border, and past that a bridge's way (five tiles). */
const READS = BORDER + 6;

/** The country's ground, and what it is told when the land under it changes. */
export interface CountryGround extends GroundSource {
  /** The land over a box of tiles changed (`CountryRegion.came`): every box whose pixels read it paints again. */
  changed(box: TileBox): void;
  /** How many times the land has changed under this source: for `Hands.whose`. */
  readonly revision: number;
}

/**
 * The country plain, while it is coming (a yard on its site drawn before its region is open,
 * `sitedGround`): the grass's flat colour everywhere, keyed by where a box lies alone, so that once
 * the country comes every box of it has another key and is painted again.
 */
export function plainCountry(): CountryGround {
  const plain = ROUGH[G.grass] ?? "#000000";
  return {
    bounds: null,
    revision: 0,
    changed: () => undefined,
    key(b) {
      const at = toCountry(b.x, b.y);
      return `plain:${at.x},${at.y},${b.w},${b.h}`;
    },
    *painting(g, b) {
      g.fillStyle = plain;
      g.fillRect(0, 0, b.w, b.h);
      // One step: a box painted plain is done at once.
      yield;
    },
    rough: () => plain,
  };
}

export function countryGround(region: Region): CountryGround {
  const { land } = region;
  /** The boxes of land told changed, in tiles of the country, first first. */
  const changes: TileBox[] = [];
  /** How many of the changes a box of the country's pixels has seen: the last one whose land its pixels read. */
  const seen = (x: number, y: number, w: number, h: number): number => {
    const [tx0, ty0] = [Math.floor(x / 16) - READS, Math.floor(y / 16) - READS];
    const [tx1, ty1] = [Math.floor((x + w - 1) / 16) + READS, Math.floor((y + h - 1) / 16) + READS];
    for (let k = changes.length - 1; k >= 0; k--) {
      const c = changes[k];
      if (c && c.x0 <= tx1 && c.x1 > tx0 && c.y0 <= ty1 && c.y1 > ty0) return k + 1;
    }
    return 0;
  };
  return {
    bounds: null,
    get revision() {
      return changes.length;
    },
    changed(box) {
      changes.push(box);
    },
    key(b) {
      const at = toCountry(b.x, b.y);
      return `${at.x},${at.y},${b.w},${b.h},${seen(at.x, at.y, b.w, b.h)}`;
    },
    *painting(g, b) {
      const at = toCountry(b.x, b.y);
      const img = g.createImageData(b.w, b.h);
      yield* painted(region, at.x, at.y, b.w, b.h, new Uint32Array(img.data.buffer));
      g.putImageData(img, 0, 0);
    },
    rough(tx, ty) {
      const at = toCountry(tx << SHIFT, ty << SHIFT);
      return ROUGH[land.at(at.x >> SHIFT, at.y >> SHIFT)] ?? ROUGH[G.water] ?? "#000000";
    },
  };
}
