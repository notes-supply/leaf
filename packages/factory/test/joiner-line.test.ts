/**
 * A joiner in a line carries as much as the belt it stands in for (`transport/shared.ts`'s `sentAt`):
 * a row of gatherers handing into one line, each through a joiner or onto a belt, the line full at its
 * end. Taking a thing from a side, a joiner holds the line behind it; the line then starts again as
 * close behind as it stood, as a belt's things do, so no thing is lost to the gap it once left behind
 * every joiner: at grade IV 400 a minute of 450, at grade VI with gatherers on both sides 800 of 900.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { must } from "./yards.ts";

const TAR = F.item("tar");

/** A land with tar in each of `rows` under each of `xs`, the depot at (26, 10), as a record keeps it. */
function land(xs: readonly number[], rows: readonly number[]): F.Land {
  const [w, h] = [34, 20];
  const deposit = new Uint8Array(w * h).fill(F.NONE);
  for (const r of rows) for (const x of xs) deposit[r * w + x] = TAR;
  const text = F.landText({
    w,
    h,
    deposit,
    water: new Uint8Array(w * h),
    trunk: new Uint8Array(w * h),
    plot: new Uint8Array(w * h),
    plots: [{ id: "yard", name: "The Yard", why: "", price: 0, ring: 0, step: 0 }],
    depot: [26, 10],
  });
  const made = F.landFromRecord(text, new Bun.CryptoHasher("sha256").update(text).digest("hex"));
  if (!made) throw new Error("the land does not read back");
  return made;
}

/**
 * A line of grade `grade` along row 10 into the depot, and a grade IV gatherer north of it over each
 * of `xs` (and south, with `both`), handing through `via` tiles of belt into the line there: by a
 * joiner, or a belt.
 */
function row(xs: readonly number[], grade: number, via: number, joiners: boolean, both = false): F.Yard {
  const y = F.create({ land: land(xs, both ? [9 - via, 11 + via] : [9 - via]), tier: F.TIERS.length, seed: 1 });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  for (const px of [6, 12, 18]) {
    const did = F.build(y, F.kind("pylon"), px, 14, 0, Infinity, {});
    if (!did.ok) throw new Error(did.why);
  }
  for (let x = 4; x < 25; x++)
    must(y, { do: "build", kind: joiners && xs.includes(x) ? "joiner" : "belt", x, y: 10, dir: 0, grade });
  for (const x of xs) {
    for (let k = 1; k <= via; k++) must(y, { do: "build", kind: "belt", x, y: 10 - k, dir: 1, grade });
    must(y, { do: "build", kind: "gatherer", x, y: 9 - via, dir: 1, grade: 4 });
    if (!both) continue;
    for (let k = 1; k <= via; k++) must(y, { do: "build", kind: "belt", x, y: 10 + k, dir: 3, grade });
    must(y, { do: "build", kind: "gatherer", x, y: 11 + via, dir: 3, grade: 4 });
  }
  return y;
}

/** The tar the depot takes in `ticks` once the yard has run `warm`. */
function taken(y: F.Yard, warm: number, ticks: number): number {
  for (let t = 0; t < warm; t++) F.step(y);
  const was = y.depot[TAR] ?? 0;
  for (let t = 0; t < ticks; t++) F.step(y);
  return (y.depot[TAR] ?? 0) - was;
}

/** Gatherers every `gap` tiles from x = 6, as many as the row has room for, up to `most`. */
const every = (gap: number, most = 8): number[] =>
  Array.from({ length: most }, (_, k) => 6 + k * gap).filter((x) => x < 24);

describe("a joiner in a line", () => {
  test.each([
    [4, 450],
    [2, 225],
  ])("at grade %i, six gatherers through joiners fill the line: %i a minute, as belts do", (grade, most) => {
    const minute = (joiners: boolean): number => taken(row(every(2, 6), grade, 1, joiners), 1200, 6000) / 10;
    expect([minute(true), minute(false) <= most]).toEqual([most, true]);
  });

  test("never carries less than the belt it stands in for: fed from one side at grades I to IX, from both at I to VI; gatherers 2 or 3 apart, straight in or through belts", () => {
    const less: string[] = [];
    for (const grade of [1, 2, 3, 4, 5, 6, 7, 8, 9])
      for (const both of grade <= 6 ? [false, true] : [false])
        for (const gap of [2, 3])
          for (const via of [0, 1, 2]) {
            const xs = every(gap);
            const [joiners, belts] = [
              taken(row(xs, grade, via, true, both), 0, 3000),
              taken(row(xs, grade, via, false, both), 0, 3000),
            ];
            if (joiners < belts)
              less.push(
                `grade ${grade}${both ? ", both sides" : ""}, ${gap} apart, through ${via}: ${joiners} < ${belts}`,
              );
          }
    expect(less).toEqual([]);
  });
});
