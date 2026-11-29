import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { leaf, minecraftId, playerId } from "@sequoia-leaf/core";
import { Effect, Fiber, Layer, Logger, Redacted, References, Schema } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
import { TestClock } from "effect/testing";

import { type Asker, guildRequests } from "../src/backend/requests.ts";
import { DiscordId } from "../src/wire.ts";
import {
  type Backend,
  discordOf,
  fakeBackend,
  type LogLine,
  type Queued,
  rewardQueue,
  sessionOf,
  testLeaf,
  unanswered,
} from "./support.ts";

/**
 * The Treasury's guild requests (`/v1/game/requests`): Leaf asks the backend's reward queue as the
 * member, and the backend charges them through Leaf's own purchase route.
 */

const alice = playerId("10000000-0000-0000-0000-000000000001");
const visitor = playerId("10000000-0000-0000-0000-000000000003");
const discordId = Schema.decodeUnknownSync(DiscordId);
/** Wednesday 25 November 2026, 12:00 UTC. */
const T0 = Date.UTC(2026, 10, 25, 12);
const ORIGIN = "https://leaf.seqwawa.com";
const LOST = "Could not tell whether the request went through. Check the queue in Discord before trying again.";
const UNREACHABLE = "The guild's requests could not be reached. Try again in a moment.";
/** A Discord account Leaf has no player for. */
const STRANGER = "290000000000000009";

const clock = { now: T0 };
let services: ReturnType<typeof testLeaf>;
let app: ReturnType<(typeof services)["app"]>;
let backend: Backend;
let queued: Queued;
/** What the backend was sent under `/api`, in order: where, with which session and version, and the body. */
let asked: { url: string; session: string | null; version: string | null; body: unknown }[];
/** Leaf's warnings and errors. */
let logged: LogLine[];
/** What Leaf logged, with this message, of a backend that gave it no answer it could use. */
const warned = (message: string) => logged.filter((line) => line.message === message).map((line) => line.annotations);

/** Notes down what the backend was sent. */
async function note(request: Request): Promise<void> {
  const body: unknown = request.method === "POST" ? await request.clone().json() : null;
  const header = (name: string) => request.headers.get(name);
  asked.push({ url: request.url, session: header("Authorization"), version: header("X-Sequoia-Mod-Version"), body });
}

beforeEach(async () => {
  clock.now = T0;
  const fake = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice")),
    "visitor-token": () => Response.json(sessionOf(visitor, "Visitor", null)),
  });
  backend = fake.backend;
  logged = [];
  services = testLeaf(clock, fake.fetcher, {}, { logged });
  app = services.app();
  const queue = rewardQueue("alice-token", alice, (path, init) => app.request(path, init));
  queued = queue.queued;
  asked = [];
  backend.api = async (request) => {
    await note(request);
    return queue.api(request);
  };
  backend.members = async (request) => {
    if (new URL(request.url).pathname.endsWith("/requests") || request.url.includes("/requests/")) {
      await note(request);
      return queue.api(request);
    }
    return standing(request);
  };
  await services.post(
    { kind: "earn", playerId: alice, amount: leaf(5000), source: "staff", idempotencyKey: "staff:grant" },
    T0,
  );
});

afterEach(async () => {
  await app.dispose();
  await services.dispose();
});

/** The backend's word on how an account stands: Alice's is a captain's, and it knows no other. */
function standing(request: Request): Response {
  return new URL(request.url).pathname === `/internal/leaf/members/${alice}`
    ? Response.json({ guild_rank: "CAPTAIN", website_admin: false })
    : new Response("not found", { status: 404 });
}

/** A call as the town's page makes it, with the session `cookie`, from Leaf's own page. */
async function callWith(cookie: string, method: string, body?: unknown) {
  const response = await app.request("/v1/game/requests", {
    method,
    headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() };
}

/** A call with the website's session cookie. */
const call = (method: string, body?: unknown, session = "alice-token") =>
  callWith(`seq_session=${session}`, method, body);

/** The value of the cookie `name` a response sets. */
const setCookie = (response: Response, name: string) =>
  response.headers
    .getSetCookie()
    .find((line) => line.startsWith(`${name}=`))
    ?.split(";")[0]
    ?.slice(name.length + 1) ?? "";

/**
 * Signs the Discord account `discord` in with Leaf's own session, as the town's gate does with
 * Discord alone: the `Cookie` it goes with. Alice's website session has made her Discord account
 * sign in as her player first.
 */
async function withDiscord(discord = discordOf(alice)): Promise<string> {
  expect((await app.request("/v1/game/me", { headers: { Cookie: "seq_session=alice-token" } })).status).toBe(200);
  const started = await app.request("/v1/game/sign-in?to=%2Fplay%2Ftown%2F");
  const returnTo = new URL(started.headers.get("location") ?? "").searchParams.get("return_to") ?? "";
  backend.proofs["code-1"] = () =>
    Response.json({
      discord_id: discord,
      username: "alice",
      display_name: "Alice",
      avatar: null,
      return_to: returnTo,
      sequoia_member: true,
    });
  const back = new URL(`${returnTo}&leaf_discord=code-1`);
  const signedIn = await app.request(`${back.pathname}${back.search}`, {
    headers: { Cookie: `__Host-leaf_signin=${setCookie(started, "__Host-leaf_signin")}` },
  });
  const token = setCookie(signedIn, "__Host-leaf_session");
  expect(token).not.toBe("");
  return `__Host-leaf_session=${token}`;
}

const balance = async () => (await services.account(alice)).balance;

/** Gives Alice `amount` more Leaf, from the guild's staff. */
const grant = (amount: number) =>
  services.post(
    { kind: "earn", playerId: alice, amount: leaf(amount), source: "staff", idempotencyKey: `staff:grant:${amount}` },
    T0,
  );

describe("what the Treasury offers", () => {
  it("asks the backend as the member, and offers each at its price, LE at the backend's rate and minimum", async () => {
    // 6,400 Leaf: just enough for the fewest LE the backend sells.
    await grant(1400);
    expect(await call("GET")).toEqual({
      status: 200,
      body: {
        aspect: { price: 3000, why_not: null },
        tome: { price: 3000, why_not: null },
        le: { price: 200, minimum: 32, why_not: null },
      },
    });
    expect(asked).toEqual([
      {
        url: "https://backend.test/api/reward-queue/eligibility",
        session: "Bearer alice-token",
        version: "1.6.8",
        body: null,
      },
    ]);
  });

  it("says why not, as each reason stands", async () => {
    queued.days = 3;
    const tenure = "You need 7 days in the guild. You have 3.";
    expect((await call("GET")).body).toEqual({
      aspect: { price: 3000, why_not: tenure },
      tome: { price: 3000, why_not: tenure },
      le: { price: 200, minimum: 32, why_not: tenure },
    });

    // Enough for an aspect or a tome, and not for 32 LE.
    queued.days = 30;
    expect((await call("GET")).body).toMatchObject({
      aspect: { why_not: null },
      tome: { why_not: null },
      le: { why_not: "32 LE costs 6,400 Leaf. You have 5,000." },
    });

    await services.post({ kind: "spend", playerId: alice, amount: leaf(3800), sink: "shop", idempotencyKey: "s" }, T0);
    expect((await call("GET")).body).toEqual({
      aspect: { price: 3000, why_not: "An aspect request costs 3,000 Leaf. You have 1,200." },
      tome: { price: 3000, why_not: "A tome request costs 3,000 Leaf. You have 1,200." },
      le: { price: 200, minimum: 32, why_not: "32 LE costs 6,400 Leaf. You have 1,200." },
    });

    backend.api = () =>
      Response.json({ ...eligibility(), in_guild: false, leaf_eligible: false, in_guild_time_in_days: 40 });
    const notAMember = "Paying Leaf for a request is for current Sequoia members.";
    expect((await call("GET")).body).toEqual({
      aspect: { price: 3000, why_not: notAMember },
      tome: { price: 3000, why_not: notAMember },
    });
  });

  it("offers no LE where the backend's answer has none, as a backend from before LE answers", async () => {
    await grant(10_000);
    backend.api = () => Response.json(eligibility());
    expect(await call("GET")).toEqual({
      status: 200,
      body: { aspect: { price: 3000, why_not: null }, tome: { price: 3000, why_not: null } },
    });
  });

  it("passes on the backend's refusal in its words, and its words for it where the answer has none", async () => {
    const alt = "`Alice2` is an alternate account. Aspect and tome requests use `Alice`.";
    backend.api = () => Response.json({ status: 403, message: alt }, { status: 403 });
    expect(await call("GET")).toEqual({ status: 409, body: { code: "request_refused", message: alt } });

    // Spring's own error body, which leaves the reason out unless told otherwise.
    backend.api = () =>
      Response.json({ status: 403, error: "Forbidden", path: "/api/reward-queue/eligibility" }, { status: 403 });
    expect((await call("GET")).body).toEqual({
      code: "request_refused",
      message: "This queue requires a linked Minecraft account. Use /link with your Minecraft username first.",
    });
  });

  it("never shows the backend's session gate's own words, which are not written for members", async () => {
    backend.api = gate(401, "token_invalid", "Invalid token");
    const signIn = { code: "request_refused", message: "Your session has expired. Sign in again" };
    expect(await call("GET")).toEqual({ status: 409, body: signIn });
    expect(await call("POST", { type: "aspect" })).toEqual({ status: 409, body: signIn });

    backend.api = gate(403, "token_invalid", "You must be a Sequoia guild member");
    const notAMember = {
      code: "request_refused",
      message: "Paying Leaf for a request is for current Sequoia members.",
    };
    expect(await call("GET")).toEqual({ status: 409, body: notAMember });
    expect(await call("POST", { type: "aspect" })).toEqual({ status: 409, body: notAMember });

    // The version of the mod Leaf says it is has grown too old for the backend: Leaf's to fix.
    backend.api = gate(426, "mod_version_unsupported", "Update Sequoia mod to 9.9.9 or newer.");
    const unreachable = { code: "requests_unavailable", message: UNREACHABLE };
    expect(await call("GET")).toEqual({ status: 503, body: unreachable });
    expect(await call("POST", { type: "aspect" })).toEqual({ status: 503, body: unreachable });
    expect(await balance()).toBe(5000);
  });

  it.each([
    ["cannot be reached", () => Promise.reject(new Error("connection refused")), { reason: "unreachable" }],
    ["answers 500", () => new Response("oops", { status: 500 }), { reason: "unexpected_status", status: 500 }],
    ["answers what it does not send", () => Response.json({ eligible: true }), { reason: "schema_mismatch" }],
  ])("says the requests could not be reached when the backend %s, and logs why", async (_, answer, why) => {
    backend.api = answer;
    expect(await call("GET")).toEqual({
      status: 503,
      body: {
        code: "requests_unavailable",
        message: "The guild's requests could not be reached. Try again in a moment.",
      },
    });
    expect(warned("The backend could not be asked about the guild's requests")).toEqual([
      { route: "/api/reward-queue/eligibility", ...why },
    ]);
  });
});

describe("buying a request", () => {
  it("is charged by the backend through Leaf's own purchase route, while Leaf waits holding nothing", async () => {
    // The stand-in buys it from Leaf before it answers: were Leaf holding its database meanwhile,
    // that purchase would wait on it, and this would not answer at all.
    expect(await call("POST", { type: "aspect" })).toEqual({
      status: 200,
      body: { type: "aspect", position: 2, leaf_paid: 3000, leaf: 2000 },
    });
    expect(await balance()).toBe(2000);
    expect(asked.at(-1)).toMatchObject({
      session: "Bearer alice-token",
      body: { type: "aspect", pay_with_leaf: true },
    });
  });

  it("says Leaf's word on the purse beside its answer, as /v1/game/me has it after the spend", async () => {
    const cookie = { Cookie: "seq_session=alice-token", Origin: ORIGIN, "Content-Type": "application/json" };
    const bought = await app.request("/v1/game/requests", {
      method: "POST",
      headers: cookie,
      body: JSON.stringify({ type: "aspect" }),
    });
    const said: unknown = JSON.parse(bought.headers.get("Leaf-Purse") ?? "null");
    const me = Object(await (await app.request("/v1/game/me", { headers: cookie })).json());
    expect(said).toEqual({ coins: me.coins, leaf: 2000, version: me.version });
  });

  it("sends a tome's reason as the member wrote it, and wants one", async () => {
    expect((await call("POST", { type: "tome" })).body).toEqual({
      code: "invalid_reason",
      message: "A tome request needs what the tome is for, 1 to 1,000 characters",
    });
    expect((await call("POST", { type: "tome", reason: "x".repeat(1001) })).status).toBe(400);
    expect((await call("POST", { type: "emerald" })).body).toMatchObject({ code: "invalid_request" });
    expect(asked).toEqual([]);

    expect((await call("POST", { type: "tome", reason: "  For the war tower  " })).status).toBe(200);
    expect(asked.at(-1)?.body).toEqual({ type: "tome", reason: "For the war tower", pay_with_leaf: true });
  });

  it("sends how many LE, and the backend charges that many at its rate", async () => {
    await grant(5000);
    expect(await call("POST", { type: "le", amount: 40 })).toEqual({
      status: 200,
      body: { type: "le", position: 2, leaf_paid: 8000, leaf: 2000 },
    });
    expect(asked.at(-1)).toMatchObject({
      session: "Bearer alice-token",
      body: { type: "le", amount: 40, pay_with_leaf: true },
    });
    expect(await balance()).toBe(2000);
  });

  it("wants a whole number of LE, 1 or more, and leaves how few to the backend, in its words", async () => {
    const answers = await Promise.all(
      [{ type: "le", amount: 32.5 }, { type: "le", amount: 0 }, { type: "le", amount: "32" }, { type: "le" }].map(
        (body) => call("POST", body),
      ),
    );
    expect(answers.map((a) => a.status)).toEqual([400, 400, 400, 400]);
    for (const answer of answers) {
      expect(answer.body).toEqual({
        code: "invalid_request",
        message:
          'Send a request as { "type": "aspect" }, { "type": "tome", "reason": "<what it is for>" } or { "type": "le", "amount": <whole LE, 1 or more> }',
      });
    }
    expect(asked).toEqual([]);

    expect(await call("POST", { type: "le", amount: 10 })).toEqual({
      status: 409,
      body: { code: "request_refused", message: "Ask for at least 32 LE, in whole LE." },
    });
    expect((await call("POST", { type: "le", amount: 40 })).body).toEqual({
      code: "request_refused",
      message: "40 LE costs 8,000 Leaf, and you don't have that much.",
    });
    expect(await balance()).toBe(5000);
    // One waiting already, said with no words in the body: the backend's words for it.
    backend.api = () => Response.json({ status: 409, error: "Conflict" }, { status: 409 });
    expect((await call("POST", { type: "le", amount: 32 })).body).toEqual({
      code: "request_refused",
      message: "You already have a pending LE request in the queue.",
    });
  });

  it("passes on each refusal, and takes nothing", async () => {
    await call("POST", { type: "aspect" });
    // One of that kind already waiting: 409.
    expect(await call("POST", { type: "aspect" })).toEqual({
      status: 409,
      body: { code: "request_refused", message: "You already have a pending aspect request in the queue." },
    });
    // Not enough Leaf, which Leaf refused and the backend cancelled: 403.
    expect((await call("POST", { type: "tome", reason: "A tower" })).body).toEqual({
      code: "request_refused",
      message: "A tome request costs 3,000 Leaf, and you don't have that much.",
    });
    expect(await balance()).toBe(2000);
    // Leaf or Discord out of reach for the backend: 503, in its words.
    const unreachable = "Leaf can't be reached right now, so the request wasn't made. Try again in a moment.";
    backend.api = () => Response.json({ message: unreachable }, { status: 503 });
    // It may be tried again, so it is not a refusal: 503, as the backend answered.
    expect(await call("POST", { type: "tome", reason: "A tower" })).toEqual({
      status: 503,
      body: { code: "requests_unavailable", message: unreachable },
    });
    // The same with no words in the body: Leaf says nothing was taken and to try again.
    backend.api = () => Response.json({ status: 503, error: "Service Unavailable" }, { status: 503 });
    expect((await call("POST", { type: "tome", reason: "A tower" })).body).toEqual({
      code: "requests_unavailable",
      message: "The guild's server could not take the Leaf just now. No Leaf was taken. Try again in a minute.",
    });
    // A refusal whose body has no words: the backend's words for that answer.
    backend.api = () => Response.json({ status: 409, error: "Conflict" }, { status: 409 });
    expect((await call("POST", { type: "tome", reason: "A tower" })).body).toEqual({
      code: "request_refused",
      message: "You already have a pending tome request in the queue.",
    });
  });

  it.each([
    ["is cut off", () => Promise.reject(new Error("connection reset")), { reason: "unreachable" }],
    ["is a 502", () => new Response("Bad Gateway", { status: 502 }), { reason: "unexpected_status", status: 502 }],
    ["is not what the backend sends", () => new Response("not json", { status: 201 }), { reason: "schema_mismatch" }],
  ])("says it cannot tell when the answer %s, logs why, and does not send it again", async (_, answer, why) => {
    backend.api = async (request) => {
      await note(request);
      return answer();
    };
    expect(await call("POST", { type: "aspect" })).toEqual({
      status: 504,
      body: { code: "request_unknown", message: LOST },
    });
    expect(asked).toHaveLength(1);
    expect(warned("Whether a request was made is not known")).toEqual([
      { route: "/api/reward-queue/requests", ...why, kind: "aspect" },
    ]);
  });

  it("is for members: a guest's page never reaches the backend", async () => {
    const guestsLine = { code: "members_only", message: "For guild members with 7 days in the guild." };
    expect(await call("GET", undefined, "visitor-token")).toEqual({ status: 403, body: guestsLine });
    expect(await call("POST", { type: "aspect" }, "visitor-token")).toEqual({ status: 403, body: guestsLine });
    expect(backend.calls.filter((path) => path.startsWith("/api/"))).toEqual([]);
  });
});

describe("a member signed in with Leaf's own Discord session", () => {
  const forLeaf = `https://backend.test/internal/leaf/members/${alice}/requests`;

  it("is offered the requests as on the website: the backend is asked for their account with Leaf's token", async () => {
    const cookie = await withDiscord();
    await grant(1400);

    expect(await callWith(cookie, "GET")).toEqual({
      status: 200,
      body: {
        aspect: { price: 3000, why_not: null },
        tome: { price: 3000, why_not: null },
        le: { price: 200, minimum: 32, why_not: null },
      },
    });
    // Never with Leaf's own session, which the backend did not issue.
    expect(asked).toEqual([
      {
        url: `${forLeaf}/eligibility?discord_id=${discordOf(alice)}`,
        session: "Bearer internal-token",
        version: null,
        body: null,
      },
    ]);
  });

  it("buys one as on the website, charged through Leaf's own purchase route", async () => {
    const cookie = await withDiscord();

    expect(await callWith(cookie, "POST", { type: "aspect" })).toEqual({
      status: 200,
      body: { type: "aspect", position: 2, leaf_paid: 3000, leaf: 2000 },
    });
    expect(await balance()).toBe(2000);
    expect(asked).toEqual([
      {
        url: `${forLeaf}?discord_id=${discordOf(alice)}`,
        session: "Bearer internal-token",
        version: null,
        body: { type: "aspect", pay_with_leaf: true },
      },
    ]);
    // The queue's own refusal, in its words.
    expect(await callWith(cookie, "POST", { type: "aspect" })).toEqual({
      status: 409,
      body: { code: "request_refused", message: "You already have a pending aspect request in the queue." },
    });
  });

  it("is told the requests could not be reached when the backend refuses Leaf's token, and Leaf logs it", async () => {
    const cookie = await withDiscord();
    backend.members = (request) =>
      request.url.includes("/requests")
        ? Response.json({ code: "token_invalid", message: "Invalid token" }, { status: 401 })
        : standing(request);
    const unreachable = { status: 503, body: { code: "requests_unavailable", message: UNREACHABLE } };

    expect(await callWith(cookie, "GET")).toEqual(unreachable);
    expect(await callWith(cookie, "POST", { type: "aspect" })).toEqual(unreachable);
    expect(await balance()).toBe(5000);
    expect(warned("The backend could not be asked about the guild's requests")).toEqual([
      { route: "/internal/leaf/members/requests/eligibility", reason: "unexpected_status", status: 401 },
    ]);
    expect(warned("The backend refused Leaf a request")).toEqual([
      { route: "/internal/leaf/members/requests", reason: "unexpected_status", status: 401, kind: "aspect" },
    ]);
  });

  it("is a guest with no Minecraft account linked, and the backend is never asked", async () => {
    const cookie = await withDiscord(STRANGER);
    const guestsLine = { code: "members_only", message: "For guild members with 7 days in the guild." };

    expect(await callWith(cookie, "GET")).toEqual({ status: 403, body: guestsLine });
    expect(await callWith(cookie, "POST", { type: "aspect" })).toEqual({ status: 403, body: guestsLine });
    expect(backend.calls.filter((path) => path.includes("reward-queue") || path.includes("/requests"))).toEqual([]);
  });
});

/** A refusal from the backend's session gate, in its own words, which are not the queue's. */
const gate = (status: number, code: string, message: string) => () => Response.json({ code, message }, { status });

/** The backend's eligibility answer for a member who may pay. */
function eligibility() {
  return {
    eligible: false,
    in_guild: true,
    in_guild_time_in_days: 30,
    required_days: 7,
    leaf_eligible: true,
    leaf_balance: null,
    prices: { tome: 3000, aspect: 3000 },
  };
}

/** The relay alone, asking through `fetch`, with what it logs written down in `lines`. */
function relay(fetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response>, lines: LogLine[]) {
  const fetched = Layer.succeed(FetchHttpClient.Fetch)(
    Object.assign(fetch, { preconnect: globalThis.fetch.preconnect }),
  );
  const writer = Logger.map(Logger.formatStructured, (line) => void lines.push(line));
  return <A>(use: (requests: ReturnType<typeof guildRequests>) => Effect.Effect<A>) =>
    Effect.gen(function* () {
      return yield* use(
        guildRequests(yield* HttpClient.HttpClient, "https://backend.test", Redacted.make("secret-internal-token")),
      );
    }).pipe(
      Effect.provide(FetchHttpClient.layer.pipe(Layer.provide(fetched))),
      Effect.provide(Logger.layer([writer])),
      Effect.provideService(References.MinimumLogLevel, "All"),
    );
}

describe("the relay", () => {
  const session: Asker = { by: "session", session: Redacted.make("secret-session-token") };
  const forLeaf: Asker = { by: "leaf", minecraft: minecraftId(alice), discord: discordId(discordOf(alice)) };

  it("never writes the member's session or Leaf's token in a log", async () => {
    const lines: LogLine[] = [];
    const ask = relay(() => Promise.reject(new Error("connection reset")), lines);
    const outcomes = await Promise.all(
      [session, forLeaf].map((asker) =>
        Effect.runPromise(ask((r) => Effect.all([r.look(asker), r.make(asker, { type: "aspect" })]))),
      ),
    );
    expect(outcomes).toEqual([
      [{ status: "unavailable" }, { status: "unknown" }],
      [{ status: "unavailable" }, { status: "unknown" }],
    ]);
    expect(lines.length).toBeGreaterThan(0);
    expect(JSON.stringify(lines)).not.toContain("secret-session-token");
    expect(JSON.stringify(lines)).not.toContain("secret-internal-token");
  });

  it("waits longer than the backend waits for Leaf, twice over, before giving up, and logs it as a timeout", async () => {
    const lines: LogLine[] = [];
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const making = yield* Effect.forkChild(relay(unanswered, lines)((r) => r.make(session, { type: "aspect" })));
        yield* TestClock.adjust("20 seconds");
        const after20 = making.pollUnsafe();
        yield* TestClock.adjust("11 seconds");
        return { after20, after31: yield* Fiber.join(making) };
      }).pipe(Effect.provide(TestClock.layer())),
    );
    expect(outcome).toEqual({ after20: undefined, after31: { status: "unknown" } });
    expect(lines.map((line) => line.annotations)).toEqual([
      { route: "/api/reward-queue/requests", reason: "timeout", kind: "aspect" },
    ]);
  });
});
