import { describe, expect, test } from "bun:test";

import { PHONE } from "./screens.ts";

describe("the page's one measure of a screen", () => {
  test("a card at its own width (440 pixels) takes at most two thirds of a screen past the line", () => {
    const line = Number(/max-width: (\d+)px/.exec(PHONE)?.[1]) + 1;
    expect(440 / line).toBeLessThanOrEqual(2 / 3);
    expect(440 / (line - 1)).toBeGreaterThan(2 / 3);
  });
});
