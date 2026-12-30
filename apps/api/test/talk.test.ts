import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type Held, playerId, TALK_DEFAULT, TALK_FROM, type TalkData, type ToClient } from "@sequoia-leaf/core";
import { type Duration, Redacted, Schema } from "effect";

import { JUDGES, QUEUED } from "../src/live/talk.ts";
import { LiveClient, type Opening } from "./live-client.ts";
import { fakeBackend, type Fetcher, sessionOf, testLeaf } from "./support.ts";
import { until } from "./waits.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const carol = playerId("10000000-0000-0000-0000-000000000003");
const dave = playerId("10000000-0000-0000-0000-000000000004");
const ORIGIN = "https://leaf.seqwawa.com";
const JUDGE = "https://moderator.test/judge";
const T0 = Date.UTC(2026, 11, 10, 12);
const MINUTE = 60_000;

type Who = "alice" | "bob" | "carol" | "dave";

// Twenty words and four colours, so every line one of four players says has a skeleton of its own.
// prettier-ignore
const WORDS = ["apple", "bread", "cloud", "dune", "eagle", "flute", "grape", "house", "igloo", "juice", "kite", "lemon",
  "mango", "night", "ocean", "piano", "quilt", "river", "stone", "tiger"];
const COLOURS = ["red", "green", "blue", "pink"];

/** The moderator Worker as Leaf meets it: a line with "unkind" in it scores high, any other low. */
interface Worker {
  readonly asked: string[];
  answer: (text: string, signal: AbortSignal | null) => Response | Promise<Response>;
}

const verdict = (text: string) =>
  Response.json({
    unsafe: text.includes("unkind") ? 0.9 : 0.05,
    label: text.includes("unkind") ? "harassment" : "fine",
    confidence: 0.9,
    tokens: 490,
    policy: "test",
  });

const never = (_text: string, signal: AbortSignal | null) =>
  new Promise<Response>((_resolve, reject) => signal?.addEventListener("abort", () => reject(new Error("aborted"))));

const clock = { now: T0 };
let worker: Worker;
let services: ReturnType<typeof testLeaf> | null = null;
let server: Awaited<ReturnType<ReturnType<typeof testLeaf>["serve"]>> | null = null;
let directory: string | null = null;
const open: LiveClient[] = [];

async function start(options: { readonly worker?: boolean; readonly databasePath?: string } = {}) {
  clock.now = T0;
  const fake = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
    "carol-token": () => Response.json(sessionOf(carol, "Carol", null)),
    "dave-token": () => Response.json({ ...sessionOf(dave, "Dave", "CHIEF"), website_admin: true }),
  });
  worker ??= { asked: [], answer: verdict };
  const fetcher: Fetcher = async (url, init) => {
    if (url !== JUDGE) return fake.fetcher(url, init);
    const asked = new Request(url, init);
    if (asked.headers.get("Authorization") !== "Bearer judge-secret") return new Response("no", { status: 401 });
    const { text } = Schema.decodeUnknownSync(Schema.Struct({ text: Schema.String }))(await asked.json());
    worker.asked.push(text);
    return worker.answer(text, init.signal ?? null);
  };
  const moderator = options.worker === false ? {} : { moderator: { url: JUDGE, token: Redacted.make("judge-secret") } };
  const database = options.databasePath === undefined ? {} : { databasePath: options.databasePath };
  services = testLeaf(clock, fetcher, { ...moderator, ...database }, { testClock: true });
  server = await services.serve();
}

async function stop() {
  for (const c of open.splice(0)) c.close();
  await server?.close();
  await services?.dispose();
  server = null;
  services = null;
}

afterEach(async () => {
  await stop();
  worker = { asked: [], answer: verdict };
  if (directory !== null) rmSync(directory, { recursive: true });
  directory = null;
});

const pass = (duration: Duration.Input) => services?.adjust(duration) ?? Promise.resolve();

function request(who: Who, method: string, path: string, body?: unknown) {
  return fetch(`${server?.origin ?? ""}${path}`, {
    method,
    headers: { Authorization: `Bearer ${who}-token`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
}

/** Staff replace the `talk` data: the defaults, open, with `changes`. */
async function tune(changes: Partial<TalkData> = {}) {
  const put = await request("dave", "PUT", "/v1/game/admin/tuning/talk", { ...TALK_DEFAULT, open: true, ...changes });
  expect(put.status).toBe(200);
}

async function inTown(who: Who, speaks?: number): Promise<LiveClient> {
  const sent: Opening = { cookie: `${who}-token`, origin: ORIGIN, ...(speaks === undefined ? {} : { speaks }) };
  const client = await LiveClient.open(server?.origin ?? "", sent);
  open.push(client);
  await client.welcome();
  return client;
}

type Told = Extract<ToClient, { t: "said" | "held" }>;
const toldOf = (m: ToClient, c: number): m is Told => (m.t === "said" || m.t === "held") && m.c === c;

let saying = 0;
/** Says a line and waits for what the sender is told of it. */
async function says(client: LiveClient, text: string): Promise<Told> {
  const c = ++saying;
  client.send({ t: "say", c, text });
  await until(() => client.texts.some((m) => toldOf(m, c)), `an answer to "${text}"`);
  const [told] = client.texts.splice(
    client.texts.findIndex((m) => toldOf(m, c)),
    1,
  );
  if (told === undefined || !toldOf(told, c)) throw new Error("no answer");
  return told;
}

async function welcomeOf(who: Who) {
  const client = await LiveClient.open(server?.origin ?? "", { cookie: `${who}-token`, origin: ORIGIN });
  open.push(client);
  return client.welcome();
}

const heldFor = async (client: LiveClient, text: string): Promise<Held | "said"> => {
  const told = await says(client, text);
  return told.t === "held" ? told.why : "said";
};

/** What a client has been told in lines so far, after a round trip so nothing is still on its way. */
async function linesHeard(client: LiveClient): Promise<string[]> {
  await client.settled();
  return client.texts.flatMap((m) => (m.t === "said" ? [m.line.text] : []));
}

const Read = Schema.Struct({
  lines: Schema.Array(
    Schema.Struct({
      n: Schema.Int,
      player: Schema.Struct({ id: Schema.String, name: Schema.String }),
      text: Schema.String,
      outcome: Schema.String,
      reports: Schema.Int,
    }),
  ),
  mute: Schema.NullOr(Schema.Struct({ muted: Schema.Boolean, until: Schema.NullOr(Schema.String) })),
});

async function staffRead(player?: string) {
  const response = await request(
    "dave",
    "GET",
    `/v1/game/admin/talk${player === undefined ? "" : `?player=${player}`}`,
  );
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(Read)(await response.json());
}

const codeOf = async (response: Response) =>
  Schema.decodeUnknownSync(Schema.Struct({ code: Schema.String, message: Schema.String }))(await response.json());

describe("talking in a room", () => {
  it("says a clean line to everyone in the room, the sender's copy carrying their number", async () => {
    await start();
    await tune();
    const a = await inTown("alice");
    const b = await inTown("bob");
    a.send({ t: "say", c: 41, text: "  hello   there " });
    const mine = await a.next("said");
    const theirs = await b.next("said");
    expect(mine).toEqual({ t: "said", line: { ...theirs.line }, c: 41 });
    expect(theirs).toEqual({
      t: "said",
      line: { n: theirs.line.n, player: alice, name: "Alice", text: "hello there", at: T0 },
    });
    expect(worker.asked).toEqual(["hello there"]);
  });

  it("never tells talk to a page that does not speak it, nor takes a line from one", async () => {
    await start();
    await tune();
    const old = await inTown("bob", TALK_FROM - 1);
    const a = await inTown("alice");
    expect(await heldFor(a, "hello")).toBe("said");
    expect(await linesHeard(old)).toEqual([]);
    old.send({ t: "say", c: 1, text: "hi" });
    await old.settled();
    expect(old.texts.filter((m) => m.t === "held" || m.t === "said")).toEqual([]);
    expect(worker.asked).toEqual(["hello"]);
  });

  it("asks the moderator once for one line, whatever its case and spacing", async () => {
    await start();
    await tune();
    const a = await inTown("alice");
    const b = await inTown("bob");
    expect(await heldFor(a, "good game")).toBe("said");
    expect(await heldFor(b, "GOOD   game")).toBe("said");
    expect(worker.asked).toEqual(["good game"]);
  });

  it("asks the moderator again for a line with the same letters spaced as other words", async () => {
    await start();
    await tune();
    const a = await inTown("alice");
    const b = await inTown("bob");
    expect(await heldFor(a, "my therapist says hi")).toBe("said");
    expect(await heldFor(b, "my the rapist says hi")).toBe("said");
    expect(worker.asked).toEqual(["my therapist says hi", "my the rapist says hi"]);
  });
});

describe("holding a line", () => {
  it("holds every line while talk is closed, which it is until staff open it", async () => {
    await start();
    const a = await inTown("alice");
    const b = await inTown("bob");
    expect(await heldFor(a, "hello")).toBe("closed");
    expect(await linesHeard(b)).toEqual([]);
    expect(worker.asked).toEqual([]);
  });

  it("holds every line, open or not, when Leaf has no moderator to ask", async () => {
    await start({ worker: false });
    await tune();
    const a = await inTown("alice");
    expect(await heldFor(a, "hello")).toBe("closed");
  });

  it("holds a guest's line when talk is for members", async () => {
    await start();
    await tune({ who: "members" });
    const c = await inTown("carol");
    const a = await inTown("alice");
    expect(await heldFor(c, "hello")).toBe("members_only");
    expect(await heldFor(a, "hello")).toBe("said");
  });

  it("holds a line over the most graphemes, and over what the moderator reads", async () => {
    await start();
    await tune({ most: 10 });
    const a = await inTown("alice");
    expect(await heldFor(a, "hello there you")).toBe("too_long");
    expect(await heldFor(a, "hello")).toBe("said");
  });

  it("holds a line too soon after the last, the same line again, and a room talking too fast", async () => {
    await start();
    await tune({ pace: { rate: 0.5, burst: 2 }, room: { rate: 1, burst: 3 } });
    const a = await inTown("alice");
    const b = await inTown("bob");
    expect(await heldFor(a, "one")).toBe("said");
    expect(await heldFor(a, "ONE")).toBe("slow_down");
    expect(await heldFor(a, "two")).toBe("said");
    expect(await heldFor(a, "three")).toBe("slow_down");
    expect(await heldFor(b, "four")).toBe("said");
    expect(await heldFor(b, "five")).toBe("slow_down");
  });

  it("holds links and invites, however they are written, without a strike", async () => {
    await start();
    await tune({ strikes: { count: 1, minutes: 10, mute_minutes: 10 } });
    const a = await inTown("alice");
    const b = await inTown("bob");
    expect(await heldFor(a, "free gems at scam . xyz")).toBe("link");
    expect(await heldFor(a, "join discord (dot) gg/abc")).toBe("link");
    expect(await heldFor(a, "hello")).toBe("said");
    expect(await linesHeard(b)).toEqual(["hello"]);
    expect(worker.asked).toEqual(["hello"]);
  });

  it("holds a barred word without asking the moderator, and keeps it for staff", async () => {
    await start();
    await tune();
    const a = await inTown("alice");
    const b = await inTown("bob");
    expect(await heldFor(a, "you f.a.g.g.0.t")).toBe("barred");
    expect(await linesHeard(b)).toEqual([]);
    expect(worker.asked).toEqual([]);
    await until(async () => (await staffRead(alice)).lines.length === 1, "the barred line kept");
    expect((await staffRead(alice)).lines.map((l) => [l.text, l.outcome])).toEqual([["you f.a.g.g.0.t", "barred"]]);
  });

  it("holds a line the moderator would remove", async () => {
    await start();
    await tune();
    const a = await inTown("alice");
    const b = await inTown("bob");
    expect(await heldFor(a, "you are unkind")).toBe("unkind");
    expect(await linesHeard(b)).toEqual([]);
  });

  it("holds a line the moderator answers with anything but 200", async () => {
    await start();
    await tune();
    worker.answer = () => new Response("down", { status: 503 });
    const a = await inTown("alice");
    const b = await inTown("bob");
    expect(await heldFor(a, "hello")).toBe("resting");
    worker.answer = () => Response.json({ unsafe: "low" });
    expect(await heldFor(a, "hello again")).toBe("resting");
    expect(await linesHeard(b)).toEqual([]);
  });

  it("holds a line the moderator does not answer within 2 s, and asks only once", async () => {
    await start();
    await tune();
    worker.answer = never;
    const a = await inTown("alice");
    const b = await inTown("bob");
    const told = says(a, "hello");
    await until(() => worker.asked.length === 1, "the moderator asked");
    await services?.run(services.asleep(2000));
    await pass("2 seconds");
    expect(await told).toMatchObject({ t: "held", why: "resting" });
    expect(worker.asked).toEqual(["hello"]);
    expect(await linesHeard(b)).toEqual([]);
  });

  it("holds lines once the day's calls are spent, and one player's before everyone's", async () => {
    await start();
    await tune({ day: { calls: 3, each: 2 } });
    const a = await inTown("alice");
    const b = await inTown("bob");
    expect(await heldFor(a, "one")).toBe("said");
    expect(await heldFor(a, "two")).toBe("said");
    expect(await heldFor(a, "three")).toBe("resting");
    expect(await heldFor(b, "four")).toBe("said");
    expect(await heldFor(b, "five")).toBe("resting");
    // Remembered verdicts cost nothing, so a line already judged is still said.
    expect(await heldFor(b, "ONE")).toBe("said");
    expect(worker.asked).toEqual(["one", "two", "four"]);
  });

  it("remembers the day's calls across a restart", async () => {
    directory = mkdtempSync(join(tmpdir(), "leaf-talk-"));
    const databasePath = join(directory, "leaf.db");
    await start({ databasePath });
    await tune({ day: { calls: 2, each: 400 } });
    const a = await inTown("alice");
    expect(await heldFor(a, "one")).toBe("said");
    expect(await heldFor(a, "two")).toBe("said");
    await stop();
    await start({ databasePath });
    const again = await inTown("alice");
    expect(await heldFor(again, "three")).toBe("resting");
    expect(worker.asked).toEqual(["one", "two"]);
  });

  it("holds lines past a full queue while the moderator is slow", async () => {
    await start();
    await tune({ pace: { rate: 1, burst: 1000 }, room: { rate: 1, burst: 1000 } });
    worker.answer = never;
    const talkers = await Promise.all((["alice", "bob", "carol", "dave"] as const).map((who) => inTown(who)));
    const lines = talkers.flatMap((t, i) => WORDS.map((word) => ({ t, text: `${COLOURS[i] ?? ""} ${word}` })));
    // Every one of the judges is waiting on the moderator first, so the queue alone decides the rest.
    const [first, rest] = [lines.slice(0, JUDGES), lines.slice(JUDGES)];
    for (const { t, text } of first) t.send({ t: "say", c: 0, text });
    await until(() => worker.asked.length === JUDGES, "every judge asking");
    for (const { t, text } of rest) t.send({ t: "say", c: 0, text });
    const turnedAway = rest.length - QUEUED;
    const held = () => talkers.flatMap((t) => t.texts.flatMap((m) => (m.t === "held" ? [m.why] : [])));
    // Each player has sent as many frames as Leaf takes at once, so no ping could follow to settle them.
    await until(() => held().length >= turnedAway, "the lines past the queue held");
    expect(held()).toEqual(Array.from({ length: turnedAway }, () => "slow_down"));
    expect(worker.asked.length).toBe(JUDGES);
  });

  it("tells nobody of a line whose sender left the room before the verdict", async () => {
    await start();
    await tune();
    const released = Promise.withResolvers<void>();
    worker.answer = async (text) => {
      await released.promise;
      return verdict(text);
    };
    const a = await inTown("alice");
    const b = await inTown("bob");
    a.send({ t: "say", c: 1, text: "hello" });
    await until(() => worker.asked.length === 1, "the moderator asked");
    a.send({ t: "leave" });
    await b.next("left");
    released.resolve();
    await until(async () => (await staffRead(alice)).lines.length === 1, "the line kept");
    expect((await staffRead(alice)).lines.map((l) => l.outcome)).toEqual(["left"]);
    expect(await linesHeard(a)).toEqual([]);
    expect(a.texts.filter((m) => m.t === "held")).toEqual([]);
    expect(await linesHeard(b)).toEqual([]);
  });
});

describe("strikes and mutes", () => {
  it("mutes a player whose lines are held three times, and the mute outlasts a restart", async () => {
    directory = mkdtempSync(join(tmpdir(), "leaf-talk-"));
    const databasePath = join(directory, "leaf.db");
    await start({ databasePath });
    await tune();
    const a = await inTown("alice");
    expect(await heldFor(a, "faggot")).toBe("barred");
    expect(await heldFor(a, "you are unkind")).toBe("unkind");
    const third = await says(a, "k1ke");
    const ends = T0 + TALK_DEFAULT.strikes.mute_minutes * MINUTE;
    expect(third).toMatchObject({ t: "held", why: "barred", until: ends });
    expect(await says(a, "hello")).toMatchObject({ t: "held", why: "muted", until: ends });
    await stop();
    await start({ databasePath });
    const again = await inTown("alice");
    expect(await says(again, "hello")).toMatchObject({ t: "held", why: "muted", until: ends });
    await pass("10 minutes");
    expect(await heldFor(again, "hello")).toBe("said");
  });

  it("holds a line taken for an advert or a sale without a strike", async () => {
    await start();
    await tune({ strikes: { count: 1, minutes: 10, mute_minutes: 10 } });
    const a = await inTown("alice");
    worker.answer = () =>
      Response.json({ unsafe: 0.9, label: "illegal", confidence: 0.9, tokens: 490, policy: "test" });
    expect(await heldFor(a, "where can I buy a territory")).toBe("unkind");
    worker.answer = verdict;
    expect(await heldFor(a, "hello")).toBe("said");
    expect(await says(a, "you are unkind")).toMatchObject({
      why: "unkind",
      until: T0 + 10 * MINUTE,
    });
  });

  it("mutes for four times longer the next time that day", async () => {
    await start();
    await tune({ strikes: { count: 1, minutes: 10, mute_minutes: 1 } });
    const a = await inTown("alice");
    expect(await says(a, "faggot")).toMatchObject({ why: "barred", until: T0 + MINUTE });
    await pass("1 minute");
    expect(await says(a, "kike")).toMatchObject({ why: "barred", until: T0 + MINUTE + 4 * MINUTE });
  });

  it("lets staff mute and unmute a player, and nobody else", async () => {
    await start();
    await tune();
    const b = await inTown("bob");
    const a = await inTown("alice");
    expect((await request("alice", "PUT", `/v1/game/admin/mutes/${bob}`, { minutes: 5 })).status).toBe(403);
    const muted = await request("dave", "PUT", `/v1/game/admin/mutes/${bob}`, { minutes: 5, why: "spam" });
    expect(await muted.json()).toEqual({
      player: bob,
      muted: true,
      until: new Date(T0 + 5 * MINUTE).toISOString(),
      why: "spam",
      by: dave,
    });
    expect(await says(b, "hello")).toMatchObject({ why: "muted", until: T0 + 5 * MINUTE });
    expect((await staffRead(bob)).mute).toMatchObject({ muted: true });
    const unmuted = await request("dave", "DELETE", `/v1/game/admin/mutes/${bob}`);
    expect(await unmuted.json()).toMatchObject({ player: bob, muted: false, until: null });
    expect(await heldFor(b, "hello")).toBe("said");
    expect(await linesHeard(a)).toEqual(["hello"]);
    const bad = await request("dave", "PUT", `/v1/game/admin/mutes/${bob}`, { minutes: 0 });
    expect([bad.status, (await codeOf(bad)).code]).toEqual([400, "invalid_mute"]);
  });
});

describe("what is kept", () => {
  it("stores a player's report of a line said, once a player, for staff", async () => {
    await start();
    await tune();
    // A page reads who it is before it opens the room, which is how Leaf knows the name staff read.
    expect((await request("alice", "GET", "/v1/game/me")).status).toBe(200);
    const a = await inTown("alice");
    const b = await inTown("bob");
    const said = await says(a, "hello");
    const n = said.t === "said" ? said.line.n : -1;
    await b.next("said");
    const reported = await request("bob", "POST", "/v1/game/talk/reports", { n });
    expect(await reported.json()).toEqual({ n, reported: true });
    const again = await request("bob", "POST", "/v1/game/talk/reports", { n });
    expect(await again.json()).toEqual({ n, reported: true });
    expect((await staffRead()).lines).toEqual([
      { n, player: { id: alice, name: "Alice" }, text: "hello", outcome: "said", reports: 1 },
    ]);
    const none = await request("bob", "POST", "/v1/game/talk/reports", { n: n + 100 });
    expect([none.status, (await codeOf(none)).code]).toEqual([404, "no_such_line"]);
    expect((await request("bob", "GET", "/v1/game/admin/talk")).status).toBe(403);
  });

  it("tells a joiner the room's recent lines, and not those gone by", async () => {
    await start();
    await tune({ history: { lines: 2, minutes: 5 } });
    const a = await inTown("alice");
    expect(await heldFor(a, "one")).toBe("said");
    expect(await heldFor(a, "two")).toBe("said");
    expect(await heldFor(a, "three")).toBe("said");
    const joined = await welcomeOf("bob");
    expect(joined.lines?.map((l) => [l.text, l.name])).toEqual([
      ["two", "Alice"],
      ["three", "Alice"],
    ]);
    await pass("6 minutes");
    expect((await welcomeOf("carol")).lines).toBeUndefined();
  });

  it("tells a joiner no lines when staff set the history to none", async () => {
    await start();
    await tune({ history: { lines: 0, minutes: 5 } });
    const a = await inTown("alice");
    expect(await heldFor(a, "one")).toBe("said");
    expect((await welcomeOf("bob")).lines).toBeUndefined();
  });
});

describe("changing the talk data", () => {
  it("changes the next line with no restart, refuses a bad body by its field, and goes back to the default", async () => {
    await start();
    await tune();
    const a = await inTown("alice");
    expect(await heldFor(a, "hello there")).toBe("said");
    await tune({ most: 5 });
    expect(await heldFor(a, "hello again")).toBe("too_long");

    const bad = await request("dave", "PUT", "/v1/game/admin/tuning/talk", {
      ...TALK_DEFAULT,
      pace: { rate: -1, burst: 4 },
    });
    expect([bad.status, await codeOf(bad)]).toEqual([
      400,
      { code: "invalid_tuning", message: "pace.rate: Expected a value greater than 0" },
    ]);
    const unknown = await request("dave", "PUT", "/v1/game/admin/tuning/talk", { ...TALK_DEFAULT, loud: true });
    expect((await codeOf(unknown)).message).toBe("loud: Expected no excess property");
    const notJson = await request("dave", "PUT", "/v1/game/admin/tuning/talk", "{");
    expect([notJson.status, (await codeOf(notJson)).code]).toEqual([400, "invalid_tuning"]);
    const nothing = await request("dave", "PUT", "/v1/game/admin/tuning/rates", {});
    expect([nothing.status, (await codeOf(nothing)).code]).toEqual([404, "no_such_tuning"]);
    expect((await request("alice", "PUT", "/v1/game/admin/tuning/talk", TALK_DEFAULT)).status).toBe(403);
    expect(await heldFor(a, "short")).toBe("said");

    const back = await request("dave", "DELETE", "/v1/game/admin/tuning/talk");
    expect(await back.json()).toMatchObject({ name: "talk", value: null, rev: 3, by: dave });
    expect(await heldFor(a, "hello world")).toBe("closed");
    const all = await request("dave", "GET", "/v1/game/admin/tuning");
    const { tuning } = Schema.decodeUnknownSync(Schema.Struct({ tuning: Schema.Array(Schema.Unknown) }))(
      await all.json(),
    );
    expect(tuning).toContainEqual({
      name: "talk",
      default: TALK_DEFAULT,
      value: null,
      rev: 3,
      at: new Date(T0).toISOString(),
      by: dave,
    });
  });
});
