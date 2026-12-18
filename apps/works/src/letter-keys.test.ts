import { afterEach, describe, expect, test } from "bun:test";

import { at, BELT, build, create, NONE } from "@sequoia-leaf/factory";
import { xy } from "@sequoia-leaf/factory/test/near.ts";
import { noKeysHeld } from "@sequoia-leaf/kit/keys.ts";
import { Part } from "@sequoia-leaf/kit/standin.ts";

import { ctx, opened, until, useFakeLeaf } from "../test/fake-leaf.ts";
import { S } from "./state.ts";
import { setTool, takeAway } from "./tools.ts";

// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there
// first whose canvases take any drawing and keep none of it.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { zoomSteps } = await import("./camera.ts");
const { initInput, inputHooks } = await import("./input.ts");

useFakeLeaf();
afterEach(() => {
  noKeysHeld();
  Object.assign(inputHooks, { reading: () => false, letter: () => false });
  Reflect.deleteProperty(globalThis, "HTMLElement");
});

/** A page for the input to listen on: a window, a document with a body, and the yard's canvas. */
function page(): void {
  const win = Object.assign(new EventTarget(), {
    setTimeout: () => 0,
    clearTimeout: () => {},
    innerWidth: 320,
    innerHeight: 200,
  });
  Object.defineProperty(globalThis, "window", { value: win, configurable: true });
  Object.defineProperty(globalThis, "document", {
    value: Object.assign(new EventTarget(), { body: new Part("body", true), activeElement: null }),
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", { value: Part, configurable: true });
  initInput(Object.assign(new EventTarget(), { dataset: {}, setPointerCapture: () => {} }));
}

/** A key pressed and let go of on the page: where it is, and what it types there. */
function key(code: string, typed: string, shiftKey = false): void {
  const sent = { code, key: typed, shiftKey, ctrlKey: false, metaKey: false, altKey: false, repeat: false };
  window.dispatchEvent(Object.assign(new Event("keydown"), sent));
  window.dispatchEvent(Object.assign(new Event("keyup"), sent));
  noKeysHeld();
}

describe("a letter that must be read", () => {
  test("holds every key that acts in the world while letting you zoom or press Escape", async () => {
    const y = create({ seed: 5, tier: 3 });
    y.at = ctx().now;
    for (const dx of [-6, -5]) build(y, BELT, ...xy(dx, -5), 0, Infinity);
    const fake = await opened(y, 1000);
    S.finger = false;
    setTool(null);
    S.hover = null;
    page();
    // A belt taken away, for Undo to bring back.
    expect(takeAway(...xy(-6, -5))).toBe(true);
    await until(() => fake.leaf.posts >= 2);
    const letter = { up: true };
    Object.assign(inputHooks, {
      reading: () => letter.up,
      letter: () => {
        const was = letter.up;
        letter.up = false;
        return was;
      },
    });
    for (const [code, typed] of [
      ["KeyJ", "j"],
      ["Digit1", "1"],
      ["KeyF", "f"],
      ["KeyE", "e"],
      ["KeyZ", "z"],
      ["KeyO", "o"],
      ["KeyL", "l"],
    ] as const)
      key(code, typed);
    expect([S.tool, S.hand.is, S.panel]).toEqual([null, "idle", null]);
    expect(S.world.kind[at(S.world, ...xy(-6, -5))]).toBe(NONE);
    // Looking about goes on.
    const z = zoomSteps();
    key("Minus", "_", true);
    expect(zoomSteps()).toBe(z - 1);
    // Escape puts it away, and the keys act again.
    key("Escape", "Escape");
    expect(letter.up).toBe(false);
    key("KeyZ", "z");
    expect(S.world.kind[at(S.world, ...xy(-6, -5))]).toBe(BELT);
  });
});
