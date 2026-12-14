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

/** Crates keep the feed full. Count two whole minutes, including the half-item
 * per minute at the second spring grade, without rounding away a single gap. */
function delivered(y: F.Yard, supply: Feed[]): number[] {
  const advance = () => {
    for (const [i, item] of supply) {
      const n = y.holders.count[F.holderOf(y, i)] ?? 0;
      fill(y, i, item, 3000 - n);
    }
    for (let t = 0; t < F.MINUTE; t++) F.step(y);
  };
  advance();
  const tar = y.depot[TAR] ?? 0;
  const plank = y.depot[PLANK] ?? 0;
  advance();
  advance();
  return [((y.depot[TAR] ?? 0) - tar) / 2, ((y.depot[PLANK] ?? 0) - plank) / 2];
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
 * A Leapfrog works at its own machine rate. The belt it jumps must keep its full rate. */
function inline(piece: Piece, grade: number, from: readonly number[], via: number, hop: number) {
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
  if (piece === "tunnel" || piece === "crossing") {
    const span = piece === "tunnel" ? 1 : 3;
    must(y, { do: "stand", pieces: [{ kind: "tunnel", x, y: row, dir: 0, span, grade }] });
    x += span + 2;
  }
  run(y, [x, row], 0, 22 - x, grade);
  let across = 0;
  if (piece === "crossing" || piece === "leapfrog") {
    supply.push([crate(y, [12, 2], 1, PLANK, 0), PLANK]);
    run(y, [12, 3], 1, 6, grade);
    if (piece === "leapfrog") {
      put(y, "leapfrog", [12, 9], 1, hop);
      across = (F.MINUTE * (F.PACE[hop] ?? 0)) / (F.WORK_OF[F.LEAPFROG] ?? 0);
    } else {
      run(y, [12, 9], 1, 2, grade);
      across = F.carried(grade);
    }
    run(y, [12, 11], 1, 6, grade);
    put(y, "stop", [12, 17], 0);
    pylons(y);
  }
  return { got: delivered(y, supply), want: [F.carried(grade), across] };
}

/** A row of just enough grade IV gatherers, 100/min each. In particular six
 * pairs feed VII and nine feed VIII exactly, with no full crate to hide gaps. */
function gathered(piece: "joiner" | "belt" | "splitter", grade: number, from: readonly number[], via: number) {
  const count = Math.ceil(F.carried(grade) / (100 * from.length));
  const places = Array.from({ length: count }, (_, n) => 4 + 2 * n);
  const width = 2 * count + 12;
  const sources: [number, number, "tar"][] = [];
  for (const x of places) for (const sign of from) sources.push([x, row + sign * (via + 1), "tar"]);
  const y = yard(width, sources);
  for (let x = 4; x < width - 4; x++) {
    if (!places.includes(x)) {
      put(y, "belt", [x, row], 0, grade);
      continue;
    }
    junction(y, piece, x, grade, from.length === 2);
    for (const sign of from) {
      const dir = sign < 0 ? 1 : 3;
      run(y, [x, row + sign * via], dir, via, grade);
      put(y, "gatherer", [x, row + sign * (via + 1)], dir, 4);
    }
  }
  pylons(y);
  return delivered(y, []);
}

for (const piece of pieces)
  test(`${piece} carries its line at every grade, through short and long feeds from one or both sides`, () => {
    const wrong: string[] = [];
    for (let grade = 1; grade <= F.TOP; grade++)
      for (const from of sides)
        for (const via of [1, 5]) {
          const label = `grade ${grade} sides ${from.length} via ${via}`;
          for (const hop of piece === "leapfrog" ? [1, 2, 3] : [1]) {
            const { got, want } = inline(piece, grade, from, via, hop);
            if (got.some((n, k) => n !== want[k])) wrong.push(`${label} crate ${hop}: ${got} expected ${want}`);
          }
          if (piece === "joiner" || piece === "splitter" || piece === "belt") {
            const [got] = gathered(piece, grade, from, via);
            if (got !== F.carried(grade)) wrong.push(`${label} row: ${got} expected ${F.carried(grade)}`);
          }
        }
    expect(wrong).toEqual([]);
  });
