/**
 * The clock on the page's cards: no card has a Clock section, and no line a Clock button, until the
 * yard may set clocks; and a piece with a clock says its own power and pace, the rules' at that clock,
 * where its card said its kind's.
 */
import { expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";

import { AT, clocking, clockYard } from "../../test/clock-yard.ts";
import { useFakeLeaf } from "../../test/fake-leaf.ts";
import { boiler } from "../kinds/boiler.ts";
import { makesA } from "../kinds/machine.ts";
import { study } from "../kinds/study.ts";
import { S } from "../state.ts";
import { markedClocks } from "./clocks.ts";
import { printOf } from "./prints.ts";
import { clockRef, itemRef, tileRef } from "./refs.ts";

useFakeLeaf();

const [MILL, STUDY] = [F.kind("mill"), F.kind("study")];

function standing(i: number): Extract<NonNullable<ReturnType<typeof printOf>>, { card: "standing" }> {
  const p = printOf(tileRef(i));
  if (p?.card !== "standing") throw new Error("no standing card");
  return p;
}

test("no card has a Clock section until the yard may set clocks, and then a piece with a clock has", () => {
  S.world = clockYard();
  const [mill, belt] = [F.at(S.world, ...AT.mill), F.at(S.world, 7, 6)];
  expect(standing(mill)).toMatchObject({ clock: null, clocked: null, machine: { clock: 1 } });
  expect(printOf(clockRef("marked"))).toBeNull();
  expect(printOf(clockRef(mill))).toBeNull();
  expect(markedClocks()).toBe(false);
  clocking(S.world, {});
  expect(standing(mill).clock).toEqual({ ref: clockRef(mill), says: "100%" });
  expect(printOf(clockRef(mill))).toMatchObject({ card: "clock", of: { kind: MILL } });
  expect(standing(belt).clock).toBeNull();
  expect(printOf(clockRef(belt))).toBeNull();
  F.setClocks(S.world, [mill], { n: 1, d: 3 });
  expect(standing(mill).clock?.says).toBe("33.3333…%");
});

test("a piece with a clock says the rules' draw at it, and its kind's pace at its share", () => {
  S.world = clockYard();
  clocking(S.world, {});
  const mill = F.at(S.world, ...AT.mill);
  F.setClocks(S.world, [mill], { n: 3, d: 2 });
  const p = standing(mill);
  expect(p.clocked).toEqual({ draws: F.drawOf(S.world, mill) / F.POWER, gives: null });
  expect(p.machine.clock).toBe(1.5);
  // The numbers a kind's card works out by grade are a standing piece's at its clock; with none, as they were.
  expect(makesA(MILL, 1, 1.5).value).toBe("75 /min");
  expect(makesA(MILL, 1)).toEqual(makesA(MILL, 1, 1));
  expect(study.pace?.(STUDY, 1, 0.5)?.value).toBe(
    study.pace?.(STUDY, 1)?.value.replace(/^\d+/, (n) => String(Number(n) / 2)),
  );
});

test("the Boiler lists each fuel at its own rate, in burn order, at the clock on the piece", () => {
  S.world = clockYard();
  clocking(S.world, {});
  const i = F.at(S.world, ...AT.boiler);
  const fuels = () => boiler.rows?.(standing(i).machine)[0]?.things;
  expect(fuels()).toEqual([
    { ref: itemRef(F.item("deadfall")), note: "30 /min" },
    { ref: itemRef(F.item("coal")), note: "2.5 /min" },
  ]);
  F.setClocks(S.world, [i], { n: 1, d: 2 });
  expect(fuels()?.map((f) => f.note)).toEqual(["15 /min", "1.3 /min"]);
});

test("a standing Boiler counts the fuel still burning even when the next piece is coal", () => {
  const y = clockYard();
  S.world = y;
  const i = F.at(y, ...AT.boiler);
  const h = F.holderOf(y, i);
  F.remove(y, AT.boiler[0] - 1, AT.boiler[1]); // Cut the steady supply of deadfall.
  const fire = () => boiler.standing?.rows?.(standing(i))[0]?.things.find((f) => f.lit);
  F.put(y.holders, h, F.item("deadfall"));
  F.put(y.holders, h, F.item("coal"));
  F.stepTo(y, 2);
  expect(fire()).toMatchObject({ ref: itemRef(F.item("deadfall")), note: "30 /min" });
  F.stepTo(y, F.TICKS.burn + 2);
  expect(fire()).toMatchObject({ ref: itemRef(F.item("coal")), note: "2.5 /min" });
});
