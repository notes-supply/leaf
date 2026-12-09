/**
 * The rise goes by area (`RISE`, `risingOwned`, `plotPrice`): the plots that rise a yard owns count by
 * their tiles over 192, a part of one for a smaller plot, and a plot pays the rises its own tiles come
 * to as they are bought. On the guild land, where every plot has 192 tiles, it is the count of plots and
 * the prices they always were. What a plot's card says of the rise follows the land (`riseLine`).
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";

/** Plots one above the other, each 16 tiles wide: the yard, then four that rise, of 192, 384, 96 and 288 tiles. */
const ROWS: readonly [string, number][] = [
  ["yard", 12],
  ["even", 12],
  ["double", 24],
  ["half", 6],
  ["more", 18],
];
const W = 16;
const H = ROWS.reduce((sum, [, rows]) => sum + rows, 0);

function unequal(): F.Land {
  const plot = new Uint8Array(W * H).fill(F.NONE);
  let y0 = 0;
  ROWS.forEach(([, rows], n) => {
    plot.fill(n, y0 * W, (y0 + rows) * W);
    y0 += rows;
  });
  const plots = ROWS.map(([id], n): F.PlotParts =>
    n === 0
      ? { id, name: id, why: "", price: 0, ring: 0, step: 0 }
      : { id, name: id, why: "", price: 100_000, ring: 2, step: 0 },
  );
  const none = (): Uint8Array => new Uint8Array(W * H);
  return F.landOf({
    w: W,
    h: H,
    deposit: none().fill(F.NONE),
    water: none(),
    trunk: none(),
    plot,
    plots,
    depot: [8, 6],
  });
}

const LAND = unequal();
const at = (id: string): F.Plot => F.plotOn(LAND, id);
const owning = (...ids: string[]): { land: F.Land; plots: F.Plot[] } => ({
  land: LAND,
  plots: ["yard", ...ids].map(at),
});

describe("the rise, by area", () => {
  test("counts the plots that rise a yard owns by their tiles over 192", () => {
    expect(LAND.plots.map((p) => p.tiles)).toEqual([192, 192, 384, 96, 288]);
    expect(
      [[], ["even"], ["double"], ["half"], ["half", "more"], ["even", "half"], ["double", "half", "more"]].map((ids) =>
        F.risingOwned(owning(...ids)),
      ),
    ).toEqual([0, 1, 2, 0.5, 2, 1.5, 4]);
  });

  test("prices a plot by it: a plot of twice the tiles raises the rest as two of 192 do, and a part as a part", () => {
    expect(F.plotPrice(owning("double"), at("even"))).toBe(F.risen(100_000, 2));
    expect(F.plotPrice(owning("half", "more"), at("even"))).toBe(F.risen(100_000, 2));
    expect(F.plotPrice(owning("half"), at("even"))).toBe(Math.floor((100_000 * F.rise(0.5)) / 1_000_000) * 1000);
    // The yard, which does not rise, keeps its price.
    expect(F.plotPrice(owning("double", "more"), at("yard"))).toBe(0);
  });

  test("a large plot pays the rises its own tiles come to, as guild plots of as many tiles bought one by one", () => {
    // `double`, 384 tiles, from none owned: half at no rise and half at one, as two plots of 192 would be.
    expect(F.plotPrice(owning(), at("double"))).toBe(
      Math.floor((100_000 * (F.rise(0) + F.rise(1))) / 2 / 1_000_000) * 1000,
    );
    expect(F.risenOver(100_000, 3, 1)).toBe(F.risen(100_000, 3));
    expect(F.risenOver(100_000, 0, 3.75)).toBeGreaterThan(F.risen(100_000, 1));
  });

  test("on the guild land, where every plot has 192 tiles, counts each plot that rises once", () => {
    const rising = F.LAND.plots.filter(F.rises);
    expect(rising.every((p) => p.tiles === F.RISE.tiles)).toBe(true);
    for (const n of [0, 1, 7, 40, rising.length]) {
      const plots = [...F.LAND.plots.filter((p) => p.ring <= 1), ...rising.slice(0, n)].map((p) => p.plot);
      expect(F.risingOwned({ land: F.LAND, plots })).toBe(n);
    }
  });

  test("is told on a plot's card as the land has it: each plot on the guild land, each 192 tiles on another", () => {
    expect(F.riseLine(F.LAND)).toBe(F.RISE_LINE);
    expect(F.riseLine(LAND)).toBe("Each 192 tiles of land you buy raise the price of the rest by 8%.");
  });
});
