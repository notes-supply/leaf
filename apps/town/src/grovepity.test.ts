import { afterEach, describe, expect, test } from "bun:test";

import { aPage } from "@sequoia-leaf/kit/standin.ts";
import { BANNERS } from "@sequoia-leaf/pulls";

import { pityPlaque } from "./grovepity.ts";
import { pityHint, type Showing } from "./pulls.ts";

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
    expect(lines(pityPlaque({ top: 34, mid: 0, owed: false }, banner, true))).toEqual([
      ["k-d grove-pity-how", pityHint(banner, true)],
    ]);
    expect(lines(pityPlaque({ top: 12, mid: 0, owed: false }, null, true))).toEqual([
      ["k-d grove-pity-how", pityHint(null, true)],
    ]);
  });

  test("after a lost 50/50 says who the next top prize is, under what the count means", () => {
    page = aPage();
    expect(lines(pityPlaque({ top: 0, mid: 0, owed: true }, banner, true))).toEqual([
      ["k-d grove-pity-how", pityHint(banner, true)],
      ["k-read", "The next top prize here is Mossback"],
    ]);
  });
});
