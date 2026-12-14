import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

const width = 256;
const fresh = (rows: number) => F.create({ land: bareLand(width, rows + 5, [], [5, rows + 3]), tier: 10, seed: 1 });

test("a tunnel crossing node 65,536 still delivers into its crate", () => {
  const rows = 256;
  const y = fresh(rows);
  // One pair, then a grade change at every belt. The tunnel mouths are nodes 65,535 and 65,536.
  for (let i = 0; i < width * rows; i++) F.place(y, i, F.BELT, 0, i === 0 ? 2 : 1 + (i & 1));
  must(y, {
    do: "stand",
    pieces: [
      { kind: "crate", span: 0, x: 0, y: rows, dir: 0, open: true },
      { kind: "tunnel", x: 1, y: rows, dir: 0, span: 1, grade: 1 },
      { kind: "crate", span: 0, x: 4, y: rows, dir: 0, open: false },
    ],
  });
  F.put(y.holders, F.holderOf(y, width * rows), F.item("plank"));
  F.stepTo(y, 50);
  expect(y.holders.count[F.holderOf(y, width * rows + 4)]).toBe(1);
});

/** One belt runs the whole rectangle from the top left to the bottom left. */
function across(rows: number) {
  const y = fresh(rows);
  for (let r = 0; r < rows; r++) {
    const east = r % 2 === 0;
    for (let x = 0; x < width; x++) {
      const end = east ? width - 1 : 0;
      F.place(y, (r + 1) * width + x, F.BELT, x === end ? 1 : east ? 0 : 2);
    }
  }
  return y;
}

test("a 32,768-tile belt is still open at its last turn", () => {
  const rows = 128;
  const y = across(rows);
  must(y, { do: "stand", pieces: [{ kind: "crate", span: 0, x: 0, y: rows + 1, dir: 0, open: false }] });
  y.item[width * rows] = F.item("plank");
  F.stepTo(y, 12);
  expect(y.holders.count[F.holderOf(y, width * (rows + 1))]).toBe(1);
});

test("an empty 65,536-tile belt has room at its start", () => {
  const y = across(256);
  must(y, { do: "build", kind: "crate", x: 0, y: 0, dir: 1 });
  F.put(y.holders, F.holderOf(y, 0), F.item("plank"));
  F.stepTo(y, 2);
  expect(y.item[width]).toBe(F.item("plank"));
});
