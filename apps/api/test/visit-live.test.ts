import { afterEach, describe, expect, it } from "bun:test";

import { Flag, type PlayerId, playerId, type ToClient, visitRoom } from "@sequoia-leaf/core";
import {
  check,
  decode,
  play,
  readAnswer,
  readCommand,
  readView,
  route,
  stepTo,
  writeAct,
  type Yard,
} from "@sequoia-leaf/factory";
import { near, xy } from "@sequoia-leaf/factory/test/near.ts";
import { Effect, Schema } from "effect";

import { Live, TICK } from "../src/live/live.ts";
import { Watchers } from "../src/live/watchers.ts";
import { LiveClient } from "./live-client.ts";
import { asPage, fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const carol = playerId("10000000-0000-0000-0000-000000000003");
const ORIGIN = "https://leaf.seqwawa.com";
const TOKENS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token", [carol]: "carol-token" };
const token = (who: PlayerId): string => TOKENS[who] ?? "";

const clock = { now: Date.UTC(2026, 10, 25, 12) };
let services: ReturnType<typeof testLeaf> | null = null;
let server: Awaited<ReturnType<ReturnType<typeof testLeaf>["serve"]>> | null = null;
const open: LiveClient[] = [];

async function start(): Promise<void> {
  const fake = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
    "carol-token": () => Response.json(sessionOf(carol, "Carol", null)),
  });
  services = testLeaf(clock, fake.fetcher, {}, { live: { graceMs: 0 }, testClock: true });
  server = await services.serve();
}

afterEach(async () => {
  for (const c of open.splice(0)) c.close();
  await server?.close();
  await services?.dispose();
  server = null;
  services = null;
});

function call(method: string, path: string, who: PlayerId, body?: unknown): Promise<Response> {
  return fetch(`${server?.origin ?? ""}${path}`, {
    method,
    headers: { Cookie: `seq_session=${token(who)}`, Origin: ORIGIN, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(asPage(path, body)) }),
  });
}

const Shown = Schema.Struct({ rev: Schema.Number, state: Schema.Unknown });

async function yardOf(answer: Response): Promise<{ rev: number; clock: number; yard: Yard }> {
  const { rev, state } = Schema.decodeUnknownSync(Shown)(await answer.json());
  const view = readView(state);
  const yard = view && decode(view.yard);
  if (!view || !yard) throw new Error(`Not a yard: ${JSON.stringify(state)}`);
  return { rev, clock: view.clock, yard };
}

async function buildStarter(owner: PlayerId): Promise<Response> {
  const { clock: tick, yard } = await yardOf(await call("GET", "/v1/game/play/works", owner));
  const { legs } = writeAct({ do: "lay", legs: route(yard, xy(-2, -3), xy(-1, -1)) ?? [] });
  return call("POST", "/v1/game/play/works", owner, {
    player: owner,
    commands: [
      { id: `${owner}-1`, do: "build", kind: "gatherer", ...near(-4, -3), dir: 0, tick },
      { id: `${owner}-2`, do: "build", kind: "mill", ...near(-3, -3), dir: 0, tick },
      { id: `${owner}-3`, do: "lay", legs, tick },
      { id: `${owner}-4`, do: "remove", x: 0, y: 0, tick },
    ],
  });
}

async function visiting(visitor: PlayerId, owner: PlayerId): Promise<LiveClient> {
  const client = await LiveClient.open(
    server?.origin ?? "",
    { cookie: token(visitor), origin: ORIGIN },
    visitRoom("works", owner),
  );
  open.push(client);
  await client.welcome();
  return client;
}

type Did = Extract<ToClient, { t: "did" }>;

function follow(copy: Yard, did: Did): { mine: number; leafs: number } {
  const after = readAnswer(did.after);
  if (!after) throw new Error(`Not an answer: ${JSON.stringify(did.after)}`);
  for (const echo of did.did) {
    const c = readCommand(echo);
    if (!c) throw new Error(`Not a command: ${JSON.stringify(echo)}`);
    expect("refused" in play(copy, c)).toBe(false);
  }
  stepTo(copy, after.tick);
  return { mine: check(copy), leafs: after.check };
}

const liveTick = () => services?.adjust(TICK) ?? Promise.resolve();
async function closedThrough(turns = 10_000): Promise<void> {
  if ((await services?.run(Live.use((live) => live.census)))?.connected === 0) return;
  if (turns === 0) throw new Error("a connection never closed");
  await new Promise((resolve) => setImmediate(resolve));
  return closedThrough(turns - 1);
}

const told = async (): Promise<number> => (await services?.run(Watchers.use((w) => Effect.sync(w.told)))) ?? -1;

describe("a visit's room", () => {
  it("hears each batch the owner's page sends as Leaf keeps it, and a copy that does it is Leaf's yard", async () => {
    await start();
    await call("GET", "/v1/game/play/works", alice);
    const bobs = await visiting(bob, alice);
    const visited = await yardOf(await call("GET", `/v1/game/play/works/of/${alice}`, bob));

    const built = await buildStarter(alice);
    expect(built.status).toBe(200);
    const answered = Schema.decodeUnknownSync(Shown)(await built.json());
    const did = await bobs.next("did");
    expect(did.did.map((c) => readCommand(c)?.do)).toEqual(["build", "build", "lay"]);
    expect(did.ids).toEqual([`${alice}-1`, `${alice}-2`, `${alice}-3`]);
    expect(did.rev).toBe(answered.rev);
    expect(did.rev).toBeGreaterThan(visited.rev);
    expect(did.after).toEqual(answered.state);
    const { mine, leafs } = follow(visited.yard, did);
    expect(mine).toBe(leafs);
  });

  it("hears nothing of anybody else's yard", async () => {
    await start();
    const bobs = await visiting(bob, carol);
    expect((await buildStarter(alice)).status).toBe(200);
    expect((await buildStarter(carol)).status).toBe(200);
    const did = await bobs.next("did");
    const carols = await yardOf(await call("GET", "/v1/game/play/works/of/" + carol, bob));
    expect(did.rev).toBeLessThanOrEqual(carols.rev);
    expect(did.did.map((c) => readCommand(c)?.do)).toEqual(["build", "build", "lay"]);
    await bobs.settled();
    expect(bobs.texts.filter((m) => m.t === "did")).toEqual([]);
  });

  it("is still: what a visitor does there reaches nobody, and their commands change nothing of the owner's", async () => {
    await start();
    await call("GET", "/v1/game/play/works", alice);
    const bobs = await visiting(bob, alice);
    const carols = await visiting(carol, alice);
    const before = await yardOf(await call("GET", `/v1/game/play/works/of/${alice}`, bob));
    bobs.send({ t: "act", kind: "emote", arg: "wave" });
    bobs.move({ x: 4, y: 4, vx: 0, vy: 0, facing: 0, pose: 0, flags: Flag.Moving, jump: 0 });
    const forHer = await call("POST", "/v1/game/play/works", bob, {
      player: alice,
      commands: [{ id: "b-1", do: "collect", tick: before.clock }],
    });
    expect(forHer.status).toBe(409);
    expect((await buildStarter(bob)).status).toBe(200);
    await bobs.settled();
    await liveTick();
    await carols.settled();
    expect(carols.texts.filter((m) => m.t === "act" || m.t === "did")).toEqual([]);
    expect(carols.snapshots).toEqual([]);
    const after = await yardOf(await call("GET", `/v1/game/play/works/of/${alice}`, carol));
    expect(after.yard.kind).toEqual(before.yard.kind);
    expect(after.yard.seen).toEqual(before.yard.seen);
  });

  it("shares the owner's live position with every visitor in their Works yard", async () => {
    await start();
    await call("GET", "/v1/game/play/works", alice);
    const alices = await visiting(alice, alice);
    const bobs = await visiting(bob, alice);
    alices.move({ x: 320, y: 240, vx: 64, vy: 0, facing: 2, pose: 1, flags: Flag.Moving, jump: 1 });
    await alices.settled();
    await liveTick();
    await bobs.settled();
    const seen = bobs.snapshots.flatMap((s) => s.snapshot.entries);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.at(-1)?.x).toBe(320);
    expect(seen.at(-1)?.y).toBe(240);
  });

  it("makes nothing and tells nothing while nobody visits", async () => {
    await start();
    expect((await buildStarter(alice)).status).toBe(200);
    expect(await told()).toBe(0);
    const bobs = await visiting(bob, alice);
    const { clock: tick } = await yardOf(await call("GET", "/v1/game/play/works", alice));
    const collect = (id: string) =>
      call("POST", "/v1/game/play/works", alice, { player: alice, commands: [{ id, do: "collect", tick }] });
    expect((await collect("a-5")).status).toBe(200);
    await bobs.next("did");
    expect(await told()).toBe(1);
    const line = await services?.run(Live.use((live) => live.line));
    expect(line?.rooms).toBe(1);
    expect(JSON.stringify(line)).not.toContain(alice);
    bobs.close();
    await closedThrough();
    await liveTick();
    expect((await services?.run(Live.use((live) => live.census)))?.rooms).toEqual({});
    expect((await collect("a-6")).status).toBe(200);
    expect(await told()).toBe(1);
    expect((await services?.run(Live.use((live) => live.line)))?.told).toBe(1);
  });
});
