import { expect, test } from "bun:test";

import { hudLayout, measureAgain, measureHud } from "./measure.ts";

test("the HUD measures changes together and leaves a steady frame alone", () => {
  let reads = 0;
  const previous = hudLayout.changed;
  hudLayout.changed = () => {
    reads++;
  };
  try {
    measureAgain();
    measureAgain();
    measureHud();
    expect(reads).toBe(1);
    for (let i = 0; i < 60; i++) measureHud();
    expect(reads).toBe(1);
    measureAgain();
    measureHud();
    expect(reads).toBe(2);
  } finally {
    hudLayout.changed = previous;
  }
});
