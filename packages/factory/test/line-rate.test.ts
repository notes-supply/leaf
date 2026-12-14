/** Measure what reaches the two sinks after filling the lines. A belt as the control is
 * measured against the grade's capacity too, so slowing both cannot turn a failure green. */
import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { crate, fill, put, pylons, run } from "./launch.ts";
import { must } from "./yards.ts";

const TAR = F.item("tar");
const PLANK = F.item("plank");
const row = 10;
const pieces = ["belt", "joiner", "splitter", "sorter", "tunnel", "crossing", "leapfrog"] as const;
type Piece = (typeof pieces)[number];
const sides = [[-1], [-1, 1]] as const;
type Feed = readonly [tile: number, item: F.Item];

function yard(width: number, sources: [number, number, "tar"][] = []): F.Yard {
  const land = bareLand(width, 21, sources, [width - 3, row]);
  const y = F.create({ land, tier: F.TIERS.length, seed: 1 });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  return y;
}

/** Fill first, then count whole periods. Even the slowest Arm can deliver
 * a fractional rate per minute, so never round a missed place away. */
function delivered(y: F.Yard, supply: Feed[], minutes = 2, good = TAR): number[] {
  const advance = () => {
    for (const [i, item] of supply) {
      const n = y.holders.count[F.holderOf(y, i)] ?? 0;
      fill(y, i, item, 3000 - n);
    }
    for (let t = 0; t < F.MINUTE; t++) F.step(y);
  };
  advance();
  const before = y.depot[good] ?? 0;
  const plank = y.depot[PLANK] ?? 0;
  for (let m = 0; m < minutes; m++) advance();
  return [((y.depot[good] ?? 0) - before) / minutes, ((y.depot[PLANK] ?? 0) - plank) / minutes];
}

function junction(y: F.Yard, piece: "joiner" | "splitter" | "belt", x: number, grade: number, both: boolean): void {
  put(y, piece, [x, row], 0, grade);
  if (piece === "splitter") {
    must(y, { do: "wayIn", x, y: row, way: 1, on: true });
    if (both) must(y, { do: "wayIn", x, y: row, way: 2, on: true });
    else must(y, { do: "way", x, y: row, way: 2, open: false });
  }
}

/** Tar from the north, or both north and south, to the depot on the right. Where
 * the piece only takes from behind, the two feeds meet on the belt behind it.
 * A second, loaded line crosses above a tunnel or hops over the tar.
 * The Arm and the line it crosses must both keep their full rate. */
function inline(
  piece: Piece,
  grade: number,
  from: readonly number[],
  via: number,
  hop: number,
  pickup: F.ArmDistance,
  reach: F.HopReach,
) {
  const y = yard(26);
  const supply: Feed[] = [];
  junction(y, piece === "splitter" || piece === "joiner" ? piece : "belt", 9, grade, from.length === 2);
  for (const sign of from) {
    const dir = sign < 0 ? 1 : 3;
    supply.push([crate(y, [9, row + sign * (via + 1)], dir, TAR, 0), TAR]);
    run(y, [9, row + sign * via], dir, via, grade);
  }
  let x = 10;
  if (piece === "sorter") {
    put(y, "sorter", [x, row], 0, grade);
    must(y, { do: "sort", x, y: row, item: "plank" });
    x++;
  }
  // Only 1 and 1 needs a tunnel. Every longer span can cross the tar itself.
  if (piece === "tunnel" || piece === "crossing" || (piece === "leapfrog" && pickup === 1 && reach === 0)) {
    const span = piece === "tunnel" ? 1 : 3;
    must(y, { do: "stand", pieces: [{ kind: "tunnel", x, y: row, dir: 0, span, grade }] });
    x += span + 2;
  }
  run(y, [x, row], 0, 22 - x, grade);
  let across = 0;
  let minutes = 2;
  if (piece === "crossing" || piece === "leapfrog") {
    supply.push([crate(y, [12, 2], 1, PLANK, 0), PLANK]);
    if (piece === "leapfrog") {
      const base = reach === 0 && pickup > 1 ? row + 1 : row - 1;
      const to = base + reach + 1;
      run(y, [12, 3], 1, base - pickup - 2, grade);
      put(y, "leapfrog", [12, base], 1, hop);
      if (pickup !== 1 || reach !== 1) must(y, { do: "hop", x: 12, y: base, pickup, reach });
      run(y, [12, to], 1, 17 - to, grade);
      const work = F.hopWork(reach, pickup);
      const perMinute = F.MINUTE * (F.PACE[hop] ?? 0);
      while ((minutes * perMinute) % work) minutes += 2;
      across = perMinute / work;
    } else {
      run(y, [12, 3], 1, 14, grade);
      across = F.carried(grade);
    }
    put(y, "stop", [12, 17], 0);
    pylons(y);
  }
  return { got: delivered(y, supply, minutes), want: [F.carried(grade), across] };
}

/** A row of just enough grade IV gatherers, 100/min each. In particular six
 * pairs feed VII and nine feed VIII exactly, with no full crate to hide gaps. */
function rowRate(
  piece: "joiner" | "belt" | "splitter",
  grade: number,
  from: readonly number[],
  via: number,
  gap: number,
  feed: "gatherers" | "presses" | "fork" = "gatherers",
) {
  const count = Math.ceil(F.carried(grade) / (100 * from.length));
  const places = Array.from({ length: count }, (_, n) => 4 + gap * n);
  const fork = feed === "fork";
  const presses = feed === "presses";
  const width = gap * count + (fork ? 16 : 12);
  const sources: [number, number, "tar"][] = [];
  for (const x of places) for (const sign of from) sources.push([x, row + sign * (via + 1), "tar"]);
  const y = yard(width, presses ? [] : sources);
  for (let x = 4; x < width - 4; x++) {
    if (fork && x === width - 9) {
      // Both exits actually take the goods. A choice further down the row
      // must not cost a slot at a merge that feeds it.
      put(y, "splitter", [x, row], 0, grade);
      put(y, "stop", [x, row - 1], 3);
      continue;
    }
    if (!places.includes(x)) {
      put(y, "belt", [x, row], 0, grade);
      continue;
    }
    junction(y, piece, x, grade, from.length === 2);
    for (const sign of from) {
      const dir = sign < 0 ? 1 : 3;
      run(y, [x, row + sign * via], dir, via, grade);
      const at = row + sign * (via + 1);
      if (presses) {
        // A grade III oil press makes the same 100/min as a grade IV gatherer.
        put(y, "mill", [x, at], dir, 3);
        must(y, { do: "recipe", x, y: at, item: "oil" });
        crate(y, [x, at + sign], dir, F.item("resin"), 600);
      } else put(y, "gatherer", [x, at], dir, 4);
    }
  }
  pylons(y);
  return delivered(y, [], 2, presses ? F.item("oil") : TAR)[0];
}

// One crossing at a time for the straight pieces. In the collector rows also
// include goods handed straight into the line, with up to three belts between merges.
for (const piece of pieces) {
  for (let grade = 1; grade <= F.TOP; grade++) {
    test(`${piece} carries grade ${grade} from one or both sides over short and long feeds`, () => {
      const wrong: string[] = [];
      for (const from of sides) {
        for (const via of [1, 5]) {
          for (const pickup of piece === "leapfrog" ? F.ARM_DISTANCES : ([1] as const))
            for (const reach of piece === "leapfrog" ? F.HOP_REACHES : ([1] as const))
              for (const hop of piece === "leapfrog" ? [1, 2, 3] : [1]) {
                const { got, want } = inline(piece, grade, from, via, hop, pickup, reach);
                if (got.some((n, k) => n !== want[k]))
                  wrong.push(
                    `crate, ${from.length} sides via ${via}, Arm ${hop} at ${pickup}/${reach + 1}: ${got.join("/")} expected ${want.join("/")}`,
                  );
              }
        }
        if (piece === "joiner" || piece === "splitter" || piece === "belt") {
          for (const [via, gap] of [
            [0, 1],
            [0, 3],
            [0, 4],
            [1, 2],
            [5, 2],
          ] as const) {
            const got = rowRate(piece, grade, from, via, gap);
            if (got !== F.carried(grade))
              wrong.push(`row, ${from.length} sides via ${via}, gap ${gap}: ${got} expected ${F.carried(grade)}`);
          }
          if (grade >= 7) {
            const forked = rowRate(piece, grade, from, 1, 2, "fork");
            if (forked !== F.carried(grade))
              wrong.push(`two exits, ${from.length} sides: ${forked} expected ${F.carried(grade)}`);
          }
          if (grade === 2 || grade === 4) {
            const pressed = rowRate(piece, grade, from, 0, 2, "presses");
            if (pressed !== F.carried(grade))
              wrong.push(`oil presses, ${from.length} sides: ${pressed} expected ${F.carried(grade)}`);
          }
        }
      }
      expect(wrong).toEqual([]);
    });
  }
}

/** The line behind the fork has its own turn order. The two joiners
 * beyond it can each use every place on their belts even when the
 * first joiner loses a feed, so count each good at both sinks. */
function forkRates(g: number, every: number): number[] {
  const y = yard(28);
  const clay = F.item("clay");
  const ore = F.item("ore");
  const source = crate(y, [7, row], 0, PLANK, 0);
  run(y, [8, row], 0, 2, g);
  crate(y, [10, row - 5], 1, clay, 2000);
  run(y, [10, row - 4], 1, 4, g);
  put(y, "joiner", [10, row], 0, g);
  put(y, "belt", [11, row], 0, g);
  put(y, "splitter", [12, row], 0, g);
  must(y, { do: "way", x: 12, y: row, way: 0, open: false });
  const sinks: number[] = [];
  for (const sign of [-1, 1]) {
    const dir = sign < 0 ? 3 : 1;
    const side = sign < 0 ? 2 : 0;
    put(y, "joiner", [12, row + sign], dir, g);
    crate(y, [12 - 5 * sign, row + sign], side, sign < 0 ? TAR : ore, 2000);
    run(y, [12 - 4 * sign, row + sign], side, 4, g);
    run(y, [12, row + 2 * sign], dir, 7, g);
    sinks.push(crate(y, [12, row + 9 * sign], dir, PLANK, 0, true));
  }
  const minute = () => {
    for (let t = 0; t < F.MINUTE; t++) {
      if (t % every === 0) fill(y, source, PLANK, 1);
      F.step(y);
    }
    return [PLANK, clay, TAR, ore].map((n) =>
      sinks.reduce((sum, i) => sum + F.held(y.holders, F.holderOf(y, i), n), 0),
    );
  };
  minute();
  const before = minute();
  minute();
  return minute().map((n, k) => (n - (before[k] ?? 0)) / 2);
}

test("the two outlets of a splitter cannot borrow turns from the joiner feeding it", () => {
  const full = F.carried(4);
  expect(forkRates(4, 6)).toEqual([100, full - 100, full / 2, full / 2]);
  const half = F.carried(2) / 2;
  expect(forkRates(2, 4)).toEqual([half, half, half, half]);
});
