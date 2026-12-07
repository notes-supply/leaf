/**
 * A far map's picture (`map/townmap.ts`): made a strip of rows at a time in the time it is given, none
 * begun past it, so opening the far map is never one long frame; and whole, made at once, for a frame
 * that draws it before it is made.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";

import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { mapShape } from "@sequoia-leaf/land";

import { TownPicture } from "./townmap.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
});
afterAll(() => away.take());

const region = (): TownPicture => {
  const shape = mapShape("region", { x: 32_768, y: 32_768 });
  return new TownPicture({ texels: new Uint8Array(shape.side * shape.side), shape });
};

test("the region's picture is made a strip at a time in the time each frame gives it, none begun past it", () => {
  const pic = region();
  expect(pic.made).toBe(false);
  // A clock that moves a millisecond each time it is read, a budget of two: two strips a frame.
  const clock = { t: 0 };
  const tick = (): number => clock.t++;
  let frames = 0;
  while (!pic.step(clock.t + 2, tick)) frames++;
  // 16 rows a strip: the region's side in strips, two a frame.
  expect(frames).toBe(Math.ceil(pic.shape.side / 16 / 2) - 1);
  expect(pic.made).toBe(true);
});

test("a picture drawn before it is made is made whole then", () => {
  const pic = region();
  pic.step(0, () => 1);
  expect(pic.made).toBe(false);
  expect(pic.picture.width).toBe(pic.shape.side);
  expect(pic.made).toBe(true);
});
