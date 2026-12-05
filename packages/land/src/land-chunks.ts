/**
 * What the land's chunks hold, and what is laid over the land (`land.ts`): a chunk made, or one tile
 * read alone (`Made`, `Tile`); the land's parts alone, a chunk at a time (`PartChunks`); and a thing
 * laid over the natural land (`Laid`). Split from `land.ts` as it stood in Outworks, unchanged.
 */
import { P } from "./cover.ts";
import { REGION } from "./relief.ts";

/** Grounds, and `MORE.bytes` a tile. A chunk, or one tile read alone. */
export interface Made {
  readonly ground: Uint8Array;
  readonly more: Uint8Array;
}

/** `Land.read`: its ground, and `MORE.bytes` of more. */
export interface Tile {
  ground: number;
  readonly more: Uint8Array;
}

/** How many chunks of parts alone are kept, the oldest let go first: a kilobyte each, enough for every road of a region to be looked for. */
const PARTS_KEPT = 16_384;

/** The land's parts alone (`Land.partsOf`), a chunk at a time, the chunks kept a while: what `Land.part` reads. */
export class PartChunks {
  readonly #make: (cx: number, cy: number, out: Uint8Array) => void;
  readonly #side: number;
  readonly #chunks = new Map<number, Uint8Array>();

  /** Chunks `side` tiles a side. */
  constructor(side: number, make: (cx: number, cy: number, out: Uint8Array) => void) {
    this.#side = side;
    this.#make = make;
  }

  /** Off the region, water. */
  at(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= REGION || y >= REGION) return P.water;
    const side = this.#side;
    const [cx, cy] = [Math.floor(x / side), Math.floor(y / side)];
    const k = cy * 65536 + cx;
    let parts = this.#chunks.get(k);
    if (parts === undefined) {
      parts = new Uint8Array(side * side);
      this.#make(cx, cy, parts);
      if (this.#chunks.size >= PARTS_KEPT) {
        const oldest = this.#chunks.keys().next().value;
        if (oldest !== undefined) this.#chunks.delete(oldest);
      }
      this.#chunks.set(k, parts);
    }
    return parts[(y - cy * side) * side + (x - cx * side)] ?? P.water;
  }

  /** The land under them has changed. */
  clear(): void {
    this.#chunks.clear();
  }
}

/**
 * Something laid over the natural land. `over` is asked for each tile of its box (`x0`, `y0` up to
 * but not `x1`, `y1`) and gives the tile's ground, or `was` back to leave it. Later things are laid
 * over earlier ones. A road laid over water or shallows is a bridge where `bridge` says so, and
 * else a ford.
 */
export interface Laid {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly bridge?: boolean;
  over(x: number, y: number, was: number): number;
}
