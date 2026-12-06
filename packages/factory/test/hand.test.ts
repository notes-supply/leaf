/**
 * A player's state in its owner's hand (`hand.ts`): what a command or Leaf changes and a tick does
 * not. A busy yard run on keeps its hand; a command moves it, if only by where its owner was last
 * there (`seen`), as an owner coming back to a yard that stood still does by collecting; an outpost
 * taken moves it. That every command the rules have changes it, and which only by `seen`, is random
 * play's to show (`play.test.ts`), as it gives every one.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { delivering, must } from "./yards.ts";

/** A copy of a yard, read back from what is kept of it. */
function copyOf(y: F.Yard): F.Yard {
  const back = F.decode(F.encode(y), y.land);
  if (!back) throw new Error("the yard does not read back");
  return back;
}

describe("a player's hand", () => {
  test("is the same in a busy yard run on for ten minutes", () => {
    const y = delivering();
    const hand = F.handOf(y);
    const before = F.encode(y);
    F.stepTo(y, y.tick + 10 * F.MINUTE);
    // Things moved on, and nothing of the owner's hand did.
    expect(F.encode(y)).not.toBe(before);
    expect(F.handOf(y)).toBe(hand);
  });

  test("moves with a command, if only by where its owner was last there: collecting, as an owner back at a yard that stood still does", () => {
    const y = delivering();
    // Away past the time the yard runs unwatched: it stands still.
    F.stepTo(y, y.seen.tick + y.open.away + 600);
    expect(y.tick).toBe(F.stillAt(y));
    const stood = copyOf(y);
    expect(F.sameHand(stood, y)).toBe(true);
    must(y, { do: "collect" });
    expect([F.sameHand(stood, y), y.seen.tick === stood.seen.tick]).toEqual([false, false]);
    // And the yard runs again from there.
    expect(F.stillAt(y)).toBeGreaterThan(F.stillAt(stood));
  });

  test("moves as an outpost is taken", () => {
    const y = F.create({ seed: 3, tier: 8 });
    const before = copyOf(y);
    F.addOutpost(y, F.create({ seed: 4 }).land, 53_001);
    expect(F.sameHand(before, y)).toBe(false);
  });
});
