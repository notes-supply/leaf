import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import { firstRegion, joinCountry } from "@sequoia-leaf/world/regions";
import { go, type Ride, seconds } from "@sequoia-leaf/world/ride";
import { Schema } from "effect";

import { RidesShown } from "../src/api/schemas.ts";
import type { Settings } from "../src/config.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";
import { until } from "./waits.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token" };
const ORIGIN = "https://leaf.seqwawa.com";
const T0 = Date.UTC(2026, 11, 9, 12);

const world = joinCountry([
  firstRegion(readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8")),
]);
const capital = world.towns.find((t) => t.kind === "capital")?.node ?? 0;
const harbour = world.towns.find((t) => t.kind === "harbour")?.node ?? 0;
/** A ride as a page sends it: where it leaves from, where to, and how long ago it left. */
const wire = (ride: Ride, ago: number) => ({ from: ride.from, to: ride.to, ago });

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

/** A Leaf with the world open (unless told otherwise), Alice and Bob signed in, on a clock the test moves. */
function open(config: Partial<Settings> = { worldOpen: true }) {
  const clock = { now: T0 };
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
  });
  const leaf = testLeaf(clock, fetcher, config);
  const app = leaf.app();
  leaves.push(leaf, app);
  const send = (method: string, path: string, player: PlayerId, body?: unknown) =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: { Cookie: `seq_session=${SESSIONS[player]}`, Origin: ORIGIN, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  const ride = (player: PlayerId, body: unknown) => send("PUT", "/v1/game/world/ride", player, body);
  const here = (player: PlayerId) => send("PUT", "/v1/game/presence", player, { place: "works" });
  const seen = async (player: PlayerId) => {
    const r = await send("GET", "/v1/game/world/rides", player);
    return Schema.decodeUnknownSync(RidesShown)(await r.json()).rides;
  };
  return { clock, send, ride, here, seen };
}

describe("members' rides", () => {
  it("are kept as sent and shown to other members present, each with how long ago it left on Leaf's clock", async () => {
    const leaf = open();
    await leaf.here(alice);
    const r = go(world, capital, harbour, T0 / 1000);
    expect((await leaf.ride(alice, { ride: wire(r, 0) })).status).toBe(200);
    await until(async () => (await leaf.seen(bob)).length === 1, "Alice's ride shown to Bob");
    leaf.clock.now += 5000;
    const [shown] = await leaf.seen(bob);
    expect(shown).toMatchObject({ player: alice, name: "Alice", to: harbour });
    expect(shown?.ago).toBeCloseTo(5, 6);
    // The same ride keeps its number as it goes; another ride sent takes a higher one, so a page knows it by that.
    expect((await leaf.seen(bob))[0]?.n).toBe(shown?.n);
    expect((await leaf.ride(alice, { ride: wire(go(world, harbour, capital, (T0 + 5000) / 1000), 0) })).status).toBe(
      200,
    );
    const [next] = await leaf.seen(bob);
    expect(next?.n).toBeGreaterThan(shown?.n ?? Infinity);
    // Never to the rider: the rider's own page draws it.
    expect(await leaf.seen(alice)).toEqual([]);
    // Arrived or stopped, it is forgotten.
    expect(await (await leaf.ride(alice, { ride: null })).json()).toEqual({ kept: false });
    expect(await leaf.seen(bob)).toEqual([]);
  });

  it("refuse a ride that does not read on the world, with a code, and show nothing of it", async () => {
    const leaf = open();
    await leaf.here(alice);
    const r = go(world, capital, harbour, T0 / 1000);
    const from = r.from;
    const bad: unknown[] = [
      { ride: { ...wire(r, 0), from: { ...from, edge: -1 } } },
      { ride: { ...wire(r, 0), from: { ...from, edge: world.edges.length } } },
      { ride: { ...wire(r, 0), from: { ...from, s: -3 } } },
      { ride: { ...wire(r, 0), from: { ...from, dir: 0 } } },
      { ride: { ...wire(r, 0), from: { ...from, speed: 400 } } },
      { ride: { ...wire(r, 0), to: world.nodes.length } },
      { ride: { ...wire(r, 0), to: 1.5 } },
      { ride: wire(r, -1) },
      { ride: wire(r, 3600) },
      { ride: { ...wire(r, 0), from: { ...from, heading: "north" } } },
      { ride: "fast" },
      {},
    ];
    const answers = await Promise.all(
      bad.map(async (body) => {
        const answer = await leaf.ride(alice, body);
        return { status: answer.status, body: await answer.json() };
      }),
    );
    for (const answer of answers) expect(answer).toMatchObject({ status: 400, body: { code: "invalid_ride" } });
    expect(await leaf.seen(bob)).toEqual([]);
  });

  it("are over once they arrive, and gone once their member is gone from presence", async () => {
    const leaf = open();
    await leaf.here(alice);
    const r = go(world, capital, harbour, T0 / 1000);
    await leaf.ride(alice, { ride: wire(r, 0) });
    await until(async () => (await leaf.seen(bob)).length === 1, "Alice's ride shown to Bob");
    leaf.clock.now += Math.ceil(seconds(world, r) * 1000);
    await leaf.here(alice);
    expect(await leaf.seen(bob)).toEqual([]);

    // Riding on past presence's 90 silent seconds, each ride sent half a ride after the last so one always goes on,
    // while the page never says it is there again: Alice is gone, and her ride with her.
    await leaf.here(alice);
    const step = Math.floor((seconds(world, r) * 1000) / 2);
    for (let quiet = 0, out = true; quiet < 89_000; quiet += step, out = !out) {
      const ride = out ? go(world, capital, harbour, 0) : go(world, harbour, capital, 0);
      // oxlint-disable-next-line no-await-in-loop -- one ride sent after the last, as a rider sends them
      expect((await leaf.ride(alice, { ride: wire(ride, 0) })).status).toBe(200);
      leaf.clock.now += Math.min(step, 89_000 - quiet);
    }
    expect((await leaf.seen(bob)).length).toBe(1);
    leaf.clock.now += 2000;
    await until(async () => (await leaf.seen(bob)).length === 0, "Alice's ride gone once Alice leaves presence");
    // Her ride still goes on: back in presence, it is shown again.
    await leaf.here(alice);
    expect((await leaf.seen(bob)).length).toBe(1);
  });

  it("are shut with the world: every route of them none while it is", async () => {
    const leaf = open({ worldOpen: false });
    const r = go(world, capital, harbour, T0 / 1000);
    expect((await leaf.ride(alice, { ride: wire(r, 0) })).status).toBe(404);
    expect((await leaf.send("GET", "/v1/game/world/rides", bob)).status).toBe(404);
  });

  it("are sent no faster than anybody rides", async () => {
    const leaf = open();
    const r = go(world, capital, harbour, T0 / 1000);
    const answers = await Promise.all(Array.from({ length: 12 }, () => leaf.ride(alice, { ride: wire(r, 0) })));
    expect(answers.filter((a) => a.status === 429).length).toBeGreaterThan(0);
  });
});
