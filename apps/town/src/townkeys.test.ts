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

function town(talk = false): { walking: Set<string>; done: string[] } {
  const done: string[] = [];
  let chatting = false;
  const walking = listenKeys(scope(), {
    away: () => false,
    mayAct: () => true,
    talkOpen: () => talk,
    openChat: (mode) => {
      chatting = true;
      done.push(mode);
    },
    closeChat: () => {
      if (!chatting) return false;
      chatting = false;
      done.push("closed");
      return true;
    },
    scene: () => ({
      act: () => void done.push("act"),
      back: () => done.push("back") > 0,
      key: (act: TownAction) => done.push(act) < 0,
    }),
    settings: () => void done.push("settings"),
  });
  return { walking, done };
}

test("T stops walking and opens the log once, then Escape closes only chat", () => {
  const { walking, done } = town(true);
  keyDown("KeyW", "w");
  expect(keyDown("KeyT", "t").defaultPrevented).toBe(true);
  keyDown("KeyT", "t");
  expect([...walking]).toEqual([]);
  keyDown("Escape", "Escape");
  expect(done).toEqual(["up", "log", "closed"]);
});

test("when chat is unavailable T does not interact with the world or stop a walk", () => {
  const { walking, done } = town();
  keyDown("KeyW", "w");
  expect(keyDown("KeyT", "t").defaultPrevented).toBe(false);
  expect([...walking]).toEqual(["KeyW"]);
  expect(done).toEqual(["up"]);
});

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
