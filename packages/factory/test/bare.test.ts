/**
 * Bare land costs half (`isBare`, `basePrice`, `riseWorth`): a plot with nothing in the ground and no stream on any of
 * its tiles is only room to build, so it costs half, rounded as prices are, and counts half toward the rise. Redwoods do
 * not count. Any order of buying still comes to the same.
 */
import { describe, expect, test } from "bun:test";

import { sitedParts } from "../review/sited.ts";
import * as F from "../src/index.ts";

const RISING = F.LAND.plots.filter(F.rises);
const NEAR = F.LAND.plots.filter((p) => !F.rises(p));
const [ONE, TWO] = RISING.toSorted((a, b) => b.price - a.price);
if (ONE === undefined || TWO === undefined) throw new Error("too few plots that rise");
/** Something in the ground, as the guild land has it on some tile. */
const DEPOSIT = F.LAND.deposit.find((d) => d !== F.NONE) ?? 0;

/** The guild land with `plot`'s tiles set: nothing on them, then `put` on each (its first tile alone where `first`). */
function landWith(
  plot: F.Plot,
  put: (land: { deposit: Uint8Array; water: Uint8Array; tree: Int32Array }, i: number) => void,
  first = false,
): F.Land {
  const land = {
    ...F.LAND,
    deposit: F.LAND.deposit.slice(),
    water: F.LAND.water.slice(),
    ford: F.LAND.ford.slice(),
    tree: F.LAND.tree.slice(),
  };
  const tiles = [...land.plot.keys()].filter((i) => land.plot[i] === plot);
  for (const i of tiles) [land.deposit[i], land.water[i], land.ford[i]] = [F.NONE, 0, 0];
  for (const i of first ? tiles.slice(0, 1) : tiles) put(land, i);
  return land;
}
const owning = (land: F.Land, plots: readonly F.Plotted[]) => ({ land, plots: plots.map((p) => p.plot) });

describe("bare land", () => {
  const bare = landWith(ONE.plot, () => undefined);
  const deposit = landWith(ONE.plot, (l, i) => void (l.deposit[i] = DEPOSIT), true);
  const water = landWith(ONE.plot, (l, i) => void (l.water[i] = 1), true);
  const redwoods = landWith(ONE.plot, (l, i) => void (l.tree[i] = 0));

  test("is a plot with nothing in the ground and no stream; one tile of either makes it not; redwoods do not count", () => {
    expect([bare, deposit, water, redwoods].map((l) => F.isBare(l, ONE.plot))).toEqual([true, false, false, true]);
  });

  test("costs half: a plot past the first ring half its risen price, rounded down to whole thousands", () => {
    const none = owning(bare, NEAR);
    expect(F.fullPlotPrice(none, ONE.plot)).toBe(F.risen(Math.floor(ONE.price / 2), 0));
    expect(F.fullPlotPrice(owning(deposit, NEAR), ONE.plot)).toBe(F.risen(ONE.price, 0));
    expect(F.fullPlotPrice(none, ONE.plot) % 1000).toBe(0);
    // Half, but for the climb it no longer makes over its other half, and the rounding.
    const [half, full] = [F.fullPlotPrice(none, ONE.plot), F.fullPlotPrice(owning(deposit, NEAR), ONE.plot)];
    expect(half).toBeLessThanOrEqual(full / 2);
    expect(half).toBeGreaterThan(full / 2 - 0.05 * full);
  });

  test("a plot of the first ring costs half its base price", () => {
    const near = NEAR.find((p) => p.price > 0);
    if (near === undefined) throw new Error("no priced plot in the first ring");
    const land = landWith(near.plot, () => undefined);
    expect(F.fullPlotPrice(owning(land, []), near.plot)).toBe(Math.floor(near.price / 2));
  });

  test("owned, counts half its worth toward the rise, so the rest rise less than after the same plot with something in it", () => {
    expect(F.risingWorth(owning(bare, [...NEAR, ONE]))).toBe(Math.floor(ONE.price / 2));
    expect(F.risingWorth(owning(deposit, [...NEAR, ONE]))).toBe(ONE.price);
    expect(F.plotPrice(owning(bare, [...NEAR, ONE]), TWO.plot)).toBeLessThan(
      F.plotPrice(owning(deposit, [...NEAR, ONE]), TWO.plot),
    );
  });

  test("bought in either order, with bare land among it, comes to the same but for each plot's whole thousand", () => {
    const total = (order: readonly F.Plotted[]): number => {
      const y = owning(bare, NEAR);
      let paid = 0;
      for (const p of order) {
        paid += F.plotPrice(y, p.plot);
        y.plots.push(p.plot);
      }
      return paid;
    };
    const some = RISING.slice(0, 20).includes(ONE) ? RISING.slice(0, 20) : [ONE, ...RISING.slice(0, 19)];
    expect(Math.abs(total(some) - total(some.toReversed()))).toBeLessThanOrEqual(1000 * some.length);
  });
});

describe("bare land kept on a land record (a plot carried on to a land laid again keeps how it counts)", () => {
  const parts = sitedParts({ w: 300, h: 260, ring: 2, at: [100, 90] });
  // A plot with something in the ground: bare by its ground it is not.
  const rich = parts.plots.findIndex((_p, q) => parts.plot.some((v, i) => v === q && parts.deposit[i] !== F.NONE));
  const read = (text: string) => {
    const land = F.landFromRecord(text, "c".repeat(64));
    if (land === null) throw new Error("the record does not read");
    const p = land.plots[rich];
    if (p === undefined) throw new Error("no such plot");
    return { land, p };
  };

  test("a record whose plot keeps `bare` reads, and the plot counts as it keeps, whatever its ground", () => {
    const { land, p } = read(
      F.landText({ ...parts, plots: parts.plots.map((q, k) => (k === rich ? { ...q, bare: true } : q)) }),
    );
    expect([p.bare, F.isBare(land, p.plot)]).toEqual([true, true]);
  });

  test("a record without it reads as before: bare by its ground", () => {
    const { land, p } = read(F.landText(parts));
    expect([p.bare, F.isBare(land, p.plot)]).toEqual([undefined, false]);
  });

  test("a field the reader does not know is let be, as the release before this one lets `bare` be", () => {
    const body = JSON.parse(F.landText(parts)) as { plots: Record<string, unknown>[] };
    for (const p of body.plots) p.later = true;
    const { land, p } = read(JSON.stringify(body));
    expect([land.plots.length, p.bare, F.isBare(land, p.plot)]).toEqual([parts.plots.length, undefined, false]);
  });
});
