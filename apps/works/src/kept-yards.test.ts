import { expect, spyOn, test } from "bun:test";

import { create } from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { DRAWN_BACK, groundOf, layNeighbours } from "./kept-yards.ts";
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
        DRAWN_BACK,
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

test("the 8 pixel view keeps its centre-first pictures and clips the last part on a pan", () => {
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
    const drawn: number[][] = [];
    p.from = (_src, _sx, _sy, w, h, x, y) => void drawn.push([x, y, w, h]);
    p.stretchFrom = (_src, _sx, _sy, _w, _h, x, y, w, h) => void drawn.push([x, y, w, h]);
    const show = (x: number, k = DRAWN_BACK.k) => {
      drawn.length = 0;
      layNeighbours(
        p,
        { x, y: 0, w: 511, h: 255 },
        [d],
        (_d, box) => baked.push(box.x),
        () => {},
        { scale: DRAWN_BACK.scale, k },
      );
      return drawn;
    };
    const first = [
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
    // Every intermediate zoom uses the very same parts, without a gap
    // between them or any overshoot on the last, clipped part.
    for (let tile = 9; tile < 16; tile++) {
      expect(show(256, tile / 16)).toEqual([
        [16 * tile, 0, 15 * tile, 16 * tile],
        [0, 0, 16 * tile, 16 * tile],
      ]);
    }
    expect(baked).toEqual([0, 256, 512]);
    layNeighbours(
      p,
      { x: 0, y: 0, w: 511, h: 255 },
      [],
      () => {},
      () => {},
      DRAWN_BACK,
    );
  } finally {
    now.mockRestore();
    life.close();
    stop();
  }
});
