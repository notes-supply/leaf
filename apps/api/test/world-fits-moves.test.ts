import { describe, expect, it } from "bun:test";

import { fits, yardNeeds, yardRule } from "@sequoia-leaf/country";
import { siteLandText } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import { bought, buying, clearedFor, give, must } from "@sequoia-leaf/factory/test/yards.ts";

import { landsOf, placing, relaid } from "../src/world/land.ts";
import { gatesAt, lostOf } from "../src/world/relay-gate.ts";
import { ground, LIMIT, sampled, world } from "./world-fit-sites.ts";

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
