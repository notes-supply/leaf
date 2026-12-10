import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { PAGE_ERRORS_PATH, type PlayerId, playerId } from "@sequoia-leaf/core";
import { readWorld } from "@sequoia-leaf/world";
import { go, type Ride } from "@sequoia-leaf/world/ride";

import type { Settings } from "../src/config.ts";
import { fakeBackend, sample, sessionOf, testLeaf } from "./support.ts";
import { until } from "./waits.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token" };
const ORIGIN = "https://leaf.seqwawa.com";
const T0 = Date.UTC(2026, 11, 9, 12);

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const [one = -1, two = -1] = world.sites.filter((s) => s.kind === "home").map((s) => s.id);
const outpost = world.sites.find((s) => s.kind === "outpost")?.id ?? -1;
const capital = world.towns.find((t) => t.kind === "capital")?.node ?? 0;
const harbour = world.towns.find((t) => t.kind === "harbour")?.node ?? 0;
/** A ride as a page sends it. */
const wire = (ride: Ride) => ({ from: ride.from, to: ride.to, ago: 0 });

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

/** A Leaf with the world open (unless told otherwise), Alice and Bob signed in, and its counters to read. */
function open(config: Partial<Settings> = { worldOpen: true }) {
  const clock = { now: T0 };
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
  });
  const leaf = testLeaf(clock, fetcher, config);
  const app = leaf.app();
  leaves.push(leaf, app);
  const send = (method: string, path: string, player: PlayerId = alice, body?: unknown) =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: { Cookie: `seq_session=${SESSIONS[player]}`, Origin: ORIGIN, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  const claim = (player: PlayerId, site: number) => send("POST", "/v1/game/world/claim", player, { site });
  const giveUp = (player: PlayerId) => send("DELETE", "/v1/game/world/claim", player);
  const ride = (player: PlayerId, body: unknown) => send("PUT", "/v1/game/world/ride", player, body);
  /** One series' value, or 0 where it has never been counted. */
  const counted = async (name: string, labels: Readonly<Record<string, string>> = {}) =>
    sample(await leaf.metrics(), name, labels) ?? 0;
  return { leaf, send, claim, giveUp, ride, counted };
}

describe("opening day's counters", () => {
  it("count each claim by result, a move among them, and the homes held, never whose", async () => {
    const { leaf, claim, counted } = open();
    expect((await claim(alice, one)).status).toBe(200);
    expect((await claim(alice, one)).status).toBe(200);
    expect((await claim(alice, two)).status).toBe(200);
    expect((await claim(bob, two)).status).toBe(409);
    expect((await claim(bob, outpost)).status).toBe(409);
    expect((await claim(bob, 99_999)).status).toBe(404);
    expect((await claim(bob, one)).status).toBe(200);
    await until(async () => (await counted("leaf_world_homes")) === 2, "two homes held");
    const text = await leaf.metrics();
    const results = { held: 2, again: 1, moved: 1, taken: 1, outpost: 1, no_such_site: 1 };
    for (const [result, n] of Object.entries(results))
      expect([result, sample(text, "leaf_world_claims_total", { result })]).toEqual([result, n]);
    for (const who of [alice, bob, "Alice", "Bob"]) expect(text).not.toContain(who);
  });

  it("count each giving up by result, and the homes held after it", async () => {
    const { leaf, claim, giveUp, counted } = open();
    await claim(alice, one);
    // Taken through the claim, the yard stands on its land: giving it up is refused.
    expect((await giveUp(alice)).status).toBe(409);
    // Bob holds a site with no yard on it: his can be given up.
    await leaf.query((sql) => sql`INSERT INTO world_homes (site, player_id, moved_at) VALUES (${two}, ${bob}, 0)`);
    expect((await giveUp(bob)).status).toBe(200);
    await until(async () => (await counted("leaf_world_give_ups_total", { result: "given_up" })) === 1, "a giving up");
    expect(await counted("leaf_world_give_ups_total", { result: "settled" })).toBe(1);
    expect(await counted("leaf_world_homes")).toBe(1);
  });

  it("count each ride sent: kept, ended, and each refusal", async () => {
    const { ride, counted } = open();
    const r = go(world, capital, harbour, T0 / 1000);
    expect((await ride(alice, { ride: wire(r) })).status).toBe(200);
    expect((await ride(alice, { ride: null })).status).toBe(200);
    expect((await ride(alice, { ride: { ...wire(r), from: { ...r.from, edge: -1 } } })).status).toBe(400);
    // Ten at once, then one a second: twelve at once are slowed.
    const burst = await Promise.all(Array.from({ length: 12 }, () => ride(bob, { ride: wire(r) })));
    const slowed = burst.filter((a) => a.status === 429).length;
    expect(slowed).toBeGreaterThan(0);
    await until(async () => (await counted("leaf_world_rides_total", { result: "slow_down" })) === slowed, "slowed");
    expect(await counted("leaf_world_rides_total", { result: "kept" })).toBe(1 + 12 - slowed);
    expect(await counted("leaf_world_rides_total", { result: "ended" })).toBe(1);
    expect(await counted("leaf_world_rides_total", { result: "invalid_ride" })).toBe(1);
  });

  it("count what a shut world refuses, so a closed world shows who still tries it", async () => {
    const { claim, giveUp, ride, counted } = open({});
    expect((await claim(alice, one)).status).toBe(404);
    expect((await giveUp(alice)).status).toBe(404);
    expect((await ride(alice, { ride: null })).status).toBe(404);
    await until(async () => (await counted("leaf_world_claims_total", { result: "world_shut" })) === 1, "a shut claim");
    expect(await counted("leaf_world_give_ups_total", { result: "world_shut" })).toBe(1);
    expect(await counted("leaf_world_rides_total", { result: "world_shut" })).toBe(1);
  });

  it("count a page's word that no free home fits its member's yard, apart from its errors", async () => {
    const { send, counted } = open();
    const told = await send("POST", PAGE_ERRORS_PATH, alice, {
      page: "works",
      version: "test",
      browser: "chrome",
      kind: "nowhere",
    });
    expect(told.status).toBeLessThan(300);
    await until(async () => (await counted("leaf_world_nowhere_total", { page: "works" })) === 1, "a page's nowhere");
    expect(await counted("leaf_page_errors_total", { page: "works" })).toBe(0);
  });

  it("show the nowhere count and each claim refusal at 0 before the first, so increase() counts a first one", async () => {
    const { leaf, send } = open();
    // Any request builds the routes; nothing has been reported or claimed yet.
    await send("GET", "/v1/game/world");
    const shown = await leaf.metrics();
    expect(sample(shown, "leaf_world_nowhere_total", { page: "works" })).toBe(0);
    for (const result of ["not_placed", "too_small", "no_room", "state_unreadable", "held"])
      expect(sample(shown, "leaf_world_claims_total", { result })).toBe(0);
  });
});
