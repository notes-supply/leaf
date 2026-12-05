import { afterEach, describe, expect, it } from "bun:test";

import {
  CELL_UNITS,
  COUNTRY_ROOM,
  encodeCountryMove,
  encodeMove,
  Flag,
  type Going,
  livePath,
  type Mode,
  playerId,
  TILE_UNITS,
} from "@sequoia-leaf/core";
import { type Duration, Schema } from "effect";

import { CountryRoom } from "../src/live/country.ts";
import { Live, TICK } from "../src/live/live.ts";
import { LiveClient } from "./live-client.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const ORIGIN = "https://leaf.seqwawa.com";
const T0 = Date.UTC(2026, 11, 5, 12);
const clock = { now: T0 };

let services: ReturnType<typeof testLeaf> | null = null;
let server: Awaited<ReturnType<ReturnType<typeof testLeaf>["serve"]>> | null = null;
const open: LiveClient[] = [];

/** Leaf on a free port, on its test clock, with the country open or shut. */
async function start(countryOpen: boolean): Promise<string> {
  const fake = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", null)),
  });
  services = testLeaf(clock, fake.fetcher, { countryOpen }, { testClock: true });
  server = await services.serve();
  return server.origin;
}

afterEach(async () => {
  for (const c of open.splice(0)) c.close();
  await server?.close();
  await services?.dispose();
  server = null;
  services = null;
});

const page = (who: "alice" | "bob") => ({ cookie: `${who}-token`, origin: ORIGIN });
async function connect(who: "alice" | "bob", room: string): Promise<LiveClient> {
  const client = await LiveClient.open(server?.origin ?? "", page(who), room);
  open.push(client);
  return client;
}

const census = () => services?.run(Live.use((live) => live.census));
const pass = (duration: Duration.Input) => services?.adjust(duration) ?? Promise.resolve();
const settled = (...clients: LiveClient[]) => Promise.all(clients.map((client) => client.settled()));
const codeOf = async (response: Response) =>
  Schema.decodeUnknownSync(Schema.Struct({ code: Schema.String }))(await response.json()).code;

/** A place in cell (`cx`, `cy`), `dx` tiles in from its west edge and halfway down. */
const place = (cx: number, cy: number, dx = 64) => ({
  x: cx * CELL_UNITS + dx * TILE_UNITS,
  y: cy * CELL_UNITS + 64 * TILE_UNITS,
});
const going = (at: { x: number; y: number }, mode: Mode = "foot"): Going => ({
  ...at,
  vx: 2048,
  vy: 0,
  facing: 2,
  pose: 1,
  flags: Flag.Moving,
  jump: 0,
  mode,
});
const seqs = new Map<LiveClient, number>();
/** The player's move in the country, as their game sends it. */
const move = (c: LiveClient, at: { x: number; y: number }, mode: Mode = "foot") => {
  const seq = (seqs.get(c) ?? 0) + 1;
  seqs.set(c, seq);
  c.sendRaw(encodeCountryMove(seq, going(at, mode)));
  return seq;
};

/**
 * Where a player's visits say they were, once there is any: Live writes them on a fiber of its own,
 * which nothing answers for, so they are looked for again each turn of the event loop.
 */
async function visitsOf(player: string, turns = 10_000): Promise<readonly { place: string }[]> {
  const rows =
    (await services?.query<{ place: string }>((sql) => sql`SELECT place FROM visits WHERE player_id = ${player}`)) ??
    [];
  if (rows.length > 0 || turns === 0) return rows;
  await new Promise((resolve) => setImmediate(resolve));
  return visitsOf(player, turns - 1);
}

describe("the country while it is shut", () => {
  it("is no room: opening it is refused before the upgrade, and joining it leaves the player where they were", async () => {
    const origin = await start(false);
    const asked = await fetch(`${origin}${livePath(COUNTRY_ROOM)}`, {
      headers: { Authorization: "Bearer alice-token" },
    });
    expect(asked.status).toBe(400);
    expect(await codeOf(asked)).toBe("unknown_room");

    const a = await connect("alice", "town");
    await a.welcome();
    const b = await connect("bob", "town");
    await b.welcome();
    a.send({ t: "join", room: COUNTRY_ROOM });
    expect(await a.next("error")).toEqual({ t: "error", code: "unknown_room" });
    await settled(a, b);
    expect(b.texts.some((m) => m.t === "left")).toBe(false);
    expect((await census())?.rooms).toEqual({ "town/1": 2 });
  });
});

describe("the country while it is open", () => {
  it("is opened as any room is, and refused only as any other is", async () => {
    const origin = await start(true);
    const asked = await fetch(`${origin}${livePath(COUNTRY_ROOM)}`, {
      headers: { Authorization: "Bearer alice-token" },
    });
    expect(await codeOf(asked)).toBe("not_websocket");
  });

  it("carries moves, meetings, motion, acts and partings there and back, to those who hear alone", async () => {
    await start(true);
    const a = await connect("alice", COUNTRY_ROOM);
    const welcome = await a.welcome();
    expect(welcome).toMatchObject({ room: COUNTRY_ROOM, roster: [{ name: "Alice" }] });
    move(a, place(100, 100));
    const b = await connect("bob", COUNTRY_ROOM);
    expect((await b.welcome()).roster.map((m) => m.name)).toEqual(["Bob"]);
    await settled(a, b);
    // Nobody has heard of Bob until he says where he is.
    expect(a.country).toEqual([]);

    move(b, place(101, 100), "trap");
    const met = await a.heard("met");
    expect(met.people.map((p) => p.name)).toEqual(["Bob"]);
    expect((await a.frame()).entries).toEqual([
      expect.objectContaining({ id: met.people[0]?.id, ...place(101, 100), mode: "trap", vx: 2048 }),
    ]);
    expect((await b.heard("met")).people.map((p) => p.name)).toEqual(["Alice"]);
    expect((await b.frame()).entries[0]).toMatchObject({ ...place(100, 100), mode: "foot" });

    // Alice walks on; at the next tick Bob hears it.
    const seq = move(a, place(100, 100, 66));
    await settled(a);
    await pass(TICK);
    expect((await b.frame((f) => f.tick > 0)).entries.find((e) => e.seq === seq)).toMatchObject(place(100, 100, 66));

    // A move of another room's is not read here.
    a.sendRaw(encodeMove(99, { x: 1, y: 1, vx: 0, vy: 0, facing: 0, pose: 0, flags: 0, jump: 0 }));
    a.send({ t: "act", kind: "emote", arg: "wave" });
    expect(await b.next("act")).toMatchObject({ kind: "emote", arg: "wave" });
    await pass(TICK);
    await settled(a, b);
    expect(b.frames.flatMap((f) => f.entries).some((e) => e.x === 1)).toBe(false);

    // Bob drives off, out of hearing: each parts from the other.
    move(b, place(110, 100), "trap");
    expect((await a.heard("parted")).ids).toEqual([met.people[0]?.id ?? -1]);
    expect((await b.heard("parted")).ids).toEqual([welcome.you]);
    expect((await census())?.rooms).toEqual({ country: 2 });
  });

  it("tells marks to whoever hears them", async () => {
    await start(true);
    const a = await connect("alice", COUNTRY_ROOM);
    await a.welcome();
    move(a, place(100, 100));
    await settled(a);
    await services?.run(
      CountryRoom.useSync((room) => room.mark("site:7", place(101, 101).x, place(101, 101).y, { plots: 3 })),
    );
    expect(await a.heard("marks")).toEqual({
      t: "marks",
      put: [{ key: "site:7", ...place(101, 101), body: { plots: 3 } }],
      gone: [],
    });
  });

  it("writes where a player is as the country, as the town's room does", async () => {
    await start(true);
    const a = await connect("alice", COUNTRY_ROOM);
    await a.welcome();
    expect((await visitsOf(alice)).map((r) => r.place)).toEqual(["country"]);
  });
});
