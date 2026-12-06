/**
 * The picture out in the country as the page rests and wakes (`camera.ts`, `restPicture`): sized to
 * the view, never to the running yard's own box. A page rests when its window is not the member's
 * (Minecraft beside it) or nobody has touched it for two minutes, and wakes when they come back; the
 * resolution is lowered when frames run short. Each fits the picture again, and each must fit it to
 * the country, as every other fit does: fitted to the yard's box, a yard smaller than the view (no
 * yard here, or a small one) left the ground drawn in a corner of the screen.
 */
import { afterAll, describe, expect, test } from "bun:test";

const realNow = performance.now.bind(performance);
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
/** A canvas whose size is kept, and everything else inert. */
const canvasStub = (): unknown => {
  const size: Record<string, number> = { width: 0, height: 0 };
  return new Proxy(inert, {
    get: (_, k) => (k === "width" || k === "height" ? size[k] : inert),
    set: (_, k, v: number) => {
      if (k === "width" || k === "height") size[k] = v;
      return true;
    },
  });
};
Object.defineProperty(globalThis, "document", {
  value: { createElement: (tag: string) => (tag === "canvas" ? canvasStub() : inert) },
  configurable: true,
});
const { lowerResolution, resize, restPicture, setCamera, setZoom } = await import("./camera.ts");
const { picture } = await import("./picture.ts");
const { S } = await import("./state.ts");
// The window, once what listens to it at its loading has loaded without it (as `camera-move.test.ts` does).
Object.defineProperty(globalThis, "window", {
  value: { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1 },
  configurable: true,
});

afterAll(() => {
  Object.defineProperty(globalThis.performance, "now", { value: realNow, configurable: true });
  Reflect.deleteProperty(globalThis, "window");
});

/** The picture's size now, in its own pixels. */
const size = (): [number, number] => [picture.canvas.width, picture.canvas.height];

describe("the picture out in the country as the page rests and wakes", () => {
  test("keeps the view's size, whatever the running yard's box: resting, waking, and at a lower resolution", () => {
    S.visiting = null;
    // No yard here: the running yard's box is a land of 24 tiles, far smaller than the view.
    setCamera({ width: 0, height: 0, style: { transform: "" } }, { x: 0, y: 0, w: 24 * 16, h: 24 * 16 }, true);
    // Two steps out from the screen's own: two screen pixels to an art pixel, the view 720 by 450 art pixels.
    setZoom(-3);
    resize();
    expect(S.view.z).toBe(2);
    const fitted = size();
    expect(fitted[0]).toBeGreaterThanOrEqual(S.view.w);
    restPicture(true);
    expect(size()).toEqual(fitted);
    restPicture(false);
    expect(size()).toEqual(fitted);
    lowerResolution();
    restPicture(false);
    const [w, h] = size();
    // Lower, but still the whole view at the lower scale: never cut to the yard's box and its spill (576 pixels).
    expect(w / fitted[0]).toBeCloseTo(h / fitted[1], 1);
    expect(w).toBeGreaterThan(24 * 16 + 2 * 96);
  });
});
