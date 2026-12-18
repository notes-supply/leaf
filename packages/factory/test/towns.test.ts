/**
 * Routes to towns (`src/towns.ts`, `src/routes.ts`): a loading dock in the home sends by cart to a
 * town's square along a road as long as Leaf says; the town takes each thing as the depot does; Leaf
 * tells the roads as it opens the yard; a town's route is kept and read back; carts are bought by a
 * command at the price shown.
 */
import { describe, expect, it } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { LAND, SITE } from "./routed.ts";
import { give, must } from "./yards.ts";

/** The towns Leaf tells: town 0 not joined by road, town 1 at 1,600 tiles, town 2 at 3,200. */
const WAYS = [null, 1_600, 3_200];
const TOWNS: F.Towns = { names: ["Guild Town", "Saltby", "Windhill"], ways: WAYS, orders: [] };

/** A home past tier 2's commission, told the roads, with a loading dock east of the depot. Says it and the dock's tile. */
function home(): { readonly y: F.Yard; readonly dock: readonly [number, number] } {
  const y = F.create({ seed: 3, tier: 3 });
  y.towns = TOWNS;
  const [dx, dz] = y.land.depot;
  const dock = [dx + 4, dz] as const;
  must(y, { do: "build", kind: "loading", x: dock[0], y: dock[1], dir: 0 });
  return { y, dock };
}
/** Tiles of the home's owned plots with nothing on or under them, three apart. */
const free = (y: F.Yard): [number, number][] =>
  Array.from(y.kind.keys())
    .filter(
      (i) =>
        (i % y.land.w) % 3 === 0 &&
        Math.floor(i / y.land.w) % 3 === 0 &&
        y.kind[i] === F.NONE &&
        y.land.deposit[i] === F.NONE &&
        y.land.water[i] === 0 &&
        y.plots.some((p) => p === y.land.plot[i]),
    )
    .map((i) => [i % y.land.w, Math.floor(i / y.land.w)]);
const ctx = (now: number, world?: Ctx["world"]): Ctx => ({
  now,
  player: { id: "p", guest: false },
  seed: 0,
  room: 0,
  awards: [],
  postcards: {},
  ...(world === undefined ? {} : { world }),
});

describe("a route to a town", () => {
  it("is joined from a loading dock in the home by a command, as long as the road Leaf told of, its carts beginning three minutes on", () => {
    const { y, dock } = home();
    must(y, { do: "send", town: 1, x: dock[0], y: dock[1] });
    const r = y.routes[0];
    expect([r?.town, r?.length, r?.to, r?.drop, r?.since]).toEqual([1, 1_600, null, -1, y.tick + F.CARTS_WAIT]);
    expect(F.routeAt(y, F.at(y, dock[0], dock[1]), true)).toBe(r ?? null);
  });

  it("is refused, saying why: no road told of, a dock with a route already, no loading dock, an outpost's dock, and past the most a player may have", () => {
    const { y, dock } = home();
    const send = (town: number, at = dock) => give(y, { do: "send", town, x: at[0], y: at[1] });
    expect(send(0)).toMatchObject({ refused: "cannot_send", why: "No road joins your home to that town" });
    expect(send(9)).toMatchObject({ why: "No road joins your home to that town" });
    expect(send(1, [dock[0] + 2, dock[1]])).toMatchObject({ why: "There is no loading dock there" });
    must(y, { do: "send", town: 1, x: dock[0], y: dock[1] });
    expect(send(2)).toMatchObject({ why: "That dock has a route already" });
    const o = F.addOutpost(y, LAND, SITE);
    must(y, { do: "build", kind: "loading", x: 20, y: 18, dir: 0, site: SITE });
    expect(give(y, { do: "send", town: 1, x: 20, y: 18, site: SITE })).toMatchObject({
      why: "Only your home's loading docks send to towns",
    });
    expect(o.routes.length).toBe(1);
    const [more, last] = [free(y).slice(0, F.TOWN_ROUTES - 1), free(y)[F.TOWN_ROUTES - 1] ?? [0, 0]];
    for (const [x, z] of more) {
      must(y, { do: "build", kind: "loading", x, y: z, dir: 0 });
      must(y, { do: "send", town: 2, x, y: z });
    }
    must(y, { do: "build", kind: "loading", x: last[0], y: last[1], dir: 0 });
    expect(give(y, { do: "send", town: 1, x: last[0], y: last[1] })).toMatchObject({
      why: `You may have ${F.TOWN_ROUTES} routes to towns`,
    });
  });

  it("carries what the dock takes to the town, which takes each thing as the depot does: into its books and its till at the depot's worth", () => {
    const { y, dock } = home();
    must(y, { do: "send", town: 1, x: dock[0], y: dock[1] });
    const r = y.routes[0];
    if (!r) throw new Error("no route");
    const plank = F.item("plank");
    for (let k = 0; k < 150; k++) F.push(r, F.WAITING, plank);
    const [had, till] = [y.depot[plank] ?? 0, y.till];
    // Not yet there one stand before its first cart arrives; all of it there one tick after.
    const arrives = F.CARTS_WAIT + F.oneWay(r.length);
    while (y.tick < r.since + F.oneWay(r.length) - 1) F.step(y);
    expect(y.depot[plank] ?? 0).toBe(had);
    F.step(y);
    expect([(y.depot[plank] ?? 0) - had, F.ringSize(r, F.WAITING)]).toEqual([150, 0]);
    expect(y.till - till).toBeGreaterThanOrEqual(150 * F.arrivalOf(plank, y.open.tier));
    expect(arrives).toBe(F.CARTS_WAIT + 1_000);
  });

  it("ends when its loading dock is taken up, and only then", () => {
    const { y, dock } = home();
    must(y, { do: "send", town: 2, x: dock[0], y: dock[1] });
    for (let k = 0; k < 600; k++) F.step(y);
    expect(y.routes.length).toBe(1);
    must(y, { do: "remove", x: dock[0], y: dock[1], id: "lift" });
    expect(y.routes).toEqual([]);
    must(y, { do: "undo", entry: "lift", id: "restore" });
    expect([y.kind[F.at(y, ...dock)], y.routes]).toEqual([F.LOADING, []]);
    must(y, { do: "redo", entry: "restore" });
    expect([y.kind[F.at(y, ...dock)], y.routes]).toEqual([F.NONE, []]);
  });

  it("is kept with its town and read back the same, as the newest version; a state with no route to a town is kept as before", () => {
    const { y, dock } = home();
    const before = JSON.parse(F.encode(y)).v;
    must(y, { do: "send", town: 2, x: dock[0], y: dock[1] });
    const r = y.routes[0];
    if (!r) throw new Error("no route");
    F.push(r, F.WAITING, F.item("glass"));
    const text = F.encode(y);
    expect(JSON.parse(text).v).toBe(F.TO_TOWNS);
    expect(before).toBeLessThan(F.TO_TOWNS);
    const back = F.decode(text);
    expect(back?.routes.map((q) => [q.id, q.town, q.to, q.drop, q.length, F.ringSize(q, F.WAITING)])).toEqual([
      [0, 2, null, -1, 3_200, 1],
    ]);
    expect(back && F.check(back)).toBe(F.check(y));
    expect(F.keptLater(text)).toBe(false);
    expect(F.keptLater(JSON.stringify({ ...JSON.parse(text), v: F.JOINED_MACHINES + 1 }))).toBe(true);
  });

  it("buys another cart by a command at the price shown, and refuses one at a price moved since", () => {
    const { y, dock } = home();
    must(y, { do: "send", town: 1, x: dock[0], y: dock[1] });
    y.till = 1_000_000 * F.MILLI;
    const price = F.cartPrice(F.CARTS_FIRST) ?? 0;
    expect(give(y, { do: "cart", route: 0, price: price + 10 })).toMatchObject({
      refused: "cannot_buy_cart",
      why: `The price is now ${price.toLocaleString("en-GB")} Coins`,
    });
    const did = give(y, { do: "cart", route: 0, price });
    expect("refused" in did).toBe(false);
    expect(y.routes[0]?.carts).toBe(F.CARTS_FIRST + 1);
    expect(give(y, { do: "cart", route: 7, price })).toMatchObject({ why: "That route has ended" });
  });
});

describe("Leaf telling the towns", () => {
  it("keeps the roads, goods and deliveries as new regions add towns", () => {
    const { y, dock } = home();
    const town = 256;
    const names = Array.from({ length: town + 1 }, (_, i) => `Town ${i}`);
    const ways = names.map((_, i) => 100 + i);
    const builds = names.map(() => ["pipe"]);
    F.FACTORY.advance(y, ctx(y.at, { names, ways, builds }));
    must(y, { do: "send", town, x: dock[0], y: dock[1] });
    y.built = [{ town, sold: F.untally({ pipe: 5 }, 5) }];
    const kept = F.decode(F.encode(y));
    expect(kept?.routes[0]?.town).toBe(town);
    expect(kept?.built[0]?.sold[F.item("pipe")]).toBe(5);
    const shown = F.decode(F.FACTORY.view(y, ctx(y.at)).yard);
    expect(shown?.towns.names).toEqual(names);
    expect(shown?.towns.ways).toEqual(ways);
    expect(shown?.towns.builds?.[town]).toEqual([F.item("pipe")]);
  });

  it("as it opens the yard: the roads it says, or, saying none, the roads told before; never kept, always shown", () => {
    const y = F.create({ seed: 3, tier: 3 });
    expect(y.towns.ways).toEqual([]);
    F.FACTORY.advance(y, ctx(y.at, { names: TOWNS.names, ways: WAYS }));
    expect(y.towns).toEqual(TOWNS);
    F.FACTORY.advance(y, ctx(y.at));
    expect(y.towns).toEqual(TOWNS);
    // Never kept: read back, a yard is told again; a page is told them, its owner's and a visitor's.
    expect(F.decode(F.encode(y))?.towns).toEqual(F.NO_TOWNS);
    const shown = F.FACTORY.view(y, ctx(y.at));
    expect(F.decode(shown.yard)?.towns).toEqual(TOWNS);
    expect(JSON.parse(shown.yard).v).toBe(JSON.parse(F.encode(y)).v);
    const visit = F.FACTORY.visit?.(y, ctx(y.at));
    expect(visit && F.decode(visit.yard)?.towns).toEqual(TOWNS);
  });
});

/** Runs the yard until its first cart has reached the square. */
const arrived = (y: F.Yard, r: F.Route): void => {
  while (y.tick <= r.since + F.oneWay(r.length)) F.step(y);
};

describe("a town's order", () => {
  /** Saltby's order 4, told as Leaf tells it: 40 pipes, 20 pots and 10 lanterns, a quarter of each from one member; order 3 wanted glass. */
  const ORDERED = {
    names: TOWNS.names,
    ways: WAYS,
    orders: [
      null,
      { n: 4, want: { pipe: 40, pot: 20, lantern: 10 }, cap: { pipe: 10, pot: 5, lantern: 3 }, last: ["glass"] },
    ],
  };
  it("sends a finished line in one command, down to the good on the replaced belt", () => {
    const { y, dock } = home();
    F.FACTORY.advance(y, ctx(y.at, ORDERED));
    const pipe = F.item("pipe");
    expect(F.buyerFor(y, [F.item("glass")])).toBeNull();
    expect(F.buyerFor(y, [pipe])).toMatchObject({ name: "Saltby", left: 10, each: 1 });
    const x = dock[0] + 1,
      z = dock[1],
      i = F.at(y, x, z);
    must(y, { do: "build", kind: "belt", x, y: z, dir: 0 });
    y.item[i] = pipe;
    const price = F.priceAt(y, F.LOADING, x, z);
    const send = { do: "dispatch", x, y: z, town: 1, order: 4, item: "pipe", price };
    const before = F.encode(y);
    for (const bad of [{ order: 3 }, { price: price + 1 }, { town: 0 }, { item: "pot" }]) {
      expect(give(y, { ...send, ...bad })).toMatchObject({ refused: "cannot_send" });
      expect(F.encode(y)).toBe(before);
    }
    const result = give(y, send);
    if ("refused" in result) throw new Error(result.why);
    expect((result.coins ?? []).reduce((sum, c) => sum + c.amount, 0)).toBe(-price);
    expect(y.kind[i]).toBe(F.LOADING);
    expect(y.item[i]).toBe(F.NONE);
    const saved = F.decode(F.encode(y));
    const route = saved?.routes[0];
    if (!saved || !route) throw new Error("Missing shipment");
    expect(F.ringSize(route, F.WAITING)).toBe(1);
    arrived(saved, route);
    expect(F.gaveTo(saved, 1, 4)[pipe]).toBe(1);
    expect(F.buyerFor(saved, [pipe])?.left).toBe(9);
  });

  it("uses a free dock once, and prefers a standing buyer to another order", () => {
    const { y, dock } = home();
    F.FACTORY.advance(y, ctx(y.at, { ...ORDERED, builds: [[], [], ["pot"]] }));
    const pot = F.item("pot");
    expect(F.buyerFor(y, [pot])).toMatchObject({
      name: "Windhill",
      left: null,
      each: (F.arrivalOf(pot, y.open.tier) * 2) / F.MILLI,
    });
    const send = { do: "dispatch", x: dock[0], y: dock[1], town: 2, order: null, item: "pot", price: 0 };
    expect(give(y, send)).toMatchObject({ coins: [] });
    expect(give(y, send)).toMatchObject({ refused: "cannot_send" });
    expect(y.routes).toHaveLength(1);
  });

  /** A home told Saltby's order, sending to Saltby, its carts begun; its first route. */
  function sending(): { readonly y: F.Yard; readonly r: F.Route } {
    const { y, dock } = home();
    F.FACTORY.advance(y, ctx(y.at, ORDERED));
    must(y, { do: "send", town: 1, x: dock[0], y: dock[1] });
    const r = y.routes[0];
    if (!r) throw new Error("no route");
    return { y, r };
  }

  it("counts what it wants as the player's gift, up to the most one member may give; past that, the town buys it as the depot does", () => {
    const { y, r } = sending();
    for (let k = 0; k < 12; k++) F.push(r, F.WAITING, F.item("pipe"));
    for (let k = 0; k < 4; k++) F.push(r, F.WAITING, F.item("lantern"));
    const sold = y.depot[F.item("pipe")] ?? 0;
    arrived(y, r);
    const gave = F.gaveTo(y, 1, 4);
    expect([gave[F.item("pipe")], gave[F.item("lantern")]]).toEqual([10, 3]);
    expect([(y.depot[F.item("pipe")] ?? 0) - sold, y.depot[F.item("lantern")] ?? 0]).toEqual([2, 1]);
  });

  it("buys the goods of the order before it as the depot does, so loads on the road when an order fills sell as they would have", () => {
    const { y, r } = sending();
    for (let k = 0; k < 5; k++) F.push(r, F.WAITING, F.item("glass"));
    arrived(y, r);
    expect([y.depot[F.item("glass")] ?? 0, F.gaveTo(y, 1, 4)[F.item("glass")]]).toEqual([5, 0]);
  });

  it("buys a good it is not asking for at half the depot's worth: never stuck, nothing lost, and none of it toward the bar", () => {
    const { y, r } = sending();
    for (const name of ["pot", "plank", "pot"] as const) F.push(r, F.WAITING, F.item(name));
    const [till, planks] = [y.till, y.depot[F.item("plank")] ?? 0];
    arrived(y, r);
    const aboard = Array.from({ length: r.carts }, (_, c) => F.ringSize(r, 1 + c)).reduce((a, b) => a + b);
    expect([aboard, F.ringSize(r, F.WAITING)]).toEqual([0, 0]);
    expect(F.gaveTo(y, 1, 4)[F.item("pot")]).toBe(2);
    expect([F.gaveTo(y, 1, 4)[F.item("plank")], (y.depot[F.item("plank")] ?? 0) - planks]).toEqual([0, 0]);
    expect(F.townAsks(y, 1, F.item("plank"))).toBe(false);
    // The plank's half, beside whatever the yard's own work paid the till meanwhile.
    expect(y.till - till).toBeGreaterThanOrEqual(Math.floor(F.arrivalOf(F.item("plank"), y.open.tier) / 2));
  });

  it("changes the check when Leaf tells the yard of a town's next order, so a page on the old one asks for the new state", () => {
    const { y } = sending();
    const before = F.check(y);
    F.FACTORY.advance(y, ctx(y.at, ORDERED));
    expect(F.check(y)).toBe(before);
    const next = { n: 5, want: { plank: 50 }, cap: { plank: 13 }, last: ["pipe", "pot", "lantern"] };
    F.FACTORY.advance(y, ctx(y.at, { ...ORDERED, orders: [null, next] }));
    expect(F.check(y)).not.toBe(before);
  });

  it("is kept with what the player gave, read back the same as version 26, and the postcard tells Leaf the gifts", () => {
    const { y, r } = sending();
    for (let k = 0; k < 3; k++) F.push(r, F.WAITING, F.item("pipe"));
    arrived(y, r);
    const text = F.encode(y);
    expect(JSON.parse(text).v).toBe(F.TOWN_GIFTS);
    const back = F.decode(text);
    expect(back && F.gaveTo(back, 1, 4)[F.item("pipe")]).toBe(3);
    expect(back?.towns.orders[1]?.cap[F.item("pipe")]).toBe(10);
    expect(back && F.check(back)).toBe(F.check(y));
    expect(F.postcard(y).gifts).toEqual([{ town: 1, n: 4, gave: { pipe: 3 } }]);
    // A yard with no route to a town keeps nothing of the towns, whatever it was told.
    const plain = F.create({ seed: 3, tier: 3 });
    F.FACTORY.advance(plain, ctx(plain.at, ORDERED));
    expect(JSON.parse(F.encode(plain))).not.toHaveProperty("towns");
  });
});

describe("one shared town order", () => {
  it("can always be filled by a single starter mill, with two other choices and a different staple next", () => {
    const start = F.makeable(F.create());
    for (const [town, kind] of Object.keys(F.TOWN_ORDERS.likes).entries()) {
      let last = -1;
      for (let n = 1; n <= 24; n++) {
        const drawn = F.drawOrder({ town, kind, n });
        const pool = F.poolOf(drawn.want);
        const goods = F.ALL_ITEMS.filter((k) => pool.want[k]);
        const staple = goods.find((k) => start.includes(k));
        expect(goods).toHaveLength(3);
        expect(staple).toBeDefined();
        expect(staple).not.toBe(last);
        last = staple ?? -1;
        expect(pool.target).toBe(F.CART_HOLDS);
        expect(goods.every((k) => pool.want[k] === pool.target)).toBe(true);
        expect(goods.some((k) => F.TOWN_ORDERS.likes[kind]?.includes(F.itemName(k)))).toBe(true);
        expect(F.drawOrder({ town, kind, n })).toEqual(drawn);
      }
    }
  });

  it("keeps a yard in step when another town receives goods, then uses the new quote on joining", () => {
    const { y, dock } = home();
    const order = (n: number, limit: number) => ({
      n,
      limit,
      want: { plank: 200 },
      cap: { plank: limit },
      last: n > 1 ? ["brick"] : [],
    });
    const tell = (n: number, limit: number) =>
      F.FACTORY.advance(
        y,
        ctx(y.at, { names: TOWNS.names, ways: WAYS, orders: [null, order(n, limit), order(1, 200)] }),
      );
    tell(1, 200);
    const page = F.decode(F.FACTORY.view(y, ctx(y.at)).yard, y.land);
    if (!page) throw Error("unreadable yard");
    tell(1, 199);
    expect(F.check(page)).toBe(F.check(y));
    tell(2, 200);
    expect(F.check(page)).toBe(F.check(y));
    expect(F.sameHand(page, y)).toBe(true);
    F.hearTownOrder(page, 1, order(2, 190));
    F.hearTownOrder(page, 1, order(1, 20));
    F.hearTownOrder(page, 1, order(2, 199));
    expect(F.orderLeft(page, 1, F.item("plank"))).toBe(190);
    expect(page.towns.orders[1]?.last).toEqual([F.item("brick")]);
    tell(2, 190);
    const send = { do: "send", town: 1, x: dock[0], y: dock[1] };
    must(y, send);
    must(page, send);
    expect(F.check(page)).toBe(F.check(y));
    F.hearTownOrder(page, 2, order(2, 180));
    expect(F.check(page)).toBe(F.check(y));
    F.hearTownOrder(page, 1, order(2, 180));
    expect(F.orderLeft(page, 1, F.item("plank"))).toBe(190);
    tell(2, 180);
    expect(F.check(page)).not.toBe(F.check(y));
    expect(F.sameHand(page, y)).toBe(false);
  });

  it("counts either choice across one cart, sells the rest and stops quoting a full order", () => {
    const { y, dock } = home();
    const want = { gear: 200, plank: 200 };
    const order = { n: 1, want, cap: want, limit: 42, last: [] };
    F.FACTORY.advance(y, ctx(y.at, { names: TOWNS.names, ways: WAYS, orders: [null, order] }));
    must(y, { do: "send", town: 1, x: dock[0], y: dock[1] });
    const r = y.routes[0];
    if (!r) throw Error("missing route");
    for (let i = 0; i < 60; i++) F.push(r, F.WAITING, F.item(i < 21 ? "gear" : "plank"));
    arrived(y, r);
    expect(F.tally(F.gaveTo(y, 1, 1))).toEqual({ gear: 21, plank: 21 });
    expect(y.depot[F.item("plank")]).toBe(18);
    expect(F.buyerFor(y, [F.item("gear")])).toBeNull();
    const back = F.decode(F.encode(y));
    if (!back) throw Error("unreadable order");
    expect(F.orderLeft(back, 1, F.item("plank"))).toBe(0);
    expect(F.check(back)).toBe(F.check(y));
  });

  it("collects only surplus from a starter depot and never rolls a pickup into the next order", () => {
    const y = F.create();
    const want = { plank: 200, brick: 200 };
    const world = { names: TOWNS.names, ways: WAYS, orders: [null, { n: 1, want, cap: want, limit: 200, last: [] }] };
    F.FACTORY.advance(y, ctx(y.at, world));
    const send = { do: "townPickup", town: 1, n: 1, send: true };
    expect(give(y, { ...send, n: 2 })).toMatchObject({ refused: "cannot_send" });
    must(y, send);
    const joined = F.check(y);
    F.hearTownOrder(y, 1, { n: 2, want, cap: want, limit: 200, last: [] });
    expect(y.towns.orders[1]?.n).toBe(1);
    expect(F.check(y)).toBe(joined);
    F.deliver(y, F.item("plank"), 22);
    expect(y.open.done[F.goal("planks")]).toBe(1);
    expect(F.tally(F.gaveTo(y, 1, 1))).toEqual({ plank: 10 });
    const back = F.decode(F.encode(y));
    if (!back) throw Error("unreadable pickup");
    expect(F.check(back)).toBe(F.check(y));
    must(back, { ...send, send: false });
    F.deliver(back, F.item("plank"), 10);
    expect(F.tally(F.gaveTo(back, 1, 1))).toEqual({ plank: 10 });
    must(back, send);
    F.deliver(back, F.item("plank"), 300);
    expect(F.tally(F.gaveTo(back, 1, 1))).toEqual({ plank: 200 });
    F.FACTORY.advance(
      back,
      ctx(back.at, { ...world, orders: [null, { n: 2, want, cap: want, limit: 200, last: [] }] }),
    );
    expect(back.townPickup).toBeNull();
    F.deliver(back, F.item("plank"), 25);
    expect(F.postcard(back).gifts).toEqual([{ town: 1, n: 1, gave: { plank: 200 } }]);
    const grown = F.create({ tier: 3 });
    F.FACTORY.advance(grown, ctx(grown.at, world));
    expect(give(grown, send)).toMatchObject({ refused: "cannot_send" });
  });

  it("keeps every option on a large posted order and adds a mill good where needed", () => {
    const older = F.untally({ wire: 8000, tool: 1000, pipe: 100 }, 1e6);
    expect(F.poolOf(older).target).toBe(F.CART_HOLDS);
    const pool = F.poolOf(older, 700);
    expect(pool.target).toBe(700 + F.CART_HOLDS);
    expect(F.tally(pool.want)).toEqual({ plank: 900, wire: 900, tool: 900, pipe: 900 });
    expect(F.poolOf(older, 9000).target).toBe(9100);
  });

  it("matches the worth of the goods that fitted, including a mixed last cart", () => {
    const want = F.untally({ plank: 200, gear: 200 }, 200);
    const gave = F.untally({ plank: 140, gear: 60, brass: 50 }, 200);
    expect(F.helpFor(F.item("plank"), 200)).toBe(1800);
    expect(F.helpFor(F.item("gear"), 200)).toBe(6000);
    expect(F.orderHelp(want, gave, 200)).toBe(140 * 9 + 60 * 30);
    expect(F.orderHelp(want, gave, 150, F.untally({ gear: 50 }, 200))).toBe(
      50 * 30 + Math.floor(((140 * 9 + 10 * 30) * 100) / 150),
    );
    expect(F.orderHelp(want, gave, 50, F.untally({ gear: 50 }, 200))).toBe(50 * 30);
  });

  it("saves matching help and never finishes research with help alone", () => {
    const y = F.create({ tier: 3 });
    const help = F.helpFor(F.item("gear"), 200);
    const opening = ctx(y.at, { names: [], ways: [], townHelp: help });
    F.FACTORY.advance(y, opening);
    const g = F.goal("oilpress");
    expect(F.study(y, g)).toBe(true);
    expect(F.givenWorth(y.got[g])).toBe(0);
    const k = F.item("timber");
    expect(F.giveResearch(y, g, k, 10)).toBe(10);
    expect(y.got[g]?.[k]).toBe(20);
    const back = F.decode(F.encode(y));
    if (!back) throw Error("unreadable research");
    F.FACTORY.advance(back, opening);
    expect(F.helpLeft(back)).toBe(help - 10 * (F.RESEARCH_WORTH[k] ?? 0));
    expect(back.got[g]?.[k]).toBe(20);
    expect(F.giveResearch(back, g, k, 90)).toBe(35);
    expect(back.open.done[g]).toBe(1);
    expect(F.helpLeft(back)).toBe(help - 45 * (F.RESEARCH_WORTH[k] ?? 0));
  });

  it("matches an outpost clearing from the same balance, never wasting a match on the last single good", () => {
    const y = F.create({ tier: 5 });
    const o = F.addOutpost(y, LAND, SITE);
    const k = F.item("gear");
    const plot = o.plots[0];
    if (plot === undefined) throw Error("missing plot");
    o.clearing = { plot, start: "#1", want: F.untally({ gear: 7 }, 7), filled: new Float64Array(F.ITEM_COUNT) };
    F.FACTORY.advance(y, ctx(y.at, { names: [], ways: [], townHelp: 500 }));
    expect(F.giveClearing(o, k, 10)).toBe(4);
    expect(o.clearing.filled[k]).toBe(7);
    expect(F.helpLeft(y)).toBe(500 - 3 * (F.RESEARCH_WORTH[k] ?? 0));
  });
});

describe("a town's building", () => {
  /** Saltby's order 4 as in "a town's order", and Saltby building with hull sections, steel hulls and, for the test, pipes. */
  const BUILDING = {
    names: TOWNS.names,
    ways: WAYS,
    orders: [null, { n: 4, want: { pipe: 40, pot: 20 }, cap: { pipe: 10, pot: 5 }, last: ["glass"] }],
    builds: [[], ["hull", "steelhull", "pipe", "glass", "no-such-thing"], ["girder"]],
  };
  /** A home told `world`, sending to Saltby, its carts begun; and a copy of it, to run beside it with nothing sent. */
  function sending(world: Ctx["world"] = BUILDING): { readonly y: F.Yard; readonly r: F.Route; readonly twin: F.Yard } {
    const { y, dock } = home();
    F.FACTORY.advance(y, ctx(y.at, world));
    must(y, { do: "send", town: 1, x: dock[0], y: dock[1] });
    const r = y.routes[0];
    const twin = F.decode(F.FACTORY.view(y, ctx(y.at)).yard);
    if (!r || !twin) throw new Error("no route");
    twin.seed = y.seed;
    return { y, r, twin };
  }
  /** What the town paid into the till for what the cart carried: the yard's Coins less its copy's, run as long with nothing sent. */
  const paidBy = (y: F.Yard, r: F.Route, twin: F.Yard): number => {
    const [till, twinTill] = [y.till, twin.till];
    arrived(y, r);
    while (twin.tick < y.tick) F.step(twin);
    return y.till - till - (twin.till - twinTill);
  };
  const arrival = (y: F.Yard, name: Parameters<typeof F.item>[0]): number => F.arrivalOf(F.item(name), y.open.tier);

  it("takes a gift to the order first, buys what it builds with at twice the depot's price second, and the rest at half last", () => {
    const { y, r, twin } = sending();
    for (let k = 0; k < 12; k++) F.push(r, F.WAITING, F.item("pipe"));
    for (let k = 0; k < 3; k++) F.push(r, F.WAITING, F.item("hull"));
    F.push(r, F.WAITING, F.item("plank"));
    const paid = paidBy(y, r, twin);
    expect(F.gaveTo(y, 1, 4)[F.item("pipe")]).toBe(10);
    const sold = F.builtFor(y, 1);
    expect([sold[F.item("pipe")], sold[F.item("hull")], sold[F.item("plank")]]).toEqual([2, 3, 0]);
    // Exact, in thousandths of a Coin: 2 pipes and 3 hull sections at twice the depot's price, and a plank at half.
    const twice = 2 * (2 * arrival(y, "pipe") + 3 * arrival(y, "hull"));
    expect(paid).toBe(twice + Math.floor(arrival(y, "plank") / 2));
    // Bought as the depot buys them, then as much again: in its books, and toward whatever wants them.
    expect(y.depot[F.item("hull")]).toBe(3);
  });

  it("buys what it builds with at twice the depot's price where it would buy at the depot's: the order before's goods, and a town told no order", () => {
    const { y, r, twin } = sending();
    for (let k = 0; k < 4; k++) F.push(r, F.WAITING, F.item("glass"));
    expect(paidBy(y, r, twin)).toBe(4 * 2 * arrival(y, "glass"));
    expect(F.builtFor(y, 1)[F.item("glass")]).toBe(4);
    const none = sending({ ...BUILDING, orders: [] });
    F.push(none.r, F.WAITING, F.item("steelhull"));
    F.push(none.r, F.WAITING, F.item("brick"));
    expect(paidBy(none.y, none.r, none.twin)).toBe(2 * arrival(none.y, "steelhull") + arrival(none.y, "brick"));
    expect(F.builtFor(none.y, 1)[F.item("steelhull")]).toBe(1);
  });

  it("builds only with what Leaf told the yard it builds with: a yard told none sells as before", () => {
    const { y, r, twin } = sending({ names: BUILDING.names, ways: BUILDING.ways, orders: BUILDING.orders });
    F.push(r, F.WAITING, F.item("hull"));
    expect(paidBy(y, r, twin)).toBe(Math.floor(arrival(y, "hull") / 2));
    expect(y.built).toEqual([]);
    expect(F.townBuilds(y, 1, F.item("hull"))).toBe(false);
  });

  it("never builds with a load, whatever Leaf names: a load it is not asking for sells as what it holds, at half", () => {
    const stone = F.seamLoad(F.item("tar"), 20);
    if (stone === null) throw new Error("no tar load");
    const { y, r, twin } = sending({ ...BUILDING, builds: [[], [F.itemName(stone), "hull"], []] });
    expect(F.townBuilds(y, 1, stone)).toBe(false);
    F.push(r, F.WAITING, stone);
    expect(paidBy(y, r, twin)).toBe(F.townSells(stone, y.open.tier));
    expect(y.built).toEqual([]);
  });

  it("is told by Leaf as it opens the yard, each thing once and only real things, and shown to the page", () => {
    const { y } = sending();
    expect(y.towns.builds?.map((b) => b.map(F.itemName))).toEqual([
      [],
      ["hull", "steelhull", "pipe", "glass"],
      ["girder"],
    ]);
    const shown = F.decode(F.FACTORY.view(y, ctx(y.at)).yard);
    expect(shown?.towns.builds).toEqual(y.towns.builds);
    expect(F.buildsOfKind("harbour")).toEqual(["hull", "steelhull"]);
    expect(F.buildsOfKind("no-such-kind")).toEqual([]);
  });

  it("is kept with what the yard sold to it as version 28, read back the same, and told to Leaf on the postcard", () => {
    const { y, r } = sending();
    for (let k = 0; k < 3; k++) F.push(r, F.WAITING, F.item("hull"));
    arrived(y, r);
    const text = F.encode(y);
    expect(JSON.parse(text).v).toBe(F.TOWN_BUILT);
    const back = F.decode(text);
    expect(back && F.builtFor(back, 1)[F.item("hull")]).toBe(3);
    expect(back && F.check(back)).toBe(F.check(y));
    expect(back && F.encode(back)).toBe(text);
    expect(F.postcard(y).built).toEqual([{ town: 1, sold: { hull: 3 } }]);
  });

  it("reads a yard kept before it as having sold nothing, and keeps it as before till it sells", () => {
    const { y } = sending();
    const text = F.encode(y);
    expect(JSON.parse(text).v).toBe(F.TOWN_GIFTS);
    expect(JSON.parse(text)).not.toHaveProperty("built");
    expect(F.decode(text)?.built).toEqual([]);
    expect(F.postcard(y)).not.toHaveProperty("built");
  });

  it("changes the check as the yard sells to it, so a page that sold otherwise asks for Leaf's yard", () => {
    const { y, r } = sending();
    F.push(r, F.WAITING, F.item("hull"));
    arrived(y, r);
    const before = F.check(y);
    const sold = y.built[0]?.sold;
    if (sold === undefined) throw new Error("nothing sold");
    sold[F.item("hull")] = 2;
    expect(F.check(y)).not.toBe(before);
  });
});
