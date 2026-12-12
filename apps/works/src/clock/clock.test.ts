import { expect, test } from "bun:test";

import {
  type Clocked,
  clockFor,
  type ClockView,
  floor,
  judge,
  pointed,
  reach,
  reading,
  shared,
  slotsFor,
  stepped,
  used,
} from "./clock.ts";
import { type Ratio, ratio, shown } from "./ratio.ts";

const piece = (clock: Ratio, over: Partial<Clocked> = {}): Clocked => ({
  clock,
  rates: [
    { ref: "item:1", label: "Takes", perMinute: ratio(40) },
    { ref: "item:2", label: "Makes", perMinute: ratio(20) },
  ],
  power: { gives: false, base: 4 },
  worked: 1,
  ...over,
});
const view = (pieces: readonly Clocked[], free: number, under: string | null = null): ClockView => ({
  pieces,
  slots: { free, of: 6 },
  under,
  set: null,
});

const slots = (n: number, d = 1): number => slotsFor(ratio(n, d));

test("a piece uses a slot for each 50 points begun over 100", () => {
  expect([1, 50, 100].map((c) => slots(c))).toEqual([0, 0, 0]);
  expect([slots(1001, 10), slots(150), slots(1501, 10), slots(200), slots(2001, 10), slots(250)]).toEqual([
    1, 1, 2, 2, 3, 3,
  ]);
});

test("what a piece takes and makes goes with its clock exactly, and what it draws by the curve", () => {
  const third = reading(view([piece(ratio(100, 3))], 0), null);
  expect(third.totals.map((t) => shown(t.perMinute))).toEqual(["13.3333…", "6.6666…"]);
  expect(third.totals[0]?.perMinute).toEqual(ratio(40, 3));
  const half = reading(view([piece(ratio(50))], 0), null);
  expect(half.draws).toBeCloseTo(4 * 0.4, 5);
  const twice = reading(view([piece(ratio(200))], 0), null);
  expect(twice.draws).toBeCloseTo(4 * 2.5, 5);
  expect(twice.slots).toBe(2);
});

test("a burner gives power in a straight line with its clock", () => {
  const burner = piece(ratio(50), { power: { gives: true, base: 20 } });
  expect(reading(view([burner], 0), null)).toMatchObject({ gives: 10, draws: 0 });
});

test("a number typed for a thing is the clock that takes or makes exactly that many", () => {
  const v = view([piece(ratio(100))], 6);
  const [takes, makes] = reading(v, null).totals;
  expect(takes && clockFor(takes, ratio(75, 2))).toEqual(ratio(375, 4));
  expect(makes && clockFor(makes, ratio(20, 3))).toEqual(ratio(100, 3));
  const back = reading(v, ratio(100, 3)).totals[1];
  expect(back?.perMinute).toEqual(ratio(20, 3));
});

test("a selection is counted together: its things, its power and its slots", () => {
  const five = view(
    [100, 100, 150, 50, 200].map((c) => piece(ratio(c))),
    2,
  );
  expect(shared(five)).toBeNull();
  expect(used(five)).toBe(3);
  const own = reading(five, null);
  expect(own.totals.map((t) => shown(t.perMinute))).toEqual(["240", "120"]);
  const set = reading(five, ratio(150));
  expect(set.totals.map((t) => shown(t.perMinute))).toEqual(["300", "150"]);
  expect(set.slots).toBe(5);
  const makes = own.totals[1];
  expect(makes && clockFor(makes, ratio(100))).toEqual(ratio(100));
  expect(shared(view([piece(ratio(100, 3)), piece(ratio(200, 6))], 0))).toEqual(ratio(100, 3));
});

test("a clock is refused below 1, above 250, under 100 while that is locked, and past the yard's slots", () => {
  const v = view([piece(ratio(100))], 1, "node:7");
  expect(judge(v, ratio(1, 2))).toEqual({ ok: false, why: "low" });
  expect(judge(v, ratio(2501, 10))).toEqual({ ok: false, why: "high" });
  expect(judge(v, ratio(99))).toEqual({ ok: false, why: "under" });
  expect(judge(view([piece(ratio(100))], 1), ratio(1))).toEqual({ ok: true, n: 1, d: 1 });
  expect(judge(v, ratio(150))).toEqual({ ok: true, n: 150, d: 1 });
  expect(judge(v, ratio(1501, 10))).toEqual({ ok: false, why: "slots", needs: 2 });
  expect(judge(v, ratio(2n ** 60n + 1n, 2n ** 53n))).toEqual({ ok: false, why: "inexact" });
});

test("the slots a piece uses already count toward what it may be set to", () => {
  const v = view([piece(ratio(200))], 0);
  expect(judge(v, ratio(175))).toEqual({ ok: true, n: 175, d: 1 });
  expect(judge(v, ratio(250))).toEqual({ ok: false, why: "slots", needs: 3 });
  expect(reach(v)).toBe(200);
});

test("the slider reaches as far as the slots allow every piece at once", () => {
  expect([0, 1, 2, 6].map((free) => reach(view([piece(ratio(100))], free)))).toEqual([100, 150, 200, 250]);
  const five = [1, 2, 3, 4, 5].map(() => piece(ratio(100)));
  expect([0, 4, 5, 6].map((free) => reach(view(five, free)))).toEqual([100, 100, 150, 150]);
  expect(judge(view(five, 6), ratio(200))).toEqual({ ok: false, why: "slots", needs: 10 });
  expect(floor(view(five, 0))).toBe(1);
  expect(floor(view(five, 0, "node:7"))).toBe(100);
});

test("a point along the slider is the nearest whole percent, held at 50, 100, 150, 200 and 250", () => {
  const hold = 5 / 320;
  expect(pointed(0, hold)).toBe(1);
  expect(pointed(1, hold)).toBe(250);
  expect(pointed(73 / 250, hold)).toBe(73);
  expect(pointed(0.4, hold)).toBe(100);
  // Within 5 pixels of a mark on a track 320 wide, 3.9 points: held.
  expect(pointed(103.5 / 250, hold)).toBe(100);
  expect(pointed(96.5 / 250, hold)).toBe(100);
  expect(pointed(104.2 / 250, hold)).toBe(104);
  expect(pointed(147 / 250, hold)).toBe(150);
  expect(pointed(-3, hold)).toBe(1);
  expect(pointed(9, hold)).toBe(250);
});

test("a step from between two whole percents goes to the next whole one that way", () => {
  expect(stepped(ratio(100, 3), 1)).toBe(34);
  expect(stepped(ratio(100, 3), -1)).toBe(33);
  expect(stepped(ratio(100), 10)).toBe(110);
  expect(stepped(ratio(100), -10)).toBe(90);
});
