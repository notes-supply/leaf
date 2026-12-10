import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { leaf, playerId } from "@sequoia-leaf/core";
import { Redacted, Schema } from "effect";

import { DISCORD_API } from "../src/config.ts";
import {
  discordOf,
  fakeBackend,
  type FakeMojang,
  fakeMojang,
  type Fetcher,
  linkedAccountOf,
  type LogLine,
  MINUTE,
  sessionOf,
  skinPng,
  testLeaf,
} from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const T0 = Date.UTC(2026, 11, 2, 12);
const CLIENT = "1576258873759760577";
const FRAME = `https://${CLIENT}.discordsays.com`;
const ALICE = discordOf(alice);
const LOOKUP = `/internal/leaf/discord-accounts/${ALICE}`;
const ALICES_TEXTURE = "https://textures.minecraft.net/texture/a11ce";
const alicesPng = skinPng({
  skin: [224, 172, 140, 255],
  hair: [92, 58, 33, 255],
  shirt: [52, 110, 70, 255],
  legs: [58, 62, 92, 255],
});

const Me = Schema.Struct({ player: Schema.Struct({ id: Schema.String }) });
const idOf = (body: unknown) => Schema.decodeUnknownSync(Me)(body).player.id;

const standIn =
  (backend: Fetcher): Fetcher =>
  async (url, init) => {
    const request = new Request(url, init);
    if (url === `${DISCORD_API}/oauth2/token`) {
      const code = new URLSearchParams(await request.text()).get("code") ?? "";
      return Response.json({ access_token: `token-${code.slice("code-".length)}` });
    }
    if (url === `${DISCORD_API}/users/@me`) {
      const id = (request.headers.get("Authorization") ?? "").slice("Bearer token-".length);
      return Response.json({ id, username: "alice_d" });
    }
    return backend(url, init);
  };

const clock = { now: T0 };
let backend: ReturnType<typeof fakeBackend>["backend"];
let mojang: FakeMojang;
let logged: LogLine[];
let leafs: ReturnType<typeof testLeaf>;
let app: ReturnType<(typeof leafs)["app"]>;

beforeEach(() => {
  clock.now = T0;
  const fake = fakeBackend();
  backend = fake.backend;
  backend.members = (request) =>
    Response.json({ guild_rank: new URL(request.url).pathname.endsWith(alice) ? "CAPTAIN" : null });
  mojang = fakeMojang();
  mojang.profiles.set(alice, { name: "Alice", skin: ALICES_TEXTURE.replace("https:", "http:") });
  mojang.textures.set(ALICES_TEXTURE, alicesPng);
  logged = [];
  const activity = { clientId: CLIENT, clientSecret: Redacted.make("s"), botToken: undefined, origin: FRAME };
  leafs = testLeaf(clock, standIn(fake.fetcher), { activity }, { mojang: mojang.service, logged });
  app = leafs.app();
});
afterEach(async () => {
  await app.dispose();
  await leafs.dispose();
});

const linksAlice = () => {
  backend.discordAccounts[ALICE] = () => Response.json(linkedAccountOf(alice, "Alice"));
};

async function inCall(discord: string): Promise<string> {
  const answer = await app.request("/v1/activity/sign-in", {
    method: "POST",
    headers: { Origin: FRAME, "Content-Type": "application/json" },
    body: JSON.stringify({ code: `code-${discord}` }),
  });
  expect(answer.status).toBe(200);
  return answer.headers.getSetCookie()[0]?.split(";")[0] ?? "";
}

async function me(cookie: string) {
  clock.now += 1000;
  const response = await app.request("/v1/game/me", { headers: { Cookie: cookie } });
  const body: unknown = await response.json();
  return { status: response.status, body };
}

const lookups = () => backend.calls.filter((path) => path === LOOKUP).length;
const warned = (message: string) => logged.filter((line) => line.message === message).map((line) => line.annotations);
const NO_ANSWER = "The backend could not say which account a Discord account plays on";

const discordOnly = () => leafs.query((sql) => sql`SELECT player_id AS id FROM leaf_ids WHERE for_discord = 1`);

const GUEST = { rank: null, guest: true, signed_in_with: "discord", linked: false, ask_link: true };

describe("signing in inside a call", () => {
  it("signs a member linked on the website in as their account's player, with their rank and skin", async () => {
    linksAlice();
    const call = await inCall(ALICE);

    expect(await me(call)).toMatchObject({
      status: 200,
      body: {
        player: { id: alice, username: "Alice" },
        rank: "CAPTAIN",
        guest: false,
        signed_in_with: "discord",
        linked: true,
        ask_link: false,
      },
    });
    const skin = await app.request(`/v1/game/skins/${alice}`, { headers: { Cookie: call } });
    expect(skin.status).toBe(200);
    expect(new Uint8Array(await skin.arrayBuffer())).toEqual(alicesPng);
    expect(await discordOnly()).toEqual([]);
    expect(lookups()).toBe(1);
  });

  it("takes in the Discord-only player Leaf made for them before, with what it played", async () => {
    const guestId = idOf((await me(await inCall(ALICE))).body);
    await leafs.query(
      (sql) => sql`
        INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${guestId}, 'works', 4, '{}', ${T0})
      `,
    );
    linksAlice();
    clock.now += MINUTE;

    expect((await me(await inCall(ALICE))).body).toMatchObject({ player: { id: alice }, rank: "CAPTAIN" });
    expect(await leafs.query((sql) => sql`SELECT from_id AS "from", into_id AS "into" FROM merges`)).toEqual([
      { from: guestId, into: alice },
    ]);
    expect(await leafs.query((sql) => sql`SELECT player_id AS id FROM play_state`)).toEqual([{ id: alice }]);
  });
});

describe("a Discord-only player", () => {
  it("keeps the items they held when taken into their account, charges adding up", async () => {
    const guestId = idOf((await me(await inCall(ALICE))).body);
    await leafs.query(
      (sql) => sql`
        INSERT INTO item_holdings (player_id, item_id, count, bought, at) VALUES
          (${guestId}, 'leaf-shower', 4, 0, ${T0}), (${guestId}, 'plate-moss', 1, 0, ${T0}),
          (${alice}, 'leaf-shower', 7, 1, ${T0})
      `,
    );
    await leafs.query(
      (sql) => sql`INSERT INTO item_worn (player_id, slot, item_id) VALUES (${guestId}, 'plate', 'plate-moss')`,
    );
    linksAlice();
    clock.now += MINUTE;

    expect((await me(await inCall(ALICE))).body).toMatchObject({ player: { id: alice } });
    expect(
      await leafs.query(
        (sql) => sql`SELECT player_id AS id, item_id AS item, count, bought FROM item_holdings ORDER BY item_id`,
      ),
    ).toEqual([
      { id: alice, item: "leaf-shower", count: 11, bought: 1 },
      { id: alice, item: "plate-moss", count: 1, bought: 0 },
    ]);
    expect(await leafs.query((sql) => sql`SELECT player_id AS id FROM item_worn`)).toEqual([]);
  });

  it("is taken into the account the backend names on their next request, and goes by its name", async () => {
    const call = await inCall(ALICE);
    const before = await me(call);
    expect(before.body).toMatchObject({ player: { username: "alice_d" }, ...GUEST });
    const guestId = idOf(before.body);
    await leafs.query(
      (sql) => sql`
        INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${guestId}, 'works', 4, '{}', ${T0})
      `,
    );

    linksAlice();
    clock.now += MINUTE;

    expect(await me(call)).toMatchObject({
      status: 200,
      body: { player: { id: alice, username: "Alice" }, rank: "CAPTAIN", guest: false, linked: true, ask_link: false },
    });
    expect(await leafs.query((sql) => sql`SELECT from_id AS "from", into_id AS "into" FROM merges`)).toEqual([
      { from: guestId, into: alice },
    ]);
    expect(await leafs.query((sql) => sql`SELECT player_id AS id FROM play_state`)).toEqual([{ id: alice }]);
    expect(await leafs.query((sql) => sql`SELECT name FROM sign_ins`)).toEqual([{ name: "Alice" }]);
    const asked = lookups();
    clock.now += 2 * MINUTE;
    await me(call);
    expect(lookups()).toBe(asked);
  });

  it("stays their own while a live raid table holds them, and is taken in once it is over", async () => {
    const call = await inCall(ALICE);
    const guestId = idOf((await me(call)).body);
    await leafs.query(
      (sql) => sql`
        INSERT INTO raid_sittings (id, state, rev, opened_by, opened_at, stage, due_at)
        VALUES ('live', '{"a":"sitting"}', 3, ${guestId}, ${T0}, 'plan', ${T0 + 60_000})
      `,
    );
    await leafs.query(
      (sql) => sql`INSERT INTO raid_sitting_seats (player_id, sitting, since) VALUES (${guestId}, 'live', ${T0})`,
    );
    linksAlice();
    clock.now += MINUTE;

    expect((await me(call)).body).toMatchObject({ player: { id: guestId, username: "alice_d" }, ...GUEST });

    await leafs.query((sql) => sql`DELETE FROM raid_sitting_seats`);
    clock.now += MINUTE;
    expect((await me(call)).body).toMatchObject({ player: { id: alice, username: "Alice" }, linked: true });
  });
});

const keptNames = () => leafs.query((sql) => sql`SELECT player_id AS id, username FROM player_names`);
const linkedInLeaf = () =>
  leafs.query(
    (sql) =>
      sql`INSERT INTO logins (kind, external_id, player_id, linked_at) VALUES ('discord', ${ALICE}, ${alice}, ${T0})`,
  );

describe("a linked player's name", () => {
  it("is their Minecraft account's in a call, not their Discord username, though the backend names none", async () => {
    backend.sessions["alice-web"] = () => Response.json(sessionOf(alice, "AliceKept"));
    const website = await app.request("/v1/game/me", { headers: { Cookie: "seq_session=alice-web" } });
    expect(website.status).toBe(200);

    const call = await inCall(ALICE);

    expect(await me(call)).toMatchObject({
      status: 200,
      body: { player: { id: alice, username: "AliceKept" }, rank: "CAPTAIN", linked: true, ask_link: false },
    });
    expect(await keptNames()).toEqual([{ id: alice, username: "AliceKept" }]);
  });

  it("is the one Mojang has for the account when Leaf keeps none", async () => {
    await linkedInLeaf();
    await leafs.post(
      { kind: "earn", playerId: alice, amount: leaf(100), source: "raid", idempotencyKey: "raid:1" },
      T0,
    );

    expect((await me(await inCall(ALICE))).body).toMatchObject({ player: { id: alice, username: "Alice" } });
    expect(await keptNames()).toEqual([{ id: alice, username: "Alice" }]);
  });

  it("is their Discord username while Leaf can learn no name for the account", async () => {
    await linkedInLeaf();
    mojang.profiles.delete(alice);

    expect((await me(await inCall(ALICE))).body).toMatchObject({
      player: { id: alice, username: "alice_d" },
      linked: true,
    });
  });
});

describe("a backend that names no account", () => {
  it("leaves a Discord account with none linked a guest of its own, as before, asking once a minute", async () => {
    const call = await inCall(ALICE);

    expect(await me(call)).toMatchObject({ status: 200, body: { player: { username: "alice_d" }, ...GUEST } });
    await me(call);
    expect(await discordOnly()).toHaveLength(1);
    expect(lookups()).toBe(1);
    expect(warned(NO_ANSWER)).toEqual([]);

    clock.now += MINUTE;
    await me(call);
    expect(lookups()).toBe(2);
  });

  it("leaves them as before when the backend cannot be reached, and says so", async () => {
    backend.discordAccounts[ALICE] = () => Promise.reject(new Error("The backend is down in this test"));
    const call = await inCall(ALICE);

    expect(await me(call)).toMatchObject({ status: 200, body: GUEST });
    expect(await discordOnly()).toHaveLength(1);
    expect(warned(NO_ANSWER)).toEqual([{ route: "/internal/leaf/discord-accounts", reason: "unreachable" }]);
  });

  it("leaves them as before when the backend answers with trouble, and says so", async () => {
    backend.discordAccounts[ALICE] = () => Response.json({ error: "roster unavailable" }, { status: 503 });
    const call = await inCall(ALICE);

    expect(await me(call)).toMatchObject({ status: 200, body: GUEST });
    expect(warned(NO_ANSWER)).toEqual([
      { route: "/internal/leaf/discord-accounts", reason: "unexpected_status", status: 503 },
    ]);
  });
});
