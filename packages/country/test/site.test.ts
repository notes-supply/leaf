/**
 * A site's land (`siteLand`, `landParts`) on a site drawn by hand (`drawn.ts`): what every land must be
 * (`checks.ts`), the stamp for a yard that has reached further, and that the same site and rule give
 * the same land. The same checks run on every home site of the seed's capital and two other towns in
 * `site.pins.ts`.
 */
import { describe, expect, test } from "bun:test";

import { LAND, landOf, NONE } from "@sequoia-leaf/factory";

import { HOME_VERSION, homeRule, landParts, stampOn } from "../src/index.ts";
import { clearingFaults, depositFaults, shapeFaults, siteFaults, stampFaults } from "./checks.ts";
import { drawnSite } from "./drawn.ts";

const SITE = drawnSite();
const PARTS = landParts(SITE, homeRule());
const SITED = landOf(PARTS);

/** The guild land's plots of a ring, by id. */
const ringIds = (ring: number): string[] => LAND.plots.filter((p) => p.ring === ring).map((p) => p.id);

describe("a home's land", () => {
  test("is a land the factory makes, with the homestead at its heart tile for tile", () => {
    expect(SITED.plots.filter((p) => p.ring <= 1).map((p) => p.id)).toEqual(
      LAND.plots.filter((p) => p.ring <= 1).map((p) => p.id),
    );
    expect(stampFaults(SITED)).toEqual([]);
  });

  test("divides the rest of its outline into plots in one piece, of 120 tiles or more, each touching another, all reached from the yard", () => {
    expect(shapeFaults(SITED)).toEqual([]);
    const natural = SITED.plots.filter((p) => p.ring >= 2);
    expect(natural.length).toBeGreaterThan(20);
    const tiles = natural.reduce((sum, p) => sum + p.tiles, 0) / natural.length;
    expect(Math.abs(tiles - 400)).toBeLessThan(100);
  });

  test("puts no tile outside its outline on a plot, keeps water there as water, and names each plot for what it is", () => {
    expect(siteFaults(SITED, SITE)).toEqual([]);
    const river = SITE.ground.findIndex((_, i) => SITE.inside[i] === 0 && i % SITE.w === SITE.w - 1);
    expect([SITED.water[river], SITED.plot[river]]).toEqual([1, NONE]);
  });

  test("prices a natural plot as the guild land's plots of its ring, the cheapest nearest the depot, and opens it at that ring's step", () => {
    for (const ring of [2, 3, 4]) {
      const guild = new Set(LAND.plots.filter((p) => p.ring === ring).map((p) => p.price));
      const ours = SITED.plots.filter((p) => p.ring === ring);
      expect(ours.every((p) => guild.has(p.price) && p.step === (ring === 4 ? 6 : 5))).toBe(true);
      expect(ours.map((p) => p.price)).toEqual(ours.map((p) => p.price).toSorted((a, b) => a - b));
    }
    const dearest = Math.max(...LAND.plots.filter((p) => p.ring === 4).map((p) => p.price));
    expect(SITED.plots.filter((p) => p.ring > 4).every((p) => p.price === dearest && p.step === 6)).toBe(true);
  });

  test("asks no clearing for goods made of the salvage or star crystal that lie in the plot", () => {
    expect(clearingFaults(SITED)).toEqual([]);
  });

  test("holds in each ring at least what the guild land's ring of that number holds of each thing, and all nine", () => {
    expect(depositFaults(SITED, 1)).toEqual([]);
  });

  test("is the same, byte for byte, for the same site and rule, and another under a rule of another version", () => {
    expect(JSON.stringify(landParts(drawnSite(), homeRule()))).toBe(JSON.stringify(PARTS));
    const later = { ...homeRule(), version: HOME_VERSION + 1 };
    expect(JSON.stringify(landParts(drawnSite(), later))).not.toBe(JSON.stringify(PARTS));
  });
});

describe("the stamp", () => {
  test("is laid nearest the gate of the places it may lie", () => {
    const stamp = stampOn(SITE, []);
    expect(stamp).not.toBeNull();
    const [dx, dy] = [LAND.depot[0] - LAND.origin[0], LAND.depot[1] - LAND.origin[1]];
    const far = (x: number, y: number): number => (x + dx - SITE.gate[0]) ** 2 + (y + dy - SITE.gate[1]) ** 2;
    const nearer = stampOn({ ...SITE, gate: [SITE.gate[0], 0] }, []);
    expect(far(stamp?.x ?? 0, stamp?.y ?? 0)).toBeLessThan(far(nearer?.x ?? 0, nearer?.y ?? 0));
  });

  test("for a yard that has reached the second and third rings: the guild land out to the third, each reached plot at its offset from the yard plot's corner", () => {
    const reached = ["workings", "ridge", "skyfall"];
    const sited = landOf(landParts(SITE, homeRule(reached)));
    expect(stampFaults(sited)).toEqual([]);
    expect(shapeFaults(sited)).toEqual([]);
    for (const id of reached) expect(sited.plots.some((p) => p.id === id)).toBe(true);
    expect(Math.min(...sited.plots.filter((p) => !LAND.plots.some((q) => q.id === p.id)).map((p) => p.ring))).toBe(4);
    expect(depositFaults(sited, 3)).toEqual([]);
  });

  test("leaves out an unbought plot that does not lie 4 tiles clear inside the outline, and its tiles are natural", () => {
    const small = drawnSite(110, 110, 2);
    const stamp = stampOn(small, ["workings"]);
    const second = LAND.plots.flatMap((p, k) => (p.ring === 2 ? [k] : []));
    expect(stamp?.plots.includes(LAND.plots.findIndex((p) => p.id === "workings"))).toBe(true);
    expect(second.every((k) => stamp?.plots.includes(k))).toBe(false);
    const sited = landOf(landParts(small, homeRule(["workings"])));
    expect([...stampFaults(sited), ...shapeFaults(sited)]).toEqual([]);
  });

  test("is not laid where a plot the yard has reached cannot lie whole: the site does not hold it", () => {
    const small = drawnSite(110, 90, 3);
    expect(stampOn(small, [])).not.toBeNull();
    expect(stampOn(small, ringIds(4))).toBeNull();
    expect(() => landParts(small, homeRule(ringIds(4)))).toThrow();
    expect(() => stampOn(small, ["moon"])).toThrow();
  });
});
