import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { minecraftId, type PlayerId, playerId } from "@sequoia-leaf/core";
import { readWorld } from "@sequoia-leaf/world";
import { Effect, Schema } from "effect";

import { WorldShown } from "../src/api/schemas.ts";
import type { Settings } from "../src/config.ts";
import { mergeInto } from "../src/players/merge.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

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

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

/** A Leaf with the world open (unless told otherwise), Alice and Bob signed in. */
function open(config: Partial<Settings> = { worldOpen: true }, worldFile?: string) {
  const clock = { now: T0 };
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
  });
  const leaf = testLeaf(clock, fetcher, config, worldFile === undefined ? {} : { worldFile });
  const app = leaf.app();
  leaves.push(leaf, app);
  const send = (method: string, path: string, player: PlayerId = alice, body?: unknown) =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: { Cookie: `seq_session=${SESSIONS[player]}`, Origin: ORIGIN, "Content-Type": "application/json" },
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

describe("the world's home sites", () => {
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
    expect(await seen()).toEqual({ claims: [], mine: null });
    expect(await answer(claim(alice, one))).toEqual([200, { site: one }]);
    expect(await seen(bob)).toEqual({ claims: [{ site: one, player: alice, name: "Alice" }], mine: null });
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
    expect(await seen()).toEqual({ claims: [], mine: null });
  });

  it("given up, is free for anybody; giving up none changes nothing", async () => {
    const { send, claim, seen } = open();
    await claim(alice, one);
    expect(await answer(send("DELETE", "/v1/game/world/claim"))).toEqual([200, { site: null }]);
    expect(await answer(send("DELETE", "/v1/game/world/claim"))).toEqual([200, { site: null }]);
    expect(await answer(claim(bob, one))).toEqual([200, { site: one }]);
    expect((await seen()).mine).toBeNull();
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

describe("world.json", () => {
  const missing = "/nonexistent/world.json";

  it("is not read while the world is shut: Leaf starts without it", async () => {
    const { leaf, send } = open({}, missing);
    await leaf.run(Effect.void);
    expect((await send("GET", "/v1/game/world")).status).toBe(404);
  });

  it("is read as Leaf starts while the world is open: without it, Leaf does not start", async () => {
    const { leaf } = open({ worldOpen: true }, missing);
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

  it("gives the kept player the other's site where they hold none", async () => {
    const { claim, leaf } = open();
    await claim(bob, two);
    await merged(leaf, bob, alice);
    expect(await homes(leaf)).toEqual([{ site: two, player: alice }]);
  });
});
