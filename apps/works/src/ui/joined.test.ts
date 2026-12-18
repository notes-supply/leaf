import { expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

import { joiningBox, markCovers, pieceBox, pieceOn } from "../big.ts";
import { asked } from "../guide/asks.ts";
import { S } from "../state.ts";
import { refAt, tileRef } from "./card.ts";
import { printOf } from "./prints.ts";

test("Show me finds the Join button and both ends of a building open the same card", () => {
  const y = F.create({ tier: 4, seed: 3 });
  S.world = y;
  const x = y.land.depot[0] - 3;
  const z = y.land.depot[1] + 2;
  for (const at of [x, x + 1]) must(y, { do: "build", kind: "mill", x: at, y: z, dir: 0 });
  const a = F.at(y, x, z);
  const b = a + 1;
  const open = { picked: b, panel: null, lists: false };
  const show = () =>
    asked(open)
      .find((question) => question.id === "joining")
      ?.answer(open).show;
  expect(show()).toEqual({ card: b, button: "Join" });
  expect(printOf(tileRef(b))).toMatchObject({ canJoin: true });
  must(y, { do: "joinMachines", x: x + 1, y: z, on: true });
  expect(refAt(x, z)).toBe(tileRef(a));
  expect(refAt(x + 1, z)).toBe(tileRef(a));
  expect(pieceOn(y, x + 1, z).i).toBe(a);
  expect(pieceBox(y, b)).toEqual({ x, y: z, w: 2, h: 1 });
  expect(markCovers(y, [b]).all).toEqual([a, b]);
  expect(printOf(tileRef(b))).toMatchObject({ x, y: z, joined: { w: 2, h: 1 } });
  expect(show()).toEqual({ card: a, button: "Split" });
  must(y, { do: "joinMachines", x, y: z, on: false });
  expect(refAt(x + 1, z)).toBe(tileRef(b));
});

test("A 3×2 building keeps its card beside the whole rectangle and quotes every eligible grade and refund", () => {
  const y = F.create({ tier: 4, seed: 3 });
  S.world = y;
  const x = y.land.depot[0] - 3;
  const z = y.land.depot[1] + 2;
  const top = F.highest(y.open, F.MILL);
  expect(top).toBeGreaterThan(1);
  let cost = 0;
  let refund = 0;
  for (const dx of [0, 1, 2])
    for (const dz of [0, 1]) {
      const grade = dx === 0 ? top : 1;
      must(y, { do: "build", kind: "mill", x: x + dx, y: z + dz, dir: 0, grade });
      const i = F.at(y, x + dx, z + dz);
      cost += F.cardRaise(y, i)?.price ?? 0;
      refund += F.refundAt(y, i);
    }
  const b = F.at(y, x + 1, z);
  const box = { x, y: z, w: 3, h: 2 };
  expect(joiningBox(y, b)).toEqual(box);
  must(y, { do: "joinMachines", x: x + 1, y: z, on: true });
  expect(joiningBox(y, b)).toEqual(box);
  expect(printOf(tileRef(b))).toMatchObject({ raise: { cost }, refund, free: false, joined: { w: 3, h: 2 } });
  must(y, { do: "joinMachines", x, y: z, on: false });
  expect(joiningBox(y, b)).toEqual(box);
  expect(printOf(tileRef(b))).toMatchObject({ canJoin: true, raise: { cost: cost / 4 } });
});
