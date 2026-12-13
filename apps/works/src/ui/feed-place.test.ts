/**
 * Near in, the corner feed stands where the page's style puts it, unless the tools or the line over
 * them stand there, as a long row of tools does on a wide screen: then above them. What Leaf refused
 * is said in the feed, and must be read, not drawn under the tools.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { placeFeed } from "./feed-place.ts";

interface Rect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}
/** A part of the page laid out at `r`, shown unless `visibility` says otherwise. */
const part = (r: Rect, visibility = "visible") => ({
  hidden: false,
  visibility,
  getClientRects: () => ({ length: 1 }),
  getBoundingClientRect: () => r,
});

// The page 1376 by 900, as a member's tablet had it: the feed in its corner at the foot, on the left.
const feed = {
  ...part({ left: 8, top: 812, width: 300, height: 80 }),
  childElementCount: 1,
  style: { left: "", bottom: "" },
};
/** Twenty-two tools, and the line over them as wide: they reach the feed's corner. */
const wide = {
  dock: part({ left: 153, top: 814, width: 1070, height: 78 }),
  hand: part({ left: 153, top: 746, width: 1070, height: 64 }),
};
/** Eight tools in the middle, and the line over them: the corner is clear. */
const narrow = {
  dock: part({ left: 500, top: 814, width: 376, height: 78 }),
  hand: part({ left: 438, top: 746, width: 500, height: 64 }),
};
const country: Record<string, ReturnType<typeof part>> = {};
const parts: { dock: ReturnType<typeof part>; hand: ReturnType<typeof part> } = { ...wide };

beforeAll(() => {
  const page = {
    querySelector: (q: string) => ({ "#feed": feed, "#dock": parts.dock, "#hand": parts.hand, ...country })[q] ?? null,
    body: { classList: { contains: () => false } },
  };
  Object.defineProperty(globalThis, "document", { value: page, configurable: true });
  Object.defineProperty(globalThis, "window", { value: { innerWidth: 1376, innerHeight: 900 }, configurable: true });
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: (e: { visibility: string }) => ({ visibility: e.visibility }),
    configurable: true,
  });
});
afterAll(() => {
  for (const k of ["document", "window", "getComputedStyle"]) Reflect.deleteProperty(globalThis, k);
});

describe("the corner feed, near in", () => {
  test("under a long row of tools stands above them and the line over them, and back in its corner once they are short", () => {
    Object.assign(parts, wide);
    placeFeed();
    // Over the line's top (746), less the gap: 900 - 738.
    expect(feed.style).toEqual({ left: "8px", bottom: "162px" });
    Object.assign(parts, narrow);
    placeFeed();
    expect(feed.style).toEqual({ left: "", bottom: "" });
  });

  test("after Build here and Home, clears both the country card and the cat above it", () => {
    Object.assign(parts, { dock: part(narrow.dock.getBoundingClientRect(), "hidden") });
    country[".c-dock"] = part({ left: 0, top: 714, width: 412, height: 186 });
    country["#cat"] = part({ left: 10, top: 681, width: 28, height: 36 });
    country["#cat .ask"] = part({ left: 44, top: 670, width: 24, height: 24 });
    placeFeed();
    expect(feed.style.bottom).toBe("238px");
    for (const q of Object.keys(country)) delete country[q];
    placeFeed();
    expect(feed.style.bottom).toBe("");
  });

  test("stays where the page's style puts it while the tools are not shown (out of the gate)", () => {
    Object.assign(parts, { dock: part({ left: 153, top: 814, width: 1070, height: 78 }, "hidden"), hand: wide.hand });
    placeFeed();
    expect(feed.style).toEqual({ left: "", bottom: "" });
  });
});
