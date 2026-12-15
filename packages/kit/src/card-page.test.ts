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
import { el, icon } from "./dom.ts";
import { placeFloating } from "./floating.ts";
import { aPage, Part } from "./standin.ts";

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

const words = (at: Part): string => at.textContent + at.kids.map(words).join(" ");
const isCard = (at: Part): boolean => at.className.split(" ").includes("k-info");
const cards = (body: Part): Part[] => body.kids.filter(isCard);

describe("a card drawn again", () => {
  test("finding a name in a long row opens the entry, and Back returns without using it", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    const names = ["Rope", "Tin", "Wool", "Plank", "Clay", "Gear", "Copper", "Lantern", "Glass"];
    const sets: string[] = [];
    register("makes", () => ({
      name: "Mill",
      rows: [{ label: "Can make", look: "lines", things: names.map((n) => ({ ref: `part:${n}` })) }],
      setting: {
        label: "Make",
        options: ["Any recipe", ...names].map((n) => ({
          label: n,
          ref: `part:${n}`,
          icon: icon("star"),
          lit: n === "Gear",
          hint: n,
          about: "",
          on: () => void sets.push(n),
        })),
      },
    }));
    register("part", (name) => ({ name }));
    pick("makes:1", 600, 300, 32, 32);
    const index = cards(page.body)[0]?.querySelector("select");
    if (!index) throw new Error("no index");
    expect(index.kids.slice(1).map((o) => o.textContent)).toEqual(names.toSorted());
    Object.assign(index, { value: "part:Wool" });
    index.dispatchEvent(new Event("change"));
    expect(cardUp()?.ref).toBe("part:Wool");
    expect(deck.back()).toBe(true);
    expect(cardUp()?.ref).toBe("makes:1");
    expect(sets).toEqual([]);
    const choice = cards(page.body)[0]?.querySelectorAll("select")[1];
    if (!choice) throw new Error("no setting");
    const choices = choice.kids.map((o) => o.textContent);
    expect(choices).toEqual(["Any recipe", ...names.toSorted()]);
    Object.assign(choice, { value: String(choices.indexOf("Wool")) });
    choice.dispatchEvent(new Event("change"));
    expect(sets).toEqual(["Wool"]);
    expect(cardUp()?.ref).toBe("makes:1");
  });

  test("a small step home keeps the depot buttons under the pointer at the project panel", () => {
    const card = el("section");
    const page: Parameters<typeof placeFloating>[0] = { corner: null, side: null };
    const room = { w: 1920, h: 1080 };
    const size = { w: 660, h: 493 };
    const project = { x: 12, y: 126, w: 396, h: 132 };
    const tools = { x: 85, y: 843, w: 1750, h: 96 };
    const keep = { preferBeside: true, clear: () => [project, tools] };
    const place = (x: number, y: number) =>
      placeFloating(
        page,
        card,
        { side: false },
        page.side ? "follow" : "new",
        { x, y, w: 288, h: 288, keep },
        size,
        room,
      );
    place(822, 186);
    place(816, 180);
    const before = page.corner;
    expect(page.side).toBe("left");
    place(816, 174);
    expect(page.corner).toEqual(before);
    // If a real pan takes away the space on the left, the card can still move.
    place(640, 126);
    expect(page.side).toBe("right");
  });
  test("as what it says changes, four times a second, keeps its node and its place: no card goes on the page without one", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    const said = { n: 0 };
    register("gauge", () => ({ name: "Gauge", tag: `Holds ${said.n}` }));
    pick("gauge:1", 600, 300, 32, 32);
    const [card] = cards(page.body);
    if (!card) throw new Error("no card");
    const place = card.style.transform;
    expect(place).toMatch(/^translate\(/);
    page.put.length = 0;
    for (let i = 1; i <= 8; i++) {
      said.n = i;
      refresh();
      expect(page.put.filter((p) => isCard(p.part) && p.transform === "").length).toBe(0);
      expect(cards(page.body)).toEqual([card]);
      expect(card.style.transform).toBe(place);
      expect(words(card)).toContain(`Holds ${i}`);
    }
  });
  test.each([undefined, { x: 944, y: 530, w: 32, h: 32 }])(
    "a linked card stays off its button across a yard measurement, with partner %o",
    (partner) => {
      const target = el("canvas");
      Object.defineProperty(globalThis, "window", {
        value: { ...WINDOW, innerWidth: 1920, innerHeight: 1080 },
      });
      let x = Infinity;
      const keep = {
        ...(partner && { partner }),
        preferBeside: true,
        clear: () => [
          { x: 12, y: 126, w: 396, h: 132 },
          { x: 51, y: 843, w: 1818, h: 96 },
        ],
        placed: (at: { x: number }) => {
          x = at.x;
        },
      };
      const rect = spyOn(Part.prototype, "getBoundingClientRect").mockReturnValue({
        left: 0,
        top: 0,
        width: 660,
        height: 651,
        right: 660,
        bottom: 651,
      });
      surface(target, true);
      try {
        register("gauge", (id) => ({ name: `Gauge ${id}` }));
        pick("gauge:1", 816, 402, 288, 288, keep);
        const button = { x: 1448, y: 635, w: 294, h: 48 };
        deck.follow("gauge:2", button);
        expect(x + 660).toBeLessThan(button.x);
        rect.mockClear();
        moveCard(canvasCard, { x: 816, y: 402, w: 288, h: 288, keep });
        expect(x + 660).toBeLessThan(button.x);
        expect(rect).not.toHaveBeenCalled();
      } finally {
        rect.mockRestore();
        surface(target);
      }
    },
  );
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
    Object.defineProperty(globalThis, "window", { value: { ...WINDOW, matchMedia: () => ({ matches: true }) } });
    register("gauge", () => ({ name: "Gauge" }));
    const at = { x: 600, y: 300, w: 32, h: 32 };
    const from = {};
    deck.rest("gauge:1", at, "mouse", from);
    const [card] = cards(page.body);
    if (!card) throw new Error("no card");
    expect(card.style.transform).toMatch(/^translate\(/);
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
    const place = (): number[] => {
      const [card] = cards(page.body);
      return (/translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(card?.style.transform ?? "") ?? []).slice(1).map(Number);
    };
    const [x = 0, y = 0] = place();
    expect([pinnedBeside("gauge:1"), pinnedBeside("gauge:2")]).toEqual([true, false]);
    moveCard(canvasCard, { x: 400, y: 200, w: 32, h: 32 });
    expect(place()).toEqual([x - 200, y - 100]);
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
    expect([told[0]?.x !== 600 || told[0]?.y !== 300, told[1]?.x]).toEqual([true, 0]);
  });
  test("kept by its game (`Keep`), moves with its thing by as much, on the side it took, across the middle; it chooses again only where it no longer fits", () => {
    if (!shown.page) throw new Error("no page");
    register("gauge", () => ({ name: "Gauge" }));
    const at: { x: number; y: number }[] = [];
    const keep = { placed: (b: { x: number; y: number }) => void at.push({ x: b.x, y: b.y }) };
    pick("gauge:1", 200, 300, 32, 32, keep);
    for (let k = 1; k <= 60; k++) moveCard(canvasCard, { x: 200 + k * 12, y: 300, w: 32, h: 32, keep });
    const offsets = new Set(at.map((p, k) => `${p.x - (200 + k * 12)},${p.y - 300}`));
    expect([at.length, offsets.size]).toEqual([61, 1]);
    moveCard(canvasCard, { x: 1270, y: 300, w: 32, h: 32, keep });
    expect(at.at(-1)?.x).toBeLessThanOrEqual(1280 - 4);
  });
  test("for a thing that has left the page, with no place kept, is put away, not shown at the page's corner", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    register("gauge", () => ({ name: "Gauge" }));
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
    const sendAhead = card.querySelectorAll("button").find((b) => b.getAttribute("data-focus") === "out-0");
    sendAhead?.focus();
    expect(document.activeElement?.getAttribute("data-focus")).toBe("out-0");
    shifted = true;
    refresh();
    expect(document.activeElement?.getAttribute("data-focus")).toBe("out-0");
    const leftIn = card.querySelectorAll("button").find((b) => b.getAttribute("data-focus") === "in-3");
    leftIn?.focus();
    shifted = false;
    refresh();
    expect(document.activeElement?.getAttribute("data-focus")).toBe("in-3");
    expect(card.contains(document.activeElement)).toBe(false);
  });
});

describe("a card longer than the window", () => {
  test("a short sheet scrolls its buttons with the contents until a full control fits above them", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    Object.defineProperty(globalThis, "window", { value: { ...WINDOW, matchMedia: () => ({ matches: true }) } });
    register("bin", () => ({
      name: "Crate",
      blocks: [{ title: "Holds at most", body: "16" }],
      actions: [{ label: "Open it", on: () => undefined }],
    }));
    const tile = { x: 84, y: 484, w: 32, h: 32 };
    deck.pin("bin:1", tile, "touch", canvasCard);
    const card = cards(page.body)[0];
    const middle = card?.querySelector(".k-info-mid");
    const actions = card?.querySelector(".k-info-acts");
    if (!card || !middle || !actions) throw new Error("no crate controls");
    Object.assign(middle, { clientHeight: 18, scrollHeight: 92 });
    moveCard(canvasCard, tile);
    expect(middle.contains(actions)).toBe(true);
    expect(words(middle)).toContain("Open it");
    Object.assign(middle, { clientHeight: 160, scrollHeight: 160 });
    moveCard(canvasCard, tile);
    expect(middle.contains(actions)).toBe(false);
    expect(card.contains(actions)).toBe(true);
  });

  test("a diagram that fits alone keeps its bottom link on screen with the rows above it", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    Object.defineProperty(globalThis, "window", { value: { ...WINDOW, matchMedia: () => ({ matches: true }) } });
    register("routes", () => ({
      name: "Splitter",
      stats: [{ label: "Carries", value: "150 /min" }],
      blocks: [{ body: "Ways", together: "from-top" }],
      actions: [{ label: "Rotate", on: () => undefined }],
    }));
    const tile = { x: 90, y: 170, w: 32, h: 32 };
    deck.pin("routes:1", tile, "touch", canvasCard);
    const card = cards(page.body)[0];
    const middle = card?.querySelector(".k-info-mid");
    const ways = middle?.querySelector(".k-info-block");
    const actions = card?.querySelector(".k-info-acts");
    if (!middle || !ways || !actions) throw Error("missing reach controls");
    Object.assign(middle, { clientHeight: 280, scrollHeight: 325 });
    Object.assign(ways, { offsetHeight: 246, getBoundingClientRect: () => ({ top: 79, bottom: 325 }) });
    moveCard(canvasCard, tile);
    expect(middle.contains(actions)).toBe(true);
    Object.assign(middle, { clientHeight: 350, scrollHeight: 350 });
    moveCard(canvasCard, tile);
    expect(middle.contains(actions)).toBe(false);
  });

  test("scrolls only what is between its head and its buttons, and keeps its place there as it is drawn again", () => {
    const page = shown.page;
    if (!page) throw new Error("no page");
    const said = { n: 0 };
    register("dock", () => ({
      name: "Loading dock",
      tag: `Holds ${said.n} of 200`,
      sections: [{ s: "says", lines: Array.from({ length: 40 }, (_, i) => ({ text: `Line ${i + 1}` })) }],
      actions: [{ label: "Buy a cart", on: () => undefined }],
    }));
    pick("dock:1", 600, 300, 32, 32);
    const [card] = cards(page.body);
    const middle = card?.querySelector(".k-info-mid");
    if (!card || !middle) throw new Error("no card");
    const inMiddle = (cls: string): boolean => card.querySelectorAll(cls).some((p) => middle.contains(p));
    expect([inMiddle(".k-info-head"), inMiddle(".k-info-acts"), words(middle)]).toEqual([
      false,
      false,
      expect.stringContaining("Line 40"),
    ]);
    middle.scrollTop = 120;
    said.n = 1;
    refresh();
    expect(words(card)).toContain("Holds 1");
    expect(card.querySelector(".k-info-mid")).not.toBe(middle);
    expect(card.querySelector(".k-info-mid")?.scrollTop).toBe(120);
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
