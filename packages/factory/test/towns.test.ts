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
    must(y, { do: "remove", x: dock[0], y: dock[1] });
    expect(y.routes).toEqual([]);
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
    expect(F.keptLater(JSON.stringify({ ...JSON.parse(text), v: F.TO_TOWNS + 1 }))).toBe(true);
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
  it("as it opens the yard: the roads it says, or, saying none, the roads told before; never kept, always shown", () => {
    const y = F.create({ seed: 3, tier: 3 });
    expect(y.towns.ways).toEqual([]);
    F.FACTORY.advance(y, ctx(y.at, TOWNS));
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
