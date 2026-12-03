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

/**
 * Leaf asks the backend which Minecraft account a Discord account plays on
 * (`/internal/leaf/discord-accounts/{id}`) for a player signed in with Discord alone, as everyone in
 * a Discord call is. A member who linked their account on the website plays as it in a call, with
 * their rank and skin; a Discord-only player who has linked one since is taken into it on their next
 * request. A backend that names none, has no such route yet, or cannot be asked leaves them as
 * before: a guest of their own, asked to link an account.
 */

const alice = playerId("10000000-0000-0000-0000-000000000001");
/** Wednesday 2 December 2026, 12:00 UTC. */
const T0 = Date.UTC(2026, 11, 2, 12);
const CLIENT = "1576258873759760577";
/** Where Discord serves Leaf in a call, proxying it. */
const FRAME = `https://${CLIENT}.discordsays.com`;
/** Alice's Discord account, whose member's primary Minecraft account is hers. */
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

/** Discord, standing in: the code `code-<id>` signs its account `<id>` in, whose username is `alice_d`. */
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
  // Alice's account is a captain's; any other no member's.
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

/** The backend says Alice's Discord account plays on her Minecraft account. */
const linksAlice = () => {
  backend.discordAccounts[ALICE] = () => Response.json(linkedAccountOf(alice, "Alice"));
};

/** Signs the Discord account `discord` in inside a call: the `Cookie` its session goes with. */
async function inCall(discord: string): Promise<string> {
  const answer = await app.request("/v1/activity/sign-in", {
    method: "POST",
    headers: { Origin: FRAME, "Content-Type": "application/json" },
    body: JSON.stringify({ code: `code-${discord}` }),
  });
  expect(answer.status).toBe(200);
  return answer.headers.getSetCookie()[0]?.split(";")[0] ?? "";
}

/** `GET /v1/game/me` with a session: its status and body. */
async function me(cookie: string) {
  clock.now += 1000;
  const response = await app.request("/v1/game/me", { headers: { Cookie: cookie } });
  const body: unknown = await response.json();
  return { status: response.status, body };
}

/** How many times Leaf asked the backend about Alice's Discord account. */
const lookups = () => backend.calls.filter((path) => path === LOOKUP).length;
/** What Leaf logged, with this message, of a backend that gave it no answer it could use. */
const warned = (message: string) => logged.filter((line) => line.message === message).map((line) => line.annotations);
const NO_ANSWER = "The backend could not say which account a Discord account plays on";

/** Players Leaf made for Discord accounts alone. */
const discordOnly = () => leafs.query((sql) => sql`SELECT player_id AS id FROM leaf_ids WHERE for_discord = 1`);

/** What a Discord-only guest is, as `/v1/game/me` says it. */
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
    // No player of its own was made for the Discord account, and the backend was asked once.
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

    // Linked on the website since; Leaf asks again once its last answer is a minute old.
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
    // Linked now, the backend is asked how the account stands, not whose the Discord account is.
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

/** The names Leaf keeps for players, to show them by. */
const keptNames = () => leafs.query((sql) => sql`SELECT player_id AS id, username FROM player_names`);
/** Leaf has Alice's Discord account sign in as her account's player, as a website session of it once made it. */
const linkedInLeaf = () =>
  leafs.query(
    (sql) =>
      sql`INSERT INTO logins (kind, external_id, player_id, linked_at) VALUES ('discord', ${ALICE}, ${alice}, ${T0})`,
  );

describe("a linked player's name", () => {
  it("is their Minecraft account's in a call, not their Discord username, though the backend names none", async () => {
    // Signed in on the website once: Leaf links her Discord account to her account's player, and keeps
    // its name, the website's, which Mojang is not asked for while Leaf keeps one.
    backend.sessions["alice-web"] = () => Response.json(sessionOf(alice, "AliceKept"));
    const website = await app.request("/v1/game/me", { headers: { Cookie: "seq_session=alice-web" } });
    expect(website.status).toBe(200);

    const call = await inCall(ALICE);

    expect(await me(call)).toMatchObject({
      status: 200,
      body: { player: { id: alice, username: "AliceKept" }, rank: "CAPTAIN", linked: true, ask_link: false },
    });
    // The name the guild's news shows her by stays her account's.
    expect(await keptNames()).toEqual([{ id: alice, username: "AliceKept" }]);
  });

  it("is the one Mojang has for the account when Leaf keeps none", async () => {
    await linkedInLeaf();
    // A member Leaf knows, whose name it has not kept.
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
