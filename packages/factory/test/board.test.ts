/**
 * The board does not read a yard's land (`orders.ts`): what it may ask for comes from a table of what
 * lies in each plot of the guild land, frozen from it (`content/board.ts`). This holds the table to the
 * guild land, so that the two never disagree.
 */
import { expect, test } from "bun:test";

import { BOARD_GROUND } from "../src/content/board.ts";
import * as F from "../src/index.ts";

test("the board's table of the ground is the guild land's: every plot, and just what lies in it", () => {
  const ground = Object.fromEntries(
    F.LAND.plots.map((p) => {
      const raws = new Set<F.Item>();
      F.LAND.plot.forEach((n, i) => {
        const d = F.LAND.deposit[i] ?? F.NONE;
        if (n === p.plot && F.isItem(d)) raws.add(d);
      });
      return [p.id, [...raws].toSorted((a, b) => a - b).map((k) => F.itemName(k))];
    }),
  );
  expect(BOARD_GROUND).toEqual(ground);
});
