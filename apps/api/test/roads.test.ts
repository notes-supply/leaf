/**
 * The Guild Works' road upgrades (`world/roads.ts`): every road of the world takes Coins from any member, keyed by their
 * own id for each gift, and goods of its town counted from what they sell to that town's building; a step paid for by
 * both makes carts on it faster for every yard, which is told its ways that much shorter. Shut, nothing is given.
 */
import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { type PlayerId, playerId, PURSE_HEADER } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { readWorld, roadsOf, route } from "@sequoia-leaf/world";
import { Effect, Schema } from "effect";

import { RoadsShown } from "../src/api/schemas.ts";
import { WorldClaims } from "../src/world/claims.ts";
import { TownOrders } from "../src/world/orders.ts";
import { ROAD_GIFT, roadGiftKey } from "../src/world/roads.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("70000000-0000-0000-0000-000000000001");
const bob = playerId("70000000-0000-0000-0000-000000000002");
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token" };
const ORIGIN = "https://leaf.seqwawa.com";
const T0 = Date.UTC(2026, 11, 13, 16);

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const roads = roadsOf(world);
const home = world.sites.find((s) => s.kind === "home");

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});
const shownAll = Schema.decodeUnknownSync(RoadsShown);

/** A Leaf with the world open and road works open or shut; Alice holding a home, both members with `coins` Coins. */
async function open(worldRoads = true, coins = 10_000_000) {
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
  });
  const leaf = testLeaf({ now: T0 }, fetcher, { worldOpen: true, worldRoads });
  const app = leaf.app();
  leaves.push(leaf, app);
  const send = (method: string, path: string, player: PlayerId, body?: unknown) =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: { Cookie: `seq_session=${SESSIONS[player]}`, Origin: ORIGIN, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  await leaf.query((sql) =>
    Effect.gen(function* () {
      for (const p of [alice, bob]) {
        yield* sql`INSERT OR IGNORE INTO coins (player_id, balance) VALUES (${p}, 0)`;
        yield* sql`INSERT INTO coin_entries (player_id, amount, reason, game, key, at, earned)
          VALUES (${p}, ${coins}, 'Earned in the Works', 'works', ${`seed:${p}`}, ${T0}, 1)`;
      }
      return [];
    }),
  );
  const all = async (player: PlayerId) => shownAll(await (await send("GET", "/v1/game/world/roads", player)).json());
  const give = (player: PlayerId, road: number, body: unknown) =>
    send("POST", `/v1/game/world/roads/${road}`, player, body);
  /** What a member's yard says it sold to a town's building, as its postcard tells Leaf. */
  const sold = (player: PlayerId, town: number, goods: Record<string, number>) =>
    leaf.run(
      TownOrders.use((o) =>
        o.keep(player, JSON.stringify({ waiting: "", till: 0, built: [{ town, sold: goods }] }), T0),
      ),
    );
  return { leaf, send, all, give, sold };
}

describe("the Guild Works' roads", () => {
  it("are shown to everyone, step 0 at first, with what the first step asks; shut, a gift is refused and nothing moves", async () => {
    const { leaf, all, give } = await open(false);
    const shown = await all(alice);
    expect(shown.open).toBe(false);
    expect(shown.roads.map((r) => r.road)).toEqual(roads.map((r) => r.key));
    expect(shown.roads[0]).toMatchObject({
      step: 0,
      faster: 1,
      finished: false,
      next: { coins: 2_000_000, goods: 2_000_000 },
      given: { coins: 0, goods: {}, worth: 0 },
      members: 0,
    });
    const res = await give(alice, roads[0]?.key ?? 0, { coins: 1000, id: "a" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "roads_shut" });
    expect(await leaf.query((sql) => sql`SELECT count(*) AS n FROM road_coins`)).toEqual([{ n: 0 }]);
  });

  it("take a member's Coins once for each id of theirs, the purse after on the answer, shown as theirs and the road's", async () => {
    const { leaf, all, give } = await open();
    const road = roads[0]?.key ?? 0;
    const first = await give(alice, road, { coins: 400_000, id: "gift-1" });
    expect(first.status).toBe(200);
    expect(JSON.parse(first.headers.get(PURSE_HEADER) ?? "null")).toMatchObject({ coins: 10_000_000 - 400_000 });
    await give(alice, road, { coins: 400_000, id: "gift-1" });
    await give(bob, road, { coins: 100_000, id: "gift-1" });
    const paid = await leaf.query(
      (sql) => sql`SELECT amount, reason FROM coin_entries WHERE key = ${roadGiftKey(road, alice, "gift-1")}`,
    );
    expect(paid).toEqual([{ amount: -400_000, reason: ROAD_GIFT }]);
    const r = (await all(alice)).roads.find((x) => x.road === road);
    expect(r).toMatchObject({
      step: 0,
      given: { coins: 500_000 },
      members: 2,
      yours: { coins: 400_000 },
      next: { coins: 1_500_000, goods: 2_000_000 },
    });
  });

  it("refuse a gift past the purse, of no whole Coins, to no road, or with a body that is not one, moving nothing", async () => {
    const { leaf, give, send } = await open(true, 1000);
    const road = roads[1]?.key ?? 0;
    const code = async (res: Response) => [res.status, Reflect.get(Object(await res.json()), "code")];
    expect(await code(await give(alice, road, { coins: 5000, id: "x" }))).toEqual([409, "not_enough_coins"]);
    expect(await code(await give(alice, road, { coins: 0, id: "x" }))).toEqual([409, "bad_amount"]);
    expect(await code(await give(alice, road, { coins: 10, id: "" }))).toEqual([409, "bad_amount"]);
    expect(await code(await give(alice, 999_999, { coins: 10, id: "x" }))).toEqual([409, "no_such_road"]);
    expect(await code(await send("POST", `/v1/game/world/roads/${road}`, alice, { coins: "lots" }))).toEqual([
      400,
      "invalid_road_gift",
    ]);
    expect(await leaf.query((sql) => sql`SELECT count(*) AS n FROM road_coins`)).toEqual([{ n: 0 }]);
  });

  it("count a town's goods sold to its building for its road, each save's new part once", async () => {
    const { leaf, all, sold } = await open();
    const road = roads[0];
    if (road === undefined || road.town === null) throw new Error("no road to a town");
    await sold(alice, road.town, { hull: 1000 });
    await sold(alice, road.town, { hull: 1000 });
    await sold(alice, road.town, { hull: 1500 });
    const rows = await leaf.query(
      (sql) => sql`SELECT road, thing, given FROM road_goods WHERE player_id = ${alice} ORDER BY thing`,
    );
    expect(rows).toEqual([{ road: road.key, thing: "hull", given: 1500 }]);
    const r = (await all(bob)).roads.find((x) => x.road === road.key);
    expect(r).toMatchObject({
      given: { goods: { hull: 1500 }, worth: Math.floor((1500 * F.arrivalOf(F.item("hull"), 10)) / F.MILLI) },
      members: 1,
      yours: { coins: 0, goods: {} },
    });
  });

  it("make carts faster for every yard once a step is paid for in Coins and goods: ways over the road are told shorter", async () => {
    const { leaf, send, all, give, sold } = await open(true, 5_000_000);
    const site = home;
    if (site === undefined) throw new Error("no home site");
    expect((await send("POST", "/v1/game/world/claim", alice, { site: site.id })).status).toBe(200);
    const before = await leaf.run(WorldClaims.use((c) => c.towns(alice)));
    if (before === null) throw new Error("no ways");
    // A road the home's way to some town crosses: given step 1 in Coins and in its town's goods.
    const ways = world.towns.map((t) => route(world, site.node, t.node) ?? []);
    const road = roads.find((r) => r.town !== null && ways.some((w) => w.some((e) => r.edges.includes(e))));
    if (road === undefined || road.town === null) throw new Error("no road on the home's ways");
    await give(bob, road.key, { coins: 2_000_000, id: "step-1" });
    const price = F.arrivalOf(F.item("hull"), 10);
    await sold(bob, road.town, { hull: Math.ceil((2_000_000 * F.MILLI) / price) });
    const r = (await all(alice)).roads.find((x) => x.road === road.key);
    expect(r).toMatchObject({ step: 1, next: { coins: 2_500_000, goods: 2_500_000 } });
    expect(r?.faster).toBeCloseTo(1.04, 10);
    const after = await leaf.run(WorldClaims.use((c) => c.towns(alice)));
    if (after === null) throw new Error("no ways");
    after.ways.forEach((n, t) => expect(n ?? 0).toBeLessThanOrEqual(before.ways[t] ?? 0));
    const crossing = before.ways.findIndex((n, t) => n !== null && (after.ways[t] ?? 0) < n);
    expect(crossing).toBeGreaterThanOrEqual(0);
  });
});
