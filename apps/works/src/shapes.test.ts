/**
 * Plots drawn by their tiles (`shapes.ts`), on lands whose plots are not rectangles (`test/lands.ts`):
 * the outline of an L and of a plot round a hole, one border where two plots meet, haze on an L and
 * round a hole, the point furthest in, a sign on a shared edge, the clearing's mask, the undergrowth
 * and a price on the map; and the guild land, whose plots are each one rectangle, as before.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import {
  buyPlot,
  create,
  LAND,
  type Land,
  type Plot,
  plotOn,
  plotPrice,
  setLevel,
  type Yard,
} from "@sequoia-leaf/factory";
import { standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { card, frame, settle, watched } from "../test/floor-watch.ts";
import { ELL, GROWN } from "../test/lands.ts";
import { TILE } from "./art/belts.ts";
import { makeGround } from "./art/ground.ts";
import { makeArt } from "./art/index.ts";
import { IRON } from "./art/pal.ts";
import { drawPlanBorders, drawPlotBorders } from "./borders.ts";
import { handsOf } from "./floor.ts";
import { haze, hazeOnPlan, type HazeSurface, overHaze, resetHaze } from "./haze.ts";
import { layout } from "./layout.ts";
import { innerPoints, meets, shapes } from "./shapes.ts";
import { salesOf } from "./ui/mapprice.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(card);
});
afterAll(() => away.take());

const YARD = plotOn(ELL, "yard");
const THE_L = plotOn(ELL, "ell");
const RING = plotOn(ELL, "ring");
const CORNER = plotOn(ELL, "corner");
/** A run as one word: across or down, where it starts, how long, the side the plot is on, and whether each end is an inner corner. */
const runs = (land: Land, n: number): string[] =>
  (shapes(land)[n]?.runs ?? []).map(
    (r) =>
      `${r.across ? "A" : "D"}${r.x},${r.y}+${r.len}${r.inside > 0 ? "+" : "-"}${r.in0 ? "i" : "o"}${r.in1 ? "i" : "o"}`,
  );
const corners = (land: Land, n: number): string[] =>
  (shapes(land)[n]?.corners ?? []).map(
    (c) => `${c.x},${c.y}${c.dy > 0 ? "S" : "N"}${c.dx > 0 ? "E" : "W"}${c.inner ? "i" : ""}`,
  );

/** The pixels a list of boxes covers, as `x,y`, and those it covers twice. */
function pixels(boxes: readonly { x: number; y: number; w: number; h: number }[]): { all: Set<string>; twice: number } {
  const all = new Set<string>();
  let twice = 0;
  for (const b of boxes)
    for (let y = b.y; y < b.y + b.h; y++)
      for (let x = b.x; x < b.x + b.w; x++) {
        if (all.has(`${x},${y}`)) twice++;
        all.add(`${x},${y}`);
      }
  return { all, twice };
}
/** Whether every pixel is on a tile of plot `n` (`px` pixels to a tile). */
const onPlot = (land: Land, n: number, at: Set<string>, px = TILE): boolean =>
  [...at].every((k) => {
    const [x = 0, y = 0] = k.split(",").map(Number);
    return land.plot[Math.floor(y / px) * land.w + Math.floor(x / px)] === n;
  });

type Boxed = { x: number; y: number; w: number; h: number };
/**
 * What a surface is asked to draw, as boxes in its pixels: rectangles, parts of pictures, whole
 * pictures; but an inner corner's bracket (8 by 8, most of it clear) apart, in `brackets`, and the
 * colour of each rectangle in `cols`.
 */
function recorder(): { g: HazeSurface; boxes: Boxed[]; brackets: Boxed[]; cols: string[] } {
  const [boxes, brackets, cols]: [Boxed[], Boxed[], string[]] = [[], [], []];
  const g: HazeSurface = {
    rect: (x, y, w, h, col) => void (boxes.push({ x, y, w, h }), cols.push(col)),
    part: (_p, _sx, _sy, w, h, x, y) => void boxes.push({ x, y, w, h }),
    pic: (p, x, y) => void (p.width === 8 ? brackets : boxes).push({ x, y, w: p.width, h: p.height }),
  };
  return { g, boxes, brackets, cols };
}
/** A yard on a land owning just the plots `own`, every goal below tier 6 done. */
function yardOn(land: Land, own: readonly Plot[]): Yard {
  const y = create({ land, tier: 6, seed: 3 });
  y.plots = [...own];
  return y;
}

/** What the near view's borders draw for a yard on the small land owning `own`. */
function near(own: readonly Plot[]): ReturnType<typeof recorder> {
  const r = recorder();
  drawPlotBorders(r.g, yardOn(ELL, own), 0, 0, 400, 300);
  return r;
}
/** Where a yard's signs stand, by plot, in tiles. */
const signsOf = (yard: Yard): [string, number, number][] =>
  layout(yard).signs.map((s) => [s.plot.id, (s.x - 8) / TILE, (s.y - 14) / TILE]);
/** Whose the small land is: the yard plot cleared, and `clearing` being cleared. */
const handsOn = (clearing: readonly number[]) => handsOf(ELL.plots.length, (n) => n === YARD, clearing);

describe("a plot's shape, worked out once for its land", () => {
  test("the outline of an L, its inner corner where it turns round the yard, and of a plot round a hole", () => {
    expect(runs(ELL, THE_L)).toEqual(["A5,0+4+oo", "A7,2+2-io", "A5,4+2-oo", "D5,0+4+oo", "D7,2+2-io", "D9,0+2-oo"]);
    expect(corners(ELL, THE_L)).toEqual(["5,0SE", "9,0SW", "7,2SEi", "9,2NW", "5,4NE", "7,4NW"]);
    // The ring: its outer edge, and the hole's four sides with the ring on their far side, every corner of the hole an inner one.
    expect(runs(ELL, RING)).toEqual([
      "A0,4+6+oo",
      "A2,5+2-ii",
      "A2,8+2+ii",
      "A0,9+6-oo",
      "D0,4+5+oo",
      "D2,5+3-ii",
      "D4,5+3+ii",
      "D6,4+5-oo",
    ]);
    expect(corners(ELL, RING).filter((c) => c.endsWith("i"))).toEqual(["2,5SEi", "4,5SWi", "2,8NEi", "4,8NWi"]);
    // A plot met only at a corner meets it all the same, for reach; it shares no edge.
    expect([meets(ELL)[THE_L], meets(ELL)[CORNER], ELL.touch[CORNER]]).toEqual([[YARD, RING, CORNER], [THE_L], []]);
  });

  test("a plot's rectangles hold exactly its tiles, once each, the first its first tile, on every plot of both lands", () => {
    for (const land of [ELL, GROWN])
      shapes(land).forEach((s, n) => {
        const tiles = s.rects.flatMap((r) =>
          Array.from({ length: r.w * r.h }, (_, k) => (r.y + Math.floor(k / r.w)) * land.w + r.x + (k % r.w)),
        );
        expect(tiles.toSorted((a, b) => a - b)).toEqual([...s.tiles]);
        const first = s.tiles[0] ?? -1;
        expect([s.tiles.length, s.rects[0]?.x, s.rects[0]?.y]).toEqual([
          land.plots[n]?.tiles ?? -1,
          first % land.w,
          Math.floor(first / land.w),
        ]);
      });
  });

  test("the point furthest in is on the plot, for every plot of both lands, where an L's box's middle is not", () => {
    for (const land of [ELL, GROWN])
      innerPoints(land).forEach((p, n) =>
        expect([n, land.plot[Math.floor(p.y) * land.w + Math.floor(p.x)]]).toEqual([n, n]),
      );
    const box = must(ELL.plots[THE_L], "ell");
    expect(ELL.plot[Math.floor(box.y + box.h / 2) * ELL.w + Math.floor(box.x + box.w / 2)]).not.toBe(THE_L);
    expect(innerPoints(ELL)[THE_L]).toEqual({ x: 6.5, y: 1.5 });
  });

  test("on the guild land each plot is one rectangle, four runs and four corners, and its point furthest in is its middle", () => {
    const inner = innerPoints(LAND);
    shapes(LAND).forEach((s, n) => {
      const b = must(LAND.plots[n], "plot");
      expect([s.rects, s.runs.length, s.corners.length, inner[n]]).toEqual([
        [{ x: b.x, y: b.y, w: b.w, h: b.h }],
        4,
        4,
        { x: b.x + b.w / 2, y: b.y + b.h / 2 },
      ]);
    });
  });
});

describe("what is drawn along a plot's edge and over it", () => {
  test("where two owned plots meet there is one border: each draws the half on its own side, and no pixel is drawn by both", () => {
    const [yard, ell, both] = [[YARD], [THE_L], [YARD, THE_L]].map((own) => pixels(near(own).boxes).all);
    expect([
      pixels(near([YARD, THE_L]).boxes).twice,
      onPlot(ELL, YARD, yard ?? new Set()),
      onPlot(ELL, THE_L, ell ?? new Set()),
    ]).toEqual([0, true, true]);
    expect([...(yard ?? [])].filter((k) => ell?.has(k))).toEqual([]);
    expect(both?.size).toBe((yard?.size ?? 0) + (ell?.size ?? 0));
    // Across the seam at x = 80, halfway down it: two pixels of the yard's border, then two of the L's.
    expect(["78,30", "79,30", "80,30", "81,30"].map((k) => [yard?.has(k), ell?.has(k)])).toEqual([
      [true, false],
      [true, false],
      [false, true],
      [false, true],
    ]);
    // The L's inner corner, at (112, 32) with the plot to its north and west: its bracket's corner just north-west
    // of it, its arms two pixels thick along the two runs that meet there, on the L's tiles.
    expect(near([THE_L]).brackets).toEqual([{ x: 110, y: 30, w: 8, h: 8 }]);
    const arms = pixels([
      { x: 110, y: 30, w: 8, h: 2 },
      { x: 110, y: 30, w: 2, h: 8 },
    ]);
    expect(onPlot(ELL, THE_L, arms.all)).toBe(true);
    // On the map, a pixel deep, the same: each plot's on its own tiles, none on both.
    const plan = (own: readonly Plot[]): Set<string> => {
      const boxes: Boxed[] = [];
      const pen = {
        rect: (): void => undefined,
        pic: (p: HTMLCanvasElement, x: number, y: number) => void boxes.push({ x, y, w: p.width, h: p.height }),
      };
      drawPlanBorders(pen, yardOn(ELL, own), 0, 0, 4);
      return pixels(boxes).all;
    };
    const [yardMap, ringMap, bothMap] = [plan([YARD]), plan([RING]), plan([YARD, RING])];
    expect([yardMap.size > 0, onPlot(ELL, YARD, yardMap, 4), onPlot(ELL, RING, ringMap, 4)]).toEqual([
      true,
      true,
      true,
    ]);
    expect([[...yardMap].filter((k) => ringMap.has(k)), bothMap.size]).toEqual([[], yardMap.size + ringMap.size]);
  });

  test("the smog's wash, veil, rim and wisps lie on an L's tiles and round a hole, each pixel washed once", () => {
    for (const n of [THE_L, RING]) {
      resetHaze();
      const y = yardOn(ELL, [YARD, n]);
      setLevel(y, n, 2500);
      const ground = recorder();
      haze(ground.g, y, 0, 0, 400, 300, 5);
      const over = recorder();
      overHaze(over.g, y, 0, 0, 400, 300, 5, false);
      const wash = pixels(ground.boxes);
      expect([wash.twice, wash.all.size, onPlot(ELL, n, wash.all)]).toEqual([
        0,
        (ELL.plots[n]?.tiles ?? 0) * 256,
        true,
      ]);
      expect([over.boxes.length > 8, onPlot(ELL, n, pixels(over.boxes).all)]).toEqual([true, true]);
      // On the map, the wash on its tiles; its bars stand in the corner of its first tile.
      const plan = recorder();
      hazeOnPlan({ rect: plan.g.rect, pic: () => undefined }, y, 0, 0, 4);
      const washed = plan.boxes.filter((_, k) => plan.cols[k] === IRON[2]);
      expect([pixels(washed).all.size, onPlot(ELL, n, pixels(washed).all, 4)]).toEqual([
        (ELL.plots[n]?.tiles ?? 0) * 16,
        true,
      ]);
    }
  });

  test("a sign stands one tile in from the middle of the edge its plot shares with the yard's land, on its own tiles", () => {
    const y = yardOn(ELL, [YARD]);
    expect(signsOf(y)).toEqual([
      ["ell", 6, 2],
      ["ring", 5, 5],
    ]);
    // The island shares four stretches with the ring round it: its sign is on the first of the longest, its west side.
    buyPlot(y, RING, plotPrice(y, RING), Infinity);
    y.rev++;
    expect(signsOf(y)).toContainEqual(["island", 3, 6]);
    // On the grown land, every plot for sale has its sign on its own tiles.
    const g = yardOn(GROWN, [plotOn(GROWN, "yard")]);
    g.open = { ...g.open, land: 2 };
    for (const s of layout(g).signs)
      expect(GROWN.plot[((s.y - 14) / TILE) * GROWN.w + (s.x - 8) / TILE]).toBe(s.plot.plot);
    expect(layout(g).signs.length).toBeGreaterThan(3);
  });

  test("a clearing on an L lays the cleared ground on the L's tiles alone", () => {
    const w = watched(makeGround(ELL));
    const view = { x: 0, y: 0, w: ELL.w * TILE, h: ELL.h * TILE };
    settle(w, handsOn([]), view);
    frame(w, view, handsOn([THE_L]));
    card.clear();
    w.p.begin(null);
    w.floor.layClearing(view, ELL, THE_L);
    w.p.end();
    const laid = pixels(card.batches.flatMap((b) => b.boxes));
    expect([laid.twice, laid.all.size, onPlot(ELL, THE_L, laid.all)]).toEqual([0, 12 * 256, true]);
  });

  test("undergrowth grows on each plot's own tiles, and the map's price stands at its point furthest in", () => {
    const art = makeArt(ELL);
    art.under.forEach((us, n) => {
      for (let k = 0; k < us.x.length; k++)
        expect(ELL.plot[Math.floor((us.y[k] ?? 0) / TILE) * ELL.w + Math.floor((us.x[k] ?? 0) / TILE)]).toBe(n);
    });
    const sales = salesOf(yardOn(ELL, [YARD]), 3);
    expect(sales.map((s) => [s.x / 3, s.y / 3, s.room / 3])).toEqual([
      [6.5, 1.5, 4],
      [1.5, 6.5, 2],
    ]);
  });
});
