import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { COUNTRY_SEED, STARTER, townNames } from "@sequoia-leaf/country";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { inRepo, keptRegion } from "@sequoia-leaf/land/cache";

import { CountryRegion, type PartsNet } from "../src/country.ts";
import type { Homes } from "../src/home/routes.ts";
import { CountryFar } from "../src/map/country.ts";
import { markerReach } from "../src/map/marker-reach.ts";
import { platePicture, wordPixels } from "../src/map/plates.ts";
import type { Bounds } from "../src/map/zoom.ts";
import { countryFar } from "../src/zoom.ts";

/**
 * Every town on the screen is named at the Country rung, on the real plan (the seed's base, as `bun run
 * pins` keeps it in `.cache/plans`): a name with nowhere free is left off (`map/plates.ts`), and none
 * may be a town's. At a desktop's 2560 by 1440 and a phone's 412 by 915 (2.625 to a pixel), you at the
 * capital in the middle of the view (the rung bar's Country step, C13), clear of you and of the interface
 * over the map as Firefox laid it at these sizes (`ui/covers.ts`: the purse, the corner's buttons, the
 * country's bar, the rung bar; CSS pixels).
 */
const SCREENS = [
  {
    name: "2560 by 1440",
    w: 2560,
    h: 1440,
    dpr: 1,
    u: 3,
    covers: [
      [12, 30, 324, 72],
      [2179, 12, 300, 60],
      [2488, 12, 60, 60],
      [850, 1332, 861, 96],
      [12, 554, 246, 333],
    ],
  },
  {
    name: "412 by 915",
    w: 412,
    h: 915,
    dpr: 2.625,
    u: 2,
    covers: [
      [8, 8, 206, 48],
      [364, 110, 40, 40],
      [364, 156, 40, 40],
      [8, 805, 396, 102],
      [8, 386, 79, 144],
    ],
  },
] as const;

const away = { take: (): void => undefined };
const style = { u: 2 };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: () => ({ getPropertyValue: (k: string) => (k === "--u" ? `${style.u}px` : ""), visibility: "visible" }),
    configurable: true,
  });
});
afterAll(() => {
  away.take();
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "getComputedStyle");
});

const net: PartsNet = { get: async () => new Response(null, { status: 404 }), after: (_ms, fn) => fn() };
const homes: Homes = {
  choices: async () => ({ is: "shut" }),
  take: async () => ({ is: "failed" }),
  claims: async () => [],
};

describe("the Country rung on the real plan", () => {
  for (const screen of SCREENS) {
    test(`at ${screen.name}, names every town on the screen`, async () => {
      Object.defineProperty(globalThis, "window", {
        value: { innerWidth: screen.w, innerHeight: screen.h, devicePixelRatio: screen.dpr },
        configurable: true,
      });
      style.u = screen.u;
      const region = keptRegion(STARTER, COUNTRY_SEED, inRepo(), false);
      const far = new CountryFar(new CountryRegion(net, region), null, net, homes);
      const [cw, ch] = [Math.round(screen.w * screen.dpr), Math.round(screen.h * screen.dpr)];
      const s = countryFar(cw, ch).at(-1) ?? 1;
      const capital = region.layout.towns[0];
      if (capital === undefined) throw new Error("no capital");
      const sc = {
        s,
        c: { x: Math.round(capital.x * s - cw / 2), y: Math.round(capital.y * s - ch / 2) },
        w: cw,
        h: ch,
      };
      const px = wordPixels(screen.dpr);
      const r = markerReach(px);
      const kept: Bounds[] = [
        ...screen.covers.map(([x, y, w, h]) => ({
          x0: x * screen.dpr,
          y0: y * screen.dpr,
          x1: (x + w) * screen.dpr,
          y1: (y + h) * screen.dpr,
        })),
        { x0: cw / 2 - r, y0: ch / 2 - r, x1: cw / 2 + r, y1: ch / 2 + r },
      ];
      const p = Painter.open(makeCanvas(cw, ch).c, scope());
      if (p === null) throw new Error("no painter");
      for (let k = 0; k < 3; k++) {
        p.begin(null);
        far.frame(p, sc, 1_000 + k * 1_000, kept);
        p.end();
        // oxlint-disable-next-line no-await-in-loop -- the far map's answers between two frames
        await Bun.sleep(5);
      }
      const drawn = new Set<unknown>();
      const pen: Pen = { rect: () => {}, pic: (pic) => void drawn.add(pic) };
      far.plates(pen, kept);
      const names = townNames(region.layout.towns);
      const onScreen = region.layout.towns.filter((t) => {
        const [x, y] = [t.x * s - sc.c.x, t.y * s - sc.c.y];
        return x >= 0 && y >= 0 && x < cw && y < ch;
      });
      const unnamed = onScreen
        .map((t) => names.get(t.id) ?? `town ${t.id}`)
        .filter((n) => !drawn.has(platePicture(n, true, px)));
      expect(onScreen.length).toBeGreaterThan(10);
      expect(unnamed).toEqual([]);
    });
  }
});
