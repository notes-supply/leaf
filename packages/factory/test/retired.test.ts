/**
 * A yard kept before smog went (2026-12-12) still reads (`retired.ts`): its smog and a slowed piece's
 * work past a whole half-tick are let go, and runs on as the same yard kept without them; Clean ground
 * and Cleaner ground pay the folios paid for them into the till at the depot's price; levels of Roots
 * give back the launches they spent; and the goals told of still count the goals they did.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { roadbedYard } from "./roadbed.ts";

type Rec = Record<string, unknown>;
const record = (y: F.Yard): Rec => JSON.parse(F.encode(y));
const read = (rec: Rec, land: F.Land): F.Yard => {
  const y = F.decode(JSON.stringify(rec), land);
  if (!y) throw new Error("the kept yard does not read");
  return y;
};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** What the depot pays for so many of each thing, in thousandths of a Coin, at a tier. */
const worth = (tier: number, paid: Readonly<Record<string, number>>): number =>
  Object.entries(paid).reduce((s, [name, n]) => s + n * F.arrivalOf(F.itemNamed(name) ?? F.NONE, tier), 0);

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

describe("the research and the track gone with smog", () => {
  test("done, pay their folios into the till at the depot's price, are let go, and the goals told of still count", () => {
    const y = F.create({ seed: 3, tier: 8 });
    const rec = record(y);
    const done = list(rec.done);
    // Done between the goals already told of, as they were.
    const kept = { ...rec, done: [...done.slice(0, 5), "cleanground", ...done.slice(5), "cleanerground"] };
    const back = read({ ...kept, told: Number(rec.told) + 1 }, y.land);
    const paid = { spark: 40_000, brass: 8_000, star: 30_000 };
    expect([back.done, back.told, back.till - y.till]).toEqual([y.done, y.told, worth(8, paid)]);
    // Stored again, it names neither and pays nothing more.
    const again = read(record(back), y.land);
    expect([again.till, again.done]).toEqual([back.till, back.done]);
  });

  test("given folios and not done, or in the line, pays what it was given and leaves the line as it was", () => {
    const y = F.create({ seed: 3, tier: 7 });
    const rec = record(y);
    const back = read({ ...rec, line: ["cleanground"], got: { cleanground: { spark: 1234, brass: 56 } } }, y.land);
    expect([back.line, back.till - y.till]).toEqual([y.line, worth(7, { spark: 1234, brass: 56 })]);
  });

  test("Roots' levels give back the heavy launches they spent, and the yard reads with its other levels as kept", () => {
    const y = F.create({ seed: 3, tier: 10 });
    const launches = { ever: { any: 40, heavy: 12 }, spent: { any: 3, heavy: 10 }, levels: { crates: 2, roots: 4 } };
    const back = read({ ...record(y), launches }, y.land);
    // Levels 1 to 4 of Roots spent 1 + 2 + 3 + 4 heavy launches.
    expect([[...back.launches.ever], [...back.launches.spent], [...back.launches.levels]]).toEqual([
      [40, 0, 0, 0, 12],
      [3, 0, 0, 0, 0],
      [0, 0, 0, 2],
    ]);
    expect(record(back).launches).toEqual({ ever: { any: 40, heavy: 12 }, spent: { any: 3 }, levels: { crates: 2 } });
  });
});
