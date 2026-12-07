/**
 * What a press on the far map is on (`map/country.ts`, `placeAt`): a town by its square or its name, a
 * site of a town's by its outline at a town's rungs, nothing on bare land; and how a site is marked
 * (`siteLook`), an outpost town's free site not for you while you may take no outpost. The key to the
 * outlines says the fences' own colours (`OUTLINE_KEY`).
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Parcel } from "@sequoia-leaf/land";

import { testCountry } from "../../test/country.ts";
import { CountryRegion, type PartsNet } from "../country.ts";
import type { Homes } from "../home/routes.ts";
import { CountryFar, siteLook } from "./country.ts";
import { OUTLINE_KEY, paintOf } from "./fences.ts";
import { drawMarked, markPlace } from "./pressed.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
  Object.defineProperty(globalThis, "window", { value: { devicePixelRatio: 1 }, configurable: true });
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: () => ({ getPropertyValue: () => "" }),
    configurable: true,
  });
});
afterAll(() => {
  away.take();
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "getComputedStyle");
});

const homes: Homes = {
  choices: async () => ({ is: "shut" }),
  take: async () => ({ is: "failed" }),
  claims: async () => [],
};
const net: PartsNet = { get: async () => new Response(null, { status: 404 }), after: (_ms, fn) => fn() };

describe("a press on the far map", () => {
  test("is on a town by its square, on a capital's site by its outline at the Town rung, and on nothing on bare land", async () => {
    const region = testCountry();
    const far = new CountryFar(new CountryRegion(net, region), null, net, homes);
    const capital = region.layout.towns[0];
    if (capital === undefined) throw new Error("no capital");
    const c = makeCanvas(1280, 720).c;
    const p = Painter.open(c, scope());
    if (p === null) throw new Error("no painter");
    // The Town rung, half a pixel a tile, the capital in the middle; drawn twice, the drawing made between.
    const sc = {
      s: 1 / 2,
      c: { x: Math.round(capital.x / 2) - 640, y: Math.round(capital.y / 2) - 360 },
      w: 1280,
      h: 720,
    };
    for (let k = 0; k < 2; k++) {
      p.begin(null);
      far.frame(p, sc, 1_000 + k);
      p.end();
      // oxlint-disable-next-line no-await-in-loop -- the far maps' answers between two frames
      await Bun.sleep(5);
    }
    expect(far.placeAt(capital.x, capital.y)).toEqual({ is: "town", town: 0 });
    // The test country's site beside the capital (`test/country.ts`): 32,560 to 32,600 across, 32,862 to 32,890 down.
    const on = far.placeAt(32_580.5, 32_876.5);
    expect([on?.is, on?.is === "site" ? on.look : null]).toEqual(["site", "free"]);
    expect(far.placeAt(capital.x + 1_000, capital.y - 600)).toBeNull();
  });
});

describe("a site's mark far out", () => {
  const p: Parcel = {
    n: 4,
    kind: "home",
    town: 1,
    x: 10,
    y: 10,
    w: 8,
    h: 8,
    cut: { x: 14, y: 14 },
    gate: null,
    way: [],
    area: 64,
    hash: 0,
  };
  test("yours, somebody's, free; and an outpost town's free site, while you may take no outpost, not for you", () => {
    expect([
      siteLook(p, { x: 10, y: 10, w: 8, h: 8 }, new Map()),
      siteLook(p, null, new Map([[4, "Quillon"]]), true),
      siteLook(p, null, new Map()),
      siteLook(p, null, new Map(), true),
    ]).toEqual(["yours", "taken", "free", "cannot"]);
  });

  test("the key says each outline in the fences' own colours", () => {
    expect(OUTLINE_KEY.map(([words]) => words)).toEqual([
      "Free",
      "Taken, in the holder's colour",
      "Yours",
      "Not for you",
    ]);
    expect([OUTLINE_KEY[0]?.[1], OUTLINE_KEY[2]?.[1], OUTLINE_KEY[3]?.[1]]).toEqual([
      [paintOf("free", -1).fence],
      [paintOf("yours", -1).fence],
      [paintOf("cannot", -1).fence],
    ]);
    expect(OUTLINE_KEY[1]?.[1]).toEqual([0, 1, 2].map((h) => paintOf("taken", h).fence));
  });
});

/** The rectangles a pen is asked to fill. */
const pen = () => {
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  return {
    rects,
    g: { rect: (x: number, y: number, w: number, h: number) => void rects.push({ x, y, w, h }), pic: () => {} },
  };
};

describe("the place pressed, marked on the map while its card is up", () => {
  test("a site's outline traced, every stroke on its edge; a town's square ringed; nothing once the card goes", () => {
    const region = testCountry();
    const site = region.layout.siteAt(32_580, 32_876);
    if (site === undefined) throw new Error("no site");
    // A tile 16 of the picture's pixels: the page's pixels as they are, `z` 1.
    markPlace(region, { is: "site", site, look: "free", holder: null, name: null });
    const traced = pen();
    drawMarked(traced.g, 0, 0, 1, 2);
    const inside = traced.rects.every(
      (r) =>
        r.x >= site.x * 16 - 4 &&
        r.y >= site.y * 16 - 4 &&
        r.x + r.w <= (site.x + site.w) * 16 + 4 &&
        r.y + r.h <= (site.y + site.h) * 16 + 4,
    );
    expect([traced.rects.length > 8, inside]).toEqual([true, true]);
    markPlace(region, { is: "town", town: 0 });
    const ringed = pen();
    drawMarked(ringed.g, 0, 0, 1, 2);
    // Ink then cream, each four sides.
    expect(ringed.rects.length).toBe(8);
    markPlace(null, null);
    const gone = pen();
    drawMarked(gone.g, 0, 0, 1, 2);
    expect(gone.rects).toEqual([]);
  });
});
