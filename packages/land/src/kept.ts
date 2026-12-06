import { MORE } from "./cover.ts";
/**
 * The land kept a tile a texel, in pieces (`land-<k>`, parts of a plan): each piece a square of
 * `KEPT_PIECE` tiles on the land's own grid, two bytes a tile, its ground (`Land.at`) and its kind
 * (`MORE.kind` of `Land.more`), as the land answers once the towns that touch it are laid. A plan keeps
 * the pieces round its capital (`KEPT_SIDE` a side, the capital's piece in the middle), so a page draws
 * the land's own tiles a pixel a tile round home from what it fetched, with nothing worked out: at a
 * pixel a tile nothing else of the land is read.
 */
import { type Land, LAND_CHUNK } from "./land.ts";

/** Tiles along a side of a kept piece: whole chunks of the land, and whole blocks of the far rungs'. */
export const KEPT_PIECE = 512;
/** Pieces along a side of the square kept round the capital. */
export const KEPT_SIDE = 16;
/** A kept piece's name among a plan's parts, by its number (row by row from the square's corner). */
export const keptKey = (k: number): string => `land-${k}`;
/** Every kept piece's name, in order. */
export const KEPT_KEYS: readonly string[] = Array.from({ length: KEPT_SIDE * KEPT_SIDE }, (_, k) => keptKey(k));

/** A kept piece's number from its name; null for any other name. */
export function keptOf(name: string): number | null {
  const [is, a = "", more] = name.split("-");
  const k = Number(a);
  return is === "land" && more === undefined && Number.isInteger(k) && k >= 0 && k < KEPT_SIDE * KEPT_SIDE ? k : null;
}

/** The corner tile of the square kept round a capital: the capital's piece in the middle. */
export const keptCorner = (capital: { readonly x: number; readonly y: number }): { x: number; y: number } => ({
  x: (Math.floor(capital.x / KEPT_PIECE) - KEPT_SIDE / 2) * KEPT_PIECE,
  y: (Math.floor(capital.y / KEPT_PIECE) - KEPT_SIDE / 2) * KEPT_PIECE,
});

/** The corner tile of a kept piece round a capital. */
export function keptPiece(capital: { readonly x: number; readonly y: number }, k: number): { x0: number; y0: number } {
  const c = keptCorner(capital);
  return { x0: c.x + (k % KEPT_SIDE) * KEPT_PIECE, y0: c.y + Math.floor(k / KEPT_SIDE) * KEPT_PIECE };
}

/** The piece along one side a tile lies in, counted from the kept square's corner `o`. */
const pieceAt = (v: number, o: number): number => Math.floor((v - o) / KEPT_PIECE);

/** The pieces round a capital a box of tiles meets, by number. */
export function keptIn(
  capital: { readonly x: number; readonly y: number },
  box: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number },
): number[] {
  const c = keptCorner(capital);
  const out: number[] = [];
  for (let j = Math.max(0, pieceAt(box.y0, c.y)); j <= Math.min(KEPT_SIDE - 1, pieceAt(box.y1, c.y)); j++)
    for (let i = Math.max(0, pieceAt(box.x0, c.x)); i <= Math.min(KEPT_SIDE - 1, pieceAt(box.x1, c.x)); i++)
      out.push(j * KEPT_SIDE + i);
  return out;
}

/** What a kept piece's bytes begin with: this version of them, its corner, and its side. */
const HEAD = 4;
const VERSION = 1;

/** A kept piece read: its corner tile and each tile's ground and kind, row by row. */
export interface KeptPiece {
  readonly x0: number;
  readonly y0: number;
  readonly ground: Uint8Array;
  readonly kind: Uint8Array;
}

/** A piece of the land as kept, its corner at (`x0`, `y0`): as the land answers now, so lay the towns that touch it first. */
export function workKeptPiece(land: Pick<Land, "at" | "more">, x0: number, y0: number): Uint8Array<ArrayBuffer> {
  const n = KEPT_PIECE * KEPT_PIECE;
  const out = new Uint8Array(HEAD * 4 + 2 * n);
  const head = new DataView(out.buffer, 0, HEAD * 4);
  [VERSION, x0, y0, KEPT_PIECE].forEach((v, k) => head.setUint32(k * 4, v, true));
  const [ground, kind] = [out.subarray(HEAD * 4, HEAD * 4 + n), out.subarray(HEAD * 4 + n)];
  for (let cy = 0; cy < KEPT_PIECE / LAND_CHUNK; cy++)
    for (let cx = 0; cx < KEPT_PIECE / LAND_CHUNK; cx++) {
      const more = land.more(x0 / LAND_CHUNK + cx, y0 / LAND_CHUNK + cy);
      for (let v = 0; v < LAND_CHUNK; v++)
        for (let u = 0; u < LAND_CHUNK; u++) {
          const [x, y] = [cx * LAND_CHUNK + u, cy * LAND_CHUNK + v];
          ground[y * KEPT_PIECE + x] = land.at(x0 + x, y0 + y);
          kind[y * KEPT_PIECE + x] = more[(v * LAND_CHUNK + u) * MORE.bytes + MORE.kind] ?? 0;
        }
    }
  return out;
}

/** A kept piece's bytes read; null for anything else. */
export function readKeptPiece(bytes: Uint8Array): KeptPiece | null {
  const n = KEPT_PIECE * KEPT_PIECE;
  if (bytes.byteLength !== HEAD * 4 + 2 * n) return null;
  const head = new DataView(bytes.buffer, bytes.byteOffset, HEAD * 4);
  const [version, x0, y0, side] = [0, 1, 2, 3].map((k) => head.getUint32(k * 4, true));
  if (version !== VERSION || side !== KEPT_PIECE || x0 === undefined || y0 === undefined) return null;
  if (x0 % KEPT_PIECE !== 0 || y0 % KEPT_PIECE !== 0) return null;
  const at = bytes.byteOffset + HEAD * 4;
  return {
    x0,
    y0,
    ground: new Uint8Array(bytes.buffer, at, n),
    kind: new Uint8Array(bytes.buffer, at + n, n),
  };
}

/**
 * Whether a town's lanes may reach into the square kept round a capital: its home's reach and a margin
 * round its square meet the square. A kept piece is made with every such town laid, as a page lays a
 * town once its view comes near.
 */
export function touchesKept(
  capital: { readonly x: number; readonly y: number },
  town: { readonly x: number; readonly y: number; readonly home: number },
): boolean {
  const c = keptCorner(capital);
  const [side, r] = [KEPT_SIDE * KEPT_PIECE, town.home + KEPT_PIECE / 2];
  return town.x + r >= c.x && town.x - r < c.x + side && town.y + r >= c.y && town.y - r < c.y + side;
}
