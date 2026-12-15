import { type Kind, OWN, type Yard } from "@sequoia-leaf/factory";

/** A yard's page counters, kept across ticks until a machine moves or goes. */
export interface KeptCounts<C> {
  rev: number;
  tiles: number[];
  readonly counts: Map<number, C>;
}

/** Growers and launch pads each have one holder row, on their own tile.
 * Look there after a read or a build, instead of walking every tile of every
 * outpost twice. Rows can move when a piece goes, so keep the old tile order. */
export function countedTiles<C>(y: Yard, kind: Kind, kept: KeptCounts<C>): readonly number[] {
  if (kept.rev === y.rev) return kept.tiles;
  kept.rev = y.rev;
  const { tiles, counts } = kept;
  tiles.length = 0;
  const { size, tile } = y.holders;
  for (let r = 0; r < size; r++) {
    const i = tile[r] ?? -1;
    if (y.kind[i] === kind) tiles.push(i);
  }
  if (tiles.length > 1) tiles.sort((a, b) => a - b);
  for (const t of counts.keys()) if (y.kind[t] !== kind || y.part[t] !== OWN) counts.delete(t);
  return tiles;
}
