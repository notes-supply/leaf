/**
 * A far map's picture (`map/townmap.ts`): made a strip of rows at a time in the time it is given, none
 * begun past it, so opening the far map is never one long frame; and whole, made at once, for a frame
 * that draws it before it is made.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";

import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { mapShape } from "@sequoia-leaf/land";

import { texelColours } from "./looks.ts";
import { TownPicture } from "./townmap.ts";

const card = new FakeCard();
const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(card);
});
afterAll(() => away.take());

/** The region's far map: its first 16 rows of one texel, the next 16 of another, the rest of a third. */
const region = (): TownPicture => {
  const shape = mapShape("region", { x: 32_768, y: 32_768 });
  const texels = new Uint8Array(shape.side * shape.side).fill(3);
  texels.fill(1, 0, 16 * shape.side);
  texels.fill(2, 16 * shape.side, 32 * shape.side);
  return new TownPicture({ texels, shape });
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

test("each strip puts its own rows on the picture, in the colours of its texels", () => {
  card.clear();
  const pic = region();
  const clock = { t: 0 };
  pic.step(2, () => clock.t++);
  const puts = card.drawn2d.filter((d) => d.call === "putImageData");
  // Two strips: rows 0 to 15 and 16 to 31, each put where it lies.
  // Where each goes (`dx`, `dy`: the picture's own corner) and which of its rows it puts.
  expect(puts.map((d) => d.args.slice(1))).toEqual([
    [0, 0, 0, 0, pic.shape.side, 16],
    [0, 0, 0, 16, pic.shape.side, 16],
  ]);
  const img = puts[0]?.args[0];
  const data = img instanceof Object && "data" in img && img.data instanceof Uint8ClampedArray ? img.data : null;
  if (data === null) throw new Error("no picture's pixels");
  const px = new Uint32Array(data.buffer);
  const colours = texelColours();
  const side = pic.shape.side;
  expect([px[15 * side], px[16 * side + side - 1], px[32 * side]]).toEqual([colours[1], colours[2], 0]);
});

test("a picture drawn before it is made is made whole then", () => {
  const pic = region();
  pic.step(0, () => 1);
  expect(pic.made).toBe(false);
  expect(pic.picture.width).toBe(pic.shape.side);
  expect(pic.made).toBe(true);
});
