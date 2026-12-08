/**
 * Where the rung bar stands (`ui/rungs.ts`): clear of the yard's project card as it is shown, down the
 * middle of the left where nothing shown is in its way; a card hidden by its style (the far rungs, a
 * page with no yard) is nothing in its way.
 */
import { describe, expect, test } from "bun:test";

import { aPage } from "@sequoia-leaf/kit/standin.ts";

import { coverReads, mapCovers, shows } from "./covers.ts";
import { foldLadder, measureRung, placeClear, rungBar, rungHooks, rungName, tellRung } from "./rungs.ts";

/** The card, 300 wide, its bottom at `bottom`. */
const card = (bottom: number) => ({ top: 80, right: 310, bottom });

describe("the rung bar", () => {
  test("stands down the middle of the left where no card is shown, or the card ends above it", () => {
    expect(placeClear(null, 200, 1080, 980)).toBe("");
    expect(placeClear(card(300), 200, 1080, 980)).toBe("");
  });

  test("stands under a card it would meet, where there is room above the tool shelf, else beside it", () => {
    expect(placeClear(card(500), 200, 1080, 980)).toBe("top: 512px; transform: none");
    expect(placeClear(card(800), 200, 1080, 980)).toBe("left: 322px; top: 80px; transform: none");
  });

  test("counts a card made invisible by its style, or its parents', as none", () => {
    const styled = { visibility: "visible" };
    const style = (): string => styled.visibility;
    const panel = { hidden: false, getClientRects: () => [{}] };
    expect(shows(panel, style)).toBe(true);
    styled.visibility = "hidden";
    expect(shows(panel, style)).toBe(false);
    expect(shows({ hidden: true, getClientRects: () => [{}] }, () => "visible")).toBe(false);
    expect(shows({ hidden: false, getClientRects: () => [] }, () => "visible")).toBe(false);
    expect(shows(null, () => "visible")).toBe(false);
  });
});

describe("the rung's name on a phone's folded bar", () => {
  test("names the rung stood at; with no yard here the nearest is Near", () => {
    expect((["yard", "site", "town", "country"] as const).map((r) => rungName(r, false))).toEqual([
      "Yard",
      "Site",
      "Town",
      "Country",
    ]);
    expect([rungName("yard", true), rungName("site", true)]).toEqual(["Near", "Site"]);
  });
});

/** How many times what covers the map has been read, once asked for: read again only where it was told it moved. */
function reads(): number {
  mapCovers();
  return coverReads();
}

describe("the phone's folded ladder", () => {
  test("its button opens it and a rung folds it; Escape folds it first; each change has what covers the map read again", () => {
    const pg = aPage();
    Object.assign(document, { addEventListener: () => {}, querySelectorAll: () => [] });
    Object.defineProperty(globalThis, "window", {
      value: Object.assign(new EventTarget(), { devicePixelRatio: 1 }),
      configurable: true,
    });
    try {
      rungBar();
      const nav = pg.body.kids.find((k) => k.localName === "nav");
      const [now, , site] = nav?.kids ?? [];
      if (nav === undefined || now === undefined || site === undefined) throw new Error("no ladder");
      let was = reads();
      now.dispatchEvent(new Event("click"));
      expect(nav.classList.contains("open")).toBe(true);
      expect(reads()).toBe(was + 1);
      // A rung chosen, the one you are on too: folded, and the covers read again.
      was = reads();
      site.dispatchEvent(new Event("click"));
      expect([nav.classList.contains("open"), reads()]).toEqual([false, was + 1]);
      // Escape with it open folds it, and says it did, before anything else is put away.
      now.dispatchEvent(new Event("click"));
      was = reads();
      expect([foldLadder(), nav.classList.contains("open"), reads()]).toEqual([true, false, was + 1]);
      // Folded already, Escape goes on to what else is open.
      expect(foldLadder()).toBe(false);
    } finally {
      pg.done();
      Reflect.deleteProperty(globalThis, "window");
    }
  });
});

describe("the step beyond the yard", () => {
  test("has what covers the map read again at the next frame's start, once, never in the step's own frame", () => {
    aPage();
    Object.assign(document, { addEventListener: () => {}, querySelectorAll: () => [] });
    Object.defineProperty(globalThis, "window", {
      value: Object.assign(new EventTarget(), { devicePixelRatio: 1 }),
      configurable: true,
    });
    const was = rungHooks.changed;
    const read = { n: 0 };
    rungHooks.changed = () => void read.n++;
    try {
      rungBar();
      tellRung("yard");
      measureRung();
      read.n = 0;
      // Out to the Site rung: the building steps back.
      tellRung("site");
      expect(read.n).toBe(0);
      measureRung();
      measureRung();
      expect(read.n).toBe(1);
    } finally {
      rungHooks.changed = was;
      Reflect.deleteProperty(globalThis, "window");
    }
  });
});
