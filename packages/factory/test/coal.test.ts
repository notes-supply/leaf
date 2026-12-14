/**
 * Coal burns (13-12, the lead): a boiler takes coal as it takes deadfall, from any side, up to `FUEL` of each, and burns
 * one for `COAL_BURN` ticks, sixty times a piece of deadfall, at the boiler's own power. Holding both, it burns the
 * deadfall first.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

const COAL = F.item("coal");
const DEADFALL = F.item("deadfall");

/** A yard on 30 by 9 tiles, the depot's middle at (4, 4), and a boiler at (6, 1) where power reaches. */
function boilerYard(): { readonly y: F.Yard; readonly row: number } {
  const y = F.create({ land: bareLand(30, 9, [], [4, 4]), tier: 4, seed: 3 });
  must(y, { do: "build", kind: "boiler", x: 6, y: 1, dir: 0 });
  return { y, row: F.holderOf(y, F.at(y, 6, 1)) };
}
const run = (y: F.Yard, ticks: number): void => {
  for (let k = 0; k < ticks; k++) F.step(y);
};
/** The power the boiler adds to what the depot gives. */
const boiling = (y: F.Yard): number => F.power(y).supply - y.open.depot;

describe("coal", () => {
  test("burns in a boiler: one coal gives the boiler's 30 power for 240 ticks, then it is cold", () => {
    const { y, row } = boilerYard();
    F.put(y.holders, row, COAL);
    run(y, 2);
    expect([boiling(y), F.held(y.holders, row, COAL)]).toEqual([30, 0]);
    run(y, F.COAL_BURN - 4);
    expect(boiling(y)).toBe(30);
    run(y, 4);
    expect(boiling(y)).toBe(0);
  });

  test("a boiler holding deadfall and coal burns the deadfall first, then the coal", () => {
    const { y, row } = boilerYard();
    F.put(y.holders, row, COAL);
    F.put(y.holders, row, DEADFALL);
    run(y, 2);
    expect([F.held(y.holders, row, DEADFALL), F.held(y.holders, row, COAL)]).toEqual([0, 1]);
    // On deadfall, its first fuel, it notes nothing, as before it took coal; on coal it notes coal.
    expect([y.holders.making[row], F.fuelAt(y, F.at(y, 6, 1))?.fuel]).toEqual([F.NONE, DEADFALL]);
    run(y, F.TICKS.burn);
    expect([F.held(y.holders, row, COAL), boiling(y)]).toEqual([0, 30]);
    expect([y.holders.making[row], F.fuelAt(y, F.at(y, 6, 1))?.fuel]).toEqual([COAL, COAL]);
  });

  test("a boiler takes coal handed to it, up to 8, as it takes deadfall", () => {
    const { y, row } = boilerYard();
    must(y, { do: "build", kind: "crate", x: 5, y: 1, dir: 0 });
    const crate = F.holderOf(y, F.at(y, 5, 1));
    for (let k = 0; k < 20; k++) F.put(y.holders, crate, COAL);
    run(y, 40);
    // One burning and eight held.
    expect([F.held(y.holders, row, COAL), boiling(y)]).toEqual([F.FUEL, 30]);
  });
});
