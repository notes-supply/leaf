/**
 * Who gets a place at a carrier of one tile more than one thing hands into, at grades 6 to 9 as at
 * grade 5: the same rule at every grade. Where its ways take turns (a joiner, a splitter with a way
 * turned in), each way in gets an even share, and one that brings less gets all it brings, the rest
 * going to the others. Where they do not (a belt fed from a side), the way the tick steps first gets
 * all it brings up to what the line ahead takes, and the other gets the rest. Each is measured with
 * two things, one for each way in, counted at the depot, on a line ahead that is free and on one a
 * slower tail backs up.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

const BEHIND = F.item("plank");
const SIDE = F.item("stone");

type Kind = "belt" | "joiner" | "splitter";

interface Merge {
  readonly kind: Kind;
  /** The line's grade, and its last five tiles' (the tail). */
  readonly g: number;
  readonly tail: number;
  /** The side belt's grade and length, from the north or the south. */
  readonly gs: number;
  readonly len: number;
  readonly south: boolean;
  /** Whether the line reaches the merge through a tunnel under three tiles, its far mouth beside the merge. */
  readonly tunnel?: boolean;
}

/**
 * A line from a crate at (4, 8) east to the depot, with one merge at (20, 8) fed from a side by a
 * crate and `len` belts. Says what reached the depot a minute from behind and from the side, once
 * two minutes have filled the line.
 */
function split(m: Merge): readonly [number, number] {
  const y = F.create({ land: bareLand(60, 17, [], [56, 8]), tier: 9, seed: 1 });
  y.open = { ...y.open, crate: 100_000 };
  must(y, { do: "build", kind: "crate", x: 4, y: 8, dir: 0 });
  if (m.tunnel) must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 15, y: 8, dir: 0, span: 3, grade: m.g }] }));
  for (let x = 5; x <= 54; x++) {
    const grade = x > 49 ? m.tail : m.g;
    if (m.tunnel && x >= 15 && x <= 19) continue;
    must(y, { do: "build", kind: x === 20 ? m.kind : "belt", x, y: 8, dir: 0, grade });
    if (x === 20 && m.kind === "splitter") {
      const into = m.south ? 2 : 1;
      must(y, { do: "wayIn", x, y: 8, way: into, on: true });
      must(y, { do: "way", x, y: 8, way: 3 - into, open: false });
    }
  }
  const cz = m.south ? 9 + m.len : 7 - m.len;
  must(y, { do: "build", kind: "crate", x: 20, y: cz, dir: m.south ? 3 : 1 });
  for (let k = 1; k <= m.len; k++)
    must(y, { do: "build", kind: "belt", x: 20, y: m.south ? 8 + k : 8 - k, dir: m.south ? 3 : 1, grade: m.gs });
  const behind = F.holderOf(y, F.at(y, 4, 8));
  const side = F.holderOf(y, F.at(y, 20, cz));
  const run = (ticks: number): void => {
    for (let t = 0; t < ticks; t++) {
      while ((y.holders.count[behind] ?? 0) < 40) F.put(y.holders, behind, BEHIND);
      while ((y.holders.count[side] ?? 0) < 40) F.put(y.holders, side, SIDE);
      F.step(y);
    }
  };
  run(2 * F.MINUTE);
  const b0 = y.depot[BEHIND] ?? 0;
  const s0 = y.depot[SIDE] ?? 0;
  run(2 * F.MINUTE);
  return [((y.depot[BEHIND] ?? 0) - b0) / 2, ((y.depot[SIDE] ?? 0) - s0) / 2];
}

/**
 * The rule. The line ahead takes `carried` of its slowest grade; each way brings `carried` of its own
 * (the side no faster than the line). A belt: the way the tick steps first (the side from the north,
 * whose crate is a lower tile; behind from the south) gets what it brings, the other the rest. Turns:
 * an even share, all it brings to one that brings less, the rest to the other.
 */
function rule(m: Merge): readonly [number, number] {
  const takes = F.carried(Math.min(m.g, m.tail));
  const behind = F.carried(m.g);
  const side = F.carried(Math.min(m.gs, m.g));
  if (m.kind === "belt") {
    if (m.south) return [Math.min(behind, takes), Math.min(side, takes - Math.min(behind, takes))];
    return [Math.min(behind, takes - Math.min(side, takes)), Math.min(side, takes)];
  }
  const share = takes / 2;
  const got = Math.min(side, Math.max(share, takes - Math.min(behind, share)));
  return [Math.min(behind, takes - got), got];
}

/** Each merge's split and the rule's, for one `toEqual` that names every merge that differs. */
function holds(merges: readonly Merge[]): void {
  const name = (m: Merge): string =>
    `${m.kind} g${m.g}${m.tunnel ? " through a tunnel" : ""} tail g${m.tail}, side g${m.gs} of ${m.len} from the ${m.south ? "south" : "north"}`;
  expect(merges.map((m) => `${name(m)}: ${split(m).join(" + ")}`)).toEqual(
    merges.map((m) => `${name(m)}: ${rule(m).join(" + ")}`),
  );
}

/**
 * Every merge of a kind at a grade: the line ahead free, and backed up by a slower tail; a side of its
 * grade and of grade 3, of `lens` belts (one, two and four: a belt of its own, and a belt whose first
 * tile is in reach of the merge), from either side.
 */
function grid(kind: Kind, g: number, lens: readonly number[] = [1, 2, 4], tunnel = false): Merge[] {
  const tails = [...new Set([g, Math.max(3, g - 3), 3])];
  const sides = [...new Set([g, 3])];
  return tails.flatMap((tail) =>
    sides.flatMap((gs) =>
      lens.flatMap((len) => [false, true].map((south) => ({ kind, g, tail, gs, len, south, tunnel }))),
    ),
  );
}

describe("who gets a place at a fast merge is the rule of every grade", () => {
  test("the dry run's table: a side into a backed-up line, belts and joiners", () => {
    holds([
      { kind: "belt", g: 6, tail: 3, gs: 6, len: 1, south: false },
      { kind: "belt", g: 6, tail: 5, gs: 6, len: 1, south: false },
      { kind: "belt", g: 8, tail: 5, gs: 8, len: 1, south: false },
      { kind: "belt", g: 9, tail: 8, gs: 9, len: 1, south: false },
      { kind: "belt", g: 6, tail: 6, gs: 6, len: 1, south: false },
      { kind: "belt", g: 6, tail: 5, gs: 3, len: 4, south: false },
      { kind: "belt", g: 5, tail: 3, gs: 5, len: 1, south: false },
      { kind: "joiner", g: 6, tail: 5, gs: 3, len: 4, south: false },
      { kind: "joiner", g: 8, tail: 5, gs: 3, len: 4, south: false },
      { kind: "joiner", g: 6, tail: 5, gs: 6, len: 1, south: false },
    ]);
  });

  for (const g of [5, 6, 7, 8, 9])
    test(`grade ${g}: belts, joiners and splitters with a way in, sides of 1, 2 and 4 belts, same grade and slower, line free and backed up`, () => {
      holds((["belt", "joiner", "splitter"] as const).flatMap((kind) => grid(kind, g)));
    });

  test("a line that reaches the merge through a tunnel takes its turn with what is still under the ground", () => {
    holds([8, 9].flatMap((g) => (["belt", "joiner", "splitter"] as const).flatMap((kind) => grid(kind, g, [4], true))));
  });

  test("a joiner's turn goes to its left way in, a carrier of one tile, before behind, as it does at grade 5", () => {
    for (const g of [5, 9]) {
      const y = F.create({ land: bareLand(40, 17, [], [36, 8]), tier: 9, seed: 1 });
      // Behind: a crate and a belt of its own at (19, 8); the left way: a crate and a belt of its own at (20, 7).
      must(y, { do: "build", kind: "crate", x: 18, y: 8, dir: 0 });
      must(y, { do: "build", kind: "belt", x: 19, y: 8, dir: 0, grade: g });
      must(y, { do: "build", kind: "crate", x: 20, y: 6, dir: 1 });
      must(y, { do: "build", kind: "belt", x: 20, y: 7, dir: 1, grade: g });
      must(y, { do: "build", kind: "joiner", x: 20, y: 8, dir: 0, grade: g });
      for (let x = 21; x <= 34; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: g });
      for (let t = 0; t < 3; t++) F.step(y);
      // Behind holds a thing at its edge; the left way a thing half across, which crosses this tick; the
      // joiner nothing, and it is the left way's turn.
      y.item[F.at(y, 19, 8)] = BEHIND;
      y.prog[F.at(y, 19, 8)] = F.ACROSS;
      y.item[F.at(y, 20, 7)] = SIDE;
      y.prog[F.at(y, 20, 7)] = F.ACROSS / 2;
      y.turn[F.at(y, 20, 8)] = 1;
      F.changed(y);
      const along = (n: F.Item): number => {
        for (let x = 34; x >= 19; x--) {
          const i = F.at(y, x, 8);
          if (y.item[i] === n) return x * F.ACROSS + (y.prog[i] ?? 0);
        }
        return -1;
      };
      // A few ticks on, both are on the line: the one that went first is ahead.
      for (let t = 0; t < 3; t++) F.step(y);
      expect([g, along(BEHIND) > 20 * F.ACROSS, along(SIDE) > along(BEHIND)]).toEqual([g, true, true]);
    }
  });
});
