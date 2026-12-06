/**
 * The land tier 6's commission puts up for sale: the fourth ring, 32 plots round the third, with
 * salvage on five of them for copper. The land they make, nine plots by nine; when they are for sale
 * and to whom; what they cost by the price rule the second and third rings have (every plot of ring 2
 * or further owned makes every one still to buy 8% dearer); and a yard kept before they were.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { fill, learn } from "./goals.ts";
import { SEVEN } from "./ring.ts";
import { buying, clearedFor, give, must } from "./yards.ts";

type Holds = Partial<Record<"d" | "s" | "o" | "c" | "a" | "r" | "v" | "t" | "q" | "k" | "~", number>>;
/** The fourth ring: id, column, row, base price, what it holds (by letter; `k` the coal kept for tier 9), redwoods, clear tiles besides. */
const TABLE: readonly (readonly [string, number, number, number, Holds, number, number])[] = [
  ["rusthollow", 0, 4, 1_400_000, { v: 40, s: 8 }, 1, 140],
  ["bottoms", -1, 4, 420_000, { d: 20, c: 17, t: 14 }, 2, 133],
  ["warren", 1, 4, 460_000, { a: 49, s: 8 }, 1, 131],
  ["downs", -2, 4, 320_000, { d: 4, k: 24 }, 3, 152],
  ["pools", 2, 4, 400_000, { "~": 40, c: 15, t: 12 }, 1, 121],
  ["cinders", -3, 4, 1_000_000, { v: 10, q: 3 }, 1, 175],
  ["shingle", 3, 4, 560_000, { s: 20, a: 22, q: 3, k: 12 }, 0, 135],
  ["woodsend", -4, 4, 700_000, { d: 29, q: 3 }, 5, 140],
  ["point", 4, 4, 620_000, { o: 14, a: 14, q: 3 }, 2, 153],
  ["barrows", -4, 3, 300_000, { a: 5, k: 24 }, 2, 155],
  ["starstone", -4, 2, 950_000, { s: 15, q: 9 }, 2, 160],
  ["brickfield", -4, 1, 380_000, { c: 48, s: 11 }, 0, 133],
  ["diggings", -4, 0, 1_500_000, { v: 44, s: 9 }, 1, 135],
  ["amberwood", -4, -1, 580_000, { r: 16, d: 18 }, 4, 142],
  ["dell", -4, -2, 440_000, { c: 25, t: 11, r: 8 }, 1, 144],
  ["thicket", -4, -3, 480_000, { d: 31, t: 10 }, 5, 131],
  ["holt", -4, -4, 560_000, { r: 14, d: 14 }, 4, 148],
  ["seeps", -3, -4, 620_000, { t: 40, d: 7 }, 2, 137],
  ["spoil", -2, -4, 1_000_000, { v: 10, d: 15, t: 12 }, 1, 151],
  ["moor", -1, -4, 340_000, { d: 5, k: 24 }, 1, 159],
  ["saddle", 0, -4, 480_000, { s: 22, o: 21 }, 1, 145],
  ["mires", 1, -4, 420_000, { "~": 20, t: 11, r: 6, c: 14 }, 1, 137],
  ["crags", 2, -4, 640_000, { s: 37, q: 4 }, 0, 151],
  ["shards", 3, -4, 900_000, { q: 10, k: 12 }, 0, 170],
  ["frost", 4, -4, 520_000, { o: 28, s: 15 }, 1, 145],
  ["scar", 4, -3, 600_000, { o: 31, q: 6 }, 0, 155],
  ["tors", 4, -2, 460_000, { s: 35 }, 1, 153],
  ["shelf", 4, -1, 380_000, { o: 23 }, 1, 165],
  ["levels", 4, 0, 320_000, { a: 6, k: 24 }, 1, 158],
  ["tinkers", 4, 1, 1_200_000, { v: 21, c: 21 }, 1, 146],
  ["strand", 4, 2, 520_000, { a: 53, r: 8 }, 0, 131],
  ["outfall", 4, 3, 440_000, { c: 21, "~": 49 }, 1, 118],
];

const info = (id: string): F.PlotInfo => {
  const p = F.PLOTS.find((q) => q.id === id);
  if (!p) throw new Error(`no plot ${id}`);
  return p;
};
/** How many of each letter a plot's rows hold, a ford counted as the stream it is. */
function letters(rows: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const row of rows) for (const c of row.replaceAll("=", "~")) out.set(c, (out.get(c) ?? 0) + 1);
  return out;
}
const ring = (p: F.PlotInfo): number => Math.max(Math.abs(p.col), Math.abs(p.row));
const FOURTH = F.PLOTS.filter((p) => ring(p) === 4);
/** How many tiles of a letter a plot holds. */
const count = (p: F.PlotInfo, c: string): number => letters(p.rows).get(c) ?? 0;

/** A yard at a tier that owns the first ring's nine plots. */
function nine(tier: number): F.Yard {
  const y = F.create({ seed: 3, tier });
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
const priceIn = (y: F.Yard, id: string): number => F.plotPrice(y, F.plotOn(F.LAND, id));
const forSale = (y: F.Yard, ids: readonly string[]): string[] =>
  ids.filter((id) => F.plotState(y, F.plotOn(F.LAND, id)).state === "for sale");
/** Buys plots of `ids`, each the cheapest for sale now (so touching the yard's land), up to `most`: what each cost. */
function cheapestFirst(y: F.Yard, ids: readonly string[], most = Infinity): number[] {
  const paid: number[] = [];
  for (let sale = forSale(y, ids); sale.length > 0 && paid.length < most; sale = forSale(y, ids))
    paid.push(
      buy(
        y,
        sale.reduce((a, b) => (priceIn(y, b) < priceIn(y, a) ? b : a)),
      ),
    );
  return paid;
}
const sum = (ns: readonly number[]): number => ns.reduce((a, b) => a + b, 0);
/** How many tiles of a letter some plots hold together. */
const total = (c: string, plots: readonly F.PlotInfo[]): number => sum(plots.map((p) => count(p, c)));

describe("the fourth ring", () => {
  test("is the table's 32 plots: each in its place, at its base price, with its letters holding what the table says", () => {
    expect(TABLE.map(([id]) => id)).toEqual(F.LAND.plots.filter((p) => p.step === 6).map((p) => p.id));
    for (const [id, col, row, price, holds, redwoods, clear] of TABLE) {
      const p = info(id);
      expect([id, p.col, p.row, ring(p), p.price]).toEqual([id, col, row, 4, price]);
      expect([id, p.rows.length, p.rows.every((r) => r.length === F.PLOT_W)]).toEqual([id, F.PLOT_H, true]);
      const n = letters(p.rows);
      expect([id, Object.fromEntries([...n].filter(([c]) => c !== "." && c !== "T"))]).toEqual([id, holds]);
      const at = F.LAND.plots.findIndex((q) => q.plot === F.plotOn(F.LAND, id));
      const trees = F.LAND.trees.filter((tiles) => F.LAND.plot[tiles[0] ?? 0] === at);
      expect([id, trees.length, trees.every((t) => t.length === 4), n.get("T") ?? 0]).toEqual([
        id,
        redwoods,
        true,
        4 * redwoods,
      ]);
      expect([id, n.get(".") ?? 0]).toEqual([id, clear]);
    }
  });

  test("makes the land nine plots by nine, the yard plot in the middle: 81 plots, 8, 16, 24 and 32 ring by ring, and 47 more redwoods", () => {
    expect([F.LAND.w, F.LAND.h, F.LAND.plots.length]).toEqual([9 * F.PLOT_W, 9 * F.PLOT_H, 81]);
    expect(F.LAND.origin).toEqual([4 * F.PLOT_W, 4 * F.PLOT_H]);
    expect(F.LAND.depot).toEqual([4 * F.PLOT_W + 8, 4 * F.PLOT_H + 6]);
    expect([1, 2, 3, 4].map((r) => F.LAND.plots.filter((p) => p.ring === r).length)).toEqual([8, 16, 24, 32]);
    expect([SEVEN.trees.length, F.LAND.trees.length]).toEqual([75, 122]);
    // Tiles a figure may walk on are a land's every tile but these: no new ford was needed.
    expect(F.LAND.ford.reduce((n, f) => n + f, 0)).toBe(16);
  });

  test("has no plot that shares a name or an id with any other plot of the land", () => {
    for (const key of ["id", "name"] as const) {
      const seen = F.PLOTS.map((p) => p[key]);
      expect(seen.filter((v, k) => seen.indexOf(v) !== k)).toEqual([]);
    }
  });

  test("holds 125 tiles of salvage on five plots, one or more on each side, so 243 on the land; and 41 of star crystal and 52 of resin", () => {
    const salvage = FOURTH.filter((p) => count(p, "v") > 0).map((p) => [p.id, count(p, "v")]);
    expect(salvage).toEqual([
      ["rusthollow", 40],
      ["cinders", 10],
      ["diggings", 44],
      ["spoil", 10],
      ["tinkers", 21],
    ]);
    // One or more on each side of the ring: south, west, north and east.
    const beds = FOURTH.filter((p) => count(p, "v") > 0);
    expect([
      beds.some((p) => p.row === 4),
      beds.some((p) => p.col === -4),
      beds.some((p) => p.row === -4),
      beds.some((p) => p.col === 4),
    ]).toEqual([true, true, true, true]);
    expect([total("v", FOURTH), total("v", F.PLOTS)]).toEqual([125, 243]);
    expect(F.LAND.deposit.filter((d) => d === F.item("salvage")).length).toBe(243);
    // The two next scarcest: the third ring has 47 of star crystal and 16 of resin.
    const third = F.PLOTS.filter((p) => ring(p) === 3);
    expect([total("q", FOURTH), total("r", FOURTH), total("q", third), total("r", third)]).toEqual([41, 52, 47, 16]);
  });

  test("every plot of it has a clearing and at least 110 tiles of clear ground; four are almost all open ground", () => {
    for (const p of FOURTH) {
      expect([p.id, p.clearing !== undefined, count(p, ".") >= 110]).toEqual([p.id, true, true]);
    }
    // The coal kept for tier 9 is clear ground until then (`coalground.test.ts`).
    const open = FOURTH.filter((p) => count(p, ".") + count(p, "k") >= 176 && count(p, "v") + count(p, "q") === 0);
    expect(open.map((p) => p.id)).toEqual(["downs", "barrows", "moor", "levels"]);
    expect(open.every((p) => p.price <= 340_000)).toBe(true);
  });

  test("its salvage is worked from beside it, as the inner rings' is: every tile of it is within two of open ground", () => {
    const L = F.LAND;
    const salvage = F.item("salvage");
    const open = (x: number, z: number): boolean =>
      x >= 0 && z >= 0 && x < L.w && z < L.h && L.deposit[z * L.w + x] === F.NONE && L.water[z * L.w + x] === 0;
    for (let z = 0; z < L.h; z++)
      for (let x = 0; x < L.w; x++) {
        if (L.deposit[z * L.w + x] !== salvage) continue;
        let near = false;
        for (let dz = -2; dz <= 2; dz++)
          for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + Math.abs(dz) <= 2 && open(x + dx, z + dz)) near = true;
        expect([x, z, near]).toEqual([x, z, true]);
      }
  });

  test("the base prices run from 300,000 to 1,500,000 Coins: the salvage plots dearest, the two big beds the most", () => {
    const prices = FOURTH.map((p) => p.price);
    expect([Math.min(...prices), Math.max(...prices)]).toEqual([300_000, 1_500_000]);
    const dearest = FOURTH.toSorted((a, b) => b.price - a.price).slice(0, 5);
    expect(dearest.map((p) => [p.id, p.price])).toEqual([
      ["diggings", 1_500_000],
      ["rusthollow", 1_400_000],
      ["tinkers", 1_200_000],
      ["cinders", 1_000_000],
      ["spoil", 1_000_000],
    ]);
  });
});

describe("tier 6's commission", () => {
  test("puts the 32 plots up for sale: none is before it, and once it is done those that touch the yard's land are", () => {
    const y = nine(6);
    y.till = 1e15;
    cheapestFirst(
      y,
      F.LAND.plots.filter((p) => p.step === 5).map((p) => p.id),
    );
    expect(y.plots.length).toBe(49);
    expect(
      forSale(
        y,
        F.LAND.plots.filter((p) => p.step === 6).map((p) => p.id),
      ),
    ).toEqual([]);
    expect(F.plotState(y, F.plotOn(F.LAND, "diggings")).why).toBe("The Deep Diggings is not for sale yet");
    expect(give(y, { do: "clearPlot", plot: "diggings" })).toMatchObject({
      why: "The Deep Diggings is not for sale yet",
    });
    const roadbed = F.goal("roadbed");
    for (const n of F.GOALS[roadbed]?.needs ?? []) learn(y, n);
    if (y.hand !== roadbed) must(y, { do: "take", node: "roadbed" });
    fill(y);
    expect(y.open.done[roadbed]).toBe(1);
    expect(
      forSale(
        y,
        F.LAND.plots.filter((p) => p.step === 6).map((p) => p.id),
      ),
    ).toEqual(
      F.LAND.plots
        .filter((p) => p.step === 6)
        .map((p) => p.id)
        .filter((id) => id !== "woodsend" && id !== "point" && id !== "holt" && id !== "frost"),
    );
    // The four corners touch the ring's own plots alone.
    must(y, { do: "clearPlot", plot: "barrows" });
    expect(F.plotState(y, F.plotOn(F.LAND, "woodsend")).why).toBe("Wood's End does not touch the yard's land yet");
  });

  test("a plot of it is cleared and bought only where it touches the yard's land", () => {
    const y = nine(7);
    y.till = 1e15;
    const refused = (c: Record<string, unknown>): string | null => {
      const did = give(y, c);
      return "refused" in did ? did.why : null;
    };
    expect(
      forSale(
        y,
        F.LAND.plots.filter((p) => p.step === 6).map((p) => p.id),
      ),
    ).toEqual([]);
    expect(refused({ do: "clearPlot", plot: "rusthollow" })).toBe("Rust Hollow does not touch the yard's land yet");
    expect(refused({ do: "buyPlot", plot: "rusthollow", price: 1_400_000 })).toBe(
      "Rust Hollow does not touch the yard's land yet",
    );
    for (const id of ["workings", "skyfall"] as const) buy(y, id);
    expect(
      forSale(
        y,
        F.LAND.plots.filter((p) => p.step === 6).map((p) => p.id),
      ),
    ).toEqual(["rusthollow"]);
    expect(refused({ do: "buyPlot", plot: "rusthollow", price: priceIn(y, "rusthollow") })).toBe(
      "Rust Hollow must be cleared first",
    );
    expect(refused({ do: "clearPlot", plot: "diggings" })).toBe("The Deep Diggings does not touch the yard's land yet");
    expect(buy(y, "rusthollow")).toBe(F.risen(1_400_000, 2));
    expect(
      forSale(
        y,
        F.LAND.plots.filter((p) => p.step === 6).map((p) => p.id),
      ),
    ).toEqual(["bottoms", "warren"]);
  });
});

describe("the price of the fourth ring", () => {
  test("owning 20 plots of the second and third rings, bought cheapest first: 1,391,000 to 6,957,000 Coins a plot", () => {
    const y = nine(7);
    y.till = 1e15;
    cheapestFirst(
      y,
      F.LAND.plots.filter((p) => p.step === 5).map((p) => p.id),
      20,
    );
    const prices = F.LAND.plots
      .filter((p) => p.step === 6)
      .map((p) => p.id)
      .map((id) => priceIn(y, id))
      .toSorted((a, b) => a - b);
    expect([prices[0], prices[15], prices[16], prices.at(-1)]).toEqual([1_391_000, 2_411_000, 2_411_000, 6_957_000]);
    expect(
      forSale(
        y,
        F.LAND.plots.filter((p) => p.step === 6).map((p) => p.id),
      ),
    ).toEqual(["rusthollow", "brickfield", "amberwood", "moor"]);
    // Bought cheapest first from there, round the ring itself.
    const paid = cheapestFirst(
      y,
      F.LAND.plots.filter((p) => p.step === 6).map((p) => p.id),
    );
    expect([paid.length, paid[0], paid.at(-1), sum(paid)]).toEqual([32, 1_576_000, 75_514_000, 447_224_000]);
  });

  test("owning all 40: 6,478,000 to 32,391,000; then all 32 bought cheapest first come to 2,384,912,000, the last 351,940,000", () => {
    const y = nine(7);
    y.till = 1e15;
    expect(
      sum(
        cheapestFirst(
          y,
          F.LAND.plots.filter((p) => p.step === 5).map((p) => p.id),
        ),
      ),
    ).toBe(139_407_000);
    const prices = F.LAND.plots
      .filter((p) => p.step === 6)
      .map((p) => p.id)
      .map((id) => priceIn(y, id))
      .toSorted((a, b) => a - b);
    expect([prices[0], prices[15], prices[16], prices.at(-1)]).toEqual([6_478_000, 11_228_000, 11_228_000, 32_391_000]);
    const paid = cheapestFirst(
      y,
      F.LAND.plots.filter((p) => p.step === 6).map((p) => p.id),
    );
    expect([paid.length, paid[0], paid[15], paid[16], paid.at(-1), sum(paid)]).toEqual([
      32, 6_478_000, 35_614_000, 41_422_000, 351_940_000, 2_384_912_000,
    ]);
    expect(y.plots.at(-1)).toBe(F.plotOn(F.LAND, "diggings"));
    expect([F.rise(40), F.rise(71)]).toEqual([21_594, 234_627]);
  });
});

/** A yard as text from `before-fourth.json`, kept by the Leaf before the fourth ring. */
const BEFORE: { text: string; read: { check: number; plots: string[]; forSale: string[]; land: number[] } } =
  await Bun.file(`${import.meta.dir}/before-fourth.json`).json();

/** Every piece's place and what it is, from the depot. */
function places(y: F.Yard): string[] {
  const [dx, dz] = y.land.depot;
  return F.piecesAt(y, [...y.kind.keys()]).map((p) => `${p.kind} ${p.x - dx},${p.y - dz} ${p.dir} ${p.grade}`);
}

describe("a yard kept before the fourth ring, past tier 6's commission", () => {
  test("reads as it was, and gains only the fourth ring's plots that touch its land for sale", () => {
    const old = F.decode(BEFORE.text, SEVEN);
    const now = F.decode(BEFORE.text);
    if (!old || !now) throw new Error("the yard kept before does not read");
    expect([SEVEN.w, SEVEN.h]).toEqual(BEFORE.read.land);
    const owned: string[] = now.plots.map((p) => F.plotName(F.LAND, p));
    expect(owned).toEqual(BEFORE.read.plots);
    expect(places(now)).toEqual(places(old));
    expect(now.felled.filter((f) => f === 1).length).toBe(1);
    expect(now.blueprints[0]?.whole).toBe(true);
    // Its check is the one it was kept with, read on either land; what Undo would undo stays on the land it was made on.
    expect([F.check({ ...now, history: [] }), F.check({ ...old, history: [] })]).toEqual([
      BEFORE.read.check,
      BEFORE.read.check,
    ]);
    const saleNow: string[] = F.LAND.plots
      .filter((p) => F.plotState(now, p.plot).state === "for sale")
      .map((p) => F.plotName(F.LAND, p.plot));
    expect(
      saleNow.filter(
        (id) =>
          !F.LAND.plots
            .filter((p) => p.step === 6)
            .map((p) => p.id)
            .some((f) => f === id),
      ),
    ).toEqual(BEFORE.read.forSale);
    expect(
      saleNow.filter((id) =>
        F.LAND.plots
          .filter((p) => p.step === 6)
          .map((p) => p.id)
          .some((f) => f === id),
      ),
    ).toEqual([
      "rusthollow",
      "warren",
      "downs",
      "pools",
      "brickfield",
      "amberwood",
      "dell",
      "spoil",
      "moor",
      "saddle",
      "mires",
      "shelf",
      "tinkers",
      "strand",
    ]);
    // Kept again it is kept on the larger land, which the Leaf before leaves as a newer Leaf's.
    const kept = F.encode(now);
    expect(JSON.parse(kept).land).toEqual({ w: 144, h: 108, x: 64, y: 48 });
    expect([F.decode(kept, SEVEN), F.keptLater(kept, SEVEN), F.keptLater(BEFORE.text)]).toEqual([null, true, false]);
  });
});
