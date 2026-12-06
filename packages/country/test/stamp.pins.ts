/**
 * The stamp on the seed's capital (`stamp.ts`): for each ring, how many of its 425 home sites hold a
 * yard that has reached every plot out to that ring (as many as the survey counted for the guild land
 * out to it, with 4 tiles clear: `packages/land/tools/survey.ts`), and how many one that has reached a
 * single plot of that ring on each side; and on such sites, that every plot the yard has reached keeps
 * its tiles and its offset from the yard plot's corner, and the land is sound.
 */
import { describe, expect, test } from "bun:test";

import { LAND, landOf, PLOTS } from "@sequoia-leaf/factory";
import { keptRegion, keptTown } from "@sequoia-leaf/land/cache";

import { COUNTRY_SEED, homeRule, landParts, siteGround, stampOn, STARTER } from "../src/index.ts";
import { shapeFaults, stampFaults } from "./checks.ts";

const REGION = keptRegion(STARTER, COUNTRY_SEED, undefined, true);
const SITES = keptTown(STARTER, REGION, 0).cuts.map((cut) => siteGround(REGION, cut.parcel));

/** Every plot of the guild land out to a ring, by id. */
const outTo = (ring: number): string[] => LAND.plots.filter((p) => p.ring <= ring).map((p) => p.id);

/** The plot of a ring due north, south, east or west of the yard. */
const side = (ring: number, col: number, row: number): string =>
  PLOTS.find((p) => p.col === col * ring && p.row === row * ring)?.id ?? "";
const SIDES = [
  ["north", 0, -1],
  ["south", 0, 1],
  ["east", 1, 0],
  ["west", -1, 0],
] as const;

describe("the stamp on the capital's 425 home sites", () => {
  test("holds the whole guild land out to each ring on as many sites as the survey found", () => {
    expect(SITES.length).toBe(425);
    const whole = [1, 2, 3, 4].map((ring) => SITES.filter((g) => stampOn(g, outTo(ring)) !== null).length);
    console.log(`Sites that hold a yard that has reached every plot out to rings 1 to 4: ${whole.join(", ")}`);
    expect(whole).toEqual([425, 396, 143, 1]);
  });

  test("holds a yard that has reached one plot of a ring on each side, and every plot it has reached keeps its tiles and offset", () => {
    const lines: string[] = [];
    for (const ring of [2, 3, 4])
      for (const [name, col, row] of SIDES) {
        const reached = [side(ring, col, row)];
        const holding = SITES.filter((g) => stampOn(g, reached) !== null);
        lines.push(`ring ${ring}, ${name} (${reached[0]}): ${holding.length}`);
        for (const g of holding.slice(0, 3)) {
          const land = landOf(landParts(g, homeRule(reached)));
          expect([reached[0], ...stampFaults(land), ...shapeFaults(land)]).toEqual([reached[0]]);
          expect(land.plots.some((p) => p.id === reached[0])).toBe(true);
        }
        expect(holding.length).toBeGreaterThanOrEqual([425, 396, 143, 1][ring - 1] ?? 0);
      }
    console.log(`Sites that hold a yard that has reached one plot of a ring: ${lines.join("; ")}`);
  });
});
