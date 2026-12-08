/**
 * A press on the page at the Town and Country rungs (`map-press.ts`, `pressedMap`; the owner's call,
 * 12-07): by mouse or by finger it never moves you, and a drag looks about the map and opens nothing. At
 * the Site rung a press on bare land walks you as it did; on a site you do not stand in it opens its
 * card (the owner's call, 12-08), and on the one you stand in it walks. Up in the trap, one finger drawn over the map
 * steers only at the rungs the trap is driven at (the Site rung and nearer); at the Town and Country
 * rungs it looks about the map. With the far map there, a tap or a click on a town opens its card, and
 * Escape puts it away, through the page's own input.
 */
import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";

import { create, LAND } from "@sequoia-leaf/factory";
import { deck, shown as cardUp } from "@sequoia-leaf/kit/card.ts";
import { noKeysHeld } from "@sequoia-leaf/kit/keys.ts";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { aPage } from "@sequoia-leaf/kit/standin.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { testCountry } from "../test/country.ts";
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
const { S, toPage, toYard } = await import("./state.ts");
const { countryFar } = await import("./zoom.ts");
const { CountryRegion } = await import("./country.ts");
const { CountryFar, countryFar: farMap } = await import("./map/country.ts");
const { fromCountry, runAt, toCountry } = await import("./origin.ts");

useFakeLeaf();
afterEach(() => {
  riding.on = false;
  WALKS.yards = false;
  leave();
});
afterAll(() => {
  setZoom(0);
  farMap.now = null;
  // The window stays: the page's own timers may still fire after the last test (each file has a page of its own).
  for (const k of ["document", "HTMLElement", "Element", "HTMLButtonElement", "getComputedStyle", "ResizeObserver"])
    Reflect.deleteProperty(globalThis, k);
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
    matchMedia: () => ({ matches: false }),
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

/**
 * The kit's stand-in page for the cards, as the page's own document (the input hears it), its canvases
 * the graphics card's stand-ins; and the far map of the test country framed as the camera shows it.
 */
async function cardsAndMap(): Promise<InstanceType<typeof CountryFar>> {
  const away = standInCanvases(new FakeCard());
  const canvasOf = document.createElement.bind(document);
  away();
  aPage();
  const doc = new EventTarget();
  Object.defineProperties(doc, Object.getOwnPropertyDescriptors(document));
  const part = document.createElement.bind(document);
  Object.assign(doc, {
    createElement: (tag: string) => (tag === "canvas" ? canvasOf(tag) : part(tag)),
    querySelectorAll: () => [],
  });
  Object.defineProperty(globalThis, "document", { value: doc, configurable: true });
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: () => ({ getPropertyValue: () => "", visibility: "visible" }),
    configurable: true,
  });
  // A card beside its thing watches its own size; nothing here changes size.
  const watching = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  Object.defineProperty(globalThis, "ResizeObserver", { value: watching, configurable: true });
  const net = { get: async () => new Response(null, { status: 404 }), after: (_ms: number, fn: () => void) => fn() };
  const homes = {
    choices: async () => ({ is: "shut" }) as const,
    take: async () => ({ is: "failed" }) as const,
    claims: async () => [],
  };
  const far = new CountryFar(new CountryRegion(net, testCountry()), null, net, homes);
  farMap.now = far;
  const p = Painter.open(makeCanvas(1280, 800).c, scope());
  if (p === null) throw new Error("no painter");
  // The picture as the camera has it: a tile `s` of its pixels, its corner the screen's.
  const s = S.view.z * 16;
  const corner = toCountry(toYard(0, 0).x, toYard(0, 0).y);
  // Drawn twice, its drawing made between (`map/press.test.ts`), and its names over it, as the page draws them.
  for (let k = 0; k < 2; k++) {
    p.begin(null);
    far.frame(
      p,
      { s, c: { x: Math.round((corner.x / 16) * s), y: Math.round((corner.y / 16) * s) }, w: 1280, h: 800 },
      1 + k,
    );
    far.plates(p);
    p.end();
    // oxlint-disable-next-line no-await-in-loop -- the far map's answers between two frames
    await Bun.sleep(5);
  }
  return far;
}

/** Escape pressed and let go, as a person does (the kit's keys let go of it: `noKeysHeld`, as no page here does). */
function escape(): void {
  const keyOf = { code: "Escape", key: "Escape", shiftKey: false, ctrlKey: false, metaKey: false, altKey: false };
  window.dispatchEvent(Object.assign(new Event("keydown"), { ...keyOf, repeat: false }));
  noKeysHeld();
}

describe("with the far map there", () => {
  test("a tap or a click on a town's name opens its card, at the Town and Country rungs, on foot and up in the trap", async () => {
    const capital = testCountry().layout.towns[0];
    if (capital === undefined) throw new Error("no capital");
    runAt({ x: capital.x * 16 - 1500, y: capital.y * 16 - 900 });
    const seen: string[] = [];
    for (const rung of ["town", "country"] as const) {
      // oxlint-disable-next-line no-await-in-loop -- each rung is reached by its own glide
      const { canvas } = await atRung(rung);
      // oxlint-disable-next-line no-await-in-loop -- the far map's answers between two frames
      const far = await cardsAndMap();
      // The capital's name as the last frame drew it: the picture's pixels are the screen's here.
      const name = far.nameBox({ is: "town", town: 0 });
      if (name === null) throw new Error(`no name drawn at the ${rung} rung`);
      const at = toYard((name.x0 + name.x1) / 2, (name.y0 + name.y1) / 2);
      for (const up of [false, true])
        for (const how of ["mouse", "touch"] as const) {
          riding.on = up;
          press(canvas, how, at.x, at.y);
          seen.push(`${rung} ${up ? "up" : "on foot"} ${how}: ${cardUp()?.ref ?? "none"}`);
          escape();
        }
      riding.on = false;
    }
    expect(seen).toEqual(
      ["town", "country"].flatMap((rung) =>
        ["on foot", "up"].flatMap((up) => ["mouse", "touch"].map((how) => `${rung} ${up} ${how}: place:town-0`)),
      ),
    );
    runAt({ x: 0, y: 0 });
  });

  test("a tap or a click on a town opens its card, you not moving; Escape puts it away; a drag opens nothing", async () => {
    // The yard a little west of the capital's square, as on the review page.
    const capital = testCountry().layout.towns[0];
    if (capital === undefined) throw new Error("no capital");
    runAt({ x: capital.x * 16 - 1500, y: capital.y * 16 - 900 });
    const { canvas, c } = await atRung("town");
    await cardsAndMap();
    const square = fromCountry(capital.x * 16 + 8, capital.y * 16 + 8);
    const seen: string[] = [];
    for (const how of ["mouse", "touch"] as const) {
      press(canvas, how, square.x, square.y);
      seen.push(`${how}: ${cardUp()?.ref ?? "none"}, going ${String(c.going)}`);
      escape();
      seen.push(`Escape: ${cardUp()?.ref ?? "none"}`);
      press(canvas, how, square.x, square.y, 200, 80);
      seen.push(`${how} drag: ${cardUp()?.ref ?? "none"}`);
    }
    expect(seen).toEqual([
      "mouse: place:town-0, going false",
      "Escape: none",
      "mouse drag: none",
      "touch: place:town-0, going false",
      "Escape: none",
      "touch drag: none",
    ]);
    runAt({ x: 0, y: 0 });
  });

  test("at the Site rung, a tap or a click on a site you do not stand in opens its card, you not moving; on bare land, and on the site you stand in, you walk", async () => {
    const capital = testCountry().layout.towns[0];
    const site = testCountry().layout.townPartKnown(0)?.cuts[0]?.parcel;
    if (capital === undefined || site === undefined) throw new Error("no capital, or no site beside it");
    runAt({ x: capital.x * 16 - 1500, y: capital.y * 16 - 900 });
    const { canvas, c, at } = await atRung("site");
    await cardsAndMap();
    expect(rungNow()).toBe("site");
    const middle = fromCountry(site.cut.x * 16 + 8, site.cut.y * 16 + 8);
    const seen: string[] = [];
    for (const how of ["mouse", "touch"] as const) {
      press(canvas, how, middle.x, middle.y);
      seen.push(`${how}: ${cardUp()?.ref ?? "none"}, going ${String(c.going)}`);
      escape();
    }
    // Bare land beside you: walked to.
    press(canvas, "mouse", at.x + 64, at.y);
    seen.push(`bare land: ${cardUp()?.ref ?? "none"}, going ${String(c.going)}`);
    expect(seen).toEqual([
      `mouse: place:site-${site.n}, going false`,
      `touch: place:site-${site.n}, going false`,
      "bare land: none, going true",
    ]);
    runAt({ x: 0, y: 0 });
  });

  test("at the Site rung, a press on the site you stand in walks you there", async () => {
    const site = testCountry().layout.townPartKnown(0)?.cuts[0]?.parcel;
    if (site === undefined) throw new Error("no site beside the capital");
    // Your yard laid so that where you stand (`atRung`) is the site's middle.
    const you = { x: LAND.depot[0] * 16 + 8, y: LAND.depot[1] * 16 + 200 };
    runAt({ x: site.cut.x * 16 + 8 - you.x, y: site.cut.y * 16 + 8 - you.y });
    const { canvas, c, at } = await atRung("site");
    await cardsAndMap();
    press(canvas, "mouse", at.x + 48, at.y);
    expect([cardUp()?.ref ?? "none", c.going]).toEqual(["none", true]);
    runAt({ x: 0, y: 0 });
  });
});
