import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { minecraftId, type PlayerId, playerId } from "@sequoia-leaf/core";
import { FACTORY, OUTPOST_FIRST } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";
import { Deferred, Effect, Schema } from "effect";

import { WorldShown } from "../src/api/schemas.ts";
import type { Settings } from "../src/config.ts";
import { Tripwire } from "../src/memory.ts";
import { mergeInto } from "../src/players/merge.ts";
import { landWorkers } from "../src/workers/land.ts";
import { WorldGrowth } from "../src/world/growth.ts";
import { fakeBackend, type Fakes, sessionOf, testLeaf } from "./support.ts";
import { until } from "./waits.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token" };
const ORIGIN = "https://leaf.seqwawa.com";
const T0 = Date.UTC(2026, 11, 9, 12);

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const [one = -1, two = -1] = world.sites.filter((s) => s.kind === "home").map((s) => s.id);
const outpost = world.sites.find((s) => s.kind === "outpost")?.id ?? -1;
// The caller's outposts while they hold none and new takes are shut.
const NO_OUTPOSTS = { outposts: [], price: OUTPOST_FIRST, open: false };

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

/** A Leaf with the world open (unless told otherwise), Alice and Bob signed in. */
function open(config: Partial<Settings> = { worldOpen: true }, fakes: Fakes = {}) {
  const clock = { now: T0 };
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
  });
  const leaf = testLeaf(clock, fetcher, config, fakes);
  const app = leaf.app();
  leaves.push(leaf, app);
  const send = (method: string, path: string, player: PlayerId = alice, body?: unknown, also = {}) =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: {
          Cookie: `seq_session=${SESSIONS[player]}`,
          Origin: ORIGIN,
          "Content-Type": "application/json",
          ...also,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  const claim = (player: PlayerId, site: unknown) => send("POST", "/v1/game/world/claim", player, { site });
  const seen = async (player: PlayerId = alice) => shown(await (await send("GET", "/v1/game/world", player)).json());
  return { leaf, send, claim, seen };
}

const shown = Schema.decodeUnknownSync(WorldShown);

/** A response's status and body. */
async function answer(r: Response | Promise<Response>) {
  const res = await r;
  return [res.status, await res.json()] as const;
}

type Leaf = ReturnType<typeof open>["leaf"];
const merged = (leaf: Leaf, from: PlayerId, into: PlayerId) =>
  leaf.run(mergeInto(from, into, minecraftId("b0b0b0b0-0000-4000-8000-000000000569"), T0));
const homes = (leaf: Leaf) => leaf.query((sql) => sql`SELECT site, player_id AS player FROM world_homes ORDER BY site`);

it("answers a keeper request from an older Works page with the closed shop refusal", async () => {
  const { send } = open();
  const reply = await answer(send("POST", "/v1/game/world/keeper", alice, { action: "hang", town: 1, shop: 2 }));
  expect(reply).toEqual([400, { code: "shop_shut", message: expect.any(String) }]);
});

it("refuses room actions from an older Works page and gives its key list no entries", async () => {
  const { send } = open();
  const companies = "/v1/game/world/companies";
  expect(await answer(send("GET", companies))).toEqual([200, { companies: [] }]);
  const replies = await Promise.all([
    answer(send("POST", "/v1/game/world/office", alice, { action: "enter" })),
    answer(send("POST", companies, alice, { action: "found" })),
    answer(send("GET", companies + "/1?differs=1")),
    answer(send("POST", companies + "/1/visit", alice, { rev: 1, room: 0, x: 1, y: 1 })),
  ]);
  for (const reply of replies) expect(reply).toEqual([409, { code: "no_access", message: expect.any(String) }]);
});

describe("the world's home sites", () => {
  it("writes the home size on take and measures older saves only when their revision is missing", async () => {
    const { claim, leaf } = open();
    expect((await claim(alice, one)).status).toBe(200);
    const sizes = () =>
      leaf.query<{ w: number; h: number }>(
        (sql) => sql`SELECT estate_w AS w, estate_h AS h FROM play_state WHERE game = 'works' AND estate_rev = rev`,
      );
    const first = await sizes();
    expect(first).toHaveLength(1);
    expect(first[0]?.w).toBeGreaterThan(0);
    expect(first[0]?.h).toBeGreaterThan(0);
    await leaf.query((sql) => sql`UPDATE play_state SET estate_w = 1, estate_rev = rev - 1 WHERE game = 'works'`);
    await leaf.run(WorldGrowth.use((g) => g.free));
    expect(await sizes()).toEqual(first);
    // A current revision needs no worker even while another job holds the land turn.
    const free = await leaf.run(landWorkers.run("grow")(WorldGrowth.use((g) => g.free)));
    expect(free.homes).toBeGreaterThan(0);
  });
  it("are none of anybody's while the world is shut: every route 404, hello silent", async () => {
    const { send, claim, leaf } = open({});
    expect(await answer(send("GET", "/v1/game/world"))).toEqual([404, expect.objectContaining({ code: "world_shut" })]);
    expect(await answer(claim(alice, one))).toEqual([404, expect.objectContaining({ code: "world_shut" })]);
    expect((await send("DELETE", "/v1/game/world/claim")).status).toBe(404);
    expect(await (await send("GET", "/v1/game/hello")).json()).not.toHaveProperty("world");
    expect(await leaf.query((sql) => sql`SELECT count(*) AS n FROM world_homes`)).toEqual([{ n: 0 }]);
  });

  it("open, hello says so; a site taken is the taker's, with their name for its plate", async () => {
    const { send, claim, seen } = open();
    expect(await (await send("GET", "/v1/game/hello")).json()).toMatchObject({ world: true });
    expect(await seen()).toEqual({
      claims: [],
      outposts: [],
      mine: null,
      my_outposts: NO_OUTPOSTS,
      placed: false,
      settled: false,
      stood: [],
      picked: false,
      returned: [],
    });
    expect(await answer(claim(alice, one))).toEqual([200, { site: one }]);
    // Taking it set Alice's yard on its land: a new yard, written once.
    expect(await seen(bob)).toEqual({
      claims: [{ site: one, player: alice, name: "Alice", rev: 1 }],
      outposts: [],
      mine: null,
      my_outposts: NO_OUTPOSTS,
      placed: false,
      settled: false,
      stood: [],
      picked: false,
      returned: [],
    });
    expect((await seen()).mine).toBe(one);
  });

  it("raced for by two members at once, goes to exactly one; the other is told `taken`", async () => {
    const { claim, seen } = open();
    const [a, b] = await Promise.all([claim(alice, one), claim(bob, one)]);
    expect([a.status, b.status].toSorted((x, y) => x - y)).toEqual([200, 409]);
    expect(await (a.status === 409 ? a : b).json()).toMatchObject({ code: "taken" });
    expect((await seen()).claims).toHaveLength(1);
  });

  it("moved, frees the old site as it takes the new; a move to a held site leaves the holder where they were", async () => {
    const { claim, seen } = open();
    await claim(alice, one);
    expect(await answer(claim(alice, two))).toEqual([200, { site: two }]);
    expect(await answer(claim(bob, one))).toEqual([200, { site: one }]);
    expect(await answer(claim(alice, one))).toEqual([409, expect.objectContaining({ code: "taken" })]);
    const { claims } = await seen();
    expect(claims).toHaveLength(2);
    expect(claims).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ site: one, player: bob }),
        expect.objectContaining({ site: two, player: alice }),
      ]),
    );
  }, 20_000);

  it("leaves a move unwritten if the world worker takes too long, and gives the next yard its turn", async () => {
    const { leaf, claim } = open({ worldOpen: true }, { testClock: true });
    const text = await keepBobs(leaf, 3);
    await holds(leaf, one, bob);
    const done = Deferred.makeUnsafe<void>();
    const growing = leaf.run(landWorkers.run("grow")(Deferred.await(done)));
    try {
      await until(() => landWorkers.status().active?.kind === "grow", "growth started");
      const moving = claim(bob, two);
      await leaf.run(leaf.asleep(2000));
      const surge = new Tripwire(0).sample(200 * 1024 * 1024);
      expect(surge?.land).toEqual({ active: { kind: "grow", ageMs: expect.any(Number) }, waiting: 1 });
      await leaf.adjust("2 seconds");
      expect(await answer(moving)).toEqual([
        409,
        { code: "not_laid", message: "Leaf could not make that land just now. Try again." },
      ]);
      expect(await homes(leaf)).toEqual([{ player: bob, site: one }]);
      expect(await leaf.query((sql) => sql`SELECT rev, state, placed FROM play_state`)).toEqual([
        { rev: 3, state: text, placed: 0 },
      ]);
      expect(landWorkers.status().waiting).toBe(0);
    } finally {
      await leaf.run(Deferred.succeed(done, undefined));
      await growing;
    }
    expect(await leaf.run(landWorkers.run("house")(Effect.sync(landWorkers.status)))).toMatchObject({
      active: { kind: "house" },
      waiting: 0,
    });
    expect(landWorkers.status()).toEqual({ active: null, waiting: 0 });
  });

  it("claimed again where it is already held, changes nothing", async () => {
    const { leaf, claim } = open();
    await claim(alice, one);
    const before = await homes(leaf);
    expect(await answer(claim(alice, one))).toEqual([200, { site: one }]);
    expect(await homes(leaf)).toEqual(before);
  });

  it("refuses an outpost site, a site the world does not have, and a body that names none", async () => {
    const { claim, seen } = open();
    expect(await answer(claim(alice, outpost))).toEqual([409, expect.objectContaining({ code: "outpost" })]);
    expect(await answer(claim(alice, 99_999))).toEqual([404, expect.objectContaining({ code: "no_such_site" })]);
    expect(await answer(claim(alice, "one"))).toEqual([400, expect.objectContaining({ code: "invalid_site" })]);
    expect(await seen()).toEqual({
      claims: [],
      outposts: [],
      mine: null,
      my_outposts: NO_OUTPOSTS,
      placed: false,
      settled: false,
      stood: [],
      picked: false,
      returned: [],
    });
  });

  it("is never given up once taken (the yard stands on its land), but by a holder with no yard; giving up none changes nothing", async () => {
    const { leaf, send, claim, seen } = open();
    await claim(alice, one);
    expect(await answer(send("DELETE", "/v1/game/world/claim"))).toEqual([
      409,
      expect.objectContaining({ code: "settled" }),
    ]);
    expect((await seen()).mine).toBe(one);
    await holds(leaf, two, bob);
    expect(await answer(send("DELETE", "/v1/game/world/claim", bob))).toEqual([200, { site: null }]);
    expect(await answer(send("DELETE", "/v1/game/world/claim", bob))).toEqual([200, { site: null }]);
    expect(await answer(claim(bob, two))).toEqual([200, { site: two }]);
  });

  it("are held to one holder a site and one site a player by the database itself", async () => {
    const { leaf } = open();
    await leaf.query((sql) => sql`INSERT INTO world_homes (site, player_id, moved_at) VALUES (${one}, ${alice}, 0)`);
    const write = (site: number | undefined, player: PlayerId) =>
      leaf
        .query((sql) => sql`INSERT INTO world_homes (site, player_id, moved_at) VALUES (${site}, ${player}, 0)`)
        .then(
          () => "written",
          () => "refused",
        );
    expect(await write(one, bob)).toBe("refused");
    expect(await write(two, alice)).toBe("refused");
  });
});

/** A site held by a player as the database keeps it, no yard set on its land: as held before homes had lands. */
const holds = (leaf: Leaf, site: number, player: PlayerId) =>
  leaf.query((sql) => sql`INSERT INTO world_homes (site, player_id, moved_at) VALUES (${site}, ${player}, 0)`);

/** Bob's Works yard, kept at `rev` as Leaf keeps one, at T0: its stored text. */
async function keepBobs(leaf: Leaf, rev: number) {
  const yard = staged("mid");
  yard.at = T0;
  const text = FACTORY.encode(yard);
  await leaf.query(
    (sql) =>
      sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${bob}, 'works', ${rev}, ${text}, ${T0})`,
  );
  return text;
}

/** Every row of every table, to hold a read to writing nothing. */
async function everything(leaf: Leaf) {
  const tables = await leaf.query(
    (sql) => sql<{ name: string }>`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`,
  );
  const rows: Record<string, unknown> = {};
  for (const { name } of tables) {
    // oxlint-disable-next-line no-await-in-loop -- one table after another
    rows[name] = await leaf.query((sql) => sql`SELECT * FROM ${sql(name)}`);
  }
  return rows;
}

/** Alice's page asking for the yard on a site, with any headers it adds. */
const yardOf = (send: ReturnType<typeof open>["send"], site: unknown, also = {}) =>
  send("GET", `/v1/game/world/yard/${String(site)}`, alice, undefined, also);

/** A field of something read off JSON. */
const field = (v: unknown, k: string): unknown => (typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined);
/** The yard a view or still holds, read off its text. */
function yardIn(v: unknown): Record<string, unknown> {
  const yard = field(v, "yard");
  const parsed: unknown = typeof yard === "string" ? JSON.parse(yard) : null;
  return typeof parsed === "object" && parsed !== null ? Object.fromEntries(Object.entries(parsed)) : {};
}

describe("a held site's yard", () => {
  it("is the holder's yard as kept: the rules' still of what is stored, and its rev", async () => {
    const { leaf, send, seen } = open();
    const text = await keepBobs(leaf, 3);
    await holds(leaf, one, bob);
    const still: unknown = JSON.parse(JSON.stringify(FACTORY.still?.(FACTORY.decode(text) ?? staged("new"))));
    expect(await answer(yardOf(send, one))).toEqual([200, { site: one, player: bob, rev: 3, still }]);
    expect((await seen()).claims).toEqual([expect.objectContaining({ site: one, player: bob, rev: 3 })]);
    // What a visitor is shown of it at the moment it was kept, which a visit then writes back (a still does not), with
    // the holder's roads to the towns, which Leaf tells a yard as it opens it.
    const [status, visit] = await answer(send("GET", `/v1/game/play/works/of/${bob}`));
    const { towns, ...kept } = yardIn(field(visit, "state"));
    expect([status, kept]).toEqual([200, yardIn(still)]);
    expect(towns).toMatchObject({ names: world.towns.map((t) => t.name) });
  });

  it("read, writes nothing: every table as it was, Bob's rev where it was", async () => {
    const { leaf, send, claim } = open();
    await keepBobs(leaf, 3);
    await claim(bob, one);
    // Alice signs in first: a first sign-in records whose account it is, which is no part of the read.
    await send("GET", "/v1/game/world");
    const before = await everything(leaf);
    const first = await yardOf(send, one);
    const tag = first.headers.get("etag") ?? "";
    await yardOf(send, one, { "If-None-Match": tag });
    await yardOf(send, two);
    await yardOf(send, 99_999);
    expect(await everything(leaf)).toEqual(before);
  });

  it("asked again with its tag is 304 until the yard's rev moves", async () => {
    const { leaf, send } = open();
    await keepBobs(leaf, 3);
    await holds(leaf, one, bob);
    const tag = (await yardOf(send, one)).headers.get("etag") ?? "";
    const same = await yardOf(send, one, { "If-None-Match": tag });
    expect([same.status, await same.text()]).toEqual([304, ""]);
    await leaf.query((sql) => sql`UPDATE play_state SET rev = 4 WHERE player_id = ${bob}`);
    const moved = await yardOf(send, one, { "If-None-Match": tag });
    expect(moved.status).toBe(200);
    expect(moved.headers.get("etag")).not.toBe(tag);
  });

  it("of a holder with no Works yard yet is an empty still", async () => {
    const { leaf, send } = open();
    await holds(leaf, one, bob);
    expect(await answer(yardOf(send, one))).toEqual([200, { site: one, player: bob, rev: 0, still: null }]);
  });

  it("of a free site is `not_held`; of a site the world does not have, `no_such_site`; shut, `world_shut`", async () => {
    const { send } = open();
    expect(await answer(yardOf(send, one))).toEqual([404, expect.objectContaining({ code: "not_held" })]);
    expect(await answer(yardOf(send, 99_999))).toEqual([404, expect.objectContaining({ code: "no_such_site" })]);
    expect(await answer(yardOf(send, "one"))).toEqual([404, expect.objectContaining({ code: "no_such_site" })]);
    expect(await answer(yardOf(open({}).send, one))).toEqual([404, expect.objectContaining({ code: "world_shut" })]);
  });

  it("is read 160 times at once, as a page opening the country cold asks, and no more", async () => {
    const { send, claim } = open();
    await claim(bob, one);
    const all = await Promise.all(Array.from({ length: 161 }, () => yardOf(send, one)));
    expect(all.filter((r) => r.status === 200)).toHaveLength(160);
    expect(all.filter((r) => r.status === 429)).toHaveLength(1);
  });
});

describe("world.json", () => {
  const missing = "/nonexistent/world.json";

  it("is not read while the world is shut: Leaf starts without it", async () => {
    const { leaf, send } = open({}, { worldFile: missing });
    await leaf.run(Effect.void);
    expect((await send("GET", "/v1/game/world")).status).toBe(404);
  });

  it("is read as Leaf starts while the world is open: without it, Leaf does not start", async () => {
    const { leaf } = open({ worldOpen: true }, { worldFile: missing });
    const failed = await leaf.run(Effect.void).then(
      () => "started",
      (e: unknown) => String(e),
    );
    expect(failed).toMatch(/world\.json/);
  });
});

describe("a merge of two players", () => {
  it("keeps the kept player's site, and lets the other's go", async () => {
    const { claim, leaf } = open();
    await claim(alice, one);
    await claim(bob, two);
    await merged(leaf, bob, alice);
    expect(await homes(leaf)).toEqual([{ site: one, player: alice }]);
  });

  it("merges accounts without moving or losing old journeys, keys or signs", async () => {
    const { leaf } = open();
    await leaf.query((sql) =>
      Effect.gen(function* () {
        yield* sql`INSERT INTO works_travellers VALUES (${bob}, '{}'), (${alice}, '{}')`;
        yield* sql`INSERT INTO works_buggies VALUES (${bob}, 'amber', 1), (${alice}, 'red', 2)`;
        yield* sql`INSERT INTO market_signs VALUES (${bob}, 1, 2, 1), (${alice}, 1, 2, 2)`;
        return yield* sql`INSERT INTO depot_sign VALUES (${bob}, 1, 2), (${alice}, 1, 2)`;
      }),
    );
    expect((await merged(leaf, bob, alice)).status).toBe("merged");
    expect(
      await leaf.query(
        (sql) => sql`
      SELECT player_id AS player, paint FROM works_travellers JOIN works_buggies USING (player_id)
      JOIN market_signs USING (player_id) JOIN depot_sign USING (player_id, town, shop) ORDER BY player_id
    `,
      ),
    ).toEqual([
      { player: alice, paint: "red" },
      { player: bob, paint: "amber" },
    ]);
  });

  it("passes on the other player's site when the kept player has none, leaving an old office untouched", async () => {
    const { claim, leaf } = open();
    await claim(bob, two);
    await leaf.query((sql) => sql`INSERT INTO works_offices (player_id, building) VALUES (${bob}, '{}')`);
    expect((await merged(leaf, bob, alice)).status).toBe("merged");
    expect(await homes(leaf)).toEqual([{ site: two, player: alice }]);
    expect(await leaf.query((sql) => sql`SELECT player_id, rev, building FROM works_offices`)).toEqual([
      { player_id: bob, rev: 1, building: "{}" },
    ]);
  });
});
