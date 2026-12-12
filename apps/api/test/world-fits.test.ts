import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { fits, roomy, suggestedHome, yardNeeds, yardRule } from "@sequoia-leaf/country";
import { siteLandText, yardLays } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import { bought, buying, clearedFor, give, must, staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";

import { houseFor, landsOf, placing, relaid, worldGround } from "../src/world/land.ts";
import { gatesAt, lostOf } from "../src/world/relay-gate.ts";

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const ground = worldGround(world.size);
const homes = world.sites.flatMap((site, place) => (site.kind === "home" ? [{ site, place }] : []));
/** `n` home sites spread from the smallest yard box to the largest. */
function spread(n: number): typeof homes {
  const bySize = homes.toSorted((a, b) => a.site.yard.w * a.site.yard.h - b.site.yard.w * b.site.yard.h);
  const picked = Array.from({ length: n }, (_, k) => bySize[Math.floor((k * (bySize.length - 1)) / (n - 1))]);
  return [...new Set(picked)].filter((h) => h !== undefined);
}
// The home sites the tests lay yards on: 12 of them; every one with FITS_ALL=1, for whoever changes the generator.
const sampled = process.env["FITS_ALL"] === "1" ? homes : spread(12);
// Where the take is asked of six yards in turn, 8 of them: the generator is tried on each site a yard fits.
const agreeing = sampled === homes ? homes : spread(8);
/** How long a test that lays yards on them may take. */
const LIMIT = sampled === homes ? 600_000 : 30_000;

/**
 * Sets of guild plots the 45 yards copied from production had reached (the rehearsal's, `rehearse-open.ts`): the guild's
 * own plot names, nothing of any member's yard.
 */
const SIZES = [
  { reached: "" },
  { reached: "ridge workings" },
  { reached: "ferns narrows ridge stand weir workings" },
  { reached: "farbank ferns ironhill stand weir workings" },
  {
    reached:
      "acre blackbank darkwood farbank ferns flats highridge ironhill marl mere narrows reeds ridge rim scree spring stand weir windbreak workings",
  },
  {
    reached:
      "acre blackbank burn colliers crater darkwood deepwood dunes farbank ferns flats glasswood greatmere heath highridge ironhill marl mere narrows pan quartz reeds ridge rim scree shallows skyfall stand tarn weir workings",
  },
] as const;

/** A built yard on the guild land that has reached the homestead's plots and these: what it holds, nothing else of a yard. */
function reaching(reached: string): F.Yard {
  const y = staged("small");
  const ids = new Set([...F.reachedPlots(y), ...reached.split(" ")]);
  y.plots = y.land.plots.flatMap((p, k) => (ids.has(p.id) && F.isPlot(k) ? [k] : []));
  return y;
}

describe("a home site holds a yard (`fits`)", () => {
  it("by its box against what a yard must have, what it built with its clearance; with room, all the land it owns too", () => {
    const needs = SIZES.map((s) => yardNeeds(reaching(s.reached)).room);
    // More land owned, never a smaller room.
    expect(needs.every((n, k) => k === 0 || n.w * n.h >= (needs[k - 1]?.w ?? 0) * (needs[k - 1]?.h ?? 0))).toBe(true);
    expect(yardNeeds(null)).toEqual({ w: 56, h: 44, room: { w: 56, h: 44 } });
    expect(homes.every(({ site }) => fits(site, yardNeeds(null)))).toBe(true);
  });

  // The take answers `too_small` exactly where `fits` says no. Where the site's yard box holds the yard with room (`roomy`)
  // it makes the site's land and sets the yard on it; elsewhere that fits, the generator lays it or says why not.
  for (const size of SIZES)
    it(
      `agrees with the take on every home site for a yard that reached ${size.reached.split(" ").length} plots past the homestead`,
      () => {
        const y = reaching(size.reached);
        const text = F.encode(y);
        const need = yardNeeds(y);
        // Where it has room, laid; or, all or held (12-11, the lead), refused for want of room for the plots it could buy,
        // each of which is carried whole or not at all.
        const whole = /could buy/;
        const apart = agreeing.flatMap(({ site, place }) => {
          const took = placing(ground, site, place, text, new Map());
          const said = "refused" in took ? took.refused : "placed";
          const room = roomy(site, need.room);
          const held = "refused" in took && took.refused === "no_room" && (!room || whole.test(took.why));
          return said === (fits(site, need) ? "placed" : "too_small") || (fits(site, need) && held)
            ? []
            : [{ site: site.id, said }];
        });
        expect(apart).toEqual([]);
      },
      LIMIT,
    );
});

/** A built yard on the guild land that has reached the guild's plots in their order until it holds `n`, or all of them. */
function reachingFirst(n: number): F.Yard {
  const y = staged("small");
  const ids = F.LAND.plots.map((p) => p.id);
  for (let k = 0; k <= ids.length; k++) {
    const want = new Set([...F.reachedPlots(staged("small")), ...ids.slice(0, k)]);
    y.plots = y.land.plots.flatMap((p, i) => (want.has(p.id) && F.isPlot(i) ? [i] : []));
    if (F.reachedPlots(y).length >= n) break;
  }
  return y;
}

describe("the largest yards (12-10: three members' needed more than any site had)", () => {
  // As production's three that fitted no site reached 47, 54 and 65 plots; then every guild plot, the most any can reach.
  for (const n of [47, 54, 65, F.LAND.plots.length])
    it(
      `houses a yard of ${n} guild plots as the sweep does: a home suggested that holds it all, or its own ground`,
      () => {
        const y = reachingFirst(n);
        expect(F.reachedPlots(y).length).toBe(n);
        expect(suggestedHome(world, yardNeeds(y), () => false)).toBeDefined();
        const text = F.encode(y);
        const homeAt = (site: (typeof world.sites)[number]) => ({ ground, site, place: world.sites.indexOf(site) });
        const housed = houseFor(world, homeAt, text, new Map(), () => false);
        const laid = housed?.laid ?? relaid(null, text, new Map());
        expect("refused" in laid ? laid.refused : "placed").toBe("placed");
      },
      LIMIT,
    );

  it(
    "has somewhere to set the whole guild land: sites take it (12 of all of them), those that refuse it said",
    () => {
      const y = reachingFirst(F.LAND.plots.length);
      const [text, need] = [F.encode(y), yardNeeds(y)];
      const holding = sampled.filter(({ site }) => fits(site, need));
      const refused = holding.flatMap(({ site, place }) => {
        const took = placing(ground, site, place, text, new Map());
        return "refused" in took ? [`${site.id}: ${took.why}`] : [];
      });
      if (refused.length > 0) console.log(`the whole guild land refused on ${refused.join("; ")}`);
      expect(holding.length - refused.length).toBeGreaterThanOrEqual(sampled === homes ? 12 : 1);
    },
    LIMIT,
  );
});

describe("a fresh claim's plots (Astra 12-12: site 103's Tar Pits could not be worked once bought)", () => {
  it("lays each thing in a plot where a gatherer can work it once the plot is bought", () => {
    const at = homes.find((h) => String(h.site.id) === "103");
    if (at === undefined) throw new Error("no site 103");
    const z = placing(ground, at.site, at.place, F.encode(F.create({ seed: 68117 })), new Map());
    if ("refused" in z) throw new Error(z.why);
    const land = F.landFromRecord(z.record.body, z.record.id);
    const y = land === null ? null : F.decode(z.text, new Map([[z.record.id, land]]));
    if (y === null) throw new Error("did not decode");
    const tar = y.land.plots.find((p) => p.id === "tar-pits");
    expect(
      tar && Array.from(y.land.plot.keys()).some((i) => y.land.plot[i] === tar.plot && y.land.deposit[i] !== F.NONE),
    ).toBe(true);
    expect(F.unworkedPlots(y).map((p) => y.land.plots[p]?.id)).toEqual([]);
  });
});

describe("one rule for a yard's land (leaf#697's bot: a card refused site 4 while the move there laid)", () => {
  /** What the page shows for a site and what the move there does, each as one word and the land record's id. */
  const sides = (y: F.Yard) =>
    sampled.map(({ site, place }) => {
      const shown = siteLandText(ground, site, place, y);
      const took = placing(ground, site, place, F.encode(y), new Map());
      return {
        site: site.id,
        page: fits(site, yardNeeds(y)) ? ("text" in shown ? idOf(shown.text) : "refused") : "too_small",
        move: "refused" in took ? (took.refused === "too_small" ? "too_small" : "refused") : took.record.id,
      };
    });

  it(
    "a yard that built nothing but its depot and has run: the page's land and fit are the move's, site by site",
    () => {
      const y = F.create({ seed: 4 });
      y.tick = 1200;
      const apart = sides(y).filter((s) => s.page !== s.move);
      expect(apart).toEqual([]);
    },
    LIMIT,
  );

  it(
    "a yard that never ran still takes a new yard's first land, on the page and in the move",
    () => {
      const y = F.create({ seed: 4 });
      expect(yardRule(y).home?.built?.fresh).toBe(true);
      expect(sides(y).filter((s) => s.page !== s.move)).toEqual([]);
    },
    LIMIT,
  );
});

const idOf = (body: string): string => new Bun.CryptoHasher("sha256").update(body).digest("hex");

describe("a home's card asks the generator (whether a yard lays where `fits` lets it)", () => {
  // A yard of 20 guild plots past the homestead: the move refuses it on 11 of the 24 sites its box fits, 1 among them, and
  // lays it on 174. With FITS_ALL=1, the whole guild land too: refused on 193, laid on 201.
  const cases = [
    { yard: () => reaching(SIZES[4].reached), refused: "1", laid: "174" },
    ...(sampled === homes ? [{ yard: () => reachingFirst(F.LAND.plots.length), refused: "193", laid: "201" }] : []),
  ];
  it(
    "answers as the move does, on a site whose land refuses the yard and on one that lays it",
    () => {
      for (const { yard, refused, laid } of cases) {
        const y = yard();
        const text = F.encode(y);
        const answers = [refused, laid].map((id) => {
          const at = homes.find((h) => String(h.site.id) === id);
          if (at === undefined) throw new Error(`no site ${id}`);
          const took = placing(ground, at.site, at.place, text, new Map());
          return { site: id, card: yardLays(ground, at.site, at.place, y), move: "refused" in took ? took.why : null };
        });
        expect(answers.map((a) => a.card)).toEqual(answers.map((a) => a.move));
        expect(answers.map((a) => a.card === null)).toEqual([false, true]);
      }
    },
    LIMIT,
  );
});

describe("the largest yards can move home (12-12: a tester's yard fitted no free home by its box)", () => {
  it(
    "a yard of the whole guild land, laid on a home by the sweep, is offered another estate that the move lays",
    () => {
      const at = (id: string) => {
        const h = homes.find((k) => String(k.site.id) === id);
        if (h === undefined) throw new Error(`no site ${id}`);
        return h;
      };
      const home = at("188");
      const swept = relaid({ ground, ...home }, F.encode(reachingFirst(F.LAND.plots.length)), new Map());
      if ("refused" in swept) throw new Error(swept.why);
      const land = F.landFromRecord(swept.record.body, swept.record.id);
      const y = land === null ? null : F.decode(swept.text, new Map([[swept.record.id, land]]));
      if (y === null) throw new Error("the swept yard does not read");
      const there = at("189");
      const took = placing(
        ground,
        there.site,
        there.place,
        swept.text,
        new Map([[swept.record.id, swept.record.body]]),
      );
      // The card offers it (`fits`), its check lays it (`yardLays`), and the move does.
      expect([
        fits(there.site, yardNeeds(y)),
        yardLays(ground, there.site, there.place, y),
        "refused" in took ? took.why : null,
      ]).toEqual([true, null, null]);
    },
    LIMIT,
  );
});

/** Astra's walk's random numbers, by seed. */
const roll = (seed: number) => {
  let s = seed | 0;
  return (n: number): number => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
};

describe("a move gives no land a yard should not get (Astra round 7, 12-12)", () => {
  /** Astra's ordinary yard: tier 10, plots bought at random to `n`, a few pieces built, a plot cleared or clearing. */
  function ordinary(seed: number, n: number): F.Yard {
    const y = F.create({ seed, tier: 10 });
    const r = roll(seed);
    const pick = <T>(a: readonly T[]): T | undefined => a[r(a.length)];
    const sale = () => y.land.plots.filter((p) => F.plotState(y, p.plot).state === "for sale");
    y.till = 500_000_000 * F.MILLI;
    F.step(y);
    while (y.plots.length < n) {
      const q = pick(sale());
      if (q === undefined) break;
      if (q.clearing !== null && !q.clearing.some(Boolean)) must(y, buying(y, q.id));
      else bought(y, q.id);
    }
    const cand = Array.from(y.land.plot.keys()).filter((i) => {
      const p = y.land.plot[i] ?? F.NONE;
      return F.isPlot(p) && y.plots.includes(p);
    });
    const [x, z] = y.land.depot;
    must(y, { do: "build", kind: "belt", x: x - 3, y: z, dir: 0 });
    const put = (kind: string): void => {
      for (let j = 0; j < 90; j++) {
        const i = pick(cand) ?? 0;
        const [tx, ty] = [i % y.land.w, Math.floor(i / y.land.w)];
        if (Math.abs(tx - x) <= 1 && ty === z + 2) continue;
        if (!("refused" in give(y, { do: "build", kind, x: tx, y: ty, dir: r(4) }))) return;
      }
    };
    put("loading");
    put("cartdock");
    for (let t = 0; t < r(6); t++) put(pick(["pylon", "belt", "mill", "wheel", "crate", "gatherer"]) ?? "belt");
    const opts = sale().filter((p) => F.clearRefusal(y, p.plot) === null);
    if (opts.length > 0 && seed % 3 !== 0) {
      const p = pick(opts);
      if (p !== undefined) clearedFor(y, p.id);
    }
    if (seed % 4 === 0) F.saveYard(y, 1);
    return y;
  }
  const homeOn = (id: number) => {
    const site = world.sites.find((s) => s.id === id);
    if (site === undefined) throw new Error(`no site ${id}`);
    return { ground, site, place: world.sites.indexOf(site) };
  };
  const lowest = (y: F.Yard): number =>
    Math.min(...y.land.plots.filter((p) => F.plotState(y, p.plot).state === "for sale").map((p) => p.step));
  /** Swept on one home, moved to another: what the move's laying is gated for, and the move as the take returns it. */
  function moved(seed: number, n: number, from: number, to: number) {
    const swept = relaid(homeOn(from), F.encode(ordinary(seed, n)), new Map());
    // A sweep that refuses lays nothing to move: no land given.
    if ("refused" in swept) return { before: null, made: swept, lost: [] };
    const bodies = new Map([[swept.record.id, swept.record.body]]);
    const at = homeOn(to);
    const made = placing(ground, at.site, at.place, swept.text, bodies);
    const lost = "refused" in made ? [] : lostOf(swept.text, bodies, made, false, gatesAt(at));
    const before = F.decode(swept.text, landsOf(swept.text, bodies));
    return { before, made, lost };
  }
  it("no plot for sale at a lower step than before (90028, 24 plots: 0 then 198)", () => {
    const { before, made, lost } = moved(90028, 24, 0, 198);
    expect(lost).not.toContain("cheaper");
    if (!("refused" in made) && before !== null) {
      const after = F.decode(made.text, landsOf(made.text, new Map([[made.record.id, made.record.body]])));
      expect(after === null ? 0 : lowest(after)).toBeGreaterThanOrEqual(lowest(before));
    }
  }, 120_000);
  it("no plot past the site's outline as the take lays it (90149, 36: 188 then 196)", () => {
    const { made, lost } = moved(90149, 36, 188, 196);
    expect(lost).not.toContain("outside");
    // As laid, before any gate: no plot's tile past the outline (The Mere's 120 at 72ba5f94).
    if (!("refused" in made)) {
      const land = F.landFromRecord(made.record.body, made.record.id);
      const inside = gatesAt(homeOn(196)).inside;
      expect(land === null ? -1 : land.plot.filter((p, i) => p !== F.NONE && inside?.[i] !== 1).length).toBe(0);
    }
    expect(lost).toEqual([]);
  }, 120_000);
});
