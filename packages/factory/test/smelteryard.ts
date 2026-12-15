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
import { type At, crate as stockCrate, fill, pylons, until } from "./launch.ts";
import { near, tileNear, xy } from "./near.ts";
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

/** Two lines on the home map. The western one backed up when the depot refused slag.
 * The eastern one ran out of salvage because its supply crate is shut. */
export function smelterBanks(): F.Yard {
  const y = F.create({ tier: 10, seed: 3 });
  must(y, { do: "build", kind: "smelter", ...near(-4, 0), dir: 0 });
  must(y, { do: "build", kind: "belt", ...near(-2, 0), dir: 0 });
  y.holders.out[F.holderOf(y, tileNear(-4, 0))] = F.item("copper");
  y.item[tileNear(-2, 0)] = F.item("slag");
  y.prog[tileNear(-2, 0)] = F.ACROSS;
  must(y, { do: "build", kind: "smelter", ...near(2, 0), dir: 0 });
  must(y, { do: "build", kind: "belt", ...near(2, 2), dir: 3 });
  must(y, { do: "build", kind: "crate", ...near(2, 3), dir: 3 });
  must(y, { do: "crate", ...near(2, 3), open: false });
  F.put(y.holders, F.holderOf(y, tileNear(2, 3)), F.item("salvage"));
  // Two Assemblers feed the same grade VII belt from the side. Hold the
  // line full even when the belt lets both machines take their turns.
  const varnish = F.item("varnish");
  stockCrate(y, xy(-2, -3), 2, varnish, y.open.crate, true);
  for (let x = -1; x <= 3; x++) {
    must(y, { do: "build", kind: "belt", ...near(x, -3), dir: 2, grade: 7 });
    y.item[tileNear(x, -3)] = varnish;
    y.prog[tileNear(x, -3)] = F.ACROSS;
  }
  const inputs = [F.item("spirit"), F.item("oil")];
  for (const x of [-1, 3]) {
    must(y, { do: "build", kind: "assembler", ...near(x, -5), dir: 1, grade: 3 });
    must(y, { do: "recipe", ...near(x, -5), item: "varnish" });
    for (const n of inputs) fill(y, tileNear(x, -5), n, 9);
  }
  until(y, y.tick + 200);
  for (const x of [-1, 3]) for (const n of inputs) fill(y, tileNear(x, -5), n, 36);
  y.history = [];
  y.seen = F.here(y);
  return y;
}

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
