/**
 * Where a road crosses water, as the land lays it (`land.ts`, `#layOn`): road ground over the river,
 * its kind byte saying a bridge or a ford (`MORE.road`). The map's tiles read it (`tiles.ts`) so a
 * crossing is drawn as the near view draws it, planks and rails or a ford's stones, never plain road;
 * and a bridge runs the way more of its tiles lie, as the near art has it (`art/country/patch.ts`).
 */
import { SEED } from "@sequoia-leaf/country/ground";
import { type Land, LAND_CHUNK, MORE, REGION } from "@sequoia-leaf/land";

/** What crosses water on a tile. */
export const CROSS = { none: 0, bridge: 1, ford: 2 } as const;
/** Tiles either way a crossing's run is counted over. */
export const CROSS_REACH = 5;

/** The crossings of a box of tiles `w` by `h` from (`x0`, `y0`), and which way each runs. */
export interface Crossings {
  /** What crosses water at (`i`, `j`) of the box (`CROSS`). */
  at(i: number, j: number): number;
  /** Whether the crossing at (`i`, `j`) runs east and west: more of it lies along a row than a column, `CROSS_REACH` tiles either way. */
  across(i: number, j: number): boolean;
}

/** The crossings of a box of tiles, from the land's own kind bytes. */
export function crossingsIn(land: Pick<Land, "at" | "more">, x0: number, y0: number, w: number, h: number): Crossings {
  const kinds = new Uint8Array(w * h);
  const { bridge, ford } = MORE.road;
  const m = LAND_CHUNK - 1;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [x, y] = [x0 + i, y0 + j];
      if (x < 0 || y < 0 || x >= REGION || y >= REGION || land.at(x, y) !== SEED.road) continue;
      const more = land.more(Math.floor(x / LAND_CHUNK), Math.floor(y / LAND_CHUNK));
      const kind = more[((y & m) * LAND_CHUNK + (x & m)) * MORE.bytes + MORE.kind] ?? 0;
      kinds[j * w + i] = (kind & bridge) !== 0 ? CROSS.bridge : (kind & ford) !== 0 ? CROSS.ford : CROSS.none;
    }
  const at = (i: number, j: number): number => (i < 0 || j < 0 || i >= w || j >= h ? 0 : (kinds[j * w + i] ?? 0));
  return {
    at,
    across: (i, j) => {
      const c = at(i, j);
      let [alongX, alongY] = [0, 0];
      for (let k = 1; k <= CROSS_REACH; k++) {
        alongX += Number(at(i + k, j) === c) + Number(at(i - k, j) === c);
        alongY += Number(at(i, j + k) === c) + Number(at(i, j - k) === c);
      }
      return alongX >= alongY;
    },
  };
}
