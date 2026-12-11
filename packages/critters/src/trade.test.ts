import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { xpAt } from "./grow.ts";
import { NUMBERS } from "./numbers.ts";
import type { Bag, Critter, State } from "./shapes.ts";
import { ctxAt, GAME, MINUTE, T0 } from "./testkit.ts";
import {
  identityOf,
  type Offer,
  type Party,
  type Thing,
  type Traded,
  traded,
  type TradeRefusal,
  type TradeWhy,
} from "./trade.ts";

const critter = (by: string, n: number, species = "fern"): Critter => ({
  n,
  species,
  moonlit: false,
  xp: xpAt(5),
  met: { at: T0, place: "start", by, n },
});

/** A player who caught critters numbered 1 to `count` themselves, the first in the party, with a bag. */
function holder(by: string, count: number, bag: Partial<Bag> = {}, species = "fern"): State {
  const hollow = Array.from({ length: count }, (_, i) => critter(by, i + 1, species));
  const fresh = GAME.create(ctxAt(T0));
  return {
    ...fresh,
    hollow,
    party: [1],
    seen: [species],
    caught: [species],
    next: count + 1,
    bag: { ...fresh.bag, ...bag },
  };
}

const one = (n: number): Thing => ({ kind: "critter", n });
const some = (item: "glass" | "amber" | "sap" | "honey", count: number): Thing => ({ kind: "item", item, count });
const done = (maker: State, taker: State, offer: Offer): Traded => {
  const answer = traded(maker, taker, offer);
  if ("refused" in answer) throw new Error(`refused: ${answer.refused} by ${answer.by}`);
  return answer;
};
const refusal = (maker: State, taker: State, offer: Offer): TradeRefusal | "done" => {
  const answer = traded(maker, taker, offer);
  return "refused" in answer ? answer : "done";
};

describe("a trade", () => {
  test("moves critters and items both ways, each critter taking its new holder's next number", () => {
    const moss = holder("moss", 3, { honey: 4 });
    const fern = holder("fern", 2, { glass: 1 }, "puff");
    const { maker, taker, moved } = done(moss, fern, {
      gives: [one(2), some("honey", 3)],
      takes: [one(1), some("glass", 1)],
    });
    expect(maker.hollow.map((c) => [c.n, c.species, identityOf(c)])).toEqual([
      [1, "fern", { by: "moss", n: 1 }],
      [3, "fern", { by: "moss", n: 3 }],
      [4, "puff", { by: "fern", n: 1 }],
    ]);
    expect(taker.hollow.map((c) => [c.n, c.species, identityOf(c)])).toEqual([
      [2, "puff", { by: "fern", n: 2 }],
      [3, "fern", { by: "moss", n: 2 }],
    ]);
    expect([maker.next, taker.next]).toEqual([5, 4]);
    expect([maker.bag.honey, maker.bag.glass, taker.bag.honey, taker.bag.glass]).toEqual([1, 1, fern.bag.honey + 3, 0]);
    expect(moved.map((m) => (m.kind === "critter" ? [m.from, m.critter.n, m.now] : [m.from, m.item, m.count]))).toEqual(
      [
        ["maker", 2, 3],
        ["maker", "honey", 3],
        ["taker", 1, 4],
        ["taker", "glass", 1],
      ],
    );
  });

  test("a gift takes nothing back", () => {
    const { maker, taker } = done(holder("moss", 2, { amber: 2 }), holder("fern", 1), {
      gives: [one(2), some("amber", 2)],
      takes: [],
    });
    expect(maker.hollow.map((c) => c.n)).toEqual([1]);
    expect(maker.bag.amber).toBe(0);
    expect(taker.hollow.map((c) => identityOf(c))).toEqual([
      { by: "fern", n: 1 },
      { by: "moss", n: 2 },
    ]);
    expect(taker.bag.amber).toBe(2);
  });

  test("a critter got keeps its species, colouring, xp and who caught it, and loses its nickname", () => {
    const named = { ...critter("moss", 2, "digger"), moonlit: true, xp: xpAt(30), name: "Old Spade" };
    const moss = { ...holder("moss", 1), hollow: [critter("moss", 1), named] };
    const { taker } = done(moss, holder("fern", 1), { gives: [one(2)], takes: [] });
    const got = taker.hollow.find((c) => c.n === 2);
    expect(got).toEqual({ n: 2, species: "digger", moonlit: true, xp: xpAt(30), met: named.met });
    expect(GAME.view(taker, ctxAt(T0)).hollow.find((c) => c.n === 2)?.name).toBeUndefined();
  });

  test("a critter got fills its new holder's dex", () => {
    const { taker } = done(holder("moss", 2, {}, "digger"), holder("fern", 1, {}, "fern"), {
      gives: [one(2)],
      takes: [],
    });
    expect(taker.seen).toEqual(["fern", "digger"]);
    expect(taker.caught).toEqual(["fern", "digger"]);
  });

  test("a critter given from the party at home leaves the party", () => {
    const moss = { ...holder("moss", 3), party: [1, 2, 3] };
    const { maker } = done(moss, holder("fern", 1), { gives: [one(2)], takes: [] });
    expect(maker.party).toEqual([1, 3]);
  });

  test("a critter on a walk cannot be given, nor one at home while the walk is out taken back", () => {
    const moss = { ...holder("moss", 2), party: [1] };
    const out = GAME.apply(moss, { do: "walk", place: "guild-lanes", minutes: 60, sap: 0 }, ctxAt(T0));
    if ("refused" in out) throw new Error(out.refused);
    expect(refusal(out.state, holder("fern", 1), { gives: [one(1)], takes: [] })).toEqual({
      refused: "walking",
      by: "maker",
    });
    expect(refusal(out.state, holder("fern", 1), { gives: [one(2)], takes: [] })).toBe("done");
    const home = GAME.advance(out.state, ctxAt(T0 + 61 * MINUTE));
    expect(refusal(home, holder("fern", 1), { gives: [one(1)], takes: [] })).toBe("done");
  });

  test("nobody is left with no critter, though one may swap their only critter for another", () => {
    expect(refusal(holder("moss", 1), holder("fern", 1), { gives: [one(1)], takes: [] })).toEqual({
      refused: "last_critter",
      by: "maker",
    });
    expect(refusal(holder("moss", 2), holder("fern", 1), { gives: [], takes: [one(1)] })).toEqual({
      refused: "last_critter",
      by: "taker",
    });
    const { maker, taker } = done(holder("moss", 1), holder("fern", 1), { gives: [one(1)], takes: [one(1)] });
    expect([maker.hollow.map(identityOf), taker.hollow.map(identityOf)]).toEqual([
      [{ by: "fern", n: 1 }],
      [{ by: "moss", n: 1 }],
    ]);
  });

  test("is refused, saying whose holding stops it, when either side does not hold what it names", () => {
    const moss = holder("moss", 2, { honey: 2 });
    const fern = holder("fern", 2, { sap: 1 });
    const full = { ...fern, hollow: Array.from({ length: NUMBERS.hollow }, (_, i) => critter("fern", i + 1)) };
    const brimming = { ...fern, bag: { ...fern.bag, honey: NUMBERS.bag - 1 } };
    const cases: [State, State, Offer, TradeWhy, Party][] = [
      [moss, fern, { gives: [one(9)], takes: [] }, "no_such_critter", "maker"],
      [moss, fern, { gives: [], takes: [one(9)] }, "no_such_critter", "taker"],
      [moss, fern, { gives: [some("honey", 3)], takes: [] }, "not_enough", "maker"],
      [moss, fern, { gives: [], takes: [some("sap", 2)] }, "not_enough", "taker"],
      [moss, full, { gives: [one(2)], takes: [] }, "hollow_full", "taker"],
      [moss, brimming, { gives: [some("honey", 2)], takes: [] }, "bag_full", "taker"],
      [GAME.create(ctxAt(T0)), fern, { gives: [], takes: [one(1)] }, "not_started", "maker"],
      [moss, GAME.create(ctxAt(T0)), { gives: [some("honey", 1)], takes: [] }, "not_started", "taker"],
      [moss, fern, { gives: [], takes: [] }, "empty", "maker"],
      [moss, fern, { gives: [one(1), one(1)], takes: [] }, "twice", "maker"],
      [moss, fern, { gives: [some("honey", 1)], takes: [some("honey", 1)] }, "twice", "maker"],
    ];
    for (const [maker, taker, offer, why, by] of cases)
      expect([offer, refusal(maker, taker, offer)]).toEqual([offer, { refused: why, by }]);
    expect(refusal(moss, full, { gives: [one(2)], takes: [one(1)] })).toBe("done");
  });

  test("changes nothing it is handed, and changes no item it does not name", () => {
    const moss = holder("moss", 2, { honey: 2, glass: 3 });
    const fern = holder("fern", 2, { sap: 1 });
    const before = JSON.stringify([moss, fern]);
    const { maker, taker } = done(moss, fern, { gives: [some("honey", 1)], takes: [one(2)] });
    expect(JSON.stringify([moss, fern])).toBe(before);
    expect({ ...maker.bag, honey: 0 }).toEqual({ ...moss.bag, honey: 0 });
    expect(taker.bag).toEqual({ ...fern.bag, honey: fern.bag.honey + 1 });
    expect([maker.bag.clay, taker.bag.clay]).toEqual([moss.bag.clay, fern.bag.clay]);
  });
});

describe("what trades", () => {
  test("its rules import nothing but core's types and the game's own shapes, numbers and words", () => {
    const text = readFileSync(join(import.meta.dir, "trade.ts"), "utf8");
    const from = new Set([...text.matchAll(/from\s+"([^"]+)"/g)].map(([, path]) => path));
    expect([...from].toSorted((x = "", y = "") => x.localeCompare(y))).toEqual([
      "./numbers.ts",
      "./shapes.ts",
      "./words.ts",
      "@sequoia-leaf/core",
    ]);
    expect(text).toMatch(/import type \{ PairRefused \} from "@sequoia-leaf\/core"/);
  });
});
