import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";

import { type Click, LONG_PRESS, longPress } from "./press.ts";
import { scope } from "./scope.ts";
import { Listened } from "./standin.ts";

class Thing extends Listened {
  isConnected = true;
  readonly ownerDocument = new Listened();
  getBoundingClientRect(): { left: number; top: number; right: number; bottom: number } {
    return { left: 0, top: 0, right: 40, bottom: 20 };
  }
}

const pointer = (type: string, pointerId: number, x = 0, y = 0, pointerType = "touch"): Event =>
  Object.assign(new Event(type), { pointerId, pointerType, clientX: x, clientY: y, isPrimary: true });
const tap = (pointerId: number): Click => ({ detail: 1, pointerId });
// A click from the keyboard: Chrome's names no pointer (-1); Safari's has no pointer at all.
const KEYS: readonly Click[] = [{ detail: 0, pointerId: -1 }, { detail: 0 }];

function pressed(): { thing: Thing; asked: string[]; click: (c: Click) => boolean; owner: ReturnType<typeof scope> } {
  const thing = new Thing();
  const owner = scope();
  const asked: string[] = [];
  const click = longPress(owner, thing, {
    starts: (e) => e.pointerType !== "mouse",
    asked: () => asked.push("asked"),
  });
  return { thing, asked, click, owner };
}

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe("a long press", () => {
  test("held still asks once, and the click that ends it is the press's, not the thing's", () => {
    const { thing, asked, click } = pressed();
    thing.dispatchEvent(pointer("pointerdown", 1));
    thing.ownerDocument.dispatchEvent(
      Object.assign(pointer("gotpointercapture", 1), { composedPath: () => [thing, thing.ownerDocument] }),
    );
    jest.advanceTimersByTime(LONG_PRESS - 1);
    expect(asked).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(asked).toEqual(["asked"]);
    thing.dispatchEvent(pointer("pointerup", 1));
    expect(click(tap(1))).toBe(true);
    expect(click(tap(1))).toBe(false);
  });

  test("takes only the click its own finger makes: never a keyboard's, nor another pointer's", () => {
    const { thing, click } = pressed();
    thing.dispatchEvent(pointer("pointerdown", 3));
    jest.advanceTimersByTime(LONG_PRESS);
    thing.dispatchEvent(pointer("pointercancel", 3));
    for (const key of KEYS) expect(click(key)).toBe(false);
    for (const own of [tap(4), { detail: 1 }]) {
      thing.dispatchEvent(pointer("pointerdown", 4));
      jest.advanceTimersByTime(LONG_PRESS);
      thing.dispatchEvent(pointer("pointerup", 4));
      for (const key of KEYS) expect(click(key)).toBe(false);
      expect(click(tap(5))).toBe(false);
      expect([click(own), click(own)]).toEqual([true, false]);
    }
  });

  test("lifted, cancelled, moved away or lasting leaves nothing of itself on the thing for the next", () => {
    const { thing, asked } = pressed();
    const resting = thing.listening;
    for (let i = 0; i < 5; i++) {
      thing.dispatchEvent(pointer("pointerdown", 1));
      thing.dispatchEvent(pointer("pointerup", 1));
      expect(thing.listening).toBe(resting);
    }
    thing.dispatchEvent(pointer("pointerdown", 1));
    thing.dispatchEvent(pointer("pointercancel", 1));
    expect(thing.listening).toBe(resting);
    thing.dispatchEvent(pointer("pointerdown", 1, 0, 0));
    thing.dispatchEvent(pointer("pointermove", 1, 20, 0));
    expect(thing.listening).toBe(resting);
    thing.dispatchEvent(pointer("pointerdown", 1));
    jest.advanceTimersByTime(LONG_PRESS);
    expect(thing.listening).toBe(resting);
    expect(asked).toEqual(["asked"]);
  });

  test("on a thing that has left the page by the time it has lasted asks nothing", () => {
    const { thing, asked, click } = pressed();
    thing.dispatchEvent(pointer("pointerdown", 1));
    thing.isConnected = false;
    jest.advanceTimersByTime(LONG_PRESS);
    expect(asked).toEqual([]);
    expect(click(tap(1))).toBe(false);
  });

  test("ends only by its own finger, and a little wandering is still resting", () => {
    const { thing, asked } = pressed();
    thing.dispatchEvent(pointer("pointerdown", 1, 0, 0));
    thing.dispatchEvent(pointer("pointerup", 2));
    thing.dispatchEvent(pointer("pointermove", 1, 5, 5));
    jest.advanceTimersByTime(LONG_PRESS);
    expect(asked).toEqual(["asked"]);
  });

  test("neither finger of a pinch pins a tip, even if they land on different studies", () => {
    const { thing, asked } = pressed();
    const second = pressed();
    thing.dispatchEvent(pointer("pointerdown", 1));
    const other = Object.assign(pointer("pointerdown", 2), { isPrimary: false });
    thing.ownerDocument.dispatchEvent(other);
    second.thing.dispatchEvent(other);
    jest.advanceTimersByTime(LONG_PRESS);
    expect([asked, second.asked]).toEqual([[], []]);
    expect(thing.ownerDocument.listening).toBe(0);
  });

  test("a drag captured by the chart cancels the study's hold before it can pin a tip", () => {
    const { thing, asked } = pressed();
    thing.dispatchEvent(pointer("pointerdown", 1));
    thing.ownerDocument.dispatchEvent(pointer("gotpointercapture", 1));
    jest.advanceTimersByTime(LONG_PRESS);
    expect(asked).toEqual([]);
    expect(thing.ownerDocument.listening).toBe(0);
  });

  test("two fingers on the same button cancel the hold", () => {
    const { thing, asked } = pressed();
    thing.dispatchEvent(pointer("pointerdown", 1));
    thing.dispatchEvent(Object.assign(pointer("pointerdown", 2), { isPrimary: false }));
    jest.advanceTimersByTime(LONG_PRESS);
    expect(asked).toEqual([]);
  });

  test("is not begun by the mouse, and a new press forgets an old one's click", () => {
    const { thing, asked, click } = pressed();
    thing.dispatchEvent(pointer("pointerdown", 1, 0, 0, "mouse"));
    jest.advanceTimersByTime(LONG_PRESS);
    expect(asked).toEqual([]);
    thing.dispatchEvent(pointer("pointerdown", 1));
    jest.advanceTimersByTime(LONG_PRESS);
    thing.dispatchEvent(pointer("pointerdown", 2, 0, 0, "mouse"));
    expect(click(tap(2))).toBe(false);
  });

  test("held by fingers that each move off the thing before it lasts, asks nothing (the Grove's Skip)", () => {
    const thing = new Thing();
    const asked: string[] = [];
    longPress(scope(), thing, { starts: () => true, asked: () => asked.push("asked") });
    const resting = thing.listening;
    for (const kind of ["touch", "mouse"]) {
      thing.dispatchEvent(pointer("pointerdown", 1, 0, 0, kind));
      thing.dispatchEvent(pointer("pointerdown", 2, 0, 0, kind));
      thing.dispatchEvent(pointer("pointerleave", 1));
      thing.dispatchEvent(pointer("pointerleave", 2));
      jest.advanceTimersByTime(LONG_PRESS * 2);
      expect(thing.listening).toBe(resting);
    }
    expect(asked).toEqual([]);
  });

  test("held by a finger the thing has captured, that slides a little way off it, asks nothing (the Grove's Skip)", () => {
    const { thing, asked } = pressed();
    thing.dispatchEvent(pointer("pointerdown", 1, 39, 10));
    thing.dispatchEvent(pointer("pointermove", 1, 45, 10));
    jest.advanceTimersByTime(LONG_PRESS);
    expect(asked).toEqual([]);
    thing.dispatchEvent(pointer("pointerdown", 1, 39, 10));
    thing.dispatchEvent(pointer("pointermove", 1, 33, 10));
    jest.advanceTimersByTime(LONG_PRESS);
    expect(asked).toEqual(["asked"]);
  });

  test("ends with its owner, which takes everything off the thing", () => {
    const { thing, asked, owner } = pressed();
    thing.dispatchEvent(pointer("pointerdown", 1));
    owner.close();
    jest.advanceTimersByTime(LONG_PRESS);
    expect(asked).toEqual([]);
    expect(thing.listening).toBe(0);
  });
});
