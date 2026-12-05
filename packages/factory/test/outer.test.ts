/**
 * The land tier 4's commission puts up for sale (SPEC-2, section 4): the 40 plots of the second and
 * third rings round today's nine, as the spec's table and its rows of letters have them; the price
 * rule (every plot of them owned makes every one still to buy 8% dearer); and tier 5's first two
 * projects, which pay toward the first of them.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { SEVEN } from "./ring.ts";
import { bought, buying, clearedFor, give, must, SAVES } from "./yards.ts";

type Holds = Partial<Record<"d" | "s" | "o" | "c" | "a" | "r" | "v" | "t" | "q" | "~", number>>;
/** SPEC-2's table of the 40 plots: id, column, row, ring, base price, what it holds (by letter), redwoods, clear tiles. */
const TABLE: readonly (readonly [string, number, number, number, number, Holds, number, number])[] = [
  ["workings", 0, 2, 2, 35_000, { t: 12, v: 10 }, 1, 166],
  ["ridge", 0, -2, 2, 55_000, { v: 43, s: 9 }, 2, 132],
  ["blackbank", -2, 0, 2, 58_000, { t: 45, d: 8 }, 2, 131],
  ["flats", -1, 2, 2, 70_000, { d: 7 }, 1, 181],
  ["weir", 1, 2, 2, 48_000, { "~": 36, a: 25, c: 9 }, 1, 118],
  ["narrows", 1, -2, 2, 45_000, { "~": 27, o: 26, r: 8 }, 2, 123],
  ["stand", -1, -2, 2, 38_000, { r: 20, d: 15 }, 6, 133],
  ["farbank", 2, 0, 2, 52_000, { a: 29, c: 13 }, 1, 146],
  ["ironhill", 2, -1, 2, 52_000, { o: 58, s: 17 }, 1, 113],
  ["reeds", 2, 1, 2, 42_000, { "~": 51, c: 15 }, 0, 126],
  ["ferns", -2, -1, 2, 40_000, { d: 56, t: 8 }, 3, 116],
  ["marl", -2, 1, 2, 42_000, { c: 43, s: 17 }, 1, 128],
  ["darkwood", -2, -2, 2, 62_000, { t: 30, r: 6 }, 5, 136],
  ["scree", 2, -2, 2, 65_000, { s: 62, o: 13, v: 8 }, 0, 109],
  ["acre", -2, 2, 2, 80_000, { a: 7 }, 2, 177],
  ["mere", 2, 2, 2, 58_000, { "~": 61, a: 13 }, 0, 118],
  ["skyfall", 0, 3, 3, 220_000, { q: 4 }, 2, 180],
  ["common", -1, 3, 3, 480_000, { d: 9 }, 1, 179],
  ["ford", 1, 3, 3, 340_000, { "~": 26, a: 26, q: 3 }, 0, 137],
  ["heath", -2, 3, 3, 420_000, { q: 2 }, 3, 178],
  ["shallows", 2, 3, 3, 360_000, { "~": 66, c: 20 }, 0, 106],
  ["greatmere", 3, 3, 3, 800_000, { "~": 114, a: 8 }, 0, 70],
  ["glasswood", -3, 3, 3, 1_000_000, { q: 8 }, 5, 164],
  ["quartz", -3, 2, 3, 520_000, { s: 20, q: 6 }, 2, 158],
  ["claypits", -3, 1, 3, 320_000, { c: 56, s: 10 }, 0, 126],
  ["westfield", -3, 0, 3, 500_000, {}, 2, 184],
  ["tangle", -3, -1, 3, 320_000, { d: 54, r: 10 }, 4, 112],
  ["burn", -3, -2, 3, 460_000, { d: 27, t: 10 }, 0, 155],
  ["deepwood", -3, -3, 3, 700_000, { t: 41, r: 6 }, 9, 109],
  ["colliers", -2, -3, 3, 380_000, { t: 35, d: 17 }, 3, 128],
  ["windbreak", -1, -3, 3, 320_000, { d: 27, t: 11 }, 4, 138],
  ["highridge", 0, -3, 3, 460_000, { v: 38, s: 10 }, 1, 140],
  ["spring", 1, -3, 3, 340_000, { "~": 26, o: 10, q: 3 }, 1, 149],
  ["tarn", 2, -3, 3, 480_000, { s: 26, "~": 24, q: 3 }, 0, 139],
  ["crater", 3, -3, 3, 1_200_000, { q: 12 }, 0, 180],
  ["rim", 3, -2, 3, 600_000, { s: 24, q: 4 }, 1, 160],
  ["eastfell", 3, -1, 3, 400_000, { o: 59, v: 19 }, 0, 114],
  ["pan", 3, 0, 3, 560_000, { a: 22 }, 0, 170],
  ["claymarsh", 3, 1, 3, 340_000, { c: 41, "~": 28 }, 0, 123],
  ["dunes", 3, 2, 3, 420_000, { a: 66, q: 2 }, 0, 124],
];

/** A plot of the plots table, by id. */
function info(id: string): F.PlotInfo {
  const p = F.PLOTS.find((q) => q.id === id);
  if (!p) throw new Error(`no plot ${id}`);
  return p;
}
/** A plot as it lies on the guild's land, by id. */
function plotted(id: string): F.Plotted {
  const p = F.LAND.plots.find((q) => q.plot === F.plotOn(F.LAND, id));
  if (!p) throw new Error(`no plot ${id} on the land`);
  return p;
}
/** How many of each letter a plot's rows hold, a ford counted as the stream it is. */
function letters(rows: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const row of rows) for (const c of row.replaceAll("=", "~")) out.set(c, (out.get(c) ?? 0) + 1);
  return out;
}
/** A yard past tier 4's commission that owns today's nine plots, as the yards that have finished tier 4 do. */
function nine(): F.Yard {
  const y = F.create({ seed: 3, tier: 5 });
  for (let more = true; more;) {
    const p = F.LAND.plots.find((q) => q.ring === 1 && F.plotState(y, q.plot).state === "for sale");
    more = p !== undefined;
    if (p) must(y, buying(y, F.plotName(F.LAND, p.plot)));
  }
  return y;
}
/** Clears a plot and buys it with Coins enough, and gives what it cost. */
function buy(y: F.Yard, id: string): number {
  clearedFor(y, id);
  const spent = F.buyPlot(y, F.plotOn(F.LAND, id), F.plotPrice(y, F.plotOn(F.LAND, id)), Infinity);
  if (!spent.ok) throw new Error(spent.why);
  return spent.cost;
}
/** What a plot costs a yard now. */
const priceIn = (y: F.Yard, id: string): number => F.plotPrice(y, F.plotOn(F.LAND, id));
/** The redwoods on a plot. */
const treesOn = (id: string): (readonly number[])[] =>
  F.LAND.trees.filter((tiles) => F.LAND.plots[F.LAND.plot[tiles[0] ?? 0] ?? F.NONE]?.plot === F.plotOn(F.LAND, id));

describe("the 40 plots", () => {
  test("are the spec's: each in its place and ring, at its base price, with its letters holding what the table says", () => {
    expect(TABLE.map(([id]) => id)).toEqual(F.LAND.plots.filter((p) => p.step === 5).map((p) => p.id));
    for (const [id, col, row, ring, price, holds, redwoods, clear] of TABLE) {
      const p = info(id);
      expect([id, p.col, p.row, plotted(id).ring, p.price]).toEqual([id, col, row, ring, price]);
      expect([id, p.rows.length, p.rows.every((r) => r.length === F.PLOT_W)]).toEqual([id, F.PLOT_H, true]);
      const n = letters(p.rows);
      const held = Object.fromEntries([...n].filter(([c]) => c !== "." && c !== "T"));
      expect([id, held]).toEqual([id, holds]);
      const trees = treesOn(id);
      expect([id, trees.length, trees.every((t) => t.length === 4), n.get("T") ?? 0]).toEqual([
        id,
        redwoods,
        true,
        4 * redwoods,
      ]);
      expect([id, n.get(".") ?? 0]).toEqual([id, clear]);
    }
  });

  test("make the land seven plots by seven with today's nine, the yard plot in the middle, with 66 more redwoods: 75", () => {
    // The land until the fourth ring (`fourth.test.ts`) was put round it.
    expect([SEVEN.w, SEVEN.h, SEVEN.plots.length]).toEqual([7 * F.PLOT_W, 7 * F.PLOT_H, 49]);
    expect(SEVEN.origin).toEqual([3 * F.PLOT_W, 3 * F.PLOT_H]);
    expect(SEVEN.depot).toEqual([3 * F.PLOT_W + 8, 3 * F.PLOT_H + 6]);
    expect(SEVEN.trees.length).toBe(75);
    expect([1, 2, 3].map((ring) => SEVEN.plots.filter((p) => p.ring === ring).length)).toEqual([8, 16, 24]);
  });

  test("salvage, tar and star crystal lie in the ground as the tables have them, and until then are clear ground", () => {
    const names = { v: "salvage", t: "tar", q: "crystal" } as const;
    let tiles = 0;
    for (const p of F.LAND.plots.filter((q) => q.ring <= 3)) {
      const rows = info(F.plotName(F.LAND, p.plot)).rows;
      for (let z = 0; z < p.h; z++)
        for (let x = 0; x < p.w; x++) {
          const c = rows[z]?.[x] ?? ".";
          if (c !== "v" && c !== "t" && c !== "q") continue;
          tiles++;
          expect(F.LAND.deposit[(p.y + z) * F.LAND.w + p.x + x]).toBe(F.itemNamed(names[c]) ?? F.NONE);
        }
    }
    // 118 of salvage, 192 of tar and 47 of star crystal (SPEC-2's table).
    expect(tiles).toBe(118 + 192 + 47);
  });

  test("the stream runs on across every edge between plots: water at a plot's edge has water across it, on that tile or the next", () => {
    const L = F.LAND;
    const wet = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < L.w && z < L.h && L.water[z * L.w + x] === 1;
    const plotAt = (x: number, z: number): number => L.plot[z * L.w + x] ?? F.NONE;
    for (let z = 0; z < L.h; z++)
      for (let x = 0; x < L.w; x++) {
        if (!wet(x, z)) continue;
        for (const [dx, dz] of [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ] as const) {
          const [nx, nz] = [x + dx, z + dz];
          if (nx < 0 || nz < 0 || nx >= L.w || nz >= L.h || plotAt(nx, nz) === plotAt(x, z)) continue;
          const across = wet(nx, nz) || wet(nx + dz, nz + dx) || wet(nx - dz, nz - dx);
          expect([x, z, across]).toEqual([x, z, true]);
        }
      }
  });
});

/** What a figure may stand on: every tile but the stream (where it is not forded), a standing redwood and the depot, on a yard that owns all the land. */
function walkable(): (i: number) => boolean {
  const y = F.create({ seed: 1, tier: 5 });
  for (const p of F.LAND.plots) if (!y.plots.includes(p.plot)) y.plots.push(p.plot);
  const solid = F.yardSolid(y);
  return (i) => solid.at((i % F.LAND.w) * 16 + 8, Math.floor(i / F.LAND.w) * 16 + 8) === null;
}
/** The tiles of a plot, by its place in the land's list. */
function tilesOf(p: F.Plotted): number[] {
  const out: number[] = [];
  for (let z = p.y; z < p.y + p.h; z++) for (let x = p.x; x < p.x + p.w; x++) out.push(z * F.LAND.w + x);
  return out;
}

describe("every plot is of use whatever order the land is bought in", () => {
  // A plot is bought only when it touches the yard's land, so with these two any land a yard owns is
  // one walk, and from it everything is in reach (the plot stood on and the eight round it).
  test("on each plot, the ground a figure may walk on is one piece: the stream is forded wherever it would cut one in two", () => {
    const free = walkable();
    const W = F.LAND.w;
    for (const p of F.LAND.plots) {
      const n = F.LAND.plots.indexOf(p);
      const tiles = tilesOf(p).filter(free);
      const seen = new Set(tiles.slice(0, 1));
      const next = tiles.slice(0, 1);
      for (let i = next.pop(); i !== undefined; i = next.pop())
        for (const j of [i + 1, i - 1, i + W, i - W]) {
          const across = Math.abs((j % W) - (i % W)) <= 1;
          if (across && F.LAND.plot[j] === n && free(j) && !seen.has(j)) {
            seen.add(j);
            next.push(j);
          }
        }
      expect([p.name, seen.size]).toEqual([p.name, tiles.length]);
    }
    // The fords: stepping stones on the stream, walked across, and the stream for every other rule.
    const fords = F.LAND.ford.reduce((n, f) => n + f, 0);
    expect([fords, F.LAND.ford.every((f, i) => f === 0 || F.LAND.water[i] === 1)]).toEqual([16, true]);
  });

  test("every two plots that touch are joined by ground a figure may walk on, across their shared edge", () => {
    const free = walkable();
    const W = F.LAND.w;
    for (const a of F.LAND.plots)
      for (const b of F.LAND.plots) {
        if (a.plot >= b.plot || !F.touching(F.LAND, a.plot, b.plot)) continue;
        const side = a.x + a.w === b.x || b.x + b.w === a.x;
        const [first, second] = side ? (a.x < b.x ? [a, b] : [b, a]) : a.y < b.y ? [a, b] : [b, a];
        const along = side
          ? Array.from({ length: first.h }, (_, k) => [(first.y + k) * W + first.x + first.w - 1, 1] as const)
          : Array.from({ length: first.w }, (_, k) => [(first.y + first.h - 1) * W + first.x + k, W] as const);
        const joined = along.some(
          ([i, step]) => free(i) && free(i + step) && F.LAND.plot[i + step] === F.LAND.plots.indexOf(second),
        );
        expect([a.name, b.name, joined]).toEqual([a.name, b.name, true]);
      }
  });
});

describe("the price of land", () => {
  test("every plot of the two new rings owned makes every one still to buy 8% dearer, in whole thousands", () => {
    const TABLE_41: readonly (readonly [number, number])[] = [
      [0, 100_000],
      [1, 108_000],
      [2, 116_000],
      [3, 125_000],
      [4, 135_000],
      [5, 146_000],
      [6, 158_000],
      [8, 184_000],
      [10, 215_000],
      [12, 250_000],
      [16, 341_000],
      [20, 463_000],
      [24, 630_000],
      [30, 1_000_000],
      [39, 1_999_000],
    ];
    for (const [n, coins] of TABLE_41) expect([n, F.risen(100_000, n)]).toEqual([n, coins]);
    expect([F.rise(0), F.rise(1), F.rise(2)]).toEqual([1000, 1080, 1166]);
  });

  test("bought cheapest first, each the cheapest that touches the yard's land, and all 40 for 139,407,000", () => {
    const y = nine();
    const paid: [string, number][] = [];
    for (;;) {
      const sale = F.LAND.plots
        .filter((p) => p.step === 5)
        .map((p) => p.id)
        .filter((id) => F.plotState(y, F.plotOn(F.LAND, id)).state === "for sale");
      if (sale.length === 0) break;
      const cheapest = sale.reduce((a, b) => (priceIn(y, b) < priceIn(y, a) ? b : a));
      paid.push([info(cheapest).name, buy(y, cheapest)]);
    }
    expect(paid.slice(0, 12)).toEqual([
      ["The Old Workings", 35_000],
      ["The Old Stand", 41_000],
      ["Fern Hollow", 46_000],
      ["The Reed Beds", 52_000],
      ["The Marl Pit", 57_000],
      ["The Narrows", 66_000],
      ["The Weir", 76_000],
      ["The Far Bank", 88_000],
      ["Iron Hill", 95_000],
      ["Copper Ridge", 109_000],
      ["The Black Bank", 124_000],
      ["The Mere", 134_000],
    ]);
    expect(paid.length).toBe(40);
    expect(paid.at(-1)?.[1]).toBe(23_994_000);
    expect(paid.reduce((sum, [, coins]) => sum + coins, 0)).toBe(139_407_000);
  });

  test("the cheapest way to The Crater after The Old Workings, each plot bought touching the land before it, costs 2,392,000; Skyfall Edge as the second, third and fourth plot", () => {
    // Every order of buying is walkable (below), so the cheapest way is the cheapest order of plots
    // that touch: searched, four at most after The Old Workings.
    const crater = plotted("crater");
    let best = { coins: Infinity, way: [] as string[] };
    const search = (owned: readonly F.Plotted[], way: readonly string[], coins: number, left: number): void => {
      if (coins >= best.coins) return;
      if (owned.includes(crater)) best = { coins, way: [...way] };
      else if (left > 0) {
        const risen = owned.filter(F.rises).length;
        for (const p of F.LAND.plots)
          if (!owned.includes(p) && owned.some((q) => F.touching(F.LAND, p.plot, q.plot)))
            search([...owned, p], [...way, p.name], coins + F.risen(p.price, risen), left - 1);
      }
    };
    search([...F.LAND.plots.filter((p) => p.ring <= 1), plotted("workings")], ["The Old Workings"], 35_000, 4);
    expect(best).toEqual({
      coins: 2_392_000,
      way: ["The Old Workings", "The Narrows", "The Scree", "The Tarn", "The Crater"],
    });
    const y = nine();
    const corner = (["workings", "narrows", "scree", "tarn", "crater"] as const).map((id) => buy(y, id));
    expect(corner).toEqual([35_000, 48_000, 75_000, 604_000, 1_630_000]);
    const sky = nine();
    const prices: number[] = [];
    for (const id of ["workings", "flats", "weir"] as const) {
      buy(sky, id);
      prices.push(priceIn(sky, "skyfall"));
    }
    expect(prices).toEqual([237_000, 256_000, 276_000]);
  });

  test("a plot is bought only at the price the player was shown: risen since, it is refused, says what it costs now, and nothing is taken", () => {
    const y = nine();
    for (const id of ["workings", "stand"]) clearedFor(y, id);
    const till = y.till;
    expect(give(y, { do: "buyPlot", plot: "workings", price: 35_000 })).not.toHaveProperty("refused");
    // A second page still showed The Old Stand at 38,000.
    expect(give(y, { do: "buyPlot", plot: "stand", price: 38_000 })).toEqual({
      refused: "plot_not_for_sale",
      why: "The price has changed: it is now 41,000 Coins",
    });
    expect([y.plots.includes(F.plotOn(F.LAND, "stand")), y.till]).toEqual([false, till]);
    // A buy that says no price is no command at all.
    expect(F.readCommand({ tick: y.tick, do: "buyPlot", plot: "stand" })).toBeNull();
    expect(give(y, { do: "buyPlot", plot: "stand", price: 41_000 })).not.toHaveProperty("refused");
  });

  test("today's nine plots keep their prices and count for nothing; buying is never undone", () => {
    const y = F.create({ seed: 3, tier: 5 });
    expect(priceIn(y, "meadow")).toBe(300);
    must(y, buying(y, "meadow"));
    expect(priceIn(y, "workings")).toBe(35_000);
    bought(y, "workings");
    expect([priceIn(y, "pond"), priceIn(y, "acre")]).toEqual([5000, 86_000]);
    expect(give(y, { do: "undo", entry: y.history.at(-1)?.id ?? "" })).toHaveProperty("refused");
    expect(y.plots).toContain(F.plotOn(F.LAND, "workings"));
  });
});

describe("tier 4's commission", () => {
  test("puts the 40 plots up for sale: a yard that has done it, kept before they were, has the check it had until it buys one", async () => {
    expect(SAVES).toContain("v8-whole");
    const raw: unknown = await Bun.file(`${import.meta.dir}/saves/v8-whole.json`).json();
    const text = typeof raw === "object" && raw !== null ? Reflect.get(raw, "text") : null;
    if (typeof text !== "string") throw new Error("v8-whole is not a save");
    const y = F.decode(text);
    if (!y) throw new Error("v8-whole does not read");
    expect(y.done.map((g) => F.GOALS[g]?.id)).toContain("kits");
    expect(y.open.land).toBeGreaterThanOrEqual(5);
    // Of them, those that share an edge with the nine it owns: the second ring but its corners.
    const now = F.LAND.plots
      .filter((p) => p.step === 5)
      .map((p) => p.id)
      .filter((id) => F.plotState(y, F.plotOn(F.LAND, id)).state === "for sale");
    expect(now).toEqual(
      F.LAND.plots
        .filter((p) => p.step === 5)
        .map((p) => p.id)
        .filter((id) => plotted(id).ring === 2 && Math.abs(info(id).col) !== Math.abs(info(id).row)),
    );
    expect(now.length).toBe(12);
    // Read on today's nine plots alone, with none of the new ones, it is the same yard with the same check.
    const first = F.landFrom(F.PLOTS.filter((p) => Math.max(Math.abs(p.col), Math.abs(p.row)) <= 1));
    const small = F.decode(text, first);
    if (!small) throw new Error("does not read on the first land");
    expect(F.check({ ...y, history: [] })).toBe(F.check({ ...small, history: [] }));
    const before = F.check(y);
    expect(buy(y, "workings")).toBe(35_000);
    expect(F.check(y)).not.toBe(before);
    expect(priceIn(y, "ridge")).toBe(59_000);
  });
});

/** The grade III line-hours of a goal: each thing it wants, at what one grade III machine of its maker makes of it a minute. */
function lineHours(g: F.Goal): number {
  const want = F.GOALS[g]?.want ?? F.counts();
  return F.ALL_ITEMS.reduce((sum, n) => {
    const count = want[n] ?? 0;
    if (count === 0) return sum;
    const { kind, recipe } = F.makerOf(n);
    return sum + count / F.makes(kind, 3, recipe) / 60;
  }, 0);
}

describe("tier 5's first projects", () => {
  test("A survey of the outer woods and Stakes and string want what a tier 4 yard makes, in the spec's line-hours, and pay 35,000 toward the first plot", () => {
    for (const [id, hours, pays] of [
      ["survey", 1.6, 20_000],
      ["stakes", 1.4, 15_000],
    ] as const) {
      const g = F.goal(id);
      const node = F.NODES[g];
      expect([id, node?.tier, node?.kind, node?.pay]).toEqual([id, 5, "project", pays]);
      expect([id, Math.abs(lineHours(g) / hours - 1) <= 0.05]).toEqual([id, true]);
    }
    const y = nine();
    for (const id of ["survey", "stakes"]) {
      must(y, { do: "take", node: id });
      expect(F.GOALS[y.hand]?.id).toBe(id);
    }
    expect(F.tierName(5)).toBe("Tier 5: The wire");
  });
});
