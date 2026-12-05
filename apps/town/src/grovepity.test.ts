import { afterEach, describe, expect, test } from "bun:test";

import { aPage } from "@sequoia-leaf/kit/standin.ts";
import { BANNERS } from "@sequoia-leaf/pulls";

import { pityPlaque } from "./grovepity.ts";
import { pityHint, SHARED, type Showing } from "./pulls.ts";

const first = BANNERS[0];
const banner: Showing | null = first
  ? { id: first.id, until: first.until, name: "Mossback", title: "Mossback", person: null, headliner: first.headliner }
  : null;

/** Each line of a plaque under its count and bar: its classes and its words. */
const lines = (plaque: HTMLElement): [string, string | null][] =>
  [...plaque.childNodes].slice(2).map((n) => [n instanceof HTMLElement ? n.className : "", n.textContent]);

describe("the plaque of pulls towards a top prize", () => {
  let page: { done: () => void } | null = null;
  afterEach(() => {
    page?.done();
    page = null;
  });

  test("says under the count what it means, in one element of its own that a phone's CSS puts away", () => {
    page = aPage();
    expect(banner).not.toBeNull();
    expect(lines(pityPlaque({ top: 34, mid: 0, owed: false }, banner, 1))).toEqual([
      ["k-d grove-pity-how", pityHint(banner, true)],
    ]);
    expect(lines(pityPlaque({ top: 12, mid: 0, owed: false }, null, 1))).toEqual([
      ["k-d grove-pity-how", pityHint(null, true)],
    ]);
  });

  test("with several banners open, says on a banner that its count is all of theirs, and that the next top prize after a lost 50/50 is each banner's own", () => {
    page = aPage();
    expect(lines(pityPlaque({ top: 34, mid: 0, owed: false }, banner, 4))).toEqual([
      ["k-d grove-pity-how", pityHint(banner, true)],
      ["k-read", SHARED],
    ]);
    expect(lines(pityPlaque({ top: 0, mid: 0, owed: true }, banner, 2))).toEqual([
      ["k-d grove-pity-how", pityHint(banner, true)],
      ["k-read", SHARED],
      ["k-read", "The next top prize here is Mossback. On another banner, it is that banner's top prize."],
    ]);
    // The always-open pool's count is its own: it says nothing of the banners' sharing.
    expect(lines(pityPlaque({ top: 12, mid: 0, owed: false }, null, 4))).toEqual([
      ["k-d grove-pity-how", pityHint(null, true)],
    ]);
  });

  test("after a lost 50/50 says who the next top prize is, under what the count means", () => {
    page = aPage();
    expect(lines(pityPlaque({ top: 0, mid: 0, owed: true }, banner, 1))).toEqual([
      ["k-d grove-pity-how", pityHint(banner, true)],
      ["k-read", "The next top prize here is Mossback"],
    ]);
  });
});
