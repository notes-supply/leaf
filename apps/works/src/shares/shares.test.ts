/**
 * A splitter's shares as its card says and sets them, against the rules themselves on a small yard of
 * their building (`test/shares-yard.ts`): what each way has, what a change asks for, and that the
 * rules deal what the card says.
 */
import { expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";

import { RUNS, sharesYard, sharing, SPLITTER } from "../../test/shares-yard.ts";
import { aMinute, eachOf, ofRound, refusal, sharesOpenedBy, type SharesView, sharesView, withShare } from "./shares.ts";

const at = (y: F.Yard): number => F.at(y, ...SPLITTER);
function viewOf(y: F.Yard): SharesView {
  const v = sharesView(y, at(y), null);
  if (!v) throw new Error("no splitter there");
  return v;
}
/** How many things ride the belts of a run now. */
const riding = (y: F.Yard, run: readonly (readonly [number, number])[]): number =>
  run.reduce((n, [x, z]) => n + (y.item[F.at(y, x, z)] === F.NONE ? 0 : 1), 0);

test("a splitter that sends in turn is said as a share of 1 each way something takes from", () => {
  const y = sharesYard();
  const v = viewOf(y);
  expect(v.set).toBe(false);
  expect(v.ways.map((w) => w.state)).toEqual(["sends", "sends", "sends"]);
  // No belt stands to its right: turns skip that way, and it starts from no share.
  expect(v.ways.map((w) => w.led)).toEqual([true, true, false]);
  expect(eachOf(v)).toEqual([1, 1, 0]);
  // Belts carry 150 a minute at the first grade.
  expect(v.carries).toBe(150);
  // Only a splitter has shares.
  expect(sharesView(y, F.at(y, 5, 8), null)).toBeNull();
});

test("a change to one way asks for it with the others as they stand; 1 and 5 is said as data", () => {
  const y = sharesYard();
  const turns = viewOf(y);
  const asked = withShare(eachOf(turns), 1, 5);
  expect(asked).toEqual([1, 5, 0]);
  expect(F.setSharesAt(y, ...SPLITTER, F.packShares(asked, false))).toBeNull();
  const v = viewOf(y);
  expect(v.set).toBe(true);
  expect(v.spill).toBe(false);
  expect(eachOf(v)).toEqual([1, 5, 0]);
  expect(ofRound(5, eachOf(v))).toBe("5 of 6");
  expect(aMinute(v, 1, eachOf(v))).toBe(25);
  expect(aMinute(v, 5, eachOf(v))).toBe(125);
  // A way shut has no share, and the rules take its share from it.
  expect(F.setWay(y, ...SPLITTER, 1, false)).toBe(true);
  expect(viewOf(y).ways[1]).toEqual({ sends: false, led: false, state: "shut", share: 0 });
  expect(eachOf(viewOf(y))).toEqual([1, 0, 0]);
});

test("no share at all, and a share past 12, are refused before the yard is asked", () => {
  expect(refusal([0, 0, 0])).toBe("One way at least needs a share");
  expect(refusal([13, 0, 0])).toBe("A share is a whole number from 0 to 12");
  expect(refusal([1.5, 0, 0])).toBe("A share is a whole number from 0 to 12");
  expect(refusal([12, 12, 12])).toBeNull();
});

test("the rules deal what the card says: 1 and 5 of every 6 things, on the belts", () => {
  const y = sharesYard();
  expect(F.setSharesAt(y, ...SPLITTER, F.packShares([1, 5, 0], false))).toBeNull();
  for (let t = 0; t < 600; t++) F.step(y);
  // Twelve tiles of each run, two rounds long: at any tick 2 things ride the way ahead's and 10 the left way's, to one as a thing comes on or goes off.
  for (let t = 0; t < 600; t++) {
    F.step(y);
    expect(Math.abs(riding(y, RUNS.ahead) - 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(riding(y, RUNS.left) - 10)).toBeLessThanOrEqual(1);
  }
});

test("a yard that may not put a way first may set no shares", () => {
  const y = sharesYard();
  sharing(y, false);
  expect(F.locked(y.open, { first: true })).not.toBeNull();
  expect(F.GOALS[sharesOpenedBy() ?? -1]?.unlocks.first).toBe(true);
});
