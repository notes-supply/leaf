import { expect, test } from "bun:test";

import { artOf } from "@sequoia-leaf/figures/figures.ts";
import { everyShared } from "@sequoia-leaf/raid/content/catalog.ts";
import { CELL } from "@sequoia-leaf/town/map/grid.ts";
import { figureThing, thingOf } from "@sequoia-leaf/town/things.ts";

test("every figure of the raid has a thing for the camp and a picture no wider than the ground it takes", () => {
  const wrong = everyShared().filter((id) => {
    const thing = thingOf(figureThing(id));
    const wide = Math.max(0, ...artOf(id).rows.map((row) => row.length)) + 2;
    return !thing || wide <= 2 || wide > thing.w * CELL;
  });
  expect(wrong).toEqual([]);
});
