/**
 * The interface put away (`bare.ts`), on a stand-in Leaf: H puts it away and brings it back, and so
 * does Escape; while it is away only looking about is done, by the keys, the mouse or a finger, and
 * a tap or a click brings it back; and a visitor may put it away too.
 */
import { afterEach, describe, expect, jest, test } from "bun:test";

import { at, BELT, build, create, NONE } from "@sequoia-leaf/factory";
import { xy } from "@sequoia-leaf/factory/test/near.ts";
import { deck } from "@sequoia-leaf/kit/card.ts";
import { noKeysHeld } from "@sequoia-leaf/kit/keys.ts";
import { LONG_PRESS } from "@sequoia-leaf/kit/press.ts";
import { Part } from "@sequoia-leaf/kit/standin.ts";

import { ctx, type FakeLeaf, opened, useFakeLeaf } from "../test/fake-leaf.ts";
import { isBare, setBare } from "./bare.ts";
import { WORKS_KEYS } from "./keymap.ts";
import { markedTiles } from "./pinned.ts";
import { S, toPage } from "./state.ts";
import { setTool } from "./tools.ts";
import { refAt } from "./ui/card.ts";

// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there
// first whose canvases take any drawing and keep none of it.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { pan, zoomSteps } = await import("./camera.ts");
const { initInput, pointInFrame } = await import("./input.ts");

useFakeLeaf();
afterEach(() => {
  noKeysHeld();
  setBare(false);
  S.visiting = null;
  jest.useRealTimers();
  Reflect.deleteProperty(globalThis, "HTMLElement");
});

/** A page for the input to listen on: a window, a document with a body, and the yard's canvas. Gives back the canvas and the body. */
function page(): { canvas: EventTarget; body: Part } {
  const win = Object.assign(new EventTarget(), {
    setTimeout: () => 0,
    clearTimeout: () => {},
    innerWidth: 320,
    innerHeight: 200,
  });
  const body = new Part("body", true);
  Object.defineProperty(globalThis, "window", { value: win, configurable: true });
  Object.defineProperty(globalThis, "document", {
    value: Object.assign(new EventTarget(), { body, activeElement: null }),
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", { value: Part, configurable: true });
  const canvas = Object.assign(new EventTarget(), { dataset: {}, setPointerCapture: () => {} });
  initInput(canvas);
  return { canvas, body };
}

/** A key pressed and let go of on the page: where it is, and what it types there. */
function key(code: string, typed: string, shiftKey = false): void {
  const sent = { code, key: typed, shiftKey, ctrlKey: false, metaKey: false, altKey: false, repeat: false };
  window.dispatchEvent(Object.assign(new Event("keydown"), sent));
  window.dispatchEvent(Object.assign(new Event("keyup"), sent));
  noKeysHeld();
}

/** A pointer's event at a tile's middle: the mouse's left or right button, or a finger. */
function on(canvas: EventTarget, type: string, x: number, y: number, how: "left" | "right" | "finger"): void {
  const p = toPage(x * 16 + 8, y * 16 + 8);
  canvas.dispatchEvent(
    Object.assign(new Event(type), {
      pointerId: how === "finger" ? 4 : 1,
      pointerType: how === "finger" ? "touch" : "mouse",
      button: how === "right" ? 2 : 0,
      clientX: p.x,
      clientY: p.y,
    }),
  );
}
const click = (canvas: EventTarget, x: number, y: number, how: "left" | "right" | "finger" = "left"): void => {
  on(canvas, "pointerdown", x, y, how);
  on(canvas, "pointerup", x, y, how);
};

const bareOn = (body: Part): boolean => body.className.split(" ").includes("bare");

/** A yard with two belts on it, opened, with nothing in hand and the mouse not over it. */
async function yardWithBelt(): Promise<FakeLeaf> {
  const y = create({ seed: 5, tier: 3 });
  y.at = ctx().now;
  for (const dx of [-6, -5]) build(y, BELT, ...xy(dx, -5), 0, Infinity);
  const fake = await opened(y, 1000);
  S.finger = false;
  setTool(null);
  S.hover = null;
  return fake;
}

describe("hiding the interface", () => {
  test("H hides it and brings it back; Escape brings it back too, and opens nothing else", async () => {
    await yardWithBelt();
    const { body } = page();
    expect(WORKS_KEYS.name("bare")).toBe("H");
    key("KeyH", "h");
    expect([isBare(), bareOn(body)]).toEqual([true, true]);
    key("KeyH", "h");
    expect([isBare(), bareOn(body)]).toEqual([false, false]);
    key("KeyH", "h");
    key("Escape", "Escape");
    expect([isBare(), bareOn(body)]).toEqual([false, false]);
  });

  test("hiding it puts away what is in hand, and while hidden no key but those that look about does anything", async () => {
    await yardWithBelt();
    page();
    setTool(BELT);
    S.nudge = { id: "belts", text: "Lay a belt here.", x: 1, y: 1, tool: null, lasting: true };
    key("KeyH", "h");
    // Nothing in hand, and no lesson's ring left on the yard.
    expect([isBare(), S.tool, S.hand.is, S.nudge]).toEqual([true, null, "idle", null]);
    // A tool's key, Select, Remove and Undo do nothing.
    for (const [code, typed] of [
      ["Digit1", "1"],
      ["KeyF", "f"],
      ["KeyE", "e"],
      ["KeyZ", "z"],
    ] as const)
      key(code, typed);
    expect([S.tool, S.hand.is]).toEqual([null, "idle"]);
    // Zooming does.
    const z = zoomSteps();
    key("Minus", "_", true);
    expect(zoomSteps()).toBe(z - 1);
    expect(isBare()).toBe(true);
  });

  test("while hidden, the right button takes nothing away, the mouse points at nothing, and a click only brings it back", async () => {
    await yardWithBelt();
    const { canvas } = page();
    key("KeyH", "h");
    click(canvas, ...xy(-6, -5), "right");
    expect(S.world.kind[at(S.world, ...xy(-6, -5))]).toBe(BELT);
    on(canvas, "pointermove", ...xy(-6, -5), "left");
    pointInFrame();
    expect([S.hover, deck.pointed]).toEqual([null, null]);
    expect(isBare()).toBe(true);
    // A click on the belt opens no card: it brings the interface back, and that is all.
    click(canvas, ...xy(-6, -5));
    expect([isBare(), deck.open]).toEqual([false, null]);
    expect(S.world.kind[at(S.world, ...xy(-6, -5))]).not.toBe(NONE);
  });

  test("a press already taking pieces away goes no further once the interface is hidden", async () => {
    await yardWithBelt();
    const { canvas } = page();
    // The right button held over bare ground, then H, then dragged over the two belts.
    on(canvas, "pointerdown", ...xy(-7, -5), "right");
    key("KeyH", "h");
    on(canvas, "pointermove", ...xy(-6, -5), "right");
    on(canvas, "pointermove", ...xy(-5, -5), "right");
    on(canvas, "pointerup", ...xy(-5, -5), "right");
    expect([-6, -5].map((dx) => S.world.kind[at(S.world, ...xy(dx, -5))])).toEqual([BELT, BELT]);
    expect(isBare()).toBe(true);
  });

  test("hiding it takes the brackets off a piece a phone's view was brought to with no card", async () => {
    await yardWithBelt();
    page();
    // The map or the Trouble list brought a phone's view to the belt, with no card: it is marked.
    const belt = at(S.world, ...xy(-6, -5));
    S.brought = { tile: belt, at: S.t, card: false };
    expect(markedTiles()).toEqual([belt]);
    key("KeyH", "h");
    expect(isBare()).toBe(true);
    expect(S.brought).toBeNull();
    expect(markedTiles()).toEqual([]);
  });

  test("while hidden, a finger kept on a piece opens no card; lifted, it brings the interface back", async () => {
    await yardWithBelt();
    S.finger = true;
    const { canvas } = page();
    key("KeyH", "h");
    jest.useFakeTimers();
    on(canvas, "pointerdown", ...xy(-6, -5), "finger");
    jest.advanceTimersByTime(LONG_PRESS);
    expect([deck.open, isBare()]).toEqual([null, true]);
    on(canvas, "pointerup", ...xy(-6, -5), "finger");
    expect([deck.open, isBare()]).toEqual([null, false]);
  });

  test("a visitor may hide it too, and brings it back with Escape", async () => {
    await yardWithBelt();
    const { body } = page();
    S.visiting = { id: "owner", name: "Owner" };
    key("KeyH", "h");
    expect([isBare(), bareOn(body)]).toEqual([true, true]);
    key("Escape", "Escape");
    expect([isBare(), bareOn(body)]).toEqual([false, false]);
  });

  test("no two of the Works' actions share a key, H among them", () => {
    expect(WORKS_KEYS.shared()).toEqual([]);
    expect(
      WORKS_KEYS.of({
        code: "KeyH",
        key: "h",
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        repeat: false,
      })?.id,
    ).toBe("bare");
  });
});

describe("Escape", () => {
  test("puts the tool away and opens no card: what the mouse rests on is pointed at only once it moves", async () => {
    await yardWithBelt();
    const { canvas } = page();
    setTool(BELT);
    on(canvas, "pointermove", ...xy(-6, -5), "left");
    pointInFrame();
    expect(deck.pointed).toBeNull();
    key("Escape", "Escape");
    expect(S.tool).toBeNull();
    // The mouse rests on the belt it was over: nothing glances, and no card comes.
    pointInFrame();
    expect([deck.pointed, deck.open]).toEqual([null, null]);
    // The yard moved under it by a pixel, within the same tile: it points again.
    const [bx, by] = xy(-6, -5);
    pan(1, 0);
    pointInFrame();
    expect(deck.pointed).toBe(refAt(bx, by));
    // So does a mouse moved, even onto the same tile, after another Escape.
    setTool(BELT);
    key("Escape", "Escape");
    pointInFrame();
    expect(deck.pointed).toBeNull();
    on(canvas, "pointermove", bx + 0.25, by, "left");
    pointInFrame();
    expect(deck.pointed).toBe(refAt(bx, by));
  });
});
