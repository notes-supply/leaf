/**
 * The view as the page's places move under it (`camera.ts`, `origin.ts`): a home taken where you stand
 * makes its yard the one that runs, and every place of the page moves by the difference of the two
 * corners. The view stays over the same place of the country and goes on with you as it was: nothing
 * moves on the screen, walking or standing. And the picture covers the view wherever you are in the
 * country, through a rest and a lowered resolution alike.
 */
import { afterAll, describe, expect, test } from "bun:test";

import type { Place } from "@sequoia-leaf/factory";

const clock = { ms: 0 };
const realNow = performance.now.bind(performance);
Object.defineProperty(globalThis.performance, "now", { value: () => clock.ms, configurable: true });
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { ease, holdView, look, lowerResolution, resize, restPicture, setCamera, setZoom, shownAt, track, zoom } =
  await import("./camera.ts");
const { resolution } = await import("./resolution.ts");
const { goesOut, leave } = await import("./figure/you.ts");
const { Walker } = await import("./figure/walker.ts");
const { runAt, toCountry } = await import("./origin.ts");
const { bit, floaters, float, ring, rings } = await import("./fx.ts");
const { S, toPage } = await import("./state.ts");
Object.defineProperty(globalThis, "window", {
  value: { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1 },
  configurable: true,
});

afterAll(() => {
  Object.defineProperty(globalThis.performance, "now", { value: realNow, configurable: true });
  runAt({ x: 0, y: 0 });
  leave();
  Reflect.deleteProperty(globalThis, "window");
});

const FEET = { step: () => {}, pullUp: () => {}, bump: () => {}, aside: () => {} };

/** You at `at`, walking east at `pace` pixels a second or standing. */
function you(at: Place): { at: Place; pace: number } {
  const me = { at: { ...at }, pace: 0 };
  goesOut({
    figure: new Walker(at.x, at.y, FEET),
    get place() {
      return me.at;
    },
    get drawn() {
      return me.at;
    },
    ground: null,
    get moving() {
      return me.pace > 0;
    },
    steer: () => {},
    step: () => {},
    tap: () => false,
    halt: () => {},
    put: () => {},
    view: () => me.at,
    draw: () => {},
  });
  return me;
}

const tick = (me: { at: Place; pace: number }): void => {
  clock.ms += 1000 / 60;
  ease(1 / 60);
  me.at = { x: me.at.x + me.pace / 60, y: me.at.y };
  track(1 / 60);
};

describe("the view as the page's places move", () => {
  test("stays over the same place of the country: you, walking or standing, where you were on the screen, and the picture where it was", () => {
    const me = you({ x: 52_000, y: 51_000 });
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    S.visiting = null;
    setZoom(0);
    setCamera(canvas, { x: 0, y: 0, w: 4096 * 16, h: 4096 * 16 }, true);
    resize();
    holdView(true);
    for (let k = 0; k < 60; k++) tick(me);
    // The yard whose corner lies at (51,200, 50,400) runs, then the one at the country's corner again:
    // every place of the page moves by the difference of the two corners.
    const corners = [
      { x: 51_200, y: 50_400 },
      { x: 0, y: 0 },
    ];
    for (const [pace, corner] of [
      [0, corners[0]],
      [120, corners[1]],
    ] as const) {
      me.pace = pace;
      for (let k = 0; k < 30; k++) tick(me);
      const seen = toPage(me.at.x, me.at.y);
      const picture = canvas.style.transform;
      const from = toCountry(0, 0);
      runAt(corner ?? { x: 0, y: 0 });
      me.at = { x: me.at.x + from.x - (corner?.x ?? 0), y: me.at.y + from.y - (corner?.y ?? 0) };
      expect(toPage(me.at.x, me.at.y)).toEqual(seen);
      expect(canvas.style.transform).toBe(picture);
      // And it goes on with you as it was: the next frames as they would have been.
      const before = toPage(me.at.x, me.at.y);
      tick(me);
      const after = toPage(me.at.x, me.at.y);
      expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(pace === 0 ? 0 : 3);
      expect(after.y).toBe(before.y);
    }
  });

  test("the country's bounds are worked out from where the running yard's corner lies, whatever rectangle the picture was given", () => {
    you({ x: 5000, y: 5000 });
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    runAt({ x: 0, y: 0 });
    // The rectangle as it stood before the corner moved: what a picture restored later was handed.
    const stale = { x: 0, y: 0, w: 4096 * 16, h: 4096 * 16 };
    runAt({ x: 51_200, y: 50_400 });
    setZoom(0);
    setCamera(canvas, stale, true);
    resize();
    // West of the stale rectangle, and well inside the country now its corner is at -51,200.
    look(-40_000, 2_000, true);
    expect(S.cam.x).toBeLessThan(-30_000);
    runAt({ x: 0, y: 0 });
  });

  test("the picture covers the whole view out in the country, as the page rests and wakes and its resolution is lowered: never only your own yard's ground", () => {
    runAt({ x: 0, y: 0 });
    you({ x: 52_000, y: 51_000 });
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    const fitted: number[] = [];
    const fit = resolution.fit.bind(resolution);
    resolution.fit = (z: number, pixels: number) => {
      fitted.push(pixels);
      fit(z, pixels);
    };
    try {
      setZoom(0);
      // The page hands the camera its yard's ground, and in the country none (`main.ts`); the picture is the view's, wherever it looks.
      setCamera(canvas, { x: 0, y: 0, w: 0, h: 0 }, true);
      resize();
      look(52_000, 51_000, true);
      const whole = fitted.at(-1) ?? 0;
      const from = fitted.length;
      expect(S.view.z).toBeGreaterThan(1);
      restPicture(true);
      restPicture(false);
      lowerResolution();
      restPicture(false);
      // Each of the three fitted the picture again, to the view's size every time.
      expect(fitted.slice(from)).toEqual([whole, whole, whole]);
    } finally {
      resolution.fit = fit;
    }
  });

  test("the sparks, rings and words floating over the page stay where they are in the country as its places move", () => {
    runAt({ x: 0, y: 0 });
    bit({ x: 100, y: 200 });
    ring(300, 400, "#fff");
    float(500, 600, "There", "#fff");
    const before = [floaters.at(-1), rings.at(-1)].map((f) => f && toCountry(f.x, f.y));
    runAt({ x: 51_200, y: 50_400 });
    expect([floaters.at(-1), rings.at(-1)].map((f) => f && toCountry(f.x, f.y))).toEqual(before);
    runAt({ x: 0, y: 0 });
  });

  test("mid-glide, the picture is placed in the frame you have moved in too, never before: you stay where you are on the screen", () => {
    runAt({ x: 0, y: 0 });
    const me = you({ x: 52_000, y: 51_000 });
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    setZoom(0);
    setCamera(canvas, { x: 0, y: 0, w: 4096 * 16, h: 4096 * 16 }, true);
    resize();
    holdView(true);
    for (let k = 0; k < 30; k++) tick(me);
    // A step out about you, under way.
    expect(zoom(-1, 0, 0)).toBe(true);
    for (let k = 0; k < 6; k++) tick(me);
    const seen = shownAt(toPage(me.at.x, me.at.y));
    const picture = canvas.style.transform;
    // The corner moves; you have not been told yet (`Out.moved` comes after the camera hears it).
    runAt({ x: 51_200, y: 50_400 });
    expect(canvas.style.transform).toBe(picture);
    me.at = { x: me.at.x - 51_200, y: me.at.y - 50_400 };
    clock.ms += 1000 / 60;
    ease(0);
    track(0);
    const after = shownAt(toPage(me.at.x, me.at.y));
    expect(Math.abs(after.x - seen.x)).toBeLessThan(2);
    expect(Math.abs(after.y - seen.y)).toBeLessThan(2);
    runAt({ x: 0, y: 0 });
  });
});
