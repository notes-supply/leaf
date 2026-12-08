/**
 * The card on the stand-in page (`standin.ts`), through the page's own deck: a card drawn again
 * stays where it is, the same node on the page, so it is never on the page without its place.
 */
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";

import {
  canvasCard,
  close,
  deck,
  moveCard,
  pick,
  pinnedBeside,
  point,
  refresh,
  register,
  shown as cardUp,
  surface,
} from "./card.ts";
import { el } from "./dom.ts";
import { aPage, Part } from "./standin.ts";

/** The window the card is placed in: 1280 by 800, where a finger's card is no sheet. */
const WINDOW = { innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false }) };

const shown = { page: null as ReturnType<typeof aPage> | null };
beforeEach(() => {
  shown.page = aPage();
  Object.defineProperty(globalThis, "window", { value: WINDOW, configurable: true });
});
afterEach(() => {
  close();
  shown.page?.done();
  Reflect.deleteProperty(globalThis, "window");
});

/** The words of an element and of everything it holds. */
const words = (at: Part): string => at.textContent + at.kids.map(words).join(" ");
/** Whether an element is a card. */
const isCard = (at: Part): boolean => at.className.split(" ").includes("k-info");
/** The cards on the page. */
const cards = (body: Part): Part[] => body.kids.filter(isCard);

describe("a card drawn again", () => {
  test("as what it says changes, four times a second, keeps its node and its place: no card goes on the page without one", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    const said = { n: 0 };
    register("gauge", () => ({ name: "Gauge", tag: `Holds ${said.n}` }));
    // Clicked on a canvas, beside the tile at 600, 300: pinned, and placed.
    pick("gauge:1", 600, 300, 32, 32);
    const [card] = cards(page.body);
    if (!card) throw new Error("no card");
    const place = card.style.transform;
    expect(place).toMatch(/^translate\(/);
    page.put.length = 0;
    for (let i = 1; i <= 8; i++) {
      said.n = i;
      refresh();
      // Nothing put on the page is a card without its place.
      expect(page.put.filter((p) => isCard(p.part) && p.transform === "").length).toBe(0);
      expect(cards(page.body)).toEqual([card]);
      expect(card.style.transform).toBe(place);
      expect(words(card)).toContain(`Holds ${i}`);
    }
  });
  test("a framed canvas replaces a hover in one draw and moves the same card without measuring it", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    const target = el("canvas");
    const observer = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
    Object.defineProperty(globalThis, "ResizeObserver", {
      configurable: true,
      value: class {
        observe(): void {}
        disconnect(): void {}
      },
    });
    surface(target, true);
    const render = spyOn(deck.view, "render");
    try {
      register("gauge", (id) => ({ name: `Gauge ${id}` }));
      point("gauge:1", 600, 300, 32, 32);
      const [card] = cards(page.body);
      if (!card) throw new Error("no card");
      const rect = spyOn(card, "getBoundingClientRect");
      const place = card.style.transform;
      point("gauge:1", 580, 300, 32, 32);
      expect(cards(page.body)[0]).toBe(card);
      expect(card.style.transform).not.toBe(place);
      expect(rect).not.toHaveBeenCalled();
      render.mockClear();
      point("gauge:2", 580, 300, 32, 32);
      expect(render.mock.calls.map(([o]) => o?.stack)).toEqual([["gauge:2"]]);
      expect(cards(page.body).map(words)).toEqual([expect.stringContaining("Gauge 2")]);
      point(null, 0, 0);
      expect(cards(page.body)).toEqual([]);
    } finally {
      point(null, 0, 0);
      render.mockRestore();
      surface(target);
      if (observer) Object.defineProperty(globalThis, "ResizeObserver", observer);
      else Reflect.deleteProperty(globalThis, "ResizeObserver");
    }
  });
  test("as a sheet, after it passed by as a floating card, keeps no floating place on its node", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    // A screen where a finger's card is a sheet.
    Object.defineProperty(globalThis, "window", { value: { ...WINDOW, matchMedia: () => ({ matches: true }) } });
    register("gauge", () => ({ name: "Gauge" }));
    // A mouse rests on a thing: its passing card, placed beside it.
    const at = { x: 600, y: 300, w: 32, h: 32 };
    const from = {};
    deck.rest("gauge:1", at, "mouse", from);
    const [card] = cards(page.body);
    if (!card) throw new Error("no card");
    expect(card.style.transform).toMatch(/^translate\(/);
    // Then the same thing is tapped: the same card, drawn again into its node, now a sheet along an edge.
    deck.pin("gauge:1", at, "touch", from);
    expect(cards(page.body)[0]).toBe(card);
    expect(card.className.split(" ")).toContain("sheet");
    expect(card.style.transform).toBe("");
  });
  test("pinned beside a thing on a canvas, moves with it as the view moves, and so does a card followed to from it", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    register("gauge", (id) => ({ name: `Gauge ${id}` }));
    pick("gauge:1", 600, 300, 32, 32);
    /** Where the card on the page stands. */
    const place = (): number[] => {
      const [card] = cards(page.body);
      return (/translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(card?.style.transform ?? "") ?? []).slice(1).map(Number);
    };
    const [x = 0, y = 0] = place();
    expect([pinnedBeside("gauge:1"), pinnedBeside("gauge:2")]).toEqual([true, false]);
    // The view is dragged: the thing is 200 to the left and 100 up, and the card stays beside it.
    moveCard(canvasCard, { x: 400, y: 200, w: 32, h: 32 });
    expect(place()).toEqual([x - 200, y - 100]);
    // A thing named in the card is followed: its card stands where the first stood, and is still the first thing's.
    deck.follow("gauge:2");
    expect(place()).toEqual([x - 200, y - 100]);
    expect([pinnedBeside("gauge:1"), pinnedBeside("gauge:2")]).toEqual([true, false]);
    moveCard(canvasCard, { x: 300, y: 150, w: 32, h: 32 });
    expect(place()).toEqual([x - 300, y - 150]);
    expect(cards(page.body).map(words).join(" ")).toContain("Gauge 2");
  });
  test("asked for by a game's thing that wants the foot (`Keep.foot`), on a sheet screen it is a sheet whatever pressed it; else a mouse's card floats", () => {
    if (!shown.page) throw new Error("no page");
    Object.defineProperty(globalThis, "window", { value: { ...WINDOW, matchMedia: () => ({ matches: true }) } });
    register("gauge", () => ({ name: "Gauge" }));
    deck.pin("gauge:1", { x: 600, y: 300, w: 32, h: 32, keep: { foot: true } }, "mouse", canvasCard);
    const kept = cards(shown.page.body)[0]?.className.split(" ").includes("sheet");
    close();
    deck.pin("gauge:2", { x: 600, y: 300, w: 32, h: 32 }, "mouse", canvasCard);
    expect([kept, cards(shown.page.body)[0]?.className.split(" ").includes("sheet")]).toEqual([true, false]);
  });
  test("as a sheet along an edge, is not one a game keeps beside its thing", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    Object.defineProperty(globalThis, "window", { value: { ...WINDOW, matchMedia: () => ({ matches: true }) } });
    register("gauge", () => ({ name: "Gauge" }));
    deck.pin("gauge:1", { x: 600, y: 300, w: 32, h: 32 }, "touch", canvasCard);
    expect(cards(page.body)[0]?.className.split(" ")).toContain("sheet");
    expect(pinnedBeside("gauge:1")).toBe(false);
  });
  test("placed as a game's thing asks (`Keep`), tells the game where it stands, beside the thing or as a sheet", () => {
    if (!shown.page) throw new Error("no page");
    register("gauge", () => ({ name: "Gauge" }));
    const told: { sheet: boolean; x: number; y: number }[] = [];
    const keep = {
      placed: (at: { x: number; y: number }, sheet: boolean) => void told.push({ sheet, x: at.x, y: at.y }),
    };
    pick("gauge:1", 600, 300, 32, 32, keep);
    close();
    Object.defineProperty(globalThis, "window", { value: { ...WINDOW, matchMedia: () => ({ matches: true }) } });
    deck.pin("gauge:2", { x: 600, y: 300, w: 32, h: 32, keep: { ...keep, foot: true } }, "touch", canvasCard);
    expect(told.map((t) => t.sheet)).toEqual([false, true]);
    // Beside the thing, clear of it; along the foot, across the page from its left.
    expect([told[0]?.x !== 600 || told[0]?.y !== 300, told[1]?.x]).toEqual([true, 0]);
  });
  test("kept by its game (`Keep`), moves with its thing by as much, on the side it took, across the middle; it chooses again only where it no longer fits", () => {
    if (!shown.page) throw new Error("no page");
    register("gauge", () => ({ name: "Gauge" }));
    const at: { x: number; y: number }[] = [];
    const keep = { placed: (b: { x: number; y: number }) => void at.push({ x: b.x, y: b.y }) };
    pick("gauge:1", 200, 300, 32, 32, keep);
    // The thing carried across the middle of an 1280 wide page, 12 a frame: 60 frames.
    for (let k = 1; k <= 60; k++) moveCard(canvasCard, { x: 200 + k * 12, y: 300, w: 32, h: 32, keep });
    const offsets = new Set(at.map((p, k) => `${p.x - (200 + k * 12)},${p.y - 300}`));
    expect([at.length, offsets.size]).toEqual([61, 1]);
    // Carried past the page's edge, it does not leave it: it chooses again.
    moveCard(canvasCard, { x: 1270, y: 300, w: 32, h: 32, keep });
    expect(at.at(-1)?.x).toBeLessThanOrEqual(1280 - 4);
  });
  test("for a thing that has left the page, with no place kept, is put away, not shown at the page's corner", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    register("gauge", () => ({ name: "Gauge" }));
    // A button drawn again before its card came: what the card was for is no longer on the page.
    const gone = el("button");
    deck.pin("gauge:1", gone, "mouse", gone);
    expect(page.put.filter((p) => isCard(p.part) && p.transform === "" && p.part.isConnected).length).toBe(0);
    expect(cards(page.body)).toEqual([]);
    expect(deck.open).toBeNull();
  });
  test("restores keyboard focus by data-focus key when button count or order shifts on refresh", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    let shifted = false;
    register("gauge", () => ({
      name: "Gauge",
      blocks: [
        {
          title: "Ways",
          body: shifted
            ? el(
                "div",
                "",
                {},
                el("button", "", { type: "button", "data-focus": "out-0" }, "Ahead: Out"),
                el("button", "", { type: "button", "data-focus": "in-3" }, "Left: In"),
              )
            : el(
                "div",
                "",
                {},
                el("button", "", { type: "button", "data-focus": "in-0" }, "Ahead: In"),
                el("button", "", { type: "button", "data-focus": "out-0" }, "Send ahead"),
                el("button", "", { type: "button", "data-focus": "out-3" }, "Left: Out"),
              ),
        },
      ],
    }));
    pick("gauge:1", 600, 300, 32, 32);
    const [card] = cards(page.body);
    if (!card) throw new Error("no card");
    // Focus "Send ahead" (index 1 in the block, data-focus="out-0").
    const sendAhead = card.querySelectorAll("button").find((b) => b.getAttribute("data-focus") === "out-0");
    sendAhead?.focus();
    expect(document.activeElement?.getAttribute("data-focus")).toBe("out-0");
    // After refresh, "out-0" moves to index 0 and "in-3" now occupies index 1: focus must stay on "out-0".
    shifted = true;
    refresh();
    expect(document.activeElement?.getAttribute("data-focus")).toBe("out-0");
    // If a keyed button disappears on refresh, focus does not jump onto an unrelated button by index.
    const leftIn = card.querySelectorAll("button").find((b) => b.getAttribute("data-focus") === "in-3");
    leftIn?.focus();
    shifted = false;
    refresh();
    expect(document.activeElement?.getAttribute("data-focus")).toBe("in-3");
    expect(card.contains(document.activeElement)).toBe(false);
  });
});

describe("a button on a card that is off", () => {
  test("says why when it is pressed, under the buttons, once however often; nothing else happens, and a live one acts", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    const done: string[] = [];
    register("drive", () => ({
      name: "Broadfield",
      actions: [
        { label: "Drive there", off: true, about: "Walk out of your gate first.", on: () => void done.push("off") },
        { label: "Back", on: () => void done.push("back") },
      ],
    }));
    pick("drive:1", 600, 300, 32, 32);
    const [card] = cards(page.body);
    if (!card) throw new Error("no card");
    const all = (at: Part): Part[] => [at, ...at.kids.flatMap(all)];
    const buttons = all(card).filter((p) => p.localName === "button");
    const [off, live] = [buttons.find((b) => words(b) === "Drive there"), buttons.find((b) => words(b) === "Back")];
    if (off === undefined || live === undefined) throw new Error("no buttons");
    off.dispatchEvent(new Event("click"));
    off.dispatchEvent(new Event("click"));
    const whys = all(card).filter((p) => p.className.split(" ").includes("k-why"));
    expect(whys.map(words)).toEqual(["Walk out of your gate first."]);
    expect(done).toEqual([]);
    live.dispatchEvent(new Event("click"));
    expect(done).toEqual(["back"]);
  });
});

describe("the card that is up", () => {
  test("asked for each frame, reads nothing of the page's layout", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    register("gauge", () => ({ name: "Gauge" }));
    pick("gauge:1", 600, 300, 32, 32);
    const reads = spyOn(Part.prototype, "getBoundingClientRect");
    reads.mockClear();
    for (let i = 0; i < 60; i++) expect(cardUp()).toEqual({ ref: "gauge:1", pinned: true });
    expect(reads).toHaveBeenCalledTimes(0);
    reads.mockRestore();
  });
});
