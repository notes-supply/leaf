/**
 * The map's names far out (`map/plates.ts`, `map/ahead.ts`): placed on a sheet as it is made but drawn
 * over the markers each frame, each its own picture, its foot's middle where the plate was placed, the
 * sheet's corner moved to where the view has it.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { clearOf, drawPlaced, placePlates, plateAt, platePicture, plateWork } from "./plates.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
});
afterAll(() => away.take());

test("a placed plate is drawn as its own picture, its foot's middle where it was placed, moved with the sheet", () => {
  const drawn: { pic: unknown; x: number; y: number }[] = [];
  const pen: Pen = { rect: () => {}, pic: (pic, x, y) => void drawn.push({ pic, x, y }) };
  const placed = [
    { x: 300, y: 200, text: "Guild Town", gold: true },
    { x: 80, y: 60, text: "Fox Meadow", gold: false },
  ];
  drawPlaced(pen, placed, 2, -50, 30);
  const [town, home] = [platePicture("Guild Town", true, 2), platePicture("Fox Meadow", false, 2)];
  expect(drawn).toEqual([
    { pic: town, x: Math.round(-50 + 300 - town.width / 2), y: 30 + 200 - town.height },
    { pic: home, x: Math.round(-50 + 80 - home.width / 2), y: 30 + 60 - home.height },
  ]);
  // The same plate is the same picture, made once.
  expect(platePicture("Guild Town", true, 2)).toBe(town);
  expect(platePicture("Guild Town", false, 2)).not.toBe(town);
});

/** A town's name at a place, with where else it may stand. */
const town = (text: string, x: number, y: number, alts: { x: number; y: number }[] = []) =>
  ({ x, y, text, gold: true, rank: 0, alts, of: { town: x } }) as const;
/** A canvas's pen for measuring words, once the stand-in canvases are there. */
const pen = () => makeCanvas(1, 1).g;

describe("placing the map's names", () => {
  test("where two towns' names would meet, the one nearer the middle of the picture is placed; the other at its next free place", () => {
    // Two towns' names on one spot, the second nearer the middle (500, 300); the first may also stand above its square.
    const placed = placePlates(
      pen(),
      [town("Broadfield", 494, 300, [{ x: 494, y: 250 }]), town("Thornridge", 500, 300)],
      2,
      1000,
      600,
    );
    expect(placed.map((p) => [p.text, p.x, p.y])).toEqual([
      ["Thornridge", 500, 300],
      ["Broadfield", 494, 250],
    ]);
  });

  test("a name with nowhere free is left off, and none is placed over what is kept clear (the interface over the map)", () => {
    const kept = [{ x0: 0, y0: 200, x1: 200, y1: 400 }];
    const placed = placePlates(
      pen(),
      [town("Westby", 100, 300), town("Elmwood", 100, 300, [{ x: 400, y: 300 }])],
      2,
      1000,
      600,
      kept,
    );
    expect(placed.map((p) => [p.text, p.x])).toEqual([["Elmwood", 400]]);
  });

  test("a press on a name finds what it names; drawn, a name keeps clear of you, at its next place where that is clear of the names drawn before it", () => {
    const g = pen();
    const [mid] = placePlates(g, [town("Guild Town", 500, 300, [{ x: 500, y: 200 }])], 2, 1000, 600);
    if (mid === undefined) throw new Error("not placed");
    expect(plateAt(g, [mid], 2, 500, 290)?.of).toEqual({ town: 500 });
    expect(plateAt(g, [mid], 2, 500, 150)).toBeNull();
    // You stand on its first place: it is drawn at its next.
    const you = [{ x0: 480, y0: 280, x1: 520, y1: 320 }];
    expect(clearOf(mid, 100, 2, 0, 0, you)).toEqual({ x: 500, y: 200 });
    // Its next is taken by a name drawn before it: moved aside out of you instead.
    const drawn = [{ x0: 400, y0: 170, x1: 600, y1: 210 }];
    const aside = clearOf(mid, 100, 2, 0, 0, you, drawn);
    expect([aside?.y, aside !== null && (aside.x < 480 - 50 || aside.x > 520 + 50)]).toEqual([300, true]);
    // Nowhere clear (you, and names drawn before it all round): not drawn, waiting for room.
    const all = [{ x0: 0, y0: 0, x1: 1000, y1: 600 }];
    expect(clearOf(mid, 100, 2, 0, 0, you, all)).toBeNull();
  });

  test("moved aside out of the interface, a name never goes past the screen's edge: at the left edge, out of the ladder to its right", () => {
    const g = pen();
    // A name 120 pixels wide at 100 across, under a ladder 50 to 480 across down the left of a screen 1080 wide.
    const [edge] = placePlates(g, [town("Hazelshaw", 100, 300)], 2, 1080, 600);
    if (edge === undefined) throw new Error("not placed");
    const ladder = [{ x0: 50, y0: 200, x1: 480, y1: 400 }];
    const at = clearOf(edge, 120, 2, 0, 0, ladder, [], 1080);
    // Aside to the ladder's right, never to its left, off the screen.
    expect(at !== null && at.x - 60 - 2 >= 480).toBe(true);
  });
});

test("where each name goes is worked out when the view or what it keeps clear of changes, and drawn from that each frame", () => {
  const drawn: number[] = [];
  const g: Pen = { rect: () => {}, pic: (_pic, x) => void drawn.push(x) };
  const placed = [
    { x: 300, y: 200, text: "Guild Town", gold: true },
    { x: 80, y: 60, text: "Fox Meadow", gold: false },
  ];
  const you = [{ x0: 280, y0: 170, x1: 320, y1: 210 }];
  const was = plateWork.feet;
  for (let k = 0; k < 60; k++) drawPlaced(g, placed, 2, 0, 0, [...you]);
  expect([plateWork.feet - was, drawn.length]).toEqual([1, 120]);
  // The view moved: once more; then still again, none.
  for (let k = 0; k < 60; k++) drawPlaced(g, placed, 2, k === 0 ? 0 : 5, 0, [...you]);
  expect(plateWork.feet - was).toBe(2);
  // What it keeps clear of moved (you walked): once more.
  drawPlaced(g, placed, 2, 5, 0, [{ x0: 0, y0: 0, x1: 10, y1: 10 }]);
  expect(plateWork.feet - was).toBe(3);
});
