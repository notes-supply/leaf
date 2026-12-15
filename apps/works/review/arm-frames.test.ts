import { test } from "bun:test";

import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

import { armFrames } from "./arm-frames.ts";

test("the Arm keeps its direction in sight through a blocked drop, empty returns and full-speed handoffs at every reach", () => {
  const card = new FakeCard();
  const close = standInCanvases(card);
  try {
    armFrames((c) => card.drawn2d.some((draw) => draw.on === c));
  } finally {
    close();
  }
});
