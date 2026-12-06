/**
 * The land's own tiles as a map shows them near in (`zoom.ts`: 2 to 8 pixels a tile): blocks of
 * `TILE_BLOCK` tiles (a chunk of the land each), every tile drawn from its ground and the four round it
 * (`looks.ts`): grass, woods as a canopy, water with its bank, roads and lanes as the earth they are, a
 * town's square as setts. A block is made in steps a frame at a time, the blocks nearest the middle of
 * the view first: the land's chunks it reads one a step (the land makes a chunk the first time it is
 * read, about 2 ms in Bun), then its tiles and its pixels in one. Nothing here asks Leaf.
 */
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { type Land, LAND_CHUNK, REGION } from "@sequoia-leaf/land";

import { type TileAt, tilePixel } from "./looks.ts";
import type { Bounds } from "./zoom.ts";

/** Tiles along a side of a block: a chunk of the land. */
export const TILE_BLOCK = LAND_CHUNK;
/** Pixels of blocks kept made, of every size: at four bytes a pixel, about 64 MB. */
const KEPT_PIXELS = 16_000_000;

/** A block of tiles being drawn at `k` pixels a tile. */
class Block {
  readonly canvas: HTMLCanvasElement;
  readonly x0: number;
  readonly y0: number;
  readonly k: number;
  done = false;
  /** The chunks still to be made before its tiles are read: its own and those round it its rim reads. */
  readonly #chunks: [number, number][] = [];

  constructor(bi: number, bj: number, k: number) {
    this.k = k;
    this.x0 = bi * TILE_BLOCK;
    this.y0 = bj * TILE_BLOCK;
    this.canvas = makeCanvas(TILE_BLOCK * k, TILE_BLOCK * k).c;
    for (let j = bj - 1; j <= bj + 1; j++) for (let i = bi - 1; i <= bi + 1; i++) this.#chunks.push([i, j]);
  }

  /** A step: a chunk made, or, with all made, its tiles read and painted. */
  step(land: Pick<Land, "at" | "chunk">, square: (x: number, y: number) => boolean): void {
    const next = this.#chunks.pop();
    if (next !== undefined) {
      const [ci, cj] = next;
      const max = REGION / LAND_CHUNK;
      if (ci >= 0 && cj >= 0 && ci < max && cj < max) land.chunk(ci, cj);
      return;
    }
    this.#paint(land, square);
    this.done = true;
  }

  #paint(land: Pick<Land, "at" | "chunk">, square: (x: number, y: number) => boolean): void {
    const side = TILE_BLOCK + 2;
    const grounds = new Uint8Array(side * side);
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++) grounds[j * side + i] = land.at(this.x0 + i - 1, this.y0 + j - 1);
    const { k } = this;
    const px = TILE_BLOCK * k;
    const g = this.canvas.getContext("2d");
    if (g === null) return;
    const img = g.createImageData(px, px);
    const out = new Uint32Array(img.data.buffer);
    const at = (i: number, j: number): number => grounds[(j + 1) * side + i + 1] ?? 0;
    for (let j = 0; j < TILE_BLOCK; j++)
      for (let i = 0; i < TILE_BLOCK; i++) {
        const [tx, ty] = [this.x0 + i, this.y0 + j];
        const t: TileAt = {
          ground: at(i, j),
          n: at(i, j - 1),
          e: at(i + 1, j),
          s: at(i, j + 1),
          w: at(i - 1, j),
          square: square(tx, ty),
        };
        for (let v = 0; v < k; v++)
          for (let u = 0; u < k; u++) out[(j * k + v) * px + i * k + u] = tilePixel(t, tx, ty, u, v, k);
      }
    g.putImageData(img, 0, 0);
  }
}

/** The land's tiles drawn as blocks, made as views ask for them. */
export class LandTiles {
  readonly #land: Pick<Land, "at" | "chunk">;
  readonly #squares: readonly Bounds[];
  readonly #blocks = new Map<string, Block>();
  #pixels = 0;

  /** On a region's land, with its towns' squares (setts there, in tiles). */
  constructor(land: Pick<Land, "at" | "chunk">, squares: readonly Bounds[]) {
    this.#land = land;
    this.#squares = squares;
  }

  #square = (x: number, y: number): boolean =>
    this.#squares.some((s) => x >= s.x0 && x < s.x1 && y >= s.y0 && y < s.y1);

  /** The blocks drawn whole at `k` pixels a tile that touch a box of tiles. */
  blocks(k: number, box: Bounds): { readonly canvas: HTMLCanvasElement; readonly x0: number; readonly y0: number }[] {
    return this.#wanted(k, box).flatMap(({ key }) => {
      const b = this.#blocks.get(key);
      return b?.done === true ? [b] : [];
    });
  }

  /** Whether any block a box wants at `k` pixels a tile is still to be drawn. */
  making(k: number, box: Bounds): boolean {
    return this.#wanted(k, box).some(({ key }) => this.#blocks.get(key)?.done !== true);
  }

  /** The blocks a box wants, nearest its middle first. */
  #wanted(k: number, box: Bounds): { key: string; i: number; j: number }[] {
    const [mx, my] = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
    const out: { key: string; i: number; j: number; far: number }[] = [];
    const last = REGION / TILE_BLOCK - 1;
    for (
      let j = Math.max(0, Math.floor(box.y0 / TILE_BLOCK));
      j <= Math.min(last, Math.floor(box.y1 / TILE_BLOCK));
      j++
    )
      for (
        let i = Math.max(0, Math.floor(box.x0 / TILE_BLOCK));
        i <= Math.min(last, Math.floor(box.x1 / TILE_BLOCK));
        i++
      )
        out.push({
          key: `${k}:${i},${j}`,
          i,
          j,
          far: Math.hypot((i + 0.5) * TILE_BLOCK - mx, (j + 0.5) * TILE_BLOCK - my),
        });
    return out.toSorted((a, b) => a.far - b.far);
  }

  /** Draws what a box wants at `k` pixels a tile for no more than `ms` milliseconds; says whether a block was finished. */
  work(k: number, box: Bounds, ms: number, now: () => number): boolean {
    const until = now() + ms;
    let finished = false;
    for (const { key, i, j } of this.#wanted(k, box)) {
      let b = this.#blocks.get(key);
      if (b?.done === true) continue;
      if (b === undefined) {
        b = new Block(i, j, k);
        this.#blocks.set(key, b);
        this.#pixels += (TILE_BLOCK * k) ** 2;
      }
      while (!b.done && now() < until) b.step(this.#land, this.#square);
      finished = b.done || finished;
      if (now() >= until) break;
    }
    this.#forget(k, box);
    return finished;
  }

  /** The land changed in a box of tiles (a town's lanes came): the blocks it touches, and those whose rim reads it, are made again. */
  changed(box: Bounds): void {
    for (const [key, b] of this.#blocks) {
      const x1 = b.x0 + TILE_BLOCK;
      const y1 = b.y0 + TILE_BLOCK;
      if (box.x1 < b.x0 - 1 || box.x0 > x1 || box.y1 < b.y0 - 1 || box.y0 > y1) continue;
      this.#blocks.delete(key);
      this.#pixels -= (TILE_BLOCK * b.k) ** 2;
    }
  }

  /** Once too many pixels are kept, the blocks furthest from a box go: never one the box needs at `k` pixels a tile, the budget being over and above what it needs. */
  #forget(k: number, box: Bounds): void {
    if (this.#pixels <= KEPT_PIXELS) return;
    const [mx, my] = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
    const far = (b: Block): number => Math.hypot(b.x0 - mx, b.y0 - my);
    const needed = (b: Block): boolean =>
      b.k === k && !(box.x1 < b.x0 || box.x0 >= b.x0 + TILE_BLOCK || box.y1 < b.y0 || box.y0 >= b.y0 + TILE_BLOCK);
    for (const [key, b] of [...this.#blocks].toSorted((a, z) => far(z[1]) - far(a[1]))) {
      if (this.#pixels <= KEPT_PIXELS * 0.8) break;
      if (needed(b)) continue;
      this.#blocks.delete(key);
      this.#pixels -= (TILE_BLOCK * b.k) ** 2;
    }
  }
}
