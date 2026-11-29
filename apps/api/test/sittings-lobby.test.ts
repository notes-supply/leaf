import { afterEach, describe, expect, it } from "bun:test";

import { type PlayerId, playerId, SITTINGS_ROOM } from "@sequoia-leaf/core";
import { decodeSitting } from "@sequoia-leaf/raid/sitting/keep.ts";
import { CHAIRS, CLOCK, type Sitting } from "@sequoia-leaf/raid/sitting/sitting.ts";
import { Schema } from "effect";

import { LivePlayers } from "../src/live/players.ts";
import { Sittings } from "../src/sittings/service.ts";
import { LiveClient } from "./live-client.ts";
import { fakeBackend, sessionOf, steadyDice, testLeaf } from "./support.ts";

/**
 * An open table whose starter is away, and the countdown of one with two or more at it: who is there
 * is whose page hears Leaf (their listener, in the room of the open tables), and Leaf minds the open
 * tables by it on its own (`Sittings.mind`, and the minute's sweep), whether or not anybody's page
 * reads. Against Leaf on a real port, with its live connections, and the hand-set clock.
 */

const alice = playerId("50000000-0000-0000-0000-000000000001");
const bob = playerId("50000000-0000-0000-0000-000000000002");
const carol = playerId("50000000-0000-0000-0000-000000000003");
const ORIGIN = "https://leaf.seqwawa.com";
const TOKENS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token", [carol]: "carol-token" };
const token = (who: PlayerId): string => TOKENS[who] ?? "";
const T0 = Date.UTC(2026, 10, 29, 12);

const clock = { now: T0 };
let services: ReturnType<typeof testLeaf> | null = null;
let server: Awaited<ReturnType<ReturnType<typeof testLeaf>["serve"]>> | null = null;
const pages: LiveClient[] = [];

async function start(): Promise<NonNullable<typeof services>> {
  clock.now = T0;
  const fake = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
    "carol-token": () => Response.json(sessionOf(carol, "Carol", null)),
  });
  const leaf = testLeaf(clock, fake.fetcher, {}, { dice: steadyDice(7) });
  services = leaf;
  server = await leaf.serve();
  return leaf;
}

afterEach(async () => {
  for (const page of pages.splice(0)) page.close();
  await server?.close();
  await services?.dispose();
  server = null;
  services = null;
});

async function call(method: string, path: string, who: PlayerId, body?: unknown): Promise<unknown> {
  const response = await fetch(`${server?.origin ?? ""}${path}`, {
    method,
    headers: { Cookie: `seq_session=${token(who)}`, Origin: ORIGIN, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${response.status} ${path}: ${await response.text()}`);
  return response.json();
}
const Results = Schema.Struct({ results: Schema.Array(Schema.Struct({ id: Schema.String })) });
/** Does commands as a player, and gives back what each was answered. */
async function act(id: string, who: PlayerId, commands: readonly object[]) {
  const answer = await call("POST", `/v1/game/sittings/${id}`, who, { player: who, commands });
  Schema.decodeUnknownSync(Results)(answer);
  return answer;
}
const Listing = Schema.Record(Schema.String, Schema.Unknown);
/** The open tables, as a player's page is answered them. */
const listed = async (who: PlayerId) => Schema.decodeUnknownSync(Listing)(await call("GET", "/v1/game/sittings", who));
async function opened(who: PlayerId): Promise<string> {
  const answer = await call("POST", "/v1/game/sittings", who, { player: who });
  return Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }))(answer).id;
}
const sit = (id: string, who: PlayerId) => act(id, who, [{ id: `sit-${clock.now}`, do: "sit" }]);

/** A player's raid page at a table: its connection into the room of the open tables, which Leaf holds as their listener. */
async function atTable(leaf: NonNullable<typeof services>, who: PlayerId): Promise<LiveClient> {
  const client = await LiveClient.open(server?.origin ?? "", { cookie: token(who), origin: ORIGIN }, SITTINGS_ROOM);
  pages.push(client);
  await client.welcome();
  await heardAs(leaf, who, (away) => away === null);
  return client;
}
/** Waits for Leaf to have a player's listener as `ok` says: open (null), or closed since a moment. */
async function heardAs(leaf: NonNullable<typeof services>, who: PlayerId, ok: (away: number | null) => boolean) {
  for (let n = 0; n < 200; n++) {
    // oxlint-disable-next-line no-await-in-loop -- asked again until Leaf has it
    if (ok(await leaf.run(LivePlayers.useSync((players) => players.awaySince(who))))) return;
    // oxlint-disable-next-line no-await-in-loop -- a moment between asks
    await Bun.sleep(5);
  }
  throw new Error("Leaf never heard the page as it should");
}
/** Closes a page at the clock's moment, and waits for Leaf to have heard it go. */
async function goes(leaf: NonNullable<typeof services>, who: PlayerId, client: LiveClient): Promise<void> {
  const at = clock.now;
  client.close();
  await heardAs(leaf, who, (since) => since === at);
}

async function stored(leaf: NonNullable<typeof services>, id: string): Promise<Sitting> {
  const rows = await leaf.query((sql) => sql`SELECT state FROM raid_sittings WHERE id = ${id}`);
  const [row] = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ state: Schema.String })))(rows);
  const t = row ? decodeSitting(row.state) : null;
  if (!t) throw new Error(`No sitting ${id}`);
  return t;
}
const mind = (leaf: NonNullable<typeof services>) => leaf.run(Sittings.use((sittings) => sittings.mind));
const sweep = (leaf: NonNullable<typeof services>) => leaf.run(Sittings.use((sittings) => sittings.sweep));
const Refused = Schema.Struct({ results: Schema.Array(Schema.Struct({ id: Schema.String, refused: Schema.String })) });
/** What the first command of a batch was refused for. */
const refusalOf = (answer: unknown): string | undefined =>
  Schema.decodeUnknownSync(Refused)(answer).results[0]?.refused;

describe("A starter away from an open table", () => {
  it("hands it on to the next member there after 20 seconds, and everyone at it is told", async () => {
    const leaf = await start();
    const alices = await atTable(leaf, alice);
    const bobs = await atTable(leaf, bob);
    const id = await opened(alice);
    clock.now += 1000;
    await sit(id, bob);
    clock.now += 1000;
    await goes(leaf, alice, alices);
    clock.now += CLOCK.away - 1;
    expect(await mind(leaf)).toBe(0);
    expect((await stored(leaf, id)).by).toBe(alice);
    clock.now += 1;
    const nudges = bobs.texts.filter((m) => m.t === "sitting").length;
    expect(await mind(leaf)).toBe(1);
    const handed = await stored(leaf, id);
    expect(handed.by).toBe(bob);
    // Alice keeps her seat; Bob, told, may start it now.
    expect(handed.stage.at === "open" && handed.stage.sat.map((m) => m.id)).toEqual([alice, bob]);
    await bobs.next("sitting", () => bobs.texts.filter((m) => m.t === "sitting").length > nudges);
    expect(await listed(carol)).toMatchObject({
      open: [{ id, by: { id: bob, name: "Bob" }, sat: 2 }],
    });
    expect(refusalOf(await act(id, alice, [{ id: "a-start", do: "start" }]))).toBe("not_opener");
    await act(id, bob, [{ id: "b-start", do: "start" }]);
    expect((await stored(leaf, id)).stage.at).toBe("carousel");
  });

  it("is an ordinary seat when they come back: the table stays with whoever has it", async () => {
    const leaf = await start();
    const alices = await atTable(leaf, alice);
    await atTable(leaf, bob);
    const id = await opened(alice);
    await sit(id, bob);
    await goes(leaf, alice, alices);
    clock.now += CLOCK.away;
    await mind(leaf);
    expect((await stored(leaf, id)).by).toBe(bob);
    // Back: nothing moves, and Alice may not start it.
    await atTable(leaf, alice);
    // Well past the away time, and still within the countdown, which Bob's sitting down began.
    clock.now += CLOCK.away;
    expect(clock.now).toBeLessThan(T0 + CLOCK.countdown);
    expect(await mind(leaf)).toBe(0);
    expect((await stored(leaf, id)).by).toBe(bob);
    expect(refusalOf(await act(id, alice, [{ id: "a-start", do: "start" }]))).toBe("not_opener");
  });

  it("alone, closes the table after 5 minutes away, freeing their seat", async () => {
    const leaf = await start();
    const alices = await atTable(leaf, alice);
    const id = await opened(alice);
    clock.now += 1000;
    const went = clock.now;
    await goes(leaf, alice, alices);
    clock.now = went + CLOCK.alone - 1;
    await sweep(leaf);
    expect((await stored(leaf, id)).stage.at).toBe("open");
    clock.now = went + CLOCK.alone;
    await sweep(leaf);
    expect((await stored(leaf, id)).stage).toEqual({ at: "over", ended: went + CLOCK.alone });
    expect(await leaf.query((sql) => sql`SELECT player_id FROM raid_sitting_seats`)).toEqual([]);
  });

  it("there and alone, never starts or closes it: they may be waiting for friends", async () => {
    const leaf = await start();
    await atTable(leaf, alice);
    const id = await opened(alice);
    clock.now = T0 + CLOCK.open - 1;
    await sweep(leaf);
    expect((await stored(leaf, id)).stage.at).toBe("open");
    expect(await listed(bob)).toMatchObject({ open: [{ id, starts: null }] });
  });
});

describe("The countdown", () => {
  it("starts when the second member sits, never moves, and starts the table with regulars at 60 seconds", async () => {
    const leaf = await start();
    // Nobody's page is open: the sweep alone starts it.
    const id = await opened(alice);
    clock.now += 4000;
    const second = clock.now;
    await sit(id, bob);
    clock.now += 10_000;
    await sit(id, carol);
    const starts = new Date(second + CLOCK.countdown).toISOString();
    expect(await listed(carol)).toMatchObject({
      open: [{ id, sat: 3, starts, closes: starts }],
    });
    clock.now = second + CLOCK.countdown - 1;
    await sweep(leaf);
    expect((await stored(leaf, id)).stage.at).toBe("open");
    clock.now = second + CLOCK.countdown;
    await sweep(leaf);
    const started = await stored(leaf, id);
    expect(started.stage.at).toBe("carousel");
    expect(started.seats).toHaveLength(CHAIRS);
    expect(started.seats.map((seat) => (seat.who.is === "member" ? seat.who.id : seat.who.is))).toEqual([
      alice,
      bob,
      carol,
      ...Array.from({ length: CHAIRS - 3 }, () => "regular"),
    ]);
  });
});
