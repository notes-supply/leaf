/**
 * A gate's sign on the screen (`gate-sign.ts`): its words are never smaller than the page's own. Near in
 * it is drawn as it is; further out it is enlarged by a whole number, so its pixels stay whole.
 */
import { describe, expect, test } from "bun:test";

import { signSize } from "./gate-sign.ts";

describe("a gate's sign", () => {
  test("is enlarged just enough that its letters are as big as the page's words, by a whole number", () => {
    // 2560 by 1440: the page's words 3 screen pixels a letter's pixel; the Yard rung 2 a yard's pixel, near in 4.
    expect([signSize(3, 2), signSize(3, 3), signSize(3, 4), signSize(3, 8)]).toEqual([2, 1, 1, 1]);
    // A phone: the words 4 device pixels a letter's pixel.
    expect([signSize(4, 2), signSize(4, 3), signSize(4, 5)]).toEqual([2, 2, 1]);
    // Further out than a pixel a yard's pixel it grows on, and never shrinks below its own size.
    expect([signSize(3, 1), signSize(1, 6)]).toEqual([3, 1]);
  });
});
