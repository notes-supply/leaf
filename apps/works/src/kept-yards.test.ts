import { expect, spyOn, test } from "bun:test";

import { create } from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { groundOf, HALF_YARD, layNeighbours } from "./kept-yards.ts";
import { floorOn } from "./made-ground.ts";
import { origin } from "./origin.ts";
import type { StillDrawn } from "./stills/drawn.ts";

function yard(x: number, width = 128): StillDrawn {
  const at = origin();
  return {
    at: { x: at.x + x, y: at.y },
    yard: create({ land: bareLand(width, 128, [], [12, 4]), tier: 4, seed: 1 }),
    tag: "view" + x,
    t: 0,
    lead: 0,
    runs: false,
    art: null,
  };
}

test("once the first yard spends the frame the next yard waits, including its layout", () => {
  const stop = standInCanvases(new FakeCard());
  const life = scope();
  let time = 0;
  const now = spyOn(performance, "now").mockImplementation(() => time);
  try {
    const p = must(Painter.open(document.createElement("canvas"), life), "painter");
    const a = yard(0);
    const b = yard(2048);
    const rev = b.yard.rev;
    let reads = 0;
    Object.defineProperty(b.yard, "rev", {
      get() {
        reads++;
        return rev;
      },
    });
    const slow = () => {
      time += 20;
      return true;
    };
    groundOf(a.yard.land).drawThings = slow;
    groundOf(b.yard.land).drawThings = slow;
    const frame = (stills: StillDrawn[]) =>
      layNeighbours(
        p,
        { x: 0, y: 0, w: 4095, h: 2047 },
        stills,
        () => {},
        () => {},
        HALF_YARD,
      );
    frame([a, b]);
    expect(reads).toBe(0);
    frame([b]);
    expect(reads).toBeGreaterThan(0);
    frame([]);
  } finally {
    now.mockRestore();
    life.close();
    stop();
  }
});

test("panning and zooming keep full detail above 8 pixels per tile and clip the last part without seams", () => {
  const stop = standInCanvases(new FakeCard());
  const life = scope();
  const now = spyOn(performance, "now").mockReturnValue(0);
  try {
    const p = must(Painter.open(document.createElement("canvas"), life), "painter");
    p.custom((gl) => {
      gl.getSupportedExtensions = () => ["KHR_parallel_shader_compile"];
    });
    const floor = floorOn(p);
    floor.ready = () => true;
    floor.draw = () => true;
    const d = yard(0, 47);
    groundOf(d.yard.land).drawThings = () => true;
    const baked: number[] = [];
    const drawn: [number, number, number, number][] = [];
    p.from = (_src, _sx, _sy, w, h, x, y) => void drawn.push([x, y, w, h]);
    p.shrink = (_src, x, y, w, h) => void drawn.push([x, y, w, h]);
    const view = { x: 0, y: 0, w: 511, h: 255 };
    const show = (x: number, k = HALF_YARD) => {
      drawn.length = 0;
      layNeighbours(
        p,
        { ...view, x },
        [d],
        (_d, box) => baked.push(box.x),
        () => {},
        k,
      );
      return drawn;
    };
    const first: typeof drawn = [
      [0, 0, 128, 128],
      [128, 0, 128, 128],
    ];
    expect(show(0)).toEqual(first);
    expect(show(0)).toEqual(first);
    expect(show(256)).toEqual([
      [128, 0, 120, 128],
      [0, 0, 128, 128],
    ]);
    expect(show(0)).toEqual(first);
    expect(baked).toEqual([0, 256, 512]);
    // The full-size parts are eight tiles across. At the right edge only seven remain.
    for (let tile = 9; tile < 16; tile++) {
      const row = (y: number): typeof drawn =>
        [0, 8, 16, 24].map((x) => {
          const tiles = x === 24 ? 7 : 8;
          return [x * tile, y * tile, tiles * tile, 8 * tile];
        });
      const parts = show(256, tile / 16);
      expect(parts.toSorted(([x, y], [a, b]) => y - b || x - a)).toEqual([...row(0), ...row(8)]);
      expect(baked).toHaveLength(3 + 8);
    }
    // At 16 the yard is drawn live. Crossing the boundary twice must not empty it again.
    const empty = (k: number, live = false) =>
      layNeighbours(
        p,
        view,
        [],
        () => {},
        () => {},
        k,
        live ? d.yard : undefined,
      );
    empty(1, true);
    expect(show(256, 15 / 16)).toHaveLength(8);
    expect(show(0)).toEqual(first);
    expect(baked).toHaveLength(3 + 8);
    empty(1);
    empty(HALF_YARD);
  } finally {
    now.mockRestore();
    life.close();
    stop();
  }
});
