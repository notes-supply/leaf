/**
 * A player's state in its owner's hand (`hand.ts`): what a command or Leaf changes and a tick does
 * not. A busy yard run on keeps its hand; a command moves it, if only by where its owner was last
 * there (`seen`), as an owner coming back to a yard that stood still does by collecting; an outpost
 * taken moves it. That every command the rules have changes it, and which only by `seen`, is random
 * play's to show (`play.test.ts`), as it gives every one. And one yard's hand (`yardHandOf`, what a
 * still's tag and a page's running copy go by): its own, moved by a command there and, at a later
 * tick, by any command of the player's.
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

/** A player with a home and an outpost on a land of its own, three tiles apart free on each. */
function twoYards(): { y: F.Yard; site: number } {
  const y = F.create({ seed: 3, tier: 8 });
  const site = 53_001;
  F.addOutpost(y, F.create({ seed: 4 }).land, site);
  return { y, site };
}
/** The first free tile of a yard's own plots: nothing on or under it, no water and no tree; -1 for none. */
const freeOf = (at: F.Yard): number =>
  [...at.kind.keys()].find(
    (k) =>
      at.kind[k] === F.NONE &&
      at.plots.some((p) => p === at.land.plot[k]) &&
      at.land.deposit[k] === F.NONE &&
      at.land.water[k] === 0 &&
      (at.land.tree[k] ?? -1) < 0,
  ) ?? -1;
/** A piece of `kind` built on the first free tile of one of a player's yards (`site`: an outpost's, or none) at `tick`; the tile. */
const builtIn = (y: F.Yard, kind: string, site: number | null, tick: number): number => {
  const at = F.yardAt(y, site);
  const i = at === null ? -1 : freeOf(at);
  if (at === null || i < 0) throw new Error("no free tile");
  must(y, {
    do: "build",
    kind,
    x: i % at.land.w,
    y: Math.floor(i / at.land.w),
    dir: 0,
    tick,
    ...(site === null ? {} : { site }),
  });
  return i;
};
/** A belt on the first free tile of a yard's own plots (`site`: an outpost's, or none). */
const belt = (y: F.Yard, site: number | null, tick: number): void => void builtIn(y, "belt", site, tick);

describe("one of a player's yards in its owner's hand", () => {
  test("is the same in a busy yard run on, and each yard's is its own", () => {
    const y = delivering();
    const hand = F.yardHandOf(y, null);
    F.stepTo(y, y.tick + 10 * F.MINUTE);
    expect(F.yardHandOf(y, null)).toBe(hand);
    const { y: two, site } = twoYards();
    expect(F.yardHandOf(two, site)).not.toBe(F.yardHandOf(two, null));
    expect(F.yardHandOf(two, 99_999)).toBe(null);
  });

  test("moves for a command at that yard and, in the same tick, for no other; a command at a later tick moves every yard's", () => {
    const { y, site } = twoYards();
    const hands = () => [F.yardHandOf(y, null), F.yardHandOf(y, site)];
    belt(y, null, y.tick);
    const [home, outpost] = hands();
    belt(y, site, y.tick);
    expect(hands().map((h, k) => h === [home, outpost][k])).toEqual([true, false]);
    // Later: where its owner was last there moved, so every yard stands still later.
    const then = hands();
    belt(y, site, y.tick + 600);
    expect(hands().map((h, k) => h === then[k])).toEqual([false, false]);
  });

  test("moves as its owner comes back to a yard stood still and collects, as the player's hand does", () => {
    const y = delivering();
    F.stepTo(y, y.seen.tick + y.open.away + 600);
    const stood = copyOf(y);
    expect(F.sameYardHand(stood, y, null)).toBe(true);
    must(y, { do: "collect" });
    expect(F.sameYardHand(stood, y, null)).toBe(false);
  });

  test("moves at both ends of a route as it is joined and as a cart is bought, as the player's hand does", () => {
    const { y, site } = twoYards();
    const [load, drop] = [builtIn(y, "loading", site, y.tick), builtIn(y, "cartdock", null, y.tick)];
    const hands = () => [F.yardHandOf(y, null), F.yardHandOf(y, site), F.handOf(y)];
    const docked = hands();
    expect(F.joinDocks(y, { from: site, load, to: null, drop }, 9_000)).toBeNull();
    const joined = hands();
    expect(joined.map((h, k) => h === docked[k])).toEqual([false, false, false]);
    const route = y.routes[0];
    if (!route) throw new Error("no route");
    expect(F.buyCart(y, F.dockOf(route), 1e9, F.cartPrice(route.carts) ?? 0).ok).toBe(true);
    expect(hands().map((h, k) => h === joined[k])).toEqual([false, false, false]);
  });
});
