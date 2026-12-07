/**
 * The far map's sheets (`map/ahead.ts`): one made ahead for a rung the view is likely to step to
 * (`prepare`, a short strip a frame) is shown whole when the view comes, and nothing is drawn whole at
 * once then, nor again when something else of the map changes after it was made with its land.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";

import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { Ahead, type Painting } from "./ahead.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
});
afterAll(() => away.take());

/** A map whose land is all made, drawn as nothing: the sheets' own work alone. */
const painting: Painting = { draw: () => {}, plates: () => [], made: () => true, px: 1 };
const view = { s: 6, c: { x: 192_000, y: 194_000 }, w: 2560, h: 1440 };

test("a sheet made ahead for the driving rung is shown when the view comes, and nothing is drawn whole", () => {
  const g = Painter.open(makeCanvas(2560, 1440).c, scope());
  if (g === null) throw new Error("no painter");
  const ahead = new Ahead();
  // The near view's frames, the trap called: a short strip each.
  let frames = 0;
  for (let t = 0; ahead.counts.ahead === 0 && frames < 200; t += 16, frames++) ahead.prepare(g, view, painting, 1, t);
  expect(ahead.counts).toEqual({ whole: 0, ahead: 1 });
  // The view comes, the map since changed (a town's part came: version 2), its land all made: shown as made, nothing drawn whole.
  ahead.frame(g, view, painting, 2, 4000, true);
  expect(ahead.counts.whole).toBe(0);
  // Drawn again for the change a strip at a time over the next frames.
  for (let t = 4300; t < 8000; t += 16) ahead.frame(g, view, painting, 2, t);
  expect(ahead.counts).toEqual({ whole: 0, ahead: 2 });
});

test("with no sheet made ahead, the first frame at the rung draws one whole, as before", () => {
  const g = Painter.open(makeCanvas(2560, 1440).c, scope());
  if (g === null) throw new Error("no painter");
  const ahead = new Ahead();
  ahead.frame(g, view, painting, 1, 0, true);
  expect(ahead.counts).toEqual({ whole: 1, ahead: 0 });
});
