/**
 * Designs (`designs.ts`): a block kept as one, lifted out with a crate that never runs out on each line
 * that came in and an emptied crate on each that went out, run two minutes and measured over the next
 * twelve. What it measures is exact and its pieces' alone; what it may hold, how large it may be and
 * how many kinds it takes and gives are its member's finished commissions'; a kept one reads back as
 * it was, and is measured again under rules other than its own.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { benchBlock, benchDesign, designYard, put, tell } from "./designed.ts";
import { learn } from "./goals.ts";

const counted = (c: F.Counts): Record<string, number> => F.tally(c);
/** The things a goal's unlocks open the recipes of. */
const opens = (g: F.Goal): F.Item[] => (F.GOALS[g]?.unlocks.recipes ?? []).map((name) => F.item(name));

describe("a design", () => {
  test("is measured exactly: a bench making gears takes 360 ingots and 360 bricks in 12 minutes and gives 360 gears", () => {
    const d = benchDesign();
    expect([d.id, d.w, d.h, d.pieces.length, d.edges.length]).toEqual([1, 3, 2, 4, 3]);
    expect([counted(d.made.ins), counted(d.made.outs), d.made.draw]).toEqual([
      { brick: 360, ingot: 360 },
      { gear: 360 },
      4 * F.POWER,
    ]);
    // Two lines come in, from the west and the north; one goes out east, as they crossed it.
    expect(d.edges).toEqual([
      { x: -1, y: 1, dir: 0, feeds: true },
      { x: 1, y: -1, dir: 1, feeds: true },
      { x: 3, y: 1, dir: 0, feeds: false },
    ]);
    // What a box of it costs: its pieces' prices, every one.
    expect(F.designPrice(d)).toBe(d.pieces.reduce((sum, p) => sum + F.price(p.kind, F.gradeOf(p.kind, p.grade)), 0));
    expect(F.designReading(d)).toEqual({
      draw: 4,
      ins: [
        { item: F.item("ingot"), a: 30 },
        { item: F.item("brick"), a: 30 },
      ].toSorted((a, b) => a.item - b.item),
      outs: [{ item: F.item("gear"), a: 30 }],
    });
  });

  test("measures the same wherever it stood and whoever kept it: its pieces and the rules alone", () => {
    const y = designYard(7);
    expect(F.saveDesign(y, benchBlock(y, 30, 20))).toBeNull();
    const other = benchDesign();
    expect(y.designs[0] && [y.designs[0].made, y.designs[0].pieces]).toEqual([other.made, other.pieces]);
  });

  test("runs at its machines' clocks: a bench at half its pace makes half", () => {
    const y = designYard();
    const tiles = benchBlock(y);
    F.setClocks(y, [F.at(y, 10, 5)], { n: 1, d: 2 });
    expect(F.saveDesign(y, tiles)).toBeNull();
    const d = y.designs[0];
    expect(d && [counted(d.made.outs), d.pieces.find((p) => p.clock)?.clock]).toEqual([{ gear: 180 }, { n: 1, d: 2 }]);
    expect(d && d.made.draw).toBeLessThan(4 * F.POWER);
  });

  test("is refused before tier 6's commission, and refused what its member's commissions do not open", () => {
    const early = designYard(6);
    expect(F.saveDesign(early, benchBlock(early))).toBe("Designs open once tier 6's commission is finished");
    const y = designYard(7);
    expect(F.saveDesign(y, [])).toBe("There is nothing here to save");
    // 16 by 12 at tier 7, either way about: 17 belts in a row are one too many.
    for (let x = 2; x <= 18; x++) put(y, "belt", x, 24, 0);
    const row = (n: number) => Array.from({ length: n }, (_, k) => F.at(y, 2 + k, 24));
    expect(F.saveDesign(y, row(17))).toBe("A design is at most 16 by 12 tiles: this is 17 by 1");
    expect(F.saveDesign(y, row(16))).toBe("Nothing came out of it in 12 minutes of running");
    for (let z = 10; z <= 25; z++) put(y, "belt", 40, z, 1);
    expect(
      F.saveDesign(
        y,
        Array.from({ length: 16 }, (_, k) => F.at(y, 40, 10 + k)),
      ),
    ).toBe("Nothing came out of it in 12 minutes of running");
  });

  test("holds only what takes things in, gives them out and draws power, and names what it may not hold", () => {
    const y = designYard();
    const tiles = benchBlock(y);
    put(y, "crate", 10, 6, 0);
    expect(F.saveDesign(y, [...tiles, F.at(y, 10, 6)])).toBe("A design cannot hold a Crate");
    put(y, "boiler", 11, 6, 0);
    expect(F.saveDesign(y, [...tiles, F.at(y, 11, 6)])).toBe("A design cannot hold a Boiler");
    put(y, "bench", 12, 6, 0);
    expect(F.saveDesign(y, [...tiles, F.at(y, 12, 6)])).toBe("Tell the Bench what to make first");
  });

  test("makes only what tiers whose commissions are finished make", () => {
    const y = designYard(7);
    // A thing an assembler makes that research of tier 7 opens, the research known.
    const g = F.ALL_GOALS.find(
      (o) => F.GOALS[o]?.tier === 7 && opens(o).some((n) => F.makesThing(F.kind("assembler"), n)),
    );
    const late = g === undefined ? undefined : opens(g).find((n) => F.makesThing(F.kind("assembler"), n));
    if (g === undefined || late === undefined) throw new Error("no thing of tier 7 for an assembler");
    learn(y, g);
    const later = designYard(9);
    for (const yard of [y, later]) {
      put(yard, "assembler", 20, 10, 0);
      tell(yard, 20, 10, F.itemName(late));
    }
    expect(F.saveDesign(y, [F.at(y, 20, 10)])).toBe(
      `${F.ITEM_INFO[late]?.name} is of tier 7: a design makes only what tiers up to 6 make`,
    );
    // Tier 7's commission finished, it may: and an assembler fed nothing makes nothing.
    expect(F.saveDesign(later, [F.at(later, 20, 10)])).toBe("Nothing came out of it in 12 minutes of running");
  });

  test("takes in and gives out no more kinds of things than its member's commissions open", () => {
    const y = designYard(7);
    // Gears from ingots and bricks, and shells from pots and glass: four kinds in, at most three at tier 7.
    const gears = benchBlock(y, 10, 5);
    const shells = benchBlock(y, 10, 12);
    F.setRecipe(y, 10, 12, F.item("shell"));
    expect(F.saveDesign(y, [...gears, ...shells])).toBe(
      "It would take in 4 kinds of things: a design takes in at most 3",
    );
    // Gears and frames: three kinds in, but two out, and at most one at tier 7; at tier 8, two.
    F.setRecipe(y, 10, 12, F.item("frame"));
    expect(F.saveDesign(y, [...gears, ...shells])).toBe("It gives out 2 kinds of things: a design gives out at most 1");
    const later = designYard(8);
    const both = [...benchBlock(later, 10, 5), ...benchBlock(later, 10, 12)];
    F.setRecipe(later, 10, 12, F.item("frame"));
    expect(F.saveDesign(later, both)).toBeNull();
    expect(later.designs[0] && counted(later.designs[0].made.outs)).toEqual({ frame: 360, gear: 360 });
  });

  test("is refused where a piece just outside it both takes from it and feeds it", () => {
    const y = designYard();
    put(y, "belt", 5, 5, 0);
    put(y, "belt", 6, 5, 1);
    put(y, "belt", 6, 6, 1);
    expect(F.saveDesign(y, [F.at(y, 5, 5), F.at(y, 6, 6)])).toBe(
      "A piece just outside it meets it at more than one tile: take it in, or leave it out",
    );
  });

  test("is kept by number, at most 16, and forgotten by number; no number is given twice", () => {
    const y = designYard();
    const tiles = benchBlock(y);
    for (let k = 0; k < F.DESIGNS_MOST; k++) expect(F.saveDesign(y, tiles)).toBeNull();
    expect(F.saveDesign(y, tiles)).toBe("You keep 16 designs, the most there may be: forget one first");
    const tick = y.tick;
    expect(F.play(y, { do: "forgetDesign", design: 3, tick })).not.toHaveProperty("refused");
    expect(F.play(y, { do: "forgetDesign", design: 3, tick })).toMatchObject({ refused: "no_design" });
    expect(F.play(y, { do: "saveDesign", tiles, tick })).not.toHaveProperty("refused");
    expect([y.designs.length, y.designsMade, y.designs.map((d) => d.id).includes(3), y.designs.at(-1)?.id]).toEqual([
      16,
      17,
      false,
      17,
    ]);
    // Neither moves a tile, so Undo's history is as it was; nor a Coin.
    expect(y.history).toEqual([]);
  });
});

describe("a kept design", () => {
  test("reads back as it was, as version 31, and a player with none keeps their version", () => {
    const y = designYard();
    const plain = F.encode(y);
    expect(JSON.parse(plain).v).not.toBe(F.DESIGNS);
    expect(F.saveDesign(y, benchBlock(y))).toBeNull();
    const text = F.encode(y);
    expect(JSON.parse(text).v).toBe(F.DESIGNS);
    const back = F.decode(text, y.land);
    expect(back && [back.designs, back.designsMade, F.check(back), F.encode(back)]).toEqual([
      y.designs,
      1,
      F.check(y),
      text,
    ]);
    // Forgotten, the player still keeps the count: a later design takes the next number.
    F.forgetDesign(y, 1);
    const kept = JSON.parse(F.encode(y));
    expect([kept.v, kept.designs, kept.designsMade]).toEqual([F.DESIGNS, [], 1]);
  });

  test("keeps its splitters' shares and its machines' clocks", () => {
    const y = designYard();
    const tiles = benchBlock(y);
    F.setClocks(y, [F.at(y, 10, 5)], { n: 3, d: 4 });
    put(y, "splitter", 11, 5, 0);
    expect(F.setSharesAt(y, 11, 5, F.packShares([2, 1, 0], true))).toBeNull();
    expect(F.saveDesign(y, tiles)).toBeNull();
    const back = F.decode(F.encode(y), y.land);
    const d = back?.designs[0];
    expect(d && [d.pieces.find((p) => p.clock)?.clock, d.pieces.find((p) => p.shares)?.shares]).toEqual([
      { n: 3, d: 4 },
      F.packShares([2, 1, 0], true),
    ]);
  });

  test("is measured again under other rules: never thrown away, and what it does is these rules'", () => {
    const y = designYard();
    expect(F.saveDesign(y, benchBlock(y))).toBeNull();
    const kept = JSON.parse(F.encode(y));
    // Kept under other rules, with counts these would not give.
    for (const d of kept.designs) Object.assign(d, { stamp: "older", out: { gear: 999 } });
    const older = kept;
    const back = F.decode(JSON.stringify(older), y.land);
    expect([back?.designs[0]?.made, back?.designs.length]).toEqual([y.designs[0]?.made, 1]);
  });
});
