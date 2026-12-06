/**
 * The claims you hear (`claims.ts`): the room's marks read as claims, any other mark or one that does
 * not read let go; and whose site a place is on, or beside, or none, by the plan's boxes.
 */
import { describe, expect, test } from "bun:test";

import { PIXEL_UNITS } from "@sequoia-leaf/core";
import type { Mark } from "@sequoia-leaf/kit/country.ts";

import { testCountry } from "../../test/country.ts";
import { fromCountry, runAt } from "../origin.ts";
import { BESIDE, type Claim, claimOf, claimsIn, whoseAt } from "./claims.ts";

const region = testCountry();
/** The test country's one home site (`test/country.ts`): its box in tiles, and its number. */
const SITE = region.layout.sitesIn(32560, 32862, 32600, 32890).find((s) => s.kind === "home");
if (SITE === undefined) throw new Error("no home site in the test country");

/** A claim's mark as the room puts it, at the middle of a gate's tile. */
const mark = (site: number, name: unknown, gate = { x: SITE.x + 20, y: SITE.y }): Mark => ({
  key: `site:${site}`,
  x: (gate.x * 16 + 8) * PIXEL_UNITS,
  y: (gate.y * 16 + 8) * PIXEL_UNITS,
  body: { site, kind: "home", owner: "p-quillon", name, land: "ab12" },
});
/** A place of the page at a tile of the country (its middle). */
const at = (tx: number, ty: number) => fromCountry(tx * 16 + 8, ty * 16 + 8);

describe("the claims you hear", () => {
  test("a claim's mark reads as the claim, its gate where the page draws it; any other mark, or one that does not read, is none", () => {
    runAt({ x: 0, y: 0 });
    const c = claimOf(mark(SITE.n, "Quillon"));
    expect(c).toEqual({
      site: SITE.n,
      kind: "home",
      owner: "p-quillon",
      name: "Quillon",
      land: "ab12",
      gate: { x: (SITE.x + 20) * 16 + 8, y: SITE.y * 16 + 8 },
    });
    expect(claimOf(mark(SITE.n, null))?.name).toBeNull();
    expect(claimOf({ key: "board:1", x: 0, y: 0, body: { site: 1 } })).toBeNull();
    expect(claimOf({ key: "site:1", x: 0, y: 0, body: { site: "1", kind: "home" } })).toBeNull();
    expect(claimsIn([mark(SITE.n, "Quillon"), { key: "x", x: 0, y: 0, body: null }]).length).toBe(1);
  });

  test("a place on a claimed site is on it; within a few tiles of its box, beside it; further, or by a site nobody holds, none", () => {
    runAt({ x: 0, y: 0 });
    const claims: Claim[] = claimsIn([mark(SITE.n, "Quillon")]);
    const [quillon] = claims;
    if (quillon === undefined) throw new Error("no claim read");
    expect(whoseAt(region, claims, at(SITE.x + 5, SITE.y + 5))).toEqual({ claim: quillon, on: true });
    expect(whoseAt(region, claims, at(SITE.x - 3, SITE.y + 5))?.on).toBe(false);
    expect(whoseAt(region, claims, at(SITE.x - BESIDE - 2, SITE.y + 5))).toBeNull();
    expect(whoseAt(region, [], at(SITE.x + 5, SITE.y + 5))).toBeNull();
    // Through a change of place, the same tile of the country is on the same site.
    runAt({ x: 32000 * 16, y: 32800 * 16 });
    expect(whoseAt(region, claims, at(SITE.x + 5, SITE.y + 5))?.on).toBe(true);
    runAt({ x: 0, y: 0 });
  });

  test("where two claimed sites' boxes lie over each other, you are on the one whose outline you stand in", () => {
    // Two sites side by side, their boxes over each other by ten tiles; the line between them at x = 105.
    const west = { ...SITE, n: 1, x: 0, y: 0, w: 110, h: 50 };
    const east = { ...SITE, n: 2, x: 100, y: 0, w: 110, h: 50 };
    const layout = {
      sitesIn: () => [west, east],
      siteAt: (x: number, y: number) => (y < 0 || y >= 50 ? undefined : x < 105 ? west : x < 210 ? east : undefined),
    };
    const claims: Claim[] = [1, 2].map((n) => ({
      site: n,
      kind: "home",
      owner: `p-${n}`,
      name: `N${n}`,
      land: "ab12",
      gate: at(n * 100, 0),
    }));
    for (const [tx, site] of [
      [102, 1],
      [107, 2],
    ] as const)
      expect(whoseAt({ layout }, claims, at(tx, 20))).toMatchObject({ claim: { site }, on: true });
  });
});
