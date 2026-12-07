/**
 * Cart routes through Leaf's routes (`src/country/route-keeping.ts`, `docs/COUNTRY.md` 10): two docks
 * joined by a route whose length is the plan's lanes and roads between the two sites' gates; a cart
 * bought for its price, the Coins moved once; refusals; and none of it while the country is shut.
 */
import { describe, expect, it } from "bun:test";

import type { PlayerId } from "@sequoia-leaf/core";
import { along, endWay, legsOf, pointAlong, roadsWay, routeLegs, routeLength, routeWay } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import { Effect } from "effect";

import { Claims } from "../src/country/claims.ts";
import { routesOf } from "../src/country/route-marks.ts";
import { CountryRoom } from "../src/live/country.ts";
import { Coins } from "../src/play/coins.ts";
import type { Play } from "../src/play/service.ts";
import { PlayStore } from "../src/play/store.ts";
import { alice, countryLeaves, jsonOf, keep, listener, marksIn, onNow } from "./country-leaf.ts";
import { A, B, C, OUTPOST, SECOND, testRegion } from "./country-sites.ts";
import { until, WITHIN } from "./waits.ts";

const { leafWith } = countryLeaves();
type Leaf = ReturnType<typeof leafWith>;
/** A route's first cart bought, at the price shown for it. */
const FIRST_CART = { price: F.cartPrice(F.CARTS_FIRST) };
/** A route's own name as Leaf's answer to its join says it: what every call after names it by. */
function nameIn(answer: Record<string, unknown>): number {
  const route = answer["route"];
  if (typeof route !== "number") throw new Error("the join named no route");
  return route;
}
/** Joins two docks through Leaf, answered 200: the route's name, as every call after names it. */
async function join(l: Leaf, ends: unknown): Promise<number> {
  const res = await l.settled("alice", "POST", "/v1/game/country/routes", ends);
  expect(res.status).toBe(200);
  return nameIn(await jsonOf(res));
}
/** Buys the route named `route` a cart, at the price shown (`body`). */
const cart = (l: Leaf, route: number, body: object = FIRST_CART) =>
  l.call("alice", "POST", "/v1/game/country/routes/carts", { route, ...body });
/** Where a loading dock may send, asked of Leaf: its yard (`home` or a site) and tile. */
const sends = (l: Leaf, from: number | null, load: { x: number; y: number }) =>
  l.settled("alice", "GET", `/v1/game/country/routes/sends?from=${from ?? "home"}&x=${load.x}&y=${load.y}`);

const code = async (r: Response): Promise<[number, unknown]> => [r.status, (await jsonOf(r))["code"]];
const balance = (l: Leaf, player: PlayerId): Promise<number> => l.leaf.run(Coins.use((c) => c.balance(player)));

/** A land record kept, read. */
async function landOf(l: Leaf, id: string): Promise<F.Land> {
  const [row] = await l.leaf.query<{ body: string }>((sql) => sql`SELECT body FROM works_lands WHERE id = ${id}`);
  const land = row ? F.landFromRecord(row.body, id) : null;
  if (!land) throw new Error(`no land ${id}`);
  return land;
}

/** The free tile of a land's yard plot (a home's, or an outpost's house's) nearest its depot's place but clear of the depot or house standing there: nothing under it. */
function freeBy(land: F.Land, taken: readonly { x: number; y: number }[] = []): { x: number; y: number } {
  const [dx, dz] = land.depot;
  const yard = F.plotNamed(land, "yard");
  let best = { x: dx, y: dz, far: Infinity };
  for (let i = 0; i < land.w * land.h; i++) {
    const [x, z] = [i % land.w, Math.floor(i / land.w)];
    const far = Math.max(Math.abs(x - dx), Math.abs(z - dz));
    const free =
      land.plot[i] === yard &&
      land.deposit[i] === F.NONE &&
      land.water[i] === 0 &&
      (land.tree[i] ?? -1) < 0 &&
      !taken.some((t) => t.x === x && t.y === z);
    if (free && far >= 3 && far < best.far) best = { x, y: z, far };
  }
  return { x: best.x, y: best.y };
}

/** Alice's Works state as kept. */
async function kept(l: Leaf): Promise<string> {
  const [row] = await l.leaf.query<{ state: string }>(
    (sql) => sql`SELECT state FROM play_state WHERE player_id = ${alice}`,
  );
  return row?.state ?? "";
}

/**
 * Alice with a home on A and an outpost, and a route from home fed as it runs: a gatherer on a deposit
 * of the home's yard plot handing east into a loading dock, and a cart dock in the outpost. Says the
 * route's ends.
 */
async function fedFromHome(l: Leaf) {
  const y = F.create({ seed: 7, tier: 7 });
  y.till = 80_000 * F.MILLI;
  await keep(l.leaf, alice, y);
  const home = await jsonOf(await l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n }));
  const outpost = await jsonOf(
    await l.settled("alice", "POST", "/v1/game/country/outposts", { site: OUTPOST().n, price: F.OUTPOST_FIRST }),
  );
  const [h, o] = [await landOf(l, String(home["land"])), await landOf(l, String(outpost["land"]))];
  const yard = F.plotNamed(h, "yard");
  const bare = (i: number): boolean =>
    h.plot[i] === yard && h.deposit[i] === F.NONE && h.water[i] === 0 && (h.tree[i] ?? -1) < 0;
  const dug = Array.from(h.deposit.keys()).find(
    (i) =>
      h.plot[i] === yard &&
      h.deposit[i] !== F.NONE &&
      bare(i + 1) &&
      Math.max(Math.abs((i % h.w) - h.depot[0]), Math.abs(Math.floor(i / h.w) - h.depot[1])) > 3,
  );
  if (dug === undefined) throw new Error("no deposit to gather beside a free tile");
  const [gx, gz] = [dug % h.w, Math.floor(dug / h.w)];
  const drop = freeBy(o);
  const built = await l.call("alice", "POST", "/v1/game/play/works", {
    player: alice,
    on: await onNow(l.leaf, alice),
    commands: [
      { id: "g-1", do: "build", kind: "gatherer", x: gx, y: gz, dir: 0, tick: 0 },
      { id: "l-1", do: "build", kind: "loading", x: gx + 1, y: gz, dir: 0, tick: 0 },
      { id: "c-1", do: "build", kind: "cartdock", ...drop, dir: 0, tick: 0, site: OUTPOST().n },
    ],
  });
  const results = (await jsonOf(built))["results"];
  expect(JSON.stringify(results)).not.toContain("refused");
  return { from: null, load: { x: gx + 1, y: gz }, to: OUTPOST().n, drop };
}

/** Alice with a home on A, an outpost, a loading dock in the outpost and a cart dock at home, each near its depot's place (`freeBy`). */
async function docked(l: Leaf) {
  const y = F.create({ seed: 7, tier: 7 });
  y.till = 80_000 * F.MILLI;
  await keep(l.leaf, alice, y);
  const home = await jsonOf(await l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n }));
  const outpost = await jsonOf(
    await l.settled("alice", "POST", "/v1/game/country/outposts", { site: OUTPOST().n, price: F.OUTPOST_FIRST }),
  );
  const [h, o] = [await landOf(l, String(home["land"])), await landOf(l, String(outpost["land"]))];
  const [load, drop] = [freeBy(o), freeBy(h)];
  const built = await l.call("alice", "POST", "/v1/game/play/works", {
    player: alice,
    on: await onNow(l.leaf, alice),
    commands: [
      { id: "l-1", do: "build", kind: "loading", ...load, dir: 0, tick: 0, site: OUTPOST().n },
      { id: "c-1", do: "build", kind: "cartdock", ...drop, dir: 0, tick: 0 },
    ],
  });
  expect(built.status).toBe(200);
  // The loading dock's tile in the outpost's land: with the outpost's site, the route's dock as Leaf lists it.
  return {
    load,
    drop,
    loadTile: F.tileAt(o, load.x, load.y),
    ends: { from: OUTPOST().n, load, to: null, drop },
    lands: { home: h, outpost: o },
  };
}

/** Alice's state kept after a route fed from home, an hour away, a cart bought and the yard opened; `openFirst`: opened before the cart too. */
const boughtAfterAnHour = async (openFirst: boolean): Promise<string> => {
  const l = leafWith();
  const name = await join(l, await fedFromHome(l));
  expect((await l.call("alice", "GET", "/v1/game/play/works")).status).toBe(200);
  // An hour away, nothing run meanwhile.
  l.clock.now += 3_600_000;
  if (openFirst) expect((await l.call("alice", "GET", "/v1/game/play/works")).status).toBe(200);
  expect((await cart(l, name)).status).toBe(200);
  expect((await l.call("alice", "GET", "/v1/game/play/works")).status).toBe(200);
  return kept(l);
};

/**
 * As `boughtAfterAnHour`, with a page's batch (the till collected) sent the moment the play service is
 * asked for the cart, so that it waits behind that job in the yard's line (`queued`); or the yard
 * opened first, the cart bought, then the same batch. Alice's state kept after.
 */
const boughtWithBatchBehind = async (queued: boolean): Promise<string> => {
  const askedFor = Promise.withResolvers<void>();
  const playing = (real: Play["Service"]): Play["Service"] => ({
    ...real,
    open: (...a) =>
      Effect.andThen(
        Effect.sync(() => askedFor.resolve()),
        real.open(...a),
      ),
    change: (who, played, change) =>
      Effect.andThen(
        Effect.sync(() => askedFor.resolve()),
        real.change(who, played, change),
      ),
  });
  const l = leafWith(true, ":memory:", undefined, { playing }, 1);
  const name = await join(l, await fedFromHome(l));
  expect((await l.call("alice", "GET", "/v1/game/play/works")).status).toBe(200);
  l.clock.now += 3_600_000;
  // The page read the yard before the cart is bought: a cart sets nothing on another land.
  const on = await onNow(l.leaf, alice);
  const collect = () =>
    l.call("alice", "POST", "/v1/game/play/works", {
      player: alice,
      on,
      commands: [{ id: "t-1", do: "collect", tick: 0 }],
    });
  if (queued) {
    const buying = cart(l, name);
    await askedFor.promise;
    const batch = collect();
    expect([(await buying).status, (await batch).status]).toEqual([200, 200]);
  } else {
    expect((await l.call("alice", "GET", "/v1/game/play/works")).status).toBe(200);
    expect((await cart(l, name)).status).toBe(200);
    expect((await collect()).status).toBe(200);
  }
  expect((await l.call("alice", "GET", "/v1/game/play/works")).status).toBe(200);
  return kept(l);
};

describe("a route's length", () => {
  it("is the lanes between two gates of a town, and the lanes and roads between two towns, never shorter than the crow's way, the same both ways", () => {
    const plan = testRegion().layout;
    const gate = (n: number) => plan.siteKnown(n)?.gate ?? { x: 0, y: 0 };
    const crow = (a: number, b: number) => Math.hypot(gate(a).x - gate(b).x, gate(a).y - gate(b).y);
    const [ab, ac, out] = [
      routeLength(plan, A.n, B.n),
      routeLength(plan, A.n, C.n),
      routeLength(plan, OUTPOST().n, A.n),
    ];
    if (ab === null || ac === null || out === null) throw new Error(`no way: ${ab} ${ac} ${out}`);
    expect(ab).toBeGreaterThanOrEqual(Math.floor(crow(A.n, B.n)));
    // The test country lays no lanes: its homes meet the roads at the capital's square, by which they are joined.
    expect(ac).toBeGreaterThanOrEqual(Math.floor(crow(A.n, C.n)));
    expect(routeLength(plan, C.n, A.n)).toBe(ac);
    expect(out).toBeGreaterThanOrEqual(Math.floor(crow(OUTPOST().n, A.n)));
    // A site that is not a home site of the plan has no way.
    expect(routeLength(plan, A.n, 7)).toBeNull();
  });

  it("is known from a home on a second-kind site too: from its middle, where its claim stands, to the nearest town's lanes", () => {
    const plan = testRegion().layout;
    const [toA, toOutpost] = [routeLength(plan, SECOND.n, A.n), routeLength(plan, SECOND.n, OUTPOST().n)];
    if (toA === null || toOutpost === null) throw new Error(`no way: ${toA} ${toOutpost}`);
    const mid = { x: SECOND.x + Math.floor(SECOND.w / 2), y: SECOND.y + Math.floor(SECOND.h / 2) };
    const gate = plan.siteKnown(A.n)?.gate ?? mid;
    expect(toA).toBeGreaterThanOrEqual(Math.floor(Math.hypot(mid.x - gate.x, mid.y - gate.y)));
    expect(toOutpost).toBeGreaterThan(toA);
    expect(routeLength(plan, OUTPOST().n, SECOND.n)).toBe(toOutpost);
  });
});

describe("a route's way", () => {
  it("runs from one door to the other along the walk its length is measured along, in one town, between towns and from a second-kind site", () => {
    const plan = testRegion().layout;
    const doorOf = (n: number) => {
      const p = plan.siteKnown(n);
      return p?.gate ?? (p ? { x: p.x + Math.floor(p.w / 2), y: p.y + Math.floor(p.h / 2) } : null);
    };
    for (const [from, to] of [
      [A.n, B.n],
      [OUTPOST().n, A.n],
      [SECOND.n, OUTPOST().n],
    ] as const) {
      const [way, length] = [routeWay(plan, from, to), routeLength(plan, from, to)];
      if (way === null || length === null) throw new Error(`no way from ${from} to ${to}`);
      expect(JSON.stringify([way[0], way.at(-1)])).toBe(JSON.stringify([doorOf(from), doorOf(to)]));
      // Its length is the way's, rounded up as states keep it.
      expect(Math.ceil(along(way) - 1e-9)).toBe(length);
      expect(JSON.stringify([pointAlong(way, 0), pointAlong(way, 1)])).toBe(JSON.stringify([way[0], way.at(-1)]));
    }
    expect(routeWay(plan, A.n, 7)).toBeNull();
  });

  it("comes in three legs, each from its own part, that join into it and whose whole tiles add up to its length", () => {
    const plan = testRegion().layout;
    for (const [from, to] of [
      [A.n, B.n],
      [OUTPOST().n, A.n],
      [SECOND.n, OUTPOST().n],
    ] as const) {
      const [legs, way, legged, length] = [
        routeLegs(plan, from, to),
        routeWay(plan, from, to),
        legsOf(plan, from, to),
        routeLength(plan, from, to),
      ];
      if (legs === null || way === null || legged === null || length === null)
        throw new Error(`no legs from ${from} to ${to}`);
      // Each begins where the one before it ends, and joined they are the way.
      expect([legs.out.at(-1), legs.roads.at(-1)]).toEqual([legs.roads[0], legs.in[0]]);
      const joined = [...legs.out, ...legs.roads, ...legs.in].filter(
        (p, k, all) => k === 0 || p.x !== all[k - 1]?.x || p.y !== all[k - 1]?.y,
      );
      expect(joined).toEqual([...way]);
      expect(legged.legs.reduce((n, l) => n + l, 0)).toBe(length);
      const [ta, tb] = legged.towns;
      expect(roadsWay(plan, ta, tb)).toEqual(legs.roads);
      if (ta !== tb) expect([endWay(plan, from), endWay(plan, to)?.toReversed()]).toEqual([legs.out, legs.in]);
    }
  });

  it("puts a cart on the roads from the legs alone where the whole way puts it, for a page holding neither town", () => {
    const plan = testRegion().layout;
    const [way, legged, length] = [
      routeWay(plan, OUTPOST().n, A.n),
      legsOf(plan, OUTPOST().n, A.n),
      routeLength(plan, OUTPOST().n, A.n),
    ];
    if (way === null || legged === null || length === null) throw new Error("no route");
    const [out, roads] = legged.legs;
    const between = roadsWay(plan, ...legged.towns) ?? [];
    for (const share of [0.1, 0.5, 0.9]) {
      const d = out + share * roads;
      const [onRoads, onWay] = [pointAlong(between, (d - out) / roads), pointAlong(way, d / length)];
      // Within the tiles that rounding the legs to whole tiles leaves.
      expect(Math.hypot(onRoads.x - onWay.x, onRoads.y - onWay.y)).toBeLessThan(3);
    }
  });

  it("has a point at every part of it: a cart's share of the way, along its turns", () => {
    const way = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    expect([0, 0.25, 0.5, 0.75, 1, 2].map((t) => pointAlong(way, t))).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 5 },
      { x: 10, y: 10 },
      { x: 10, y: 10 },
    ]);
  });
});

describe("a cart route", () => {
  it("joins two docks by the plan's lanes and roads, and buys carts for their price, the Coins moved once", async () => {
    const l = leafWith();
    const room = await l.leaf.run(CountryRoom.use((r) => Effect.succeed(r)));
    const near = listener(room, OUTPOST().gate ?? OUTPOST().cut, 1);
    const { ends } = await docked(l);
    const joined = await l.settled("alice", "POST", "/v1/game/country/routes", ends);
    const route = await jsonOf(joined);
    // Its own name, the first the player was given, and where it loads.
    expect([joined.status, route["route"], route["dock"], typeof route["length"]]).toEqual([
      200,
      0,
      { site: OUTPOST().n, tile: expect.any(Number) },
      "number",
    ]);
    expect(Number(route["length"])).toBeGreaterThan(0);
    // The same docks again: on a route already.
    expect(await code(await l.settled("alice", "POST", "/v1/game/country/routes", ends))).toEqual([409, "not_joined"]);
    const before = await balance(l, alice);
    const bought = await cart(l, nameIn(route));
    expect([bought.status, (await jsonOf(bought))["carts"]]).toEqual([200, F.CARTS_FIRST + 1]);
    expect(await balance(l, alice)).toBe(before - (F.cartPrice(F.CARTS_FIRST) ?? 0));
    // The outpost's mark says the route, for every page to draw its carts by: with its legs and the
    // towns at its ends, for a page that holds neither town's part.
    const heard = (): unknown => {
      const put = marksIn(near).flatMap((m) => (Array.isArray(m["put"]) ? m["put"] : []));
      const mine = put.findLast((p: unknown) => JSON.stringify(p).includes(`"key":"site:${OUTPOST().n}"`));
      return JSON.parse(JSON.stringify(mine ?? null))?.body?.routes ?? null;
    };
    await until(() => JSON.stringify(heard()).includes(`"carts":${F.CARTS_FIRST + 1}`), "the bought cart in the marks");
    const legged = legsOf(testRegion().layout, OUTPOST().n, A.n);
    expect(heard()).toEqual([
      {
        dock: { site: OUTPOST().n, tile: expect.any(Number) },
        route: 0,
        to: A.n,
        length: Number(route["length"]),
        carts: F.CARTS_FIRST + 1,
        since: expect.any(Number),
        legs: legged?.legs,
        towns: legged?.towns,
      },
    ]);
  });

  it("is changed only on a yard brought to now: a cart bought an hour behind, then caught up, is the yard caught up first and then given it", async () => {
    const [bought, caughtUpFirst] = [await boughtAfterAnHour(false), await boughtAfterAnHour(true)];
    expect(bought.length).toBeGreaterThan(0);
    expect(bought).toBe(caughtUpFirst);
  });

  it("is changed on the yard the play service has in hand, a page's batch waiting behind the change in the yard's line: the same as catching up first, buying, then the batch", async () => {
    const [queued, inOrder] = [await boughtWithBatchBehind(true), await boughtWithBatchBehind(false)];
    expect(queued.length).toBeGreaterThan(0);
    expect(queued).toBe(inOrder);
  }, 120_000);

  it("moves with its home: the route kept with the carts bought, its home end on the dock, its length worked out for the new site", async () => {
    const l = leafWith();
    const { ends } = await docked(l);
    const answer = await jsonOf(await l.settled("alice", "POST", "/v1/game/country/routes", ends));
    const length = Number(answer["length"]);
    expect((await cart(l, nameIn(answer))).status).toBe(200);
    const moved = await l.settled("alice", "POST", "/v1/game/country/homes", { site: B.n });
    expect([moved.status, (await jsonOf(moved))["site"]]).toEqual([200, B.n]);
    const said = await l.leaf.run(
      Effect.gen(function* () {
        return yield* routesOf(yield* PlayStore, yield* (yield* Claims).all);
      }),
    );
    const [route] = said.get(OUTPOST().n) ?? [];
    expect([route?.to, route?.carts, route?.length === routeLength(testRegion().layout, OUTPOST().n, B.n)]).toEqual([
      B.n,
      F.CARTS_FIRST + 1,
      true,
    ]);
    expect(route?.length).not.toBe(undefined);
    expect(typeof length).toBe("number");
  });

  it("is refused for one yard twice, a yard the player has not, a dock not there, and a route not there", async () => {
    const l = leafWith();
    const { load, drop } = await docked(l);
    const post = (body: unknown) => l.settled("alice", "POST", "/v1/game/country/routes", body);
    expect(await code(await post({ from: null, load, to: null, drop }))).toEqual([409, "same_yard"]);
    expect(await code(await post({ from: 5, load, to: null, drop }))).toEqual([409, "no_such_yard"]);
    expect(await code(await post({ from: OUTPOST().n, load: drop, to: null, drop }))).toEqual([409, "not_joined"]);
    expect(await code(await cart(l, 3))).toEqual([409, "no_such_route"]);
  });

  it("buys a cart only at the price shown for it: refused at another, nothing paid; a buy with no price is not read", async () => {
    const l = leafWith();
    const { ends } = await docked(l);
    const name = await join(l, ends);
    const before = await balance(l, alice);
    const stale = await cart(l, name, { price: F.cartPrice(3) });
    const refused = await jsonOf(stale);
    expect([stale.status, refused["code"], refused["message"]]).toEqual([
      409,
      "not_bought",
      "The price is now 2,000 Coins",
    ]);
    expect((await cart(l, name, {})).status).toBe(400);
    expect((await l.call("alice", "POST", "/v1/game/country/routes/carts", FIRST_CART)).status).toBe(400);
    expect(await balance(l, alice)).toBe(before);
  });

  it("names a route by the name it was joined with: one ended between the card opening and the press is refused in words, nothing paid, and the route after it keeps its carts", async () => {
    const l = leafWith();
    const { load, drop, ends, lands } = await docked(l);
    // A second route, after the first: a loading dock and a cart dock of its own, the same price.
    const [load2, drop2] = [freeBy(lands.outpost, [load]), freeBy(lands.home, [drop])];
    const built = await l.call("alice", "POST", "/v1/game/play/works", {
      player: alice,
      on: await onNow(l.leaf, alice),
      commands: [
        { id: "l-2", do: "build", kind: "loading", ...load2, dir: 0, tick: 0, site: OUTPOST().n },
        { id: "c-2", do: "build", kind: "cartdock", ...drop2, dir: 0, tick: 0 },
      ],
    });
    expect(built.status).toBe(200);
    const first = await join(l, ends);
    await join(l, { from: OUTPOST().n, load: load2, to: null, drop: drop2 });
    // The first route's card is open; its loading dock is taken up meanwhile, in another tab.
    const removed = await l.call("alice", "POST", "/v1/game/play/works", {
      player: alice,
      on: await onNow(l.leaf, alice),
      commands: [{ id: "r-1", do: "remove", ...load, tick: 0, site: OUTPOST().n }],
    });
    expect(removed.status).toBe(200);
    const before = await balance(l, alice);
    const pressed = await cart(l, first);
    const said = await jsonOf(pressed);
    expect([pressed.status, said["code"], said["message"]]).toEqual([409, "no_such_route", "That route has ended"]);
    const routes: unknown = JSON.parse(await kept(l))["routes"];
    const carts = Array.isArray(routes)
      ? routes.map((r: unknown) => (typeof r === "object" && r !== null ? Reflect.get(r, "carts") : null))
      : [];
    expect([await balance(l, alice), carts]).toEqual([before, [F.CARTS_FIRST]]);
  });

  it("has none of it while the country is shut", async () => {
    const l = leafWith(false);
    const answers = [
      await l.call("alice", "POST", "/v1/game/country/routes", {
        from: null,
        load: { x: 0, y: 0 },
        to: 1,
        drop: { x: 0, y: 0 },
      }),
      await cart(l, 0),
    ];
    expect(await Promise.all(answers.map(code))).toEqual([
      [404, "country_shut"],
      [404, "country_shut"],
    ]);
  });
});

/** The country's list of routes: its status, its tag, and its routes. */
async function listed(
  l: Leaf,
  held?: string,
): Promise<{ status: number; tag: string; routes: Record<string, unknown>[] }> {
  const res = await l.app.request(
    "/v1/game/country/routes",
    held === undefined ? {} : { headers: { "If-None-Match": `"${held}"` } },
  );
  if (res.status !== 200)
    return {
      status: res.status,
      tag: (res.headers.get("etag") ?? "").replace(/^W\//, "").replaceAll('"', ""),
      routes: [],
    };
  const body = await jsonOf(res);
  const routes = Array.isArray(body["routes"]) ? body["routes"] : [];
  return { status: 200, tag: String(body["tag"]), routes };
}

/**
 * The country's list of routes once `ok` holds of it, asked a millisecond at a time: it is made again on
 * a fiber of its own. Past `WITHIN`, the list as it is, for the test to say what is wrong with it.
 */
async function listedOnce(
  l: Leaf,
  ok: (list: Awaited<ReturnType<typeof listed>>) => boolean,
  by = performance.now() + WITHIN,
) {
  const list = await listed(l);
  if (ok(list) || performance.now() > by) return list;
  await Bun.sleep(1);
  return listedOnce(l, ok, by);
}

describe("the country's list of routes", () => {
  it("lists a route joined with the legs its mark has, moves its tag with a cart bought, and moves the route with its home", async () => {
    const l = leafWith();
    const { ends, loadTile } = await docked(l);
    const empty = await listed(l);
    expect([empty.status, empty.routes]).toEqual([200, []]);
    const joined = await jsonOf(await l.settled("alice", "POST", "/v1/game/country/routes", ends));
    const plan = testRegion().layout;
    const legged = legsOf(plan, OUTPOST().n, A.n);
    const first = await listedOnce(l, (list) => list.routes.length === 1);
    expect(first.routes).toEqual([
      {
        // Its loading dock (the outpost's, on its tile): with its owner, the route's identity.
        dock: { site: OUTPOST().n, tile: loadTile },
        route: 0,
        from: OUTPOST().n,
        to: A.n,
        length: Number(joined["length"]),
        legs: legged?.legs,
        towns: legged?.towns,
        carts: F.CARTS_FIRST,
        since: expect.any(Number),
        owner: alice,
        // As a mark shows it: none while Leaf knows no name for the player.
        name: null,
      },
    ]);
    // Asked again with its tag: the same.
    expect((await listed(l, first.tag)).status).toBe(304);
    // A cart bought: the list moves, and the tag held is a miss.
    expect((await cart(l, nameIn(joined))).status).toBe(200);
    await listedOnce(l, (list) => list.tag !== first.tag);
    const bought = await listed(l, first.tag);
    expect([bought.status, bought.routes[0]?.["carts"]]).toEqual([200, F.CARTS_FIRST + 1]);
    // The home moved a day on: its route's home end goes with it, of the length worked out for the new site.
    l.clock.now += 25 * 60 * 60_000;
    expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: B.n })).status).toBe(200);
    const moved = (await listedOnce(l, (list) => list.routes[0]?.["to"] === B.n)).routes[0];
    expect([moved?.["to"], moved?.["length"], moved?.["legs"]]).toEqual([
      B.n,
      routeLength(plan, OUTPOST().n, B.n),
      legsOf(plan, OUTPOST().n, B.n)?.legs,
    ]);
  }, 120_000);

  it("names a route from the home by the home's dock, not the home's site: the same dock as the home moves, its from end the new site", async () => {
    const l = leafWith();
    expect((await l.settled("alice", "POST", "/v1/game/country/routes", await fedFromHome(l))).status).toBe(200);
    const before = (await listedOnce(l, (list) => list.routes.length === 1)).routes[0];
    expect([before?.["from"], before?.["dock"]]).toEqual([A.n, { site: null, tile: expect.any(Number) }]);
    // A day on, the home moved to B: the route goes with it, its dock the same.
    l.clock.now += 25 * 60 * 60_000;
    expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: B.n })).status).toBe(200);
    const after = (await listedOnce(l, (list) => list.routes[0]?.["from"] === B.n)).routes[0];
    expect([after?.["from"], after?.["dock"]]).toEqual([B.n, before?.["dock"]]);
  }, 120_000);

  it("carries a weak tag, gzip or not, and answers 304 to it sent back weak or strong", async () => {
    const l = leafWith();
    const { ends } = await docked(l);
    expect((await l.settled("alice", "POST", "/v1/game/country/routes", ends)).status).toBe(200);
    const { tag } = await listedOnce(l, (list) => list.routes.length === 1);
    const ask = (headers: Record<string, string>) => l.app.request("/v1/game/country/routes", { headers });
    const tags = await Promise.all(["gzip", "identity"].map((e) => ask({ "Accept-Encoding": e })));
    expect(tags.map((res) => res.headers.get("etag"))).toEqual([`W/"${tag}"`, `W/"${tag}"`]);
    // As a proxy in front of Leaf may hand it on, weak; or as the page itself sends it.
    const again = await Promise.all([`W/"${tag}"`, `"${tag}"`].map((held) => ask({ "If-None-Match": held })));
    expect(again.map((res) => res.status)).toEqual([304, 304]);
  }, 120_000);

  it("is sent gzipped to a browser that takes gzip, the same list, and as it is to one that does not", async () => {
    const l = leafWith();
    const { ends } = await docked(l);
    expect((await l.settled("alice", "POST", "/v1/game/country/routes", ends)).status).toBe(200);
    const plain = await listedOnce(l, (list) => list.routes.length === 1);
    const ask = (encoding: string) =>
      l.app.request("/v1/game/country/routes", { headers: { "Accept-Encoding": encoding } });
    // Everybody at once, as on launch day: each answer the same zipped list.
    const zipped = await Promise.all(Array.from({ length: 20 }, () => ask("gzip, deflate, br")));
    const bodies = await Promise.all(
      zipped.map(
        async (res) =>
          [
            res.headers.get("content-encoding"),
            res.headers.get("vary"),
            new Uint8Array(await res.arrayBuffer()),
          ] as const,
      ),
    );
    for (const [encoding, vary, body] of bodies) {
      expect([encoding, vary]).toEqual(["gzip", "accept-encoding"]);
      expect(JSON.parse(new TextDecoder().decode(Bun.gunzipSync(body)))).toEqual({
        tag: plain.tag,
        routes: plain.routes,
      });
    }
    const none = await ask("identity");
    expect([none.headers.get("content-encoding"), (await jsonOf(none))["tag"]]).toEqual([null, plain.tag]);
  }, 120_000);

  it("is nothing while the country is shut, as its lands are not", async () => {
    const { app } = leafWith(false);
    const shut = await app.request("/v1/game/country/routes");
    expect([shut.status, await shut.json()]).toEqual([
      404,
      { code: "country_shut", message: "The country is not open yet" },
    ]);
  });
});

describe("where a loading dock may send", () => {
  it("is each other yard of the player's at its cart dock, with the road's length, a cart's time there and back and what a cart carries", async () => {
    const l = leafWith();
    const { load, drop } = await docked(l);
    const answer = await sends(l, OUTPOST().n, load);
    const length = routeLength(testRegion().layout, OUTPOST().n, A.n);
    expect([answer.status, await jsonOf(answer)]).toEqual([
      200,
      {
        carries: F.CART_HOLDS,
        refused: null,
        yards: [{ site: null, town: A.town, drop, length, round: F.roundTrip(length ?? 0), refused: null }],
      },
    ]);
  });

  it("says why in the rules' words: a yard with no cart dock, and a loading dock on a route already", async () => {
    const l = leafWith();
    const { load, ends } = await docked(l);
    // The cart dock taken up again: the home has none.
    const removed = await l.call("alice", "POST", "/v1/game/play/works", {
      player: alice,
      on: await onNow(l.leaf, alice),
      commands: [{ id: "r-1", do: "remove", ...ends.drop, tick: 0 }],
    });
    expect(removed.status).toBe(200);
    expect((await jsonOf(await sends(l, OUTPOST().n, load)))["yards"]).toEqual([
      {
        site: null,
        town: A.town,
        drop: null,
        length: null,
        round: null,
        refused: { code: "not_joined", message: "Build a cart dock there first" },
      },
    ]);
    const again = await l.call("alice", "POST", "/v1/game/play/works", {
      player: alice,
      on: await onNow(l.leaf, alice),
      commands: [{ id: "c-2", do: "build", kind: "cartdock", ...ends.drop, dir: 0, tick: 0 }],
    });
    expect(again.status).toBe(200);
    expect((await l.settled("alice", "POST", "/v1/game/country/routes", ends)).status).toBe(200);
    expect((await jsonOf(await sends(l, OUTPOST().n, load)))["refused"]).toEqual({
      code: "not_joined",
      message: "That dock has a route already",
    });
  });

  it("is not read for a yard or tile that does not read, refused for a yard the player has not, and none of it while the country is shut", async () => {
    const l = leafWith();
    const { load } = await docked(l);
    const asked = (query: string) => l.settled("alice", "GET", `/v1/game/country/routes/sends?${query}`);
    expect((await asked("from=nowhere&x=1&y=1")).status).toBe(400);
    expect((await asked(`from=home&x=-1&y=${load.y}`)).status).toBe(400);
    expect(await code(await asked(`from=5&x=${load.x}&y=${load.y}`))).toEqual([409, "no_such_yard"]);
    expect(await code(await sends(leafWith(false), OUTPOST().n, load))).toEqual([404, "country_shut"]);
  });
});
