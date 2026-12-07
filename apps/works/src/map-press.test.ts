/**
 * A press on the page at the Town and Country rungs (`map-press.ts`, `pressedMap`; the owner's call,
 * 12-07): by mouse or by finger it never moves you, and a drag looks about the map and opens nothing. At
 * the Site rung, and nearer, a press walks you as it did. Up in the trap, one finger drawn over the map
 * steers only at the rungs the trap is driven at (the Site rung and nearer); at the Town and Country
 * rungs it looks about the map.
 */
import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";

import { create, LAND } from "@sequoia-leaf/factory";
import { deck } from "@sequoia-leaf/kit/card.ts";

import { opened, useFakeLeaf } from "../test/fake-leaf.ts";

// Up in the trap or not, as the input reads it: the test's own.
const riding = { on: false };
const pressModule = await import("./press.ts");
// Kept before the mock, which changes the module's own exports in place.
const pressingThen = pressModule.pressingNow;
void mock.module("./press.ts", () => ({
  ...pressModule,
  pressingNow: () => (riding.on ? "riding" : pressingThen()),
}));
// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there
// first whose canvases take any drawing and keep none of it.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { ease, resize, rungNow, setCamera, setZoom } = await import("./camera.ts");
const { initInput, stepInput } = await import("./input.ts");
const { zoomToRung } = await import("./ladder.ts");
const { GLIDE_MS } = await import("./glide.ts");
const { WALKS } = await import("./figure/feel.ts");
const { leave, placeYou } = await import("./figure/you.ts");
const { S, toPage } = await import("./state.ts");
const { countryFar } = await import("./zoom.ts");

useFakeLeaf();
afterEach(() => {
  riding.on = false;
  WALKS.yards = false;
  leave();
});
afterAll(() => {
  setZoom(0);
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "HTMLElement");
});

/** A page of a desktop's size for the input to listen on: a window, a document and the yard's canvas. */
function canvasPage(): EventTarget {
  // The page's own clock: the camera glides between rungs by it.
  const win = Object.assign(new EventTarget(), {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
  });
  Object.defineProperty(globalThis, "window", { value: win, configurable: true });
  Object.defineProperty(globalThis, "document", { value: new EventTarget(), configurable: true });
  const element = class {
    matches(): boolean {
      return false;
    }
  };
  Object.defineProperty(globalThis, "HTMLElement", { value: element, configurable: true });
  const canvas = Object.assign(new EventTarget(), { dataset: {}, setPointerCapture: () => {} });
  initInput(canvas);
  return canvas;
}

/** A press by mouse or finger at a point of the yard (its pixels), lifted where it went down, or after a drag of (`dx`, `dy`) on the screen. */
function press(canvas: EventTarget, how: "mouse" | "touch", x: number, y: number, dx = 0, dy = 0): void {
  const p = toPage(x, y);
  const e = (type: string, along: number): Event =>
    Object.assign(new Event(type), {
      pointerId: 1,
      pointerType: how,
      button: 0,
      clientX: p.x + dx * along,
      clientY: p.y + dy * along,
    });
  canvas.dispatchEvent(e("pointerdown", 0));
  for (const along of [0.25, 0.5, 0.75, 1]) if (dx !== 0 || dy !== 0) canvas.dispatchEvent(e("pointermove", along));
  canvas.dispatchEvent(e("pointerup", 1));
}

/** The page in the country at a rung, you standing out in it. */
async function atRung(rung: "site" | "town" | "country") {
  await opened(create({ seed: 4, tier: 4, land: LAND }));
  const canvas = canvasPage();
  setZoom(0);
  setCamera({ width: 0, height: 0, style: { transform: "" } }, { x: -1e6, y: -1e6, w: 2e6, h: 2e6 }, true);
  resize();
  countryFar(1280, 800);
  const at = { x: LAND.depot[0] * 16 + 8, y: LAND.depot[1] * 16 + 200 };
  const c = placeYou(at);
  // The page's clock, held by the stand-in Leaf (`useFakeLeaf`): a millisecond each time it is read
  // (what works to a frame's share reads it), and moved on past the glide to the rung.
  const t = { ms: performance.now() };
  performance.now = () => (t.ms += 1);
  zoomToRung(rung);
  t.ms += GLIDE_MS + 30;
  for (let k = 0; k < 60; k++) ease(1 / 30);
  stepInput(1 / 60);
  return { canvas, c, at };
}

describe("a press at the Town and Country rungs", () => {
  for (const rung of ["town", "country"] as const) {
    test(`at the ${rung} rung, by mouse and by finger, never moves you; a drag opens nothing`, async () => {
      const { canvas, c, at } = await atRung(rung);
      expect(rungNow()).toBe(rung);
      for (const how of ["mouse", "touch"] as const) {
        press(canvas, how, at.x + 400 / S.view.z, at.y);
        stepInput(1 / 60);
        expect([how, c.going, c.bound]).toEqual([how, false, null]);
        press(canvas, how, at.x, at.y, 200, 80);
        stepInput(1 / 60);
        expect([how, c.going, deck.open]).toEqual([how, false, null]);
      }
    });
  }

  test("at the Site rung, a press walks you as before", async () => {
    const { canvas, c, at } = await atRung("site");
    expect(rungNow()).toBe("site");
    press(canvas, "mouse", at.x + 64, at.y);
    expect(c.going).toBe(true);
  });
});

describe("one finger drawn over the map, up in the trap", () => {
  test("at the Town and Country rungs looks about the map; at the Site rung, the trap's, steers and the view stays", async () => {
    const moved: Record<string, boolean> = {};
    // A finger steers by the new walk (`byNewWalk`).
    WALKS.yards = true;
    for (const rung of ["country", "town", "site"] as const) {
      // oxlint-disable-next-line no-await-in-loop -- each rung is reached by its own glide
      const { canvas, at } = await atRung(rung);
      riding.on = true;
      const was = { x: S.cam.x, y: S.cam.y };
      press(canvas, "touch", at.x, at.y, 160, 0);
      moved[rung] = S.cam.x !== was.x || S.cam.y !== was.y;
      riding.on = false;
      leave();
    }
    expect(moved).toEqual({ country: true, town: true, site: false });
  });
});
