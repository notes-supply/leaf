/**
 * The page's country-wild worker, built beside the page as `country-wild.worker.js`: the land past the regions made,
 * from the world's seed alone (`wildLand`), meeting the made land's heights at its edges; and the haze, which thickens
 * the farther a place lies from a home or a town, so the world fades out with no line where it ends. As the sheets the
 * world's tool draws (`packages/world/tools/sheet.ts`), whose haze the lead approved.
 *
 * Asked: `["haze", id, seed, box, places]`: the box to cover (x, y, w, h, in tiles) and each home's and town's box
 * (x, y, w, h, one after another). Answers: `["haze", id, cw, ch, haze]`, a byte a `HAZE_CELL` (0 clear, 255 all haze).
 * Asked: `["wild", id, seed, cell, made, tiles, tints]`: the square, the made regions (cell, size, at, and the heights
 * of those beside it), whether its ground a tile is wanted, and the page's tints. Answers:
 * `["wild", id, height, wide, ground, far]` (`ground` and `far` null unless asked for).
 */
import { isRecord } from "@sequoia-leaf/kit/net.ts";
import { workerSide } from "@sequoia-leaf/kit/worker.ts";
import { HEIGHT_STEP } from "@sequoia-leaf/world";
import { madeEdges, type MadeSquare } from "@sequoia-leaf/world/grow";
import { noiseOf, wildLand } from "@sequoia-leaf/world/make";
import { REGION, type XY } from "@sequoia-leaf/world/regions";

import { HAZE_CELL, WILD_STEP, wildHeights, wildTiles } from "./country/cells.ts";
import { blockColours, FAR_BLOCK, litColours, tinted, WIDE_BLOCK } from "./country/colours.ts";

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** How hazed each cell of a box is: by tiles to the nearest place (two passes of a chamfer), its edge wandering. */
function haze(
  seed: number,
  box: readonly number[],
  places: Float64Array,
): { cw: number; ch: number; bytes: Uint8Array } {
  const [x = 0, y = 0, w = 0, h = 0] = box;
  const [cw, ch] = [Math.ceil(w / HAZE_CELL), Math.ceil(h / HAZE_CELL)];
  const d = new Float32Array(cw * ch).fill(1e9);
  for (let k = 0; k + 3 < places.length; k += 4) {
    const [rx = 0, ry = 0, rw = 0, rh = 0] = places.subarray(k, k + 4);
    for (let j = Math.floor((ry - y) / HAZE_CELL); j <= (ry + rh - y) / HAZE_CELL; j++)
      for (let i = Math.floor((rx - x) / HAZE_CELL); i <= (rx + rw - x) / HAZE_CELL; i++)
        if (i >= 0 && j >= 0 && i < cw && j < ch) d[j * cw + i] = 0;
  }
  const step = (i: number, j: number, di: number, dj: number): void => {
    const [ni, nj] = [i + di, j + dj];
    if (ni < 0 || nj < 0 || ni >= cw || nj >= ch) return;
    const via = (d[nj * cw + ni] ?? 1e9) + HAZE_CELL * Math.hypot(di, dj);
    if (via < (d[j * cw + i] ?? 1e9)) d[j * cw + i] = via;
  };
  const fore = [
    [-1, 0],
    [0, -1],
    [-1, -1],
    [1, -1],
  ] as const;
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) for (const [di, dj] of fore) step(i, j, di, dj);
  for (let j = ch - 1; j >= 0; j--) for (let i = cw - 1; i >= 0; i--) for (const [di, dj] of fore) step(i, j, -di, -dj);
  const { fbm } = noiseOf(seed);
  const bytes = new Uint8Array(cw * ch);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      const [px, py] = [x + (i + 0.5) * HAZE_CELL, y + (j + 0.5) * HAZE_CELL];
      // The haze's edge wanders, so it follows no line.
      const t = smooth(((d[j * cw + i] ?? 1e9) - 500 - 500 * (fbm(px, py, 1100, 97, 3) - 0.5)) / 1200);
      bytes[j * cw + i] = Math.round(t * 255);
    }
  return { cw, ch, bytes };
}

/** A made region as `madeEdges` reads it: where it lies, and its heights (none for one not beside the square asked). */
const madeOf = (v: unknown): MadeSquare[] =>
  Array.isArray(v)
    ? v.flatMap((m: unknown): MadeSquare[] => {
        if (!isRecord(m)) return [];
        const { cell, size, at, height } = m;
        if (!isXY(cell) || !isXY(at) || typeof size !== "number") return [];
        return [{ file: { cell, size, at }, height: height instanceof Uint8Array ? height : NONE }];
      })
    : [];
const NONE = new Uint8Array();
const isXY = (v: unknown): v is XY =>
  Array.isArray(v) && v.length === 2 && typeof v[0] === "number" && typeof v[1] === "number";

/** Wild squares made (their cells, some 300 KB each), so one asked again for its ground a tile is not made again. */
const lands = new Map<string, ReturnType<typeof wildLand>>();
const KEPT_LANDS = 24;

/**
 * A wild square: its heights (a byte a texel), its colours drawn back past the window (lit), and where asked its ground
 * a tile and its colours for the window. The page sends the heights of every made square beside it: `wildLand` reads
 * only the edges within its reach, all of them those squares'.
 */
function wild(
  seed: number,
  cell: XY,
  made: readonly MadeSquare[],
  tiles: boolean,
  tints: Uint8Array,
): { height: Uint8Array; wide: Uint8Array; ground: Uint8Array | null; far: Uint8Array | null } {
  const key = `${seed}:${cell.join(",")}`;
  const land = lands.get(key) ?? wildLand(seed, cell, WILD_STEP, madeEdges(made));
  lands.set(key, land);
  for (const k of lands.keys()) if (lands.size > KEPT_LANDS) lands.delete(k);
  const q = REGION / HEIGHT_STEP;
  const height = wildHeights(land.n, land.height, q);
  const wide = litColours(tinted(land.ground, land.n, tints), land.n, height, q, WIDE_BLOCK);
  if (!tiles) return { height, wide, ground: null, far: null };
  const ground = wildTiles(cell, land.n, land.ground);
  return { height, wide, ground, far: blockColours(ground, REGION, tints, FAR_BLOCK) };
}

const answer = workerSide((said) => {
  if (!Array.isArray(said)) return;
  const [kind, id, seed] = said;
  if (typeof id !== "number" || typeof seed !== "number") return;
  try {
    if (kind === "haze" && Array.isArray(said[3]) && said[4] instanceof Float64Array) {
      const h = haze(seed, said[3].map(Number), said[4]);
      answer(["haze", id, h.cw, h.ch, h.bytes], [h.bytes.buffer]);
    }
    if (kind === "wild" && isXY(said[3]) && said[6] instanceof Uint8Array) {
      const w = wild(seed, said[3], madeOf(said[4]), said[5] === true, said[6]);
      const moved = [w.height, w.wide, w.ground, w.far].flatMap((b) => (b === null ? [] : [b.buffer]));
      answer(["wild", id, w.height, w.wide, w.ground, w.far], moved);
    }
  } catch (error) {
    // Said, so it is seen; the page draws haze where this would have been.
    console.error("The country-wild worker could not make what it was asked", error);
    answer([kind, id]);
  }
});
