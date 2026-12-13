/**
 * A town's market street (`marketStreet`): plots just outside its square on its own ground, clear of everything there,
 * nearest first; the same however the country grows.
 */
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { readGrey } from "../tools/png.ts";
import { growNext, type GrownRegion, type RegionData } from "./grow.ts";
import { MARKET_MOST, MARKET_PLOT, type MarketPlot, marketStreet } from "./market.ts";
import { firstRegion, joinRegions } from "./regions.ts";
import { GROUNDS, type Rect, STAND, type World } from "./world.ts";

const DATA = join(import.meta.dir, "../data");
const picture = (f: string): Uint8Array => readGrey(readFileSync(join(DATA, f))).bytes;
const first: RegionData = {
  file: firstRegion(readFileSync(join(DATA, "world.json"), "utf8")),
  ground: picture("ground.png"),
  sites: picture("sites.png"),
  height: picture("height.png"),
};

/** The ground byte at a world tile, from each region's ground as made. */
const groundOf =
  (made: readonly RegionData[]) =>
  (x: number, y: number): number | undefined => {
    for (const m of made) {
      const [ax, ay] = m.file.at;
      const n = m.file.size;
      if (x >= ax && y >= ay && x < ax + n && y < ay + n) return m.ground[(y - ay) * n + (x - ax)];
    }
    return undefined;
  };

const meets = (a: Rect, b: Rect, gap = 0): boolean =>
  a.x - gap < b.x + b.w && b.x - gap < a.x + a.w && a.y - gap < b.y + b.h && b.y - gap < a.y + a.h;

/** Everything a street must keep: each plot on open ground, a tile clear of all else, its footpath walkable. */
function sound(w: World, at: (x: number, y: number) => number | undefined, town: number, plots: readonly MarketPlot[]) {
  const t = w.towns[town];
  if (t === undefined) throw new Error(`no town ${town}`);
  for (const [k, p] of plots.entries()) {
    expect(meets(p, t.square)).toBe(false);
    for (const other of plots.slice(k + 1)) expect(meets(p, other, 1)).toBe(false);
    for (const r of [...w.sites, ...w.features]) expect(meets(p, r, 1)).toBe(false);
    // A stand's picture rises north of its foot (`STAND.reach`): never over a plot.
    for (const s of w.stands)
      expect(meets(p, { x: s.x, y: s.y - STAND[s.kind].reach, w: s.w, h: s.h + STAND[s.kind].reach }, 1)).toBe(false);
    for (let y = p.y; y < p.y + p.h; y++)
      for (let x = p.x; x < p.x + p.w; x++)
        expect(["road", "water", "shallows", "marsh", "face"]).not.toContain(GROUNDS[(at(x, y) ?? 0) & 15]);
    // The door on the plot's side facing the square; the footpath straight from beside it into the square.
    expect([p.x <= p.door.x && p.door.x < p.x + p.w, p.y <= p.door.y && p.door.y < p.y + p.h]).toEqual([true, true]);
    const last = p.path.at(-1);
    if (last === undefined) throw new Error("no footpath");
    expect(meets({ ...last, w: 1, h: 1 }, t.square)).toBe(true);
    expect(p.path.slice(0, -1).some((q) => meets({ ...q, w: 1, h: 1 }, t.square))).toBe(false);
    for (const q of p.path) expect(["water", "shallows", "face"]).not.toContain(GROUNDS[(at(q.x, q.y) ?? 0) & 15]);
  }
}

describe("a town's market street", () => {
  const world = joinRegions([first.file]);
  const at = groundOf([first]);

  it("is 4 to 8 plots of the size that fits round every town of the live seed, nearest the square first", () => {
    for (const [k] of world.towns.entries()) {
      const plots = marketStreet(world, k, at);
      expect(plots.length).toBeGreaterThanOrEqual(4);
      expect(plots.length).toBeLessThanOrEqual(MARKET_MOST);
      expect(plots.every((p) => p.w * p.h === MARKET_PLOT.w * MARKET_PLOT.h)).toBe(true);
      const far = plots.map((p) => p.path.length);
      expect(far).toEqual(far.toSorted((a, b) => a - b));
      sound(world, at, k, plots);
    }
  });

  it("is the same street however the country grows, and a grown region's towns have theirs, sound, on two seeds", () => {
    for (const seed of [3, 7]) {
      const grown: GrownRegion[] = [];
      for (let k = 0; k < 2; k++) grown.push(growNext(seed, [first, ...grown]));
      const made: RegionData[] = [first, ...grown];
      const big = joinRegions(made.map((m) => m.file));
      const bigAt = groundOf(made);
      for (const [k] of world.towns.entries()) expect(marketStreet(big, k, bigAt)).toEqual(marketStreet(world, k, at));
      for (let k = world.towns.length; k < big.towns.length; k++) {
        const plots = marketStreet(big, k, bigAt);
        expect(plots.length).toBeGreaterThanOrEqual(1);
        sound(big, bigAt, k, plots);
      }
    }
  }, 600_000);
});
