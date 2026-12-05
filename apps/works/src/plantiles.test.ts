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

import { layout } from "./layout.ts";
import { makePlan, paintPlan, type Plan } from "./plan.ts";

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

/** A plan at `px` to a tile whose picture's boxes are written down in `boxes` as they are filled. */
function watched(px: number, boxes: Box[]): Plan {
  const p = makePlan(px);
  const fillRect = (x: number, y: number, w: number, h: number): void => {
    boxes.push({ x, y, w, h });
  };
  const g = new Proxy(p.g, { get: (to, name) => (name === "fillRect" ? fillRect : Reflect.get(to, name)) });
  return { ...p, g };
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
  for (const px of [2, 3, 4, 8])
    for (const [name, y] of all) {
      const boxes: Box[] = [];
      paintPlan(watched(px, boxes), y, layout(y));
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
