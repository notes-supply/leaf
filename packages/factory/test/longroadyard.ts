/**
 * A staged yard at tier 10 that launches the long road's last heavy rocket by the real rules: every
 * project of tier 10 before it done as play does them (each taken and given what it wants), the heavy
 * rocket's research known, the long road in hand and given all but its last heavy rocket, as a yard that
 * has launched the rest a while.
 *
 * Its launch pad, facing east, is set to the heavy rocket by command. It holds its 8,000 rocket fuel and
 * all but its last `LEFT` steel hulls; a bench against its back bolts those from hull sections and
 * girders out of two crates. Thirteen crates stand against its back and sides, empty: once the pad
 * holds every part (`ready`), the test fills them with charged cells (`charge`), as a line of chargers
 * would have, just after a beat, and each hands the pad one a tick. It launches as it holds 2,500.
 *
 * `launched` gives a yard launches of every kind to spend, as its pads might have launched them (the
 * yard's launches are what a test of endless research spends), and `raised` raises tracks by command.
 */
import * as F from "../src/index.ts";
import { learn, needsFirst } from "./goals.ts";
import { bareLand } from "./land.ts";
import { type At, crate, fill, FUEL, put, pylons, STEEL_HULL, THREE } from "./launch.ts";
import { must } from "./yards.ts";

/** The steel hulls the bench is left to make. */
export const LEFT = 40;
const DEPOT: At = [28, 18];
/** The pad's own tile, facing east: it covers two tiles round it, 8 to 12 across and down. */
export const PAD_AT: At = [10, 10];
/** The bench against the pad's back, bolting steel hulls into it. */
export const BENCH_AT: At = [7, 10];
/** The crates of charged cells against the pad's back and sides, each with the way it hands on. */
export const CELL_CRATES: readonly (readonly [number, number, number])[] = [
  ...[8, 9, 10, 11, 12].map((x): readonly [number, number, number] => [x, 7, 1]),
  ...[8, 9, 10, 11, 12].map((x): readonly [number, number, number] => [x, 13, 3]),
  [7, 8, 0],
  [7, 11, 0],
  [7, 12, 0],
];
/** How many charged cells each crate is filled with: 13 of them hold 2,600, past the 2,500 the heavy rocket takes. */
export const PER_CRATE = 200;

/** The tier 10 projects done before the long road, in their order. */
const BEFORE = ["hullplates", "hardhulls", "launchlog", "firstheavy"] as const;

/**
 * Finishes a goal and every goal it needs first, as play does them: each node taken and given all it
 * wants, each piece of research studied and given its folios.
 */
export function reach(y: F.Yard, id: string): void {
  for (const g of needsFirst(F.goal(id))) {
    if (y.open.done[g] === 1) continue;
    if (!F.isNode(g)) {
      learn(y, g);
      continue;
    }
    if (y.hand !== g) must(y, { do: "take", node: F.GOALS[g]?.id ?? "" });
    give(y);
  }
}

/** Gives the node in hand all it wants but `short` of each thing, as the depot would have. */
function give(y: F.Yard, short: Partial<Record<F.ItemName, number>> = {}): void {
  const g = y.hand;
  for (const n of F.ALL_ITEMS) F.deliver(y, n, (F.GOALS[g]?.want[n] ?? 0) - (short[F.itemName(n)] ?? 0));
}

/** The staged yard: tier 10 open, its projects before the long road done, the long road in hand with one heavy rocket left, its pad and lines standing. */
export function longRoadYard(): F.Yard {
  const y = F.create({ land: bareLand(32, 22, [], DEPOT), tier: 10, seed: 10 });
  for (const id of ["wirepad", "roadpad", "dishpad", ...BEFORE]) reach(y, id);
  must(y, { do: "take", node: "longroad" });
  give(y, { heavyrocket: 1 });
  y.history = [];

  const pad = put(y, "launchpad", PAD_AT, 0);
  must(y, { do: "recipe", x: PAD_AT[0], y: PAD_AT[1], item: "heavyrocket", was: "testrocket" });
  fill(y, pad, FUEL, 8000);
  fill(y, pad, STEEL_HULL, 2000 - LEFT);
  // The bench, its hull sections from a crate behind it and its girders from one above.
  put(y, "bench", BENCH_AT, 0, 3);
  must(y, { do: "recipe", x: BENCH_AT[0], y: BENCH_AT[1], item: "steelhull" });
  crate(y, [BENCH_AT[0] - 1, BENCH_AT[1]], 0, F.item("hull"), LEFT);
  crate(y, [BENCH_AT[0], BENCH_AT[1] - 1], 1, F.item("girder"), LEFT);
  for (const [x, z, dir] of CELL_CRATES) put(y, "crate", [x, z], dir);
  // A shut crate at its front, for the cells it lets out once they lose their last bar.
  crate(y, [13, 10], 0, F.item("cell"), 0, true);
  pylons(y);
  return y;
}

/** Fills the crates against the pad with charged cells with 3 bars, as a line of chargers would have. */
export function charge(y: F.Yard): void {
  for (const [x, z] of CELL_CRATES) fill(y, F.at(y, x, z), THREE, PER_CRATE);
}

/** A yard with launches of every kind to spend on endless research (`LAUNCH_KINDS` order), as many as its pads might have launched. */
export function launched(y: F.Yard, ever: readonly number[] = [80, 30, 30, 30, 30]): F.Yard {
  y.launches.ever.set(ever);
  return y;
}

/** Raises each track named, from the level it stands at, by command. */
export function raised(y: F.Yard, tracks: readonly F.TrackId[]): F.Yard {
  for (const track of tracks)
    must(y, { do: "raiseTrack", track, from: y.launches.levels[F.TRACK_IDS.indexOf(track)] ?? 0 });
  return y;
}
