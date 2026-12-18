import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";

import { playerId, type StreetInput } from "@sequoia-leaf/core";
import { actorAt } from "@sequoia-leaf/core/places.ts";
import { boxesAt } from "@sequoia-leaf/country/city/squares.ts";
import { hostAt, shopTrail, stairs, type Streets, Walk } from "@sequoia-leaf/country/city/walk.ts";
import { gateSeams } from "@sequoia-leaf/country/world";
import { TOWN_KINDS } from "@sequoia-leaf/world";
import { facadeBounds, townLots } from "@sequoia-leaf/world/city";
import { readRegion } from "@sequoia-leaf/world/regions";
import { go } from "@sequoia-leaf/world/ride";
import { Effect, Schema } from "effect";

import { WorldRegionsShown } from "../src/api/schemas.ts";
import type { Settings } from "../src/config.ts";
import { sharedStreet, survey } from "../src/live/street.ts";
import { estateBox, RESERVE, WorldGrowth } from "../src/world/growth.ts";
import { outpostLand } from "../src/world/land.ts";
import { WorldRegions } from "../src/world/regions.ts";
import { checkRide } from "../src/world/rides.ts";
import { fakeBackend, rejection, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const ORIGIN = "https://leaf.seqwawa.com";
const T0 = Date.UTC(2026, 11, 10, 12);
// One database on disk for the file, so a Leaf started again reads what the last one grew.
const dir = mkdtempSync(join(process.env.TMPDIR ?? "/tmp", "leaf-regions-"));
const databasePath = join(dir, "leaf.db");

/** A Leaf with the world open on that database, Alice signed in. */
function leafWith(config: Partial<Settings>) {
  const { fetcher } = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")) });
  const leaf = testLeaf({ now: T0 }, fetcher, { worldOpen: true, databasePath, ...config });
  const app = leaf.app();
  const send = (method: string, path: string, body?: unknown, also: Record<string, string> = {}) =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: { Cookie: "seq_session=alice-token", Origin: ORIGIN, "Content-Type": "application/json", ...also },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  return { leaf, app, send };
}

// The first Leaf: growth off, so the test decides when it looks; every home but 35 held, short of the reserve.
const first = leafWith({ worldGrow: false });
let grew = 0;
let extension: {
  streets: Streets;
  fresh: Streets;
  known: Streets["residents"];
  before: number;
  centre: Streets["centre"];
};
function arrive(streets: Streets, start: { x: number; y: number }) {
  const visitor = new Walk(streets, undefined, start);
  const press = (input: StreetInput) => {
    visitor.input(input);
    for (let i = 0; i < 1800; i++) {
      visitor.step(1 / 40);
      if (!visitor.body.going && i >= 14) break;
    }
    for (let i = 0; i < 12; i++) visitor.step(1 / 40);
  };
  return { visitor, press };
}

beforeAll(async () => {
  const sites = await first.leaf.run(WorldRegions.use((r) => Effect.succeed(r.now()?.world.sites ?? [])));
  const homes = sites.filter((s) => s.kind === "home");
  const held = homes.slice(0, homes.length - (RESERVE.homes - 5));
  await first.leaf.query((sql) =>
    Effect.forEach(
      held,
      (s) => sql`INSERT INTO world_homes (site, player_id, moved_at) VALUES (${s.id}, ${`p-${s.id}`}, ${T0})`,
    ).pipe(Effect.as([])),
  );
  grew = await first.leaf.run(
    Effect.scoped(
      Effect.gen(function* () {
        const city = yield* sharedStreet;
        if (!city) throw Error("No streets in the open country");
        const streets = city.streets;
        const before = streets.towns.length,
          centre = streets.centre;
        const known = new Map(streets.residents);
        const n = yield* WorldGrowth.use((g) => g.look);
        const regions = yield* WorldRegions;
        const fresh = survey(regions);
        if (!fresh) throw Error("No joined country");
        extension = { streets, fresh, known, before, centre };
        return n;
      }),
    ),
  );
}, 180_000);
afterAll(async () => {
  await first.app.dispose();
  await first.leaf.dispose();
  rmSync(dir, { recursive: true, force: true });
});

describe("the world as it grows", () => {
  it("opens the new town to an ongoing walk and builds from that town’s orders when the land is clear", () => {
    const { streets, fresh, known, before, centre } = extension;
    expect(streets.towns.length).toBeGreaterThan(before);
    expect(streets.centre).toEqual(centre);
    expect(streets.lots).toEqual(fresh.lots);
    expect(streets.places).toEqual(fresh.places);
    expect(streets.residents.size).toBeGreaterThan(known.size);
    for (const entry of known.values()) expect(streets.residents.get(entry.resident.id)).toBe(entry);
    for (const { resident, home } of streets.residents.values()) {
      if (home.town === undefined) continue;
      expect(fresh.residents.get(resident.id)?.resident.steps).toEqual(resident.steps);
      for (const p of resident.steps) expect(streets.lane(Math.floor(p.x / 16), Math.floor(p.y / 16))).toBe(true);
    }
    const build = streets.lots.find((l) => l.town !== undefined && l.stage > 0);
    if (!build || build.town === undefined) throw Error("No neighbours due to move in");
    streets.filled(36);
    expect(streets.at(build.x, build.y)).toBeUndefined();
    const at = { x: build.x * 16 + 8, y: build.y * 16 + 8 };
    expect(streets.growingUnder(at, 36, 0, build.town)).toBe(true);
    streets.filled(36, at, build.town);
    expect(streets.at(build.x, build.y)).toBeUndefined();
    streets.filled(36, undefined, build.town);
    expect(streets.at(build.x, build.y)).toBe(build);
    expect(streets.outlying.filter(Boolean)).toHaveLength(1);
  });
  it("keeps estates as wide as the widest yard and as deep as the deepest, never sized by area", () => {
    // By area the deep yard (56 by 68) would win and the long one's 88 would go short.
    expect(
      estateBox([
        { w: 88, h: 40 },
        { w: 56, h: 68 },
      ]),
    ).toEqual({ w: 88, h: 68 });
    // No larger than a grown region makes room for, each way.
    expect(
      estateBox([
        { w: 150, h: 40 },
        { w: 40, h: 110 },
      ]),
    ).toEqual({ w: 120, h: 92 });
  });

  it("grows regions while its free homes fall short of the reserve, until they meet it", async () => {
    expect(grew).toBeGreaterThan(0);
    const free = await first.leaf.run(WorldGrowth.use((g) => g.free));
    expect(free.homes).toBeGreaterThanOrEqual(RESERVE.homes);
    expect(free.estates).toBeGreaterThanOrEqual(RESERVE.estates);
    // Great estates too (13-12): the first region has none, so the world grows one region at least for them.
    expect(free.great).toBeGreaterThanOrEqual(RESERVE.great);
    // And another look grows none.
    expect(await first.leaf.run(WorldGrowth.use((g) => g.look))).toBe(0);
  });

  it("keeps each region grown in the database, the next numbered on from those before", async () => {
    const rows = await first.leaf.query<{ region: number; file: string }>(
      (sql) => sql`SELECT region, file FROM world_regions ORDER BY region`,
    );
    expect(rows.map((r) => r.region)).toEqual(Array.from({ length: grew }, (_, k) => k + 1));
    for (const r of rows) {
      const raw = readRegion(r.file);
      expect(raw.region).toBe(r.region);
      expect(raw.towns.every((t) => !t.district)).toBe(true);
    }
    // A region is never changed or removed: the database refuses, and it stays as it was.
    const was = await first.leaf.query<{ made_at: number }>(
      (sql) => sql`SELECT made_at FROM world_regions WHERE region = 1`,
    );
    await rejection(first.leaf.query((sql) => sql`UPDATE world_regions SET made_at = 0 WHERE region = 1`));
    await rejection(first.leaf.query((sql) => sql`DELETE FROM world_regions WHERE region = 1`));
    expect(await first.leaf.query((sql) => sql`SELECT made_at FROM world_regions WHERE region = 1`)).toEqual(was);
  });

  it("lists the regions and serves each one's file and pictures by tag, unchanged at that tag", async () => {
    const listed = Schema.decodeUnknownSync(WorldRegionsShown)(
      await (await first.send("GET", "/v1/game/world/regions")).json(),
    );
    expect(listed.regions.map((r) => r.region)).toEqual(Array.from({ length: grew + 1 }, (_, k) => k));
    expect(listed.regions[0]?.size).toBe(4096);
    expect(listed.regions[1]?.size).toBe(2048);
    const one = listed.regions[1];
    if (one === undefined) throw new Error("no region 1");
    const file = await first.send("GET", "/v1/game/world/regions/1/world.json");
    expect(file.status).toBe(200);
    expect(file.headers.get("etag")).toBe(one.etag);
    expect(file.headers.get("cache-control")).toContain("immutable");
    const grownFile = readRegion(await file.text());
    expect(grownFile.cell).toEqual(one.cell);
    expect(grownFile.towns.flatMap(townLots).length).toBeGreaterThan(10);
    for (const town of grownFile.towns) {
      const roofs = townLots(town).map(facadeBounds);
      for (const { x, y } of boxesAt(town)) {
        expect(roofs.some((r) => x + 0.625 > r.x && x - 0.625 < r.x + r.w && y > r.y && y - 2 < r.y + r.h)).toBe(false);
      }
    }
    const fetched = await first.send("GET", "/v1/game/world/regions/1/world.json");
    expect(readRegion(await fetched.text()).towns).toEqual(grownFile.towns);
    const ground = await first.send("GET", "/v1/game/world/regions/1/ground.png");
    expect(ground.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await ground.arrayBuffer()).subarray(1, 4)).toEqual(new TextEncoder().encode("PNG"));
    const again = await first.send("GET", "/v1/game/world/regions/1/sites.png", undefined, {
      "If-None-Match": one.etag,
    });
    expect(again.status).toBe(304);
    expect((await first.send("GET", "/v1/game/world/regions/99/world.json")).status).toBe(404);
  });

  it("takes a home on a grown region as on the first: its land made from its own region's ground", async () => {
    const country = await first.leaf.run(WorldRegions.use((r) => Effect.succeed(r.now())));
    const site = country?.regions[1]?.file.sites.find((s) => s.kind === "home");
    if (site === undefined) throw new Error("no home on region 1");
    const taken = await first.send("POST", "/v1/game/world/claim", { site: site.id });
    expect(taken.status).toBe(200);
    expect(await taken.json()).toEqual({ site: site.id });
  });

  it("walks up to the traders and the post in each new market", () => {
    const { streets, before } = extension;
    for (const town of streets.towns.slice(before)) {
      const q = town.square;
      const start = { x: q.x + q.w / 2, y: q.y + q.h / 2 };
      const stalls = streets.furniture.filter(
        (a) => a.kind === "stall" && a.x >= q.x && a.x < q.x + q.w && a.y >= q.y && a.y < q.y + q.h,
      );
      expect(stalls.length).toBeGreaterThan(0);
      const traders = new Set<string>();
      for (const stall of stalls) {
        const { visitor, press } = arrive(streets, start);
        press({ kind: "tap", x: (stall.x + stall.w / 2) * 16, y: (stall.y + stall.h) * 16 - 19 });
        const line = visitor.conversation;
        if (!line) throw Error("No one at the stall");
        traders.add(line.who);
        press({ kind: "reply", index: 0 });
        expect(visitor.conversation?.text).not.toBe(line.text);
        expect(visitor.conversation?.who).toBe(line.who);
        press({ kind: "reply", index: 0 });
        expect(visitor.conversation?.choices.find((c) => c.link?.id === "orders")?.link?.index).toBe(town.id);
      }
      expect(traders.size).toBe(stalls.length);
      for (const { x, y, name } of boxesAt(town)) {
        const { visitor, press } = arrive(streets, start);
        press({ kind: "tap", x: x * 16, y: y * 16 - 15 });
        expect(visitor.conversation?.choices.find((c) => c.link?.id === "post")?.link).toEqual({
          id: "post",
          index: town.id,
          value: name,
        });
      }
    }
  });

  it("takes the local shop signs to both floors and reads the order for the right town", async () => {
    const { streets, before } = extension;
    const world = await first.leaf.run(WorldRegions.use((r) => Effect.succeed(r.now()?.world)));
    if (!world) throw Error("No country");
    const shops = streets.shops.filter((l) => l.town !== undefined && l.town >= before);
    expect(shops.length).toBeGreaterThanOrEqual(2);
    const orders = new Set<number>();
    for (const shop of shops) {
      const town = shop.town === undefined ? undefined : world.towns[shop.town];
      const start = town && world.nodes[town.node];
      if (!town || !start) throw Error("Shop with no town");
      const { visitor, press } = arrive(streets, start);
      press({ kind: "track", index: shopTrail(shop.use, shop.town) });
      expect(visitor.room).toBe(shop);
      press({ kind: "tap", ...hostAt(shop) });
      const conversation = visitor.conversation;
      expect(conversation?.who).toBe(actorAt(shop.use, 0).name);
      for (const [index] of (conversation?.choices ?? []).entries()) {
        press({ kind: "reply", index });
        const receipt = visitor.conversation?.choices.find((c) => c.link?.id === "orders");
        if (receipt) {
          expect(receipt.link?.index).toBe(town.id);
          orders.add(town.id);
          break;
        }
      }
      press({ kind: "close" });
      press({ kind: "tap", ...stairs(shop) });
      expect(visitor.floor).toBe(1);
      press({ kind: "tap", ...hostAt(shop, 1) });
      expect(visitor.conversation?.who).toBe(actorAt(shop.use, 1).name);
      press({ kind: "close" });
      press({ kind: "travel", x: start.x * 16, y: start.y * 16 });
      expect(visitor.room).toBeNull();
      expect(Math.hypot(visitor.body.x - start.x * 16, visitor.body.y - start.y * 16)).toBeLessThan(8);
    }
    expect(orders.size).toBe(world.towns.length - before);
  });

  it("follows a ride from Guild City to a gate on a grown region", async () => {
    const country = await first.leaf.run(WorldRegions.use((r) => Effect.succeed(r.now())));
    const world = country?.world;
    const gate = country?.regions[1]?.file.sites[0]?.node;
    if (world === undefined || gate === undefined) throw new Error("no grown region");
    const { from } = go(world, world.towns[0]?.node ?? 0, gate, 0);
    const wire = {
      from: { edge: from.edge, s: from.s, dir: from.dir, speed: from.speed, heading: from.heading },
      to: gate,
      ago: 0,
    };
    const checked = checkRide(world, wire, 0);
    expect("refused" in checked ? checked.refused : null).toBeNull();
  });

  it("reads the regions it grew again as it starts", async () => {
    const again = leafWith({ worldGrow: false });
    try {
      const country = await again.leaf.run(WorldRegions.use((r) => Effect.succeed(r.now())));
      expect(country?.regions.length).toBe(grew + 1);
    } finally {
      await again.app.dispose();
      await again.leaf.dispose();
    }
  });

  it("keeps the worker that grows to under half a core", async () => {
    const metrics = await first.leaf.metrics();
    const core = Number(/leaf_world_growth_core(?:\{[^}]*\})? ([\d.e-]+)/.exec(metrics)?.[1] ?? NaN);
    expect(core).toBeGreaterThan(0);
    expect(core).toBeLessThan(0.5);
  });

  it("grows nothing by itself while WORLD_GROW is off: a home taken asks for no look", async () => {
    // The first Leaf has it off, and a home was taken on it above: only the test's own looks grew anything.
    const rows = await first.leaf.query<{ n: number }>((sql) => sql`SELECT count(*) AS n FROM world_regions`);
    expect(rows[0]?.n).toBe(grew);
  });

  it("replaces even the last gates of all six kinds together while homes are plentiful", async () => {
    const { leaf } = first;
    const regions = await leaf.run(WorldRegions);
    const before = regions.now();
    if (!before) throw new Error("no world");
    const held = before.world.sites.filter((s) => s.kind === "outpost");
    await leaf.query((sql) =>
      Effect.forEach(
        held,
        (s) => sql`INSERT INTO world_outposts (site, player_id, taken_at) VALUES (${s.id}, ${`p-${s.id}`}, ${T0})`,
      ).pipe(Effect.as([])),
    );
    const growth = await leaf.run(WorldGrowth);
    const left = await leaf.run(growth.free);
    expect(left.homes).toBeGreaterThanOrEqual(RESERVE.homes);
    for (const kind of TOWN_KINDS) expect(left.gates[kind]).toBe(0);
    expect(await leaf.run(growth.look)).toBe(1);
    const after = regions.now();
    if (!after) throw new Error("no world");
    expect(after.world.sites.slice(0, before.world.sites.length)).toEqual([...before.world.sites]);
    const gates = after.world.sites.slice(before.world.sites.length).filter((s) => s.kind === "outpost");
    const free = await leaf.run(growth.free);
    for (const kind of TOWN_KINDS) {
      const offered = gates.filter((s) => after.world.towns[s.town]?.kind === kind);
      expect(offered.length).toBeGreaterThanOrEqual(RESERVE.gates);
      expect(free.gates[kind]).toBe(offered.length);
    }
    for (const gate of gates) {
      const sited = regions.site(gate.id);
      if (!sited) throw new Error("no gate");
      const land = outpostLand({ ...regions.ground(sited), place: sited.place }, gateSeams(after.world, gate));
      expect("record" in land).toBe(true);
    }
    expect(await leaf.run(growth.look)).toBe(0);
  }, 180_000);
});
