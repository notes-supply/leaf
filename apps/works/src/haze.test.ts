/**
 * Atmospheric smog visuals (`haze.ts`) and owned plot borders / corner plates (`borders.ts`):
 * step scaling, strict plot-bound clipping, integer coordinates, zero `disc` flushes, reduced
 * motion holding wisps still, and per-plot smog labels before and after tier 5.
 */
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";

import {
  at,
  BREAKER,
  build,
  buyPlot,
  create,
  LAND,
  machineSmogRate,
  type PlateRow,
  plotOn,
  plotPrice,
  plotState,
  PYLON,
  setLevel,
  smogClearsRate,
  type Yard,
} from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { perMinute } from "@sequoia-leaf/kit/say.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

import { TILE } from "./art/belts.ts";
import { bordersAvailable, borderTone, drawPlanBorders, drawPlotBorders, overYard, plotLabel } from "./borders.ts";
import { type HazeSurface, overHaze, resetHaze, smogVisual } from "./haze.ts";

const card = new FakeCard();
const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(card);
});
afterAll(() => away.take());

afterEach(() => {
  resetHaze();
});

interface RectCall {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly col: string;
  readonly a: number;
}
interface PartCall {
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
  readonly dx: number;
  readonly dy: number;
  readonly a: number;
}
interface PicCall {
  readonly x: number;
  readonly y: number;
  readonly a: number;
}

/** Stub surface that records rects, sprite parts, and pics without touching WebGL. */
function recorder() {
  const rects: RectCall[] = [];
  const parts: PartCall[] = [];
  const pics: PicCall[] = [];
  const g: HazeSurface = {
    rect: (x, y, w, h, col, a) => void rects.push({ x, y, w, h, col, a: a ?? 1 }),
    part: (_pic, sx, sy, sw, sh, dx, dy, a) => void parts.push({ sx, sy, sw, sh, dx, dy, a: a ?? 1 }),
    pic: (_pic, x, y, a) => void pics.push({ x, y, a: a ?? 1 }),
  };
  return { g, rects, parts, pics };
}

function workingsYard(tier = 6): { y: Yard; n: number; x: number; top: number; w: number; h: number } {
  const y = create({ seed: 5, tier });
  const WORKINGS = plotOn(LAND, "workings");
  for (let more = true; more;) {
    const p = y.land.plots.find((q) => q.ring === 1 && plotState(y, q.plot).state === "for sale");
    more = p !== undefined;
    if (p) buyPlot(y, p.plot, plotPrice(y, p.plot), Infinity);
  }
  y.cleared.push(WORKINGS);
  buyPlot(y, WORKINGS, plotPrice(y, WORKINGS), Infinity);
  const n = y.land.plots.findIndex((p) => p.plot === WORKINGS);
  const p = y.land.plots[n];
  if (!p) throw new Error("no workings plot");
  return { y, n, x: p.x * TILE, top: p.y * TILE, w: p.w * TILE, h: p.h * TILE };
}

describe("smog visual parameters and overhead haze", () => {
  test("smogVisual scales cleanly across clean, early-warning (400+), and steps 1..3", () => {
    expect(smogVisual(LAND, 0, 0)).toEqual({
      step: 0,
      groundWash: 0,
      overWash: 0,
      edgeAlpha: 0,
      wispCount: 0,
      wispAlpha: 0,
    });
    expect(smogVisual(LAND, 0, 399).wispCount).toBe(0);
    const warn = smogVisual(LAND, 0, 400);
    expect([warn.step, warn.overWash, warn.edgeAlpha, warn.wispCount > 0]).toEqual([0, 0, 0, true]);
    const [s1, s2, s3] = [smogVisual(LAND, 0, 1000), smogVisual(LAND, 0, 2000), smogVisual(LAND, 0, 3000)];
    expect([s1.step, s2.step, s3.step]).toEqual([1, 2, 3]);
    expect(s1.overWash).toBeLessThan(s2.overWash);
    expect(s2.overWash).toBeLessThan(s3.overWash);
    expect(s1.wispCount).toBeLessThan(s2.wispCount);
    expect(s2.wispCount).toBeLessThan(s3.wispCount);
  });

  test("a plot of another size has its own marks: twice the tiles, twice the levels, haze and borders alike", () => {
    // One plot of 24 by 16 tiles: 384, twice the guild land's 192.
    const big = bareLand(24, 16, [], [3, 3]);
    expect([399, 400, 799, 800].map((l) => smogVisual(big, 0, l).wispCount > 0)).toEqual([false, false, false, true]);
    expect([1999, 2000, 3999, 4000, 6000].map((l) => smogVisual(big, 0, l).step)).toEqual([0, 1, 1, 2, 3]);
    expect([799, 800, 3999, 4000].map((l) => borderTone(big, 0, l))).toEqual(["clean", "warn", "warn", "heavy"]);
  });

  test("overHaze draws nothing on clean plots, clipped integer wisps with zero disc flushes on smoky plots", () => {
    const { y, n, x, top, w, h } = workingsYard();
    const clean = recorder();
    overHaze(clean.g, y, x - 16, top - 16, w + 32, h + 32, 10, false);
    expect([clean.rects.length, clean.parts.length]).toEqual([0, 0]);

    // Early warning (500): wisps only, no overhead veil or rim.
    setLevel(y, n, 500);
    const warn = recorder();
    overHaze(warn.g, y, x - 16, top - 16, w + 32, h + 32, 10, false);
    expect([warn.rects.length, warn.parts.length > 0]).toEqual([0, true]);

    // Step 2 (2000): veil + 4 inner rim edges + clipped wisps, strictly inside plot bounds on integer pixels.
    resetHaze();
    setLevel(y, n, 2000);
    const smoky = recorder();
    const [cx, cy] = [x - 16, top - 16];
    overHaze(smoky.g, y, cx, cy, w + 32, h + 32, 12, false);
    expect([smoky.rects.length, smoky.parts.length]).toEqual([5, smogVisual(LAND, 0, 2000).wispCount]);
    for (const p of smoky.parts) {
      expect(Number.isInteger(p.dx) && Number.isInteger(p.dy)).toBe(true);
      expect(p.dx).toBeGreaterThanOrEqual(x - cx);
      expect(p.dx + p.sw).toBeLessThanOrEqual(x - cx + w);
      expect(p.dy).toBeGreaterThanOrEqual(top - cy);
      expect(p.dy + p.sh).toBeLessThanOrEqual(top - cy + h);
    }
  });

  test("reduced motion holds smoke wisps still while normal motion drifts them", () => {
    const { y, n, x, top, w, h } = workingsYard();
    setLevel(y, n, 2000);

    const a = recorder();
    const b = recorder();
    overHaze(a.g, y, x, top, w, h, 0, false);
    overHaze(b.g, y, x, top, w, h, 20, false);
    expect(a.parts.map((p) => p.dx)).not.toEqual(b.parts.map((p) => p.dx));

    const c = recorder();
    const d = recorder();
    overHaze(c.g, y, x, top, w, h, 0, true);
    overHaze(d.g, y, x, top, w, h, 20, true);
    expect(c.parts.map((p) => [p.dx, p.dy])).toEqual(d.parts.map((p) => [p.dx, p.dy]));
  });
});

describe("plot borders and corner smog labels", () => {
  test("borderTone maps clean, warn (400..1999), and heavy (2000+)", () => {
    expect([0, 399, 400, 1000, 1999, 2000, 3000].map((l) => borderTone(LAND, 0, l))).toEqual([
      "clean",
      "clean",
      "warn",
      "warn",
      "warn",
      "heavy",
      "heavy",
    ]);
  });

  test("drawPlotBorders draws 4 edges and 4 corners on integer pixels for visible owned plots only", () => {
    const { y, x, top, w, h } = workingsYard();
    const rec = recorder();
    // View covering strictly The Old Workings (1 owned plot).
    drawPlotBorders(rec.g, y, x + 2, top + 2, w - 4, h - 4);
    expect([rec.parts.length, rec.pics.length]).toEqual([4, 4]);
    for (const p of rec.parts) expect(Number.isInteger(p.dx) && Number.isInteger(p.dy)).toBe(true);
    for (const p of rec.pics) expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);

    // Off-screen view draws nothing.
    const awayRec = recorder();
    drawPlotBorders(awayRec.g, y, -5000, -5000, 200, 200);
    expect([awayRec.parts.length, awayRec.pics.length]).toEqual([0, 0]);

    // overYard draws borders only when toggled on.
    const offRec = recorder();
    overYard(offRec.g, y, x + 2, top + 2, w - 4, h - 4, 5, false);
    expect([offRec.parts.length, offRec.pics.length]).toEqual([0, 0]);
  });

  test("drawPlanBorders draws 4 cached dashed strips per visible owned plot and culls off-screen plots", () => {
    const y = create({ seed: 5, tier: 5 });
    const rects: RectCall[] = [];
    const pics: PicCall[] = [];
    const pen: Pen = {
      rect: (x, y0, w, h, col, a = 1) => void rects.push({ x, y: y0, w, h, col, a }),
      pic: (_pic, x, y0, a = 1) => void pics.push({ x, y: y0, a }),
    };
    const home = y.land.plots.find((p) => y.plots.includes(p.plot));
    if (!home) throw new Error("no home plot");
    drawPlanBorders(pen, y, 0, 0, 4, [(home.x + home.w + 10) * 4, (home.y + home.h + 10) * 4]);
    expect([rects.length, pics.length]).toEqual([0, 4]);
    expect(pics.map((p) => [p.x, p.y])).toEqual([
      [home.x * 4, home.y * 4],
      [home.x * 4, (home.y + home.h) * 4 - 1],
      [home.x * 4, home.y * 4],
      [(home.x + home.w) * 4 - 1, home.y * 4],
    ]);

    // Plots outside the viewport are culled completely.
    const culled: PicCall[] = [];
    const cullPen: Pen = {
      rect: () => undefined,
      pic: (_pic, x, y0, a = 1) => void culled.push({ x, y: y0, a }),
    };
    drawPlanBorders(cullPen, y, -5000, -5000, 4, [200, 200]);
    expect(culled.length).toBe(0);
  });

  test("borders stay hidden on a single-plot pre-tier-5 yard even if the saved preference is on", () => {
    const early = create({ seed: 1, tier: 2 });
    const home = early.land.plots.find((p) => early.plots.includes(p.plot));
    if (!home) throw new Error("no home plot");
    expect(bordersAvailable(early)).toBe(false);

    const rec = recorder();
    overYard(rec.g, early, home.x * TILE, home.y * TILE, home.w * TILE, home.h * TILE, 5, true);
    expect([rec.parts.length, rec.pics.length]).toEqual([0, 0]);

    const pics: PicCall[] = [];
    drawPlanBorders(
      { rect: () => undefined, pic: (_p, x, y0, a = 1) => void pics.push({ x, y: y0, a }) },
      early,
      0,
      0,
      4,
    );
    expect(pics.length).toBe(0);

    // Buying a second plot unlocks borders even before tier 5.
    const next = early.land.plots.find((p) => p.ring === 1 && plotState(early, p.plot).state === "for sale");
    if (!next) throw new Error("no plot for sale");
    buyPlot(early, next.plot, plotPrice(early, next.plot), Infinity);
    expect(bordersAvailable(early)).toBe(true);
  });

  test("plotLabel shows plot name alone before tier 5, and from tier 5 what its pieces make and what it clears as rows, and its smog and pace once slowed", () => {
    const early = create({ seed: 1, tier: 2 });
    const homeIdx = early.land.plots.findIndex((p) => early.plots.includes(p.plot));
    expect(plotLabel(early, homeIdx)).toEqual({
      name: early.land.plots[homeIdx]?.name ?? "",
      detail: null,
      tone: "clean",
    });

    const { y, n } = workingsYard(6);
    const cleared: PlateRow = ["Cleared", perMinute(smogClearsRate(y, n))];
    expect(plotLabel(y, n)).toEqual({ name: "The Old Workings", detail: [cleared], tone: "clean" });

    // Power and place a Grade III breaker (200 /min smog) on The Old Workings.
    const [x0, z0] = LAND.origin;
    for (const z of [10, 14, 18, 22, 26, 30]) build(y, PYLON, x0 + 10, z0 + z, 0, Infinity);
    for (const px of [6, 2]) build(y, PYLON, x0 + px, z0 + 32, 0, Infinity);
    const p = y.land.plots[n];
    if (!p) throw new Error("no plot");
    build(y, BREAKER, p.x + 1, p.y + 10, 0, Infinity);
    y.grade[at(y, p.x + 1, p.y + 10)] = 3;
    const flat = machineSmogRate(BREAKER, 3);
    expect(plotLabel(y, n)).toEqual({
      name: "The Old Workings",
      detail: [["Made", perMinute(flat)], cleared],
      tone: "clean",
    });

    // At 2,000 its machines work at half their pace, and so make half the smog.
    setLevel(y, n, 2000);
    expect(plotLabel(y, n)).toEqual({
      name: "The Old Workings",
      detail: [["Made", perMinute(flat / 2)], cleared, ["Smog", "2,000"], ["Pace", "50%"]],
      tone: "heavy",
    });
  });
});
