/**
 * How the chooser's map is moved, without a browser: the gestures that move it (a tap, a drag, two
 * fingers, the wheel); and when a home is offered. The map's steps are `map/zoom.test.ts`'s.
 */
import { describe, expect, test } from "bun:test";

import { scope } from "@sequoia-leaf/kit/scope.ts";
import { aPage } from "@sequoia-leaf/kit/standin.ts";

import { worksPage } from "../square-press.ts";
import { moveMap } from "./gestures.ts";
import { AGAIN_MS, cardDue, chooseAsked, homeAsked, offered, offering, tellTook } from "./offer.ts";

/** A canvas at (10, 20) on the screen that hears pointers and holds them. */
class Canvas extends EventTarget {
  getBoundingClientRect(): { left: number; top: number } {
    return { left: 10, top: 20 };
  }
  setPointerCapture(): void {}
}

function moving() {
  const told: string[] = [];
  const canvas = new Canvas();
  moveMap(scope(), canvas, {
    pan: (dx, dy) => told.push(`pan ${dx},${dy}`),
    zoom: (by, sx, sy) => told.push(`zoom ${by.toFixed(2)} at ${sx},${sy}`),
    tap: (sx, sy) => told.push(`tap ${sx},${sy}`),
  });
  const send = (type: string, pointerId: number, x: number, y: number): void => {
    canvas.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX: x, clientY: y }));
  };
  return { told, send, canvas };
}

describe("moving the map", () => {
  test("a press that hardly moves is a tap where it went down, on the canvas", () => {
    const { told, send } = moving();
    send("pointerdown", 1, 110, 220);
    send("pointermove", 1, 112, 221);
    send("pointerup", 1, 112, 221);
    expect(told).toEqual(["pan 2,1", "tap 100,200"]);
  });

  test("a drag pans and is no tap", () => {
    const { told, send } = moving();
    send("pointerdown", 1, 110, 220);
    send("pointermove", 1, 160, 220);
    send("pointerup", 1, 160, 220);
    expect(told).toEqual(["pan 50,0"]);
  });

  test("two fingers pinch about their middle, and lifting them is no tap", () => {
    const { told, send } = moving();
    send("pointerdown", 1, 110, 120);
    send("pointerdown", 2, 210, 120);
    send("pointermove", 2, 310, 120);
    send("pointerup", 2, 310, 120);
    send("pointerup", 1, 110, 120);
    expect(told).toEqual(["pan 50,0", "zoom 2.00 at 200,100"]);
  });

  test("a press cancelled, or its hold lost, is no tap", () => {
    const { told, send } = moving();
    send("pointerdown", 1, 110, 220);
    send("pointercancel", 1, 110, 220);
    send("pointerdown", 2, 110, 220);
    send("lostpointercapture", 2, 110, 220);
    expect(told).toEqual([]);
  });

  test("the wheel zooms about the pointer", () => {
    const { told, canvas } = moving();
    canvas.dispatchEvent(Object.assign(new Event("wheel"), { deltaY: -100, deltaMode: 0, clientX: 60, clientY: 70 }));
    expect(told).toEqual(["zoom 1.20 at 50,50"]);
  });
});

describe("when a home is offered", () => {
  test("choosing one to the owner of a yard on the guild land, moving it to the owner of a yard in its home, while the country is open", () => {
    expect(offered({ open: true, visiting: false, alone: false, landId: undefined })).toBe("choose");
    expect(offered({ open: true, visiting: false, alone: false, landId: "ab12" })).toBe("move");
    expect(offered({ open: false, visiting: false, alone: false, landId: undefined })).toBeNull();
    expect(offered({ open: false, visiting: false, alone: false, landId: "ab12" })).toBeNull();
    expect(offered({ open: true, visiting: true, alone: false, landId: "ab12" })).toBeNull();
    expect(offered({ open: true, visiting: false, alone: true, landId: undefined })).toBeNull();
  });

  test("the card comes the first time, and once a day after it is put off", () => {
    const now = 1_800_000_000_000;
    expect(cardDue(null, now)).toBe(true);
    expect(cardDue(String(now - 1000), now)).toBe(false);
    expect(cardDue(String(now - AGAIN_MS), now)).toBe(true);
    expect(cardDue("not a time", now)).toBe(true);
  });

  test("the page opened to choose a home (the gate's card, the square's Works) opens the chooser at once; any other does not", () => {
    // The square's Works sends a member with no home to the chooser, one with a home to their yard.
    expect(worksPage("http://leaf/play/works/index.html?at=square", true)).toBe("/play/works/index.html?home=choose");
    expect(worksPage("http://leaf/play/works/index.html?at=square", false)).toBe("/play/works/index.html");
    expect(chooseAsked("http://leaf/play/works/index.html?home=choose")).toBe(true);
    // The town's gate card asks for it by the same address (`apps/town`'s `doorFor`).
    expect(chooseAsked("../works/index.html?home=choose")).toBe(true);
    for (const href of [
      "http://leaf/play/works/index.html",
      "http://leaf/play/works/index.html?at=square",
      "",
      "?home=move",
    ])
      expect(chooseAsked(href)).toBe(false);
  });

  test("while a home is asked of the player (its card due or up), the lessons wait; answered or put off, they go on", () => {
    offering.card = true;
    expect(homeAsked()).toBe(true);
    offering.card = false;
    expect(homeAsked()).toBe(false);
  });

  test("while the card saying the home just taken is yours is up, the lessons wait: lesson 1's tip is not under it", () => {
    const page = aPage();
    const to: string[] = [];
    tellTook({ number: 12, name: "Ash Lea", shown: null, leaf: "land-1" }, () => to.push("yard"), false);
    expect(page.body.querySelector("home-card")?.querySelector("k-title")?.textContent).toBe("Ash Lea is your home");
    expect(homeAsked()).toBe(true);
    // "To my yard": the card goes, and the lessons go on.
    page.body.querySelector("home-card")?.querySelector("button")?.dispatchEvent(new Event("click"));
    expect(page.body.querySelector("home-card")).toBeNull();
    expect(to).toEqual(["yard"]);
    expect(homeAsked()).toBe(false);
    page.done();
  });
});
