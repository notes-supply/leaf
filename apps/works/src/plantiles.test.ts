/**
 * A plan's picture (`plan.ts`) paints again only the tiles that change, so a tile must draw nothing
 * past its own pixels: what spilled onto the next would stay there, or not, as that tile was or was not
 * painted since. Held at every scale a plan is drawn at, the map's 2 pixels a tile on a large land
 * (`ui/mapprice.ts`) among them, on yards with every kind the plan draws: lines with their marks
 * (splitters, joiners, a sorter, tunnels' mouths and the tiles they pass under), lamps (pylons),
 * machines, growers lit by the star crystals they hold, cart stops and the depot.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";

import { kind, NONE, step, type Yard } from "@sequoia-leaf/factory";
import { ringOfGrowers } from "@sequoia-leaf/factory/test/growers.ts";
import { junctions, staged } from "@sequoia-leaf/factory/test/yards.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

import { pack } from "./art/ground.ts";
import { layout } from "./layout.ts";
import { makePlan, paintPlan, prepareScale, sheetPlan } from "./plan.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
});
afterAll(() => away.take());

/** A box a plan filled. */
interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Capture both ways a plan can be made. A paint with a deadline uses the same
 * rectangles as later tile changes. The first whole plan puts strips of pixels. */
function picture(y: Yard, px: number, boxes?: Box[], from?: number, sited = false): Uint32Array<ArrayBuffer> {
  const p = makePlan(px, sited);
  const width = y.land.w * px;
  const pixels = new Uint32Array(width * y.land.h * px);
  let colour = 0;
  const fillRect = (x: number, top: number, w: number, h: number): void => {
    boxes?.push({ x, y: top, w, h });
    for (let row = top; row < top + h; row++) pixels.fill(colour, row * width + x, row * width + x + w);
  };
  const putImageData = (image: ImageData, x: number, top: number): void => {
    const start = top * width + x;
    pixels.set(new Uint32Array(image.data.buffer).subarray(0, pixels.length - start), start);
  };
  const g = new Proxy(p.g, {
    get: (to, name) =>
      name === "fillRect" ? fillRect : name === "putImageData" ? putImageData : Reflect.get(to, name),
    set(_to, name, value: unknown) {
      if (name === "fillStyle" && typeof value === "string") colour = pack(value);
      return true;
    },
  });
  const plan = { ...p, g };
  if (from) {
    const source = makePlan(from, sited);
    paintPlan(source, y, layout(y));
    // Stop partway through a strip, then let the next frame and the wheel finish it.
    prepareScale(plan, source, 0);
    prepareScale(plan, source, 0);
    prepareScale(plan, source, Infinity);
  } else paintPlan(plan, y, layout(y), undefined, boxes ? Number.MAX_VALUE : Infinity);
  return pixels;
}

/** The yards: a large one with tunnels, splitters, joiners and pylons; junctions with a sorter and cart stops; growers lit. */
function yards(): readonly (readonly [string, Yard])[] {
  const growers = ringOfGrowers();
  for (let t = 0; t < 600; t++) step(growers);
  return [
    ["large", staged("large")],
    ["junctions", junctions()],
    ["growers", growers],
  ];
}

test("a plan's tile draws within its own pixels at every scale, 2 pixels a tile too, for every kind it draws", () => {
  const all = yards();
  const kinds = new Set<number>(all.flatMap(([, y]) => [...y.kind].filter((k) => k !== NONE)));
  const drawn = [
    "pylon",
    "tunnel",
    "splitter",
    "joiner",
    "sorter",
    "stop",
    "grower",
    "gatherer",
    "mill",
    "depot",
  ] as const;
  for (const k of drawn) expect([k, kinds.has(kind(k))]).toEqual([k, true]);
  for (const px of [2, 3, 4, 6, 8])
    for (const [name, y] of all) {
      const boxes: Box[] = [];
      const changed = picture(y, px, boxes);
      expect(picture(y, px)).toEqual(changed);
      expect(picture(y, px, undefined, px === 2 ? 3 : 2)).toEqual(changed);
      expect(boxes.length).toBeGreaterThan(y.land.w * y.land.h);
      const across = boxes.filter(
        (b) =>
          b.w > 0 &&
          b.h > 0 &&
          (Math.floor(b.x / px) !== Math.floor((b.x + b.w - 1) / px) ||
            Math.floor(b.y / px) !== Math.floor((b.y + b.h - 1) / px)),
      );
      expect([name, px, across.slice(0, 3)]).toEqual([name, px, []]);
    }
});

test("a sheet matches a canvas with and without the country, even when the wheel overtakes the paint", () => {
  for (const [, y] of yards()) {
    const L = layout(y);
    for (const sited of [false, true]) {
      const source = sheetPlan(4, y.land, sited);
      paintPlan(source, y, L);
      for (const px of [2, 3, 4, 6, 8]) {
        const plan = sheetPlan(px, y.land, sited);
        prepareScale(plan, source, 0);
        const pic = paintPlan(plan, y, L);
        expect(new Uint32Array(pic.data.buffer)).toEqual(picture(y, px, [], undefined, sited));
      }
    }
  }
});
