import { expect, test } from "bun:test";

import { type Clock, slotsFor } from "@sequoia-leaf/factory";

import {
  asRules,
  type Clocked,
  clockFor,
  type ClockView,
  floor,
  HOLDS,
  judge,
  matching,
  pointed,
  reach,
  reading,
  shared,
  slotsAt,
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
  draws: (c) => (4 * c.n) / c.d,
  gives: null,
  worked: 1,
  match: { is: "even" },
  ...over,
});

/** A view whose yard refuses as the rules do, in words of the test's own: a side of 100 that is locked, then slots. */
function view(pieces: readonly Clocked[], free: number, locked: { under?: boolean; above?: boolean } = {}): ClockView {
  const own = pieces.reduce((n, p) => n + slotsAt(p.clock), 0);
  const refusal = (c: Clock): string | null => {
    if (c.n < c.d && locked.under) return "under is locked";
    if (c.n > c.d && locked.above) return "above is locked";
    return slotsFor(c) * pieces.length > free + own ? "too few slots" : null;
  };
  return {
    pieces,
    slots: { free, of: 6 },
    under: locked.under ? { open: false, by: "node:7" } : { open: true },
    above: locked.above ? { open: false, by: null } : { open: true },
    refusal,
    refuse: () => undefined,
    set: null,
    refusalEach: () => null,
    setEach: null,
  };
}

test("a percent is the rules' clock, a share of a piece's own pace in its lowest terms", () => {
  expect(asRules(ratio(100, 3))).toEqual({ n: 1, d: 3 });
  expect(asRules(ratio(75, 2))).toEqual({ n: 3, d: 8 });
  expect(asRules(ratio(100))).toEqual({ n: 1, d: 1 });
  expect(asRules(ratio(250))).toEqual({ n: 5, d: 2 });
  // Below 1%, past 250%, and finer than the rules keep.
  expect(asRules(ratio(1, 2))).toBeNull();
  expect(asRules(ratio(2501, 10))).toBeNull();
  expect(asRules(ratio(100_000_000_001n, 1_000_000_000n))).toBeNull();
});

test("the slots at a percent are the rules': one for each 50 points begun over 100", () => {
  expect([1, 50, 100].map((p) => slotsAt(ratio(p)))).toEqual([0, 0, 0]);
  expect([ratio(1001, 10), ratio(150), ratio(1501, 10), ratio(200), ratio(2001, 10), ratio(250)].map(slotsAt)).toEqual([
    1, 1, 2, 2, 3, 3,
  ]);
  expect(HOLDS).toEqual([50, 100, 150, 200, 250]);
});

test("what a piece takes and makes goes with its clock exactly, and what it draws is asked of the piece", () => {
  const third = reading(view([piece(ratio(100, 3))], 0), null);
  expect(third.totals.map((t) => shown(t.perMinute))).toEqual(["13.3333…", "6.6666…"]);
  expect(third.totals[0]?.perMinute).toEqual(ratio(40, 3));
  expect(third.draws).toBeCloseTo(4 / 3, 9);
  const twice = reading(view([piece(ratio(100))], 6), ratio(200));
  expect(twice).toMatchObject({ draws: 8, gives: 0, slots: 2 });
  const burner = piece(ratio(50), { draws: null, gives: (c) => (20 * c.n) / c.d });
  expect(reading(view([burner], 0), null)).toMatchObject({ gives: 10, draws: 0 });
});

test("a number typed for a thing is the clock that takes or makes exactly that many", () => {
  const v = view([piece(ratio(100))], 6);
  const [takes, makes] = reading(v, null).totals;
  expect(takes && clockFor(takes, ratio(75, 2))).toEqual(ratio(375, 4));
  expect(makes && clockFor(makes, ratio(20, 3))).toEqual(ratio(100, 3));
  expect(reading(v, ratio(100, 3)).totals[1]?.perMinute).toEqual(ratio(20, 3));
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

test("whether a clock may be set is the yard's to say, in its words, with the slots it would use", () => {
  const v = view([piece(ratio(100))], 1, { under: true });
  expect(judge(v, ratio(99))).toEqual({ ok: false, why: "under is locked", needs: 0 });
  expect(judge(v, ratio(150))).toEqual({ ok: true, clock: { n: 3, d: 2 } });
  expect(judge(v, ratio(1501, 10))).toEqual({ ok: false, why: "too few slots", needs: 2 });
  // What the rules do not keep has no words of theirs.
  expect(judge(v, ratio(2501, 10))).toEqual({ ok: false, why: null, needs: 0 });
  expect(judge(v, ratio(1, 2))).toEqual({ ok: false, why: null, needs: 0 });
});

test("the slider reaches as far as the yard would set every piece at once, and as low", () => {
  expect([0, 1, 2, 6].map((free) => reach(view([piece(ratio(100))], free)))).toEqual([100, 150, 200, 250]);
  const five = [1, 2, 3, 4, 5].map(() => piece(ratio(100)));
  expect([0, 4, 5, 6].map((free) => reach(view(five, free)))).toEqual([100, 100, 150, 150]);
  expect(judge(view(five, 6), ratio(200))).toEqual({ ok: false, why: "too few slots", needs: 10 });
  // The slots a piece uses already count toward what it may be set to.
  expect(reach(view([piece(ratio(200))], 0))).toBe(200);
  expect(reach(view(five, 6, { above: true }))).toBe(100);
  expect(floor(view(five, 0))).toBe(1);
  expect(floor(view(five, 0, { under: true }))).toBe(100);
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
  // A scale that ends at 100 (a Factory's): its end is 100, its middle 50, and no hold past it.
  expect([pointed(1, hold, 100), pointed(0.5, hold, 100), pointed(0.73, hold, 100)]).toEqual([100, 50, 73]);
  expect(pointed(9, hold)).toBe(250);
});

test("a step from between two whole percents goes to the next whole one that way", () => {
  expect(stepped(ratio(100, 3), 1)).toBe(34);
  expect(stepped(ratio(100, 3), -1)).toBe(33);
  expect(stepped(ratio(100), 10)).toBe(110);
  expect(stepped(ratio(100), -10)).toBe(90);
});

test("Match sets each piece that waited to what it did and leaves the rest; with none to set it says which reason is nearest", () => {
  const waited = piece(ratio(100), { match: { is: "to", clock: ratio(80) } });
  const steady = piece(ratio(150), { match: { is: "even" } });
  // One already at what it did is left as it is, as one that never waited is.
  const there = piece(ratio(200, 3), { match: { is: "to", clock: ratio(200, 3) } });
  expect(matching(view([waited, steady, there], 6))).toEqual({ is: "to", clocks: [{ n: 4, d: 5 }, null, null] });
  expect(matching(view([steady, there], 6))).toEqual({ is: "even" });
  expect(matching(view([steady, piece(ratio(100), { match: { is: "counting" } })], 6))).toEqual({ is: "counting" });
  expect(matching(view([piece(ratio(100), { match: { is: "none" } })], 6))).toEqual({ is: "none" });
  expect(matching(view([steady, piece(ratio(100), { match: { is: "none" } })], 6))).toEqual({ is: "even" });
});
