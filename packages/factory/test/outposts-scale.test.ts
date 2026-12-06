/**
 * What a state of several yards costs (`src/outposts.ts`): four large yards as one player's, a home
 * and three outposts ticked together, against the same four ticked each alone. A tick of the four is
 * the four yards' ticks and the clock's once, and what they hold is theirs, the player's once.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { staged } from "./yards.ts";

/**
 * The median time of a tick of each yard, over `rounds` runs of `ticks` ticks each, the yards taken in
 * turn every round so that what the machine is doing meanwhile falls on all of them alike; after one
 * round to warm up.
 */
function tickMs(yards: readonly F.Yard[], rounds = 21, ticks = 100): number[] {
  const times = yards.map((): number[] => []);
  for (let round = 0; round <= rounds; round++)
    yards.forEach((y, k) => {
      const began = performance.now();
      for (let t = 0; t < ticks; t++) F.step(y);
      if (round > 0) times[k]?.push((performance.now() - began) / ticks);
    });
  return times.map((t) => t.toSorted((a, b) => a - b)[Math.floor(t.length / 2)] ?? 0);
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
  test("ticks in about the time of the four alone, and holds what they hold but the player's things once", () => {
    const alone = [fresh(), fresh(), fresh(), fresh()];
    const four = together();
    const [both = 0, ...each] = tickMs([four, ...alone]);
    const sum = each.reduce((a, b) => a + b, 0);
    const held = { four: F.bytesHeld(four), alone: alone.reduce((n, y) => n + F.bytesHeld(y), 0) };
    console.log(
      `a tick: the four together ${both.toFixed(3)} ms, alone ${each.map((t) => t.toFixed(3)).join(" + ")} = ${sum.toFixed(3)} ms; ` +
        `held: together ${(held.four / 1024).toFixed(0)} KB, alone ${(held.alone / 1024).toFixed(0)} KB`,
    );
    // Loose: a shared machine's load falls unevenly even taken in turn. The numbers are printed.
    expect(both).toBeLessThan(sum * 1.5);
    expect(held.four).toBeLessThanOrEqual(held.alone);
    expect(four.outposts.map((o) => o.kind.filter((k) => k !== F.NONE).length)).toEqual(
      alone.slice(1).map((y) => y.kind.filter((k) => k !== F.NONE).length),
    );
  }, 120_000);
});
