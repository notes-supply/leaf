/**
 * Blueprints, plans and codes carrying boxes (`designs.ts`): a blueprint keeps each box's design by its
 * number and mark, reads back as version 33, and sets the box down doing its player's design of that mark;
 * a code carries the same (`BOXED_PREFIX`), and set down by a player who keeps no design of that mark, is
 * refused naming the design's number.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { benchBlock, designYard } from "./designed.ts";
import { must } from "./yards.ts";

/** A yard with the bench block kept as design 1, a box of it on (36, 15) facing east, and a belt beside it. */
function boxed(): { y: F.Yard; d: F.Design } {
  const y = designYard();
  expect(F.saveDesign(y, benchBlock(y))).toBeNull();
  const d = y.designs[0];
  if (!d) throw new Error("no design");
  must(y, { do: "build", kind: "box", x: 36, y: 15, dir: 0, design: d.id });
  must(y, { do: "build", kind: "belt", x: 38, y: 15, dir: 0 });
  return { y, d };
}

describe("a blueprint", () => {
  test("keeps a box's design, reads back so, and sets the box down doing it, at its design's price", () => {
    const { y, d } = boxed();
    must(y, { do: "saveBlueprint", slot: 1, tiles: F.within(y, 35, 14, 38, 16) });
    const print = y.blueprints[1];
    expect(print?.boxes).toEqual([{ x: 1, y: 1, design: d.id, mark: F.designMark(d) }]);
    const text = F.encode(y);
    expect(JSON.parse(text).v).toBe(F.PRINT_BOXES);
    const back = F.decode(text, y.land);
    expect(back && [back.blueprints[1]?.boxes, F.check(back)]).toEqual([print?.boxes, F.check(y)]);
    // Set down elsewhere, turned: the box does the design, and costs its pieces and a belt (one to hand, if there is).
    const belt = F.costOf(y, F.BELT);
    const placed = F.play(y, { do: "placeBlueprint", slot: 1, turns: 1, x: 30, y: 5, tick: y.tick });
    expect("coins" in placed && placed.coins.reduce((sum, c) => sum + c.amount, 0)).toBe(-(F.designPrice(d) + belt));
    const standing = [...y.boxes.entries()].filter(([i]) => i !== F.at(y, 36, 15));
    expect(standing.map(([, run]) => run.design)).toEqual([d.id]);
  });

  test("set down by a player who keeps no design of its box's mark is refused, naming the design", () => {
    const { y } = boxed();
    must(y, { do: "saveBlueprint", slot: 1, tiles: F.within(y, 35, 14, 37, 16) });
    const code = y.blueprints[1] && F.blueprintCode(y.blueprints[1]);
    if (!code) throw new Error("no code");
    expect(code.startsWith(F.BOXED_PREFIX)).toBe(true);
    expect(F.codePrint(code)?.boxes).toEqual([...(y.blueprints[1]?.boxes ?? [])]);
    // Another player, with no design: the code keeps, and setting it down is refused by the design's number.
    const other = designYard();
    must(other, { do: "pasteBlueprint", slot: 0, code });
    expect(F.play(other, { do: "placeBlueprint", slot: 0, turns: 0, x: 30, y: 5, tick: other.tick })).toMatchObject({
      refused: "cannot_place_blueprint",
      why: "A box in it does a design you do not keep (design 1)",
    });
    // Once they keep the same design, under another number, the box does theirs.
    for (let k = 0; k < 2; k++) expect(F.saveDesign(other, benchBlock(other, 10, 20 - 5 * k))).toBeNull();
    must(other, { do: "forgetDesign", design: 1 });
    must(other, { do: "placeBlueprint", slot: 0, turns: 0, x: 30, y: 5 });
    expect([...other.boxes.values()].map((run) => run.design)).toEqual([2]);
  });

  test("a plan of the whole yard keeps its boxes and puts them back", () => {
    const { y, d } = boxed();
    must(y, { do: "saveYard", slot: 2 });
    expect(y.blueprints[2]?.boxes?.map((b) => b.design)).toEqual([d.id]);
    must(y, { do: "remove", x: 36, y: 15 });
    expect(y.boxes.size).toBe(0);
    must(y, { do: "placeBlueprint", slot: 2, turns: 0, x: 0, y: 0 });
    expect(y.boxes.get(F.at(y, 36, 15))?.design).toBe(d.id);
  });
});
