/**
 * The heights of a box of tiles as the land works them out (`land.ts`), each tile carved by its own
 * river and beside its own lake, with its lake and river kept by place: what a chunk works out once
 * for its tiles and the tile round them, and a tile read alone for itself and the four beside it. And
 * what is read of a tile from the tiles beside it: how its height falls, and whether it is a single
 * tile of water or of land among the other.
 */
import { ALONE } from "./cover.ts";

/** The narrowest land between a river's channel and another river's, or a lake's or the sea's water, in tiles: narrower is water. */
export const GAP_LEAST = 3;

/** `side` tiles a side (at most `most`). */
export class Span {
  side: number;
  readonly heights: Float64Array;
  readonly smooths: Float64Array;
  /** Before any river carves them. */
  readonly raw: Float64Array;
  readonly lakeLevel: Float64Array;
  readonly lakeInside: Float64Array;
  readonly hold: Float64Array;
  readonly still: Uint8Array;
  readonly found: Uint8Array;
  readonly shallow: Uint8Array;
  readonly u: Float64Array;
  readonly aside: Float64Array;
  /** How wide the land is between the tile's river's channel and the nearest other water on its other side, in tiles; as wide as wanted away from rivers. */
  readonly thin: Float64Array;
  /** Whether the tile is water by its own heights and waters alone, 1 or 0: its lake's or the sea's own, its river's channel, or carved below the sea. */
  readonly wet: Uint8Array;
  readonly level: Float64Array;
  readonly half: Float64Array;
  readonly dx: Float64Array;
  readonly dy: Float64Array;

  constructor(most: number) {
    const n = most * most;
    this.side = most;
    [this.heights, this.smooths, this.raw] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    [this.lakeLevel, this.lakeInside, this.hold] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    [this.still, this.found, this.shallow, this.wet] = [
      new Uint8Array(n),
      new Uint8Array(n),
      new Uint8Array(n),
      new Uint8Array(n),
    ];
    [this.u, this.aside, this.thin] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    [this.level, this.half, this.dx, this.dy] = [
      new Float64Array(n),
      new Float64Array(n),
      new Float64Array(n),
      new Float64Array(n),
    ];
  }
}

/** A tile's height and how it changes a tile east and south, from heights kept by place in a span `side` tiles a side. */
export function slopeIn(hs: Float64Array, at: number, side: number): readonly [number, number, number] {
  return [hs[at] ?? 0, ((hs[at + 1] ?? 0) - (hs[at - 1] ?? 0)) / 2, ((hs[at + side] ?? 0) - (hs[at - side] ?? 0)) / 2];
}

/**
 * Whether the tile kept at `at` in a span is alone among tiles of the other kind (`Spot.alone`): all
 * four beside it land where it is water, or water where it is land; or it is land at the tip of a
 * strip between two waters (under `GAP_LEAST` and a half tiles wide) with water on three sides. A
 * tile of land so alone is then water of its river's, running; one of water alone among land is land.
 */
export function loneIn(sp: Span, at: number): number {
  const w = sp.wet;
  const wet = w[at] ?? 0;
  const others =
    ((w[at - 1] ?? 0) ^ wet) +
    ((w[at + 1] ?? 0) ^ wet) +
    ((w[at - sp.side] ?? 0) ^ wet) +
    ((w[at + sp.side] ?? 0) ^ wet);
  if (others === 4) return wet === 1 ? ALONE.water : ALONE.land;
  return wet === 0 && others === 3 && (sp.thin[at] ?? 0) < GAP_LEAST + 1.5 ? ALONE.land : ALONE.not;
}
