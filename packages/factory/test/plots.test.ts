/**
 * A plot is a set of tiles on its own land (`land.ts`): any shape, its number its place in the land's
 * list. On a small land whose plots are not rectangles (an L, a plot with a hole and another plot in
 * the hole, a plot that meets the rest only at a corner), what is for sale goes by the edges tiles
 * share, and buying, clearing, smog dealt across a border, walking and redwoods go by the tiles.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { give, must } from "./yards.ts";

/**
 * The land, a letter a tile: `Y` the yard plot, `L` an L of twelve tiles round its east side, `H` a
 * ring round a hole, `I` the plot in the hole, `C` a plot that meets the L only at a corner, `.` on
 * no plot. `T` a redwood's trunk on the plot of the letter under it in `UNDER`.
 */
const ROWS = [
  "YYYYYLLLL...",
  "YYYYYLLLL...",
  "YYYYYLL.....",
  "YYYYYLL.....",
  "HHHHHH.CCC..",
  "HHIIHH.CCC..",
  "HHIIHH.CCC..",
  "HHIIHH......",
  "HHHHHH......",
];
/** A redwood of four trunk tiles across the border of the yard and the L. */
const TRUNKS: readonly (readonly [number, number])[] = [
  [4, 2],
  [5, 2],
  [4, 3],
  [5, 3],
];
const PLOTS: readonly F.PlotParts[] = [
  { id: "yard", name: "The Yard", why: "", price: 0, ring: 0, step: 0 },
  { id: "ell", name: "The Ell", why: "", price: 300, ring: 1, step: 1 },
  { id: "ring", name: "The Ring", why: "", price: 500, ring: 1, step: 1 },
  { id: "island", name: "The Island", why: "", price: 40_000, ring: 2, step: 2, clearing: { plank: 10 } },
  { id: "corner", name: "The Corner", why: "", price: 700, ring: 1, step: 1 },
];
const LETTERS = "YLHIC";
const [W, H] = [ROWS[0]?.length ?? 0, ROWS.length];

/** The land's parts, from the rows. */
function parts(rows: readonly string[] = ROWS, plots: readonly F.PlotParts[] = PLOTS): F.LandParts {
  const plot = new Uint8Array(W * H).fill(F.NONE);
  rows.forEach((row, y) => {
    for (let x = 0; x < W; x++) {
      const n = LETTERS.indexOf(row[x] ?? ".");
      if (n >= 0) plot[y * W + x] = n;
    }
  });
  const trunk = new Uint8Array(W * H);
  for (const [x, y] of TRUNKS) trunk[y * W + x] = 1;
  return {
    w: W,
    h: H,
    deposit: new Uint8Array(W * H).fill(F.NONE),
    water: new Uint8Array(W * H),
    trunk,
    plot,
    plots,
    depot: [1, 1],
  };
}
const LANDED = F.landOf(parts());
const at = (id: string): F.Plot => F.plotOn(LANDED, id);
const [YARD, ELL, RING, ISLAND, CORNER] = [at("yard"), at("ell"), at("ring"), at("island"), at("corner")];
/** A new yard on the land, every goal below tier 6 done: step 2 open, and breakers. */
const fresh = (): F.Yard => {
  const y = F.create({ land: LANDED, tier: 6, seed: 3 });
  y.till = 1_000_000 * F.MILLI;
  return y;
};
/** A plot's parts, named `id` and nothing else. */
const like = (id: string): F.PlotParts => ({ id, name: id, why: "", price: 0, ring: 1, step: 1 });
/** Whether two rectangles share an edge, as the guild land's plots were held to before plots were sets of tiles. */
const sides = (a: F.Plotted, b: F.Plotted): boolean =>
  (a.x < b.x + b.w && b.x < a.x + a.w && (a.y + a.h === b.y || b.y + b.h === a.y)) ||
  (a.y < b.y + b.h && b.y < a.y + a.h && (a.x + a.w === b.x || b.x + b.w === a.x));
/** The step of the land a goal opens. */
const step = (id: string): number | undefined => F.GOALS[F.goal(id)]?.unlocks.land;
const states = (y: F.Yard): Record<string, string> =>
  Object.fromEntries(LANDED.plots.map((p) => [p.id, F.plotState(y, p.plot).state]));

describe("a land of plots that are not rectangles", () => {
  test("each plot's number is its place; its tiles are counted and boxed; which plots share an edge is worked out from the tiles", () => {
    expect(LANDED.plots.map((p) => [p.plot, p.id, p.tiles, p.x, p.y, p.w, p.h])).toEqual([
      [0, "yard", 20, 0, 0, 5, 4],
      [1, "ell", 12, 5, 0, 4, 4],
      [2, "ring", 24, 0, 4, 6, 5],
      [3, "island", 6, 2, 5, 2, 3],
      [4, "corner", 9, 7, 4, 3, 3],
    ]);
    expect(LANDED.touch.map((t) => t.map((p) => LANDED.plots[p]?.id))).toEqual([
      ["ell", "ring"],
      ["yard", "ring"],
      ["yard", "ell", "island"],
      ["ring"],
      [],
    ]);
    expect([F.touching(LANDED, ELL, CORNER), F.touching(LANDED, YARD, ELL), F.touching(LANDED, YARD, ISLAND)]).toEqual([
      false,
      true,
      false,
    ]);
    // The check knows each plot by its place, and the yard plot's corner is the land's origin.
    expect([LANDED.plots.map((p) => p.checkedAs), LANDED.origin]).toEqual([
      [0, 1, 2, 3, 4],
      [0, 0],
    ]);
  });

  test("a plot is for sale only once its step is open and it shares an edge with a plot the yard owns; a corner is not an edge", () => {
    const y = F.create({ land: LANDED, tier: 1, seed: 3 });
    expect(y.open.land).toBe(1);
    expect(states(y)).toEqual({
      yard: "owned",
      ell: "for sale",
      ring: "for sale",
      island: "not yet",
      corner: "not yet",
    });
    expect(F.plotState(y, CORNER).why).toBe("The Corner does not touch the yard's land yet");
    const later = fresh();
    must(later, { do: "buyPlot", plot: "ell", price: 300 });
    // The corner meets the L at one corner only.
    expect(F.plotState(later, CORNER).state).toBe("not yet");
    expect(F.plotState(later, ISLAND).why).toBe("The Island does not touch the yard's land yet");
    must(later, { do: "buyPlot", plot: "ring", price: 500 });
    expect(states(later)).toMatchObject({ ring: "owned", island: "for sale", corner: "not yet" });
  });

  test("a plot in a hole is cleared and bought through the plot round it, at its price, which rises as rings 2 and out do", () => {
    const y = fresh();
    expect(give(y, { do: "clearPlot", plot: "island" })).toMatchObject({ refused: "cannot_clear" });
    must(y, { do: "buyPlot", plot: "ring", price: 500 });
    expect(give(y, { do: "buyPlot", plot: "island", price: 40_000 })).toMatchObject({
      why: "The Island must be cleared first",
    });
    must(y, { do: "clearPlot", plot: "island" });
    expect([y.clearing?.plot, F.clearingWant(y, ISLAND)?.[F.item("plank")]]).toEqual([ISLAND, 10]);
    y.clearing?.filled.set(y.clearing.want);
    must(y, { do: "handClearing", plot: "island", start: y.clearing?.start });
    expect(F.plotPrice(y, ISLAND)).toBe(40_000);
    must(y, { do: "buyPlot", plot: "island", price: 40_000 });
    expect([y.plots, y.cleared]).toEqual([[YARD, RING, ISLAND], [ISLAND]]);
    // A yard kept and read back owns and has cleared the same plots, by their ids on its land.
    const kept: unknown = JSON.parse(F.encode(y));
    expect(kept).toMatchObject({ plots: ["yard", "ring", "island"], cleared: ["island"] });
    const back = F.decode(F.encode(y), LANDED);
    expect(back && [back.plots, back.cleared, F.check(back)]).toEqual([y.plots, y.cleared, F.check(y)]);
  });

  test("a command names its plot by its id on the yard's own land: one the land has none of is refused, and one no plot could be called does not read", () => {
    const y = fresh();
    const kept = F.encode(y);
    expect(give(y, { do: "buyPlot", plot: "meadow", price: 300 })).toMatchObject({ why: "There is no such plot" });
    expect(give(y, { do: "clearPlot", plot: "moon" })).toMatchObject({ refused: "cannot_clear" });
    expect(F.encode(y)).toBe(kept);
    expect(F.readCommand({ do: "buyPlot", plot: "The Ell", price: 300, tick: 0 })).toBeNull();
    expect(F.readCommand({ do: "clearPlot", plot: 7, tick: 0 })).toBeNull();
  });

  test("a machine across the border of two plots of any shape deals each its share of its smog by its tiles on each", () => {
    const y = fresh();
    must(y, { do: "buyPlot", plot: "ring", price: 500 });
    // A breaker, two by two, with its top half on the yard and its bottom half on the ring.
    must(y, { do: "build", kind: "breaker", x: 1, y: 3, dir: 0 });
    const i = F.at(y, 1, 3);
    const split = F.smogSplit(y, i).map((s) => [LANDED.plots[s.plot]?.id, s.share]);
    expect(split.toSorted((a, b) => String(a[0]).localeCompare(String(b[0])))).toEqual([
      ["ring", 0.5],
      ["yard", 0.5],
    ]);
  });

  test("a figure walks every tile of the plots the yard owns, whatever their shape, and nothing else", () => {
    const y = fresh();
    const solid = F.yardSolid(y);
    const on = (x: number, z: number): string | null => solid.at(x * F.TILE_PX + 8, z * F.TILE_PX + 8);
    expect([on(3, 3), on(6, 3), on(2, 6), on(7, 4), on(9, 0)]).toEqual([
      null,
      "outside",
      "outside",
      "outside",
      "outside",
    ]);
    must(y, { do: "buyPlot", plot: "ell", price: 300 });
    must(y, { do: "buyPlot", plot: "ring", price: 500 });
    // The L's arm, and the ring all round the island it holds, which is not the yard's.
    expect([on(6, 3), on(8, 0), on(0, 8), on(5, 6), on(2, 6)]).toEqual([null, null, null, null, "outside"]);
  });

  test("a redwood never spans two plots: trunks across a border are two redwoods, one on each", () => {
    const owners = LANDED.trees.map((tiles) => [
      ...new Set(tiles.map((t) => LANDED.plots[LANDED.plot[t] ?? F.NONE]?.id)),
    ]);
    expect(owners).toEqual([["yard"], ["ell"]]);
    expect(LANDED.trees.map((tiles) => tiles.length)).toEqual([2, 2]);
  });

  test("parts that are no land are refused: a plot with no tiles, a tile on a plot not listed, two plots of one id, an id no plot may have", () => {
    const listed = PLOTS.slice(0, 4);
    expect(() => F.landOf(parts(ROWS, [...PLOTS, like("empty")]))).toThrow("has no tiles");
    expect(() => F.landOf(parts(ROWS, listed))).toThrow("does not list");
    expect(() => F.landOf(parts(ROWS, [...listed, like("ell")]))).toThrow("share an id");
    expect(() => F.landOf(parts(ROWS, [...listed, like("The Corner")]))).toThrow("is not a plot's id");
  });
});

describe("the guild land, made the way every land is", () => {
  test("its 81 plots are 16 by 12 tiles each, and share an edge just where their rectangles do", () => {
    expect(F.LAND.plots.every((p) => p.tiles === 192 && p.w === 16 && p.h === 12)).toBe(true);
    for (const a of F.LAND.plots)
      for (const b of F.LAND.plots)
        expect([a.id, b.id, F.touching(F.LAND, a.plot, b.plot)]).toEqual([a.id, b.id, sides(a, b)]);
  });

  test("goals open a step of it at a time: 0 the yard, up to 6, the fourth ring, by tier 6's commission", () => {
    expect([
      F.START.land,
      step("gears"),
      step("banners"),
      step("hall"),
      step("lanterns"),
      step("kits"),
      step("roadbed"),
    ]).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect([0, 1, 2, 3, 4, 5, 6].map((s) => F.LAND.plots.filter((p) => p.step === s).length)).toEqual([
      1, 1, 3, 1, 3, 40, 32,
    ]);
  });
});
