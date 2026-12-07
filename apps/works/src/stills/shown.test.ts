/**
 * The stills shown (`stills/drawn.ts`): a still let go by the store (`neighbours.ts`'s `stillsNet`) is
 * out of the list shown at once, at whatever rung the view stands, so nothing far out makes its map or
 * its plan again from it.
 */
import { expect, test } from "bun:test";

import { create } from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";

import { showStills, type StillDrawn, stillsShown } from "./drawn.ts";
import { stillsNet } from "./neighbours.ts";

/** A neighbour's yard as the scene draws it, with no art of its own (the list is what is looked at). */
function drawn(tag: string): StillDrawn {
  const yard = create({ land: bareLand(12, 8, [], [6, 4]), tier: 4, seed: 1 });
  return { yard, at: { x: 0, y: 0 }, art: { trunks: [], under: [] }, tag, t: 0, lead: 0, runs: false };
}

test("a still let go is out of the list shown at once, the view far out or near", () => {
  const [a, b] = [drawn("a"), drawn("b")];
  showStills([a, b]);
  stillsNet.drop({ lands: [], yard: a.yard });
  expect(stillsShown().map((d) => d.tag)).toEqual(["b"]);
  // One not shown let go: the list as it was.
  stillsNet.drop({ lands: [], yard: drawn("c").yard });
  expect(stillsShown().map((d) => d.tag)).toEqual(["b"]);
});
