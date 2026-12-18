import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";

import { coverBoxes, coverReads, coversMoved } from "./covers.ts";
import { placeFeed } from "./feed-place.ts";
import { measureHud } from "./measure.ts";

/** A part of the interface over the map: shown, 40 by 20 at (10, 10). */
class Part {
  hidden = false;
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
      expect(coverBoxes()).toEqual([{ x: 10, y: 10, w: 40, h: 20 }]);
      coverBoxes();
    }
    expect([coverReads() - was, asked.mock.calls.length]).toEqual([1, 1]);
    coversMoved();
    coverBoxes();
    expect([coverReads() - was, asked.mock.calls.length]).toEqual([2, 2]);
  });

  test("a feed line moves clear of the map controls once they are laid out", () => {
    const feed = { childElementCount: 1, offsetWidth: 300, offsetHeight: 60, style: { left: "", bottom: "" } };
    const bar = Object.assign(new Part(), {
      hidden: true,
      getBoundingClientRect: () => ({ left: 0, top: 700, width: 1280, height: 100 }),
    });
    const was = { all: page.querySelectorAll, window: Reflect.get(globalThis, "window") };
    Object.assign(page, {
      querySelectorAll: () => [bar],
      querySelector: (q: string) => (q === "#feed" ? feed : null),
      body: { classList: { contains: (c: string) => c === "on-map" } },
    });
    Object.defineProperty(globalThis, "window", {
      value: { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 800 },
      configurable: true,
    });
    coversMoved();
    placeFeed();
    expect(feed.style.bottom).toBe("16px");
    bar.hidden = false;
    coversMoved();
    measureHud();
    expect(feed.style.bottom).toBe("108px");
    Object.assign(page, { querySelectorAll: was.all });
    Object.defineProperty(globalThis, "window", { value: was.window, configurable: true });
  });
});
