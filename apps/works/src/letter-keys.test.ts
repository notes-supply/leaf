/**
 * A letter that must be read (the away letter, `ui/letter.ts`) holds every key that acts in the
 * world, on a stand-in Leaf: the trap's, the walking keys, Space, a tool's, Select, Remove, Undo and
 * the panels do nothing while it is up; looking about (zooming) does, and Escape puts it away, after
 * which the keys act again. V once called the trap from under it, and the view went out to drive.
 */
import { afterEach, describe, expect, mock, test } from "bun:test";

import { at, BELT, build, create, NONE } from "@sequoia-leaf/factory";
import { xy } from "@sequoia-leaf/factory/test/near.ts";
import { noKeysHeld } from "@sequoia-leaf/kit/keys.ts";
import { Part } from "@sequoia-leaf/kit/standin.ts";

import { ctx, opened, until, useFakeLeaf } from "../test/fake-leaf.ts";
import { S } from "./state.ts";
import { setTool, takeAway } from "./tools.ts";

// The trap's key, counted: the input's own action for it, as the page loads it.
const trap = { called: 0 };
const outModule = await import("./figure/out.ts");
void mock.module("./figure/out.ts", () => ({ ...outModule, callTrap: () => void trap.called++ }));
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
  test("holds every key that acts in the world, the trap's among them; zooming goes on, and Escape puts it away", async () => {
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
      ["KeyV", "v"],
      ["Digit1", "1"],
      ["KeyF", "f"],
      ["KeyE", "e"],
      ["KeyZ", "z"],
      ["KeyO", "o"],
      ["KeyL", "l"],
    ] as const)
      key(code, typed);
    expect([trap.called, S.tool, S.hand.is, S.panel]).toEqual([0, null, "idle", null]);
    expect(S.world.kind[at(S.world, ...xy(-6, -5))]).toBe(NONE);
    // Looking about goes on.
    const z = zoomSteps();
    key("Minus", "_", true);
    expect(zoomSteps()).toBe(z - 1);
    // Escape puts it away, and the keys act again.
    key("Escape", "Escape");
    expect(letter.up).toBe(false);
    key("KeyV", "v");
    key("KeyZ", "z");
    expect(trap.called).toBe(1);
    expect(S.world.kind[at(S.world, ...xy(-6, -5))]).toBe(BELT);
  });
});
