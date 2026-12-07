/**
 * What a member has, wherever their yard stands (`keeps.ts`): the same yard placed on a land of its
 * own has the same line, and an hour after, the same again; and one thing taken from a piece, or a
 * Coin from the till, shows, so that a line that is the same means nothing was lost.
 */
import { describe, expect, it } from "bun:test";

import * as F from "../src/index.ts";
import { staged } from "../test/yards.ts";
import { fieldsApart } from "./exact.ts";
import { hourLine, memberLine } from "./keeps.ts";
import { placedLand } from "./placed.ts";

/** A busy yard, and the same placed on a land of its stamp. */
function both(): { left: F.Yard; placed: F.Yard } {
  const left = staged("mid");
  const twin = F.decode(F.encode(left), new Map());
  if (twin === null) throw new Error("the yard does not read");
  const did = F.placeOn(twin, placedLand(twin).land);
  if ("refused" in did) throw new Error(did.refused);
  return { left, placed: did.yard };
}
/** Every field two lines differ in, but the version each is kept at (a yard on a land of its own is kept at a later one). */
const apart = (a: ReturnType<typeof memberLine>, b: ReturnType<typeof memberLine>) =>
  fieldsApart(a, b).filter((d) => d.field !== "v");

describe("what a member has", () => {
  it("is the same for a yard placed on a land of its own, and an hour on", () => {
    const { left, placed } = both();
    expect(placed.land.w).toBeGreaterThan(left.land.w);
    expect(apart(memberLine("mid", left), memberLine("mid", placed))).toEqual([]);
    expect(apart(hourLine("mid", left), hourLine("mid", placed))).toEqual([]);
  });

  it("shows one thing gone from what a piece holds, and a Coin from the till", () => {
    const { left, placed } = both();
    const i = Array.from(placed.kind.keys()).find((t) => {
      const r = F.holderOf(placed, t);
      return r >= 0 && placed.holders.stock.subarray(r * F.ITEM_COUNT, (r + 1) * F.ITEM_COUNT).some((n) => n > 0);
    });
    if (i === undefined) throw new Error("no piece holds anything");
    const r = F.holderOf(placed, i);
    const n = placed.holders.stock.subarray(r * F.ITEM_COUNT, (r + 1) * F.ITEM_COUNT).findIndex((v) => v > 0);
    placed.holders.stock[r * F.ITEM_COUNT + n] = (placed.holders.stock[r * F.ITEM_COUNT + n] ?? 1) - 1;
    placed.till -= F.MILLI;
    expect(apart(memberLine("mid", left), memberLine("mid", placed)).map((d) => d.field)).toEqual(["till", "pieces"]);
  });
});
