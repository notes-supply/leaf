/**
 * The far map's fences over the town with the most big sites, on the real plan (the seed's base and the
 * town's part, as `bun run pins` keeps them in `.cache/plans`): the capital, 425 sites from 112 to 256
 * tiles a side (on 12-08 the next most was a town of 160, all its sites as large). At every near rung (2 pixels a tile and the
 * driving rung's 4 to 6), no tile waits on its sites and none is left to be drawn whole when the view
 * comes to it: nothing of a site is kept as a picture to be made first (`map/fences.ts` draws a site
 * straight on the tile), and what a tile's fences cost follows the tile, never the size of its sites.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { COUNTRY_SEED, STARTER } from "@sequoia-leaf/country";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Parcel } from "@sequoia-leaf/land";
import { inRepo, keptRegion, keptTown } from "@sequoia-leaf/land/cache";

import { Ahead, type Painting } from "../src/map/ahead.ts";
import type { Scale } from "../src/map/draw.ts";
import { Fences, type Look } from "../src/map/fences.ts";

const CAPITAL = 0;
/** Pixels a tile of the far map a side (`ahead.ts`). */
const T = 256;
/** The near rungs: 2 pixels a tile, and the driving rung on each screen (`drivingPx`: 4 to 6). */
const RUNGS = [2, 4, 5, 6];
/** Each look a site may have near in, so tints are drawn too. */
const LOOKS: readonly Look[] = ["free", "taken", "cannot", "picked", "yours", "coming", "lit"];

const card = new FakeCard();
const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(card);
});
afterAll(() => away.take());

const keeping = inRepo();
const region = keptRegion(STARTER, COUNTRY_SEED, keeping, true);
const sites = keptTown(STARTER, region, CAPITAL, keeping).cuts.map((c) => c.parcel);
const look = (p: Parcel): Look => LOOKS[p.n % LOOKS.length] ?? "free";

/** Whether a stand-in draws what a fence draws on a 2D canvas. */
const draws = (c: object): c is CanvasRenderingContext2D => "fillRect" in c;

/** A 2D canvas that keeps nothing but counts its fills and the pixels they cover. */
function counting(): { g: CanvasRenderingContext2D; fills: number; filled: number } {
  const seen = { fills: 0, filled: 0 };
  const known: Record<string, unknown> = {
    fillRect: (_x: number, _y: number, w: number, h: number) => {
      seen.fills++;
      seen.filled += w * h;
    },
  };
  const g = new Proxy(known, {
    get: (k, name) => (typeof name === "string" && name in k ? k[name] : () => undefined),
    set: () => true,
  });
  if (!draws(g)) throw new Error("not a canvas");
  return {
    g,
    get fills() {
      return seen.fills;
    },
    get filled() {
      return seen.filled;
    },
  };
}

/** The capital's sites a tile at `k` pixels a tile meets, drawn near in on it. */
function drawTile(fences: Fences, g: CanvasRenderingContext2D, k: number, tx: number, ty: number): void {
  const sc = { s: k, c: { x: tx * T, y: ty * T }, w: T, h: T };
  const box = {
    x0: Math.floor((tx * T) / k),
    y0: Math.floor((ty * T) / k),
    x1: Math.ceil(((tx + 1) * T) / k),
    y1: Math.ceil(((ty + 1) * T) / k),
  };
  for (const p of region.layout.sitesIn(box.x0, box.y0, box.x1, box.y1)) fences.near(g, p, look(p), sc, p.n % 6);
}

/** The capital's sites' box, in tiles. */
const capital = {
  x0: Math.min(...sites.map((p) => p.x)),
  y0: Math.min(...sites.map((p) => p.y)),
  x1: Math.max(...sites.map((p) => p.x + p.w)),
  y1: Math.max(...sites.map((p) => p.y + p.h)),
};

describe("the far map's fences over the capital", () => {
  test("it is still the town of the most big sites: over 400, none under 112 tiles a side", () => {
    expect(sites.length).toBeGreaterThan(400);
    expect(Math.min(...sites.map((p) => Math.min(p.w, p.h)))).toBeGreaterThanOrEqual(112);
  });

  test("at every near rung, every tile is drawn with no picture of a site made, and its fences cost what the tile shows of them", () => {
    const fences = new Fences((p) => region.layout.outline(p));
    const made = card.canvases;
    const most = { fills: 0, filled: 0, tiles: 0 };
    for (const k of RUNGS)
      for (let ty = Math.floor((capital.y0 * k) / T); ty * T < capital.y1 * k; ty++)
        for (let tx = Math.floor((capital.x0 * k) / T); tx * T < capital.x1 * k; tx++) {
          const c = counting();
          drawTile(fences, c.g, k, tx, ty);
          most.fills = Math.max(most.fills, c.fills);
          most.filled = Math.max(most.filled, c.filled);
          most.tiles++;
        }
    // The sign's picture at its one size from 3 pixels a tile (`pixels.ts` keeps it): no other canvas.
    expect(card.canvases - made).toBeLessThanOrEqual(1);
    // On 12-08: 28,234 tiles over the four rungs; the most fills a tile made was 966, over 65,708 pixels
    // (a tile is 65,536: a tint, then rails and posts over it). Main made a picture of each site a tile
    // met, up to 1,536 pixels a side at the driving rung, and kept 16 million pixels of them.
    expect(most.tiles).toBeGreaterThan(25_000);
    expect(most.fills).toBeLessThan(2000);
    expect(most.filled).toBeLessThan(2 * T * T);
  });

  test("at the driving rung, a drive across the capital draws every tile ahead: none is drawn whole when the view comes to it", () => {
    const fences = new Fences((p) => region.layout.outline(p));
    const c = counting();
    const p: Painting = {
      px: 1,
      plates: () => [],
      made: () => true,
      got: () => 0,
      draw: (_g, sc) => drawTile(fences, c.g, sc.s, sc.c.x / T, sc.c.y / T),
    };
    const g = Painter.open(makeCanvas(2560, 1440).c, scope());
    if (g === null) throw new Error("no painter");
    // A clock that stands still: every tile fits in a frame's share, so the count is the same on any machine.
    const ahead = new Ahead(() => 0);
    const k = 6;
    // Across the capital's middle, west to east, at a road's pace (72 tiles a second), 60 frames a second.
    const y = Math.round(((capital.y0 + capital.y1) / 2) * k - 720);
    const view = (x: number): Scale => ({ s: k, c: { x: Math.round(x), y }, w: 2560, h: 1440 });
    const x0 = capital.x0 * k;
    for (let t = 0; t < 2000; t += 16) {
      g.begin(null);
      ahead.prepare(g, view(x0), p, 1, t, 4);
      g.end();
    }
    for (let f = 0, x = x0; x < capital.x1 * k - 2560; f++, x += (72 * k) / 60) {
      g.begin(null);
      ahead.frame(g, view(x), p, 1, 2000 + f * 16);
      g.end();
    }
    expect(ahead.counts.ahead).toBeGreaterThan(100);
    expect([ahead.counts.whole, ahead.counts.missing]).toEqual([0, 0]);
  });
});
