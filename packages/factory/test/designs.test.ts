/**
 * Designs (`designs.ts`): a block kept as one, lifted out with a crate that never runs out on each line
 * that came in and an emptied crate on each that went out, run two minutes and measured over the next
 * twelve. What it measures is exact and its pieces' alone; what it may hold, how large it may be and
 * how many kinds it takes and gives are its member's finished commissions'; a kept one reads back as
 * it was, and is measured again under rules other than its own.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { answerAsks, benchBlock, benchDesign, designYard, keep, put, tell } from "./designed.ts";
import { learn } from "./goals.ts";
import { must } from "./yards.ts";

/** What a design measured in or out, over twelve minutes: its span's counts in the window's ticks. */
const counted = (m: F.Measured, c: F.Counts): Record<string, number> =>
  F.tally(c.map((v) => (v * F.DESIGN_WINDOW) / m.span));
const sum = (c: F.Counts): number => c.reduce((a, b) => a + b, 0);
/** The things a goal's unlocks open the recipes of. */
const opens = (g: F.Goal): F.Item[] => (F.GOALS[g]?.unlocks.recipes ?? []).map((name) => F.item(name));

describe("a design", () => {
  test("is measured exactly: a bench making gears takes 360 ingots and 360 bricks in 12 minutes and gives 360 gears", () => {
    const d = benchDesign();
    expect([d.id, d.w, d.h, d.pieces.length, d.edges.length]).toEqual([1, 3, 2, 4, 3]);
    expect([counted(d.made, d.made.ins), counted(d.made, d.made.outs), d.made.draw]).toEqual([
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
    expect(F.designPrice(d)).toBe(
      d.pieces.reduce((total, p) => total + F.price(p.kind, F.gradeOf(p.kind, p.grade)), 0),
    );
    expect(F.designReading(d)).toEqual({
      draw: 4,
      ins: [
        { item: F.item("ingot"), a: 30 },
        { item: F.item("brick"), a: 30 },
      ].toSorted((a, b) => a.item - b.item),
      outs: [{ item: F.item("gear"), a: 30 }],
      cut: [],
    });
  });

  test("measures the same wherever it stood and whoever kept it: its pieces and the rules alone", () => {
    const y = designYard(7);
    expect(keep(y, benchBlock(y, 30, 20))).toBeNull();
    const other = benchDesign();
    expect(y.designs[0] && [y.designs[0].made, y.designs[0].pieces]).toEqual([other.made, other.pieces]);
  });

  test("runs at its machines' clocks: a bench at half its pace makes half", () => {
    const y = designYard();
    const tiles = benchBlock(y);
    F.setClocks(y, [F.at(y, 10, 5)], { n: 1, d: 2 });
    expect(keep(y, tiles)).toBeNull();
    const d = y.designs[0];
    expect(d && [counted(d.made, d.made.outs), d.pieces.find((p) => p.clock)?.clock]).toEqual([
      { gear: 180 },
      { n: 1, d: 2 },
    ]);
    expect(d && d.made.draw).toBeLessThan(4 * F.POWER);
  });

  test("is refused before tier 6's commission, and refused what its member's commissions do not open", () => {
    const early = designYard(6);
    expect(keep(early, benchBlock(early))).toBe("Designs open once tier 6's commission is finished");
    const y = designYard(7);
    expect(keep(y, [])).toBe("There is nothing here to save");
    // 16 by 12 at tier 7, either way about: 17 belts in a row are one too many.
    for (let x = 2; x <= 18; x++) put(y, "belt", x, 24, 0);
    const row = (n: number) => Array.from({ length: n }, (_, k) => F.at(y, 2 + k, 24));
    expect(keep(y, row(17))).toBe("A design is at most 16 by 12 tiles: this is 17 by 1");
    expect(keep(y, row(16))).toBe("Nothing comes out of it");
    for (let z = 10; z <= 25; z++) put(y, "belt", 40, z, 1);
    expect(
      keep(
        y,
        Array.from({ length: 16 }, (_, k) => F.at(y, 40, 10 + k)),
      ),
    ).toBe("Nothing comes out of it");
  });

  test("holds only what takes things in, gives them out and draws power, and names what it may not hold", () => {
    const y = designYard();
    const tiles = benchBlock(y);
    put(y, "crate", 10, 6, 0);
    expect(keep(y, [...tiles, F.at(y, 10, 6)])).toBe("A design cannot hold a Crate");
    put(y, "boiler", 11, 6, 0);
    expect(keep(y, [...tiles, F.at(y, 11, 6)])).toBe("A design cannot hold a Boiler");
    put(y, "bench", 12, 6, 0);
    expect(keep(y, [...tiles, F.at(y, 12, 6)])).toBe("Tell the Bench what to make first");
    // Each refusal says the tile of the piece it names, for the page to show it on.
    expect(F.saveDesignWhy(y, [...tiles, F.at(y, 12, 6)])).toEqual({
      why: "Tell the Bench what to make first",
      tile: F.at(y, 12, 6),
    });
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
    expect(keep(y, [F.at(y, 20, 10)])).toBe(
      `${F.ITEM_INFO[late]?.name} is of tier 7: a design makes only what tiers up to 6 make`,
    );
    // Tier 7's commission finished, it may: and an assembler fed nothing makes nothing.
    expect(keep(later, [F.at(later, 20, 10)])).toBe("Nothing comes out of it");
  });

  test("takes in and gives out no more kinds of things than its member's commissions open", () => {
    const y = designYard(7);
    // Gears from ingots and bricks, and shells from pots and glass: four kinds in, at most three at tier 7.
    const gears = benchBlock(y, 10, 5);
    const shells = benchBlock(y, 10, 12);
    F.setRecipe(y, 10, 12, F.item("shell"));
    expect(keep(y, [...gears, ...shells])).toBe("It would take in 4 kinds of things: a design takes in at most 3");
    // Gears and frames: three kinds in, but two out, and at most one at tier 7; at tier 8, two.
    F.setRecipe(y, 10, 12, F.item("frame"));
    expect(keep(y, [...gears, ...shells])).toBe("It gives out 2 kinds of things: a design gives out at most 1");
    const later = designYard(8);
    const both = [...benchBlock(later, 10, 5), ...benchBlock(later, 10, 12)];
    F.setRecipe(later, 10, 12, F.item("frame"));
    expect(keep(later, both)).toBeNull();
    expect(later.designs[0] && counted(later.designs[0].made, later.designs[0].made.outs)).toEqual({
      frame: 360,
      gear: 360,
    });
  });

  test("is refused where a piece just outside it both takes from it and feeds it", () => {
    const y = designYard();
    put(y, "belt", 5, 5, 0);
    put(y, "belt", 6, 5, 1);
    put(y, "belt", 6, 6, 1);
    expect(keep(y, [F.at(y, 5, 5), F.at(y, 6, 6)])).toBe(
      "A piece just outside it meets it at more than one tile: take it in, or leave it out",
    );
    expect(F.saveDesignWhy(y, [F.at(y, 5, 5), F.at(y, 6, 6)])?.tile).toBe(F.at(y, 6, 5));
  });

  test("is kept by number, at most 64, and forgotten by number; no number is given twice", () => {
    const y = designYard();
    const tiles = benchBlock(y);
    for (let k = 0; k < F.DESIGNS_MOST; k++) expect(keep(y, tiles)).toBeNull();
    expect(keep(y, tiles)).toBe("You keep 64 designs, the most there may be: forget one first");
    const tick = y.tick;
    expect(F.play(y, { do: "forgetDesign", design: 3, tick })).not.toHaveProperty("refused");
    expect(F.play(y, { do: "forgetDesign", design: 3, tick })).toMatchObject({ refused: "no_design" });
    expect(F.play(y, { do: "saveDesign", tiles, tick })).not.toHaveProperty("refused");
    const most = F.DESIGNS_MOST;
    expect([y.designs.length, y.designsMade, y.designs.map((d) => d.id).includes(3), y.designs.at(-1)?.id]).toEqual([
      most,
      most + 1,
      false,
      most + 1,
    ]);
    // Neither moves a tile, so Undo's history is as it was; nor a Coin.
    expect(y.history).toEqual([]);
  });
});

describe("a design is measured over the span it comes round in, or for long and rounded", () => {
  test("one where something piles up with no way out fills, and is refused once nothing comes out of it", () => {
    const y = designYard();
    const tiles = benchBlock(y);
    // Its gears onto a belt of 100 tiles that ends inside it, at 5% of its pace: 18 gears in 12 minutes, full in 67.
    F.setClocks(y, [F.at(y, 10, 5)], { n: 1, d: 20 });
    const snake: number[] = [];
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 25; c++) {
        const x = r % 2 === 0 ? 11 + c : 35 - c;
        put(y, "belt", x, 5 + r, c === 24 && r < 3 ? 1 : r % 2 === 0 ? 0 : 2);
        snake.push(F.at(y, x, 5 + r));
      }
    expect(keep(y, [...tiles.filter((t) => t !== F.at(y, 11, 5)), ...snake])).toBe("Nothing comes out of it");
  });

  test("one that comes round in an hour is exact over its span: a bench at 1% makes 3 gears in 10 minutes, 18 an hour", () => {
    const y = designYard();
    const tiles = benchBlock(y);
    F.setClocks(y, [F.at(y, 10, 5)], { n: 1, d: 100 });
    expect(keep(y, tiles)).toBeNull();
    const m = y.designs[0]?.made;
    expect(m && [m.span, F.tally(m.ins), F.tally(m.outs), m.cut]).toEqual([
      6_000,
      { brick: 3, ingot: 3 },
      { gear: 3 },
      undefined,
    ]);
  });

  test("one that never comes round in an hour is run long and rounded: down by a batch a machine where none ever stood", () => {
    const y = designYard();
    const both = [...benchBlock(y, 10, 5), ...benchBlock(y, 10, 12)];
    // At 1/7 and 1/11 they come round together only after 46,200 ticks.
    F.setClocks(y, [F.at(y, 10, 5)], { n: 1, d: 7 });
    F.setClocks(y, [F.at(y, 10, 12)], { n: 1, d: 11 });
    expect(keep(y, both)).toBeNull();
    const d = y.designs[0];
    if (!d) throw new Error("no design");
    // The block makes 420.8 an hour: an hour's, rounded down by 1, and what goes in up.
    expect([d.made.span, F.tally(d.made.ins), F.tally(d.made.outs), d.made.cut && F.tally(d.made.cut)]).toEqual([
      F.DESIGN_SPAN_MOST,
      { brick: 421, ingot: 421 },
      { gear: 420 },
      { gear: 1 },
    ]);
    // Its reading says so: gears rounded down by 1 an hour.
    expect(F.designReading(d).cut).toEqual([{ item: F.item("gear"), a: 1 }]);
    // A box of it over ten hours never makes more than its block, nor takes less.
    const block = F.runBlock(d, 10 * F.DESIGN_SPAN_MOST);
    const box = F.runBox(d, 10 * F.DESIGN_SPAN_MOST);
    if (typeof block === "string" || typeof box === "string") throw new Error("does not run");
    expect([F.tally(block.outs), F.tally(box.outs), F.tally(box.ins)]).toEqual([
      { gear: 4208 },
      { gear: 4200 },
      { brick: 4210, ingot: 4210 },
    ]);
  });

  test("one with a machine that stands short is rounded by all it may hold of what that machine makes", () => {
    const y = designYard();
    const inner: number[] = [];
    const at = (kind: F.KindName, x: number, z: number, d: number, inside = true): void => {
      put(y, kind, x, z, d);
      if (inside) inner.push(F.at(y, x, z));
    };
    // Two benches making gears at 1/7 and 1/11 onto one line into a third making engines, which waits on them.
    for (const [z, clock] of [
      [5, 7],
      [9, 11],
    ] as const) {
      at("belt", 8, z, 0, false);
      at("belt", 9, z, 0);
      at("belt", 10, z - 2, 1, false);
      at("belt", 10, z - 1, 1);
      at("bench", 10, z, 0);
      tell(y, 10, z, "gear");
      F.setClocks(y, [F.at(y, 10, z)], { n: 1, d: clock });
      for (let x = 11; x <= 13; x++) at("belt", x, z, 0);
    }
    for (let z = 5; z <= 10; z++) at("belt", 14, z, 1);
    at("belt", 12, 11, 0, false);
    at("belt", 13, 11, 0);
    at("bench", 14, 11, 1);
    tell(y, 14, 11, "engine");
    at("belt", 14, 12, 1);
    at("belt", 14, 13, 1, false);
    expect(keep(y, inner)).toBeNull();
    const m = y.designs[0]?.made;
    // The block makes 420.7 engines an hour.
    expect(m && [m.span, F.tally(m.ins), F.tally(m.outs), m.cut && F.tally(m.cut)]).toEqual([
      F.DESIGN_SPAN_MOST,
      { brick: 422, ingot: 422, tool: 422 },
      { engine: 420 },
      { engine: 1 },
    ]);
  });

  test("one that charges cells takes in one cell for each it gives out: cells waiting to come in lose no bars", () => {
    const y = designYard();
    put(y, "belt", 8, 5, 0);
    put(y, "belt", 9, 5, 0);
    put(y, "charger", 10, 5, 0);
    put(y, "belt", 12, 5, 0);
    put(y, "belt", 13, 5, 0);
    expect(keep(y, [F.at(y, 9, 5), F.at(y, 10, 5), F.at(y, 12, 5)])).toBeNull();
    const d = y.designs[0];
    expect(d && [sum(d.made.ins) > 0, sum(d.made.ins) - sum(d.made.outs)]).toEqual([true, 0]);
  });
});

describe("a design's edges", () => {
  test("feed a line only what a sorter on it sends to a piece that takes it", () => {
    const y = designYard();
    put(y, "belt", 8, 5, 0);
    put(y, "belt", 9, 5, 0);
    put(y, "sorter", 10, 5, 0);
    expect(F.setSort(y, 10, 5, F.item("ore"))).toBe(true);
    // Ore to its left, to a mill making bricks, which no stone reaches; the rest ahead, to a mill making planks.
    // Fed stone, the line would stop at the mill making planks.
    put(y, "mill", 10, 4, 3);
    tell(y, 10, 4, "brick");
    put(y, "mill", 11, 5, 0);
    tell(y, 11, 5, "plank");
    put(y, "belt", 12, 5, 0);
    put(y, "belt", 13, 5, 0);
    const tiles = [9, 10, 11, 12].map((x) => F.at(y, x, 5));
    expect(keep(y, [...tiles, F.at(y, 10, 4)])).toBeNull();
    const d = y.designs[0];
    expect(d && [counted(d.made, d.made.ins), counted(d.made, d.made.outs)]).toEqual([
      { deadfall: 600 },
      { plank: 600 },
    ]);
  });

  test("are refused where another of its pieces hands toward a piece beside it that does not take from it", () => {
    const y = designYard();
    // A splitter outside takes from behind only: the belt handing into its side is no line out, and the crate lifted out there would take it.
    put(y, "splitter", 10, 5, 0);
    put(y, "belt", 9, 5, 0);
    put(y, "belt", 10, 6, 3);
    expect(keep(y, [F.at(y, 9, 5), F.at(y, 10, 6)])).toBe(
      "A piece just outside it meets it at more than one tile: take it in, or leave it out",
    );
  });
});

describe("a kept design", () => {
  test("reads back as it was, as version 31, and a player with none keeps their version", () => {
    const y = designYard();
    const plain = F.encode(y);
    expect(JSON.parse(plain).v).not.toBe(F.DESIGNS);
    expect(keep(y, benchBlock(y))).toBeNull();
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
    expect(keep(y, tiles)).toBeNull();
    const back = F.decode(F.encode(y), y.land);
    const d = back?.designs[0];
    expect(d && [d.pieces.find((p) => p.clock)?.clock, d.pieces.find((p) => p.shares)?.shares]).toEqual([
      { n: 3, d: 4 },
      F.packShares([2, 1, 0], true),
    ]);
  });

  test("is measured again by Leaf under another stamp: never thrown away, its boxes on the old numbers until it lands", () => {
    const y = designYard();
    expect(keep(y, benchBlock(y))).toBeNull();
    must(y, { do: "build", kind: "box", x: 36, y: 15, dir: 0, design: 1 });
    const kept = JSON.parse(F.encode(y));
    // Kept under another stamp, with counts these would not give.
    for (const d of kept.designs) Object.assign(d, { stamp: "older", out: { gear: 999 } });
    const back = F.decode(JSON.stringify(kept), y.land);
    if (!back) throw new Error("does not read");
    const box = (): number | undefined => back.boxes.get(F.at(y, 36, 15))?.pace?.outEach[0];
    expect([back.designs.length, back.designs[0] && F.isFresh(back.designs[0]), box()]).toEqual([1, false, 999]);
    expect(F.toMeasure(back).map((d) => d.id)).toEqual([1]);
    // Leaf measures it and puts the measure on its way: it lands a while on, at a tick the page hears of first.
    answerAsks(back);
    expect([back.landing.map((l) => l.at - back.tick), F.toMeasure(back), box()]).toEqual([[F.LANDS_AFTER], [], 999]);
    for (let t = 0; t < F.LANDS_AFTER; t++) F.step(back);
    expect([back.designs[0]?.made, box(), back.landing]).toEqual([y.designs[0]?.made, 360, []]);
    // Measured again to nothing, its box stands on through a read, doing nothing, for its member to swap or take up.
    F.landMeasure(back, 1, "Gear piles up inside it with no way out", 0);
    F.landedNow(back);
    const read = F.decode(F.encode(back), y.land);
    expect([read?.kind[F.at(y, 36, 15)] === F.BOX, read?.designs[0]?.made.why]).toEqual([
      true,
      "Gear piles up inside it with no way out",
    ]);
  });

  test("saved, is measured by Leaf before a box of it stands; one that piles up is let go with why", () => {
    const y = designYard();
    expect(F.saveDesign(y, benchBlock(y))).toBeNull();
    expect([
      F.isMeasuring(y.designs[0] ?? benchDesign()),
      F.refusal(y, F.BOX, 36, 15, Infinity, 0, { design: 1 }),
    ]).toEqual([true, "Its design is still being measured"]);
    answerAsks(y);
    for (let t = 0; t < F.LANDS_AFTER; t++) F.step(y);
    expect([y.designs[0] && F.isMeasuring(y.designs[0]), y.news.at(-1)]).toEqual([
      false,
      { kind: "measured", design: 1 },
    ]);
    // Forgotten with a measure on its way, the measure goes too: as the yard reads back.
    expect(F.saveDesign(y, benchBlock(y))).toBeNull();
    answerAsks(y);
    expect([y.landing.map((l) => l.design), F.forgetDesign(y, 2), y.landing]).toEqual([[2], null, []]);
    // The page reads the news of a measure landing back, as a command's notes carry it.
    const news: F.News[] = [
      { kind: "measured", design: 1 },
      { kind: "unmeasured", design: 2, why: "Gear piles up inside it with no way out" },
    ];
    expect(F.readNotes(JSON.parse(JSON.stringify(news)))).toEqual(news);
  });
});
