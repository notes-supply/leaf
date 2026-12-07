/**
 * A site's land (`siteLand`, `landParts`) on a site drawn by hand (`drawn.ts`): what every land must be
 * (`checks.ts`), the stamp for a yard that has reached further, and that the same site and rule give
 * the same land. The same checks run on every home site of the seed's capital and two other towns in
 * `site.pins.ts`.
 */
import { describe, expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { LAND, landOf, NONE } from "@sequoia-leaf/factory";

import { SEED } from "../src/ground.ts";
import {
  type DepositName,
  DEPOSITS,
  HOME_VERSION,
  homeRule,
  landParts,
  OUTPOST_CLEARING,
  OUTPOST_HOUSE_BED,
  OUTPOST_THINGS,
  outpostRule,
  shareAt,
  stampOn,
} from "../src/index.ts";
import { asksFor, clearingFor, FIRSTS, pricesOf, ringTable, roundly } from "../src/rings.ts";
import {
  clearingFaults,
  depositFaults,
  firstFaults,
  houseBedFaults,
  houseFaults,
  owedOf,
  richOf,
  ringsOf,
  shapeFaults,
  siteFaults,
  stampFaults,
  stepFaults,
} from "./checks.ts";
import { drawnSite } from "./drawn.ts";

const SITE = drawnSite();
/** A guild plot's number for 192 tiles, for a plot of so many tiles. */
const byArea = (v: number, tiles: number): number => Math.max(v, roundly((v * tiles) / 192));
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

  test("prices a natural plot by its tiles: a guild plot of its ring's price and clearing for 192 tiles, as many times as it has 192, round, never under", () => {
    const natural = SITED.plots.filter((p) => !LAND.plots.some((q) => q.id === p.id));
    for (const p of natural) {
      const table = ringTable(p.ring);
      const own = table.find((g) => byArea(g.price, p.tiles) === p.price);
      expect([p.id, own === undefined]).toEqual([p.id, false]);
      expect(p.step).toBe(p.ring >= 4 ? 6 : 5);
      // Each good of its clearing is as many as some guild plot of its ring asks for, by its tiles.
      const asked = F.ALL_ITEMS.filter((n) => (p.clearing?.[n] ?? 0) > 0);
      const by = table.find((g) => {
        const goods = Object.entries(g.clearing);
        return (
          goods.length === asked.length &&
          goods.every(([good, n]) => p.clearing?.[F.itemNamed(good) ?? -1] === byArea(n ?? 0, p.tiles))
        );
      });
      expect([p.id, by === undefined]).toEqual([p.id, false]);
    }
    const dearest = Math.max(...LAND.plots.filter((p) => p.ring === 4).map((p) => p.price));
    expect(natural.filter((p) => p.ring > 4).every((p) => p.price === byArea(dearest, p.tiles))).toBe(true);
    expect([roundly(7291), roundly(1250), roundly(35_000 * 2.1), roundly(96)]).toEqual([7300, 1300, 74_000, 96]);
  });

  test("takes, where a plot's own clearing asks for goods made of what lies in it, the ring's clearing nearest in price that does not", () => {
    const holds = new Set<DepositName>(["salvage"]);
    const table = ringTable(3);
    let swapped = 0;
    table.forEach((own, at) => {
      const chosen = clearingFor(table, at, holds);
      if (!asksFor(own.clearing, holds)) return expect(chosen).toBe(own.clearing);
      swapped++;
      const fits = table.filter((g) => !asksFor(g.clearing, holds));
      const gap = Math.min(...fits.map((g) => Math.abs(g.price - own.price)));
      const nearest = fits
        .filter((g) => Math.abs(g.price - own.price) === gap)
        .toSorted((a, b) => a.price - b.price)[0];
      expect(chosen).toBe(nearest?.clearing ?? {});
    });
    expect(swapped).toBeGreaterThan(0);
  });

  test("asks no clearing for goods made of the salvage or star crystal that lie in the plot", () => {
    expect(clearingFaults(SITED)).toEqual([]);
  });

  test("holds in all at least what its rings are owed of each thing, and all ten; and at step 5 the salvage and tar a yard needs before the fourth ring", () => {
    expect([...depositFaults(SITED, 1), ...stepFaults(SITED, 1)]).toEqual([]);
  });

  test("holds each thing no further out, opened no later and no less than the guild land's first place of it: salvage and tar in the second ring, star crystal by the third", () => {
    expect(firstFaults(SITED)).toEqual([]);
    const first = (d: string): number =>
      Math.min(
        ...SITED.plots
          .filter(
            (p) =>
              !LAND.plots.some((q) => q.id === p.id) &&
              SITED.deposit.some((v, i) => SITED.plot[i] === p.plot && v === F.itemNamed(d)),
          )
          .map((p) => p.ring),
      );
    expect([first("salvage"), first("tar"), first("crystal") <= 3]).toEqual([2, 2, true]);
    // Coal, which the guild land holds from its fourth ring (tier 9), by the fourth at the latest.
    expect(first("coal") <= 4).toBe(true);
  });

  test("lays coal, the tenth thing, and an open-country outpost has it by its house: a first place in its second ring of four times the guild land's first bed", () => {
    expect(DEPOSITS.at(-1)).toBe("coal");
    const rule = outpostRule("open");
    if (rule === null) throw new Error("open country takes no outposts");
    expect([OUTPOST_THINGS.open, OUTPOST_THINGS.crossing, rule.firsts, rule.version]).toEqual([
      ["stone", "coal"],
      ["clay", "tar"],
      ["stone", "coal"],
      4,
    ]);
    const land = landOf(landParts(SITE, rule));
    const coal = F.itemNamed("coal");
    // Past the bed by the house (`an outpost's land`, below), on the plots it clears.
    const nearest = land.plots.filter(
      (p) => p.ring >= 2 && land.deposit.some((v, i) => land.plot[i] === p.plot && v === coal),
    );
    const ring = Math.min(...nearest.map((p) => p.ring));
    const inRing = land.deposit.filter((v, i) => v === coal && land.plots[land.plot[i] ?? -1]?.ring === ring).length;
    expect([ring, inRing >= 4 * FIRSTS.coal.tiles]).toEqual([2, true]);
  });

  test("lays nothing on water: the stream carried on over the site's ground holds no deposit and no drift", () => {
    expect(SITED.water.some((v, i) => v === 1 && SITED.plot[i] !== NONE)).toBe(true);
    expect(SITED.deposit.filter((d, i) => d !== NONE && SITED.water[i] === 1).length).toBe(0);
  });

  test("counts a bed over a wood's drift by what it adds: a wooded home asked for three times the deadfall holds it", () => {
    const woods = drawnSite(176, 160, 5);
    woods.ground.forEach((v, i) => woods.inside[i] === 1 && v === 1 && (i % 7) % 3 !== 0 && (woods.ground[i] = 2));
    const rule = homeRule();
    const thrice = { ...rule, deposits: { ...rule.deposits, deadfall: 3 } };
    const sited = landOf(landParts(woods, thrice));
    const k = DEPOSITS.indexOf("deadfall");
    const owed = owedOf(sited, 1).reduce((sum, row, ring) => sum + (ring > 1 ? (row[k] ?? 0) : 0), 0);
    const { holds } = ringsOf(sited);
    const has = holds.reduce((sum, row, ring) => sum + (ring > 1 ? (row?.[k] ?? 0) : 0), 0);
    expect(has).toBeGreaterThanOrEqual(owed * 3);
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

describe("an outpost's land", () => {
  const KINDS = ["open", "hills", "harbour", "wood-edge", "crossing"] as const;
  const landIn = (kind: (typeof KINDS)[number], site = SITE): F.Land => {
    const rule = outpostRule(kind);
    if (rule === null) throw new Error(`${kind} takes no outposts`);
    return landOf(landParts(site, rule));
  };

  test("holds by its house a bed two tiles by two of each of its town's two things, wholly within the house's power, and nothing on the house or the ring round it: in a town of every kind", () => {
    const faults = KINDS.flatMap((kind) => {
      const land = landIn(kind);
      const found = [...houseFaults(land), ...houseBedFaults(land, OUTPOST_THINGS[kind] ?? [], OUTPOST_HOUSE_BED)];
      return found.map((f) => `${kind}: ${f}`);
    });
    expect(faults).toEqual([]);
  });

  test("lays the ground's own clay, stone and sand on the house's plot, as on any plot, round its beds", () => {
    // Stone in the ground all round the gate, where the house stands: a harbour's beds are sand and salvage.
    const [gx, gy] = SITE.gate;
    const stony = {
      ...SITE,
      ground: SITE.ground.map((v, i) =>
        Math.hypot((i % SITE.w) - gx, Math.floor(i / SITE.w) - gy) < 30 && SITE.inside[i] === 1 ? SEED.stone : v,
      ),
    };
    const land = landIn("harbour", stony);
    const stone = F.itemNamed("stone");
    const onHouse = land.deposit.filter((v, i) => v === stone && land.plot[i] === 0).length;
    expect(onHouse).toBeGreaterThan(100);
    expect(houseBedFaults(land, OUTPOST_THINGS.harbour ?? [], OUTPOST_HOUSE_BED)).toEqual([]);
  });

  test("holds more of its town's two things the further its town lies from the capital by road: four times a home's within 15,000 tiles, six to 30,000, eight beyond", () => {
    expect([0, 15_000, 15_001, 30_000, 30_001, 60_000].map(shareAt)).toEqual([4, 4, 6, 6, 8, 8]);
    const rule = outpostRule("hills", 8);
    if (rule === null) throw new Error("hills take outposts");
    expect([rule.deposits.ore, rule.deposits.crystal, rule.deposits.stone]).toEqual([8, 8, 0]);
    expect(richOf(landOf(landParts(SITE, rule)), OUTPOST_THINGS.hills ?? [], 8).faults).toEqual([]);
  });

  test("asks of each natural plot half a home's clearing of the same size, at a home's price", () => {
    const plots = [400, 260, 590, 180].map((tiles, k) => ({
      ring: 2 + (k % 2),
      tiles,
      far: k * 100,
      holds: new Set<DepositName>(),
    }));
    const [home, outpost] = [pricesOf(plots), pricesOf(plots, OUTPOST_CLEARING)];
    expect(outpost.map((p) => [p.price, p.step])).toEqual(home.map((p) => [p.price, p.step]));
    const halved = home.map((p) =>
      Object.fromEntries(Object.entries(p.clearing).map(([good, n]) => [good, roundly((n ?? 0) * OUTPOST_CLEARING)])),
    );
    expect(outpost.map((p) => p.clearing)).toEqual(halved);
  });
});
