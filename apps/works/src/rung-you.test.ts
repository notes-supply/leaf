/**
 * The rung bar's far rungs (`ladder.ts`'s `zoomToRung`, `camera.ts`'s `stepToYou`) open with you in the middle of the
 * view, whatever the view held before (the owner's C13: the Country rung opened on an empty corner of
 * the sea after the trap was called).
 */
import { afterAll, describe, expect, test } from "bun:test";

const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { ease, resize, setCamera, setZoom } = await import("./camera.ts");
const { leave, placeYou } = await import("./figure/you.ts");
const { GLIDE_MS } = await import("./glide.ts");
const { S } = await import("./state.ts");
const { countryFar } = await import("./zoom.ts");
const { zoomToRung } = await import("./ladder.ts");
Object.defineProperty(globalThis, "window", {
  value: { innerWidth: 2560, innerHeight: 1440, devicePixelRatio: 1 },
  configurable: true,
});
afterAll(() => {
  leave();
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "document");
});

describe("the rung bar's far rungs", () => {
  test("the Country rung opens with you in the middle of the view, though the view was off you before", async () => {
    const you = { x: 515_000, y: 520_000 };
    placeYou(you);
    setZoom(0);
    setCamera({ width: 0, height: 0, style: { transform: "" } }, { x: 0, y: 0, w: 0, h: 0 }, true);
    resize();
    // The view dragged well off you.
    Object.assign(S.cam, { x: you.x + 3_000, y: you.y - 2_000 });
    const far = countryFar(2560, 1440);
    zoomToRung("country");
    await Bun.sleep(GLIDE_MS + 30);
    for (let k = 0; k < 120; k++) ease(1 / 30);
    const mid = { x: S.cam.x + S.view.w / 2, y: S.cam.y + S.view.h / 2 };
    expect(S.view.z * 16).toBe(far.at(-1) ?? -1);
    expect([Math.abs(mid.x - you.x) < 16 / S.view.z, Math.abs(mid.y - you.y) < 16 / S.view.z]).toEqual([true, true]);
  });
});
