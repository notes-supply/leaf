import { describe, expect, test } from "bun:test";

import {
  type Buyer,
  drawn,
  heldAfter,
  holds,
  type Item,
  ITEMS_DEFAULT,
  KINDS,
  notBought,
  onSale,
  slotOf,
  SLOTS,
  useOf,
} from "./items.ts";
import { leaf } from "./leaf.ts";

const item = (id: string): Item => {
  const found = ITEMS_DEFAULT.items.find((i) => i.id === id);
  if (found === undefined) throw new Error(`no ${id}`);
  return found;
};
const cone = item("knowing-cone");
const shower = item("leaf-shower");
const moss = item("plate-moss");
const T = Date.UTC(2026, 11, 10, 12);
const buyer: Buyer = { spending: true, guest: false, holds: 0, balance: 10_000 };

describe("a draw", () => {
  const lines = [
    { text: "yes", weight: 1 },
    { text: "no", weight: 3 },
  ];

  test("gives each line as often as its weight is of all the weights", () => {
    expect([0, 0.24, 0.25, 0.5, 0.999].map((roll) => drawn(lines, roll))).toEqual(["yes", "yes", "no", "no", "no"]);
  });

  test("never gives a line that weighs nothing, and nothing when none weighs anything", () => {
    expect(drawn([{ text: "never", weight: 0 }, ...lines], 0)).toBe("yes");
    expect(drawn([{ text: "never", weight: 0 }], 0.5)).toBeUndefined();
    expect(drawn([], 0.5)).toBeUndefined();
  });

  test("is the oracle's use: the cone takes a question and waits 20 seconds; a burst draws nothing", () => {
    const asked = useOf(cone);
    expect([asked?.asks, asked?.wait, asked?.draw(0)]).toEqual([true, 20, "The roots say yes."]);
    expect(asked?.draw(0.9999)).toBe("The forest laughs. No.");
    const burst = useOf(shower);
    expect([burst?.asks, burst?.wait, burst?.draw(0.5)]).toEqual([false, 10, undefined]);
  });
});

describe("the kinds", () => {
  test("are each worn in a slot or used, never both nor neither", () => {
    for (const rule of Object.values(KINDS)) expect((rule.slot === null) !== (rule.use === null)).toBe(true);
    expect(SLOTS.every((slot) => Object.values(KINDS).some((rule) => rule.slot === slot))).toBe(true);
  });

  test("put a plate in the plate slot and never use it", () => {
    expect([slotOf(moss), useOf(moss)]).toEqual(["plate", null]);
    expect(slotOf(cone)).toBeNull();
  });
});

describe("what is on sale", () => {
  const between = { ...cone, sold: { from: "2026-12-10T00:00:00Z", until: "2026-12-11T00:00:00Z" } };

  test("is what has a sale that has begun and not ended; an end is open when left out", () => {
    expect(onSale(cone, T)).toBe(true);
    expect([
      onSale(between, Date.UTC(2026, 11, 9, 23)),
      onSale(between, T),
      onSale(between, Date.UTC(2026, 11, 11)),
    ]).toEqual([false, true, false]);
  });

  test("is never an item off sale, which is only granted or held already", () => {
    expect(onSale({ ...cone, sold: null }, T)).toBe(false);
  });
});

describe("buying", () => {
  test("is allowed when on sale, Leaf is spent, the buyer may, does not hold it for good already, and has the Leaf", () => {
    expect(notBought(cone, T, buyer)).toBeNull();
  });

  test("is refused in the play service's order: closed, then members only, then the Leaf", () => {
    const members = { ...cone, for: "members" as const };
    expect(notBought(members, T, { ...buyer, spending: false, guest: true, balance: 0 })).toBe("leaf_closed");
    expect(notBought(members, T, { ...buyer, guest: true, balance: 0 })).toBe("members_only");
    expect(notBought(members, T, { ...buyer, balance: 499 })).toBe("not_enough_leaf");
    expect(notBought(members, T, { ...buyer, balance: 500 })).toBeNull();
  });

  test("is refused for an item not there or off sale, before anything else", () => {
    expect(notBought(undefined, T, buyer)).toBe("no_such_item");
    expect(notBought({ ...cone, sold: null }, T, { ...buyer, spending: false })).toBe("no_such_item");
  });

  test("buys an item kept for good once, and charges as often as wanted", () => {
    expect(notBought(cone, T, { ...buyer, holds: 1 })).toBe("already_held");
    expect(notBought(shower, T, { ...buyer, holds: 3 })).toBeNull();
  });

  test("adds a purchase's charges to those left, and holds an item kept for good once", () => {
    expect([heldAfter(shower, 0), heldAfter(shower, 3), heldAfter(cone, 0), heldAfter(cone, 1)]).toEqual([
      10, 13, 1, 1,
    ]);
    expect([holds(0), holds(1)]).toEqual([false, true]);
  });
});

describe("the first items", () => {
  test("are each a whole price of Leaf, on sale to everyone, ids once", () => {
    const ids = ITEMS_DEFAULT.items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of ITEMS_DEFAULT.items)
      expect([leaf(i.price), i.for, onSale(i, T)]).toEqual([i.price, "everyone", true]);
    expect(ids).toEqual([
      "knowing-cone",
      "emerald-toss",
      "leaf-shower",
      "plate-moss",
      "plate-ember",
      "plate-frost",
      "bubble-parchment",
      "bubble-leaf",
      "bubble-night",
      "trail-leaves",
      "trail-fireflies",
    ]);
  });

  test("look like the word after their kind, worn ones", () => {
    for (const i of ITEMS_DEFAULT.items)
      if (slotOf(i) !== null && "look" in i) expect(i.id).toBe(`${i.kind}-${i.look}`);
  });
});
