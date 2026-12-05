/**
 * Which tiles of the land a parcel may hold (`mayHold`: not water, a rock face, a road or a lane),
 * as the cuts of the country's parcels read them (`wide.ts`). A cut asks nothing else of the land,
 * and a stretch of the country is sixteen million tiles of it, so they are read here as cheaply as
 * each can be, a chunk at a time, and each chunk once however many cells' boxes cover it:
 *
 * - open sea is not read at all: told by the coast's line, eight chunks a side at once, then a
 *   chunk at once (`surelySea`);
 * - dry land with nothing laid on it and no rock face is not read either: told by what bounds the
 *   land (`surelyIn`, as the roads are told a stride is dry);
 * - land that surely no water stands on, but that is steep enough for a rock face somewhere, is
 *   read for its rock faces alone (`Land.facesOf`), which only the land's smooth height tells;
 * - the rest is read tile by tile: only whether each tile is dry land and no rock face where
 *   nothing is laid (`Land.dryOf`, which makes no ground, no trees and nothing the page reads),
 *   and whole chunks where something is (a road, a town's square).
 *
 * What it says of a tile is exactly what the tile's ground says (`test/held.test.ts` holds it to
 * `mayHold` of `Land.chunk`): it is a cheaper reading of the same land, never another land. A chunk
 * no parcel may hold a tile of, and one a parcel may hold every tile of, are kept as a number; one
 * of both as a bit a tile. One of these serves every cut of a stretch, and may serve many
 * stretches (`workStretch`): whoever works many out side by side reads the land between them once.
 */
import { SURELY, surelyIn, surelySea } from "./dry.ts";
import { type Land, LAND_CHUNK } from "./land.ts";
import { mayHold } from "./parcels.ts";
import { REGION } from "./relief.ts";

/** What is known of a chunk: nothing yet; that a parcel may hold no tile of it, or every tile; or some, each told by a bit of its own. */
export const HELD = { unread: 0, none: 1, all: 2, some: 3 } as const;

/** Chunks along a side of the region, and of the blocks the open sea is told by. */
const CHUNKS = REGION / LAND_CHUNK;
const SEA_BLOCK = 8;
const BLOCKS = CHUNKS / SEA_BLOCK;
/** And bytes to a chunk's bits. */
const TILES = LAND_CHUNK * LAND_CHUNK;
const BYTES = TILES / 8;

/** For whoever measures the reading. */
export interface HeldRead {
  /** Told to be open sea, without reading. */
  sea: number;
  /** Told to be dry land a parcel may hold all of, without reading. */
  dry: number;
  /** Told to hold no water, without reading, and read tile by tile for rock faces alone. */
  faces: number;
  /** Read tile by tile for dry land that is no rock face, and nothing else. */
  tiles: number;
  /** Read whole, as chunks of the land. */
  whole: number;
}

/** Read as they are asked for and kept. */
export class Held {
  readonly #land: Land;
  /** Whether a parcel may hold every ground a dry tile that is no rock face may have: then whether a tile with nothing laid on it is one says whether it may be held. */
  readonly #dryHeld: boolean;
  /** What is known of each chunk (`HELD`), and the bits of each chunk of which some tiles may be held. */
  readonly #known = new Uint8Array(CHUNKS * CHUNKS);
  readonly #bits = new Map<number, Uint8Array>();
  /** What is known of each block of chunks: 0 nothing yet, 1 that it is open sea, 2 that it is not surely. */
  readonly #sea = new Uint8Array(BLOCKS * BLOCKS);
  readonly #tiles = new Uint8Array(TILES);
  readonly read: HeldRead = { sea: 0, dry: 0, faces: 0, tiles: 0, whole: 0 };

  constructor(land: Land) {
    this.#land = land;
    // Every ground the natural land may put on a tile that is neither water nor a rock face: its dry parts' own, and every resource's and deposit's.
    const p = land.parts;
    const given = [...land.data.resources, ...land.data.least].map((r) => r.ground);
    this.#dryHeld = [p.open, p.wood, p.shore, p.bank, p.rock, ...given].every((ground) => mayHold(p, ground));
  }

  /** Whether a block of chunks is surely open sea, by the coast's line: asked of the land once. */
  #seaBlock(bx: number, by: number): boolean {
    const at = by * BLOCKS + bx;
    const known = this.#sea[at] ?? 0;
    if (known !== 0) return known === 1;
    const side = SEA_BLOCK * LAND_CHUNK;
    const is = surelySea(this.#land, bx * side, by * side, (bx + 1) * side - 1, (by + 1) * side - 1);
    this.#sea[at] = is ? 1 : 2;
    return is;
  }

  /**
   * At most how many tiles of a box (`x0`, `y0`, `w` by `h` tiles) a parcel may hold, told without
   * reading any of them: none of what is open sea or off the region, and for all that is known
   * every tile of the rest. A cell whose box holds too few for a parcel is not read at all.
   */
  atMost(x0: number, y0: number, w: number, h: number): number {
    const side = SEA_BLOCK * LAND_CHUNK;
    const [x1, y1] = [Math.min(REGION, x0 + w), Math.min(REGION, y0 + h)];
    let most = 0;
    for (let by = Math.floor(Math.max(0, y0) / side); by * side < y1; by++)
      for (let bx = Math.floor(Math.max(0, x0) / side); bx * side < x1; bx++) {
        if (this.#seaBlock(bx, by)) continue;
        const across = Math.min(x1, (bx + 1) * side) - Math.max(x0, 0, bx * side);
        const down = Math.min(y1, (by + 1) * side) - Math.max(y0, 0, by * side);
        most += across * down;
      }
    return most;
  }

  /** What is known of a chunk (`HELD`, never `unread`), read now where it was not yet. A chunk off the region is sea. */
  chunk(cx: number, cy: number): number {
    if (cx < 0 || cy < 0 || cx >= CHUNKS || cy >= CHUNKS) return HELD.none;
    const at = cy * CHUNKS + cx;
    const known = this.#known[at] ?? 0;
    if (known !== HELD.unread) return known;
    const read = this.#read(cx, cy, at);
    this.#known[at] = read;
    return read;
  }

  /** The bits of a chunk of which some tiles may be held (`HELD.some`), a bit a tile, row by row, the lowest bit of a byte first: 1 where a parcel may hold the tile. */
  bits(cx: number, cy: number): Uint8Array {
    const bits = this.#bits.get(cy * CHUNKS + cx);
    if (bits === undefined) throw new Error("A chunk's tiles are told one by one only where some may be held.");
    return bits;
  }

  at(x: number, y: number): boolean {
    const [cx, cy] = [Math.floor(x / LAND_CHUNK), Math.floor(y / LAND_CHUNK)];
    const known = this.chunk(cx, cy);
    if (known !== HELD.some) return known === HELD.all;
    const i = (y - cy * LAND_CHUNK) * LAND_CHUNK + (x - cx * LAND_CHUNK);
    return (((this.#bits.get(cy * CHUNKS + cx)?.[i >> 3] ?? 0) >> (i & 7)) & 1) === 1;
  }

  /** As cheaply as it can be told (see the top of this file). */
  #read(cx: number, cy: number, at: number): number {
    const land = this.#land;
    const [x0, y0] = [cx * LAND_CHUNK, cy * LAND_CHUNK];
    const [x1, y1] = [x0 + LAND_CHUNK - 1, y0 + LAND_CHUNK - 1];
    if (this.#seaBlock(Math.floor(cx / SEA_BLOCK), Math.floor(cy / SEA_BLOCK)) || surelySea(land, x0, y0, x1, y1)) {
      this.read.sea++;
      return HELD.none;
    }
    // Where something is laid, or a dry ground could be one no parcel may hold, only the tiles' own grounds say.
    const byDry = this.#dryHeld && !land.laidOn(cx, cy);
    const sure = byDry ? surelyIn(land, x0, y0, x1, y1) : SURELY.nothing;
    if (sure === SURELY.dry) {
      this.read.dry++;
      return HELD.all;
    }
    const bits = new Uint8Array(BYTES);
    const held = byDry ? this.#dry(cx, cy, sure === SURELY.noWater, bits) : this.#whole(cx, cy, bits);
    if (held === 0) return HELD.none;
    if (held === TILES) return HELD.all;
    this.#bits.set(at, bits);
    return HELD.some;
  }

  /** Reads a chunk nothing is laid on, tile by tile, into its bits: for rock faces alone where no water can stand on it (`faces`), else for dry land that is no rock face. Gives how many of its tiles may be held. */
  #dry(cx: number, cy: number, faces: boolean, bits: Uint8Array): number {
    const dry = this.#tiles;
    if (faces) this.#land.facesOf(cx, cy, dry);
    else this.#land.dryOf(cx, cy, dry);
    this.read[faces ? "faces" : "tiles"]++;
    let held = 0;
    for (let i = 0; i < TILES; i++) {
      if (dry[i] !== 1) continue;
      bits[i >> 3] = (bits[i >> 3] ?? 0) | (1 << (i & 7));
      held++;
    }
    return held;
  }

  /** Reads a whole chunk of the land, each tile's own ground, into its bits. Gives how many of its tiles may be held. */
  #whole(cx: number, cy: number, bits: Uint8Array): number {
    const grounds = this.#land.chunk(cx, cy);
    this.read.whole++;
    let held = 0;
    for (let i = 0; i < TILES; i++) {
      if (!mayHold(this.#land.parts, grounds[i])) continue;
      bits[i >> 3] = (bits[i >> 3] ?? 0) | (1 << (i & 7));
      held++;
    }
    return held;
  }
}
