/**
 * The camera of a yard drawn before its country (`camera.ts`, `come-out.ts`): while the country comes
 * it has the country's near steps alone, and coming out puts it on the country's ladder at the same
 * scale and place, at every step it can stand at: no handover moves the view. The next step out is the
 * country's first far rung.
 */
import { afterAll, describe, expect, test } from "bun:test";

const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { intoCountry, resize, rungNow, setCamera, setZoom, zoomSteps } = await import("./camera.ts");
const { S } = await import("./state.ts");
const { countryFar, ZOOM } = await import("./zoom.ts");
// A phone's window, once what reads the window as it loads has loaded.
Object.defineProperty(globalThis, "window", {
  value: { innerWidth: 412, innerHeight: 915, devicePixelRatio: 2.625 },
  configurable: true,
});

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "document");
});

const COUNTRY = { x: 0, y: 0, w: 4096 * 16, h: 4096 * 16 };
const [W, H] = [Math.round(412 * 2.625), Math.round(915 * 2.625)];

describe("the camera of a yard drawn before its country", () => {
  test("waiting, its near steps alone; coming out at each, the same scale and place, and the next step out the country's first far rung", () => {
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    const seen: number[] = [];
    for (let asked = ZOOM.in; asked >= -4; asked--) {
      setZoom(asked);
      setCamera(canvas, COUNTRY, false, true);
      resize();
      Object.assign(S.cam, { x: 515_000, y: 520_000 });
      resize();
      const before = { z: S.view.z, x: S.cam.x, y: S.cam.y };
      // Waiting: never a far step, however far out it is asked.
      expect(before.z).toBeGreaterThanOrEqual(1);
      seen.push(before.z);
      intoCountry(canvas);
      expect({ z: S.view.z, x: S.cam.x, y: S.cam.y }).toEqual(before);
      expect(rungNow()).toBe("yard");
    }
    // Asked further out than the near steps go, the nearest the floor's window holds: and one step out of it in the country, the first far rung.
    expect(Math.min(...seen)).toBe(seen.at(-1) ?? -1);
    setZoom(zoomSteps() - 1);
    resize();
    expect(S.view.z * 16).toBe(countryFar(W, H)[0] ?? -1);
  });
});
