import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { leaf, type PlayerId, playerId } from "@sequoia-leaf/core";
import { SITS_AFTER } from "@sequoia-leaf/town/clock.ts";
import { Effect, Layer, Schema } from "effect";
import { SqlClient } from "effect/sql";

import { PRESENT_FOR_MS } from "../src/activity/here.ts";
import { runCreditSync } from "../src/earning/run.ts";
import { Events, type PlayerEvent } from "../src/events/store.ts";
import { API_POLICY } from "../src/http/headers.ts";
import { StreamTuning } from "../src/http/streams.ts";
import { Ledger } from "../src/ledger/store.ts";
import { Coins } from "../src/play/coins.ts";
import type { questJson } from "../src/quests/json.ts";
import {
  type Backend,
  DAY,
  fakeBackend,
  type FakeMojang,
  fakeMojang,
  type Fetcher,
  HOUR,
  MINUTE,
  plainPng,
  sessionOf,
  skinPng,
  testLeaf,
} from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const carol = playerId("10000000-0000-0000-0000-000000000003");
const dave = playerId("10000000-0000-0000-0000-000000000004");
/** Wednesday 25 November 2026, 12:00 UTC. */
const T0 = Date.UTC(2026, 10, 25, 12);
const ORIGIN = "https://leaf.seqwawa.com";

/** A quest as events carry it. */
const questLike: ReturnType<typeof questJson> = {
  id: "daily:1",
  slot: "daily",
  title: "Complete 2 raids",
  objective: { type: "raids", raid: null },
  progress: 0,
  target: 2,
  goals: [],
  reward: { leaf: 200, xp: 100 },
  started_at: "2026-11-25T00:00:00.000Z",
  expires_at: null,
  completed_at: null,
};

const clock = { now: T0 };
let backend: Backend;
let fetcher: Fetcher;
let mojang: FakeMojang;
let services: ReturnType<typeof testLeaf>;
let app: ReturnType<(typeof services)["app"]>;

beforeEach(() => {
  clock.now = T0;
  const fake = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
    "carol-token": () => Response.json(sessionOf(carol, "Carol", null)),
  });
  backend = fake.backend;
  fetcher = fake.fetcher;
  mojang = fakeMojang();
  services = testLeaf(clock, fake.fetcher, {}, { mojang: mojang.service });
  // A stream that looks for events every 5 ms, keeps quiet connections alive every 20 ms and closes after 300 ms.
  app = services.app(Layer.succeed(StreamTuning)({ pollMs: 5, heartbeatMs: 20, maxMs: 300 }));
});

afterEach(async () => {
  await app.dispose();
});

interface Sent {
  /** The `seq_session` cookie. */
  readonly cookie?: string;
  /** The Bearer token. */
  readonly bearer?: string;
  readonly origin?: string;
  readonly body?: unknown;
  readonly headers?: Record<string, string>;
}

/** A request as a browser or the mod would send it. */
function send(method: string, path: string, sent: Sent = {}): Promise<Response> {
  const headers: Record<string, string> = { ...sent.headers };
  if (sent.cookie !== undefined) {
    headers["Cookie"] = `seq_session=${sent.cookie}`;
  }
  if (sent.bearer !== undefined) {
    headers["Authorization"] = `Bearer ${sent.bearer}`;
  }
  if (sent.origin !== undefined) {
    headers["Origin"] = sent.origin;
  }
  if (sent.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  return Promise.resolve(
    app.request(path, {
      method,
      headers,
      ...(sent.body === undefined
        ? {}
        : { body: typeof sent.body === "string" ? sent.body : JSON.stringify(sent.body) }),
    }),
  );
}

const ErrorAnswer = Schema.decodeUnknownSync(Schema.Struct({ code: Schema.String }));

/** The `code` of an error answer. */
async function codeOf(response: Response): Promise<string> {
  return ErrorAnswer(await response.json()).code;
}

/** The ids of the events in an answer. */
const eventIds = (answer: unknown) =>
  Schema.decodeUnknownSync(Schema.Struct({ events: Schema.Array(Schema.Struct({ id: Schema.Number })) }))(
    answer,
  ).events.map((event) => event.id);

/** Alice in the game: her cookie, from Leaf's own page. */
const alicesPage = { cookie: "alice-token", origin: ORIGIN };

function get(path: string, sent: Sent = { cookie: "alice-token" }) {
  return send("GET", path, sent);
}

/** Who each session belongs to. */
const signedIn: Readonly<Record<string, PlayerId>> = { "alice-token": alice, "bob-token": bob, "carol-token": carol };

/** A batch of no commands for the town, as the game sends it: as whoever the page is signed in as. */
function batch(sent: Sent = alicesPage) {
  const as = signedIn[sent.bearer ?? sent.cookie ?? ""] ?? "nobody";
  return send("POST", "/v1/game/play/town", { ...sent, body: { player: as, commands: [] } });
}

function happened(player: PlayerId, event: PlayerEvent): Promise<void> {
  return services.run(Events.use((events) => events.insert(player, event, clock.now)));
}

/** Pays a player for a raid in the ledger, without its event, so Leaf knows them. */
function paid(player: PlayerId): Promise<unknown> {
  return services.post(
    { kind: "earn", playerId: player, amount: leaf(110), source: "raid", idempotencyKey: `raid:0:${player}` },
    clock.now,
  );
}

function raided(player: PlayerId, amount: number, detail = "The Nameless Anomaly") {
  return happened(player, {
    type: "leaf_earned",
    data: { source: "raid", leaf: amount, xp: amount, detail, occurred_at: "2026-11-25T11:58:00.000Z" },
  });
}

/** Reads a stream until its text contains every one of the strings, and returns the text. */
async function readUntil(response: Response, ...wanted: string[]): Promise<string> {
  const reader = response.body?.getReader();
  if (reader === undefined) {
    throw new Error("The response has no body");
  }
  const decoder = new TextDecoder();
  let text = "";
  /* oxlint-disable no-await-in-loop -- chunks arrive one after another */
  while (!wanted.every((part) => text.includes(part))) {
    const { done, value } = await reader.read();
    if (done) {
      throw new Error(`The stream ended before sending ${JSON.stringify(wanted)}. It sent: ${text}`);
    }
    text += decoder.decode(value, { stream: true });
  }
  /* oxlint-enable no-await-in-loop */
  await reader.cancel();
  return text;
}

describe("signing in with the website's cookie", () => {
  it("lets a member in by the cookie, checked with the backend like a Bearer session", async () => {
    const response = await get("/v1/game/me");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ player: { id: alice, username: "Alice" } });
    expect(backend.calls).toEqual(["/auth/web/me"]);
  });

  it("still lets a member in by a Bearer header, on the game's routes and the mod's", async () => {
    expect(await (await get("/v1/game/me", { bearer: "bob-token" })).json()).toMatchObject({ player: { id: bob } });
    expect(await (await get("/v1/me", { cookie: "alice-token" })).json()).toMatchObject({ player: { id: alice } });
  });

  it("refuses a cookie the backend does not accept, lets a non-member in as a guest, and says so when the backend is down", async () => {
    const stale = await get("/v1/game/me", { cookie: "stale-token" });
    const visitor = await get("/v1/game/me", { cookie: "carol-token" });
    backend.sessions["alice-token"] = () => new Response("down", { status: 502 });
    const down = await get("/v1/game/me", { cookie: "alice-token" });

    expect([stale.status, visitor.status, down.status]).toEqual([401, 200, 503]);
    expect(await visitor.json()).toMatchObject({ player: { id: carol }, guest: true });
    expect(await down.json()).toMatchObject({ code: "identity_unavailable" });
  });

  it("with both, goes by a Bearer the backend accepts, and by the cookie otherwise", async () => {
    const bearerWins = await get("/v1/game/me", { cookie: "alice-token", bearer: "bob-token" });
    const staleBearer = await get("/v1/game/me", { cookie: "alice-token", bearer: "stale-token" });
    const guestsBearer = await get("/v1/game/me", { cookie: "alice-token", bearer: "carol-token" });
    const guestsCookie = await get("/v1/game/me", { cookie: "carol-token", bearer: "stale-token" });
    // Only members pass the mod's routes: a non-member's Bearer lets nobody in there.
    const visitorsBearer = await get("/v1/me", { cookie: "alice-token", bearer: "carol-token" });
    const bothRefused = await get("/v1/me", { cookie: "carol-token", bearer: "stale-token" });

    expect(await bearerWins.json()).toMatchObject({ player: { id: bob } });
    expect(await staleBearer.json()).toMatchObject({ player: { id: alice } });
    expect(await guestsBearer.json()).toMatchObject({ player: { id: carol }, guest: true });
    expect(await guestsCookie.json()).toMatchObject({ player: { id: carol }, guest: true });
    expect(await visitorsBearer.json()).toMatchObject({ player: { id: alice } });
    // When neither lets the request in, the cookie's refusal is the answer.
    expect(bothRefused.status).toBe(403);
    expect(await codeOf(bothRefused)).toBe("not_a_member");
  });

  it("refuses a request with two session cookies, with or without a Bearer, and asks the backend nothing", async () => {
    const twice = await get("/v1/game/me", { headers: { Cookie: "seq_session=alice-token; seq_session=bob-token" } });
    const withBearer = await get("/v1/me", {
      bearer: "alice-token",
      headers: { Cookie: "seq_session=bob-token; theme=dark; seq_session=alice-token" },
    });
    const write = await send("PUT", "/v1/game/presence", {
      origin: ORIGIN,
      body: { place: "town" },
      headers: { Cookie: "seq_session=alice-token;seq_session=alice-token" },
    });

    expect([twice.status, withBearer.status, write.status]).toEqual([401, 401, 401]);
    expect(await codeOf(twice)).toBe("unauthorized");
    expect(backend.calls).toEqual([]);
    expect(await services.query((sql) => sql`SELECT COUNT(*) AS n FROM visits`)).toEqual([{ n: 0 }]);
  });

  it("finds the session cookie among others", async () => {
    const response = await get("/v1/game/me", { headers: { Cookie: "theme=dark; seq_session=alice-token; lang=en" } });

    expect(await response.json()).toMatchObject({ player: { id: alice } });
  });

  it("refuses a write with the cookie that has no Origin or another one, and changes nothing", async () => {
    const none = await batch({ cookie: "alice-token" });
    const elsewhere = await batch({ cookie: "alice-token", origin: "https://seqwawa.com" });
    const presence = await send("PUT", "/v1/game/presence", {
      cookie: "alice-token",
      origin: "https://evil.example",
      body: { place: "town" },
    });
    const reroll = await send("POST", "/v1/me/quests/daily:1/reroll", { cookie: "alice-token", body: { leaf: 0 } });

    expect([none.status, elsewhere.status, presence.status, reroll.status]).toEqual([403, 403, 403, 403]);
    expect(await none.json()).toEqual({ code: "bad_origin", message: "Leaf takes this only from its own pages" });
    expect(await services.query((sql) => sql`SELECT COUNT(*) AS n FROM play_state`)).toEqual([{ n: 0 }]);
    expect(await services.query((sql) => sql`SELECT COUNT(*) AS n FROM visits`)).toEqual([{ n: 0 }]);
    expect(await services.query((sql) => sql`SELECT COUNT(*) AS n FROM quest_rerolls`)).toEqual([{ n: 0 }]);
  });

  it("takes a write with the cookie from Leaf's own pages, and one with a Bearer from anywhere", async () => {
    const fromPage = await batch(alicesPage);
    const fromMod = await batch({ bearer: "alice-token" });
    const bothNoOrigin = await batch({ bearer: "bob-token", cookie: "bob-token" });

    expect([fromPage.status, fromMod.status, bothNoOrigin.status]).toEqual([200, 200, 200]);
  });

  it("reads the origin to expect from PUBLIC_ORIGIN", async () => {
    const local = testLeaf(
      clock,
      fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice")) }).fetcher,
      {
        publicOrigin: "http://127.0.0.1:4000",
      },
    ).app();
    const sent = { method: "PUT", body: JSON.stringify({ place: "town" }) };
    const headers = { Cookie: "seq_session=alice-token", "Content-Type": "application/json" };

    const fromLocal = await local.request("/v1/game/presence", {
      ...sent,
      headers: { ...headers, Origin: "http://127.0.0.1:4000" },
    });
    const fromLive = await local.request("/v1/game/presence", { ...sent, headers: { ...headers, Origin: ORIGIN } });

    expect([fromLocal.status, fromLive.status]).toEqual([200, 403]);
    await local.dispose();
  });
});

/** What a route answers a request: the method, the path, the status, and the error code if it refused. */
async function outcome(
  method: string,
  path: string,
  sent: Sent,
): Promise<readonly [string, string, number, string | null]> {
  const response = await send(method, path, sent);
  return [method, path, response.status, response.status >= 400 ? await codeOf(response) : null];
}

describe("who may use the game's routes", () => {
  const routes = [
    ["GET", "/v1/game/me"],
    ["GET", "/v1/game/play/town"],
    ["POST", "/v1/game/play/town"],
    ["GET", `/v1/game/skins/${bob}`],
    ["GET", "/v1/game/guild/events"],
    ["GET", "/v1/game/guild/events/stream"],
    ["PUT", "/v1/game/presence"],
    ["GET", "/v1/game/presence"],
    ["GET", "/v1/game/admin/activity"],
  ] as const;

  it("refuses everyone signed out on every route but hello", async () => {
    const answers = await Promise.all(routes.map(([method, path]) => outcome(method, path, {})));

    expect(answers).toEqual(routes.map(([method, path]) => [method, path, 401, "unauthorized"]));
  });

  it("lets a non-member in as a guest on every route but the guild's news, with the cookie or a Bearer", async () => {
    const answers = await Promise.all(
      routes.flatMap(([method, path]) =>
        [{ cookie: "carol-token", origin: ORIGIN }, { bearer: "carol-token" }].map((sent) =>
          outcome(method, path, sent),
        ),
      ),
    );

    // Sent with no body, the two writes are let in and then refused for what they lack.
    const expected = {
      "/v1/game/me": [200, null],
      "GET /v1/game/play/town": [200, null],
      "POST /v1/game/play/town": [400, "invalid_command"],
      [`/v1/game/skins/${bob}`]: [404, "no_skin"],
      "/v1/game/guild/events": [403, "members_only"],
      "/v1/game/guild/events/stream": [403, "members_only"],
      "PUT /v1/game/presence": [400, "invalid_place"],
      "GET /v1/game/presence": [200, null],
      "/v1/game/admin/activity": [403, "staff_only"],
    } as Record<string, readonly [number, string | null]>;
    expect(answers).toEqual(
      routes.flatMap(([method, path]) => {
        const [status, code] = expected[path] ?? expected[`${method} ${path}`] ?? [0, null];
        return [
          [method, path, status, code],
          [method, path, status, code],
        ];
      }),
    );
    // Nobody Leaf knows is called Bob for a guest: Mojang is not asked.
    expect(mojang.calls).toEqual([]);
  });

  it("still refuses a non-member every route the mod uses", async () => {
    const mods = [
      ["GET", "/v1/me"],
      ["GET", "/v1/me/quests"],
      ["POST", "/v1/me/quests/daily:1/reroll"],
      ["GET", "/v1/me/events"],
      ["GET", "/v1/me/events/stream"],
    ] as const;

    const answers = await Promise.all(
      mods.flatMap(([method, path]) =>
        [{ cookie: "carol-token", origin: ORIGIN }, { bearer: "carol-token" }].map((sent) =>
          outcome(method, path, method === "POST" ? { ...sent, body: { leaf: 0 } } : sent),
        ),
      ),
    );

    expect(answers).toEqual(
      mods.flatMap(([method, path]) => [
        [method, path, 403, "not_a_member"],
        [method, path, 403, "not_a_member"],
      ]),
    );
  });

  it("answers hello to anyone, with where to sign in, whether Leaf may be spent and whether the country is open", async () => {
    const response = await send("GET", "/v1/game/hello");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      sign_in: "https://api.seqwawa.com/auth/web/start?return_to=",
      leaf_spending: false,
      country: false,
    });
    expect(backend.calls).toEqual([]);
  });

  it("says hello as configured", async () => {
    const configured = testLeaf(clock, fakeBackend().fetcher, {
      gameSignInUrl: "https://staging.seqwawa.com/auth/web/start?return_to=",
      gameLeafSpending: true,
      countryOpen: true,
    }).app();

    expect(await (await configured.request("/v1/game/hello")).json()).toEqual({
      sign_in: "https://staging.seqwawa.com/auth/web/start?return_to=",
      leaf_spending: true,
      country: true,
    });
    await configured.dispose();
  });
});

/** The version `/v1/game/me` gives Alice's balances. */
const version = async (): Promise<unknown> => Object(await (await get("/v1/game/me")).json()).version;

describe("GET /v1/game/me", () => {
  it("shows the member with their rank, Leaf, XP, level, Coins and where their events are up to", async () => {
    await services.post(
      { kind: "earn", playerId: alice, amount: leaf(1300), source: "staff", idempotencyKey: "a" },
      T0,
    );
    await raided(alice, 110);
    await raided(bob, 220);

    const response = await get("/v1/game/me");

    expect(await response.json()).toEqual({
      player: { id: alice, username: "Alice" },
      rank: "CAPTAIN",
      guest: false,
      leaf: 1300,
      xp: 1300,
      level: { number: 2, xp_into_level: 300, xp_for_next_level: 1250 },
      event_cursor: 1,
      coins: 300,
      version: 1,
      signed_in_with: "sequoia",
      linked: true,
      ask_link: false,
      leaf_role: "on",
    });
  });

  it("writes nothing: a player with no Coins account is shown the welcome it will open with, and none is opened", async () => {
    const before = await services.query((sql) => sql`SELECT count(*) AS n FROM coins`);
    expect(await (await get("/v1/game/me")).json()).toMatchObject({ coins: 300, leaf: 0, version: 0 });
    expect(await services.query((sql) => sql`SELECT count(*) AS n FROM coins`)).toEqual(before);
  });

  it("gives a version that grows with each entry to either ledger, and is the same while neither changes", async () => {
    const first = Number(await version());
    expect(await version()).toBe(first);
    await services.post(
      { kind: "earn", playerId: alice, amount: leaf(50), source: "staff", idempotencyKey: "v-1" },
      T0,
    );
    const second = Number(await version());
    expect(second).toBeGreaterThan(first);
    // Somebody else's entry is nothing to Alice's version.
    await raided(bob, 220);
    expect(await version()).toBe(second);
    await services.run(Coins.use((coins) => coins.open(alice, T0)));
    expect(Number(await version())).toBeGreaterThan(second);
  });

  it("answers a guest with their Leaf and Coins, but no XP or cursor and a new member's level, reading none of their news", async () => {
    const asked: string[] = [];
    const watched = testLeaf(
      clock,
      fetcher,
      {},
      {
        mojang: mojang.service,
        ledger: (real) => ({
          ...real,
          account: (player) => Effect.suspend(() => (asked.push(`ledger ${player}`), real.account(player))),
        }),
        events: (real) => ({
          ...real,
          latestIdOf: (player) => Effect.suspend(() => (asked.push(`events ${player}`), real.latestIdOf(player))),
        }),
      },
    );
    const watchedApp = watched.app();
    // Carol was a member once: the ledger still holds the Leaf and XP she earned then.
    await watched.post(
      { kind: "earn", playerId: carol, amount: leaf(110), source: "raid", idempotencyKey: `raid:0:${carol}` },
      clock.now,
    );

    const guest = await watchedApp.request("/v1/game/me", { headers: { Cookie: "seq_session=carol-token" } });
    const member = await watchedApp.request("/v1/game/me", { headers: { Cookie: "seq_session=alice-token" } });
    const names = await watched.query((sql) => sql`SELECT username FROM player_names ORDER BY username`);
    await watchedApp.dispose();
    await watched.dispose();

    expect(await guest.json()).toEqual({
      player: { id: carol, username: "Carol" },
      rank: null,
      guest: true,
      leaf: 110,
      xp: 0,
      level: { number: 1, xp_into_level: 0, xp_for_next_level: 1000 },
      event_cursor: 0,
      coins: 300,
      version: 1,
      signed_in_with: "sequoia",
      linked: true,
      ask_link: false,
      leaf_role: "on",
    });
    expect(await member.json()).toMatchObject({ guest: false });
    // Only the member's answer read the news and their XP; and only the member's name is kept for the guild's news.
    expect(asked).toEqual([`events ${alice}`, `ledger ${alice}`]);
    expect(names).toEqual([{ username: "Alice" }]);
  });

  it("starts a member with no events at cursor 0", async () => {
    await raided(bob, 220);

    expect(await (await get("/v1/game/me")).json()).toMatchObject({ event_cursor: 0 });
  });

  it("never gives a cursor past what the Leaf beside it holds, though a raid is paid between its two reads", async () => {
    /** Alice's raid, paid as the credit sync pays one: its Leaf and its event in one transaction. */
    const payout = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const ledger = yield* Ledger;
      const events = yield* Events;
      yield* sql.withTransaction(
        Effect.gen(function* () {
          yield* ledger.post(
            { kind: "earn", playerId: alice, amount: leaf(110), source: "raid", idempotencyKey: "raid:2:alice" },
            clock.now,
          );
          yield* events.insert(
            alice,
            {
              type: "leaf_earned",
              data: {
                source: "raid",
                leaf: 110,
                xp: 110,
                detail: "The Nameless Anomaly",
                occurred_at: "2026-11-25T11:58:00.000Z",
              },
            },
            clock.now,
          );
        }),
      );
    }).pipe(Effect.orDie);
    const paying = { landed: false, pay: (): Promise<void> => Promise.resolve() };
    // Whichever of the two reads comes first, the raid is paid, from elsewhere, the moment it has its answer.
    const thenPaid = <A>(read: Effect.Effect<A>): Effect.Effect<A> =>
      Effect.tap(read, () => {
        if (paying.landed) {
          return Effect.void;
        }
        paying.landed = true;
        return Effect.promise(() => paying.pay());
      });
    const raced = testLeaf(
      clock,
      fetcher,
      {},
      {
        mojang: mojang.service,
        ledger: (real) => ({ ...real, account: (player) => thenPaid(real.account(player)) }),
        events: (real) => ({ ...real, latestIdOf: (player) => thenPaid(real.latestIdOf(player)) }),
      },
    );
    paying.pay = () => raced.run(payout);
    const racedApp = raced.app();
    await raced.post(
      { kind: "earn", playerId: alice, amount: leaf(1300), source: "staff", idempotencyKey: "a" },
      clock.now,
    );
    await raced.run(
      Events.use((events) =>
        events.insert(
          alice,
          {
            type: "leaf_earned",
            data: {
              source: "raid",
              leaf: 110,
              xp: 110,
              detail: "The Nameless Anomaly",
              occurred_at: "2026-11-25T11:00:00.000Z",
            },
          },
          clock.now,
        ),
      ),
    );

    const response = await racedApp.request("/v1/game/me", { headers: { Cookie: "seq_session=alice-token" } });
    const body = Schema.decodeUnknownSync(Schema.Struct({ leaf: Schema.Number, event_cursor: Schema.Number }))(
      await response.json(),
    );
    await racedApp.dispose();
    await raced.dispose();

    expect(paying.landed).toBe(true);
    // Event 2 is the raid paid in between, and its 110 Leaf. Up to event 1, the balance is 1300.
    // The cursor may be older than the balance, which only makes the game ask again; never newer.
    expect([
      { event_cursor: 1, leaf: 1300 },
      { event_cursor: 1, leaf: 1410 },
      { event_cursor: 2, leaf: 1410 },
    ]).toContainEqual(body);
  });
});

/** A skin sheet's status and bytes, or its status and error code. */
async function skin(uuid: string): Promise<[number, Uint8Array | string]> {
  const response = await get(`/v1/game/skins/${uuid}`);
  return [
    response.status,
    response.status === 200 ? new Uint8Array(await response.arrayBuffer()) : await codeOf(response),
  ];
}

async function guild(path = "/v1/game/guild/events"): Promise<unknown> {
  return (await get(path)).json();
}

const BOBS_SKIN = "http://textures.minecraft.net/texture/b0b5";
const BOBS_TEXTURE = "https://textures.minecraft.net/texture/b0b5";
const bobsPng = skinPng({
  skin: [224, 172, 140, 255],
  hair: [92, 58, 33, 255],
  shirt: [52, 110, 70, 255],
  legs: [58, 62, 92, 255],
});
const newPng = skinPng({
  skin: [198, 140, 104, 255],
  hair: [30, 26, 24, 255],
  shirt: [150, 60, 48, 255],
  legs: [70, 52, 40, 255],
});

/** Gives a player a skin at Mojang, at its own address. */
function wears(player: PlayerId, name: string, png: Uint8Array) {
  const texture = `c0de${player.slice(-1)}`;
  mojang.profiles.set(player, { name, skin: `http://textures.minecraft.net/texture/${texture}` });
  mojang.textures.set(`https://textures.minecraft.net/texture/${texture}`, png);
}

/** The players whose skins Leaf keeps. */
const keptSkins = () => services.query((sql) => sql`SELECT player_id FROM skins ORDER BY player_id`);

/** The names Leaf keeps. */
const keptNames = () => services.query((sql) => sql`SELECT username FROM player_names ORDER BY username`);

describe("GET /v1/game/skins/{uuid}", () => {
  beforeEach(async () => {
    mojang.profiles.set(bob, { name: "Bob", skin: BOBS_SKIN });
    mojang.textures.set(BOBS_TEXTURE, bobsPng);
    await paid(bob);
  });

  it("serves a player's skin sheet from Mojang's texture server, fetched over HTTPS, for a day", async () => {
    const response = await get(`/v1/game/skins/${bob}`);

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=86400");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Content-Security-Policy")).toBe(API_POLICY);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bobsPng);
    expect(mojang.calls).toEqual([`profile ${bob}`, `texture ${BOBS_TEXTURE}`]);
  });

  it("serves it from the database within the day without asking Mojang", async () => {
    await skin(bob);
    clock.now = T0 + 23 * HOUR;
    mojang.calls.length = 0;

    expect(await skin(bob)).toEqual([200, bobsPng]);
    expect(mojang.calls).toEqual([]);
  });

  it("asks Mojang again after a day", async () => {
    await skin(bob);
    clock.now = T0 + DAY;
    mojang.textures.set(BOBS_TEXTURE, newPng);

    expect(await skin(bob)).toEqual([200, newPng]);
  });

  it("serves the last skin it had when Mojang can't be reached", async () => {
    await skin(bob);
    clock.now = T0 + 3 * DAY;
    mojang.down = true;

    expect(await skin(bob)).toEqual([200, bobsPng]);
  });

  it("has no skin for a player it never had one for while Mojang can't be reached", async () => {
    mojang.down = true;

    expect(await skin(bob)).toEqual([404, "no_skin"]);
  });

  it("has none for a player in a default skin, or one Mojang does not know", async () => {
    mojang.profiles.set(alice, { name: "Alice", skin: undefined });
    await paid(carol);

    expect(await skin(alice)).toEqual([404, "no_skin"]);
    expect(await skin(carol)).toEqual([404, "no_skin"]);
    expect(mojang.calls).toEqual([`profile ${alice}`, `profile ${carol}`]);
  });

  it("refuses a skin address on any other host, and never fetches it", async () => {
    for (const address of [
      "https://textures.minecraft.net.evil.example/texture/b0b5",
      "https://evil.example/texture/b0b5",
      "https://textures.minecraft.net/other/b0b5",
      "https://textures.minecraft.net/texture/b0b5?x=1",
      "ftp://textures.minecraft.net/texture/b0b5",
    ]) {
      mojang.profiles.set(bob, { name: "Bob", skin: address });
      // oxlint-disable-next-line no-await-in-loop -- each address in turn, on the same database
      expect(await skin(bob)).toEqual([404, "no_skin"]);
      // A failure is remembered for an hour.
      clock.now += HOUR;
    }
    expect(mojang.calls.filter((call) => call.startsWith("texture"))).toEqual([]);
    expect(mojang.calls).toHaveLength(5);
  });

  it("refuses what Mojang serves that is not a PNG", async () => {
    mojang.textures.set(BOBS_TEXTURE, new TextEncoder().encode("<html>"));

    expect(await skin(bob)).toEqual([404, "no_skin"]);
  });

  it("takes only a PNG whose header says 64 by 64, or 64 by 32 as older skins are", async () => {
    const answers = [];
    for (const png of [
      plainPng(128, 128, [1, 2, 3, 255]),
      plainPng(64, 63, [1, 2, 3, 255]),
      plainPng(32, 64, [1, 2, 3, 255]),
      bobsPng.slice(0, 40),
      plainPng(64, 32, [1, 2, 3, 255]),
    ]) {
      mojang.textures.set(BOBS_TEXTURE, png);
      // oxlint-disable-next-line no-await-in-loop -- each picture in turn, an hour apart, on the same database
      answers.push(await skin(bob));
      clock.now += HOUR;
    }

    expect(answers).toEqual([
      [404, "no_skin"],
      [404, "no_skin"],
      [404, "no_skin"],
      [404, "no_skin"],
      [200, plainPng(64, 32, [1, 2, 3, 255])],
    ]);
  });

  it("keeps and serves the picture only, up to the end of its last chunk, not what follows it", async () => {
    const trailing = new TextEncoder().encode("<html><script>alert(1)</script>");
    mojang.textures.set(BOBS_TEXTURE, new Uint8Array([...bobsPng, ...trailing]));

    const served = await skin(bob);
    clock.now = T0 + HOUR;
    const kept = await skin(bob);

    expect(served).toEqual([200, bobsPng]);
    expect(kept).toEqual([200, bobsPng]);
    expect(await services.query((sql) => sql`SELECT length(png) AS n FROM skins`)).toEqual([{ n: bobsPng.length }]);
  });

  it("takes a UUID with or without dashes, in any case, and refuses anything else", async () => {
    expect(await skin(bob.replaceAll("-", "").toUpperCase())).toEqual([200, bobsPng]);
    expect(await skin("not-a-uuid")).toEqual([400, "invalid_uuid"]);
    expect(await skin("10000000-0000-0000-0000-00000000000")).toEqual([400, "invalid_uuid"]);
  });

  it("learns the player's name from Mojang for the guild's news", async () => {
    await skin(bob);

    expect(await services.query((sql) => sql`SELECT player_id, username FROM player_names`)).toEqual([
      { player_id: bob, username: "Bob" },
    ]);
  });

  it("has none for a player Leaf does not know, and does not ask Mojang about them", async () => {
    wears(carol, "Carol", newPng);
    wears(dave, "Dave", newPng);

    expect(await skin(carol)).toEqual([404, "no_skin"]);
    expect(await skin(dave)).toEqual([404, "no_skin"]);
    expect(mojang.calls).toEqual([]);
    expect(await keptSkins()).toEqual([]);
    expect(await services.query((sql) => sql`SELECT COUNT(*) AS n FROM player_names`)).toEqual([{ n: 0 }]);
  });

  it("serves the asker's own skin, and that of anyone whose game said where they were in the last day", async () => {
    backend.sessions["dave-token"] = () => Response.json(sessionOf(dave, "Dave", "RECRUIT"));
    wears(alice, "Alice", newPng);
    wears(dave, "Dave", newPng);
    await arrive("works", { bearer: "dave-token" });

    const own = await skin(alice);
    const present = await skin(dave);
    clock.now = T0 + DAY + MINUTE;
    const gone = await skin(dave);

    expect([own, present, gone]).toEqual([
      [200, newPng],
      [200, newPng],
      [404, "no_skin"],
    ]);
  });

  it("remembers for an hour that Mojang had no skin for a player, or could not be asked", async () => {
    await paid(carol);
    mojang.down = true;
    await skin(bob);
    await skin(carol);
    mojang.down = false;
    mojang.calls.length = 0;
    clock.now = T0 + HOUR - 1;
    const withinTheHour = [await skin(bob), await skin(carol)];
    clock.now = T0 + HOUR;
    const afterIt = [await skin(bob), await skin(carol)];
    clock.now = T0 + HOUR + 1;
    await skin(carol);

    expect(withinTheHour).toEqual([
      [404, "no_skin"],
      [404, "no_skin"],
    ]);
    expect(afterIt).toEqual([
      [200, bobsPng],
      [404, "no_skin"],
    ]);
    expect(mojang.calls).toEqual([`profile ${bob}`, `texture ${BOBS_TEXTURE}`, `profile ${carol}`]);
  });

  it("asks Mojang once for requests about one player that arrive together", async () => {
    mojang.latencyMs = 20;

    const answers = await Promise.all([skin(bob), skin(bob), skin(bob)]);

    expect(answers).toEqual([
      [200, bobsPng],
      [200, bobsPng],
      [200, bobsPng],
    ]);
    expect(mojang.calls).toEqual([`profile ${bob}`, `texture ${BOBS_TEXTURE}`]);
  });

  it("removes the skins nobody asked for in 30 days when it keeps a new one", async () => {
    wears(alice, "Alice", newPng);
    await paid(carol);
    wears(carol, "Carol", newPng);
    await skin(bob);
    clock.now = T0 + 20 * DAY;
    await skin(alice);
    clock.now = T0 + 30 * DAY;
    const before = await keptSkins();
    clock.now = T0 + 31 * DAY;
    await skin(carol);

    expect(before).toEqual([{ player_id: alice }, { player_id: bob }]);
    expect(await keptSkins()).toEqual([{ player_id: alice }, { player_id: carol }]);
  });
});

/** A raid or a war as the backend's feed lists it: one row for each member of it. */
const raidOf = (completion: number, at: number, ...members: PlayerId[]) =>
  members.map((member) => ({
    completion_id: completion,
    completed_at: new Date(at).toISOString(),
    raid_name: "The Nameless Anomaly",
    season_rating: 110,
    player_uuid: member,
  }));
const warOf = (submission: number, at: number, territory: string, ...members: PlayerId[]) =>
  members.map((member) => ({
    war_submission_id: submission,
    completed_at: new Date(at).toISOString(),
    territory,
    in_claim: true,
    war_points: 40,
    season_rating: 60,
    player_uuid: member,
  }));
/** Leaf has read the backend's feed since `since`, and reads it now as it stands. */
async function synced(since: number, raids: unknown[], wars: unknown[] = []): Promise<void> {
  const now = clock.now;
  clock.now = since;
  await services.run(runCreditSync("recent"));
  backend.credits = () => ({ raids, wars });
  clock.now = now;
  await services.run(runCreditSync("recent"));
}
const dayOf = async (): Promise<unknown> => {
  const { events: _, ...day } = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Unknown))(await guild());
  return day;
};

describe("GET /v1/game/guild/events", () => {
  beforeEach(async () => {
    mojang.profiles.set(bob, { name: "Bob", skin: undefined });
    await paid(bob);
  });

  it("shows other members' raids and wars without what they paid", async () => {
    await raided(bob, 110);
    await happened(bob, {
      type: "leaf_earned",
      data: {
        source: "war",
        leaf: 73,
        xp: 73,
        detail: "Detlas",
        occurred_at: "2026-11-25T11:59:00.000Z",
        in_claim: true,
      },
    });

    expect(await guild()).toMatchObject({
      events: [
        {
          id: 1,
          type: "leaf_earned",
          created_at: "2026-11-25T12:00:00.000Z",
          player: { id: bob, username: "Bob" },
          data: { source: "raid", detail: "The Nameless Anomaly", occurred_at: "2026-11-25T11:58:00.000Z" },
        },
        {
          id: 2,
          type: "leaf_earned",
          created_at: "2026-11-25T12:00:00.000Z",
          player: { id: bob, username: "Bob" },
          data: { source: "war", detail: "Detlas", occurred_at: "2026-11-25T11:59:00.000Z", in_claim: true },
        },
      ],
    });
  });

  it("shows levels and milestones by what they are, and nothing else of a member's", async () => {
    await happened(bob, { type: "level_up", data: { level: 7, leaf: 250 } });
    await happened(bob, {
      type: "achievement_paid",
      data: {
        award_id: "a",
        ladder: "raid:TNA",
        milestone: "gold",
        tier: "gold",
        threshold: 100,
        label: "Gold",
        leaf: 2500,
        xp: 0,
        earned_at: "2026-11-25T11:00:00.000Z",
      },
    });
    await happened(bob, { type: "quest_completed", data: { quest: questLike } });
    await happened(bob, { type: "quest_rerolled", data: { replaced: questLike, quest: questLike, leaf: 100 } });

    expect(await guild()).toMatchObject({
      events: [
        expect.objectContaining({ type: "level_up", data: { level: 7 } }),
        expect.objectContaining({ type: "achievement_paid", data: { label: "Gold", tier: "gold" } }),
      ],
    });
  });

  it("names the member, from their own sign-in or from Mojang, and leaves out one no one can name yet", async () => {
    await paid(carol);
    await raided(alice, 110);
    await raided(bob, 220);
    await raided(carol, 330);
    await get("/v1/game/me");

    expect(await guild()).toMatchObject({
      events: [
        expect.objectContaining({ id: 1, player: { id: alice, username: "Alice" } }),
        expect.objectContaining({ id: 2, player: { id: bob, username: "Bob" } }),
      ],
    });
    expect(mojang.calls).toEqual([`profile ${bob}`, `profile ${carol}`]);
  });

  it("asks Mojang only about players Leaf knows, and leaves out the rest", async () => {
    mojang.profiles.set(dave, { name: "Dave", skin: undefined });
    await raided(dave, 110);

    expect(await guild()).toMatchObject({ events: [] });
    expect(mojang.calls).toEqual([]);
  });

  it("removes the names nobody asked for in 30 days when it learns a new one", async () => {
    const erin = playerId("10000000-0000-0000-0000-00000000000e");
    backend.sessions["dave-token"] = () => Response.json(sessionOf(dave, "Dave", "RECRUIT"));
    backend.sessions["erin-token"] = () => Response.json(sessionOf(erin, "Erin", "RECRUIT"));
    await get("/v1/game/me", { bearer: "bob-token" });
    await get("/v1/game/me", { bearer: "erin-token" });
    await happened(erin, { type: "level_up", data: { level: 3, leaf: 30 } });
    clock.now = T0 + 20 * DAY;
    // Erin's level is in the guild's news, which asks for her name.
    await guild();
    clock.now = T0 + 31 * DAY;
    const before = await keptNames();
    await get("/v1/game/me", { bearer: "dave-token" });

    expect(before).toEqual([{ username: "Bob" }, { username: "Erin" }]);
    expect(await keptNames()).toEqual([{ username: "Dave" }, { username: "Erin" }]);
  });

  it("asks Mojang for a name once, and leaves the event out while Mojang can't be reached", async () => {
    await raided(bob, 110);
    mojang.down = true;
    const whileDown = await guild();
    mojang.down = false;
    clock.now = T0 + HOUR;
    await guild();
    await guild();

    expect(whileDown).toMatchObject({ events: [] });
    expect(mojang.calls).toEqual([`profile ${bob}`, `profile ${bob}`]);
  });

  it("lists the newest 50 without a position, and up to 200 after one, oldest first", async () => {
    for (let n = 1; n <= 260; n++) {
      // oxlint-disable-next-line no-await-in-loop -- in order, so ids follow n
      await raided(bob, n);
    }

    const latest = eventIds(await guild());
    const after = eventIds(await guild("/v1/game/guild/events?after=10"));
    const end = eventIds(await guild("/v1/game/guild/events?after=250"));

    expect(latest).toEqual(Array.from({ length: 50 }, (_, index) => 211 + index));
    expect(after).toEqual(Array.from({ length: 200 }, (_, index) => 11 + index));
    expect(end).toEqual(Array.from({ length: 10 }, (_, index) => 251 + index));
  });

  it("says the guild's day whatever came after: each raid once however many were in it, and the last war", async () => {
    const erin = playerId("10000000-0000-0000-0000-00000000000e");
    await synced(
      T0 - HOUR,
      [...raidOf(100, T0 - 20 * MINUTE, alice, bob, carol, dave, erin), ...raidOf(101, T0 - 10 * MINUTE, bob)],
      warOf(900, T0 - 15 * MINUTE, "Detlas", alice, bob),
    );
    for (let n = 1; n <= 60; n++) {
      // oxlint-disable-next-line no-await-in-loop -- in order, so ids follow n
      await happened(bob, { type: "level_up", data: { level: n, leaf: 10 } });
    }

    const body = Schema.decodeUnknownSync(
      Schema.Struct({ events: Schema.Array(Schema.Struct({ type: Schema.String })) }),
    )(await guild());
    expect(new Set(body.events.map((event) => event.type))).toEqual(new Set(["level_up"]));
    expect(await dayOf()).toEqual({
      today: { from: "2026-11-25T00:00:00.000Z", raids: 2, wars: 1 },
      last_war: { territory: "Detlas", occurred_at: new Date(T0 - 15 * MINUTE).toISOString() },
    });
    // A page that asks from a position is catching up, and is told only the events.
    expect(
      Object.keys(
        Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Unknown))(
          await guild("/v1/game/guild/events?after=0"),
        ),
      ),
    ).toEqual(["events"]);
  });

  it("counts a raid once when one of its party's accounts is linked to another player", async () => {
    // Erin's account signs in as a player who came with Discord first.
    const erinsPlayer = "6e3a1c2e-7f00-4c4a-9d8e-1f2b3c4d5e6f";
    const erin = playerId("10000000-0000-0000-0000-00000000000e");
    await services.query(
      (sql) => sql`
        INSERT INTO logins (kind, external_id, player_id, linked_at) VALUES ('minecraft', ${erin}, ${erinsPlayer}, 0)
      `,
    );

    await synced(T0 - HOUR, raidOf(100, T0 - 20 * MINUTE, alice, erin));

    expect(await dayOf()).toMatchObject({ today: { raids: 1, wars: 0 } });
  });

  it("counts a raid in the UTC day it happened, not the day Leaf wrote it down", async () => {
    const midnight = T0 + 12 * HOUR;
    clock.now = midnight + 5 * MINUTE;
    await synced(T0, [...raidOf(100, midnight - 30_000, alice, bob), ...raidOf(101, midnight + 30_000, bob)]);

    expect(await dayOf()).toEqual({ today: { from: "2026-11-26T00:00:00.000Z", raids: 1, wars: 0 }, last_war: null });
  });

  it("the last war is the one that happened last, whenever Leaf heard of it; of two at one moment, the later name", async () => {
    await synced(T0 - HOUR, [], warOf(900, T0 - 10 * MINUTE, "Detlas", alice));
    // An older war, reported late.
    backend.credits = () => ({ raids: [], wars: warOf(901, T0 - 15 * MINUTE, "Almuj", bob) });
    clock.now = T0 + MINUTE;
    await services.run(runCreditSync("recent"));
    const afterLate = await dayOf();
    backend.credits = () => ({
      raids: [],
      wars: [...warOf(902, T0, "Ragni", alice), ...warOf(903, T0, "Troms", bob), ...warOf(904, T0, "Nesaak", bob)],
    });
    clock.now = T0 + 2 * MINUTE;
    await services.run(runCreditSync("recent"));

    expect(afterLate).toMatchObject({
      today: { wars: 2 },
      last_war: { territory: "Detlas", occurred_at: new Date(T0 - 10 * MINUTE).toISOString() },
    });
    expect(await dayOf()).toMatchObject({ today: { wars: 5 }, last_war: { territory: "Troms" } });
  });

  it("refuses an after that is not an event id", async () => {
    const response = await get("/v1/game/guild/events?after=soon");

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invalid_after" });
  });
});

describe("GET /v1/game/guild/events/stream", () => {
  beforeEach(async () => {
    mojang.profiles.set(bob, { name: "Bob", skin: undefined });
    await paid(bob);
  });

  it("sends the guild's events as they happen, cut down, and nothing from before", async () => {
    await raided(bob, 110);
    const response = await get("/v1/game/guild/events/stream");
    expect(response.headers.get("Content-Type")).toBe("text/event-stream");

    await happened(bob, { type: "quest_rerolled", data: { replaced: questLike, quest: questLike, leaf: 100 } });
    await raided(bob, 440, "Nest of the Grootslangs");
    const text = await readUntil(response, "Nest of the Grootslangs");

    expect(text.startsWith("id: 1\nretry: 3000\n\n")).toBe(true);
    expect(text).toContain(
      'event: leaf_earned\ndata: {"id":3,"type":"leaf_earned","created_at":"2026-11-25T12:00:00.000Z","player":{"id":"10000000-0000-0000-0000-000000000002","username":"Bob"},"data":{"source":"raid","detail":"Nest of the Grootslangs","occurred_at":"2026-11-25T11:58:00.000Z"}}\nid: 3\n\n',
    );
    expect(text).not.toContain("The Nameless Anomaly");
    expect(text).not.toContain("quest_rerolled");
    expect(text).not.toContain("440");
  });

  it("sends what a reconnecting client missed, from Last-Event-ID or after", async () => {
    await raided(bob, 1, "First");
    await raided(bob, 2, "Second");
    await raided(bob, 3, "Third");

    const resumed = await readUntil(
      await get("/v1/game/guild/events/stream", { cookie: "alice-token", headers: { "Last-Event-ID": "1" } }),
      "Second",
      "Third",
    );
    const after = await readUntil(await get("/v1/game/guild/events/stream?after=2"), "Third");

    expect(resumed).not.toContain("First");
    expect(after).not.toContain("Second");
  });

  it("keeps a quiet connection alive, then closes it so the client reconnects", async () => {
    const text = await (await get("/v1/game/guild/events/stream")).text();

    expect(text.startsWith("id: 0\nretry: 3000\n\n")).toBe(true);
    expect(text).toContain(": keep-alive\n\n");
  });

  it("sends each of several streams what happened from where it started, once", async () => {
    await raided(bob, 1, "First");
    const fromStart = await get("/v1/game/guild/events/stream?after=0", { bearer: "alice-token" });
    const fromNow = await get("/v1/game/guild/events/stream", { bearer: "bob-token" });
    await raided(bob, 2, "Second");

    const [early, late] = await Promise.all([readUntil(fromStart, "Second"), readUntil(fromNow, "Second")]);

    expect(early.indexOf("First")).toBeLessThan(early.indexOf("Second"));
    expect(early.match(/event: leaf_earned/g)).toHaveLength(2);
    expect(late).not.toContain("First");
    expect(late.match(/event: leaf_earned/g)).toHaveLength(1);
  });

  it("refuses a Last-Event-ID that is not an event id", async () => {
    const response = await get("/v1/game/guild/events/stream", {
      cookie: "alice-token",
      headers: { "Last-Event-ID": "abc" },
    });

    expect(response.status).toBe(400);
  });
});

/** What these tests read a stream with. */
interface Reader {
  read(): Promise<{ readonly done: boolean; readonly value?: Uint8Array }>;
  cancel(): Promise<void>;
}

/** A stream's reader once its first frame, which comes when it opens, has arrived. */
async function opened(response: Response): Promise<Reader> {
  const reader = response.body?.getReader();
  if (reader === undefined) {
    throw new Error("The response has no body");
  }
  await reader.read();
  return reader;
}

/** What a stream says next: its text, or "ended" once it has ended. */
async function next(reader: Reader): Promise<string> {
  const read = await reader.read();
  return read.done ? "ended" : new TextDecoder().decode(read.value);
}

describe("open streams", () => {
  it("lets a member keep six open, their own and the guild's together, closing their oldest when a seventh opens", async () => {
    // Streams that stay open for a minute unless closed, beating every 20 ms of a clock the test moves.
    const own = testLeaf(clock, fetcher, {}, { mojang: mojang.service, testClock: true });
    const long = own.app(Layer.succeed(StreamTuning)({ pollMs: 5, heartbeatMs: 20, maxMs: 60_000 }));
    const open = async (path: string, token: string) =>
      opened(await long.request(path, { headers: { Authorization: `Bearer ${token}` } }));
    const first = await open("/v1/me/events/stream", "alice-token");
    const kept = [
      await open("/v1/game/guild/events/stream", "alice-token"),
      await open("/v1/me/events/stream", "alice-token"),
      await open("/v1/game/guild/events/stream", "alice-token"),
      await open("/v1/me/events/stream", "alice-token"),
      await open("/v1/game/guild/events/stream", "alice-token"),
    ];
    const bobs = await open("/v1/game/guild/events/stream", "bob-token");
    const seventh = await open("/v1/me/events/stream", "alice-token");

    // At the next beat, each stream still open says it is there; the oldest has ended.
    await own.adjust("20 millis");
    const rest = [...kept, seventh, bobs];
    expect(await Promise.all([first, ...rest].map(next))).toEqual(["ended", ...rest.map(() => ": keep-alive\n\n")]);
    await Promise.all(rest.map((reader) => reader.cancel()));
    await long.dispose();
    await own.dispose();
  });
});

/** A JSON body padded with a field Leaf ignores to exactly `bytes` long. */
function paddedTo(body: object, bytes: number): string {
  const text = JSON.stringify(body);
  return `${text.slice(0, -1)},"pad":"${"x".repeat(bytes - text.length - 9)}"}`;
}

/** Somebody's game seen earlier: who, where, when Leaf last heard of them there, and whether they stay. */
interface Seen {
  readonly playerId: string;
  readonly username: string;
  readonly place: string;
  readonly seenAt: number;
  readonly stay: number;
  readonly guest?: number;
}
/** Writes each one's visit straight into the tables, open since and last heard of at `seenAt`, as their game would have left it. */
function seen(rows: readonly Seen[]) {
  return services.query((sql) =>
    Effect.forEach(rows, (r) =>
      Effect.gen(function* () {
        const guest = r.guest ?? 0;
        const [session] = yield* sql<{ id: number }>`
          INSERT INTO sessions (player_id, guest, started_at) VALUES (${r.playerId}, ${guest}, ${r.seenAt}) RETURNING id
        `;
        yield* sql`
          INSERT INTO visits (session_id, player_id, guest, place, source, entered_at, heard_at, instance)
          VALUES (${session?.id ?? 0}, ${r.playerId}, ${guest}, ${r.place}, 'call', ${r.seenAt}, ${r.seenAt}, 'earlier')
        `;
        yield* sql`
          INSERT INTO players_seen (player_id, name, guest, first_seen_at, last_seen_at, stay)
          VALUES (${r.playerId}, ${r.username}, ${guest}, ${r.seenAt}, ${r.seenAt}, ${r.stay})
        `;
        return [];
      }),
    ).pipe(Effect.map((all) => all.flat())),
  );
}

function arrive(place: string, sent: Sent = alicesPage, stay?: unknown) {
  return send("PUT", "/v1/game/presence", { ...sent, body: stay === undefined ? { place } : { place, stay } });
}

const iso = (at: number) => new Date(at).toISOString();
/** Where each player is, or was last: their newest visit, when Leaf last heard of them there, and whether they stay. */
const presenceRows = () =>
  services.query(
    (sql) => sql`
      SELECT v.place, coalesce(v.left_at, v.heard_at) AS seen_at, p.stay
      FROM visits AS v JOIN players_seen AS p ON p.player_id = v.player_id
      WHERE v.id IN (SELECT max(id) FROM visits GROUP BY player_id) ORDER BY v.player_id
    `,
  );

describe("GET /v1/game/presence", () => {
  it("lists who is about as the call that says where one is does, and writes nothing", async () => {
    await arrive("works", { bearer: "bob-token" });
    clock.now = T0 + 30_000;
    await arrive("town");
    const before = await services.query((sql) => sql`SELECT * FROM players_seen ORDER BY player_id`);
    const visits = await services.query((sql) => sql`SELECT * FROM visits ORDER BY id`);
    clock.now = T0 + 60_000;

    const looked = await send("GET", "/v1/game/presence", alicesPage);

    expect(looked.status).toBe(200);
    expect(await looked.json()).toEqual({
      at: iso(T0 + 60_000),
      present: [
        {
          id: alice,
          username: "Alice",
          place: "town",
          guest: false,
          seen_at: iso(T0 + 30_000),
          live: false,
          since: iso(T0 + 30_000),
          acted_at: null,
        },
        {
          id: bob,
          username: "Bob",
          place: "works",
          guest: false,
          seen_at: iso(T0),
          live: false,
          since: iso(T0),
          acted_at: null,
        },
      ],
      resting: [],
      gone: [],
    });
    expect(await services.query((sql) => sql`SELECT * FROM players_seen ORDER BY player_id`)).toEqual(before);
    expect(await services.query((sql) => sql`SELECT * FROM visits ORDER BY id`)).toEqual(visits);
  });
});

describe("PUT /v1/game/presence", () => {
  it("lists the caller and everyone else seen in the last 90 seconds, and nobody older", async () => {
    await arrive("works", { bearer: "bob-token" });
    clock.now = T0 + 60_000;
    const first = await arrive("town");
    clock.now = T0 + 91_000;
    const later = await arrive("camp");

    expect(await first.json()).toEqual({
      at: iso(T0 + 60_000),
      present: [
        {
          id: alice,
          username: "Alice",
          place: "town",
          guest: false,
          seen_at: iso(T0 + 60_000),
          live: false,
          since: iso(T0 + 60_000),
          acted_at: null,
        },
        {
          id: bob,
          username: "Bob",
          place: "works",
          guest: false,
          seen_at: iso(T0),
          live: false,
          since: iso(T0),
          acted_at: null,
        },
      ],
      resting: [],
      gone: [],
    });
    expect(await later.json()).toEqual({
      at: iso(T0 + 91_000),
      present: [
        {
          id: alice,
          username: "Alice",
          place: "camp",
          guest: false,
          seen_at: iso(T0 + 91_000),
          live: false,
          since: iso(T0 + 91_000),
          acted_at: null,
        },
      ],
      resting: [{ id: bob, username: "Bob", place: "works", guest: false, seen_at: iso(T0) }],
      gone: [],
    });
  });

  it("lists somebody as gone 30 seconds before the town has them sit down or go: every page asks in that time", () => {
    expect(SITS_AFTER - PRESENT_FOR_MS).toBe(30_000);
  });

  it("lists as resting those seen between 90 seconds and a day ago who stay, newest first, at most 24", async () => {
    const now = T0 + DAY;
    // Thirty members seen over the last day and a bit: every third would rather not stay.
    const rows = Array.from({ length: 30 }, (_, n) => ({
      playerId: `20000000-0000-0000-0000-${String(n).padStart(12, "0")}`,
      username: `Member${n}`,
      place: n % 2 === 0 ? "town" : "table",
      seenAt: now - 60_000 - n * 50 * MINUTE,
      stay: n % 3 === 2 ? 0 : 1,
    }));
    await seen(rows);
    clock.now = now;
    const body: unknown = await (await arrive("town")).json();

    const row = (r: (typeof rows)[number]) => ({
      id: r.playerId,
      username: r.username,
      place: r.place,
      guest: false,
      seen_at: iso(r.seenAt),
    });
    const kept = rows
      .filter((r) => r.stay === 1 && r.seenAt <= now - 90_000 && r.seenAt >= now - DAY)
      .toSorted((a, b) => b.seenAt - a.seenAt);
    expect(kept.length).toBeGreaterThan(0);
    expect(body).toEqual({
      at: iso(now),
      present: [
        {
          id: alice,
          username: "Alice",
          place: "town",
          guest: false,
          seen_at: iso(now),
          live: false,
          since: iso(now),
          acted_at: null,
        },
        {
          id: rows[0]?.playerId,
          username: "Member0",
          place: "town",
          guest: false,
          seen_at: iso(rows[0]?.seenAt ?? 0),
          live: false,
          since: iso(rows[0]?.seenAt ?? 0),
          acted_at: null,
        },
      ],
      resting: kept.slice(0, 24).map(row),
      // Those who would rather not stay are listed apart, so that nobody draws them dozing.
      gone: rows
        .filter((r) => r.stay === 0 && r.seenAt <= now - 90_000 && r.seenAt >= now - DAY)
        .toSorted((a, b) => b.seenAt - a.seenAt)
        .map(row),
    });
  });

  it("never lists more than 24 resting", async () => {
    const rows = Array.from({ length: 40 }, (_, n) => ({
      playerId: `30000000-0000-0000-0000-${String(n).padStart(12, "0")}`,
      username: `Sleeper${n}`,
      place: "town",
      seenAt: T0 - 5 * MINUTE - n * MINUTE,
      stay: 1,
    }));
    await seen(rows);
    const body: unknown = await (await arrive("works")).json();

    const resting = typeof body === "object" && body !== null && "resting" in body ? body.resting : null;
    expect(Array.isArray(resting) ? resting.map((r: { username: string }) => r.username) : null).toEqual(
      rows.slice(0, 24).map((r) => r.username),
    );
  });

  it("lists a member who says stay false as gone, not resting, until they say otherwise; saying nothing changes nothing", async () => {
    await arrive("works", { bearer: "bob-token" }, false);
    clock.now = T0 + 5 * MINUTE;
    const without = await arrive("town");
    // A page of Bob's that is not the town's says nothing of staying.
    clock.now = T0 + 6 * MINUTE;
    await arrive("table", { bearer: "bob-token" });
    clock.now = T0 + 9 * MINUTE;
    const still = await arrive("town");
    clock.now = T0 + 10 * MINUTE;
    await arrive("camp", { bearer: "bob-token" }, true);
    clock.now = T0 + 13 * MINUTE;
    const back = await arrive("town");

    expect(await without.json()).toEqual({
      at: iso(T0 + 5 * MINUTE),
      present: [
        {
          id: alice,
          username: "Alice",
          place: "town",
          guest: false,
          seen_at: iso(T0 + 5 * MINUTE),
          live: false,
          since: iso(T0 + 5 * MINUTE),
          acted_at: null,
        },
      ],
      resting: [],
      gone: [{ id: bob, username: "Bob", place: "works", guest: false, seen_at: iso(T0) }],
    });
    expect(await still.json()).toMatchObject({
      resting: [],
      gone: [{ id: bob, place: "table", seen_at: iso(T0 + 6 * MINUTE) }],
    });
    expect(await back.json()).toEqual({
      at: iso(T0 + 13 * MINUTE),
      present: [
        {
          id: alice,
          username: "Alice",
          place: "town",
          guest: false,
          seen_at: iso(T0 + 13 * MINUTE),
          live: false,
          since: iso(T0 + 13 * MINUTE),
          acted_at: null,
        },
      ],
      resting: [{ id: bob, username: "Bob", place: "camp", guest: false, seen_at: iso(T0 + 10 * MINUTE) }],
      gone: [],
    });
    expect(await services.query((sql) => sql`SELECT stay FROM players_seen ORDER BY player_id`)).toEqual([
      { stay: 1 },
      { stay: 1 },
    ]);
  });

  it("lists guests beside members, each marked, here and resting", async () => {
    await arrive("table", { bearer: "carol-token" });
    clock.now = T0 + 2 * MINUTE;
    await arrive("works", { bearer: "bob-token" });
    const withGuest = await arrive("town");
    clock.now = T0 + 4 * MINUTE;
    const guestGone = await arrive("camp");

    expect(await withGuest.json()).toEqual({
      at: iso(T0 + 2 * MINUTE),
      present: [
        {
          id: alice,
          username: "Alice",
          place: "town",
          guest: false,
          seen_at: iso(T0 + 2 * MINUTE),
          live: false,
          since: iso(T0 + 2 * MINUTE),
          acted_at: null,
        },
        {
          id: bob,
          username: "Bob",
          place: "works",
          guest: false,
          seen_at: iso(T0 + 2 * MINUTE),
          live: false,
          since: iso(T0 + 2 * MINUTE),
          acted_at: null,
        },
      ],
      resting: [{ id: carol, username: "Carol", place: "table", guest: true, seen_at: iso(T0) }],
      gone: [],
    });
    expect(await guestGone.json()).toMatchObject({
      resting: [
        { id: bob, guest: false },
        { id: carol, guest: true },
      ],
      gone: [],
    });
  });

  it("lists at most the 50 seen most recently as here, in name order", async () => {
    // Sixty seen in the last minute, one a second; Alice makes sixty-one.
    const rows = Array.from({ length: 60 }, (_, n) => ({
      playerId: `40000000-0000-0000-0000-${String(n).padStart(12, "0")}`,
      username: `Here${String(n).padStart(2, "0")}`,
      place: "town",
      seenAt: T0 - 1000 - n * 1000,
      stay: 1,
      guest: n % 2,
    }));
    await seen(rows);
    const body: unknown = await (await arrive("town")).json();

    const present = typeof body === "object" && body !== null && "present" in body ? body.present : null;
    expect(Array.isArray(present) ? present.map((p: { username: string }) => p.username) : null).toEqual(
      ["Alice", ...rows.slice(0, 49).map((r) => r.username)].toSorted(),
    );
  });

  it("hears a game saying the same again at once: Leaf last saw them then", async () => {
    await arrive("town");
    clock.now = T0 + 1000;
    const soon = await arrive("town");

    expect(await soon.json()).toEqual({
      at: iso(T0 + 1000),
      present: [
        {
          id: alice,
          username: "Alice",
          place: "town",
          guest: false,
          seen_at: iso(T0 + 1000),
          live: false,
          since: iso(T0),
          acted_at: null,
        },
      ],
      resting: [],
      gone: [],
    });
    expect(await presenceRows()).toEqual([{ place: "town", seen_at: T0 + 1000, stay: 1 }]);
  });

  it("writes at once a game saying it is somewhere else, or other about staying, however soon", async () => {
    await arrive("town");
    clock.now = T0 + 1000;
    const moved = await arrive("works");
    const there = await presenceRows();
    clock.now = T0 + 2000;
    await arrive("works", alicesPage, false);

    expect(await moved.json()).toMatchObject({ present: [{ id: alice, place: "works" }] });
    expect(there).toEqual([{ place: "works", seen_at: T0 + 1000, stay: 1 }]);
    expect(await presenceRows()).toEqual([{ place: "works", seen_at: T0 + 2000, stay: 0 }]);
  });

  it("refuses a stay that is not true or false", async () => {
    const response = await arrive("town", alicesPage, "yes");

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invalid_place" });
  });

  it("lists nobody not seen for a day", async () => {
    await arrive("works", { bearer: "bob-token" });
    clock.now = T0 + DAY + 1;

    expect(await (await arrive("table")).json()).toEqual({
      at: iso(T0 + DAY + 1),
      present: [
        {
          id: alice,
          username: "Alice",
          place: "table",
          guest: false,
          seen_at: iso(T0 + DAY + 1),
          live: false,
          since: iso(T0 + DAY + 1),
          acted_at: null,
        },
      ],
      resting: [],
      gone: [],
    });
  });

  it("refuses a place that is not one", async () => {
    const response = await arrive("ledger");

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invalid_place" });
  });

  it("does not read a body over 16 KiB, here or on any route", async () => {
    const over = paddedTo({ place: "town" }, 17 * 1024);
    const within = paddedTo({ place: "town" }, 16 * 1024);

    const presence = await send("PUT", "/v1/game/presence", { ...alicesPage, body: over });
    const reroll = await send("POST", "/v1/me/quests/daily:1/reroll", {
      ...alicesPage,
      body: paddedTo({ leaf: 0 }, 17 * 1024),
    });
    const fits = await send("PUT", "/v1/game/presence", { ...alicesPage, body: within });

    expect([over.length, within.length]).toEqual([17 * 1024, 16 * 1024]);
    expect([presence.status, reroll.status, fits.status]).toEqual([413, 413, 200]);
    expect(await presence.json()).toEqual({ code: "body_too_large", message: "Leaf reads a body of at most 16 KiB" });
    expect(await codeOf(reroll)).toBe("body_too_large");
    expect(await services.query((sql) => sql`SELECT COUNT(*) AS n FROM quest_rerolls`)).toEqual([{ n: 0 }]);
  });
});
