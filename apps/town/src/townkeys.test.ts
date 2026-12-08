import { afterEach, beforeEach, expect, test } from "bun:test";

import { noKeysHeld } from "@sequoia-leaf/kit/keys.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import type { TownAction } from "./keymap.ts";
import { listenKeys } from "./townkeys.ts";

beforeEach(() => {
  noKeysHeld();
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
});

function keyDown(code: string, key: string): Event {
  const e = Object.assign(new Event("keydown", { cancelable: true }), {
    code,
    key,
    repeat: false,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
  });
  window.dispatchEvent(e);
  return e;
}

function town(): { walking: Set<string>; done: string[] } {
  const done: string[] = [];
  const walking = listenKeys(scope(), {
    away: () => false,
    mayAct: () => true,
    scene: () => ({
      act: () => void done.push("act"),
      back: () => done.push("back") > 0,
      key: (act: TownAction) => done.push(act) < 0,
    }),
    settings: () => void done.push("settings"),
  });
  return { walking, done };
}

test("an arrow a row of tabs took is not a step: it is not held to walk, and the place hears nothing", () => {
  window.addEventListener("keydown", (e) => {
    if ("key" in e && e.key === "ArrowLeft") e.preventDefault();
  });
  const { walking, done } = town();
  keyDown("ArrowLeft", "ArrowLeft");
  expect([...walking]).toEqual([]);
  expect(done).toEqual([]);
  keyDown("ArrowRight", "ArrowRight");
  expect([...walking]).toEqual(["ArrowRight"]);
});
