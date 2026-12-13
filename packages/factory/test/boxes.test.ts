/**
 * Boxes (`boxes.ts`, `kinds/box.ts`): a design done in one piece. Over any whole window it takes and
 * gives exactly what its design measured, as its block does, evenly and never ahead; short of a thing it
 * stops and loses nothing; its clock slows it, never speeds it, and its draw follows the clock's curve;
 * it costs its design's pieces and gives them back taken away; it reads back as it was.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { benchBlock, benchDesign, designYard, put } from "./designed.ts";
import { must } from "./yards.ts";

const counted = (c: F.Counts): Record<string, number> => F.tally(c);
const HOUR = 36_000;

/** A yard with the bench block kept as design 1 and a box of it on (36, 15) facing east, in the depot's power, bought from the purse. */
function boxed(): { y: F.Yard; d: F.Design; i: number } {
  const y = designYard();
  expect(F.saveDesign(y, benchBlock(y))).toBeNull();
  const d = y.designs[0];
  if (!d) throw new Error("no design");
  must(y, { do: "build", kind: "box", x: 36, y: 15, dir: 0, design: d.id });
  return { y, d, i: F.at(y, 36, 15) };
}

describe("a box", () => {
  test("does over an hour exactly what its block does: the bench's 1,800 gears from 1,800 ingots and 1,800 bricks", () => {
    const d = benchDesign();
    const block = F.runBlock(d, HOUR);
    const box = F.runBox(d, HOUR);
    if (typeof block === "string" || typeof box === "string") throw new Error("not run");
    expect([counted(box.ins), counted(box.outs)]).toEqual([counted(block.ins), counted(block.outs)]);
    expect(counted(box.outs)).toEqual({ gear: 1800 });
  });

  test("runs at its clock below 100%, never above, drawing on the clock's curve", () => {
    const d = benchDesign();
    const half = F.runBox(d, HOUR, { n: 1, d: 2 });
    if (typeof half === "string") throw new Error(half);
    expect(counted(half.outs)).toEqual({ gear: 900 });
    // Below 50% it earns less than a half-tick a tick, and carries it.
    const third = F.runBox(d, HOUR, { n: 1, d: 3 });
    if (typeof third === "string") throw new Error(third);
    expect(counted(third.outs)).toEqual({ gear: 600 });
    const { y, i } = boxed();
    expect(F.power(y).demand).toBe(4);
    expect(F.clocksRefusal(y, [i], { n: 3, d: 2 })).toBe("A box runs at 100% at most");
    F.setClocks(y, [i], { n: 1, d: 2 });
    expect(F.power(y).demand).toBe(F.drawAt(4 * F.POWER, { n: 1, d: 2 }) / F.POWER);
    // Placed asked for more, it runs at 100%.
    F.placeClocks(y, [[i, { n: 2, d: 1 }]]);
    expect(F.clockAt(y.holders, F.holderOf(y, i))).toBeNull();
  });

  test("gives out evenly and never ahead of its design: by each tick, what is due and no more", () => {
    const { y, i } = boxed();
    const r = F.holderOf(y, i);
    const run = y.boxes.get(i);
    // Fed by hand each tick, its front taking nothing: it holds what it made, up to a minute's.
    for (let t = 1; t <= 600; t++) {
      for (const n of [F.item("ingot"), F.item("brick")]) while (F.held(y.holders, r, n) < 5) F.put(y.holders, r, n);
      F.step(y);
      expect(run?.made[0]).toBe(Math.min(30, Math.floor((t * 360) / 7200)));
    }
  });

  test("short of a thing it takes, goes no further and loses nothing", () => {
    const { y, i } = boxed();
    const r = F.holderOf(y, i);
    const run = y.boxes.get(i);
    // Ingots enough for 10 gears and no bricks: nothing; then bricks for 10: 10 gears and no more, the rest kept.
    for (let k = 0; k < 10; k++) F.put(y.holders, r, F.item("ingot"));
    for (let t = 0; t < 2000; t++) F.step(y);
    expect(run?.made[0]).toBe(0);
    for (let k = 0; k < 12; k++) F.put(y.holders, r, F.item("brick"));
    for (let t = 0; t < 4000; t++) F.step(y);
    expect([run?.made[0], F.held(y.holders, r, F.item("ingot")), F.held(y.holders, r, F.item("brick"))]).toEqual([
      10, 0, 2,
    ]);
  });

  test("costs what its design's pieces cost and gives it back taken away, by the Undo too", () => {
    const y = designYard();
    expect(F.saveDesign(y, benchBlock(y))).toBeNull();
    const d = y.designs[0];
    if (!d) throw new Error("no design");
    const price = F.designPrice(d);
    expect(price).toBe(40 + 3 * F.price(F.BELT, 1));
    const built = F.play(y, { do: "build", kind: F.BOX, x: 25, y: 15, dir: 0, grade: 1, design: d.id, tick: y.tick });
    expect("coins" in built && built.coins.reduce((sum, c) => sum + c.amount, 0)).toBe(-price);
    const taken = F.play(y, { do: "remove", x: 25, y: 15, tick: y.tick });
    expect("coins" in taken && taken.coins.reduce((sum, c) => sum + c.amount, 0)).toBe(price);
    // A box with no design, or one its player keeps not, is no box.
    expect(F.refusal(y, F.BOX, 25, 15, Infinity, 0, {})).toBe("Choose the design the box does");
    expect(F.refusal(y, F.BOX, 25, 15, Infinity, 0, { design: 9 })).toBe("There is no such design");
  });

  test("stands only once tier 6's commission is finished, and is kept in no blueprint", () => {
    const early = designYard(6);
    expect(F.refusal(early, F.BOX, 25, 15, Infinity, 0, { design: 1 })).toBe(
      "Boxes open once tier 6's commission is finished",
    );
    const { y } = boxed();
    expect(F.saveBlueprint(y, 0, [F.at(y, 36, 15)])).toBe(F.BOX_NOT_KEPT);
  });

  test("reads back as it was, as version 32: its design, how far through its window, what it made and holds", () => {
    const { y, i } = boxed();
    const r = F.holderOf(y, i);
    for (let k = 0; k < 7; k++) F.put(y.holders, r, F.item("ingot"));
    for (let k = 0; k < 7; k++) F.put(y.holders, r, F.item("brick"));
    for (let t = 0; t < 90; t++) F.step(y);
    const text = F.encode(y);
    expect(JSON.parse(text).v).toBe(F.BOXES);
    const back = F.decode(text, y.land);
    expect(back && [F.check(back), F.encode(back), back.boxes.get(i)?.made[0]]).toEqual([
      F.check(y),
      text,
      y.boxes.get(i)?.made[0],
    ]);
    for (let t = 0; t < 900; t++) {
      F.step(y);
      if (back) F.step(back);
    }
    expect(back && F.check(back)).toBe(F.check(y));
  });

  test("keeps its design while it stands: the design is not forgotten, and the box swaps to another, paying the difference", () => {
    const { y, d } = boxed();
    expect(F.forgetDesign(y, d.id)).toBe("A box of it stands: take them up or swap them to another design first");
    // A second design: the bench block with a belt more, so it costs a belt more.
    const tiles = benchBlock(y, 10, 15);
    put(y, "belt", 8, 14, 1);
    expect(F.saveDesign(y, [...tiles, F.at(y, 8, 14)])).toBe(
      "A piece just outside it meets it at more than one tile: take it in, or leave it out",
    );
    expect(F.saveDesign(y, benchBlock(y, 10, 20))).toBeNull();
    const other = y.designs[1];
    if (!other) throw new Error("no second design");
    const swapped = F.play(y, { do: "swapBox", x: 36, y: 15, design: other.id, tick: y.tick });
    expect("coins" in swapped && swapped.coins.reduce((sum, c) => sum + c.amount, 0)).toBe(0);
    expect(y.boxes.get(F.at(y, 36, 15))?.design).toBe(other.id);
    expect(F.forgetDesign(y, d.id)).toBeNull();
    expect(F.play(y, { do: "swapBox", x: 36, y: 15, design: other.id, tick: y.tick })).toMatchObject({
      refused: "cannot_swap_box",
    });
  });

  test("is copied with its design, at its design's price", () => {
    const { y, d } = boxed();
    const pieces = F.copyOf(y, [F.at(y, 36, 15)], 0, 30, 15);
    expect(pieces?.map((p) => p.design)).toEqual([d.id]);
    expect(pieces && F.priceOf(y, pieces)).toBe(F.designPrice(d));
    must(y, { do: "copy", tiles: [F.at(y, 36, 15)], turns: 0, x: 30, y: 15 });
    expect(y.boxes.get(F.at(y, 31, 16))?.design).toBe(d.id);
  });
});
