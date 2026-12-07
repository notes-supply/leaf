/**
 * The country's near steps (`camera.ts`) are its own floor's, whatever ground the page's floor paints
 * now: a yard alone's floor, after its country could not be had, is its whole ground, which may be a
 * larger window than the country's, and must not let the yard come out at a step the country does not
 * stand at (the view would stand there with more ground than the country's floor holds, then jump a
 * step at the next resize).
 */
import { afterAll, describe, expect, test } from "bun:test";

import { LAND } from "@sequoia-leaf/factory";
import { standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { card } from "../test/floor-watch.ts";

const away = standInCanvases(card);
const { makeGround } = await import("./art/ground.ts");
const { countryKeeps, resize, setCamera, setZoom } = await import("./camera.ts");
const { floorFor, floorWindow, windowSize } = await import("./floor.ts");
const { Painter } = await import("@sequoia-leaf/kit/painter.ts");
const { scope } = await import("@sequoia-leaf/kit/scope.ts");
const { S } = await import("./state.ts");
const { furthestNear, natural } = await import("./zoom.ts");
// A phone's window, once what reads the window as it loads has loaded.
Object.defineProperty(globalThis, "window", {
  value: { innerWidth: 412, innerHeight: 915, devicePixelRatio: 2.625 },
  configurable: true,
});
afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
  away();
});

describe("the country's near steps", () => {
  test("are its own floor's: a yard alone's floor, its whole ground a larger window, does not let the yard come out at a step the country does not stand at", () => {
    // A card as a browser gives it, and a yard alone whose ground (a large yard's, its forest round it) is wider than the country's window.
    card.most = 16_384;
    const ground = { ...makeGround(LAND), bounds: { x: 0, y: 0, w: 4_000, h: 4_000 } };
    const p = must(Painter.open(document.createElement("canvas"), scope()), "painter");
    floorFor(ground, p);
    const [cw, ch] = [Math.round(412 * 2.625), Math.round(915 * 2.625)];
    const [alone, country] = [
      furthestNear(cw, ch, must(floorWindow(), "window")),
      furthestNear(cw, ch, windowSize(2048)),
    ];
    expect([alone, country]).toEqual([2, 3]);
    // At the yard alone's step 2, which the country does not stand at on a phone: the yard waits.
    setZoom(2 - natural(cw, ch));
    setCamera({ width: 0, height: 0, style: { transform: "" } }, ground.bounds, false);
    resize();
    expect([S.view.z, countryKeeps()]).toEqual([2, false]);
  });
});
