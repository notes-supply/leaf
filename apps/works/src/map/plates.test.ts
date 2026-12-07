/**
 * The map's names far out (`map/plates.ts`, `map/ahead.ts`): placed on a sheet as it is made but drawn
 * over the markers each frame, each its own picture, its foot's middle where the plate was placed, the
 * sheet's corner moved to where the view has it.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";

import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

import { drawPlaced, platePicture } from "./plates.ts";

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
