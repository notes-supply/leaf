/**
 * Where the country's things lie and stand, tile by tile, from the tile's ground and its more: the
 * one rule both the chunks' flat things (`flat.ts`) and the list of what stands (`standing.ts`) read.
 * Outworks' rule (`dressing.glsl.ts` at `eff89a0`), word for word but for one change: heather lies
 * flat and is painted with the ground. A tree stands where the land says a trunk does
 * (`MORE.trunk`), of its wood's kind; else undergrowth grows in the woods and at their edges, heather
 * on heath, reeds in marsh and at the water's edge, boulders on bare rock and under rock faces.
 * Nothing stands or lies on a home parcel's gate tile or either side of it, nothing stands on the
 * three tiles below those, and the trees by a gate are kept low.
 */

import { hash, vnoise } from "@sequoia-leaf/kit/util.ts";

import { COVER, coverOf, depthOf, G, M, WOOD, woodOf } from "./looks.ts";
import type { Patch } from "./patch.ts";
import { SITE } from "./patch.ts";

/** Of a list of `count`, the one a tile picks by a hash of its own. */
export const pick = (count: number, tx: number, ty: number, seed: number): number =>
  Math.min(count - 1, Math.floor(hash(tx, ty, seed) * count));

/** What lies flat on a tile, by list: flowers in drifts, rocks, lumps of clay, scree, lily pads. */
export type Lying = "rocks" | "lumps" | "flowers" | "lilies" | "scree";
/** What grows on a tile no tree stands on. */
export type Growth = "under" | "reeds" | "boulders" | "heather";
/** The trees of each kind of wood, and the young trees a wood is kept to by a gate. */
export type Trees = "broad" | "pines" | "birches" | "giants" | "saplings";

/** Whether a tile is water that is not the sea's: a lake's or a river's, where reeds grow at the edge. */
function fresh(p: Patch, tx: number, ty: number): boolean {
  const look = p.lookOf(tx, ty);
  return (look === G.water || look === G.shallows) && (p.kindOf(tx, ty) & M.sea) === 0;
}

const besideAny = (tx: number, ty: number, is: (tx: number, ty: number) => boolean): boolean =>
  is(tx + 1, ty) || is(tx - 1, ty) || is(tx, ty + 1) || is(tx, ty - 1);

/** Whether what stands on a tile would be drawn over a gate: on its tile or either side, or the three below, from which a picture rises over the posts. */
export const overGate = (p: Patch, tx: number, ty: number): boolean => p.besideGate(tx, ty) || p.besideGate(tx, ty - 1);

/** A list of things, how many it has, and the share of the tiles that may hold one that do. */
interface Chance<L> {
  readonly list: L;
  readonly count: number;
  readonly share: number;
}

/** 0 to 1. */
const unit = (v: number): number => Math.min(1, Math.max(0, v));

/** What may lie flat on a tile that is not grass, and how likely; null where nothing may. */
function mayLie(p: Patch, tx: number, ty: number, look: number): Chance<Lying> | null {
  if (look === G.stone) return { list: "rocks", count: 4, share: 0.3 };
  if (look === G.clay) return { list: "lumps", count: 3, share: 0.16 };
  if (look === G.rock) return { list: "scree", count: 3, share: 0.25 * unit((vnoise(tx / 7, ty / 7, 75) - 0.5) * 3) };
  if (look !== G.water && p.lookOf(tx, ty - 1) === G.face) return { list: "scree", count: 3, share: 0.4 };
  const kind = p.kindOf(tx, ty);
  if (look === G.road) return (kind & (M.bridge | M.ford)) === 0 ? { list: "scree", count: 3, share: 0.012 } : null;
  const still = look === G.water && (kind & (M.river | M.sea)) === 0 && depthOf(kind) <= 2;
  return still ? { list: "lilies", count: 3, share: 0.3 } : null;
}

/** Where a meadow's drift of flowers lies: how deep in one a tile is (a drift from `DRIFT`), and the one kind it is of. */
export const DRIFT = 0.62;
export const driftAt = (tx: number, ty: number): number => vnoise(tx / 7, ty / 5, 73);
export const driftKind = (tx: number, ty: number): number => Math.min(2, Math.floor(vnoise(tx / 9, ty / 9, 74) * 3));

/** Flowers in the meadows come in drifts, each of one kind; a few stand alone, and on heath and high ground fewer still. The far rungs' meadows are flowered by it too (`map/looks.ts`). */
export function flowersAt(
  tx: number,
  ty: number,
  r: number,
  cover: number,
): { readonly list: Lying; readonly n: number } | null {
  if (cover !== COVER.meadow)
    return r > (cover === COVER.heath ? 0.985 : 0.995) ? { list: "flowers", n: pick(3, tx, ty, 72) } : null;
  const drift = driftAt(tx, ty);
  if (drift > DRIFT && r < 0.75 * (drift - 0.5) * 4) return { list: "flowers", n: driftKind(tx, ty) };
  return r > 0.975 ? { list: "flowers", n: pick(3, tx, ty, 72) } : null;
}

/** What lies flat on a tile, and which of its list; null for nothing. */
export function lyingAt(p: Patch, tx: number, ty: number): { readonly list: Lying; readonly n: number } | null {
  if (p.besideGate(tx, ty)) return null;
  const look = p.lookOf(tx, ty);
  const r = hash(tx, ty, 71);
  if (look === G.grass) return flowersAt(tx, ty, r, coverOf(p.kindOf(tx, ty)));
  const may = mayLie(p, tx, ty, look);
  return may && r < may.share ? { list: may.list, n: pick(may.count, tx, ty, 72) } : null;
}

/** Whether heather may grow on a tile: open ground under heath (`growthAt` says whether it does). */
export const heathOn = (p: Patch, tx: number, ty: number): boolean =>
  p.lookOf(tx, ty) === G.grass && coverOf(p.kindOf(tx, ty)) === COVER.heath;

/** Where a tile's flat thing lies, from its corner. */
export const lyingSpot = (tx: number, ty: number): readonly [number, number] => [
  3 + Math.floor(hash(tx, ty, 81) * 9),
  4 + Math.floor(hash(tx, ty, 82) * 8),
];

/** Whether the land says a trunk stands on a tile. */
export const trunkOn = (p: Patch, tx: number, ty: number): boolean =>
  p.lookOf(tx, ty) === G.trees && ((p.tree[p.at(tx, ty)] ?? 0) & M.trunk) !== 0;

/** The grounds nothing grows on. */
const BARE: ReadonlySet<number> = new Set([G.face, G.water, G.shallows, G.road]);

/** What grows on a tile no trunk stands on, and which of its list; null for nothing. */
export function growthAt(p: Patch, tx: number, ty: number): { readonly list: Growth; readonly n: number } | null {
  const look = p.lookOf(tx, ty);
  if (BARE.has(look)) return null;
  const r = hash(tx, ty, 120);
  const one = (may: Chance<Growth> | null): { list: Growth; n: number } | null =>
    may && r < may.share ? { list: may.list, n: pick(may.count, tx, ty, 123) } : null;
  if (p.lookOf(tx, ty - 1) === G.face) return one({ list: "boulders", count: 4, share: 0.12 });
  if (look === G.marsh) return one({ list: "reeds", count: 3, share: 0.2 });
  if (r < 0.16 && besideAny(tx, ty, (x, y) => fresh(p, x, y))) return one({ list: "reeds", count: 3, share: 1 });
  return one(mayGrow(p, tx, ty, look, r));
}

/** What may grow on a tile of bare rock, the woods or open ground, away from water and rock faces, and how likely, for its roll `r`; null where nothing may. */
function mayGrow(p: Patch, tx: number, ty: number, look: number, r: number): Chance<Growth> | null {
  if (look === G.rock)
    return { list: "boulders", count: 4, share: 0.06 * unit((vnoise(tx / 9, ty / 9, 131) - 0.55) * 4) };
  const kind = p.kindOf(tx, ty);
  if (look === G.trees) return { list: "under", count: 5, share: (kind & M.deep) !== 0 ? 0.3 : 0.42 };
  if (look !== G.grass) return null;
  if (coverOf(kind) === COVER.heath && r < 0.09) return { list: "heather", count: 2, share: 1 };
  const byWood = besideAny(tx, ty, (x, y) => p.lookOf(x, y) === G.trees);
  // At the edge of a wood, as at its floor; out in the open, in thickets here and there.
  return { list: "under", count: 5, share: byWood ? 0.3 : 0.02 + Math.max(0, vnoise(tx / 5, ty / 5, 130) - 0.6) * 0.3 };
}

/** Where what grows on a tile stands, from its corner. */
export const growthSpot = (tx: number, ty: number): readonly [number, number] => [
  3 + Math.floor(hash(tx, ty, 121) * 10),
  8 + Math.floor(hash(tx, ty, 122) * 8),
];

/** The trees a tile's trunk is one of, and which: of its wood's kind, now and then another kind among them, great ones in the old woods, young ones by a gate. */
export function treeAt(p: Patch, tx: number, ty: number): { readonly list: Trees; readonly n: number } {
  for (let dy = -2; dy <= 0; dy++)
    for (let dx = -1; dx <= 1; dx++)
      if (p.holds(tx + dx, ty + dy) && ((p.site[p.at(tx + dx, ty + dy)] ?? 0) & SITE.gate) !== 0)
        return { list: "saplings", n: pick(3, tx, ty, 62) };
  const wood = woodOf(p.kindOf(tx, ty));
  const other = hash(tx, ty, 64);
  const of = (list: Trees, count: number): { list: Trees; n: number } => ({ list, n: pick(count, tx, ty, 62) });
  if (wood === WOOD.pine) return other < 0.1 ? of("birches", 4) : of("pines", 5);
  if (wood === WOOD.wet) return other < 0.2 ? of("broad", 3) : of("birches", 4);
  if (wood === WOOD.old)
    return ((p.tree[p.at(tx, ty)] ?? 0) & M.great) !== 0
      ? of("giants", 3)
      : { list: "broad", n: 3 + Math.floor(hash(tx, ty, 62) * 3) };
  return other < 0.08 ? of("pines", 5) : other < 0.16 ? of("birches", 4) : of("broad", 6);
}

/** A fallen trunk lies on a few tiles of the woods that no trunk stands on. */
export const fallenOn = (p: Patch, tx: number, ty: number): boolean =>
  p.lookOf(tx, ty) === G.trees && !trunkOn(p, tx, ty) && hash(tx, ty, 71) < 0.02 && !overGate(p, tx, ty);
