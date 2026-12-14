/**
 * Routes and carts (`src/routes.ts`): what a loading dock takes goes by cart, in
 * the order it came, to the cart dock at the route's other end; carts go by a timetable, a pure
 * function of the route and the clock, equal to the state's own after any catching up; the far end
 * full, no cart free, a dock taken up, a state kept with goods on the road, more carts bought; and an
 * outpost has no cart stop.
 */
import { describe, expect, it } from "bun:test";

import { CASE_LAND } from "../review/cases.ts";
import { sitedLand } from "../review/sited.ts";
import * as F from "../src/index.ts";
import { ORDER } from "../src/kinds/rings.ts";
import { LAND, player, route, run, SITE } from "./routed.ts";
import { give, must } from "./yards.ts";

/** A review land of 200 by 120 with the homestead's stamp at column `x`. */
const stampedAt = (x: number): F.Land => sitedLand({ w: 200, h: 120, ring: 1, at: [x, 30], seed: 9 }).land;

/** Tiles of a yard's owned plots with nothing on or under them, four apart. */
const free = (y: F.Yard): number[] =>
  Array.from(y.kind.keys()).filter(
    (i) =>
      (i % y.land.w) % 4 === 0 &&
      Math.floor(i / y.land.w) % 4 === 0 &&
      y.kind[i] === F.NONE &&
      y.land.deposit[i] === F.NONE &&
      y.land.water[i] === 0 &&
      y.plots.some((p) => p === y.land.plot[i]),
  );

/** Whether each dock is open to a player: 1 or 0 (-1 for no state). */
const docks = (z: F.Yard | null | undefined): number[] => [F.LOADING, F.CARTDOCK].map((k) => z?.open.kinds[k] ?? -1);

/** How many things come through a route of 2,400 tiles into the depot in 36,000 ticks, the loading dock full at the start; `awake`: nothing ever waits. */
const through = (awake: boolean): number => {
  const { y } = player(2400, true);
  const r = route(y);
  while (F.ringSize(r, F.WAITING) < F.CART_HOLDS) F.push(r, F.WAITING, F.item("resin"));
  for (let k = 0; k < 36_000; k++) {
    F.step(y);
    // Nothing ever waits: every piece looks again each tick.
    if (awake) for (const z of F.yardsOf(y)) z.wire?.waiting.fill(0);
  }
  return y.depot[F.item("resin")] ?? 0;
};

describe("the docks", () => {
  it("both come with a player's first outpost and the cart dock goes with their last; the loading dock alone opens with tier 2's commission", () => {
    const early = F.create({ seed: 3, tier: 2 });
    expect(docks(early)).toEqual([0, 0]);
    const y = F.create({ seed: 3, tier: 8 });
    expect(docks(y)).toEqual([1, 0]);
    const [dx, dz] = y.land.depot;
    expect(give(y, { do: "build", kind: "cartdock", x: dx - 4, y: dz + 4, dir: 0 })).toMatchObject({
      refused: "cannot_build",
    });
    F.addOutpost(y, LAND, SITE);
    expect(docks(y)).toEqual([1, 1]);
    expect(docks(F.decode(F.encode(y), new Map([[LAND.id ?? "", LAND]])))).toEqual([1, 1]);
    F.reopen(y);
    expect(docks(y)).toEqual([1, 1]);
    expect(F.giveUpOutpost(y, SITE)).toBeNull();
    expect(docks(y)).toEqual([1, 0]);
  });

  it("come and go without taking from what endless research has raised (tier 10's tracks)", () => {
    const y = F.create({ seed: 3, tier: 8 });
    y.launches.levels.fill(2);
    F.reopen(y);
    const raised = F.TRACKS.map((t) => y.open[t.raises]);
    F.addOutpost(y, LAND, SITE);
    expect([docks(y), F.TRACKS.map((t) => y.open[t.raises])]).toEqual([[1, 1], raised]);
    expect(F.giveUpOutpost(y, SITE)).toBeNull();
    expect([docks(y), F.TRACKS.map((t) => y.open[t.raises])]).toEqual([[1, 0], raised]);
  });
});

describe("the count rule", () => {
  it("an outpost is not given up while it would leave more routes between the player's yards than the rest allow; with them taken up, it is", () => {
    const y = F.create({ seed: 3, tier: 5 });
    const o = F.addOutpost(y, LAND, SITE);
    F.addOutpost(y, LAND, SITE + 1);
    // Sixteen routes from the first outpost home, all that two outposts allow; the second holds only its house.
    // The next empty tile of a yard a dock of `kind` may stand on, row by row.
    const spot = (z: F.Yard, kind: F.Kind): number =>
      Array.from(z.kind.keys()).find(
        (i) => z.kind[i] === F.NONE && F.refusal(z, kind, i % z.land.w, Math.floor(i / z.land.w), Infinity) === null,
      ) ?? -1;
    const drops: number[] = [];
    for (let k = 0; k < 2 * F.ROUTES_EACH; k++) {
      const load = spot(o, F.LOADING);
      must(y, { do: "build", kind: "loading", x: load % o.land.w, y: Math.floor(load / o.land.w), dir: 0, site: SITE });
      const drop = spot(y, F.CARTDOCK);
      must(y, { do: "build", kind: "cartdock", x: drop % y.land.w, y: Math.floor(drop / y.land.w), dir: 0 });
      expect(F.joinDocks(y, { from: SITE, load, to: null, drop }, 500)).toBeNull();
      drops.push(drop);
    }
    expect(F.giveUpOutpost(y, SITE + 1)).toBe(
      "Take up 8 routes between your yards first: you may have 8 for each outpost you hold",
    );
    for (const drop of drops.slice(0, 7)) must(y, { do: "remove", x: drop % y.land.w, y: Math.floor(drop / y.land.w) });
    expect(F.giveUpOutpost(y, SITE + 1)).toBe(
      "Take up 1 route between your yards first: you may have 8 for each outpost you hold",
    );
    must(y, { do: "remove", x: (drops[7] ?? 0) % y.land.w, y: Math.floor((drops[7] ?? 0) / y.land.w) });
    expect([F.giveUpOutpost(y, SITE + 1), y.outposts.length, y.routes.length]).toEqual([null, 1, F.ROUTES_EACH]);
  });
});

describe("a route", () => {
  it("takes what the loading dock takes, by cart, to the cart dock and on, in the order it came", () => {
    const { y, crate } = player();
    const r = route(y);
    expect([r.carts, F.oneWay(r.length)]).toEqual([F.CARTS_FIRST, 100]);
    run(y, 3000);
    expect(F.held(y.holders, F.holderOf(y, crate), F.item("resin"))).toBeGreaterThan(0);
    // The order kept: three things put on its waiting ring come off the cart dock's in that order.
    const order = [F.item("plank"), F.item("ore"), F.item("clay")];
    const fresh = player();
    const q = route(fresh.y);
    while (F.ringSize(q, F.WAITING) > 0) F.shift(q, F.WAITING);
    for (const n of order) F.push(q, F.WAITING, n);
    // A route of no gatherer's things now: the gatherer taken up.
    must(fresh.y, { do: "remove", x: 19, y: 18, site: SITE });
    const seen: number[] = [];
    // Its carts begin three minutes after the join (`CARTS_WAIT`).
    for (let k = 0; k < F.CARTS_WAIT + 400 && seen.length < 3; k++) {
      F.step(fresh.y);
      const out = fresh.y.holders.stock;
      const got = order.filter(
        (n) => (out[F.holderOf(fresh.y, fresh.crate) * F.ITEM_COUNT + n] ?? 0) > 0 && !seen.includes(n),
      );
      seen.push(...got);
    }
    expect(seen).toEqual(order);
  });

  it("has its carts where a page says at a moment of Leaf's clock, from the route as a mark says it, and between ticks between their places", () => {
    const mark = { length: 9_000, carts: 3, since: 1_800_000_000_000 };
    for (const c of [0, 1, 2])
      for (const tick of [0, 1, 777, F.oneWay(mark.length) + 5]) {
        const at = mark.since + tick * F.TICK_MS;
        expect(F.cartAtTime(mark, c, at)).toEqual(F.cartAt({ ...mark, since: 0 }, c, tick));
      }
    // Half a tick on, half way on.
    const [now, next, half] = [10, 11, 10.5].map((tick) => F.cartAtTime(mark, 0, mark.since + tick * F.TICK_MS));
    expect(half?.along).toBeCloseTo(((now?.along ?? 0) + (next?.along ?? 0)) / 2, 9);
  });

  it("is on the player's postcard for everyone's map: from the outpost's site to the home, as long, with its carts and when they began", () => {
    const { y } = player(9_000);
    const r = route(y);
    expect(F.postcard(y).carts).toEqual([
      { from: SITE, length: 9_000, carts: r.carts, since: F.routeSince(y, r.since) },
    ]);
  });

  it("has its carts where the timetable says, and the same loads however its ticks are cut up and kept", () => {
    const { y } = player(240);
    const r = route(y);
    const way = F.oneWay(r.length);
    // Leaving; standing at the cart dock as its load comes off (`cart-stands.test.ts`); the second cart half a round behind, just setting off back.
    expect(F.cartAt(r, 0, r.since)).toEqual({ along: 0, back: false, stand: null, behind: 0 });
    expect(F.cartAt(r, 0, r.since + way)).toEqual({ along: 1, back: false, stand: 0, behind: 0 });
    expect(F.cartAt(r, 1, r.since)).toEqual({ along: 1, back: true, stand: null, behind: 0 });
    const lands = new Map([[LAND.id ?? "", LAND]]);
    const sliced = F.decode(F.encode(y), lands);
    if (!sliced) throw new Error("does not read");
    run(y, 2500);
    let cut = sliced;
    for (let k = 0; k < 5; k++) {
      run(cut, 500);
      cut = F.decode(F.encode(cut), lands) ?? cut;
    }
    expect(F.check(cut)).toBe(F.check(y));
    expect(F.encode(cut)).toBe(F.encode(y));
  });

  it("wakes what waits on a full loading dock as a cart takes its load: as much comes through in 36,000 ticks as when nothing ever waits", () => {
    const [slept, never] = [through(false), through(true)];
    expect(never).toBeGreaterThan(F.CART_HOLDS);
    expect(slept).toBe(never);
  });

  it("keeps the thing its cart dock holds ready while the way ahead is full, kept and read back, and caught up in slices", () => {
    const { y } = player();
    const [dx, dz] = y.land.depot;
    must(y, { do: "remove", x: dx - 3, y: dz + 4 });
    run(y, F.CARTS_WAIT + 600);
    const dock = F.holderOf(y, F.at(y, dx - 4, dz + 4));
    expect(y.holders.out[dock]).toBe(F.item("resin"));
    const lands = new Map([[LAND.id ?? "", LAND]]);
    const back = F.decode(F.encode(y), lands);
    expect(back && F.check(back)).toBe(F.check(y));
    let cut = back ?? y;
    run(y, 1000);
    for (let k = 0; k < 5; k++) {
      run(cut, 200);
      cut = F.decode(F.encode(cut), lands) ?? cut;
    }
    expect(F.check(cut)).toBe(F.check(y));
  });

  it("gives things on in the order they were taken: a later cart's load waits while an earlier one is still aboard", () => {
    const { y } = player();
    const [dx, dz] = y.land.depot;
    // Nothing but what the test puts in, and nothing taken from the cart dock: the gatherer and the crate taken up.
    must(y, { do: "remove", x: 19, y: 18, site: SITE });
    must(y, { do: "remove", x: dx - 3, y: dz + 4 });
    const r = route(y);
    while (F.ringSize(r, F.ARRIVED) < F.CART_HOLDS) F.push(r, F.ARRIVED, F.item("resin"));
    const sent = (thing: number): void => {
      while (F.ringSize(r, F.WAITING) < F.CART_HOLDS) F.push(r, F.WAITING, thing);
      while (F.ringSize(r, F.WAITING) > 0) F.step(y);
    };
    // Planks leave on one cart and find the far end full; ore leaves on the next.
    sent(F.item("plank"));
    sent(F.item("ore"));
    // Then the far end takes all that comes: the order it comes in.
    const seen: number[] = [];
    for (let k = 0; k < 1200; k++) {
      F.step(y);
      while (F.ringSize(r, F.ARRIVED) > 0) {
        const n = F.shift(r, F.ARRIVED);
        if (n !== F.item("resin") && seen.at(-1) !== n) seen.push(n);
      }
    }
    expect(seen).toEqual([F.item("plank"), F.item("ore")]);
  });

  it("changes the landing without losing a loaded cart, the queue or the first item in hand, even on a swap", () => {
    const { y, ends } = player();
    const [dx, dz] = y.land.depot;
    const x = dx + 4;
    const z = dz + 4;
    const next = F.at(y, x, z);
    must(y, { do: "build", kind: "cartdock", x, y: z, dir: 0 });
    expect(F.removedByUndo(y)).toEqual([next]);
    const first = route(y);
    F.buyCart(y, first.id, 1e9, F.cartPrice(2) ?? 0);
    F.push(first, 1, F.item("resin"));
    F.push(first, ORDER, 0);
    F.push(first, F.ARRIVED, F.item("ore"));
    y.holders.out[F.holderOf(y, ends.drop)] = F.item("plank");
    const act = { do: "changeDock", route: first.id, drop: { x, y: z }, swap: null } as const;
    must(y, { ...F.writeAct(act), site: SITE });
    expect(route(y)).toEqual({ ...first, drop: next });
    const held = (i: number) => y.holders.out[F.holderOf(y, i)];
    expect([held(ends.drop), held(next)]).toEqual([F.NONE, F.item("plank")]);
    must(y, { do: "build", kind: "loading", x: 20, y: 20, dir: 0, site: SITE });
    expect(F.joinDocks(y, { ...ends, load: 20 * LAND.w + 20 }, 250)).toBeNull();
    const other = y.routes[1];
    if (!other) throw Error("missing second route");
    y.holders.out[F.holderOf(y, ends.drop)] = F.item("coal");
    const back = { ...act, drop: { x: dx - 4, y: dz + 4 } };
    expect(give(y, F.writeAct(back))).toMatchObject({ refused: "cannot_change_dock" });
    expect(route(y).drop).toBe(next);
    must(y, F.writeAct({ ...back, swap: other.id }));
    expect([held(ends.drop), held(next)]).toEqual([F.item("plank"), F.item("coal")]);
    expect(y.routes).toEqual([first, { ...other, drop: next }]);
    const read = F.decode(F.encode(y), new Map([[LAND.id ?? "", LAND]]));
    expect(read && F.check(read)).toBe(F.check(y));
  });

  it("moving a cart dock takes the route with it", () => {
    const { y, ends } = player();
    const [dx, dz] = y.land.depot;
    must(y, { do: "move", tiles: [ends.drop], turns: 0, x: dx + 4, y: dz + 4 });
    expect(route(y).drop).toBe(F.at(y, dx + 4, dz + 4));
  });

  it("moves with its home: the home's dock end moves with the dock, the length is the one given, carts and loads stay", () => {
    const { y } = player();
    const r = route(y);
    while (F.ringSize(r, F.WAITING) < 50) F.push(r, F.WAITING, F.item("plank"));
    F.buyCart(y, r.id, 1e9, F.cartPrice(2) ?? 0);
    // A move is refused without the routes' new lengths, which Leaf works out from the plan.
    expect(F.placeOn(y, CASE_LAND.land)).toEqual({ refused: "Your cart routes' new lengths are not known" });
    const placed = F.placeOn(y, CASE_LAND.land, null, [999]);
    if ("refused" in placed) throw new Error(placed.refused);
    const moved = placed.yard;
    const [after] = moved.routes;
    expect([after?.from, after?.load, after?.length, after?.carts, after && F.ringSize(after, F.WAITING)]).toEqual([
      SITE,
      r.load,
      999,
      F.CARTS_FIRST + 1,
      50,
    ]);
    expect(moved.kind[after?.drop ?? -1]).toBe(F.CARTDOCK);
    const back = F.decode(
      F.encode(moved),
      new Map([
        [LAND.id ?? "", LAND],
        [CASE_LAND.land.id ?? "", CASE_LAND.land],
      ]),
    );
    expect([back?.routes.length, back && F.check(back)]).toEqual([1, F.check(moved)]);
  });

  it("with the far end full, keeps its load on board", () => {
    const { y } = player();
    // Nothing takes from the cart dock: the crate it handed into taken up.
    const [dx, dz] = y.land.depot;
    must(y, { do: "remove", x: dx - 3, y: dz + 4 });
    run(y, 4000);
    const r = route(y);
    expect(F.ringSize(r, F.ARRIVED)).toBe(F.CART_HOLDS);
    expect(Array.from({ length: r.carts }, (_, c) => F.ringSize(r, 1 + c)).every((n) => n > 0)).toBe(true);
  });

  it("with no cart free, has the loading dock hold a cartload and take no more, its belt backing up", () => {
    const { y, o } = player();
    const r = route(y);
    // Just after a cart has left (one leaves every half round trip with two carts).
    while ((y.tick - r.since) % F.oneWay(r.length) !== 1) F.step(y);
    while (F.ringSize(r, F.WAITING) < F.CART_HOLDS) F.push(r, F.WAITING, F.item("resin"));
    run(y, 40);
    const gatherer = F.holderOf(o, F.at(o, 19, 18));
    expect([F.ringSize(r, F.WAITING), o.holders.out[gatherer]]).toEqual([F.CART_HOLDS, F.item("resin")]);
  });

  it("ends when a dock is taken up, what it carried lost", () => {
    const { y } = player();
    run(y, 300);
    must(y, { do: "remove", x: 20, y: 18, site: SITE });
    expect(y.routes).toEqual([]);
  });

  it("buys more carts, each dearer, to the most a route has", () => {
    const { y } = player();
    const name = route(y).id;
    expect(F.cartRefusal(y, name, 0)).toBe("Not enough Coins: 2,000 short");
    const bought = F.buyCart(y, name, 1e9, F.cartPrice(2) ?? 0);
    if (!bought.ok) throw new Error(bought.why);
    expect([route(y).carts, bought.coins.at(-1)?.amount]).toEqual([3, -(F.cartPrice(2) ?? 0)]);
    expect((F.cartPrice(3) ?? 0) > (F.cartPrice(2) ?? 0)).toBe(true);
    // 160 tiles: six carts leave a stand apart, and a seventh would only wait in line.
    route(y).carts = F.cartsMost(160);
    expect(F.cartRefusal(y, name, 1e9)).toBe("A route of 160 tiles has at most 6 carts: one more would wait in line");
  });

  it("buys a whole order from the outpost in one debit, at the sum of the individual prices", () => {
    const { y } = player();
    const r = route(y);
    y.till = F.MILLI * 30 + 1;
    const price = 2_000 + 2_100 + 2_210 + 2_320;
    expect(F.cartTotal(r, 4)).toBe(price);
    const command = F.readCommand(
      F.writeCommand({ do: "cart", route: r.id, count: 4, price, site: SITE, tick: y.tick }),
    );
    if (!command) throw new Error("No cart order");
    const bought = F.play(y, command, price - 30);
    if ("refused" in bought) throw new Error(bought.why);
    expect(bought.coins?.map((c) => c.amount)).toEqual([30, -price]);
    expect([y.till, r.carts, F.cartEvery(r.length, r.carts)]).toEqual([1, 6, 5]);
    const after = F.encode(y);
    expect(F.play(y, command)).toHaveProperty("refused");
    expect(F.encode(y)).toBe(after);
  });

  it("never buys part of a cart order or pays in the till for a refused order", () => {
    const { y } = player();
    const r = route(y);
    y.till = 10 * F.MILLI;
    const buy = { do: "cart", route: r.id, count: 3, price: 6_310, tick: y.tick } as const;
    const before = F.encode(y);
    expect(F.play(y, buy, buy.price - 11)).toHaveProperty("refused");
    expect(F.play(y, { ...buy, price: 2_000 })).toHaveProperty("refused");
    expect(F.play(y, { ...buy, count: 5 })).toHaveProperty("refused");
    expect(F.encode(y)).toBe(before);
    // A cart bought since the quote leaves room for three, but at a different price.
    expect(F.buyCart(y, r.id, 2_000, 2_000).ok).toBe(true);
    const changed = F.encode(y);
    expect(F.play(y, buy)).toHaveProperty("refused");
    expect(F.encode(y)).toBe(changed);
  });

  it("prices a full long route one cart at a time and rejects invalid quantities on the wire", () => {
    const { y } = player(8_000);
    const r = route(y);
    const count = F.CARTS_MOST - r.carts;
    const price = Array.from({ length: count }, (_, n) => F.cartPrice(r.carts + n) ?? 0).reduce((a, b) => a + b, 0);
    expect(F.cartTotal(r, count)).toBe(price);
    expect(F.cartTotal(r, count + 1)).toBeNull();
    for (const bad of [0, -1, 1.5, F.CARTS_MOST + 1, "2", null])
      expect(F.readCommand({ do: "cart", route: r.id, count: bad, price, tick: y.tick })).toBeNull();
    expect(F.buyCart(y, r.id, price, price, count).ok).toBe(true);
    expect(r.carts).toBe(F.CARTS_MOST);
  });

  it("buys a cart only at the price the player was shown: one that has moved since is refused, saying what it is now", () => {
    const { y } = player();
    const till = y.till;
    const name = route(y).id;
    expect(F.buyCart(y, name, 1e9, F.cartPrice(3) ?? 0)).toEqual({ ok: false, why: "The price is now 2,000 Coins" });
    expect([route(y).carts, y.till]).toEqual([F.CARTS_FIRST, till]);
    expect(F.cartRefusal(y, name, 1e9, F.cartPrice(2) ?? 0)).toBeNull();
  });

  it("buys a cart for the route of the name it was joined with: one ended between the card opening and the press is refused in words, nothing paid, and the route after it keeps its carts", () => {
    const { y, o } = player();
    // A second route after the first, at the same price: a loading dock and a cart dock of its own.
    const [dx, dz] = y.land.depot;
    must(y, { do: "build", kind: "loading", x: 30, y: 12, dir: 0, site: SITE });
    must(y, { do: "build", kind: "cartdock", x: dx - 2, y: dz + 4, dir: 0 });
    expect(
      F.joinDocks(y, { from: SITE, load: F.at(o, 30, 12), to: null, drop: F.at(y, dx - 2, dz + 4) }, 160),
    ).toBeNull();
    const [first, later] = y.routes;
    if (!first || !later) throw new Error("two routes");
    expect([first.id, later.id]).toEqual([0, 1]);
    // The first route's card holds its name; its loading dock is taken up meanwhile.
    must(y, { do: "remove", x: 20, y: 18, site: SITE });
    expect([y.routes.length, F.routeNamed(y, first.id)]).toEqual([1, undefined]);
    const till = y.till;
    expect(F.buyCart(y, first.id, 1e9, F.cartPrice(F.CARTS_FIRST) ?? 0)).toEqual({
      ok: false,
      why: "That route has ended",
    });
    expect([later.carts, y.till]).toEqual([F.CARTS_FIRST, till]);
    // By its own name, the later route is bought for.
    expect(F.buyCart(y, later.id, 1e9, F.cartPrice(F.CARTS_FIRST) ?? 0).ok).toBe(true);
    expect(later.carts).toBe(F.CARTS_FIRST + 1);
  });

  it("keeps its name across its home's move, which puts one loading dock's old tile on another's: a card held across the move buys for its own route, the other keeps its carts", () => {
    // Two lands of one width, the stamp two columns further east on the second: a dock moves two tiles on.
    const [here, there] = [stampedAt(40), stampedAt(42)];
    const y = F.create({ seed: 3, tier: 5, land: here });
    const o = F.addOutpost(y, LAND, SITE);
    const [dx, dz] = y.land.depot;
    // The card's route loads two tiles east of the other's.
    for (const [k, x] of [
      [0, dx + 5],
      [1, dx + 3],
    ] as const) {
      must(y, { do: "build", kind: "loading", x, y: dz + 5, dir: 0 });
      must(y, { do: "build", kind: "cartdock", x: 30 + 2 * k, y: 12, dir: 0, site: SITE });
      expect(
        F.joinDocks(y, { from: null, load: F.at(y, x, dz + 5), to: SITE, drop: F.at(o, 30 + 2 * k, 12) }, 160),
      ).toBeNull();
    }
    const [card, other] = y.routes;
    if (!card || !other) throw new Error("two routes");
    const placed = F.placeOn(y, there, null, [999, 999]);
    if ("refused" in placed) throw new Error(placed.refused);
    const [card2, other2] = placed.yard.routes;
    // The other route's loading dock now stands on the tile the card's stood on: a dock names neither.
    expect(other2 && F.dockOf(other2)).toEqual(F.dockOf(card));
    expect(F.buyCart(placed.yard, card.id, 1e9, F.cartPrice(F.CARTS_FIRST) ?? 0).ok).toBe(true);
    expect([card2?.id, card2?.carts, other2?.id, other2?.carts]).toEqual([
      card.id,
      F.CARTS_FIRST + 1,
      other.id,
      F.CARTS_FIRST,
    ]);
  });

  it("never gives a name again: not after its route ends, nor once the state is kept and read back", () => {
    const { y, o } = player();
    const [dx, dz] = y.land.depot;
    const join = (x: number, k: number): void => {
      must(y, { do: "build", kind: "loading", x, y: 12, dir: 0, site: SITE });
      must(y, { do: "build", kind: "cartdock", x: dx - 2 + 2 * k, y: dz + 4, dir: 0 });
      expect(
        F.joinDocks(y, { from: SITE, load: F.at(o, x, 12), to: null, drop: F.at(y, dx - 2 + 2 * k, dz + 4) }, 160),
      ).toBeNull();
    };
    join(30, 0);
    // Every route ended: the next is still named after them all.
    must(y, { do: "remove", x: 20, y: 18, site: SITE });
    must(y, { do: "remove", x: 30, y: 12, site: SITE });
    expect([y.routes.length, y.routesMade]).toEqual([0, 2]);
    const back = F.decode(F.encode(y), new Map([[LAND.id ?? "", LAND]]));
    if (!back) throw new Error("does not read back");
    expect([JSON.parse(F.encode(y)).v, back.routesMade]).toEqual([F.NAMED_ROUTES, 2]);
    const o2 = F.yardAt(back, SITE);
    if (!o2) throw new Error("no outpost");
    must(back, { do: "build", kind: "loading", x: 32, y: 12, dir: 0, site: SITE });
    must(back, { do: "build", kind: "cartdock", x: dx, y: dz + 4, dir: 0 });
    expect(
      F.joinDocks(back, { from: SITE, load: F.at(o2, 32, 12), to: null, drop: F.at(back, dx, dz + 4) }, 160),
    ).toBeNull();
    expect(back.routes.map((r) => r.id)).toEqual([2]);
  });

  it("is one of at most eight for each outpost", () => {
    const { y, o } = player();
    const [mine, theirs] = [free(y), free(o)];
    for (let r = 1; r <= F.ROUTES_EACH; r++) {
      const [load, drop] = [theirs[r] ?? 0, mine[r] ?? 0];
      must(y, { do: "build", kind: "loading", x: load % o.land.w, y: Math.floor(load / o.land.w), dir: 0, site: SITE });
      must(y, { do: "build", kind: "cartdock", x: drop % y.land.w, y: Math.floor(drop / y.land.w), dir: 0 });
      const why = F.joinDocks(y, { from: SITE, load, to: null, drop }, 100);
      expect(why).toBe(r < F.ROUTES_EACH ? null : "You may have 8 routes for each outpost you hold");
    }
    expect(y.routes.length).toBe(F.ROUTES_EACH);
  });

  it("is not a cart stop: an outpost has no depot for one to send to", () => {
    const { y } = player();
    const did = give(y, { do: "build", kind: "stop", x: 22, y: 22, dir: 0, site: SITE });
    expect("refused" in did && did.why).toBe("An outpost has no depot for a cart stop to send to");
  });
});

/** A player with an outpost, a loading dock there not yet joined, and at home cart docks on the first `n` free tiles. */
function sending(n: number) {
  const y = F.create({ seed: 3, tier: 5 });
  const o = F.addOutpost(y, LAND, SITE);
  must(y, { do: "build", kind: "loading", x: 20, y: 18, dir: 0, site: SITE });
  const drops = free(y).slice(1, 1 + n);
  for (const i of drops)
    must(y, { do: "build", kind: "cartdock", x: i % y.land.w, y: Math.floor(i / y.land.w), dir: 0 });
  return { y, o, load: F.at(o, 20, 18), drops };
}

describe("where a loading dock may send", () => {
  it("is every other yard of the player's, with all its docks, or why it cannot be", () => {
    const { y, load } = sending(0);
    expect(F.sendsFrom(y, SITE, load)).toEqual({
      why: null,
      yards: [{ site: null, docks: [], why: "Build a cart dock there first" }],
    });
    // Two cart docks at home: the first reading the yard row by row, then the other once the first has a route.
    const two = sending(2);
    const [first = 0, second = 0] = two.drops;
    expect(F.sendsFrom(two.y, SITE, two.load).yards).toEqual([{ site: null, docks: [first, second], why: null }]);
    const [a = 0, b = 0] = free(two.o).slice(1);
    for (const [dock, drop] of [
      [a, first],
      [b, second],
    ] as const) {
      must(two.y, {
        do: "build",
        kind: "loading",
        x: dock % two.o.land.w,
        y: Math.floor(dock / two.o.land.w),
        dir: 0,
        site: SITE,
      });
      expect(F.joinDocks(two.y, { from: SITE, load: dock, to: null, drop }, 100)).toBeNull();
      if (drop === first)
        expect(F.sendsFrom(two.y, SITE, two.load).yards).toEqual([{ site: null, docks: [first, second], why: null }]);
    }
    expect(F.sendsFrom(two.y, SITE, two.load).yards).toEqual([
      { site: null, docks: [first, second], why: "Every cart dock there has a route already" },
    ]);
  });

  it("is nowhere, saying why, from a tile with no loading dock, from one with a route already, and past the most routes", () => {
    const { y, o, ends } = player();
    expect(F.sendsFrom(y, SITE, F.at(o, 2, 2)).why).toBe("There is no loading dock there");
    expect(F.sendsFrom(y, SITE, ends.load).why).toBe("That dock has a route already");
    y.routes = Array.from({ length: F.ROUTES_EACH }, () => route(y));
    const another = free(o)[1] ?? 0;
    must(y, {
      do: "build",
      kind: "loading",
      x: another % o.land.w,
      y: Math.floor(another / o.land.w),
      dir: 0,
      site: SITE,
    });
    expect(F.sendsFrom(y, SITE, another).why).toBe("You may have 8 routes for each outpost you hold");
  });
});
