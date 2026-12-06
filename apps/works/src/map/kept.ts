/**
 * The land as the far rungs read it, with the pieces Leaf keeps round the capital (`land-<k>`, the
 * land's `kept.ts`) answering for their tiles: each tile's ground and its kind, as the land would
 * answer once the towns there are laid. At a pixel a tile nothing else of the land is read
 * (`blockpaint.ts`), so a block there is drawn from what came, with nothing of the land worked out;
 * elsewhere, and before a piece comes, the land answers itself. A block over a piece that is coming
 * waits for it (`waiting`) rather than work out what the piece will say; one that will not come is the
 * land's.
 */
import { KEPT_PIECE, type KeptPiece, LAND_CHUNK, MORE, readKeptPiece } from "@sequoia-leaf/land";

import type { MapLand } from "./blockpaint.ts";

/** Chunks' grounds and kinds made from pieces, kept at most: a block reads its own and the eight round it. */
const CHUNKS_KEPT = 64;

/** A piece's place on the land's grid of pieces, as one number. */
const pieceKey = (i: number, j: number): number => j * 65_536 + i;

export class KeptLand implements MapLand {
  readonly #land: MapLand;
  readonly #pieces = new Map<number, KeptPiece>();
  /** Pieces asked for that have not come yet, by place. */
  readonly #coming = new Set<number>();
  /** Chunks made from pieces as the land's `chunk` and `more` give them, the least lately made first. */
  readonly #chunks = new Map<number, { readonly ground: Uint8Array; readonly more: Uint8Array }>();

  constructor(land: MapLand) {
    this.#land = land;
  }

  /** A kept piece's bytes came: its tiles are answered from it from now. Says whether they read. */
  add(bytes: Uint8Array): boolean {
    const piece = readKeptPiece(bytes);
    if (piece === null) return false;
    const key = pieceKey(piece.x0 / KEPT_PIECE, piece.y0 / KEPT_PIECE);
    this.#pieces.set(key, piece);
    this.#coming.delete(key);
    return true;
  }

  /** The piece whose corner is (`x0`, `y0`) was asked for (`true`), or will not come (`false`): its blocks wait for it, or are the land's. */
  coming(x0: number, y0: number, is: boolean): void {
    const key = pieceKey(x0 / KEPT_PIECE, y0 / KEPT_PIECE);
    if (is && !this.#pieces.has(key)) this.#coming.add(key);
    else this.#coming.delete(key);
  }

  /** Whether every tile of a box lies on a piece that came or is coming: drawn a pixel a tile from them as soon as the workers draw it. */
  keeps(x0: number, y0: number, x1: number, y1: number): boolean {
    for (let j = Math.floor(y0 / KEPT_PIECE); j <= Math.floor(y1 / KEPT_PIECE); j++)
      for (let i = Math.floor(x0 / KEPT_PIECE); i <= Math.floor(x1 / KEPT_PIECE); i++)
        if (!this.#pieces.has(pieceKey(i, j)) && !this.#coming.has(pieceKey(i, j))) return false;
    return true;
  }

  /** Whether any tile of a box lies on a piece still coming. */
  waiting(x0: number, y0: number, x1: number, y1: number): boolean {
    if (this.#coming.size === 0) return false;
    for (let j = Math.floor(y0 / KEPT_PIECE); j <= Math.floor(y1 / KEPT_PIECE); j++)
      for (let i = Math.floor(x0 / KEPT_PIECE); i <= Math.floor(x1 / KEPT_PIECE); i++)
        if (this.#coming.has(pieceKey(i, j))) return true;
    return false;
  }

  /** Whether a tile is answered from a piece that came. */
  has(x: number, y: number): boolean {
    return this.#piece(x, y) !== undefined;
  }

  #piece(x: number, y: number): KeptPiece | undefined {
    return this.#pieces.get(pieceKey(Math.floor(x / KEPT_PIECE), Math.floor(y / KEPT_PIECE)));
  }

  at(x: number, y: number): number {
    const p = this.#piece(x, y);
    return p === undefined ? this.#land.at(x, y) : (p.ground[(y - p.y0) * KEPT_PIECE + (x - p.x0)] ?? 0);
  }

  chunk(cx: number, cy: number): Uint8Array {
    return this.#chunkOf(cx, cy)?.ground ?? this.#land.chunk(cx, cy);
  }

  more(cx: number, cy: number): Uint8Array {
    return this.#chunkOf(cx, cy)?.more ?? this.#land.more(cx, cy);
  }

  /** A chunk's grounds and kinds from its piece (the rest of `MORE` none), made once while kept; none where no piece came. */
  #chunkOf(cx: number, cy: number): { readonly ground: Uint8Array; readonly more: Uint8Array } | null {
    const [x0, y0] = [cx * LAND_CHUNK, cy * LAND_CHUNK];
    const p = this.#piece(x0, y0);
    if (p === undefined) return null;
    const key = pieceKey(cx, cy);
    const had = this.#chunks.get(key);
    if (had !== undefined) return had;
    const n = LAND_CHUNK * LAND_CHUNK;
    const made = { ground: new Uint8Array(n), more: new Uint8Array(n * MORE.bytes) };
    for (let v = 0; v < LAND_CHUNK; v++)
      for (let u = 0; u < LAND_CHUNK; u++) {
        const at = (y0 - p.y0 + v) * KEPT_PIECE + (x0 - p.x0 + u);
        made.ground[v * LAND_CHUNK + u] = p.ground[at] ?? 0;
        made.more[(v * LAND_CHUNK + u) * MORE.bytes + MORE.kind] = p.kind[at] ?? 0;
      }
    if (this.#chunks.size >= CHUNKS_KEPT) this.#chunks.delete(this.#chunks.keys().next().value ?? key);
    this.#chunks.set(key, made);
    return made;
  }
}
