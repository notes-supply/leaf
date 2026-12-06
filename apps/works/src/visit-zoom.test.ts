/**
 * Zooming on a visit to a yard on its site (`camera.ts`): there is no figure of yours, so nothing of
 * yours moves the view on; the eased zoom is moved on by the frame (`ease`), whoever is there.
 */
import { afterAll, describe, expect, test } from "bun:test";

// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there
// first whose canvases take any drawing and keep none of it. The window comes after the modules load.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { ease, resize, setCamera, setZoom, zoom } = await import("./camera.ts");
const { S } = await import("./state.ts");
Object.defineProperty(globalThis, "window", {
  value: { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1 },
  configurable: true,
});

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
});

describe("zooming on a visit", () => {
  test("a zoom in at a far rung, with no figure of yours, comes to the rung asked for as the frames go", async () => {
    // The screen's own step is 5 (1440 by 900): six out is the rung of 2 pixels a tile, the next in the driving rung of 4.
    setZoom(-6);
    setCamera(
      { width: 0, height: 0, style: { transform: "" } },
      { x: -2_000_000, y: -2_000_000, w: 4_000_000, h: 4_000_000 },
      true,
    );
    resize();
    const was = S.view.z;
    expect(was).toBeLessThan(1);
    expect(zoom(1, 720, 450)).toBe(true);
    // The frames of half a second: the move between rungs ends, and the rung zoomed in to is stood at.
    for (let k = 0; k < 30; k++) {
      await Bun.sleep(17);
      ease(1 / 60);
    }
    expect(S.view.z).toBe(was * 2);
  });
});
