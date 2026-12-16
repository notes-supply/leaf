/**
 * A yard's clocks as the section shows them, against the rules themselves on a small yard of their
 * building (`test/clock-yard.ts`): what a piece takes and makes a minute, what it draws and gives at
 * every clock, the slots, and the rules' own refusals. No yard may set a clock until a goal unlocks
 * it; here the test says it may.
 */
import { expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { designYard, gearMill } from "@sequoia-leaf/factory/test/designed.ts";

import { AT, clocking, clockYard } from "../../test/clock-yard.ts";
import { factoryYard, STANDS } from "../../test/factory-yard.ts";
import { itemRef, nodeRef } from "../ui/refs.ts";
import { asRules, type ClockView, reading } from "./clock.ts";
import type { Counted } from "./counted.ts";
import { type Ratio, ratio, shown } from "./ratio.ts";
import { clockShare, clockView, fraction, mayClock } from "./view.ts";

const tile = (y: F.Yard, [x, z]: readonly [number, number]): number => F.at(y, x, z);
const never = (): Counted => ({ worked: null, match: { is: "counting" } });
/** The view of the pieces on some tiles, which the yard is to have. */
function viewOf(y: F.Yard, tiles: readonly number[]): ClockView {
  const v = clockView(y, tiles, never, null);
  if (!v) throw new Error("no clocks to show");
  return v;
}
/** Sets a clock by the rules' own command, in percent. */
function setTo(y: F.Yard, tiles: readonly number[], percent: Ratio): void {
  const c = asRules(percent);
  if (!c) throw new Error("not a clock");
  F.setClocks(y, tiles, c);
}

test("a shared clock stops at 100% as soon as the selection includes a Factory", () => {
  const { y, block } = factoryYard();
  y.open = { ...y.open, overclock: true, slots: 5 };
  expect(viewOf(y, block).above.open).toBe(true);
  const group = viewOf(y, [...block, tile(y, STANDS.coils) + 1]);
  expect([group.above.open, group.under.open, group.most]).toEqual([false, true, 100]);
});

test("a Factory clock previews the same power and rates as the installed floor", () => {
  const y = designYard();
  const f = gearMill(y);
  y.open = { ...y.open, underclock: true, overclock: true, slots: 5 };
  const tiles = [f.tile];
  const v = viewOf(y, tiles);
  expect(v.most).toBe(100);
  const half = reading(v, ratio(50));
  expect(half.draws).toBe(F.factoryRates(f).plannedDraw / 2);
  setTo(y, tiles, ratio(50));
  const actual = F.factoryRates(f);
  expect(half.draws).toBe(actual.draw);
  expect(half.totals).toHaveLength(3);
  for (const row of [...actual.input, ...actual.output]) {
    const read = half.totals.find((t) => t.ref === itemRef(row.item));
    expect(read && shown(read.perMinute)).toBe(String(row.plan / 60));
  }
});

test("a yard that may set no clock has no clocks to show", () => {
  const y = clockYard();
  expect(mayClock(y)).toBe(false);
  expect(clockView(y, [tile(y, AT.mill)], never, null)).toBeNull();
  clocking(y, {});
  expect(clockView(y, [tile(y, AT.mill)], never, null)?.pieces.length).toBe(1);
  // A belt has no clock.
  expect(clockView(y, [F.at(y, 7, 6)], never, null)).toBeNull();
});

test("a piece's things a minute are the rules' at 100%, by what its card calls them", () => {
  const y = clockYard();
  clocking(y, {});
  const said = (at: readonly [number, number]): string[] =>
    viewOf(y, [tile(y, at)]).pieces.flatMap((p) => p.rates.map((r) => `${r.label} ${r.ref} ${shown(r.perMinute)}`));
  expect(said(AT.mill)).toEqual([`Takes ${itemRef(F.item("deadfall"))} 50`, `Makes ${itemRef(F.item("plank"))} 50`]);
  expect(said(AT.gatherer)).toEqual([`Gathers ${itemRef(F.item("deadfall"))} 40`]);
  expect(said(AT.boiler)).toEqual([`Burns ${itemRef(F.item("deadfall"))} 30`]);
  expect(said(AT.workshop)).toEqual([
    `Takes ${itemRef(F.item("ingot"))} 20`,
    `Takes ${itemRef(F.item("glass"))} 40`,
    `Takes ${itemRef(F.item("oil"))} 20`,
    `Makes ${itemRef(F.item("lantern"))} 20`,
  ]);
});

test("what a piece draws is the rules' number at every clock, set or only asked about", () => {
  const y = clockYard();
  clocking(y, { slots: 9 });
  const i = tile(y, AT.mill);
  const percents = [
    ...Array.from({ length: 250 }, (_, k) => ratio(k + 1)),
    ratio(100, 3),
    ratio(75, 2),
    ratio(4000, 3),
  ];
  for (const percent of percents.filter((p) => asRules(p) !== null)) {
    const clock = asRules(percent);
    if (!clock) continue;
    // Asked about, before it is set: what the section shows while it is dragged.
    const asked = viewOf(y, [i]).pieces[0]?.draws?.(clock);
    setTo(y, [i], percent);
    expect(asked).toBe(F.drawOf(y, i) / F.POWER);
    expect(reading(viewOf(y, [i]), null).draws).toBe(F.drawOf(y, i) / F.POWER);
    expect(reading(viewOf(y, [i]), null).draws).toBe(F.machineRate(y, i).draw);
  }
});

test("a burner gives the rules' power at its clock, and a piece's rate is the rules' at it", () => {
  const y = clockYard();
  clocking(y, { slots: 9 });
  const [boiler, mill] = [tile(y, AT.boiler), tile(y, AT.mill)];
  for (const percent of [ratio(50), ratio(100, 3), ratio(175), ratio(250)]) {
    setTo(y, [boiler, mill], percent);
    const c = F.clockAt(y.holders, F.holderOf(y, boiler));
    expect(reading(viewOf(y, [boiler]), null).gives).toBe(
      F.givesAt(F.BURNS[F.kind("boiler")]?.gives ?? 0, c ?? { n: 1, d: 1 }) / F.POWER,
    );
    const makes = reading(viewOf(y, [mill]), null).totals[1]?.perMinute;
    expect(makes && Number(makes.n) / Number(makes.d)).toBeCloseTo(F.machineRate(y, mill).nominal, 9);
    expect(clockShare(y, mill)).toBeCloseTo(Number(percent.n) / Number(percent.d) / 100, 12);
  }
});

test("the yard's refusals are the rules' own words, and a clock every piece has already is none", () => {
  const y = clockYard();
  clocking(y, { under: false, slots: 1 });
  const mill = tile(y, AT.mill);
  const refusal = (tiles: readonly number[], percent: Ratio): string | null => {
    const c = asRules(percent);
    return c && viewOf(y, tiles).refusal(c);
  };
  expect(refusal([mill], ratio(50))).toBe(F.locked(y.open, { underclock: true }));
  expect(refusal([mill], ratio(50))).toContain("Planks for a drawing board");
  expect(refusal([mill], ratio(150))).toBeNull();
  expect(refusal([mill], ratio(100))).toBeNull();
  expect(refusal([mill], ratio(151))).toBe("That uses 2 overclock slots. The yard has 1 free");
  const five = AT.five.map((at) => tile(y, at));
  expect(refusal(five, ratio(150))).toBe(F.clocksRefusal(y, five, { n: 3, d: 2 }));
  expect(refusal(five, ratio(150))).toBe("That uses 5 overclock slots. The yard has 1 free");
  clocking(y, { above: false, slots: 0 });
  expect(refusal([mill], ratio(101))).toContain("Overclocking");
});

test("the slots are the yard's, and what opens a locked side is named only where a goal does", () => {
  const y = clockYard();
  clocking(y, { under: false, slots: 6 });
  const five = AT.five.map((at) => tile(y, at));
  setTo(y, five.slice(0, 2), ratio(200));
  const v = viewOf(y, five);
  expect(v.slots).toEqual({ free: 2, of: 6 });
  expect(v.pieces.length).toBe(5);
  expect(v.above).toEqual({ open: true });
  // A locked side names the card of the goal that opens it.
  expect(F.clockOpenedBy("underclock")).toBe(F.goal("drawing"));
  expect(v.under).toEqual({ open: false, by: nodeRef(F.goal("drawing")) });
});

test("a clock is sent as a share of the piece's own pace, to the pieces with a clock among the tiles", () => {
  const y = clockYard();
  clocking(y, {});
  const sent: string[] = [];
  const hands = {
    set: (tiles: readonly number[], c: F.Clock) => void sent.push(`${tiles.join()} ${c.n}/${c.d}`),
    setEach: (sets: readonly (readonly [number, F.Clock])[]) =>
      void sent.push(sets.map(([i, c]) => `${i} ${c.n}/${c.d}`).join(", ")),
    refuse: () => undefined,
  };
  const [mill, belt] = [tile(y, AT.mill), F.at(y, 9, 6)];
  const c = asRules(ratio(100, 3));
  if (c) clockView(y, [belt, mill], never, hands)?.set?.(c);
  expect(sent).toEqual([`${mill} 1/3`]);
});

test("pieces are each given a clock of their own as one change, by their own tiles, and refused whole in the rules' words", () => {
  const y = clockYard();
  clocking(y, { slots: 2 });
  const sent: string[] = [];
  const hands = {
    set: () => undefined,
    setEach: (sets: readonly (readonly [number, F.Clock])[]) =>
      void sent.push(sets.map(([i, c]) => `${i} ${c.n}/${c.d}`).join(", ")),
    refuse: () => undefined,
  };
  const five = AT.five.map((at) => tile(y, at));
  const v = clockView(y, five, never, hands);
  // The first and the third of the five, each its own; the rest are left as they are.
  const some = [{ n: 4, d: 5 }, null, { n: 2, d: 3 }, null, null];
  expect(v?.refusalEach(some)).toBeNull();
  v?.setEach?.(some);
  expect(sent).toEqual([`${five[0]} 4/5, ${five[2]} 2/3`]);
  // Three slots asked of two, in the rules' words; and with a side of 100% locked, that first.
  const over = [{ n: 2, d: 1 }, { n: 3, d: 2 }, null, null, null];
  expect(v?.refusalEach(over)).toBe("That uses 3 overclock slots. The yard has 2 free");
  clocking(y, { under: false, slots: 2 });
  expect(clockView(y, five, never, hands)?.refusalEach(some)).toContain("Planks for a drawing board");
});

test("every rate the rules give is read back as the very fraction it is", () => {
  for (const k of F.ALL_KINDS)
    for (const r of F.MADE_BY[k] ?? [])
      for (const grade of [1, 2, 3]) {
        const x = F.makes(k, grade, r);
        const f = fraction(x);
        expect(Number(f.n) / Number(f.d)).toBe(x);
        expect(f.d < 1000n).toBe(true);
      }
  expect(fraction(20 / 3)).toEqual(ratio(20, 3));
  expect(fraction(0)).toEqual(ratio(0));
  expect(fraction(37.5)).toEqual(ratio(75, 2));
});

test("a gatherer on a seam: its loads a minute, and inside them what they hold a minute", () => {
  const y = clockYard();
  clocking(y, {});
  const g = tile(y, AT.gatherer);
  const rich = new Uint8Array(y.land.w * y.land.h).fill(1);
  rich[g] = 20;
  Object.assign(y, { land: { ...y.land, rich } });
  F.changed(y);
  const load = F.seamLoad(F.item("deadfall"), 20);
  if (load === null) throw new Error("no load of 20 deadfall");
  const said = viewOf(y, [g]).pieces[0]?.rates.map((r) => `${r.label} ${r.ref} ${shown(r.perMinute)}`);
  expect(said).toEqual([`Gathers ${itemRef(load)} 40`, `Inside ${itemRef(F.item("deadfall"))} 800`]);
});
