/**
 * The ground of a yard on its site: the country's (`art/country/`, `countryGround`) with the running
 * yard's land laid over it (`docs/COUNTRY.md`, section 11). On the tiles of the yard's plots, the
 * yard's own ground as a yard alone has it (`art/ground.ts`): its floor on the plots it has cleared,
 * the forest's elsewhere, the stream, what lies in the ground and the flowers on its own plots.
 * Everywhere else, the country's. The forest that rings a yard alone, and the ferns along its near
 * edge, are a yard alone's: here the country goes on round it.
 *
 * Where the two meet there is no seam. A pixel is the yard's where the tile its edge has wandered to
 * (as the yard's floor wanders every edge, `floorOf`) is on one of the land's plots, so the line
 * between them wanders as every edge of the ground does and never keeps to the grid. And the yard
 * paints in the country's pixels: its floor's noises are the country's own at the same place
 * (`floorOf` with the land's corner), so its grass and the meadow round it, and its forest's floor
 * and the country's woods, are drawn from the same drifts.
 *
 * A box's key is the country's (where it lies in the country, and the land that came under it) with
 * the yard's (which of the plots under it are cleared), and `revision` is the country's: the floor
 * reads both (`Hands.whose`), so a plot bought repaints only its own chunks, and land arriving only
 * the boxes that read it.
 */
import { type Land, NONE } from "@sequoia-leaf/factory";
import { vnoise } from "@sequoia-leaf/kit/util.ts";
import type { Region, TileBox } from "@sequoia-leaf/land";

import type { Box, Cleared, YardGround } from "../ground-source.ts";
import { origin } from "../origin.ts";
import { TILE } from "./belts.ts";
import { painted } from "./country/paint.ts";
import { countryGround } from "./country/source.ts";
import { floorOf, keyOf, landOver, pack, ROUGH } from "./ground.ts";

/** The ground of a yard on its site, and what it is told when the country's land changes. */
export interface SitedGround extends YardGround {
  /** The country's land over a box of its tiles changed: the boxes that read it paint again. */
  changed(box: TileBox): void;
  /** How many times the country's land has changed under this ground. */
  readonly revision: number;
  /** A box's floor as numbers (row by row, packed), before what is drawn over it: the country's, and the yard's on its own. */
  pixels(px: Uint32Array, b: Box, cleared: Cleared): Generator<void, void, undefined>;
  /** Whether a pixel of the page is the yard's own ground (its wandered tile is on one of the land's plots). */
  yards(x: number, y: number): boolean;
}

/** How far a pixel's edge wanders across (`seed` 21) or down (22), as the yard's floor has it (`floorOf`). */
const wander = (x: number, y: number, seed: number): number => (vnoise(x / 6, y / 6, seed) - 0.5) * 7;

/**
 * The ground of a yard on `land`, its corner where `origin.ts` says in the country of `region`. The
 * origin is read as each box is painted: a source is a value for the page's space as it is, and the
 * floor forgets everything when that moves.
 */
export function sitedGround(region: Region, land: Land): SitedGround {
  const country = countryGround(region);
  const mw = land.w * TILE;
  const mh = land.h * TILE;
  /** Whether a tile of the page is on one of the land's plots: the yard's own ground. */
  const ours = (tx: number, ty: number): boolean =>
    tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && (land.plot[ty * land.w + tx] ?? NONE) !== NONE;
  /** Whether a pixel of the page is the yard's: its wandered tile is (`o` the land's corner in the country). */
  const yards = (x: number, y: number, o: { x: number; y: number }): boolean => {
    const [cx, cy] = [x + o.x, y + o.y];
    return ours(Math.floor((x + wander(cx, cy, 21)) / TILE), Math.floor((y + wander(cx, cy, 22)) / TILE));
  };
  /** The yard's floor for the land's corner where it is now in the country, made again only when that moves. */
  const floors = { at: { x: Number.NaN, y: Number.NaN }, floor: floorOf(land) };
  const floorAt = (o: { x: number; y: number }): ReturnType<typeof floorOf> => {
    if (floors.at.x !== o.x || floors.at.y !== o.y) Object.assign(floors, { at: o, floor: floorOf(land, o, false) });
    return floors.floor;
  };
  /** Whether any pixel of a box may be the yard's: it meets the land's box, with a tile to spare for the wander. */
  const meets = (b: Box): boolean => b.x < mw + TILE && b.y < mh + TILE && b.x + b.w > -TILE && b.y + b.h > -TILE;

  /** The yard's own pixels of a box laid into `px` (the box's, row by row, packed), a row a step; the country's left as they were. */
  function* yardPixels(px: Uint32Array, b: Box, cleared: Cleared): Generator<void, void, undefined> {
    const o = origin();
    const at = floorAt(o);
    for (let row = 0; row < b.h; row++, yield) {
      const y = b.y + row;
      for (let k = 0; k < b.w; k++) {
        const x = b.x + k;
        if (!yards(x, y, o)) continue;
        const plot = land.plot[Math.floor(y / TILE) * land.w + Math.floor(x / TILE)] ?? NONE;
        px[row * b.w + k] = pack(at(x + o.x, y + o.y, !cleared(plot)));
      }
    }
  }

  return {
    land,
    bounds: null,
    get revision() {
      return country.revision;
    },
    changed: (box) => country.changed(box),
    key: (b, cleared) => (meets(b) ? `${country.key(b, cleared)}|${keyOf(land, b, cleared)}` : country.key(b, cleared)),
    *pixels(px, b, cleared) {
      const o = origin();
      yield* painted(region, b.x + o.x, b.y + o.y, b.w, b.h, px);
      if (meets(b)) yield* yardPixels(px, b, cleared);
    },
    *painting(g, b, cleared) {
      const img = g.createImageData(b.w, b.h);
      yield* this.pixels(new Uint32Array(img.data.buffer), b, cleared);
      g.putImageData(img, 0, 0);
      if (meets(b)) yield* landOver(g, land, b, cleared);
    },
    yards: (x, y) => yards(x, y, origin()),
    rough(tx, ty, cleared) {
      if (!ours(tx, ty)) return country.rough(tx, ty, cleared);
      const i = ty * land.w + tx;
      return land.water[i] === 1 ? ROUGH.water : cleared(land.plot[i] ?? NONE) ? ROUGH.cleared : ROUGH.wild;
    },
    colour(x, y) {
      const o = origin();
      if (!yards(x, y, o)) return country.rough(Math.floor(x / TILE), Math.floor(y / TILE), () => false);
      return floorAt(o)(x + o.x, y + o.y, false);
    },
  };
}
