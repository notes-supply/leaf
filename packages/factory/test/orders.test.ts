/**
 * Standing orders: sized by the tier reached; counting only from 50 ticks after they are hung, until
 * when the depot gives them nothing, the check leaves them out, they hold nothing and cannot be handed
 * over; a fresh one hung at the end of the board; and what the answer to a batch carries.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { forget } from "./goals.ts";
import { give, must, walked } from "./yards.ts";

/** Fills an order by hand. */
const fill = (o: F.Standing): void => {
  for (const n of F.ALL_ITEMS) o.filled[n] = o.want[n] ?? 0;
};
/** A kept order with another id. */
const withId = (o: unknown, id: number): unknown => (typeof o === "object" ? { ...o, id } : o);
/** The work in an order: every tick a gatherer and machine at grade 1 spends on what it wants. */
const work = (o: F.Standing): number => F.ALL_ITEMS.reduce((sum, n) => sum + (o.want[n] ?? 0) * F.workOf(n), 0);

describe("the size of a standing order", () => {
  test("is 6,000 ticks of work and 3,000 more for each tier open beyond the first, shared out as today", () => {
    for (const tier of [1, 2, 3, 4]) {
      const y = F.create({ seed: 7, tier });
      const budget = 6000 + 3000 * y.open.tier;
      // Orders for one thing machines make: within a fifth of the budget, and rounding.
      const single = Array.from({ length: 60 }, () => F.fresh(y, 7)).filter((o) => {
        const asked = F.ALL_ITEMS.filter((n) => (o.want[n] ?? 0) > 0);
        const step = F.ITEM_INFO[asked[0] ?? 0]?.step ?? 0;
        return asked.length === 1 && step > 0 && step < 4;
      });
      expect(single.length).toBeGreaterThan(10);
      for (const o of single) {
        expect(work(o)).toBeGreaterThan(budget * 0.75);
        expect(work(o)).toBeLessThan(budget * 1.25);
      }
    }
  });
});

/** The mean pay of some orders. */
const meanOf = (o: readonly F.Standing[]): number => o.reduce((n, x) => n + x.pay, 0) / o.length;

describe("a tier past the end of the order tables", () => {
  test("is sized and paid as the last by one rule, in both tables: tier 10, a yard past the foundry, has its own, and any tier after it reads it", () => {
    expect([F.ORDER_BUDGET.length, F.ORDER_PAY.length]).toEqual([11, 11]);
    // Tier 9, a yard past its first launch, and tier 10, past the foundry, each have their own: larger orders, at a higher rate, than the tier before.
    expect([F.ORDER_BUDGET[9], F.ORDER_PAY[9], F.ORDER_BUDGET[10], F.ORDER_PAY[10]]).toEqual([
      125_000, 64, 160_000, 78,
    ]);
    for (const table of [F.ORDER_BUDGET, F.ORDER_PAY]) {
      expect(table[10] ?? 0).toBeGreaterThan(table[9] ?? 0);
      expect(table[9] ?? 0).toBeGreaterThan(table[8] ?? 0);
      expect(table.map((_, t) => F.byTier(table, t))).toEqual([...table]);
      expect([11, 12, 40].map((t) => F.byTier(table, t))).toEqual(Array(3).fill(table.at(-1)));
      expect(F.byTier(table, -1)).toBe(table[0]);
    }
    expect([F.byTier(F.ORDER_BUDGET, 11), F.byTier(F.ORDER_PAY, 11)]).toEqual([160_000, 78]);
    // No tier is ever sized smaller than the one before it, past the tables' end too.
    for (let t = 1; t <= 12; t++)
      expect(F.byTier(F.ORDER_BUDGET, t)).toBeGreaterThanOrEqual(F.byTier(F.ORDER_BUDGET, t - 1));
  });

  test("a yard past its first launch draws larger orders than a tier 8 yard with the same seed and plots; a yard past the foundry, of the same things, tier 10's size at tier 10's rate", () => {
    for (const seed of [7, 13]) {
      const launched = F.create({ seed, tier: 9 });
      launched.plots = walked(F.LAND).map((p) => p.plot);
      // The same yard before the first launch: every goal of tier 8 done but its commission, so tier 8.
      const before = forget(structuredClone(launched), new Set([F.goal("launch")]));
      expect([launched.open.tier, before.open.tier, launched.serial]).toEqual([9, 8, before.serial]);
      const draw = (y: F.Yard): F.Standing[] => Array.from({ length: 120 }, () => F.fresh(y, seed));
      expect(meanOf(draw(launched))).toBeGreaterThan(1.8 * meanOf(draw(before)));
      // Past the foundry, at tier 10: the same yard as at tier 9, all of tier 9 done but the foundry,
      // asks for the same things, as many as 160,000 ticks of work to 125,000 hold, at 78 to 64: about
      // 1.56 times the pay. (Tier 9's at its opening asks for tier 8's things: tier 10's against that
      // is about 1.8 times, `from tier 4 ...` below.)
      const founded = F.create({ seed, tier: 10 });
      founded.plots = launched.plots;
      const nine = forget(structuredClone(founded), new Set([F.goal("foundry")]));
      expect([founded.open.tier, nine.open.tier]).toEqual([10, 9]);
      const ratio = meanOf(draw(founded)) / meanOf(draw(nine));
      expect([seed, Math.abs(ratio - (160 * 78) / (125 * 64)) < 0.05]).toEqual([seed, true]);
    }
  });

  test("tier 10 is the last: a yard with every goal of it done is at tier 10, and draws tier 10's orders, of its steel hulls too", () => {
    const all = F.create({ seed: 7, tier: 11 });
    all.plots = walked(F.LAND).map((p) => p.plot);
    const ten = F.create({ seed: 7, tier: 10 });
    ten.plots = all.plots;
    expect([all.open.tier, F.TIERS.length, F.itemTier(F.item("steelhull"))]).toEqual([10, 11, 10]);
    // At its opening the board asks for no steel hull yet: the lessons that give it its reason are to come.
    expect([askedAny(ten).has("steelhull"), askedAny(all).has("steelhull")]).toEqual([false, true]);
  });

  test("the board set back from tier 10 draws tier 9, as from any tier the one before, and never as the yard's own", () => {
    for (let tier = 1; tier <= 11; tier++) {
      const y = F.create({ seed: 7, tier });
      y.plots = walked(F.LAND).map((p) => p.plot);
      expect([tier, F.drawsAsOwn(y, 0), F.drawsAsOwn(y, 1)]).toEqual([tier, true, false]);
    }
    const y = F.create({ seed: 7, tier: 10 });
    must(y, { do: "boardBack", back: 1 });
    expect([y.boardBack, F.boardTier(y), F.takenDownBy(y, 1)]).toEqual([1, 9, []]);
    // Set back with every goal of tier 10 done, an order asking for steel hulls is taken down.
    const all = F.create({ seed: 7, tier: 11 });
    all.plots = walked(F.LAND).map((p) => p.plot);
    for (const o of all.board) asking(o, "steelhull", false);
    expect(F.takenDownBy(all, 1).length).toBe(all.board.length);
  });
});

/** Everything 200 fresh orders on a yard ask for, by name. */
const askedAny = (y: F.Yard): Set<string> =>
  new Set(
    Array.from({ length: 200 }, () => F.fresh(y, 13)).flatMap((o) =>
      F.ALL_ITEMS.filter((k) => (o.want[k] ?? 0) > 0).map(F.itemName),
    ),
  );

/** What each of many fresh orders on a yard wants, by name. */
const asked = (y: F.Yard, n = 120): string[][] =>
  Array.from({ length: n }, () => {
    const o = F.fresh(y, 11);
    return F.ALL_ITEMS.filter((k) => (o.want[k] ?? 0) > 0).map((k) => F.itemName(k));
  });

describe("what the board asks for", () => {
  const raw: readonly string[] = F.RAW;
  /** Whether an order asks only for things straight off the ground. */
  const ground = (o: F.Standing): boolean =>
    F.ALL_ITEMS.every((k) => (o.want[k] ?? 0) === 0 || raw.includes(F.itemName(k)));

  test("from tier 2, never a thing straight off the ground, first or second; tiers 0 and 1 may ask for one", () => {
    const early = asked(F.create({ seed: 7, tier: 1 })).flat();
    expect(early.some((k) => raw.includes(k))).toBe(true);
    for (const tier of [2, 3, 4]) {
      const late = asked(F.create({ seed: 7, tier }));
      expect(late.some((o) => o.length === 2)).toBe(true);
      expect(late.flat().filter((k) => raw.includes(k))).toEqual([]);
    }
  });

  test("with nothing but things off the ground to ask for, it asks for those, as it always has", () => {
    const y = F.create({ seed: 7, tier: 2 });
    // No machine may be built: the yard can make nothing, only gather.
    const machines = new Set<number>([F.MILL, F.BENCH, F.WORKSHOP]);
    y.open = { ...y.open, kinds: y.open.kinds.map((g, k) => (machines.has(k) ? 0 : g)) };
    expect(asked(y, 20).every((o) => o.length > 0 && o.every((k) => raw.includes(k)))).toBe(true);
  });

  test("from tier 2, an order hung before that asks only for things off the ground is taken down for a fresh one, unless it is filled", () => {
    const y = F.create({ seed: 7, tier: 3 });
    const resin = F.item("resin");
    const hung = (filled: boolean): F.Standing => {
      const o = F.fresh(y, 7);
      for (const k of F.ALL_ITEMS) o.want[k] = 0;
      o.want[resin] = 470;
      o.filled[resin] = filled ? 470 : 3;
      return o;
    };
    expect(y.board.length).toBeGreaterThan(2);
    const kept = y.board.slice(0, -2);
    y.board = [...kept, hung(false), hung(true)];
    const filled = y.board.at(-1);
    F.fillBoard(y);
    expect(y.board.length).toBe(kept.length + 2);
    expect(y.board.filter((o) => ground(o))).toEqual(filled ? [filled] : []);
    expect(y.board.slice(0, kept.length)).toEqual(kept);
    // Tier 1 asks for things off the ground still: its orders stay as they hang.
    const early = F.create({ seed: 7, tier: 1 });
    const first = early.board[0];
    if (!first) throw new Error("tier 1 has its board up");
    for (const k of F.ALL_ITEMS) first.want[k] = 0;
    first.want[F.item("deadfall")] = 40;
    const before = early.board.map((o) => o.id);
    F.fillBoard(early);
    expect(early.board.map((o) => o.id)).toEqual(before);
  });

  test("beacons, clockwork crabs and orreries, once a project that wants them is done or in hand", () => {
    const y = F.create({ seed: 7, tier: 5 });
    // Every plot owned, so that everything those are made of lies in the yard.
    y.plots = walked(F.LAND).map((p) => p.plot);
    const may = new Set(F.askable(y).map((k) => F.itemName(k)));
    for (const k of ["beacon", "crab", "orrery", "clock", "spyglass", "pipe", "firework"] as const)
      expect(may.has(k)).toBe(true);
    const orders = Array.from({ length: 400 }, () => F.fresh(y, 11));
    for (const k of ["beacon", "crab", "orrery"] as const)
      expect(orders.some((o) => (o.want[F.item(k)] ?? 0) > 0)).toBe(true);
    expect(orders.filter((o) => o.line === "").map((o) => o.title)).toEqual([]);
  });

  test("folios, once research is known, each with a line of its own; no order is left without one", () => {
    const y = F.create({ seed: 7, tier: 4 });
    // Every plot owned, so that what a Brass folio is made of lies in the yard.
    y.plots = walked(F.LAND).map((p) => p.plot);
    const orders = Array.from({ length: 400 }, () => F.fresh(y, 11));
    expect(orders.some((o) => (o.want[F.item("brass")] ?? 0) > 0)).toBe(true);
    expect(orders.filter((o) => o.line === "").map((o) => o.title)).toEqual([]);
    for (const k of ["timber", "brass"] as const) expect(F.ASKS[k]?.length).toBe(2);
  });

  test("from tier 4, standing orders drop single-machine step 1 clutter and scale payout sharply with tier", () => {
    const pays = [3, 4, 5, 6, 7, 8, 9, 10].map((tier) => {
      const y = F.create({ seed: 7, tier });
      y.plots = walked(F.LAND).map((p) => p.plot);
      const orders = Array.from({ length: 120 }, () => F.fresh(y, 13));
      if (tier >= 4) {
        const shallow = orders.flatMap((o) =>
          F.ALL_ITEMS.filter((k) => (o.want[k] ?? 0) > 0 && (F.ITEM_INFO[k]?.step ?? 0) < 2),
        );
        expect(shallow).toEqual([]);
      }
      return orders.reduce((sum, o) => sum + o.pay, 0) / orders.length;
    });
    for (let i = 1; i < pays.length; i++) expect(pays[i] ?? 0).toBeGreaterThan((pays[i - 1] ?? 0) * 1.8);
    expect(pays[1] ?? 0).toBeGreaterThan(1_500);
    expect(pays[4] ?? 0).toBeGreaterThan(50_000);
    expect(pays[5] ?? 0).toBeGreaterThan(120_000);
    // Tier 9's, at its opening (the board asks for tier 8's things until tier 9's lessons give it its own): about 270,000 to 300,000.
    expect(pays[6] ?? 0).toBeGreaterThan(270_000);
    expect(pays[6] ?? 0).toBeLessThan(300_000);
    // Tier 10's, at its opening (tier 9's things, at tier 10's size and rate): about 1.8 times tier 9's.
    expect(pays[7] ?? 0).toBeGreaterThan(500_000);
    expect(pays[7] ?? 0).toBeLessThan(560_000);
  });
});

/** A yard at a tier with every plot owned, so that everything its goals open lies in the yard. */
const everywhere = (tier: number, seed = 7): F.Yard => {
  const y = F.create({ seed, tier });
  y.plots = walked(F.LAND).map((p) => p.plot);
  return y;
};
/** The things an order asks for. */
const things = (o: F.Standing): F.Item[] => F.ALL_ITEMS.filter((k) => (o.want[k] ?? 0) > 0);
/** An order on the board made to ask for 40 of one thing, all of them given or 7. */
const asking = (o: F.Standing | undefined, k: F.ItemName, filled: boolean): F.Standing => {
  if (!o) throw new Error("no order");
  for (const n of F.ALL_ITEMS) [o.want[n], o.filled[n]] = [0, 0];
  o.want[F.item(k)] = 40;
  o.filled[F.item(k)] = filled ? 40 : 7;
  return o;
};
/** The average pay of many fresh orders. */
const meanPay = (y: F.Yard, n = 200): number =>
  Array.from({ length: n }, () => F.fresh(y, 13)).reduce((sum, o) => sum + o.pay, 0) / n;

describe("the tier a thing is of", () => {
  test("is the first tier that can make it and everything it is made of", () => {
    const tiers = Object.fromEntries(
      (
        [
          "plank",
          "pole",
          "hamper",
          "timber",
          "beacon",
          "brass",
          "pipe",
          "orrery",
          "wire",
          "gravel",
          "telegraph",
        ] as const
      ).map((k) => [k, F.itemTier(F.item(k))]),
    );
    expect(tiers).toEqual({
      plank: 0,
      pole: 0,
      hamper: 1,
      timber: 2,
      beacon: 3,
      brass: 3,
      pipe: 4,
      orrery: 4,
      // Made by a mill from tier 0, but of copper and slag, which a breaker makes from tier 5.
      wire: 5,
      gravel: 5,
      telegraph: 5,
    });
    for (const k of ["tarmac", "star", "hull"] as const)
      expect(F.itemTier(F.item(k))).toBe(["tarmac", "star", "hull"].indexOf(k) + 6);
  });

  test("is never past the yard's tier for anything its board may ask for, so a board at the yard's tier asks as it always has", () => {
    for (let tier = 0; tier <= 10; tier++) {
      const y = everywhere(tier);
      expect(F.askable(y).filter((k) => F.itemTier(k) > y.open.tier)).toEqual([]);
    }
  });
});

describe("the board set a tier back", () => {
  test("draws orders as the tier before: only what that tier makes, at its size, and paid at its rate", () => {
    const y = everywhere(5);
    const own = meanPay(y);
    must(y, { do: "boardBack", back: 1 });
    expect([y.boardBack, F.boardTier(y)]).toEqual([1, 4]);
    const orders = Array.from({ length: 200 }, () => F.fresh(y, 11));
    // Things of tier 4 and before, and some of tier 4's own.
    expect(orders.flatMap(things).filter((k) => F.itemTier(k) > 4)).toEqual([]);
    expect(orders.flatMap(things).some((k) => F.itemTier(k) === 4)).toBe(true);
    // Tier 4's size: an order for one thing machines make is within a quarter of its budget.
    const single = orders.filter((o) => things(o).length === 1 && (F.ITEM_INFO[things(o)[0] ?? 0]?.step ?? 0) < 4);
    expect(single.length).toBeGreaterThan(10);
    for (const o of single) expect(work(o) / F.ORDER_BUDGET[4]).toBeGreaterThan(0.75);
    for (const o of single) expect(work(o) / F.ORDER_BUDGET[4]).toBeLessThan(1.25);
    // Paid at tier 4's rate, half tier 5's, on smaller orders: well under the yard's own.
    expect(meanPay(y)).toBeLessThan(own * 0.5);
    expect(meanPay(y)).toBeGreaterThan(own * 0.1);
  });

  test("takes down at once each order not filled that asks for anything past the tier before; set forward, takes down none", () => {
    const y = everywhere(5, 3);
    for (let k = 0; k < F.ORDER_WAITS; k++) F.step(y);
    // Telegraphs (tier 5) not filled, telegraphs filled, and pipes (tier 4) part filled.
    const [past, done, kept] = [
      asking(y.board[0], "telegraph", false),
      asking(y.board[1], "telegraph", true),
      asking(y.board[2], "pipe", false),
    ];
    const rest = y.board.slice(3).filter((o) => things(o).every((k) => F.itemTier(k) <= 4));
    must(y, { do: "boardBack", back: 1 });
    const ids = y.board.map((o) => o.id);
    expect(ids).not.toContain(past.id);
    expect(ids).toEqual(expect.arrayContaining([done.id, kept.id, ...rest.map((o) => o.id)]));
    expect(y.board.length).toBe(y.open.hooks);
    // Every order not filled now asks for tier 4's things and before: what came up, and what stayed.
    const open = y.board.filter((o) => !F.isFilled(o.want, o.filled));
    expect(open.flatMap(things).filter((k) => F.itemTier(k) > 4)).toEqual([]);
    // Set forward: what hangs stays; set back again as it is, nothing changes.
    must(y, { do: "boardBack", back: 0 });
    expect(y.board.map((o) => o.id)).toEqual(ids);
    must(y, { do: "boardBack", back: 0 });
    expect(y.board.map((o) => o.id)).toEqual(ids);
  });

  test("set back from tier 2, asks for nothing straight off the ground, so setting it forward takes nothing down", () => {
    const raw: readonly string[] = F.RAW;
    const many = F.create({ seed: 13, tier: 2 });
    must(many, { do: "boardBack", back: 1 });
    const wanted = Array.from({ length: 200 }, () => F.fresh(many, 13)).flatMap(things);
    expect(wanted.filter((k) => raw.includes(F.itemName(k)))).toEqual([]);
    // Set back, a swap, the order hung in its place part filled, then set forward: it stays as it was.
    const y = F.create({ seed: 13, tier: 2 });
    for (let k = 0; k < F.ORDER_WAITS; k++) F.step(y);
    must(y, { do: "boardBack", back: 1 });
    must(y, { do: "swap", order: y.board[0]?.id ?? -1 });
    for (let k = 0; k < F.ORDER_WAITS; k++) F.step(y);
    const hung = y.board.at(-1);
    const thing = hung && things(hung)[0];
    if (!hung || thing === undefined) throw new Error("nothing hung");
    hung.filled[thing] = 3;
    const ids = y.board.map((o) => o.id);
    must(y, { do: "boardBack", back: 0 });
    expect(y.board.map((o) => o.id)).toEqual(ids);
    expect(hung.filled[thing]).toBe(3);
  });

  test("goes back one tier at most, and only once the board is up and there is a tier before", () => {
    expect(give(F.create({ seed: 3, tier: 0 }), { do: "boardBack", back: 1 })).toMatchObject({
      refused: "cannot_set_board",
    });
    const y = everywhere(1);
    expect(y.open.board).toBe(true);
    expect(F.boardBackRefusal(y, 2)).toBe("The board can go back 1 tier at most");
    expect(F.readCommand({ do: "boardBack", back: 2, tick: 0 })).toBeNull();
    must(y, { do: "boardBack", back: 1 });
    expect(F.boardTier(y)).toBe(0);
  });

  test("is kept with the yard as version 17, read back, and stays a tier back as the yard's tier goes up", () => {
    const y = everywhere(4);
    expect(JSON.parse(F.encode(y)).v).not.toBe(F.BOARD_BACK);
    must(y, { do: "boardBack", back: 1 });
    const text = F.encode(y);
    expect(JSON.parse(text)).toMatchObject({ v: F.BOARD_BACK, boardBack: 1 });
    const back = F.decode(text, y.land);
    expect(back?.boardBack).toBe(1);
    expect(back && F.check(back)).toBe(F.check(y));
    // Further back than today's rules go is as far back as they go; one in no whole number is the yard's own tier.
    const rec = JSON.parse(text);
    expect(F.decode(JSON.stringify({ ...rec, boardBack: 3 }), y.land)?.boardBack).toBe(1);
    expect(F.decode(JSON.stringify({ ...rec, boardBack: "far" }), y.land)?.boardBack).toBe(0);
    // Set forward, the yard is kept as before.
    must(y, { do: "boardBack", back: 0 });
    expect(JSON.parse(F.encode(y)).v).not.toBe(F.BOARD_BACK);
    // A tier up, still a tier back: the board draws as the tier now before it.
    must(y, { do: "boardBack", back: 1 });
    y.open = { ...y.open, tier: 5 };
    expect(F.boardTier(y)).toBe(4);
  });

  test("on the page's copy, which hangs none, the same orders come down, and it hears what Leaf hung instead", () => {
    const leaf = everywhere(5, 3);
    for (let k = 0; k < F.ORDER_TOLD; k++) F.step(leaf);
    // One order for telegraphs, of tier 5.
    const first = leaf.board[0];
    if (!first) throw new Error("no board");
    for (const n of F.ALL_ITEMS) first.want[n] = 0;
    first.want[F.item("telegraph")] = 30;
    const page = F.decode(F.encode(leaf, { seed: false }), leaf.land);
    if (!page) throw new Error("no copy");
    for (const y of [leaf, page]) must(y, { do: "boardBack", back: 1 });
    expect(page.board.length).toBeLessThan(leaf.board.length);
    expect(F.hear(page, F.answer(leaf).hung)).toBe(true);
    expect(page.board.map((o) => o.id)).toEqual(leaf.board.map((o) => o.id));
    expect(F.check(page)).toBe(F.check(leaf));
  });
});

describe("an order hung", () => {
  test("goes at the end of the board, and counts only from 50 ticks after: until then the depot gives it nothing and the check leaves it out", () => {
    const y = F.create({ seed: 3, tier: 4 });
    // Past the minute for which the answer carries the orders the board went up with.
    for (let k = 0; k < F.ORDER_TOLD; k++) F.step(y);
    const first = y.board[0];
    if (!first) throw new Error("no board");
    must(y, { do: "swap", order: first.id });
    const hung = y.board.at(-1);
    if (!hung) throw new Error("nothing hung");
    expect([y.board.length, hung.starts]).toEqual([y.open.hooks, y.tick + F.ORDER_WAITS]);
    expect(y.board.some((o) => o.id === first.id)).toBe(false);
    // Left out of the check: the same as the yard without it, and as the page's copy, which has no seed.
    const without = F.decode(F.encode(y), y.land);
    if (!without) throw new Error("no copy");
    without.board = without.board.filter((o) => o.id !== hung.id);
    expect(F.check(y)).toBe(F.check(without));
    expect(F.answer(y)).toEqual({ tick: y.tick, check: F.check(y), hung: [hung], landing: [] });
    // The depot gives it nothing yet: with it alone on the board, what it wants goes to nothing.
    const thing = F.ALL_ITEMS.find((n) => (hung.want[n] ?? 0) > 0) ?? F.item("plank");
    y.board = [hung];
    F.deliver(y, thing, 1);
    expect(hung.filled[thing] ?? 0).toBe(0);
    for (let k = 0; k < F.ORDER_WAITS; k++) F.step(y);
    // It counts now, and the answer still carries it: a batch may have run past this tick.
    expect(F.answer(y).hung).toEqual([hung]);
    F.deliver(y, thing, 1);
    expect(hung.filled[thing]).toBe(1);
    for (let k = F.ORDER_WAITS; k < F.ORDER_TOLD; k++) F.step(y);
    expect(F.answer(y).hung).toEqual([]);
  });

  test("one that does not count yet cannot be handed over, and is read back holding nothing; one kept without the tick it counts from is left out", () => {
    const y = F.create({ seed: 3, tier: 4 });
    const early = y.board[0];
    if (!early) throw new Error("no board");
    fill(early);
    expect(give(y, { do: "handOver", order: early.id })).toMatchObject({ refused: "not_filled" });
    expect(F.decode(F.encode(y), y.land)?.board[0]?.filled).toEqual(F.counts());
    for (let k = 0; k < F.ORDER_WAITS; k++) F.step(y);
    const rec: unknown = JSON.parse(F.encode(y));
    if (typeof rec !== "object" || rec === null || !("board" in rec) || !Array.isArray(rec.board))
      throw new Error("no board kept");
    const board: unknown[] = rec.board.map((o: unknown, k: number) =>
      k === 0 && typeof o === "object" && o !== null ? { ...o, starts: undefined } : o,
    );
    const back = F.decode(JSON.stringify({ ...rec, board }), y.land);
    expect(back?.board.some((o) => o.id === early.id)).toBe(false);
    expect(back && give(back, { do: "handOver", order: early.id })).toMatchObject({ refused: "not_filled" });
    expect(give(y, { do: "handOver", order: early.id })).not.toHaveProperty("refused");
  });

  test("a kept board reads back as play hangs one, ids rising and each below the count ever hung, so handing over, swapping and the answer act on one order once", () => {
    const y = F.create({ seed: 3, tier: 4 });
    for (let k = 0; k < F.ORDER_WAITS; k++) F.step(y);
    const rec: unknown = JSON.parse(F.encode(y));
    if (typeof rec !== "object" || rec === null || !("board" in rec) || !Array.isArray(rec.board))
      throw new Error("no board kept");
    const [a, b, c]: unknown[] = rec.board;
    // Two with one id, one with an id not hung yet, and two out of order.
    for (const board of [
      [a, withId(b, 0), c],
      [a, b, withId(c, 3)],
      [b, a, c],
    ]) {
      const text = JSON.stringify({ ...rec, board });
      const back = F.decode(text, y.land);
      if (!back) throw new Error("the yard does not read back");
      const ids = back.board.map((o) => o.id);
      expect(ids.every((id, k) => id < back.serial && id > (ids[k - 1] ?? -1))).toBe(true);
      // Every order was hung within the minute: the answer carries each once.
      expect(F.answer(back).hung.map((o) => o.id)).toEqual(ids);
      // Swapping one takes that one down; handing each over pays it once.
      const first = ids[0] ?? -1;
      expect(give(back, { do: "swap", order: first })).not.toHaveProperty("refused");
      expect(back.board.some((o) => o.id === first)).toBe(false);
      for (let k = 0; k < F.ORDER_WAITS; k++) F.step(back);
      for (const order of back.board.slice(0, 2)) {
        fill(order);
        expect(give(back, { do: "handOver", order: order.id })).toMatchObject({
          log: [{ kind: "works_order", data: { order: order.id, pay: order.pay } }],
        });
        expect(give(back, { do: "handOver", order: order.id })).toMatchObject({ refused: "not_filled" });
      }
      expect(new Set(back.board.map((o) => o.id)).size).toBe(back.board.length);
      // Read back twice, the same yard.
      expect(F.encode(F.decode(text, y.land) ?? y)).toBe(F.encode(F.decode(text, y.land) ?? y));
    }
  });

  test("an old order for things off the ground comes down on the page's copy as on Leaf's, and the page hears what Leaf hung instead", () => {
    const leaf = F.create({ seed: 3, tier: 1 });
    const old = leaf.board[0];
    if (!old) throw new Error("no board");
    for (const k of F.ALL_ITEMS) old.want[k] = 0;
    old.want[F.item("deadfall")] = 40;
    const page = F.decode(F.encode(leaf, { seed: false }), leaf.land);
    if (!page) throw new Error("no copy");
    // Tier 2 opens on both, as finishing tier 1's commission opens it; each fills its board.
    for (const y of [leaf, page]) {
      y.open = { ...y.open, tier: 2 };
      F.fillBoard(y);
    }
    expect(page.board.map((o) => o.id)).not.toContain(old.id);
    expect(F.hear(page, leaf.board)).toBe(true);
    expect(page.board.map((o) => o.id)).toEqual(leaf.board.map((o) => o.id));
  });

  test("a yard with no seed, as the page's copy is, hangs none", () => {
    const y = F.create({ seed: 3, tier: 4 });
    for (let k = 0; k < F.ORDER_WAITS; k++) F.step(y);
    const page = F.decode(F.encode(y, { seed: false }), y.land);
    if (!page) throw new Error("no copy");
    const order = page.board[0];
    if (!order) throw new Error("no board");
    for (const n of F.ALL_ITEMS) order.filled[n] = order.want[n] ?? 0;
    expect(give(page, { do: "handOver", order: order.id })).not.toHaveProperty("refused");
    expect(page.board.length).toBe(page.open.hooks - 1);
  });
});
