/**
 * What stands in the country round a yard on its site (`countryside.ts`), found by the land's workers
 * (`Rounds`, stand-in workers finding it with the very function the real ones do, `standingIn`): asked
 * for ahead before you come out into the country, taken once it comes, and drawn over the yard on its
 * site's ground then; never over a yard alone's ground; the page's country's over any once out.
 */
import { afterAll, describe, expect, test } from "bun:test";

import { COUNTRY_SEED, partPath } from "@sequoia-leaf/country";
import { LAND } from "@sequoia-leaf/factory";
import { baseBytes, type PlanBase, workedWaters } from "@sequoia-leaf/land";

import { type Standing, standingIn } from "./art/country/standing.ts";
import { makeGround } from "./art/ground.ts";
import { sitedGround } from "./art/sited.ts";
import type { PartsNet } from "./country.ts";
import { lightsRound, openCountryside, standsRound } from "./countryside.ts";
import { floorHelp } from "./floor-help.ts";
import type { GroundSource } from "./ground-source.ts";
import { runAt } from "./origin.ts";

// A page's canvases (the far map's, the pictures of what stands), which a test has none of: each a size, drawing nothing.
const pixels = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
const context = new Proxy(
  {},
  {
    get: (_, k) =>
      k === "createImageData"
        ? pixels
        : k === "getImageData"
          ? (_x: number, _y: number, w: number, h: number) => pixels(w, h)
          : () => undefined,
    set: () => true,
  },
);
Object.defineProperty(globalThis, "document", {
  value: { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => context }) },
  configurable: true,
});
afterAll(() => {
  Reflect.deleteProperty(globalThis, "document");
  floorHelp.now = () => null;
});

/** A plan of one town and no roads, and the yard's site beside it (its box in tiles). */
const BASE: PlanBase = {
  towns: [{ id: 0, x: 32768, y: 32768, kind: "metropolis", ground: 500, home: 2500, square: [12, 8] }],
  roads: [],
};
const SITE = {
  kind: "home",
  town: 0,
  box: { x: 32_960, y: 32_960, w: LAND.w, h: LAND.h },
  gate: { x: 32_970, y: 32_960 },
  owner: "Me",
} as const;

/** Leaf as the page sees it: the waters and the base, and none of anything else. */
const PARTS: Record<string, Uint8Array<ArrayBuffer>> = {
  [partPath("waters")]: workedWaters(COUNTRY_SEED),
  [partPath("base")]: baseBytes(BASE),
};
const net: PartsNet = {
  get: (path) => {
    const bytes = PARTS[path];
    return Promise.resolve(bytes ? new Response(bytes) : new Response(null, { status: 404 }));
  },
  after: (_ms, fn) => queueMicrotask(fn),
};

/** A view round the yard, in the page's pixels (the yard's corner at 0, 0). */
const VIEW = { x: -1_200, y: -1_200, w: 4_000, h: 4_000 };

/** How many things stand round the view over a ground. */
function standing(ground: GroundSource): number {
  let n = 0;
  standsRound(VIEW, ground, () => void n++);
  lightsRound(VIEW, ground, () => undefined);
  return n;
}

/** A mark of the stand-in workers' own in what they found: a board at a box's corner, off the yard. */
const isTheirs = (s: { list: string; n: number }): boolean => s.list === "board" && s.n === 7;

describe("what stands in the country round a yard on its site, found by the land's workers", () => {
  test("is asked for ahead before you come out, taken once it comes, and drawn over the yard's ground; never over a yard alone's", async () => {
    runAt({ x: SITE.box.x * 16, y: SITE.box.y * 16 });
    const sited = { site: SITE, ground: sitedGround(null, LAND) };
    const alone = makeGround(LAND);
    const c = await openCountryside(LAND, net, false, sited);
    if (c === null) throw new Error("the country did not open");
    // The land's workers, finding what stands as the real ones do; what they found marked as theirs.
    const asked: number[] = [];
    floorHelp.now = () => ({
      room: 0,
      workers: 1,
      takes: false,
      ground: () => Promise.resolve(null),
      stands: (x: number, y: number, w: number, h: number): Promise<Standing | null> => {
        asked.push(x);
        const found = standingIn(c.region.region, { x, y, w, h });
        return Promise.resolve({
          things: [...found.things, { list: "board", n: 7, x: x + 8, y: y + 8 }],
          lights: found.lights,
        });
      },
    });
    // Asked ahead of the view, as the camera does: not to hand until it comes; then to hand.
    c.ahead(VIEW);
    expect(asked.length).toBe(1);
    expect(c.has(VIEW)).toBe(false);
    await Promise.resolve();
    await Promise.resolve();
    expect(c.has(VIEW)).toBe(true);
    // Not yet the page's country: drawn over the yard's own ground, the workers' (their mark among it), and over a yard alone's nothing.
    expect(standing(sited.ground)).toBeGreaterThan(0);
    expect(c.round(VIEW).things.some(isTheirs)).toBe(true);
    expect(standing(alone)).toBe(0);
    expect(asked.length).toBe(1);
    // You come out: the same, over the ground the page draws, whichever.
    const before = standing(sited.ground);
    c.arrive();
    expect([standing(sited.ground), standing(alone)]).toEqual([before, before]);
  });
});
