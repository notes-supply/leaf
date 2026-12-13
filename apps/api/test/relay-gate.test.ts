import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import * as F from "@sequoia-leaf/factory";
import { bought, clearedFor, must, staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";

import { keptBox, landsOf, placing, relaid, settled, worldGround } from "../src/world/land.ts";
import { gateOf, GROWN_TRIPWIRE, lostOf } from "../src/world/relay-gate.ts";

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);

/** A yard of before the world that owns the stream (Astra's 12-11 cases: tier 10, Coins to spare). */
function streamYard(seed: number, tier = 10): F.Yard {
  const y = F.create({ seed, tier });
  y.till = 1_000_000 * F.MILLI;
  F.step(y);
  bought(y, "stream");
  return y;
}

/** The adversary's seed 68117 at a tier, Coins to spare. */
function yardAt(tier: number): F.Yard {
  const y = F.create({ seed: 68117, tier });
  y.till = 20_000_000 * F.MILLI;
  F.step(y);
  return y;
}

/** A yard laid again off the world, and read back. */
function laidAgain(y: F.Yard) {
  const text = F.encode(y);
  const made = relaid(null, text, new Map());
  if ("refused" in made) throw new Error(made.why);
  const after = F.decode(made.text, landsOf(made.text, new Map([[made.record.id, made.record.body]])));
  if (after === null) throw new Error("does not read back");
  return { text, made, after };
}

describe("a yard of before the world laid again", () => {
  it("keeps a plot being cleared, with what it was given, and the sweep holds one that would not", () => {
    const y = streamYard(10001);
    must(y, { do: "clearPlot", plot: "farbank" });
    F.deliver(y, F.item("firework"), 1);
    const { text, made, after } = laidAgain(y);
    expect([after.clearing?.filled[F.item("firework")], lostOf(text, new Map(), made)]).toEqual([1, []]);
    // The same yard with its clearing let go would lose it: not written.
    after.clearing = null;
    const lost = { ...made, text: F.encode(after) };
    expect(lostOf(text, new Map(), lost)).toContain("clearing");
  });

  it("lays each plot it could buy, is clearing or has cleared whole, at the same Coin, on its home or not at all", () => {
    // The adversary's seed 68117 (12-11): Quarry laid as one stone tile at full price, Fern Hollow as one deadfall.
    const quarry = yardAt(2);
    bought(quarry, "meadow");
    const ferns = yardAt(5);
    for (const p of ["bank", "hollow"]) bought(ferns, p);
    for (const p of ["blackbank", "ferns"]) clearedFor(ferns, p);
    const site = world.sites.find((s) => s.id === 7);
    if (site === undefined) throw new Error("no site 7");
    for (const y of [quarry, ferns]) {
      const text = F.encode(y);
      const made = relaid({ ground: worldGround(world.size), site, place: world.sites.indexOf(site) }, text, new Map());
      if ("refused" in made) {
        // All or held: refused for want of room for them, never laid gutted.
        expect(made.why).toContain("could buy");
        continue;
      }
      const after = F.decode(made.text, landsOf(made.text, new Map([[made.record.id, made.record.body]])));
      const before = F.decode(text);
      if (after === null || before === null) throw new Error("does not read");
      expect(gateOf(before, after).offers).toMatchObject({ gone: 0, price: 0, smaller: 0, fewer: 0 });
    }
  });

  it("keeps a plot cleared and not bought", () => {
    const y = streamYard(10002);
    must(y, { do: "clearPlot", plot: "farbank" });
    for (const [k, n] of y.clearing?.want.entries() ?? []) if (n > 0) F.deliver(y, k, n);
    must(y, { do: "handClearing", plot: "farbank", start: y.clearing?.start });
    const { text, made, after } = laidAgain(y);
    expect([after.cleared.length, lostOf(text, new Map(), made)]).toEqual([1, []]);
  });

  it("keeps the ground under a saved plan's tunnel, so the plan stands where it was saved", () => {
    const y = streamYard(10004, 6);
    must(y, { do: "stand", pieces: [{ kind: "tunnel", x: 80, y: 54, dir: 0, span: 12 }] });
    expect(F.saveYard(y, 1)).toBeNull();
    must(y, { do: "remove", x: 80, y: 54 });
    const { text, made } = laidAgain(y);
    expect(lostOf(text, new Map(), made)).toEqual([]);
  });

  it("keeps what its rising land was worth, and again after a move to a home", () => {
    const y = streamYard(10005);
    bought(y, "farbank");
    const { made, after } = laidAgain(y);
    const before = F.decode(F.encode(y));
    if (before === null) throw new Error("does not read");
    const worth = gateOf(before, after).worth;
    expect(worth[0]).toBeGreaterThan(0);
    expect(worth[1]).toBe(worth[0]);
    const site = world.sites.find((s) => s.kind === "home" && s.yard.w >= 56);
    if (site === undefined) throw new Error("no home");
    const moved = placing(
      worldGround(world.size),
      site,
      world.sites.indexOf(site),
      made.text,
      new Map([[made.record.id, made.record.body]]),
    );
    if ("refused" in moved) throw new Error(moved.why);
    const there = F.decode(moved.text, landsOf(moved.text, new Map([[moved.record.id, moved.record.body]])));
    if (there === null) throw new Error("does not read there");
    expect(gateOf(after, there).worth).toEqual([worth[0], worth[0]]);
  });
});

describe("the gate names land a yard should not get (Astra round 7, 12-12), and nothing else", () => {
  /** A clean laying off the world, and the gate's lines for it with the land changed by `change`. */
  function brokenBy(change: (after: F.Yard) => void, inside?: (after: F.Yard) => Uint8Array) {
    const before = streamYard(10005);
    bought(before, "farbank");
    const { after } = laidAgain(before);
    expect(gateOf(before, after).lost).toEqual([]);
    change(after);
    return gateOf(before, after, inside === undefined ? {} : { inside: inside(after) }).lost;
  }
  const owns = (y: F.Yard, p: number): boolean => F.isPlot(p) && y.plots.includes(p);
  const plotAt = (y: F.Yard, i: number): number => y.land.plot[i] ?? F.NONE;

  /** A natural plot set beside its land, open: at `step`, priced `price`, bare where `bare`. */
  const opened = (after: F.Yard, step: (low: number) => number, bare: boolean): void => {
    const low = Math.min(
      ...after.land.plots.filter((q) => F.plotState(after, q.plot).state === "for sale").map((q) => q.step),
    );
    const p = after.land.plots.find((q) => !q.id.startsWith("n-") && !owns(after, q.plot));
    const mine = after.plots[0];
    if (p === undefined || mine === undefined) throw new Error("no natural plot");
    Object.assign(after.land.touch, { [p.plot]: [...(after.land.touch[p.plot] ?? []), mine] });
    Object.assign(p, { step: step(low) });
    if (bare)
      after.land.plot.forEach((q, i) => {
        if (q !== p.plot) return;
        after.land.deposit[i] = F.NONE;
        after.land.water[i] = 0;
      });
  };

  it("'cheaper': a plot for sale at a lower step than it could buy before", () => {
    expect(brokenBy((after) => opened(after, (low) => low - 1, false))).toEqual(["cheaper"]);
  });

  it("not 'cheaper': a bare plot at the same step, half the Coins (bare land's price rule)", () => {
    expect(brokenBy((after) => opened(after, (low) => low, true))).toEqual([]);
  });

  it("'outside': a plot's tile past the site's outline", () => {
    const lost = brokenBy(
      () => {},
      (after) => {
        const inside = new Uint8Array(after.land.plot.length).fill(1);
        const i = after.land.plot.findIndex((p) => p !== F.NONE && !owns(after, p));
        inside[i] = 0;
        return inside;
      },
    );
    expect(lost).toEqual(["outside"]);
  });

  it("'larger': a plot it could buy carried on grown past the tripwire", () => {
    const lost = brokenBy((after) => {
      const p = after.land.plots.find((q) => q.id.startsWith("n-") && F.plotState(after, q.plot).state === "for sale");
      if (p === undefined) throw new Error("no plot for sale carried on");
      const { w } = after.land;
      // Grown over the natural ground beside it, one tile at a time, past the tripwire.
      const want = Math.ceil(after.land.plot.filter((q) => q === p.plot).length * (GROWN_TRIPWIRE - 1)) + 1;
      for (let k = 0; k < want; k++) {
        const i = after.land.plot.findIndex(
          (q, j) =>
            F.isPlot(q) &&
            !owns(after, q) &&
            !after.land.plots[q]?.id.startsWith("n-") &&
            after.land.water[j] !== 1 &&
            [j - 1, j + 1, j - w, j + w].some((n) => n >= 0 && plotAt(after, n) === p.plot),
        );
        if (i < 0) throw new Error("no natural ground beside it");
        after.land.plot[i] = p.plot;
      }
    });
    expect(lost).toEqual(["larger"]);
  });
});

describe("a yard laid again keeps what its land counts for (12-12: bare land at half, worth carried with the plot)", () => {
  it("its rising worth and the price of each plot it could buy, the same after as before, nothing bought", () => {
    // The proof's ring-3 yard on site 189: before the fix its rising worth moved and plots for sale changed price.
    const before = staged("large");
    for (const p of before.land.plots) if (p.ring <= 3 && !before.plots.includes(p.plot)) before.plots.push(p.plot);
    const site = world.sites.find((s) => s.id === 189);
    if (site === undefined) throw new Error("no site 189");
    const text = F.encode(before);
    const made = relaid({ ground: worldGround(world.size), site, place: world.sites.indexOf(site) }, text, new Map());
    if ("refused" in made) throw new Error(made.why);
    const after = F.decode(made.text, landsOf(made.text, new Map([[made.record.id, made.record.body]])));
    if (after === null) throw new Error("does not read back");
    expect(F.risingWorth(after)).toBe(F.risingWorth(before));
    expect(gateOf(before, after).lost).toEqual([]);
  }, 120_000);

  it("and keeps it over moves back and forth: whether a plot counts as bare goes with the plot", () => {
    const before = staged("large");
    for (const p of before.land.plots) if (p.ring <= 3 && !before.plots.includes(p.plot)) before.plots.push(p.plot);
    const ground = worldGround(world.size);
    const home = (id: number) => {
      const site = world.sites.find((s) => s.id === id);
      if (site === undefined) throw new Error(`no site ${id}`);
      return { ground, site, place: world.sites.indexOf(site) };
    };
    let [text, bodies] = [F.encode(before), new Map<string, string>()];
    const worth: number[] = [F.risingWorth(before)];
    for (const id of [189, 188, 189, 188]) {
      const at = home(id);
      const made = bodies.size === 0 ? relaid(at, text, bodies) : placing(ground, at.site, at.place, text, bodies);
      if ("refused" in made) throw new Error(made.why);
      bodies = new Map([[made.record.id, made.record.body]]);
      text = made.text;
      const y = F.decode(text, landsOf(text, bodies));
      if (y === null) throw new Error("does not read back");
      worth.push(F.risingWorth(y));
    }
    expect(new Set(worth).size).toBe(1);
  }, 240_000);
});

describe("a yard moved and moved back fits where it stood (13-12: a carried plot keeps its tiles)", () => {
  it("A to B to A: every move lays, nothing is lost, and its land is never fewer tiles", () => {
    // 13-12: a member's large yard moved and found the home it had left saying it had no room for it.
    const before = staged("large");
    for (const p of before.land.plots) if (p.ring <= 3 && !before.plots.includes(p.plot)) before.plots.push(p.plot);
    const ground = worldGround(world.size);
    const home = (id: number) => {
      const site = world.sites.find((s) => s.id === id);
      if (site === undefined) throw new Error(`no site ${id}`);
      return { ground, site, place: world.sites.indexOf(site) };
    };
    const owned = (y: F.Yard): number => y.plots.reduce((n, p) => n + y.land.plot.filter((q) => q === p).length, 0);
    let [text, bodies] = [F.encode(before), new Map<string, string>()];
    let was = before;
    for (const id of [0, 201, 0]) {
      const at = home(id);
      const made = bodies.size === 0 ? relaid(at, text, bodies) : placing(ground, at.site, at.place, text, bodies);
      if ("refused" in made) throw new Error(`site ${id}: ${made.why}`);
      bodies = new Map([[made.record.id, made.record.body]]);
      text = made.text;
      const y = F.decode(text, landsOf(text, bodies));
      if (y === null) throw new Error("does not read back");
      expect(gateOf(was, y).lost).toEqual([]);
      expect(owned(y)).toBeGreaterThanOrEqual(owned(was));
      was = y;
    }
  }, 300_000);
});

describe("a yard that has bought land moves to grow (13-12: a site half as large again as its land), and back", () => {
  it("is refused a site smaller than that, laid on one as large losing nothing, and taken back on the home it stood on", () => {
    const ground = worldGround(world.size);
    const home = (id: number) => {
      const site = world.sites.find((s) => s.id === id);
      if (site === undefined) throw new Error(`no site ${id}`);
      return { ground, site, place: world.sites.indexOf(site) };
    };
    const read = (made: ReturnType<typeof placing>) => {
      if ("refused" in made) throw new Error(made.why);
      const bodies = new Map([[made.record.id, made.record.body]]);
      const y = F.decode(made.text, landsOf(made.text, bodies));
      if (y === null) throw new Error("does not read back");
      return { y, text: made.text, bodies };
    };
    // Laid on site 9 (6,110 tiles inside), it buys a plot of that land's own: settled there.
    const at = read(relaid(home(9), F.encode(streamYard(10005)), new Map()));
    const sale = at.y.land.plots.find((p) => p.id.startsWith("n-") && F.plotState(at.y, p.plot).state === "for sale");
    if (sale === undefined) throw new Error("nothing for sale");
    bought(at.y, sale.id);
    expect(settled(at.y)).toBe(true);
    const text = F.encode(at.y);
    const to = (id: number, from = text, bodies = at.bodies, stood: ReturnType<typeof keptBox> = null) => {
      const h = home(id);
      return placing(ground, h.site, h.place, from, bodies, [], stood);
    };
    // Site 78 (7,299 tiles inside) is under half as large again as its land; site 43 (10,540) is not.
    expect(to(78)).toMatchObject({ refused: "settled" });
    const there = read(to(43));
    expect(gateOf(at.y, there.y).lost).toEqual([]);
    // Back on site 9 with the box it left with: laid, nothing lost.
    const back = read(to(9, there.text, there.bodies, keptBox(at.y)));
    expect(gateOf(there.y, back.y).lost).toEqual([]);
  }, 120_000);
});
