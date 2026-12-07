/**
 * The ground of a yard on its site (`sited.ts`), the guild land laid on the test country
 * (`test/country.ts`) by the origin: no line where the yard's ground meets the country's, a box's
 * key that changes when what it shows does and only then (a plot cleared, land arriving), and the
 * country's ground staying where it is in the country through a change of place.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { LAND } from "@sequoia-leaf/factory";
import { GREEN } from "@sequoia-leaf/kit/palette.ts";

import { testCountry } from "../../test/country.ts";
import type { Box, Cleared } from "../ground-source.ts";
import { runAt } from "../origin.ts";
import { pack } from "./ground.ts";
import { type SitedGround, sitedGround, yoursTag } from "./sited.ts";

const region = testCountry();
/** The guild land's corner, in tiles of the test country: eight tiles of meadow lie west of it for 40 rows. */
const CORNER = { x: 32_500 * 16, y: 32_900 * 16 };
const ALL: Cleared = () => true;
const NONE: Cleared = () => false;

afterEach(() => runAt({ x: 0, y: 0 }));

/** A box's floor as numbers. */
function pixels(g: SitedGround, b: Box, cleared: Cleared): Uint32Array {
  const px = new Uint32Array(b.w * b.h);
  const steps = g.pixels(px, b, cleared);
  while (!steps.next().done);
  return px;
}

describe("the ground of a yard on its site", () => {
  test("meets the country without a line: across it, two greens differ no more often than side by side within either", () => {
    runAt(CORNER);
    const g = sitedGround(region, LAND);
    // The land's west edge: the country's meadow beside the yard's own grass, every plot cleared.
    const b = { x: -64, y: 0, w: 128, h: 40 * 16 };
    const px = pixels(g, b, ALL);
    const step = new Map(GREEN.map((c, i) => [pack(c), i] as const));
    const pairs = { across: 0, acrossDiffer: 0, beside: 0, besideDiffer: 0 };
    for (let r = 0; r < b.h; r++)
      for (let k = 0; k + 1 < b.w; k++) {
        const [a, c] = [step.get(px[r * b.w + k] ?? 0), step.get(px[r * b.w + k + 1] ?? 0)];
        if (a === undefined || c === undefined) continue;
        const across = g.yards(b.x + k, b.y + r) !== g.yards(b.x + k + 1, b.y + r);
        pairs[across ? "across" : "beside"]++;
        if (a !== c) pairs[across ? "acrossDiffer" : "besideDiffer"]++;
      }
    // Measured: 2.7% across the line, 4.8% beside; painted at the page's own pixels, as a yard alone is, 58.9% across.
    expect(pairs.across).toBeGreaterThan(300);
    expect(pairs.acrossDiffer / pairs.across).toBeLessThanOrEqual(pairs.besideDiffer / pairs.beside);
  });

  test("the line between them wanders: no tile's whole edge is the line", () => {
    runAt(CORNER);
    const g = sitedGround(region, LAND);
    // Down the land's west edge, the line is not always at the tile's edge (x = 0).
    const at = new Set<number>();
    for (let y = 0; y < 40 * 16; y++) for (let x = -8; x < 8; x++) if (g.yards(x, y) && !g.yards(x - 1, y)) at.add(x);
    expect(at.size).toBeGreaterThan(4);
  });

  test("a plot cleared repaints the boxes over it, and only those", () => {
    runAt(CORNER);
    const g = sitedGround(region, LAND);
    const yard = LAND.plots.findIndex((p) => p.id === "yard");
    const plot = LAND.plots[yard];
    if (plot === undefined) throw new Error("no yard plot");
    const over: Box = { x: plot.x * 16 + 16, y: plot.y * 16 + 16, w: 64, h: 48 };
    const far: Box = { x: -400, y: -400, w: 128, h: 96 };
    const other: Box = { x: 0, y: 0, w: 64, h: 48 };
    const only: Cleared = (n) => n === yard;
    expect(g.key(over, only)).not.toBe(g.key(over, NONE));
    expect(g.key(far, only)).toBe(g.key(far, NONE));
    expect(g.key(other, only)).toBe(g.key(other, NONE));
  });

  test("before its country comes, the yard is drawn as itself and the ground beyond its fence plain; once it comes, every box beyond is the country's and is painted again", () => {
    runAt(CORNER);
    const waiting = sitedGround(null, LAND);
    const open = sitedGround(region, LAND);
    const yard = LAND.plots.findIndex((p) => p.id === "yard");
    const plot = LAND.plots[yard];
    if (plot === undefined) throw new Error("no yard plot");
    const inYard: Box = { x: plot.x * 16 + 16, y: plot.y * 16 + 16, w: 64, h: 48 };
    const beyond: Box = { x: -400, y: -400, w: 128, h: 96 };
    // The yard's own ground, as it is with the country in: the yard does not wait for the country.
    expect(pixels(waiting, inYard, ALL)).toEqual(pixels(open, inYard, ALL));
    // Beyond the fence, one plain colour, never nothing: the grass's.
    const plain = new Set(pixels(waiting, beyond, ALL));
    expect([...plain]).toEqual([pack(waiting.rough(-30, -30, ALL))]);
    expect(waiting.rough(-30, -30, ALL)).toBe(GREEN[2]);
    // The country comes: the box beyond has another key (painted again), and is painted as the country is.
    const [key, revision] = [waiting.key(beyond, ALL), waiting.revision];
    waiting.countryCame(region);
    expect(waiting.key(beyond, ALL)).not.toBe(key);
    expect(waiting.revision).toBeGreaterThan(revision);
    expect(pixels(waiting, beyond, ALL)).toEqual(pixels(open, beyond, ALL));
    expect(waiting.key(beyond, ALL)).toBe(open.key(beyond, ALL));
  });

  test("the same country arriving again changes nothing: land changed since it came keeps its new key, never one from before", () => {
    runAt(CORNER);
    const g = sitedGround(null, LAND);
    g.countryCame(region);
    const near: Box = { x: -128, y: 0, w: 128, h: 96 };
    const first = g.key(near, NONE);
    const [tx, ty] = [CORNER.x / 16, CORNER.y / 16];
    g.changed({ x0: tx - 10, y0: ty, x1: tx - 2, y1: ty + 6 });
    const [changed, revision] = [g.key(near, NONE), g.revision];
    expect(changed).not.toBe(first);
    g.countryCame(region);
    expect([g.key(near, NONE), g.revision]).toEqual([changed, revision]);
  });

  test("land arriving repaints the boxes that read it, and only those", () => {
    runAt(CORNER);
    const g = sitedGround(region, LAND);
    const near: Box = { x: -128, y: 0, w: 128, h: 96 };
    const far: Box = { x: 20_000, y: 20_000, w: 128, h: 96 };
    const [nearWas, farWas, was] = [g.key(near, NONE), g.key(far, NONE), g.revision];
    // A part's land: a box of tiles of the country west of the yard.
    const tx = CORNER.x / 16;
    const ty = CORNER.y / 16;
    g.changed({ x0: tx - 10, y0: ty, x1: tx - 2, y1: ty + 6 });
    expect(g.revision).toBe(was + 1);
    expect(g.key(near, NONE)).not.toBe(nearWas);
    expect(g.key(far, NONE)).toBe(farWas);
  });

  test("through a change of place the country stays where it is in the country: the same place paints the same, by the same key", () => {
    runAt(CORNER);
    const g = sitedGround(region, LAND);
    const box: Box = { x: -400, y: 64, w: 96, h: 48 };
    const [before, keyed] = [pixels(g, box, NONE), g.key(box, NONE)];
    // The yard that runs moves 1,600 pixels east: the same place of the country is 1,600 further west on the page.
    runAt({ x: CORNER.x + 1600, y: CORNER.y });
    const moved = { ...box, x: box.x - 1600 };
    expect(pixels(g, moved, NONE)).toEqual(before);
    expect(g.key(moved, NONE)).toBe(keyed);
    expect(g.key(box, NONE)).not.toBe(keyed);
  });

  test("another yard of yours comes to run (its land stepped onto): over either land, the same place paints the same, by the same key, whether it runs or is laid beside", () => {
    const [home, outpost] = [
      { ...LAND, id: "home-land" },
      { ...LAND, id: "outpost-land" },
    ];
    // The outpost's land lies 500 tiles east of the home's.
    const at = { x: CORNER.x + 8000, y: CORNER.y };
    const laid = (land: typeof home, corner: { x: number; y: number }) => ({
      land,
      at: corner,
      cleared: ALL,
      tag: yoursTag(land),
    });
    runAt(CORNER);
    const g = sitedGround(region, home);
    g.lay([laid(outpost, at)]);
    const boxes: Box[] = [
      { x: 64, y: 64, w: 96, h: 48 },
      { x: 8000 + 64, y: 64, w: 96, h: 48 },
      { x: 8000 - 40, y: 200, w: 96, h: 48 },
    ];
    const before = boxes.map((b) => [pixels(g, b, ALL), g.key(b, ALL)]);
    runAt(at);
    g.run(outpost);
    g.lay([laid(home, CORNER)]);
    expect(g.land).toBe(outpost);
    const after = boxes
      .map((b) => ({ x: b.x - 8000, y: b.y, w: b.w, h: b.h }))
      .map((b) => [pixels(g, b, ALL), g.key(b, ALL)]);
    expect(after).toEqual(before);
  });
});
