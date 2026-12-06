/**
 * A staged yard past its first launch that finishes tier 9's commission, the foundry, by the real rules:
 * every lesson of tier 9 done as play does them (each node taken and given what it wants), the research
 * the foundry needs known with the third grades, the foundry in hand, and all of what it wants given
 * but its last `LEFT` girders, turbines and Steel folios, as a yard that has made the rest a while. Its
 * chain makes those:
 *
 * - Coal from gatherers standing on coal; oxygen from an air works facing down into a blast furnace's
 *   side; ingots from a crate at its back. The furnace's steel goes out of its middle way to a girder
 *   bench (frames from a crate), and its slag out of its right way into a shut crate.
 * - The girders run east to the depot past two splitters: the first sends some north to a turbine
 *   workshop (coils and gears from crates), the second south to a Steel folio workshop (lattices from a
 *   crate, cable from below).
 * - A second furnace, told to make annealed copper, of copper from a crate and coal from a gatherer,
 *   feeds a cable bench (varnish from a crate), whose cable goes up into the folio workshop.
 * - Each workshop's goods run on into the depot by belts of their own.
 *
 * Without room for its slag (`slag: false`), the steel furnace's slag stays in it and it stops: no
 * steel, so no girders, and the foundry is not finished.
 */
import * as F from "../src/index.ts";
import { learn } from "./goals.ts";
import { bareLand } from "./land.ts";
import { type At, crate, pylons } from "./launch.ts";
import { must } from "./yards.ts";

/** How many of each thing the foundry wants that the chain is left to make. */
export const LEFT = { girder: 60, turbine: 30, steelfolio: 30 } as const;
const DEPOT: At = [30, 6];
/** The coal: two tiles at the steel furnace's back, one at the annealing furnace's. */
const COAL: readonly At[] = [
  [4, 4],
  [4, 5],
  [12, 9],
];
/** The steel furnace's own tile and the annealing furnace's, both facing east. */
export const STEELWORKS: At = [6, 5];
export const ANNEALER: At = [14, 10];

/** Builds a piece at grade III where it has a grade. */
function build(y: F.Yard, kind: F.KindName, at: At, dir: number): void {
  must(y, { do: "build", kind, x: at[0], y: at[1], dir, ...(F.isGraded(F.kind(kind)) ? { grade: 3 } : {}) });
}
/** A run of grade III belt from a tile, `count` tiles toward `dir`. */
function belts(y: F.Yard, from: At, dir: number, count: number): void {
  for (let k = 0; k < count; k++)
    build(y, "belt", [from[0] + (F.DX[dir] ?? 0) * k, from[1] + (F.DY[dir] ?? 0) * k], dir);
}
/** A crate handing toward `dir`, filled with a thing as the yard's own lines would have. */
const stock = (y: F.Yard, at: At, dir: number, name: F.ItemName, n: number): number =>
  crate(y, at, dir, F.item(name), n);

/** The staged yard: tier 9 open, its lessons done, the foundry's research known and the foundry nearly given, its chain standing. */
export function foundryYard(slag = true): F.Yard {
  const y = F.create({
    land: bareLand(
      36,
      14,
      COAL.map(([x, z]) => [x, z, "coal"] as const),
      DEPOT,
    ),
    tier: 9,
    seed: 9,
  });
  for (const node of ["coal", "air", "steel", "annealing", "girders", "cables", "turbines", "steelfolios"]) {
    must(y, { do: "take", node });
    const g = F.goal(node);
    for (const n of F.ALL_ITEMS) F.deliver(y, n, F.GOALS[g]?.want[n] ?? 0);
  }
  for (const id of ["furnace3", "airworks3", "mains"]) learn(y, F.goal(id));
  // The commission comes into hand by itself once what it needs is done and nothing else is in hand.
  const foundry = F.goal("foundry");
  if (y.hand !== foundry) must(y, { do: "take", node: "foundry" });
  const left: Partial<Record<F.ItemName, number>> = LEFT;
  for (const n of F.ALL_ITEMS) F.deliver(y, n, (F.GOALS[foundry]?.want[n] ?? 0) - (left[F.itemName(n)] ?? 0));
  y.history = [];

  // The steel furnace: coal gatherers and ingots at its back, the air works down into its north side.
  build(y, "furnace", STEELWORKS, 0);
  for (const at of COAL.slice(0, 2)) build(y, "gatherer", at, 0);
  stock(y, [4, 6], 0, "ingot", 2000);
  build(y, "airworks", [6, 2], 1);
  // Its slag, out of its right way, into a shut crate (or with nowhere to go).
  if (slag) crate(y, [8, 6], 0, F.item("slag"), 0, true);
  // Its steel, out of its middle way, to the girder bench, frames from above.
  belts(y, [8, 5], 0, 2);
  build(y, "bench", [10, 5], 0);
  must(y, { do: "recipe", x: 10, y: 5, item: "girder" });
  stock(y, [10, 4], 1, "frame", 1000);
  // The girders east to the depot, past the turbine workshop's splitter and the folio workshop's.
  belts(y, [11, 5], 0, 3);
  build(y, "splitter", [14, 5], 0);
  must(y, { do: "way", x: 14, y: 5, way: 2, open: false });
  belts(y, [15, 5], 0, 3);
  build(y, "splitter", [18, 5], 0);
  must(y, { do: "way", x: 18, y: 5, way: 1, open: false });
  belts(y, [19, 5], 0, 10);
  // The turbine workshop, north of the first splitter: coils from the west, gears from above.
  build(y, "belt", [14, 4], 3);
  build(y, "workshop", [14, 3], 0);
  must(y, { do: "recipe", x: 14, y: 3, item: "turbine" });
  stock(y, [13, 3], 0, "coil", 500);
  stock(y, [14, 2], 1, "gear", 1000);
  // Its turbines east along row 3 and down into the girders' last belt.
  belts(y, [15, 3], 0, 13);
  belts(y, [28, 3], 1, 2);
  // The folio workshop, south of the second splitter: lattices from the west, cable from below.
  build(y, "belt", [18, 6], 1);
  build(y, "workshop", [18, 7], 0);
  must(y, { do: "recipe", x: 18, y: 7, item: "steelfolio" });
  stock(y, [17, 7], 0, "lattice", 500);
  belts(y, [19, 7], 0, 10);
  // The annealing furnace: copper and coal at its back; its annealed copper east to the cable bench,
  // varnish from below, the cable up into the folio workshop.
  build(y, "furnace", ANNEALER, 0);
  must(y, { do: "recipe", x: ANNEALER[0], y: ANNEALER[1], item: "annealed" });
  build(y, "gatherer", COAL[2] ?? [12, 9], 0);
  stock(y, [12, 10], 0, "copper", 1000);
  belts(y, [16, 10], 0, 2);
  build(y, "bench", [18, 10], 3);
  must(y, { do: "recipe", x: 18, y: 10, item: "cable" });
  stock(y, [18, 11], 3, "varnish", 500);
  belts(y, [18, 9], 3, 2);
  pylons(y);
  return y;
}
