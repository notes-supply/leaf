/**
 * The count Match reads (`counted.ts`), on a yard run by the rules a tick at a time: a starved mill and
 * a blocked gatherer come to the very fraction, a piece is counted afresh at a new clock, and none is
 * counted that is not watched.
 */
import { expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";

import { AT, clocking, clockYard } from "../../test/clock-yard.ts";
import { countedOf, counting, noteClocks, unwatch, watch } from "./counted.ts";
import { ratio } from "./ratio.ts";

/** The yard run on so many ticks, each noted as the page notes its own copy's (`counters.ts`). */
function run(y: F.Yard, ticks: number): void {
  for (let k = 0; k < ticks; k++) {
    F.stepTo(y, y.tick + 1);
    if (counting(y)) noteClocks(y);
  }
}

test("a mill asking 50 a minute of a gatherer's 40 matches to 80%, and its gatherer, once the mill takes 25, to 62.5%", () => {
  const y = clockYard();
  clocking(y, {});
  const [mill, gatherer] = [F.at(y, ...AT.mill), F.at(y, ...AT.gatherer)];
  run(y, 300);
  // Not watched: nothing is counted, and the yard is not run a tick at a time for it.
  expect([counting(y), countedOf(y, mill)]).toEqual([false, { worked: null, match: { is: "counting" } }]);
  watch(y, [mill, gatherer]);
  // A tick or two say nothing of how much it worked: none is said until a second is counted.
  run(y, 9);
  expect(countedOf(y, mill).worked).toBeNull();
  // Four seconds: two turns of the mill's work and waiting are enough.
  run(y, 31);
  expect(countedOf(y, mill).match).toEqual({ is: "to", clock: ratio(80) });
  expect(countedOf(y, gatherer).match).toEqual({ is: "counting" });
  run(y, 600);
  expect(countedOf(y, mill).match).toEqual({ is: "to", clock: ratio(80) });
  // "Worked" is of the last sixty seconds as they fall, not of whole turns: 80% as a card rounds it.
  expect(Math.round((countedOf(y, mill).worked ?? 0) * 100)).toBe(80);
  expect(countedOf(y, gatherer)).toEqual({ worked: 1, match: { is: "even" } });
  // Set to what it did, it is counted afresh, and then waits no more.
  F.setClocks(y, [mill], { n: 4, d: 5 });
  expect(countedOf(y, mill)).toEqual({ worked: null, match: { is: "counting" } });
  run(y, 700);
  expect(countedOf(y, mill).match).toEqual({ is: "even" });
  // The mill at half takes 25 a minute: the gatherer stands with its thing in hand 9 ticks in 24.
  F.setClocks(y, [mill], { n: 1, d: 2 });
  run(y, 400);
  expect(countedOf(y, gatherer).match).toEqual({ is: "to", clock: ratio(125, 2) });
  unwatch();
  expect(counting(y)).toBe(false);
});

test("a piece taken away is forgotten, and another yard's pieces are not this one's", () => {
  const y = clockYard();
  clocking(y, {});
  const mill = F.at(y, ...AT.mill);
  watch(y, [mill]);
  run(y, 40);
  expect(countedOf(clockYard(), mill).match).toEqual({ is: "counting" });
  expect(F.remove(y, ...AT.mill).ok).toBe(true);
  run(y, 5);
  expect(countedOf(y, mill)).toEqual({ worked: null, match: { is: "counting" } });
  unwatch();
});
