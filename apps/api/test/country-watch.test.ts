/**
 * A watch through Live (`src/live/watch.ts`, `docs/COUNTRY.md` 8 and 11): a player in the country's
 * room told what a visit's room is told (the batches Leaf keeps of that yard) without being in it,
 * counted in it or seen by it, while they stay in the country and hear who is near; a watch changed
 * and ended by one message; a player who leaves the country loses it; and a visit's room, and a
 * page that never watches, as before.
 */
import { afterEach, describe, expect, it } from "bun:test";

import {
  CELL_UNITS,
  COUNTRY_ROOM,
  encodeCountryMove,
  Flag,
  LIVE_OLDEST,
  LIVE_VERSION,
  playerId,
  TILE_UNITS,
  visitRoom,
} from "@sequoia-leaf/core";

import { Live } from "../src/live/live.ts";
import { LiveClient } from "./live-client.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const ORIGIN = "https://leaf.seqwawa.com";
const clock = { now: Date.UTC(2026, 10, 25, 12) };

const run: { leaf: ReturnType<typeof testLeaf> | null; origin: string; close: () => Promise<void> } = {
  leaf: null,
  origin: "",
  close: () => Promise.resolve(),
};
const open: LiveClient[] = [];
afterEach(async () => {
  for (const c of open.splice(0)) c.close();
  await run.close();
  await run.leaf?.dispose();
  run.leaf = null;
});

/** Leaf on a free port with the country open, for alice and bob. */
async function start(): Promise<void> {
  const fake = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "CAPTAIN")),
  });
  run.leaf = testLeaf(clock, fake.fetcher, { countryOpen: true });
  const server = await run.leaf.serve();
  run.origin = server.origin;
  run.close = () => server.close();
}

async function connect(who: "alice" | "bob", room: string): Promise<LiveClient> {
  const client = await LiveClient.open(run.origin, { cookie: `${who}-token`, origin: ORIGIN }, room);
  open.push(client);
  return client;
}

/** The player's move in the country, at a place in cell (`cx`, `cy`). */
const seqs = new Map<LiveClient, number>();
function moveTo(c: LiveClient, cx: number, cy: number): void {
  const seq = (seqs.get(c) ?? 0) + 1;
  seqs.set(c, seq);
  const at = { x: cx * CELL_UNITS + 64 * TILE_UNITS, y: cy * CELL_UNITS + 64 * TILE_UNITS };
  c.sendRaw(
    encodeCountryMove(seq, { ...at, vx: 0, vy: 0, facing: 0, pose: 0, flags: Flag.Moving, jump: 0, mode: "foot" }),
  );
}

/** Alice's page does a batch of one command in her yard, as her page sends it. */
async function aliceCollects(id: string): Promise<number> {
  const res = await fetch(`${run.origin}/v1/game/play/works`, {
    method: "POST",
    headers: { Authorization: "Bearer alice-token", "Content-Type": "application/json" },
    body: JSON.stringify({ player: alice, commands: [{ id, do: "collect", tick: 0 }] }),
  });
  return res.status;
}

const ALICES = visitRoom("works", alice);
const census = () => run.leaf?.run(Live.use((live) => live.census));

describe("a watch from the country", () => {
  it("hears a yard's batches while the player stays in the country, unseen by its room, and hears who is near", async () => {
    await start();
    // Alice has a yard, and a visitor in its room.
    expect(
      (await fetch(`${run.origin}/v1/game/play/works`, { headers: { Authorization: "Bearer alice-token" } })).status,
    ).toBe(200);
    const b = await connect("bob", COUNTRY_ROOM);
    await b.welcome();
    moveTo(b, 200, 200);
    b.send({ t: "watch", room: ALICES });
    expect(await b.heard("watching")).toEqual({ t: "watching", room: ALICES });
    expect(await aliceCollects("c-1")).toBe(200);
    expect(await b.next("did")).toMatchObject({ t: "did", ids: ["c-1"] });
    // In the country still, nowhere else, and nobody in the yard's room.
    expect((await census())?.rooms).toEqual({ [COUNTRY_ROOM]: 1 });
    // And who comes near is heard, as ever.
    const a = await connect("alice", COUNTRY_ROOM);
    await a.welcome();
    moveTo(a, 200, 200);
    expect((await b.heard("met")).people.map((m) => m.name)).toEqual(["Alice"]);
  });

  it("is changed and ended by one message each", async () => {
    await start();
    await fetch(`${run.origin}/v1/game/play/works`, { headers: { Authorization: "Bearer alice-token" } });
    const b = await connect("bob", COUNTRY_ROOM);
    await b.welcome();
    b.send({ t: "watch", room: ALICES });
    await b.heard("watching");
    b.send({ t: "watch", room: visitRoom("works", bob) });
    expect(await b.heard("watching")).toEqual({ t: "watching", room: visitRoom("works", bob) });
    expect(await aliceCollects("c-2")).toBe(200);
    b.send({ t: "watch", room: null });
    expect(await b.heard("watching")).toEqual({ t: "watching", room: null });
    expect(await aliceCollects("c-3")).toBe(200);
    await b.settled();
    expect(b.texts.filter((m) => m.t === "did")).toEqual([]);
    // Only a visit's room is watched.
    b.send({ t: "watch", room: "town" });
    expect(await b.next("error")).toEqual({ t: "error", code: "unknown_room" });
  });

  it("is lost by a player who leaves the country, and asked of no other room", async () => {
    await start();
    await fetch(`${run.origin}/v1/game/play/works`, { headers: { Authorization: "Bearer alice-token" } });
    const b = await connect("bob", COUNTRY_ROOM);
    await b.welcome();
    b.send({ t: "watch", room: ALICES });
    await b.heard("watching");
    await b.join("town");
    expect(await aliceCollects("c-4")).toBe(200);
    await b.settled();
    expect(b.texts.filter((m) => m.t === "did")).toEqual([]);
    b.send({ t: "watch", room: ALICES });
    expect(await b.next("error")).toEqual({ t: "error", code: "not_in_room" });
  });
});

describe("what no watch changes", () => {
  it("leaves a visit's room as it was: its visitor hears the batch, and sees nobody watching", async () => {
    expect([LIVE_VERSION, LIVE_OLDEST]).toEqual([3, 2]);
    await start();
    await fetch(`${run.origin}/v1/game/play/works`, { headers: { Authorization: "Bearer alice-token" } });
    const visitor = await connect("alice", ALICES);
    const welcome = await visitor.welcome();
    const b = await connect("bob", COUNTRY_ROOM);
    await b.welcome();
    b.send({ t: "watch", room: ALICES });
    await b.heard("watching");
    expect(await aliceCollects("c-5")).toBe(200);
    expect(await visitor.next("did")).toMatchObject({ ids: ["c-5"] });
    expect(await b.next("did")).toMatchObject({ ids: ["c-5"] });
    await visitor.settled();
    expect(welcome.roster.map((m) => m.name)).toEqual(["Alice"]);
    expect(visitor.texts.filter((m) => m.t === "joined")).toEqual([]);
    expect((await census())?.rooms).toEqual({ [`${ALICES}/1`]: 1, [COUNTRY_ROOM]: 1 });
  });
});
