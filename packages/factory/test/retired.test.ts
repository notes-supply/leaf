/**
 * A yard kept before smog went (2026-12-12) still reads (`retired.ts`): its smog and a slowed piece's work past a whole
 * half-tick are let go, and it runs on as the same yard kept without them. Clean ground and Cleaner ground stay named
 * until the next command that pays the till in, which pays their folios into the ledger at the depot's price, once, and
 * never through the till: a yard is never kept with a till its reader refuses (`TILL_MOST`, which every Leaf reads up
 * to), and no Coin is lost. Every writer of the till goes through one place that holds it there (`earn`). Levels of Roots
 * give back the launches they spent, and the goals told of still count the goals they did.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { CoinChange } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { REASON } from "../src/reasons.ts";
import { roadbedYard } from "./roadbed.ts";
import { give } from "./yards.ts";

type Rec = Record<string, unknown>;
const record = (y: F.Yard): Rec => JSON.parse(F.encode(y));
const read = (rec: Rec, land: F.Land): F.Yard => {
  const y = F.decode(JSON.stringify(rec), land);
  if (!y) throw new Error("the kept yard does not read");
  return y;
};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** The Coins a collect moves, by why. */
function collected(y: F.Yard): Record<string, number> {
  const c = F.FACTORY.command({ tick: y.tick, do: "collect" });
  const done = c && F.play(y, c);
  if (!done || "refused" in done) throw new Error("collect was refused");
  const coins: readonly CoinChange[] = done.coins ?? [];
  return Object.fromEntries(coins.map((m) => [m.reason, m.amount]));
}
/** A tier 8 yard kept with both pieces of research gone with smog done, between goals told of, and `till` in it. */
function withBoth(till: number): { y: F.Yard; rec: Rec } {
  const y = F.create({ seed: 3, tier: 8 });
  const rec = record(y);
  const done = list(rec.done);
  const kept = {
    ...rec,
    till,
    done: [...done.slice(0, 5), "cleanground", ...done.slice(5), "cleanerground"],
    told: Number(rec.told) + 1,
  };
  return { y, rec: kept };
}

describe("a yard kept with smog", () => {
  test("reads, lets the smog go, and runs on as the same yard kept without it", () => {
    const y = roadbedYard();
    const plain = record(y);
    const smoggy = { ...plain, smog: { [y.land.plots[0]?.id ?? ""]: [2400, 37], meadow: [1100, 0] } };
    const [a, b] = [read(smoggy, y.land), read(plain, y.land)];
    expect(F.check(a)).toBe(F.check(b));
    for (let k = 0; k < 3000; k++) [a, b].forEach((z) => F.step(z));
    expect([F.check(a), F.encode(a)]).toEqual([F.check(b), F.encode(b)]);
    expect("smog" in record(a)).toBe(false);
  });
});

describe("the research gone with smog", () => {
  test("done, is no goal, is still named in the save, and the next pay-in pays its folios as Coins, once", () => {
    const { y, rec } = withBoth(0);
    const back = read(rec, y.land);
    expect([back.done, back.told, back.till]).toEqual([y.done, y.told, 0]);
    expect(list(record(back).done).filter((id) => String(id).startsWith("clean"))).toEqual([
      "cleanground",
      "cleanerground",
    ]);
    // 40,000 Spark, 8,000 Brass and 30,000 Star folios: 85,760 and 350,000 Coins.
    expect(collected(back)).toEqual({ [REASON.back]: 435_760 });
    expect(collected(back)).toEqual({});
    expect(list(record(back).done).some((id) => String(id).startsWith("clean"))).toBe(false);
  });

  test("given folios and not done, pays what it was given, rounded up to a whole Coin, and leaves the line as it was", () => {
    const y = F.create({ seed: 3, tier: 7 });
    const back = read(
      { ...record(y), line: ["cleanground"], got: { cleanground: { spark: 1234, brass: 56 } } },
      y.land,
    );
    expect(back.line).toEqual(y.line);
    // 1,234 Spark folios at 4 Coins and 56 Brass at 0.72: 4,976.32.
    expect(collected(back)).toEqual({ [REASON.back]: 4977 });
  });

  test.each([
    ["the most a till holds, less a thousandth", F.TILL_MOST - 1],
    ["the most a till holds", F.TILL_MOST],
    ["999,600,000 Coins", 999_600_000 * F.MILLI],
  ])("with %s in the till, reads, is kept with a till a reader reads, and pays all of both", (_, till) => {
    const { y, rec } = withBoth(till);
    const back = read(rec, y.land);
    expect(back.till).toBe(till);
    expect(F.decode(F.encode(back), y.land)?.till).toBe(till);
    expect(collected(back)).toEqual({ [REASON.till]: Math.floor(till / F.MILLI), [REASON.back]: 435_760 });
    expect(F.decode(F.encode(back), y.land)).not.toBeNull();
  });
});

describe("Undo after the pay-in that paid the research back", () => {
  test("gives back that command's own price, and never takes the payback back", () => {
    const { y, rec } = withBoth(0);
    const back = read(rec, y.land);
    const [x0, z0] = F.LAND.origin;
    const built = give(back, { id: "p1", do: "build", kind: "pylon", x: x0 + 10, y: z0 + 10, dir: 0 });
    if (!built || "refused" in built) throw new Error("the pylon was refused");
    const bought = Object.fromEntries((built.coins ?? []).map((m) => [m.reason, m.amount]));
    expect(bought).toEqual({ [REASON.back]: 435_760, [REASON.build]: -6 });
    const undone = give(back, { id: "u1", do: "undo", entry: "p1" });
    if (!undone || "refused" in undone) throw new Error("Undo was refused");
    // Only the pylon's 6 Coins come back; the 435,760 stay in the ledger.
    expect((undone.coins ?? []).map((m) => [m.reason, m.amount])).toEqual([[REASON.undo, 6]]);
  });
});

describe("the till", () => {
  test("at the most it holds takes no more, and the yard reads back", () => {
    const y = F.create({ seed: 3, tier: 4 });
    F.earn(y, F.TILL_MOST);
    F.deliver(y, F.item("plank"), 1000);
    expect([y.till, F.decode(F.encode(y), y.land)?.till]).toEqual([F.TILL_MOST, F.TILL_MOST]);
  });

  test("grows in one place: no other rule of the Works writes to it", () => {
    const src = join(import.meta.dir, "..", "src");
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
    const writes = files.flatMap((f) =>
      f === "yard.ts" ? [] : readFileSync(join(src, f), "utf8").match(/\.till\s*[-+*/]?=[^=>]/g) ? [f] : [],
    );
    expect(writes).toEqual([]);
  });
});

describe("Roots", () => {
  test("its levels give back the heavy launches they spent, and the yard reads with its other levels as kept", () => {
    const y = F.create({ seed: 3, tier: 10 });
    const launches = { ever: { any: 40, heavy: 12 }, spent: { any: 3, heavy: 10 }, levels: { crates: 2, roots: 4 } };
    const back = read({ ...record(y), launches }, y.land);
    // Levels 1 to 4 of Roots spent 1 + 2 + 3 + 4 heavy launches.
    expect([[...back.launches.ever], [...back.launches.spent], [...back.launches.levels]]).toEqual([
      [40, 0, 0, 0, 12],
      [3, 0, 0, 0, 0],
      [0, 0, 0, 2, 0],
    ]);
    expect(record(back).launches).toEqual({ ever: { any: 40, heavy: 12 }, spent: { any: 3 }, levels: { crates: 2 } });
  });
});
