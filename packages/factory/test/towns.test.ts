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
const TOWNS: F.Towns = { names: ["Guild Town", "Saltby", "Windhill"], ways: WAYS };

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

  it("carries what the dock takes to the town, which books each listed good at twice the depot price", () => {
    const { y, dock } = home();
    must(y, { do: "send", town: 1, x: dock[0], y: dock[1] });
    const r = y.routes[0];
    if (!r) throw new Error("no route");
    const plank = F.item("plank");
    y.towns = { ...TOWNS, builds: [[], [plank]] };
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
    expect(F.keptLater(JSON.stringify({ ...JSON.parse(text), v: F.SORT_PASS + 1 }))).toBe(true);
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
  it("keeps the roads and goods as new regions add towns", () => {
    const { y, dock } = home();
    const town = 256;
    const names = Array.from({ length: town + 1 }, (_, i) => `Town ${i}`);
    const ways = names.map((_, i) => 100 + i);
    const builds = names.map(() => ["pipe"]);
    F.FACTORY.advance(y, ctx(y.at, { names, ways, builds }));
    must(y, { do: "send", town, x: dock[0], y: dock[1] });
    const kept = F.decode(F.encode(y));
    expect(kept?.routes[0]?.town).toBe(town);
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

describe("selling to towns", () => {
  const market = { names: TOWNS.names, ways: WAYS, builds: [[], ["pipe"], ["pot"]] };
  it("sends a finished line in one command, down to the good on the replaced belt", () => {
    const { y, dock } = home();
    F.FACTORY.advance(y, ctx(y.at, market));
    const pipe = F.item("pipe");
    expect(F.buyerFor(y, [F.item("glass")])).toBeNull();
    expect(F.buyerFor(y, [pipe])).toMatchObject({
      name: "Saltby",
      each: (F.arrivalOf(pipe, y.open.tier) * 2) / F.MILLI,
    });
    const x = dock[0] + 1,
      z = dock[1],
      i = F.at(y, x, z);
    must(y, { do: "build", kind: "belt", x, y: z, dir: 0 });
    y.item[i] = pipe;
    const price = F.priceAt(y, F.LOADING, x, z);
    const send = { do: "dispatch", x, y: z, town: 1, item: "pipe", price };
    const before = F.encode(y);
    for (const bad of [{ price: price + 1 }, { town: 0 }, { item: "pot" }]) {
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
    expect(saved.depot[pipe]).toBe(1);
  });

  it("uses a free dock once", () => {
    const { y, dock } = home();
    F.FACTORY.advance(y, ctx(y.at, market));
    const pot = F.item("pot");
    expect(F.buyerFor(y, [pot])).toMatchObject({
      name: "Windhill",
      each: (F.arrivalOf(pot, y.open.tier) * 2) / F.MILLI,
    });
    const send = { do: "dispatch", x: dock[0], y: dock[1], town: 2, item: "pot", price: 0 };
    expect(give(y, send)).toMatchObject({ coins: [] });
    expect(give(y, send)).toMatchObject({ refused: "cannot_send" });
    expect(y.routes).toHaveLength(1);
  });

  const BUILDING = {
    names: TOWNS.names,
    ways: WAYS,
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

  it("buys all listed goods at twice the depot price and the rest at half", () => {
    const { y, r, twin } = sending();
    for (let k = 0; k < 12; k++) F.push(r, F.WAITING, F.item("pipe"));
    for (let k = 0; k < 3; k++) F.push(r, F.WAITING, F.item("hull"));
    F.push(r, F.WAITING, F.item("plank"));
    const paid = paidBy(y, r, twin);
    const twice = 2 * (12 * arrival(y, "pipe") + 3 * arrival(y, "hull"));
    expect(paid).toBe(twice + Math.floor(arrival(y, "plank") / 2));
    // Bought as the depot buys them, then as much again: in its books, and toward whatever wants them.
    expect(y.depot[F.item("hull")]).toBe(3);
  });

  it("builds only with what Leaf told the yard it builds with: a yard told none sells as before", () => {
    const { y, r, twin } = sending({ names: BUILDING.names, ways: BUILDING.ways });
    F.push(r, F.WAITING, F.item("hull"));
    expect(paidBy(y, r, twin)).toBe(Math.floor(arrival(y, "hull") / 2));
    expect(F.townBuilds(y, 1, F.item("hull"))).toBe(false);
  });

  it("never builds with a load, whatever Leaf names: a load it is not asking for sells as what it holds, at half", () => {
    const stone = F.seamLoad(F.item("tar"), 20);
    if (stone === null) throw new Error("no tar load");
    const { y, r, twin } = sending({ ...BUILDING, builds: [[], [F.itemName(stone), "hull"], []] });
    expect(F.townBuilds(y, 1, stone)).toBe(false);
    F.push(r, F.WAITING, stone);
    expect(paidBy(y, r, twin)).toBe(F.townSells(stone, y.open.tier));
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
});
