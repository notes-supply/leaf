/**
 * Back to you in the country (`camera.ts`, `holdView`): from any far rung, one press brings the view
 * to your figure at a near step, the one you left for the far rungs or, on a page opened far out, the
 * screen's own.
 */
import { afterAll, describe, expect, test } from "bun:test";

import type { Place } from "@sequoia-leaf/factory";

// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there
// first whose canvases take any drawing and keep none of it. The window comes after the modules load.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { holdView, resize, setCamera, setZoom } = await import("./camera.ts");
const { goesOut, leave } = await import("./figure/you.ts");
const { Walker } = await import("./figure/walker.ts");
const { S, toPage } = await import("./state.ts");
Object.defineProperty(globalThis, "window", {
  value: { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1 },
  configurable: true,
});

afterAll(() => {
  // The camera as another test file finds it: a yard alone at the screen's own step.
  setZoom(0);
  setCamera({ width: 0, height: 0, style: { transform: "" } }, { x: -100_000, y: -100_000, w: 200_000, h: 200_000 });
  resize();
  leave();
  Reflect.deleteProperty(globalThis, "window");
});

const AT: Place = { x: 4000, y: 3000 };
const FEET = { step: () => {}, pullUp: () => {}, bump: () => {}, aside: () => {} };

describe("Back to you", () => {
  test("on a page opened at a far rung, with no near step passed through, still comes to you at a near step", () => {
    goesOut({
      figure: new Walker(AT.x, AT.y, FEET),
      place: AT,
      drawn: AT,
      ground: null,
      moving: false,
      steer: () => {},
      step: () => {},
      tap: () => false,
      halt: () => {},
      put: () => {},
      view: () => AT,
      draw: () => {},
    });
    S.visiting = null;
    // The page opens with the zoom it kept: the country, far out.
    setZoom(-40);
    setCamera(
      { width: 0, height: 0, style: { transform: "" } },
      { x: -2_000_000, y: -2_000_000, w: 4_000_000, h: 4_000_000 },
      true,
    );
    resize();
    expect(S.view.z).toBeLessThan(1 / 16);
    holdView(true);
    expect(S.view.z).toBeGreaterThanOrEqual(1);
    const at = toPage(AT.x, AT.y);
    expect(Math.abs(at.x - 720)).toBeLessThan(40);
  });
});
