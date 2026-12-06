/**
 * The view as the page's places move under it (`camera.ts`, `origin.ts`): a home taken where you stand
 * makes its yard the one that runs, and every place of the page moves by the difference of the two
 * corners. The view stays over the same place of the country and goes on with you as it was: nothing
 * moves on the screen, walking or standing.
 */
import { afterAll, describe, expect, test } from "bun:test";

import type { Place } from "@sequoia-leaf/factory";

const clock = { ms: 0 };
const realNow = performance.now.bind(performance);
Object.defineProperty(globalThis.performance, "now", { value: () => clock.ms, configurable: true });
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { ease, holdView, resize, setCamera, setZoom, track } = await import("./camera.ts");
const { goesOut, leave } = await import("./figure/you.ts");
const { Walker } = await import("./figure/walker.ts");
const { runAt, toCountry } = await import("./origin.ts");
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
});
