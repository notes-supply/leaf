/**
 * A yard kept by the Leaf before tier 9's groundwork (`before-tier9.json`, written once by that Leaf's
 * rules): past its first launch, so at tier 9; The sky road in hand with 4,321 dishes given, when it
 * asked for 8 heavy rockets no pad launches; a board hung when the order tables stopped at tier 8, the
 * first order half filled; and The Downs owned, with a crate, belts and a bench on tiles of the ground
 * now kept for tier 9's coal. It reads, with the check it was kept with; The sky road keeps its dishes,
 * asks for rockets now and is finished by them; every order hanging stays as it was hung, and a fresh
 * one is drawn at tier 9's size and pay, larger than tier 8's; and its pieces stand where they stood on
 * what is coal now, nothing paid back.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { must } from "./yards.ts";

interface Kept {
  readonly text: string;
  readonly read: {
    readonly check: number;
    readonly tier: number;
    readonly hand: string;
    readonly got: Readonly<Record<string, number>>;
    readonly plots: string[];
    readonly board: readonly {
      id: number;
      want: Record<string, number>;
      filled: Record<string, number>;
      pay: number;
    }[];
    readonly downs: string[];
    readonly launches: number[];
    readonly version: number;
  };
}
const BEFORE: Kept = await Bun.file(`${import.meta.dir}/before-tier9.json`).json();
const SKYROAD = F.goal("skyroad");
const DISH = F.item("dish");
const ROCKET = F.item("rocket");
const HEAVY = F.item("heavyrocket");

/** The yard, read as this Leaf reads it. */
function read(): F.Yard {
  const y = F.decode(BEFORE.text);
  if (!y) throw new Error("the yard kept before does not read");
  return y;
}
/** Counts by name, those above 0. */
const named = (c: F.Counts): Record<string, number> =>
  Object.fromEntries(F.ALL_ITEMS.filter((k) => (c[k] ?? 0) > 0).map((k) => [F.itemName(k), c[k] ?? 0]));
/** The board as the kept yard's `read` writes it down. */
const boardOf = (y: F.Yard): Kept["read"]["board"] =>
  y.board.map((o) => ({ id: o.id, want: named(o.want), filled: named(o.filled), pay: o.pay }));
/** The mean of some pays. */
const mean = (pays: readonly number[]): number => pays.reduce((a, b) => a + b, 0) / pays.length;
/** Every piece on The Downs, from its corner. */
function onDowns(y: F.Yard): string[] {
  const p = y.land.plots[F.plotOn(y.land, "downs")];
  if (!p) throw new Error("no Downs");
  return F.piecesAt(y, [...y.kind.keys()])
    .filter((q) => q.x >= p.x && q.x < p.x + p.w && q.y >= p.y && q.y < p.y + p.h)
    .map((q) => `${F.kindName(q.kind)} ${q.x - p.x},${q.y - p.y} ${q.dir}`);
}

describe("a yard kept before tier 9's groundwork, past its first launch", () => {
  test("reads, at tier 9, with every plot, piece and launch it was kept with, and the check it reads with since Clean ground and Cleaner ground went", () => {
    const y = read();
    expect(F.keptLater(BEFORE.text)).toBe(false);
    expect([BEFORE.read.version, y.open.tier, F.GOALS[y.hand]?.id]).toEqual([12, 9, "skyroad"]);
    expect([BEFORE.read.tier, BEFORE.read.hand]).toEqual([9, "skyroad"]);
    expect(y.plots.map((p) => F.plotName(F.LAND, p))).toEqual(BEFORE.read.plots);
    expect([...y.launches.ever]).toEqual(BEFORE.read.launches);
    expect(F.check({ ...y, history: [] })).toBe(BEFORE.read.check);
    // Kept again and read back, the same yard.
    const again = F.decode(F.encode(y));
    expect(again && F.encode(again)).toBe(F.encode(y));
  });

  test("its pieces on The Downs stand on what is coal now as they stood, and nothing was paid back for them", () => {
    // Only Clean ground and Cleaner ground, gone with smog (2026-12-12), are paid back: their folios, 435,760 Coins.
    const y = read();
    expect(onDowns(y)).toEqual(BEFORE.read.downs);
    expect(BEFORE.read.downs).toHaveLength(8);
    const rows = F.PLOTS.find((p) => p.id === "downs")?.rows ?? [];
    for (const piece of BEFORE.read.downs) {
      const [x = 0, z = 0] = (piece.split(" ")[1] ?? "").split(",").map(Number);
      expect([piece, rows[z]?.[x]]).toEqual([piece, "k"]);
    }
    expect(y.till - JSON.parse(BEFORE.text).till).toBe(435_760 * F.MILLI);
  });

  test("a gatherer may not stand where one of its pieces stands on the coal; moved, the tile is coal, and a gatherer may stand there", () => {
    const y = read();
    const p = y.land.plots[F.plotOn(y.land, "downs")];
    if (!p) throw new Error("no Downs");
    const belt = BEFORE.read.downs.find((d) => d.startsWith("belt "));
    const [x = 0, z = 0] = (belt?.split(" ")[1] ?? "").split(",").map(Number);
    const [bx, bz] = [p.x + x, p.y + z];
    expect([y.land.deposit[F.at(y, bx, bz)], F.refusal(y, F.GATHERER, bx, bz, Infinity)]).toEqual([
      F.item("coal"),
      "Something is here already",
    ]);
    must(y, { do: "remove", x: bx, y: bz });
    expect(F.refusal(y, F.GATHERER, bx, bz, Infinity)).toBeNull();
  });

  test("The sky road keeps its 4,321 dishes and now asks for 18 rockets, which a pad launches; it never had a heavy rocket", () => {
    const y = read();
    expect(BEFORE.read.got).toEqual({ dish: 4321 });
    expect(named(y.got[SKYROAD] ?? F.counts())).toEqual({ dish: 4321 });
    expect(named(F.GOALS[SKYROAD]?.want ?? F.counts())).toEqual({ dish: 10_000, rocket: 18 });
    expect([F.GOALS[SKYROAD]?.want[HEAVY] ?? 0, F.GOALS[SKYROAD]?.pay]).toEqual([0, 6_000_000]);
    expect(F.rocketSet(F.item("rocket"))?.withPad).toBe(true);
  });

  test("The sky road is finished by its 18 rockets and the dishes it still wants, and pays 6,000,000 Coins once", () => {
    const y = read();
    const paid = y.paid;
    for (let k = 0; k < 17; k++) F.deliver(y, ROCKET, 1);
    F.deliver(y, DISH, 10_000 - 4321);
    expect(y.done.includes(SKYROAD)).toBe(false);
    F.deliver(y, ROCKET, 1);
    expect(y.done.includes(SKYROAD)).toBe(true);
    F.deliver(y, ROCKET, 1);
    expect([(y.paid - paid) / F.MILLI, y.news.filter((n) => n.kind === "done" && n.goal === "skyroad").length]).toEqual(
      [6_000_000, 1],
    );
  });

  test("every order hanging stays as it was hung, an hour on too; a fresh one is drawn as tier 9 draws it, larger than tier 8's", () => {
    const y = read();
    expect(boardOf(y)).toEqual(BEFORE.read.board);
    for (let k = 0; k < 36_000; k += 600) {
      for (let t = 0; t < 600; t++) F.step(y);
      expect(boardOf(y).map((o) => [o.id, o.want, o.pay])).toEqual(BEFORE.read.board.map((o) => [o.id, o.want, o.pay]));
    }
    // A board set back to tier 8 takes none of them down, and draws tier 8's orders: smaller than tier 9's own.
    const seed = y.seed ?? 0;
    const back = read();
    for (let t = 0; t < 36_000; t++) F.step(back);
    expect(F.setBoardBack(back, 1)).toBe(true);
    expect(boardOf(back)).toEqual(boardOf(y));
    const own = Array.from({ length: 40 }, () => F.fresh(y, seed));
    const then = Array.from({ length: 40 }, () => F.fresh(back, seed));
    expect(mean(own.map((o) => o.pay))).toBeGreaterThan(1.5 * mean(then.map((o) => o.pay)));
    // Sized 125,000 ticks of work where those hanging were sized 33,000: well over twice the pay.
    expect(mean(own.map((o) => o.pay))).toBeGreaterThan(2 * mean(BEFORE.read.board.map((o) => o.pay)));
  });
});
