import { afterEach, describe, expect, test } from "bun:test";

import { aPage } from "@sequoia-leaf/kit/standin.ts";
import { BANNERS, RATES } from "@sequoia-leaf/pulls";

import { FAQ_TITLE } from "./grovefaq.ts";
import { pityPlaque } from "./grovepity.ts";
import type { Showing } from "./pulls.ts";

const first = BANNERS[0];
const banner: Showing | null = first
  ? { id: first.id, until: first.until, name: "Mossback", title: "Mossback", person: null, headliner: first.headliner }
  : null;
const nothing = (): void => undefined;

/** Each line of a plaque after its count, bar and "?": its classes and its words. */
const lines = (plaque: HTMLElement): [string, string | null][] =>
  [...plaque.childNodes].slice(3).map((n) => [n instanceof HTMLElement ? n.className : "", n.textContent]);

describe("the plaque of pulls towards a top prize", () => {
  let page: { done: () => void } | null = null;
  afterEach(() => {
    page?.done();
    page = null;
  });

  test("has a small ? in the count's own row, named for whoever cannot see it, that asks for the questions", () => {
    page = aPage();
    let asked = 0;
    const plaque = pityPlaque({ top: 34, mid: 0, owed: false }, banner, 1, () => asked++);
    const [count, bar, ask] = [...plaque.childNodes].filter((n) => n instanceof HTMLElement);
    expect([...(count?.childNodes ?? [])].map((n) => n.textContent).join("")).toBe(
      `Top prize: 34 of ${RATES.top.certainAt}`,
    );
    expect(bar?.className).toBe("k-bar");
    expect(ask?.className).toBe("k-btn blue icon sm grove-pity-faq");
    expect(ask?.textContent).toBe("?");
    expect(ask?.getAttribute("aria-label")).toBe(FAQ_TITLE);
    expect(ask?.getAttribute("data-keep")).toBe("faq");
    ask?.dispatchEvent(new Event("click"));
    expect(asked).toBe(1);
  });

  test("says nothing under the count until a 50/50 is lost: what it means is behind the ?", () => {
    page = aPage();
    for (const open of [1, 4]) {
      expect(lines(pityPlaque({ top: 34, mid: 0, owed: false }, banner, open, nothing))).toEqual([]);
      expect(lines(pityPlaque({ top: 12, mid: 0, owed: false }, null, open, nothing))).toEqual([]);
    }
    expect(lines(pityPlaque({ top: 12, mid: 0, owed: false }, null, 0, nothing))).toEqual([]);
  });

  test("after a lost 50/50 says who the next top prize is, and with other banners open, that theirs is their own", () => {
    page = aPage();
    expect(lines(pityPlaque({ top: 0, mid: 0, owed: true }, banner, 1, nothing))).toEqual([
      ["k-read", "The next top prize here is Mossback"],
    ]);
    expect(lines(pityPlaque({ top: 0, mid: 0, owed: true }, banner, 4, nothing))).toEqual([
      ["k-read", "The next top prize here is Mossback. On another banner, it is that banner's top prize."],
    ]);
  });
});
