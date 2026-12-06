/**
 * What a state of several yards costs (`src/outposts.ts`): four large yards as one player's, a home
 * and three outposts ticked together, against the same four ticked each alone. A tick of the four is
 * the four yards' ticks and the clock's once, and what they hold is theirs, the player's once. Its
 * work is counted in numbers read (`reads.ts`), which a busy machine does not stretch.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { countReads } from "./reads.ts";
import { staged } from "./yards.ts";

/** The numbers a yard reads in `ticks` ticks, after one to work its plumbing out. */
function readsIn(y: F.Yard, ticks = 20): number {
  F.step(y);
  const reads = countReads(y);
  for (let t = 0; t < ticks; t++) F.step(y);
  return reads();
}

/** The large staged yard read back afresh: the same yard, its own arrays. */
const large = staged("large");
const fresh = (): F.Yard => {
  const y = F.decode(F.encode(large), large.land);
  if (!y) throw new Error("the large yard does not read back");
  return y;
};

/** Four large yards as one player's: a home and, as outposts, three more yards' places. */
function together(): F.Yard {
  const home = fresh();
  for (const site of [1, 2, 3]) {
    const own: Partial<F.Yard> = { ...fresh() };
    // An outpost holds only its place: what is the player's is the home's.
    for (const k of F.SHARED) Reflect.deleteProperty(own, k);
    F.outpostOf(home, { ...emptyOf(own), site });
  }
  return home;
}
/** A place as `outpostOf` takes it, from a yard's own fields with the player's taken out. */
const emptyOf = (own: Partial<F.Yard>): Omit<F.YardPlace, "home" | "outposts"> => ({
  ...F.emptyPlace(large.land),
  ...own,
});

describe("a state of four large yards", () => {
  test("ticks with the work of the four alone, and holds what they hold but the player's things once", () => {
    const alone = [fresh(), fresh(), fresh(), fresh()];
    const four = together();
    const held = { four: F.bytesHeld(four), alone: alone.reduce((n, y) => n + F.bytesHeld(y), 0) };
    const each = alone.map((y) => readsIn(y));
    const sum = each.reduce((a, b) => a + b, 0);
    const both = readsIn(four);
    console.log(
      `twenty ticks: the four together read ${both} numbers, alone ${each.join(" + ")} = ${sum}; ` +
        `held: together ${(held.four / 1024).toFixed(0)} KB, alone ${(held.alone / 1024).toFixed(0)} KB`,
    );
    // The four's work, within a twentieth either way: one depot and one till for the four change a
    // little of what they do (329,776 against 317,553 when this was written).
    expect(both).toBeLessThan(sum * 1.05);
    expect(both).toBeGreaterThan(sum * 0.95);
    expect(held.four).toBeLessThanOrEqual(held.alone);
    expect(four.outposts.map((o) => o.kind.filter((k) => k !== F.NONE).length)).toEqual(
      alone.slice(1).map((y) => y.kind.filter((k) => k !== F.NONE).length),
    );
  }, 120_000);
});
