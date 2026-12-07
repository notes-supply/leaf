/**
 * What stands in the country round a yard on its site, and its lights (`countryside.ts`), come in with
 * the country's ground: drawn over the yard on its site's ground as soon as its country opens, before
 * you come out into it (no ground bare for seconds, then everything at once); never over a yard alone's
 * ground (the country not had meanwhile); and the page's country's over whatever ground, once out.
 */
import { afterAll, describe, expect, test } from "bun:test";

import { COUNTRY_SEED, partPath } from "@sequoia-leaf/country";
import { LAND } from "@sequoia-leaf/factory";
import { baseBytes, type PlanBase, workedWaters } from "@sequoia-leaf/land";

import { makeGround } from "./art/ground.ts";
import { sitedGround } from "./art/sited.ts";
import type { PartsNet } from "./country.ts";
import { lightsRound, openCountryside, standsRound } from "./countryside.ts";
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
afterAll(() => Reflect.deleteProperty(globalThis, "document"));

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

/** How many things stand, and how many lights shine, round the view over a ground. */
function listed(ground: GroundSource): [number, number] {
  const n = { things: 0, lights: 0 };
  standsRound(VIEW, ground, () => void n.things++);
  lightsRound(VIEW, ground, () => void n.lights++);
  return [n.things, n.lights];
}

describe("what stands in the country round a yard on its site", () => {
  test("comes in with the country's ground: over the yard's ground once the country opens, before you come out; never over a yard alone's; once out, the page's over any", async () => {
    runAt({ x: SITE.box.x * 16, y: SITE.box.y * 16 });
    const sited = { site: SITE, ground: sitedGround(null, LAND) };
    const alone = makeGround(LAND);
    // Before the country opens: nothing.
    expect(listed(sited.ground)).toEqual([0, 0]);
    const c = await openCountryside(LAND, net, false, sited);
    if (c === null) throw new Error("the country did not open");
    // Opened, not yet the page's: what stands is drawn with its ground, and over the yard alone's, nothing.
    const withGround = listed(sited.ground);
    expect(withGround[0]).toBeGreaterThan(0);
    expect(listed(alone)).toEqual([0, 0]);
    // You come out: the same, over the ground the page draws, whichever.
    c.arrive();
    expect([listed(sited.ground), listed(alone)]).toEqual([withGround, withGround]);
  });
});
