/**
 * Coal, tier 9's deposit: the letter `k` on six plots of the fourth ring, 120 tiles that were clear
 * ground until #431 kept them for it, read as clear ground until tier 9 gave coal its thing (`land.ts`,
 * `content/plots.ts`). Where it lies and how it is laid; that it was clear ground and changed nothing
 * else; that the land is, array for array, the land with every `k` read as clear ground but for its
 * deposits, which hold coal on exactly those tiles; and that a gatherer gathers coal there, every other
 * piece stands on it as it did, and the board asks for what it did until tier 9's goals want coal.
 */
import { describe, expect, test } from "bun:test";

import { sitedParts, stampBox } from "../review/sited.ts";
import * as F from "../src/index.ts";
import { stampOf } from "../src/stamps.ts";

const ring = (p: F.PlotInfo): number => Math.max(Math.abs(p.col), Math.abs(p.row));
/** How many tiles of a letter a plot's rows hold. */
const count = (p: F.PlotInfo, c: string): number =>
  p.rows
    .join("")
    .split("")
    .filter((l) => l === c).length;
const info = (id: string): F.PlotInfo => {
  const p = F.PLOTS.find((q) => q.id === id);
  if (!p) throw new Error(`no plot ${id}`);
  return p;
};
const FOURTH = F.PLOTS.filter((p) => ring(p) === 4);
const COAL_ITEM = F.item("coal");
const COAL = F.PLOTS.filter((p) => count(p, "k") > 0);
/** The four plots of the fourth ring that are almost all open ground, bought for room. */
const OPEN = ["downs", "barrows", "moor", "levels"] as const;
/** The guild land's plots as they were before coal was kept: every `k` read as clear ground. */
const BEFORE = F.PLOTS.map((p) => ({ ...p, rows: p.rows.map((r) => r.replaceAll("k", ".")) }));

/** Each tile of coal on a plot, from its corner. */
const coalOn = (p: F.PlotInfo): (readonly [number, number])[] =>
  p.rows.flatMap((r, z) => r.split("").flatMap((c, x) => (c === "k" ? [[x, z] as const] : [])));
/** How far a tile is from the edge of its plot that faces the yard plot, by which a line would come in. */
function fromInnerEdge(p: F.PlotInfo, x: number, z: number): number {
  const edges = [
    p.row === 4 ? z : Infinity,
    p.row === -4 ? F.PLOT_H - 1 - z : Infinity,
    p.col === 4 ? x : Infinity,
    p.col === -4 ? F.PLOT_W - 1 - x : Infinity,
  ];
  return Math.min(...edges);
}

/** What the board of a yard at tier 9 owning every plot of a land may ask for, by name. */
function asks(land: F.Land): string[] {
  const yard = F.create({ seed: 4, tier: 9, land });
  yard.plots = land.plots.map((p) => p.plot);
  return F.askable(yard).map(F.itemName);
}

describe("coal on the fourth ring", () => {
  test("is 120 tiles on six plots of the fourth ring: 24 on each of the four open plots and 12 on two more", () => {
    expect(COAL.map((p) => [p.id, ring(p), count(p, "k")])).toEqual([
      ["downs", 4, 24],
      ["shingle", 4, 12],
      ["barrows", 4, 24],
      ["moor", 4, 24],
      ["shards", 4, 12],
      ["levels", 4, 24],
    ]);
    expect(F.PLOTS.reduce((n, p) => n + count(p, "k"), 0)).toBe(120);
  });

  test("has some on every side of the ring, and every plot of the ring is within 3 plots of one with coal", () => {
    expect([
      COAL.some((p) => p.row === 4),
      COAL.some((p) => p.col === -4),
      COAL.some((p) => p.row === -4),
      COAL.some((p) => p.col === 4),
    ]).toEqual([true, true, true, true]);
    const nearest = (p: F.PlotInfo): number =>
      Math.min(...COAL.map((c) => Math.max(Math.abs(c.col - p.col), Math.abs(c.row - p.row))));
    expect(Math.max(...FOURTH.map(nearest))).toBe(3);
  });

  test("leaves each of the four open plots 140 tiles of clear ground or more besides", () => {
    expect(OPEN.map((id) => [id, count(info(id), ".") >= 140])).toEqual(OPEN.map((id) => [id, true]));
  });

  test("was clear ground, and every other letter of every plot is as it was", () => {
    for (const [n, p] of F.PLOTS.entries()) {
      const was = BEFORE[n];
      expect([p.id, was?.rows.join("").length]).toEqual([p.id, F.PLOT_W * F.PLOT_H]);
      for (const [x, z] of coalOn(p)) expect([p.id, x, z, was?.rows[z]?.[x]]).toEqual([p.id, x, z, "."]);
      // Each other letter (deposits, the stream, fords, redwoods, the depot) is on the same tiles as before.
      for (const c of new Set(p.rows.join("")))
        if (c !== "k" && c !== ".") expect([p.id, c, count(p, c)]).toEqual([p.id, c, count(was ?? p, c)]);
    }
  });

  test("is laid as salvage is: every tile beside clear ground, none touching water, a redwood, the depot or another deposit, and 3 tiles or more from the edge a line comes in by", () => {
    for (const p of COAL)
      for (const [x, z] of coalOn(p)) {
        const round = [
          [x + 1, z],
          [x - 1, z],
          [x, z + 1],
          [x, z - 1],
        ].map(([a = 0, b = 0]) => p.rows[b]?.[a] ?? ".");
        expect([p.id, x, z, round.includes("."), round.every((c) => c === "." || c === "k")]).toEqual([
          p.id,
          x,
          z,
          true,
          true,
        ]);
        expect([p.id, x, z, fromInnerEdge(p, x, z) >= 3]).toEqual([p.id, x, z, true]);
      }
  });

  test("is coal to the land: the land is, array for array, the land with every k read as clear ground, but for coal in its deposits on exactly those tiles; Undo's stamp of it changes", () => {
    const was = F.landFrom(BEFORE);
    for (const key of ["water", "ford", "tree", "plot"] as const) expect([key, F.LAND[key]]).toEqual([key, was[key]]);
    expect([F.LAND.w, F.LAND.h, F.LAND.depot, F.LAND.origin, F.LAND.trees, F.LAND.touch]).toEqual([
      was.w,
      was.h,
      was.depot,
      was.origin,
      was.trees,
      was.touch,
    ]);
    // Every plot as it was: its id, name, price, ring, step, clearing and tiles.
    expect(F.LAND.plots).toEqual(was.plots);
    const tiles = COAL.flatMap((p) => {
      const plot = F.LAND.plots.find((q) => q.id === p.id);
      return coalOn(p).map(([x, z]) => ((plot?.y ?? 0) + z) * F.LAND.w + (plot?.x ?? 0) + x);
    });
    expect(tiles).toHaveLength(120);
    const differ = [...F.LAND.deposit.keys()].filter((i) => F.LAND.deposit[i] !== was.deposit[i]);
    expect(differ.toSorted((a, b) => a - b)).toEqual(tiles.toSorted((a, b) => a - b));
    for (const i of tiles) expect([i, F.LAND.deposit[i], was.deposit[i]]).toEqual([i, COAL_ITEM, F.NONE]);
    // A yard's Undo is kept with a stamp of the land it was taken on: it is let go once, as with any land changed.
    expect(stampOf(F.LAND)).not.toBe(stampOf(was));
  });

  test("is coal to every rule: a gatherer may stand there and gathers coal, pieces of one tile and of more stand on it, and the board asks for what it did until tier 9's goals want coal", () => {
    const y = F.create({ seed: 4, tier: 9 });
    y.plots = F.LAND.plots.map((p) => p.plot);
    const charger = F.kind("charger");
    for (const p of COAL) {
      const plot = F.LAND.plots.find((q) => q.id === p.id);
      if (!plot) throw new Error(`no plot ${p.id}`);
      const [x, z] = coalOn(p)[0] ?? [0, 0];
      const [cx, cz] = [plot.x + x, plot.y + z];
      expect([p.id, F.refusal(y, F.CRATE, cx, cz, Infinity), F.refusal(y, F.BELT, cx + 1, cz, Infinity)]).toEqual([
        p.id,
        null,
        null,
      ]);
      // A charger, two tiles by two, every tile of it on coal.
      const block = coalOn(p).find(([a, b]) => ["k", "k"].every((_, k) => p.rows[b + k]?.slice(a, a + 2) === "kk"));
      if (!block) throw new Error(`no two by two of coal on ${p.id}`);
      const [bx, bz] = [plot.x + block[0], plot.y + block[1]];
      expect([p.id, F.refusal(y, charger, bx, bz, Infinity)]).toEqual([p.id, null]);
      expect([p.id, F.refusal(y, F.GATHERER, cx, cz, Infinity)]).toEqual([p.id, null]);
    }
    // What a gatherer there gathers (`thefurnace.test.ts` gathers it): coal, at a gatherer's own pace, as stone and ore are.
    expect([F.ITEM_INFO[COAL_ITEM]?.step, F.ITEM_INFO[COAL_ITEM]?.gather, F.GATHER_WORK[COAL_ITEM]]).toEqual([
      0,
      undefined,
      F.GATHER_WORK[F.item("stone")],
    ]);
    const was = F.landFrom(BEFORE);
    expect(asks(F.LAND)).toEqual(asks(was));
    // What a yard could make gains coal, and only coal, where it owns coal.
    expect(
      F.makeableOn(F.LAND, y.open, y.plots).filter((k) => !F.makeableOn(was, y.open, y.plots).includes(k)),
    ).toEqual([COAL_ITEM]);
  });

  test("comes across into a land record stamped with the guild land out to the fourth ring: read back, each tile of it is coal at its offset", () => {
    // A record copies the land's deposits as things' numbers, so before tier 9 it held clear ground there.
    const at: readonly [number, number] = [20, 16];
    const record = F.landFromRecord(F.landText(sitedParts({ w: 200, h: 150, ring: 4, at })), "c".repeat(64));
    if (!record) throw new Error("the record does not read");
    const box = stampBox(4);
    const tiles = COAL.flatMap((p) => {
      const plot = F.LAND.plots.find((q) => q.id === p.id);
      return coalOn(p).map(([x, z]) => [(plot?.x ?? 0) + x - box.x, (plot?.y ?? 0) + z - box.y] as const);
    });
    expect(tiles).toHaveLength(120);
    const there = tiles.filter(([x, z]) => record.deposit[(at[1] + z) * record.w + at[0] + x] === COAL_ITEM);
    expect(there).toHaveLength(120);
    expect([...record.deposit].filter((d) => d === COAL_ITEM)).toHaveLength(120);
  });
});
