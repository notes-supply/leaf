import { describe, expect, test } from "bun:test";
/**
 * A hole wholly inside a parcel is the parcel's (`holesOf`, `giveHoles` in `parcels.ts`): what a
 * hole is, which are given and which are left and why, on shapes small enough to read; and round
 * the test region's metropolis, that a parcel has every hole it may have. That its parcels are the
 * parcels they were and their holes is the pin's to hold (`plan.test.ts`), and was counted when the
 * rule was made: of the region's 5,786 home parcels 2,546 were given 5,607 holes between them,
 * 436,523 tiles, and 125 holes were left (120 with a rock face in them, 5 that would have made a
 * home larger than one may be).
 */

import { keptRegion, keptTown } from "../src/cache.ts";
import { giveHoles, holesOf, HOME_MOST, homeHoles, STARTER } from "../src/index.ts";

const game = STARTER;
const needs = game.needs;
const parts = game.land.parts;

/** A shape and its ground from rows of text. `#` a tile kept; a tile not kept by its ground: `.` open ground, `t` wood, `~` water, `s` shallows, `^` a rock face, `=` a road. Tiles kept are open ground, or wood where `T`. */
function drawn(rows: readonly string[]): { keep: Uint8Array; grounds: Uint8Array; w: number; h: number; area: number } {
  const ground: Readonly<Record<string, number>> = {
    "#": parts.open,
    ".": parts.open,
    T: parts.wood,
    t: parts.wood,
    "~": parts.water,
    s: parts.shallows,
    "^": parts.face,
    "=": parts.road,
  };
  const tiles = rows.join("").split("");
  const keep = Uint8Array.from(tiles, (c) => (c === "#" || c === "T" ? 1 : 0));
  return {
    keep,
    grounds: Uint8Array.from(tiles, (c) => ground[c] ?? parts.open),
    w: rows[0]?.length ?? 0,
    h: rows.length,
    area: keep.reduce((sum, v) => sum + v, 0),
  };
}

/** A shape as rows of text again: `#` a tile kept, `.` one that is not. */
const rowsOf = (keep: Uint8Array, w: number): string[] =>
  Array.from({ length: keep.length / w }, (_, y) =>
    Array.from(keep.subarray(y * w, (y + 1) * w), (v) => (v === 1 ? "#" : ".")).join(""),
  );

describe("a parcel's holes", () => {
  test("are the tiles it encloses on every side: not a bay open to the country, nor a gap at the edge of its box", () => {
    const shape = drawn(["..........", ".########.", ".#..####..", ".####.###.", ".########.", ".###.####."]);
    // Two tiles joined across in row 2, and one alone in row 3: the bay at the east of row 2 is open to the country, and the gap in the last row is at the box's edge.
    expect(holesOf(shape.keep, shape.w, shape.h).map((hole) => Array.from(hole))).toEqual([[22, 23], [35]]);
    // A hole that touches the country only corner to corner is enclosed on its four sides, and is a hole.
    const corner = drawn(["....", ".##.", ".#.#", ".###", "...."]);
    expect(holesOf(corner.keep, corner.w, corner.h).map((hole) => Array.from(hole))).toEqual([[10]]);
  });

  test("of land a parcel may hold are given to it, and one with water, a rock face or a road in it is left, all of it", () => {
    const shape = drawn([
      "............",
      ".##########.",
      ".#t##~t####.",
      ".####tt#=##.",
      ".#^########.",
      ".##########.",
      "............",
    ]);
    const { keep, grounds, w, h, area } = shape;
    const holes = giveHoles(keep, grounds, w, h, area, { most: 1000, parts, needs: null });
    expect(holes).toEqual({
      area: area + 1,
      given: 1,
      left: [
        { tiles: 1, why: "road" },
        { tiles: 1, why: "face" },
        { tiles: 4, why: "water" },
      ],
    });
    expect(rowsOf(keep, w)).toEqual([
      "............",
      ".##########.",
      ".####..####.",
      ".####..#.##.",
      ".#.########.",
      ".##########.",
      "............",
    ]);
  });

  test("are given only while the parcel is no larger than its kind may be: the smallest first", () => {
    const shape = drawn(["........", ".######.", ".#t#tt#.", ".###tt#.", ".######.", "........"]);
    const { keep, grounds, w, h, area } = shape;
    expect(giveHoles(keep.slice(), grounds, w, h, area, { most: area + 5, parts, needs: null }).given).toBe(2);
    expect(giveHoles(keep.slice(), grounds, w, h, area, { most: area + 4, parts, needs: null })).toEqual({
      area: area + 1,
      given: 1,
      left: [{ tiles: 4, why: "most" }],
    });
    expect(giveHoles(keep.slice(), grounds, w, h, area, { most: area, parts, needs: null })).toEqual({
      area,
      given: 0,
      left: [
        { tiles: 1, why: "most" },
        { tiles: 4, why: "most" },
      ],
    });
  });

  test("of wood are given a home only while it is still half open ground, and one left for that is given once another has brought open ground", () => {
    // Ten tiles of open ground and ten of wood: half open, so a hole of wood alone is left.
    const wooded = drawn(["........", ".####TT.", ".#tt#TT.", ".####TT.", ".TTTT...", "........"]);
    const rule = { most: HOME_MOST, parts, needs };
    expect(giveHoles(wooded.keep, wooded.grounds, wooded.w, wooded.h, wooded.area, rule)).toEqual({
      area: wooded.area,
      given: 0,
      left: [{ tiles: 2, why: "open" }],
    });
    // Half open again (27 tiles of each), with a larger hole of open ground beside the hole of wood: the wood is left at first,
    // the open ground is given and brings six open tiles, and then the wood is given too.
    const both = drawn([
      "............",
      ".####TT####.",
      ".#tt#TT#..#.",
      ".####TT#..#.",
      ".TTTT###..#.",
      "......#####.",
      ".TTTTTTTTTT.",
      ".TTTTTTT....",
      "............",
    ]);
    expect(
      giveHoles(both.keep.slice(), both.grounds, both.w, both.h, both.area, { ...rule, most: both.area + 2 }),
    ).toEqual({
      area: both.area,
      given: 0,
      left: [
        { tiles: 2, why: "open" },
        { tiles: 6, why: "most" },
      ],
    });
    const given = giveHoles(both.keep, both.grounds, both.w, both.h, both.area, rule);
    expect(given).toEqual({ area: both.area + 8, given: 2, left: [] });
    expect(holesOf(both.keep, both.w, both.h)).toEqual([]);
  });

  test("round the metropolis, every forty-eighth parcel: none has a hole left that it may have", () => {
    const region = keptRegion(game, 7, undefined, false);
    const cuts = keptTown(game, region, 0).cuts.filter((_, k) => k % 48 === 0);
    expect(cuts.length).toBeGreaterThan(8);
    for (const cut of cuts) {
      const holes = homeHoles(region.land, cut, needs);
      expect([cut.parcel.n, holes.given, holes.area]).toEqual([cut.parcel.n, 0, cut.parcel.area]);
      for (const left of holes.left) expect(["water", "face", "road", "most", "open"]).toContain(left.why);
    }
  });
});
