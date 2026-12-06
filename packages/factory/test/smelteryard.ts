/**
 * A staged yard of tier 9 with scrap smelting and its third grade known, by the real rules: every
 * lesson of tier 9 done as play does them, then the research learned. Two gatherers stand on salvage
 * and send it by belt into the back of a grade III scrap smelter, whose copper, ingots and slag run
 * east on one belt, mixed, into a shut crate.
 *
 * Into the depot instead (`crate: false`), the line takes copper and ingots in until the first slag
 * reaches its end: the depot does not take slag, so the belt stops behind it and then the smelter.
 */
import * as F from "../src/index.ts";
import { learn } from "./goals.ts";
import { bareLand } from "./land.ts";
import { type At, pylons } from "./launch.ts";
import { must } from "./yards.ts";

const DEPOT: At = [26, 6];
/** The salvage, two tiles at the line's west end. */
const SALVAGE: readonly At[] = [
  [3, 6],
  [3, 7],
];
/** The smelter's own tile (its box's top left), facing east: its way out is the tile east of it. */
export const SMELTS: At = [8, 6];
/** Where the shut crate stands at the end of its metal's belt. */
export const BIN: At = [20, 6];

/** Builds a piece at grade III where it has a grade. */
function build(y: F.Yard, kind: F.KindName, at: At, dir: number): void {
  must(y, { do: "build", kind, x: at[0], y: at[1], dir, ...(F.isGraded(F.kind(kind)) ? { grade: 3 } : {}) });
}
/** A run of grade III belt east from a tile to the tile before `to`. */
function east(y: F.Yard, from: At, to: number): void {
  for (let x = from[0]; x < to; x++) build(y, "belt", [x, from[1]], 0);
}

/** The staged yard: tier 9's lessons done, scrap smelting to its third grade known, the line standing. */
export function smelterYard(crate = true): F.Yard {
  const y = F.create({
    land: bareLand(
      32,
      12,
      SALVAGE.map(([x, z]) => [x, z, "salvage"] as const),
      DEPOT,
    ),
    tier: 9,
    seed: 11,
  });
  for (const node of ["coal", "air", "steel", "annealing", "girders", "cables", "turbines", "steelfolios"]) {
    if (y.hand !== F.goal(node)) must(y, { do: "take", node });
    const g = F.goal(node);
    for (const n of F.ALL_ITEMS) F.deliver(y, n, F.GOALS[g]?.want[n] ?? 0);
  }
  learn(y, F.goal("smelter3"));
  y.history = [];
  for (const at of SALVAGE) {
    build(y, "gatherer", at, 0);
    east(y, [at[0] + 1, at[1]], SMELTS[0]);
  }
  build(y, "smelter", SMELTS, 0);
  if (crate) {
    east(y, [SMELTS[0] + 2, SMELTS[1]], BIN[0]);
    build(y, "crate", BIN, 0);
    must(y, { do: "crate", x: BIN[0], y: BIN[1], open: false });
  } else east(y, [SMELTS[0] + 2, SMELTS[1]], DEPOT[0] - 1);
  pylons(y);
  return y;
}
