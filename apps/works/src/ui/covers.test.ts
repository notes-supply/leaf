/**
 * What of the interface stands over the map (`ui/covers.ts`) is read from the page once, and again only
 * once the interface has changed (`coversMoved`), never each frame: the far rungs ask for it twice a
 * frame (the names placed, and drawn). And what keeps clear of it (the corner feed) is placed again once
 * the page is laid out after it changed.
 */
import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";

import { coverReads, coversMoved, mapCovers } from "./covers.ts";

// The rung bar's module draws onto canvases made as the page's modules load: a document whose canvases keep nothing.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { measureRung, tellRung } = await import("./rungs.ts");
const { placeFeed } = await import("./feed-place.ts");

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
      expect(mapCovers()).toEqual([{ x0: 20, y0: 20, x1: 100, y1: 60 }]);
      mapCovers();
    }
    expect([coverReads() - was, asked.mock.calls.length]).toEqual([1, 1]);
    coversMoved();
    mapCovers();
    expect([coverReads() - was, asked.mock.calls.length]).toEqual([2, 2]);
  });

  test("told the same rung four times a second (the bar's refresher), is read once; a new rung, once more", () => {
    const was = coverReads();
    for (let k = 0; k < 60; k++) {
      tellRung("town");
      mapCovers();
    }
    expect(coverReads() - was).toBe(1);
    tellRung("country");
    mapCovers();
    expect(coverReads() - was).toBe(2);
  });

  test("a feed line said before the country's bar was laid out is placed clear of it once the page is laid out after the bar came", () => {
    const feed = { childElementCount: 1, offsetWidth: 300, offsetHeight: 60, style: { left: "", bottom: "" } };
    // The country's bar across the foot of a screen 1280 by 800, not laid out yet when the line is said.
    const bar = Object.assign(new Part(), {
      hidden: true,
      getBoundingClientRect: () => ({ left: 0, top: 700, width: 1280, height: 100 }),
    });
    const was = { all: page.querySelectorAll, window: Reflect.get(globalThis, "window") };
    Object.assign(page, {
      querySelectorAll: () => [bar],
      querySelector: (q: string) => (q === "#feed" ? feed : null),
      body: { classList: { contains: (c: string) => c === "far" } },
    });
    Object.defineProperty(globalThis, "window", {
      value: { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 800 },
      configurable: true,
    });
    coversMoved();
    placeFeed();
    expect(feed.style.bottom).toBe("16px");
    // The bar comes (`ui/abroad.ts` says so); the frame is drawn, the page laid out: the feed stands above it.
    bar.hidden = false;
    coversMoved();
    measureRung();
    expect(feed.style.bottom).toBe("108px");
    Object.assign(page, { querySelectorAll: was.all });
    Object.defineProperty(globalThis, "window", { value: was.window, configurable: true });
  });
});
