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
import { markOf } from "../src/map/draw.ts";
import { markerReach } from "../src/map/marker-reach.ts";
import { spriteHeight, spriteWidth } from "../src/map/pixels.ts";
import { platePicture, wordPixels } from "../src/map/plates.ts";
import type { Bounds } from "../src/map/zoom.ts";
import { countryFar } from "../src/zoom.ts";

/**
 * The towns on the screen named at the Country rung, on the real plan (the seed's base, as `bun run pins`
 * keeps it in `.cache/plans`), at a desktop's 2560 by 1440 and a phone's 412 by 915 (2.625 to a pixel),
 * you at the capital in the middle of the view (the rung bar's Country step, C13), the names' words as
 * wide as the page's font has them: each name drawn touching its own town's mark (the owner's call,
 * 12-08), never another's; and a town is left unnamed only where it is crowded, its mark within a name's
 * reach of you, of the interface over the map as Firefox laid it at these sizes (`ui/covers.ts`: the
 * purse, the corner's buttons, the country's bar, the rung bar; CSS pixels), of the screen's edge or of
 * another name (`map/plates.ts`: a name with no free side is left off, its mark still there).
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
  // Words measured as the page's font has them, near enough: each letter half its size (the stand-ins measure none).
  const made = document.createElement.bind(document);
  const measured = (): unknown => {
    const c = made("canvas");
    const own = c.getContext.bind(c);
    const g = own("2d");
    const font = { now: "" };
    const pen = new Proxy(g ?? {}, {
      get: (t, k) =>
        k === "measureText"
          ? (text: string) => ({ width: text.length * Number.parseFloat(font.now) * 0.5 })
          : Reflect.get(t, k),
      set: (t, k, v) => (k === "font" ? ((font.now = String(v)), true) : Reflect.set(t, k, v)),
    });
    return Object.assign(c, { getContext: (kind: string) => (kind === "2d" ? pen : own(kind)) });
  };
  Object.defineProperty(globalThis, "document", { value: { createElement: measured }, configurable: true });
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

/** How far apart two boxes are, 0 where they meet. */
const apart = (a: Bounds, b: Bounds): number =>
  Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1));

const net: PartsNet = { get: async () => new Response(null, { status: 404 }), after: (_ms, fn) => fn() };
const homes: Homes = {
  choices: async () => ({ is: "shut" }),
  take: async () => ({ is: "failed" }),
  claims: async () => [],
};

describe("the Country rung on the real plan", () => {
  for (const screen of SCREENS) {
    test(`at ${screen.name}, names each town on the screen touching its own mark, and leaves one unnamed only where it is crowded`, async () => {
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
        far.frame(p, sc, 1_000 + k * 1_000);
        p.end();
        // oxlint-disable-next-line no-await-in-loop -- the far map's answers between two frames
        await Bun.sleep(5);
      }
      const drawn = new Map<unknown, Bounds>();
      const pen: Pen = {
        rect: () => {},
        pic: (pic, x, y) => void drawn.set(pic, { x0: x, y0: y, x1: x + pic.width, y1: y + pic.height }),
      };
      far.plates(pen, kept);
      const names = townNames(region.layout.towns);
      const onScreen = region.layout.towns.filter((t) => {
        const [x, y] = [t.x * s - sc.c.x, t.y * s - sc.c.y];
        return x >= 0 && y >= 0 && x < cw && y < ch;
      });
      // Each town's mark on the screen (`draw.ts`, `markOf`, as large as the words' pixels).
      const markAt = (t: (typeof onScreen)[number]): Bounds => {
        const kind = markOf({ x: t.x, y: t.y, w: 0, h: 0, name: "", capital: t.id === 0, kind: t.kind });
        const [w, h, x, y] = [
          spriteWidth(kind) * px,
          spriteHeight(kind, px),
          Math.floor(t.x * s) - sc.c.x,
          Math.floor(t.y * s) - sc.c.y,
        ];
        return {
          x0: Math.round(x - w / 2),
          y0: Math.round(y - h / 2),
          x1: Math.round(x - w / 2) + w,
          y1: Math.round(y - h / 2) + h,
        };
      };
      const wrong: string[] = [];
      const crowds = [...kept, ...drawn.values()];
      for (const t of onScreen) {
        const name = names.get(t.id) ?? `town ${t.id}`;
        const mark = markAt(t);
        const box = drawn.get(platePicture(name, true, px));
        if (box !== undefined) {
          // Touching its own mark: never further than its own height, nor nearer another town's.
          if (apart(box, mark) > box.y1 - box.y0) wrong.push(`${name} stands ${apart(box, mark)} px from its mark`);
          continue;
        }
        // Left off: its mark within its name's reach of you, the interface, the screen's edge or a name drawn.
        const reach = name.length * 5 * px + 4 * px;
        const edge = Math.min(mark.x0, mark.y0, cw - mark.x1, ch - mark.y1) < reach;
        if (!edge && !crowds.some((c) => apart(c, mark) < reach)) wrong.push(`${name} is unnamed with room round it`);
      }
      expect(onScreen.length).toBeGreaterThan(10);
      expect(drawn.size).toBeGreaterThan(onScreen.length / 2);
      expect(wrong).toEqual([]);
    });
  }
});
