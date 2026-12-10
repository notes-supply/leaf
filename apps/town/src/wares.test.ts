import { describe, expect, it } from "bun:test";

import { ITEMS_DEFAULT } from "@sequoia-leaf/core";

import {
  afterUse,
  ANSWER_FOR,
  bagOf,
  cardOf,
  FLIP,
  momentOf,
  NOTES,
  RATTLE,
  type Shelf,
  shelfOf,
  showFor,
  showOf,
  stallOf,
  waitLeft,
  type Ware,
} from "./wares.ts";

// The answer `GET /v1/game/items` gives: every default item, all on sale, with what is held and worn.
const answer = (
  held: { item: string; count: number; bought: number }[] = [],
  worn: string[] = [],
  onSale?: string[],
) => ({
  rev: 0,
  items: [
    ...ITEMS_DEFAULT.items,
    { id: "sky-lantern", kind: "lantern", name: "Sky Lantern", price: 9, for: "everyone" },
  ],
  on_sale: onSale ?? ITEMS_DEFAULT.items.map((i) => i.id),
  held,
  worn,
});

const shelf = (...args: Parameters<typeof answer>): Shelf => {
  const s = shelfOf(answer(...args));
  if (!s) throw new Error("not a shelf");
  return s;
};
const ware = (s: Shelf, id: string): Ware => {
  const w = s.wares.get(id);
  if (!w) throw new Error(id);
  return w;
};
const rich = { open: true, guest: false, leaf: 10_000 };

describe("the stall's card for an item", () => {
  it("offers to buy what is not held, and to wear or take off a held cosmetic", () => {
    const s = shelf([{ item: "plate-moss", count: 1, bought: 1 }], ["plate-moss"]);
    expect(cardOf(ware(s, "plate-ember"), s, rich)).toEqual({ button: "buy", off: false, note: null });
    expect(cardOf(ware(s, "plate-moss"), s, rich).button).toBe("take_off");
    const bare = shelf([{ item: "plate-moss", count: 1, bought: 1 }]);
    expect(cardOf(ware(bare, "plate-moss"), bare, rich).button).toBe("wear");
  });

  it("says a gadget kept for good is in the bag, and one with charges can be bought again", () => {
    const s = shelf([
      { item: "knowing-cone", count: 1, bought: 1 },
      { item: "leaf-shower", count: 7, bought: 1 },
    ]);
    expect(cardOf(ware(s, "knowing-cone"), s, rich).button).toBe("in_bag");
    expect(cardOf(ware(s, "leaf-shower"), s, rich)).toEqual({ button: "buy", off: false, note: "7 left in your bag." });
  });

  it("holds the buy back in plain words when Leaf is closed, for members only, or not enough", () => {
    const s = shelf();
    const cone = ware(s, "knowing-cone");
    expect(cardOf(cone, s, { ...rich, open: false })).toEqual({ button: "buy", off: true, note: NOTES.closed });
    const members = { ...cone, for: "members" as const };
    expect(cardOf(members, s, { ...rich, guest: true })).toEqual({ button: "buy", off: true, note: NOTES.members });
    expect(cardOf(members, s, rich).note).toBe(NOTES.members);
    expect(cardOf(cone, s, { ...rich, leaf: 120 })).toEqual({
      button: "buy",
      off: true,
      note: "Not enough Leaf. It costs 500, you have 120.",
    });
  });

  it("says sold out for an item no longer sold, and keeps showing what is still in the bag", () => {
    const s = shelf([{ item: "leaf-shower", count: 3, bought: 1 }], [], ["knowing-cone"]);
    expect(cardOf(ware(s, "emerald-toss"), s, rich)).toEqual({ button: null, off: true, note: NOTES.soldOut });
    expect(cardOf(ware(s, "leaf-shower"), s, rich)).toEqual({ button: null, off: true, note: "3 left in your bag." });
    expect(stallOf(s).map((w) => w.id)).toEqual(["knowing-cone", "leaf-shower"]);
  });

  it("leaves out a kind the page does not know", () => {
    expect(stallOf(shelf()).some((w) => w.id === "sky-lantern")).toBe(false);
  });
});

describe("the bag", () => {
  it("lists the gadgets held with their uses left, and none whose charges ran out or that are worn", () => {
    const s = shelf([
      { item: "knowing-cone", count: 1, bought: 1 },
      { item: "leaf-shower", count: 2, bought: 1 },
      { item: "emerald-toss", count: 0, bought: 0 },
      { item: "plate-frost", count: 1, bought: 1 },
    ]);
    expect(bagOf(s).map((b) => [b.ware.id, b.left])).toEqual([
      ["knowing-cone", null],
      ["leaf-shower", 2],
    ]);
  });

  it("counts a charge down on each use, and empties when the last is used", () => {
    let s = shelf([
      { item: "leaf-shower", count: 1, bought: 1 },
      { item: "knowing-cone", count: 1, bought: 1 },
    ]);
    s = afterUse(afterUse(s, "knowing-cone"), "leaf-shower");
    expect(bagOf(s).map((b) => b.ware.id)).toEqual(["knowing-cone"]);
  });

  it("counts a wait down in whole seconds", () => {
    expect([
      waitLeft(undefined, 0),
      waitLeft(20_000, 1_000),
      waitLeft(20_000, 19_500),
      waitLeft(20_000, 21_000),
    ]).toEqual([0, 19, 1, 0]);
  });
});

describe("what a use shows the room", () => {
  const s = shelf();
  it("rattles the cone with the question over the user, then answers for a while, then ends", () => {
    const show = showOf(ware(s, "knowing-cone"), "will it rain?", "The roots say yes.");
    expect(show).toEqual({ is: "cone", question: "will it rain?", answer: "The roots say yes." });
    if (!show) return;
    expect(momentOf(show, 0.5)).toMatchObject({ held: "cone", shake: 1, words: "will it rain?" });
    expect(momentOf(show, RATTLE + 1)).toMatchObject({ held: "cone", shake: 0, words: "The roots say yes." });
    expect(momentOf(show, RATTLE + ANSWER_FOR + 0.1)).toMatchObject({ held: null, words: null });
  });

  it("rattles a cone asked without a question, saying nothing until the answer", () => {
    const show = showOf(ware(s, "knowing-cone"), undefined, "No.");
    if (!show) throw new Error("no show");
    expect(momentOf(show, 0.2)).toMatchObject({ held: "cone", words: null, says: null });
  });

  it("flips the emerald up and down, then says how it landed", () => {
    const show = showOf(ware(s, "emerald-toss"), undefined, "Shiny side up.");
    if (!show) throw new Error("no show");
    const up = momentOf(show, FLIP / 2);
    expect(up.lift).toBeGreaterThan(0.9);
    expect(up.words).toBeNull();
    expect(momentOf(show, FLIP + 0.1)).toMatchObject({ held: "emerald", lift: 0, words: "Shiny side up." });
    expect(showFor(show)).toBeGreaterThan(FLIP);
  });

  it("showers leaves for a burst of leaves, and a plain sparkle for an fx or look it does not know", () => {
    expect(showOf(ware(s, "leaf-shower"), undefined, undefined)).toEqual({ is: "shower" });
    const odd = { ...ware(s, "leaf-shower"), fx: "confetti" };
    expect(showOf(odd, undefined, undefined)).toEqual({ is: "sparkle" });
    const plain = { ...ware(s, "emerald-toss"), look: "die" };
    expect(showOf(plain, undefined, "Six.")).toEqual({ is: "draw", answer: "Six." });
  });

  it("shows nothing for an item it does not know or a kind that is worn", () => {
    expect(showOf(undefined, "hi", "yes")).toBeNull();
    expect(showOf(ware(s, "sky-lantern"), undefined, undefined)).toBeNull();
    expect(showOf(ware(s, "plate-moss"), undefined, undefined)).toBeNull();
  });
});
