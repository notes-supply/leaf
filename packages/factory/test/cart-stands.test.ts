/**
 * A cart stands 5 seconds at each end of its way (`CART_STANDS`, `docs/COUNTRY.md` 10): at the cart
 * dock as its load comes off, at the loading dock as its load goes on. The timetable keeps the stands
 * (`cartAt`, `cartAtTime`), the rules move loads by it, the numbers a route's card gives count them,
 * and on a short route the carts that would come closer together than a stand wait in a line behind
 * the one standing.
 */
import { describe, expect, it } from "bun:test";

import * as F from "../src/index.ts";
import { player, route, run } from "./routed.ts";

/** Each tick of a round, which carts stand at each end, and the line behind them: for a route as a mark says it. */
function ends(r: { readonly length: number; readonly carts: number }, round: number) {
  const seen: { loading: number[]; far: number[]; behind: number[] }[] = [];
  for (let t = 0; t < round; t++) {
    const at = Array.from({ length: r.carts }, (_, c) => F.cartAt({ ...r, since: 0 }, c, t));
    seen.push({
      loading: at.flatMap((p, c) => (p.stand !== null && p.along === 0 ? [c] : [])),
      far: at.flatMap((p, c) => (p.stand !== null && p.along === 1 ? [c] : [])),
      behind: at.map((p) => p.behind),
    });
  }
  return seen;
}

describe("a cart", () => {
  it("before its route's carts begin (`CARTS_WAIT` after the join) is where it is as they begin, by the tick and by Leaf's clock: none moves before", () => {
    const { y } = player(160);
    const r = { ...route(y), carts: 3 };
    for (let c = 0; c < r.carts; c++) {
      const start = F.cartAt(r, c, r.since);
      for (const t of [-F.CARTS_WAIT, -600, -1, -0.5]) expect(F.cartAt(r, c, r.since + t)).toEqual(start);
      const marked = { length: r.length, carts: r.carts, since: 1_000_000 };
      for (const ms of [-180_000, -60_000, -50]) expect(F.cartAtTime(marked, c, marked.since + ms)).toEqual(start);
    }
  });

  it("stands 5 seconds at each end of its way: its place holds at the cart dock as its load comes off, and at the loading dock as its load goes on", () => {
    const { y } = player(160);
    const r = route(y);
    const [way, stands] = [F.oneWay(r.length), F.CART_STANDS];
    expect([way, stands]).toEqual([100, 50]);
    const at = (t: number) => F.cartAt(r, 0, r.since + t);
    // Leaving the loading dock as its carts begin, half way along at half its way.
    expect(at(0)).toEqual({ along: 0, back: false, stand: null, behind: 0 });
    expect(at(way / 2)).toEqual({ along: 0.5, back: false, stand: null, behind: 0 });
    // At the cart dock for 50 ticks, its load coming off; then on its way back.
    for (const t of [way, way + 1, way + 25, way + stands - 1])
      expect(at(t)).toEqual({ along: 1, back: false, stand: (t - way) / stands, behind: 0 });
    expect(at(way + stands)).toEqual({ along: 1, back: true, stand: null, behind: 0 });
    // Back at the loading dock for 50 ticks, its next load going on; then leaving again.
    const round = 2 * way + 2 * stands;
    for (const t of [round - stands, round - 1])
      expect(at(t)).toEqual({ along: 0, back: true, stand: (t - round + stands) / stands, behind: 0 });
    expect(at(round)).toEqual(at(0));
    // The second cart half a round behind.
    expect(F.cartAt(r, 1, r.since + round / 2)).toEqual(at(0));
  });

  it("is where Leaf's clock says through its stands, and between two ticks between their places", () => {
    const mark = { length: 160, carts: 2, since: 1_800_000_000_000 };
    for (const tick of [99, 100, 125, 149, 150, 299, 300])
      expect(F.cartAtTime(mark, 0, mark.since + tick * F.TICK_MS)).toEqual(F.cartAt({ ...mark, since: 0 }, 0, tick));
    const half = F.cartAtTime(mark, 0, mark.since + 110.5 * F.TICK_MS);
    expect([half.along, half.stand]).toEqual([1, 10.5 / F.CART_STANDS]);
  });

  it("carries its load by the same timetable: taken as it leaves, given as it reaches the cart dock, and not taken again until its stand at the loading dock is over", () => {
    const { y } = player(160);
    const r = route(y);
    const [way, round] = [F.oneWay(r.length), 2 * F.oneWay(r.length) + 2 * F.CART_STANDS];
    const aboard = (): number => F.ringSize(r, 1);
    run(y, r.since - 1 - y.tick);
    while (F.ringSize(r, F.WAITING) < 10) F.push(r, F.WAITING, F.item("resin"));
    expect(aboard()).toBe(0);
    run(y, 1);
    expect(aboard()).toBeGreaterThan(0);
    run(y, way - 1);
    expect(aboard()).toBeGreaterThan(0);
    run(y, 1);
    expect(aboard()).toBe(0);
    run(y, round - way - 1);
    while (F.ringSize(r, F.WAITING) < 10) F.push(r, F.WAITING, F.item("resin"));
    expect(aboard()).toBe(0);
    run(y, 1);
    expect(aboard()).toBeGreaterThan(0);
  });
});

describe("a route's numbers", () => {
  it("count the two stands in a cart's time there and back, and how often one leaves", () => {
    // 160 tiles at 16 a second: 10 seconds each way, and 5 seconds standing at each end.
    expect(F.roundTrip(160)).toBe(30);
    expect(F.roundTrip(1)).toBe(10.2);
    expect([F.cartEvery(160, 2), F.cartEvery(160, 3), F.cartEvery(160, 6)]).toEqual([15, 10, 5]);
  });

  it("let a cart leave no more often than a stand: past that a route has no more carts, saying why, and a long route has the most a route may", () => {
    expect([F.cartsMost(160), F.cartsMost(16), F.cartsMost(16_000)]).toEqual([6, 3, F.CARTS_MOST]);
    const { y } = player(160);
    const r = route(y);
    r.carts = 5;
    expect(F.cartRefusal(y, r.id, 1e9)).toBeNull();
    expect(F.nextCart(r)).toBe(F.cartPrice(5));
    r.carts = 6;
    expect(F.nextCart(r)).toBeNull();
    expect(F.cartRefusal(y, r.id, 1e9)).toBe("A route of 160 tiles has at most 6 carts: one more would wait in line");
    expect(F.buyCart(y, r.id, 1e9, F.cartPrice(6) ?? 0)).toEqual({
      ok: false,
      why: "A route of 160 tiles has at most 6 carts: one more would wait in line",
    });
    expect(F.cartsMostWords(16_000)).toBe(`A route has at most ${F.CARTS_MOST} carts`);
  });
});

describe("a short route", () => {
  it("has its carts that would come closer together than a stand wait in a line at the loading dock behind the one standing: one stands at each end at a time, and they leave a stand apart", () => {
    // 16 tiles: a second each way, so three carts would come 4 seconds apart.
    const r = { length: 16, carts: F.cartsMost(16) };
    const round = r.carts * F.CART_STANDS;
    expect([r.carts, F.roundTrip(r.length) * 10 < round]).toEqual([3, true]);
    const seen = ends(r, round);
    expect(seen.every((s) => s.loading.length === 1 && s.far.length <= 1)).toBe(true);
    // Waiting behind the one standing for the rest of the round, and never two in one place in the line.
    expect(Math.max(...seen.flatMap((s) => s.behind))).toBe(1);
    expect(
      seen.every((s) => new Set(s.behind.filter((b) => b > 0)).size === s.behind.filter((b) => b > 0).length),
    ).toBe(true);
    // A cart leaves where it is at the loading dock and not on its way back: at the start of its round.
    const leaves = Array.from({ length: r.carts }, (_, c) =>
      seen.findIndex((_s, t) => {
        const p = F.cartAt({ ...r, since: 0 }, c, t);
        return p.along === 0 && !p.back;
      }),
    );
    expect(leaves).toEqual([0, 50, 100]);
    expect(F.cartEvery(r.length, r.carts)).toBe(5);
  });

  it("keeps the line however many carts it holds from before the most was known: ten carts on 16 tiles leave 5 seconds apart, nine waiting", () => {
    const r = { length: 16, carts: 10 };
    const seen = ends(r, 10 * F.CART_STANDS);
    expect(seen.every((s) => s.loading.length === 1 && s.far.length <= 1)).toBe(true);
    expect(Math.max(...seen.flatMap((s) => s.behind))).toBe(8);
    expect(F.cartEvery(r.length, r.carts)).toBe(5);
  });

  it("gives the cart dock its loads a stand apart, the rules moving them by the same line", () => {
    const { y } = player(16);
    const r = route(y);
    r.carts = 3;
    const arrived: number[] = [];
    run(y, r.since - y.tick);
    for (let k = 0; k < 600; k++) {
      while (F.ringSize(r, F.WAITING) < 10) F.push(r, F.WAITING, F.item("resin"));
      const before = [0, 1, 2].map((c) => F.ringSize(r, 1 + c));
      F.step(y);
      if ([0, 1, 2].some((c) => (before[c] ?? 0) > 0 && F.ringSize(r, 1 + c) === 0)) arrived.push(y.tick - r.since);
    }
    expect(arrived.length).toBeGreaterThan(8);
    expect(arrived.slice(1).map((t, k) => t - (arrived[k] ?? 0))).toEqual(arrived.slice(1).map(() => F.CART_STANDS));
  });
});
