/**
 * What of the interface stands over the map (`ui/covers.ts`) is read from the page once, and again only
 * once the interface has changed (`coversMoved`), never each frame: the far rungs ask for it twice a
 * frame (the names placed, and drawn).
 */
import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";

import { coverReads, coversMoved, mapCovers } from "./covers.ts";

/** A part of the interface over the map: shown, 40 by 20 at (10, 10). */
class Part {
  readonly hidden = false;
  getClientRects(): { length: number } {
    return { length: 1 };
  }
  getBoundingClientRect() {
    return { left: 10, top: 10, width: 40, height: 20 };
  }
}
const page = { querySelectorAll: (_q: string): Part[] => [new Part()] };

beforeAll(() => {
  Object.defineProperty(globalThis, "document", { value: page, configurable: true });
  Object.defineProperty(globalThis, "window", { value: { devicePixelRatio: 2 }, configurable: true });
  Object.defineProperty(globalThis, "HTMLElement", { value: Part, configurable: true });
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: () => ({ visibility: "visible" }),
    configurable: true,
  });
});
afterAll(() => {
  for (const k of ["document", "window", "HTMLElement", "getComputedStyle"]) Reflect.deleteProperty(globalThis, k);
});

describe("what covers the map", () => {
  test("is read from the page once over many frames, and again only once the interface has changed", () => {
    const asked = spyOn(page, "querySelectorAll");
    const was = coverReads();
    for (let k = 0; k < 60; k++) {
      expect(mapCovers()).toEqual([{ x0: 20, y0: 20, x1: 100, y1: 60 }]);
      mapCovers();
    }
    expect([coverReads() - was, asked.mock.calls.length]).toEqual([1, 1]);
    coversMoved();
    mapCovers();
    expect([coverReads() - was, asked.mock.calls.length]).toEqual([2, 2]);
  });
});
