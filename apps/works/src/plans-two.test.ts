/**
 * Two yards' plans painted in one frame, as the far rungs paint your own yard's and a neighbour's held
 * still (`far.ts`, `map/yards.ts`): what a plan remembers of a yard belongs to that yard, so each is
 * painted as it is painted alone, frame after frame, and a piece built in one shows on its plan.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";

import { create } from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

import { layout } from "./layout.ts";
import { makePlan, paintPlan } from "./plan.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
});
afterAll(() => away.take());

/** A yard of its own land, with a pylon at (6, 6). */
function yardOn(w: number, h: number) {
  const y = create({ land: bareLand(w, h, [[2, 4, "deadfall"]], [w - 6, 4]), tier: 4, seed: 1 });
  must(y, { do: "build", kind: "pylon", x: 6, y: 6, dir: 0 });
  return y;
}

/** What a yard's plan shows, painted alone on a plan of its own. */
const alone = (y: ReturnType<typeof yardOn>): number[] => {
  const p = makePlan(4);
  paintPlan(p, y, layout(y));
  return [...p.drawn];
};

test("your yard's plan and a neighbour's, painted each frame: each as it is painted alone, and a piece built in one shows", () => {
  const [yours, theirs] = [yardOn(18, 9), yardOn(20, 10)];
  const [mine, neighbour] = [makePlan(4), makePlan(4)];
  const frame = (): void => {
    // The neighbour's first, under yours, as the far rungs paint them.
    paintPlan(neighbour, theirs, layout(theirs));
    paintPlan(mine, yours, layout(yours));
  };
  for (let k = 0; k < 3; k++) frame();
  expect([[...mine.drawn], [...neighbour.drawn]]).toEqual([alone(yours), alone(theirs)]);
  // A piece built in your yard: your plan shows it at the next frame, the neighbour's is as it was.
  const before = mine.painted;
  must(yours, { do: "build", kind: "gatherer", x: 2, y: 4, dir: 0 });
  frame();
  expect(mine.painted).toBe(before + 1);
  expect([[...mine.drawn], [...neighbour.drawn]]).toEqual([alone(yours), alone(theirs)]);
  // And in the neighbour's.
  must(theirs, { do: "build", kind: "gatherer", x: 2, y: 4, dir: 0 });
  frame();
  expect([[...mine.drawn], [...neighbour.drawn]]).toEqual([alone(yours), alone(theirs)]);
});
