import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";

import { guardPresses, guardSheet, QUIET_MS, readQuestion } from "./repeat.ts";
import { scope } from "./scope.ts";
import { aPage, Part } from "./standin.ts";

const clock = { now: 0 };
const done = { page: () => {}, now: () => {} };
beforeEach(() => {
  done.page = aPage().done;
  clock.now = 0;
  const now = spyOn(performance, "now").mockImplementation(() => clock.now);
  done.now = () => now.mockRestore();
});
afterEach(() => {
  done.now();
  done.page();
});

function control(label: string, toggle?: string): Part {
  const b = new Part("button");
  b.textContent = label;
  if (toggle) b.dataset.toggle = toggle;
  b.getBoundingClientRect = () => ({ left: 100, top: 100, right: 200, bottom: 144, width: 100, height: 44 });
  return b;
}

function presses(confirming: (on: EventTarget | null) => boolean = () => false) {
  const win = new EventTarget();
  const life = scope();
  guardPresses(life, win, confirming);
  const heard: string[] = [];
  for (const kind of ["pointerdown", "pointerup", "pointerenter", "click", "keydown"])
    life.on(win, kind, () => heard.push(kind));
  const send = (target: Part | HTMLElement, kind: string, x = 150, extra = {}) => {
    const e = Object.assign(new Event(kind, { cancelable: true }), {
      pointerId: 1,
      pointerType: "mouse",
      clientX: x,
      clientY: 123,
      button: 0,
      isPrimary: true,
      detail: 1,
      ...extra,
    });
    Object.defineProperty(e, "target", { value: target });
    win.dispatchEvent(e);
    return !e.defaultPrevented;
  };
  const tap = (target: Part | HTMLElement, x = 150, extra = {}) =>
    ["pointerdown", "pointerup", "click"].map((kind) => send(target, kind, x, extra));
  return { send, tap, heard };
}

const allowed = [true, true, true];
const blocked = [false, false, false];

test("the first lit press confirms even when the browser signals the end early on a redrawn question", async () => {
  const { tap } = presses();
  const early = Promise.withResolvers<void>();
  const next = Promise.withResolvers<void>();
  const question = control("Buy");
  tap(question);
  const since = clock.now;
  const redraw = () => {
    const b = document.createElement("button");
    b.classList.add("asking");
    b.textContent = "Press again to buy";
    document.body.replaceChildren(b);
    Object.defineProperty(b, "animate", { value: () => ({ finished: (clock.now < 493 ? early : next).promise }) });
    readQuestion(b, since);
    return b;
  };
  const first = redraw();
  clock.now = 185;
  const second = redraw();
  expect(first.isConnected).toBe(false);
  clock.now = 493;
  early.resolve();
  await early.promise;
  expect(second.getAttribute("aria-disabled")).toBe("true");
  expect(tap(second)).toEqual(blocked);
  clock.now = QUIET_MS;
  next.resolve();
  await next.promise;
  expect(second.getAttribute("aria-disabled")).toBeNull();
  const lit = redraw();
  expect(lit.getAttribute("aria-disabled")).toBeNull();
  expect(tap(lit)).toEqual(allowed);
});

test("a disappearing card cannot hand a press to a new button inside the old bounds, even a long hold", () => {
  const { tap, send, heard } = presses();
  const tool = control("Cart stop");
  expect(tap(control("Remove"))).toEqual(allowed);
  heard.length = 0;
  send(tool, "pointerenter", 185);
  expect(send(tool, "pointerdown", 185)).toBe(false);
  clock.now = QUIET_MS + 1;
  expect(send(tool, "pointerup", 185)).toBe(false);
  expect(send(tool, "click", 185)).toBe(false);
  expect(heard).toEqual([]);
  expect(tap(tool, 185)).toEqual(allowed);
});

test("a rebuilt control or a named reverse works immediately, other actions do not", () => {
  const { tap } = presses();
  expect(tap(control("Open it", "lid:15"))).toEqual(allowed);
  expect(tap(control("Shut it", "lid:15"))).toEqual(allowed);
  expect(tap(control("Open it", "lid:22"))).toEqual(blocked);
  expect(tap(control("Rotate"))).toEqual(blocked);
  clock.now = QUIET_MS;
  expect(tap(control("Rotate"))).toEqual(allowed);
  expect(tap(control("Rotate"))).toEqual(allowed);
});

test("the same pressed button can reverse immediately even when its label changes", () => {
  const { tap } = presses();
  const pause = control("Pause test");
  pause.setAttribute("aria-pressed", "false");
  expect(tap(pause)).toEqual(allowed);
  clock.now = 119;
  pause.setAttribute("aria-pressed", "true");
  pause.textContent = "Resume test";
  expect(tap(pause)).toEqual(allowed);
  const other = control("Build");
  other.setAttribute("aria-pressed", "false");
  expect(tap(other)).toEqual(blocked);
});

test("one control can change its label, but cannot take over a different target", () => {
  const { tap } = presses();
  const fit = control("Fit");
  fit.dataset.tool = "view";
  expect(tap(fit)).toEqual(allowed);
  fit.textContent = "Line";
  expect(tap(fit)).toEqual(allowed);
  fit.dataset.tool = "other";
  expect(tap(fit)).toEqual(blocked);
});

test("leaving the area, pressing elsewhere or waiting releases it, a rejected press does not extend it", () => {
  const { tap, send } = presses();
  const a = control("Build"),
    b = control("Empty slot");
  tap(a);
  send(b, "pointermove", 230);
  expect(tap(b)).toEqual(allowed);
  expect(tap(a, 220)).toEqual(allowed);
  clock.now = QUIET_MS - 1;
  expect(tap(b, 220)).toEqual(blocked);
  clock.now++;
  expect(tap(b, 220)).toEqual(allowed);
});

test("a second tap in place stays blocked while a nearby map sign opens after Close", () => {
  const { tap } = presses();
  const close = control("Close");
  close.getBoundingClientRect = () => ({ left: 296, top: 310, right: 340, bottom: 354, width: 44, height: 44 });
  const map = new Part("canvas");
  map.setAttribute("data-press-surface", "");
  const finger = { pointerType: "touch", clientY: 332 };
  expect(tap(close, 318, finger)).toEqual(allowed);
  clock.now = 300;
  expect(tap(map, 316, finger)).toEqual(blocked);
  expect(tap(map, 302, { ...finger, clientY: 315 })).toEqual(allowed);
});

test("a tile owns only a finger's tap, including the next finger with a new pointer id", () => {
  const { tap } = presses();
  const field = new Part("canvas");
  field.setAttribute("data-press-surface", "");
  const gear = control("Gear");
  tap(field, 150, { pointerType: "touch", pointerId: 2 });
  expect(tap(gear, 153, { pointerType: "touch", pointerId: 3 })).toEqual(blocked);
  expect(tap(gear, 185, { pointerType: "touch", pointerId: 4 })).toEqual(allowed);
});

test("a sheet catches the second tap at the same spot but leaves the rest of the new button usable", () => {
  const { tap } = presses();
  const sheet = document.createElement("section");
  const back = document.createElement("button");
  const finger = { pointerType: "touch" };
  sheet.append(back);
  document.body.append(sheet);
  Object.assign(document, { elementFromPoint: () => back });
  tap(control("Follow the belt"), 150, finger);
  guardSheet(sheet);
  expect(tap(back, 129, finger)).toEqual(allowed);
  tap(new Part("canvas"), 150, finger);
  guardSheet(sheet);
  clock.now = QUIET_MS + 1;
  expect(tap(back, 150, finger)).toEqual(blocked);
  expect(tap(back, 150, finger)).toEqual(allowed);
});

test("a rebuilt confirmation must wait even after moving away, including keyboard presses", () => {
  const clear = control("Clear 1 item?");
  const { send, tap } = presses((on) => on === clear && clock.now < QUIET_MS);
  tap(control("Clear this line"));
  send(clear, "pointermove", 60);
  clock.now = 450;
  expect(send(clear, "click", 150, { detail: 0 })).toBe(false);
  expect(tap(clear, 350)).toEqual(blocked);
  expect(send(clear, "keydown", 350, { code: "Enter" })).toBe(false);
  clock.now = QUIET_MS;
  expect(tap(clear, 350)).toEqual(allowed);
});

test.each([
  ["Open it", "Rotate"],
  ["Build", "Put away"],
  ["Remove", "Cart stop"],
  ["Clock 100%", "Makes /min"],
  ["Save", "Empty slot"],
])("%s cannot pass the next press to %s", (before, after) => {
  const { tap } = presses();
  expect(tap(control(before))).toEqual(allowed);
  clock.now = 450;
  expect(tap(control(after))).toEqual(blocked);
});
