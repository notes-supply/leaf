/**
 * The camera of a yard drawn before its country (`camera.ts`, `come-out.ts`): while the country comes
 * it has the country's near steps alone, and coming out puts it on the country's ladder at the same
 * scale and place, at every step it can stand at: no handover moves the view. The next step out is the
 * country's first far rung. A yard alone meanwhile (the country could not be had) has nearer steps,
 * which the country does not stand at: it comes out only at one the country does. A far rung the
 * member kept is theirs while the waiting view cannot stand at it, and is gone to once out.
 */
import { afterAll, describe, expect, test } from "bun:test";

const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { countryKeeps, ease, intoCountry, resize, rungNow, setCamera, setZoom, toKept, zoomSteps } =
  await import("./camera.ts");
const { windowSize } = await import("./floor.ts");
const { GLIDE_MS } = await import("./glide.ts");
const { S } = await import("./state.ts");
const { countryFar, furthestNear, natural, tilePx, ZOOM } = await import("./zoom.ts");

/** The screens: a phone, the owner's desktop, and a laptop at twice its pixels. */
const PHONE = { innerWidth: 412, innerHeight: 915, devicePixelRatio: 2.625 };
const DESKTOP = { innerWidth: 2560, innerHeight: 1440, devicePixelRatio: 1 };
const LAPTOP = { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 2 };
/** The page in a window (once what reads the window as it loads has loaded), and its size in device pixels. */
function on(w: typeof PHONE): [number, number] {
  Object.defineProperty(globalThis, "window", { value: w, configurable: true });
  return [Math.round(w.innerWidth * w.devicePixelRatio), Math.round(w.innerHeight * w.devicePixelRatio)];
}
on(PHONE);

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "document");
});

const COUNTRY = { x: 0, y: 0, w: 4096 * 16, h: 4096 * 16 };
/** A yard alone's ground (its forest round it), where the page's places put the yard on its site. */
const ALONE = { x: 513_000, y: 518_000, w: 4_000, h: 4_000 };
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

  test("a yard alone meanwhile, its country come late: it comes out only at a step the country stands at, the same scale and place; at a nearer one it would move the view, so it waits (desktop and phone)", () => {
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    const waits: Record<string, number[]> = {};
    const nearer: Record<string, number[]> = {};
    for (const [name, size] of Object.entries({ PHONE, DESKTOP, LAPTOP })) {
      const [w, h] = on(size);
      const base = natural(w, h);
      waits[name] = [];
      // The near steps the country does not stand at: their view more than half the floor's window each way (a card's own, no floor here).
      const nearest = furthestNear(w, h, windowSize(2048));
      nearer[name] = Array.from({ length: nearest - 1 }, (_, k) => nearest - 1 - k);
      for (let step = base + ZOOM.in; step >= 1; step--) {
        setZoom(step - base);
        setCamera(canvas, ALONE, false);
        resize();
        Object.assign(S.cam, { x: 515_000, y: 520_000 });
        resize();
        const before = { z: S.view.z, x: S.cam.x, y: S.cam.y };
        expect(before.z).toBe(step);
        const keeps = countryKeeps();
        if (!keeps) waits[name]?.push(step);
        intoCountry(canvas);
        if (keeps) expect({ z: S.view.z, x: S.cam.x, y: S.cam.y }).toEqual(before);
        else expect(S.view.z).toBeGreaterThan(before.z);
      }
    }
    // The steps it waits at: those the country does not stand at, and on every screen at least the yard alone's step 1.
    expect(waits).toEqual(nearer);
    expect([waits.PHONE?.at(-1), waits.DESKTOP?.at(-1), waits.LAPTOP?.at(-1)]).toEqual([1, 1, 1]);
    on(PHONE);
  });

  test("a far rung the member kept: held to the near steps while the country comes, kept as theirs, and eased out to once in it", async () => {
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    const [w, h] = on(PHONE);
    const base = natural(w, h);
    // The rung a pixel a tile, kept from last time.
    const rung = 1 - countryFar(w, h).indexOf(1);
    setZoom(rung - base);
    setCamera(canvas, COUNTRY, false, true);
    resize();
    Object.assign(S.cam, { x: 515_000, y: 520_000 });
    resize();
    // Waiting: a near step; what is kept is still the member's rung.
    expect(S.view.z).toBeGreaterThanOrEqual(1);
    expect(zoomSteps()).toBe(rung - base);
    // Out: eased to it.
    intoCountry(canvas);
    toKept();
    await Bun.sleep(GLIDE_MS + 30);
    ease(0);
    expect([S.view.z * 16, zoomSteps()]).toEqual([tilePx(rung, countryFar(w, h)), rung - base]);
  });
});
