import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { CATCHING_UP, landPath, minecraftId, type PlayerId, playerId } from "@sequoia-leaf/core";
import { siteLandText } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { GROUNDS, readWorld } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { mergeInto } from "../src/players/merge.ts";
import { WorldClaims } from "../src/world/claims.ts";
import { placing, worldGround } from "../src/world/land.ts";
import { fakeBackend, type Fakes, sessionOf, testLeaf } from "./support.ts";
import { until } from "./waits.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token" };
const T0 = Date.UTC(2026, 11, 9, 12);
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const [one = -1, two = -1] = world.sites.filter((s) => s.kind === "home").map((s) => s.id);

/** Whether a land has no guild plot but its yard plot: a land of the world, not of the guild's grid. */
const GUILD = new Set(F.LAND.plots.map((p) => p.id));
const natural = (land: F.Land): boolean => land.plots.every((p) => p.id === F.YARD_PLOT || !GUILD.has(p.id));

/** A field of an answer's body. */
const field = (v: unknown, k: string): unknown => (typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined);

/** The land record a member's stored yard names. */
const landOf = async (stored: (p: PlayerId) => Promise<{ state: string } | undefined>, player: PlayerId) =>
  F.landsNamed((await stored(player))?.state ?? "")[0] ?? null;

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

/** A Leaf with the world open (unless `shut`), Alice's tier 2 yard kept on the guild land; `live`, with a catch-up worker and yards kept live, as in production. */
async function open(fakes: Fakes = {}, shut = false, live = false) {
  const clock = { now: T0 };
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
  });
  const leaf = live
    ? testLeaf(
        clock,
        fetcher,
        { worldOpen: !shut, playWorkers: 1 },
        { keptLive: { everyMs: 5, watchedMs: 75_000, most: 64, msASecond: 40 }, ...fakes },
      )
    : testLeaf(clock, fetcher, { worldOpen: !shut }, fakes);
  const app = leaf.app();
  leaves.push(leaf, app);
  /** A tier 2 yard on the guild land, never placed, kept for `player` as written at `at`. */
  const yardFor = (player: PlayerId, at: number) => {
    const yard = staged("mid");
    yard.at = T0;
    yard.seen = F.here(yard);
    return leaf.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${player}, 'works', 1, ${F.FACTORY.encode(yard)}, ${at})`,
    );
  };
  await yardFor(alice, T0);
  const send = async (method: string, path: string, player: PlayerId = alice, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: {
        Cookie: `seq_session=${SESSIONS[player]}`,
        Origin: "https://leaf.seqwawa.com",
        "Content-Type": "application/json",
        // As the page asks: a yard still catching up after a moment is answered 202 `catching_up`.
        [CATCHING_UP.header]: CATCHING_UP.value,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return [res.status, await res.json()] as const;
  };
  const stored = async (player: PlayerId = alice) =>
    (
      await leaf.query<{ rev: number; state: string; placed: number; born: number }>(
        (sql) => sql`SELECT rev, state, placed, born FROM play_state WHERE player_id = ${player} AND game = 'works'`,
      )
    )[0];
  const kept = (id: string) => leaf.query((sql) => sql`SELECT id FROM works_lands WHERE id = ${id}`);
  /** A player's yard as stored, read with the land record it names; null for none. */
  const yardOf = async (player: PlayerId) => {
    const text = (await stored(player))?.state ?? "";
    const ids = F.landsNamed(text);
    const rows = await leaf.query<{ id: string; body: string }>(
      (sql) => sql`SELECT id, body FROM works_lands WHERE id IN ${sql.in(ids.length > 0 ? ids : [""])}`,
    );
    const lands: F.Lands = new Map(
      rows.flatMap((r) => F.landFromRecord(r.body, r.id) ?? []).map((l) => [l.id ?? "", l]),
    );
    return F.decode(text, lands);
  };
  const homes = () => leaf.query((sql) => sql`SELECT site, player_id AS player FROM world_homes ORDER BY site`);
  /**
   * The member's yard opened as the page opens it: read (`200`, never `catching_up`), then each land record it names
   * fetched by anybody (`GET /land/<id>`) and the yard read with them. Answers what the page took: the read's status,
   * each record's status, and the land the yard it read stands on.
   */
  const opens = async (player: PlayerId = alice) => {
    const [status, shown] = await send("GET", "/v1/game/play/works", player);
    const yard = field(field(shown, "state"), "yard");
    const ids = typeof yard === "string" ? F.landsNamed(yard) : [];
    const fetched = await Promise.all(
      ids.map(async (id) => {
        const res = await app.request(landPath(id));
        return { id, status: res.status, body: await res.text() };
      }),
    );
    const lands: F.Lands = new Map(
      fetched.flatMap((r) => F.landFromRecord(r.body, r.id) ?? []).map((l) => [l.id ?? "", l]),
    );
    const read = typeof yard === "string" ? F.decode(yard, lands) : null;
    return { status, lands: fetched.map((r) => r.status), on: read?.land.id ?? null };
  };
  /** A batch of no commands, played on the placing `on`. */
  const batch = (on: string | null, player: PlayerId = alice) =>
    send("POST", "/v1/game/play/works", player, { player, on, commands: [] });
  return {
    leaf,
    clock,
    send,
    stored,
    kept,
    homes,
    batch,
    yardFor,
    yardOf,
    opens,
    claim: (site: number, player: PlayerId = alice) => send("POST", "/v1/game/world/claim", player, { site }),
  };
}

/** `from` taken into `into` at `at`, as a Minecraft account linked to both, in the transaction that links it. */
const mergeOf = (from: PlayerId, into: PlayerId, at: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql.withTransaction(mergeInto(from, into, minecraftId("b0b0b0b0-0000-4000-8000-000000000626"), at));
  });
const merged = (leaf: Awaited<ReturnType<typeof open>>["leaf"], from: PlayerId, into: PlayerId, at: number) =>
  leaf.run(mergeOf(from, into, at));

/** A store whose first fetch of land records once `armed` waits (`at` told) until `open`: a placing held in its lane. */
function gated() {
  const gate = { armed: false, at: Promise.withResolvers<void>(), open: Promise.withResolvers<void>() };
  const play: Fakes["play"] = (real) => ({
    ...real,
    lands: (ids) => {
      if (!gate.armed) return real.lands(ids);
      gate.armed = false;
      gate.at.resolve();
      return Effect.andThen(
        Effect.promise(() => gate.open.promise),
        real.lands(ids),
      );
    },
  });
  return { gate, play };
}

describe("a home taken on the world", () => {
  it("sets the yard on its site's land, kept as a record, the state's placings counted and read with it", async () => {
    const { send, stored, kept, claim } = await open();
    expect(await claim(one)).toEqual([200, { site: one }]);
    const after = await stored();
    const [land] = F.landsNamed(after?.state ?? "");
    expect([typeof land, after?.placed]).toEqual(["string", 1]);
    expect(await kept(land ?? "")).toEqual([{ id: land }]);
    const [status, shown] = await send("GET", "/v1/game/play/works");
    expect([status, field(shown, "on"), field(shown, "rev")]).toEqual([200, "1", after?.rev]);
  });

  it("refuses a batch played on the land the yard stood on before (`moved`), and does one played on its new land", async () => {
    const { batch, claim } = await open();
    await claim(one);
    expect(field((await batch(null))[1], "code")).toBe("moved");
    expect((await batch("1"))[0]).toBe(200);
  });

  it("names each placing apart, so a page read on a site the yard left and came back to is refused", async () => {
    const { batch, claim, stored } = await open();
    await claim(one);
    await claim(two);
    expect(await claim(one)).toEqual([200, { site: one }]);
    expect((await stored())?.placed).toBe(3);
    expect(field((await batch("1"))[1], "code")).toBe("moved");
    expect((await batch("3"))[0]).toBe(200);
  });

  it("makes a yard for a member who has none, born and placed as it is written", async () => {
    const { batch, claim, stored } = await open();
    expect(await claim(one, bob)).toEqual([200, { site: one }]);
    const made = await stored(bob);
    expect([made?.placed, made?.born]).toEqual([1, T0]);
    expect((await batch("1", bob))[0]).toBe(200);
  });

  it("is asked for at most 20 times at once, then once each 3 seconds", async () => {
    const { clock, claim } = await open();
    // Each ask counts, a site that is not there too.
    const asked = await Promise.all(Array.from({ length: 20 }, () => claim(-1)));
    expect(asked.map(([status]) => status)).toEqual(Array.from({ length: 20 }, () => 404));
    expect(await claim(one)).toEqual([429, expect.objectContaining({ code: "slow_down" })]);
    clock.now += 3000;
    expect((await claim(one))[0]).toBe(200);
  });

  it("is placed again where Leaf's write was lost to another (`Lost`): once, its land kept once", async () => {
    // Armed, the next write finds the state moved on, as when another Leaf or a merge wrote it.
    const losing = { left: 0 };
    const { stored, kept, homes, claim, batch } = await open({
      play: (real) => ({
        ...real,
        isAt: (player, game, rev) =>
          losing.left > 0
            ? Effect.sync(() => {
                losing.left--;
                return false;
              })
            : real.isAt(player, game, rev),
      }),
    });
    losing.left = 1;
    expect(await claim(one)).toEqual([200, { site: one }]);
    const after = await stored();
    const [land] = F.landsNamed(after?.state ?? "");
    expect([losing.left, after?.rev, after?.placed]).toEqual([0, 2, 1]);
    expect(await kept(land ?? "")).toEqual([{ id: land }]);
    expect(await homes()).toEqual([{ site: one, player: alice }]);
    expect((await batch("1"))[0]).toBe(200);
  });

  it("moves while the yard holds none of its site's own plots, its stamp laid on the new site's land", async () => {
    const { leaf, stored, claim } = await open();
    await claim(one);
    const [first] = F.landsNamed((await stored())?.state ?? "");
    expect(await claim(two)).toEqual([200, { site: two }]);
    const [second] = F.landsNamed((await stored())?.state ?? "");
    expect([typeof second, second === first]).toEqual(["string", false]);
    // The home it left keeps the box it left with (`world_stood`), so it may come back to it with one no larger.
    const stood = await leaf.query<{ site: number; player: string; w: number }>(
      (sql) => sql`SELECT site, player_id AS player, w FROM world_stood`,
    );
    expect(stood).toEqual([{ site: one, player: alice, w: expect.any(Number) }]);
    expect(await claim(one)).toEqual([200, { site: one }]);
  });

  it("is settled once the yard holds a plot of its site's own land: no move and no giving up", async () => {
    const { leaf, send, stored, claim } = await open();
    await claim(one);
    const was = await stored();
    const [id] = F.landsNamed(was?.state ?? "");
    const [body] = await leaf.query<{ body: string }>(
      (sql) => sql`SELECT body FROM works_lands WHERE id = ${id ?? ""}`,
    );
    const land = F.landFromRecord(body?.body ?? "", id ?? "");
    const y = land && F.decode(was?.state, land);
    // A plot of its land it buys: one with a price, not one its land was laid with.
    const bought = land?.plots.find((p) => p.price > 0 && !F.LAND.plots.some((g) => g.id === p.id));
    if (!y || !bought) throw new Error("no yard on its land, or no natural plot");
    y.plots.push(bought.plot);
    await leaf.query(
      (sql) => sql`UPDATE play_state SET rev = rev + 1, state = ${F.FACTORY.encode(y)} WHERE player_id = ${alice}`,
    );
    expect(field((await claim(two))[1], "code")).toBe("settled");
    expect(field((await send("DELETE", "/v1/game/world/claim"))[1], "code")).toBe("settled");
  });

  it("is never given up once the yard stands on its site's land", async () => {
    const { send, claim } = await open();
    await claim(one);
    expect(await send("DELETE", "/v1/game/world/claim")).toEqual([409, expect.objectContaining({ code: "settled" })]);
  });

  it("is given up in the yard's lane: asked while a claim places the yard, it is answered after, as settled", async () => {
    // The claim held at its first read of land records, in the yard's lane, until the give-up has asked for the lane.
    const { gate, play } = gated();
    const asked = Promise.withResolvers<void>();
    const { send, claim, homes } = await open({
      play,
      playing: (real) => ({
        ...real,
        inLane: (playing, played, effect) =>
          Effect.andThen(
            Effect.sync(() => asked.resolve()),
            real.inLane(playing, played, effect),
          ),
      }),
    });
    gate.armed = true;
    const claimed = claim(one);
    await gate.at.promise;
    const givenUp = send("DELETE", "/v1/game/world/claim");
    const first = await Promise.race([asked.promise.then(() => "lane"), givenUp.then(() => "answered")]);
    expect(first).toBe("lane");
    gate.open.resolve();
    expect(await claimed).toEqual([200, { site: one }]);
    expect(await givenUp).toEqual([409, expect.objectContaining({ code: "settled" })]);
    expect(await homes()).toEqual([{ site: one, player: alice }]);
  });

  it("is written whole or not at all: a fault after the site is held and the placing counted leaves neither", async () => {
    // Armed, the yard's write fails after the site is held, the land kept and the placing counted, all in its transaction.
    const failing = { left: 0 };
    const { leaf, claim, stored, homes } = await open({
      play: (real) => ({
        ...real,
        write: (...args) =>
          failing.left > 0
            ? Effect.suspend(() => {
                failing.left--;
                return Effect.die(new Error("the disk went away"));
              })
            : real.write(...args),
      }),
    });
    const was = await stored();
    failing.left = 1;
    expect((await claim(one))[0]).toBe(500);
    const lands = () => leaf.query((sql) => sql`SELECT id FROM works_lands`);
    expect([await stored(), await homes(), await lands()]).toEqual([was, [], []]);
    expect(await claim(one)).toEqual([200, { site: one }]);
    expect([(await stored())?.placed, (await lands()).length]).toEqual([1, 1]);
  });
});

describe("a home taken or moved through the route, with yards kept live and a catch-up worker", () => {
  it("opens a new member's first yard on its site's land at once", async () => {
    const { claim, opens, stored } = await open({}, false, true);
    expect((await opens(bob)).status).toBe(409);
    expect(await claim(one, bob)).toEqual([200, { site: one }]);
    const land = await landOf(stored, bob);
    expect(await opens(bob)).toEqual({ status: 200, lands: [200], on: land });
  });

  it("opens a built yard of before the world housed and laid again on its picked site's land, catching up meanwhile", async () => {
    const { send, opens, stored, homes } = await open({}, false, true);
    // Its land made in a worker first, the page told it is catching up with no yard ahead of it.
    const [status, told] = await send("GET", "/v1/game/play/works");
    expect([status, field(told, "code"), field(told, "catchingUp")]).toEqual([
      202,
      "catching_up",
      { done: 0, of: 0, ahead: 0 },
    ]);
    await until(async () => (await homes()).length === 1, "the yard housed and laid again");
    const opened = await opens();
    expect(opened).toEqual({ status: 200, lands: [200], on: await landOf(stored, alice) });
    expect(opened.on).not.toBeNull();
  });

  it("opens a placed yard moved to another site at once, on the new site's land", async () => {
    const { claim, opens, stored } = await open({}, false, true);
    await claim(one);
    const first = await opens();
    expect(await claim(two)).toEqual([200, { site: two }]);
    const moved = await opens();
    expect(moved).toEqual({ status: 200, lands: [200], on: await landOf(stored, alice) });
    expect(moved.on).not.toBe(first.on);
  });
});

describe("a merge of two members with yards on the world", () => {
  it("moves the kept member's own yard past both revisions, so no copy held of it is played on a page of the other", async () => {
    const { leaf, clock, claim, stored, homes, batch } = await open();
    await claim(two, bob);
    clock.now += 60_000;
    // Alice's yard placed after Bob's, so the one kept, and held in her lane as placing 1.
    await claim(one);
    const was = await stored();
    await merged(leaf, bob, alice, clock.now);
    const kept = await stored();
    expect([kept?.state === was?.state, (kept?.rev ?? 0) > (was?.rev ?? 0), kept?.placed]).toEqual([true, true, 2]);
    expect(await homes()).toEqual([{ site: one, player: alice }]);
    // Bob's page, planned on his own land as placing 1, is refused on Alice's yard; a page read since plays on 2.
    expect(field((await batch("1"))[1], "code")).toBe("moved");
    expect((await batch("2"))[0]).toBe(200);
    // And the count runs on from the merge's: a move is placing 3, in Leaf's copy as in the database.
    expect(await claim(two)).toEqual([200, { site: two }]);
    expect((await stored())?.placed).toBe(3);
    expect((await batch("3"))[0]).toBe(200);
  });

  it("refuses a claim of a member taken into another while it was placing: no yard and no home made for them", async () => {
    const { gate, play } = gated();
    const { leaf, clock, claim, stored, homes, yardFor } = await open({ play });
    await yardFor(bob, T0 + 1000);
    gate.armed = true;
    const claimed = claim(two, bob);
    await gate.at.promise;
    clock.now += 60_000;
    await merged(leaf, bob, alice, clock.now);
    gate.open.resolve();
    expect(await claimed).toEqual([409, expect.objectContaining({ code: "gone" })]);
    expect([await stored(bob), await homes()]).toEqual([undefined, []]);
  });

  it("and a give-up beside it are each written whole: never the home of a yard the merge has just placed", async () => {
    // Every step yields, so the give-up and the merge would interleave wherever either were not one transaction.
    const { leaf, clock, claim, stored, homes } = await open({ stepsBeforeYield: 1 });
    await leaf.query(
      (sql) => sql`INSERT INTO world_homes (site, player_id, moved_at) VALUES (${one}, ${alice}, ${T0})`,
    );
    clock.now += 60_000;
    await claim(two, bob);
    const bobs = F.landsNamed((await stored(bob))?.state ?? "");
    await leaf.run(
      Effect.all([WorldClaims.use((claims) => claims.giveUp(alice)), mergeOf(bob, alice, clock.now)], {
        concurrency: "unbounded",
      }),
    );
    expect([F.landsNamed((await stored())?.state ?? ""), await homes()]).toEqual([
      bobs,
      [{ site: two, player: alice }],
    ]);
  });

  it("gives the kept member the home the kept yard stands on, frees the other, and counts a placing past both", async () => {
    const { leaf, clock, claim, stored, homes, batch } = await open();
    await claim(one);
    clock.now += 60_000;
    await claim(two, bob);
    const bobs = F.landsNamed((await stored(bob))?.state ?? "");
    await merged(leaf, bob, alice, clock.now);
    const kept = await stored();
    expect([F.landsNamed(kept?.state ?? ""), kept?.placed]).toEqual([bobs, 2]);
    expect(await homes()).toEqual([{ site: two, player: alice }]);
    expect(field((await batch("1"))[1], "code")).toBe("moved");
  });

  it("keeps the kept member's home where the kept yard was never placed, and places it there at its next claim", async () => {
    const { leaf, clock, claim, stored, homes } = await open();
    await claim(one);
    // Bob's yard, never placed, written after Alice's: the one kept.
    const yard = staged("mid");
    yard.at = T0;
    yard.seen = F.here(yard);
    clock.now += 60_000;
    await leaf.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${bob}, 'works', 1, ${F.FACTORY.encode(yard)}, ${clock.now})`,
    );
    await merged(leaf, bob, alice, clock.now);
    const unplaced = await stored();
    expect([F.landsNamed(unplaced?.state ?? ""), unplaced?.placed]).toEqual([[], 2]);
    expect(await homes()).toEqual([{ site: one, player: alice }]);
    expect(await claim(one)).toEqual([200, { site: one }]);
    const placed = await stored();
    expect([F.landsNamed(placed?.state ?? "").length, placed?.placed]).toEqual([1, 3]);
    expect(await homes()).toEqual([{ site: one, player: alice }]);
  });
});

describe("a member's first yard, with the world open", () => {
  it("is made at their first take, on the site's new yard's land: until then Leaf answers that there is none", async () => {
    const { send, claim, stored, batch, yardOf } = await open();
    expect(await send("GET", "/v1/game/play/works", bob)).toEqual([409, expect.objectContaining({ code: "no_yard" })]);
    expect(await batch(null, bob)).toEqual([409, expect.objectContaining({ code: "no_yard" })]);
    expect(await stored(bob)).toBeUndefined();
    expect(await claim(one, bob)).toEqual([200, { site: one }]);
    const made = await yardOf(bob);
    expect([made !== null && natural(made.land), made && F.reachedPlots(made)]).toEqual([true, ["yard"]]);
    expect(field((await send("GET", "/v1/game/play/works", bob))[1], "on")).toBe("1");
  });

  it("is not made by a take that is refused: the next open still answers that there is none, and nothing is written", async () => {
    const { leaf, send, claim, stored } = await open();
    expect(await claim(one)).toEqual([200, { site: one }]);
    expect(await claim(one, bob)).toEqual([409, expect.objectContaining({ code: "taken" })]);
    expect(await send("GET", "/v1/game/play/works", bob)).toEqual([409, expect.objectContaining({ code: "no_yard" })]);
    const lands = await leaf.query((sql) => sql`SELECT id FROM works_lands`);
    expect([await stored(bob), lands.length]).toEqual([undefined, 1]);
  });

  it("moves again to another site's new yard's land, nothing built but its depot", async () => {
    const { claim, stored, yardOf } = await open();
    await claim(one, bob);
    const first = await yardOf(bob);
    expect(await claim(two, bob)).toEqual([200, { site: two }]);
    const moved = await yardOf(bob);
    if (first === null || moved === null) throw new Error("Bob's yard does not read on its land");
    expect([natural(moved.land), moved.land.id === first.land.id, F.reachedPlots(moved)]).toEqual([
      true,
      false,
      ["yard"],
    ]);
    expect([moved.seed, (await stored(bob))?.placed]).toEqual([first.seed, 2]);
  });

  it("still as made on the guild land, takes a new yard's land at its first take, its depot on the land's and the rest kept", async () => {
    const { leaf, claim, yardOf } = await open();
    const made = F.create({ seed: 31 });
    made.at = T0;
    made.seen = F.here(made);
    await leaf.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${bob}, 'works', 1, ${F.FACTORY.encode(made)}, ${T0})`,
    );
    expect(await claim(one, bob)).toEqual([200, { site: one }]);
    const y = await yardOf(bob);
    if (y === null) throw new Error("Bob's yard does not read on its land");
    const [x, z] = y.land.depot;
    expect([natural(y.land), y.kind[z * y.land.w + x], y.seed, y.done.length]).toEqual([true, F.DEPOT, 31, 0]);
  });

  it("with pieces of its own, is laid round what it built: no guild plot but its yard plot, at least as much land owned", async () => {
    const { claim, yardOf } = await open();
    const was = staged("mid");
    const owned = was.plots.reduce((n, p) => n + (was.land.plots[p]?.tiles ?? 0), 0);
    expect(await claim(one)).toEqual([200, { site: one }]);
    const y = await yardOf(alice);
    if (y === null) throw new Error("Alice's yard does not read on its land");
    const ownsNow = y.plots.reduce((n, p) => n + (y.land.plots[p]?.tiles ?? 0), 0);
    expect([natural(y.land), ownsNow >= owned, y.kind.filter((k) => k !== F.NONE).length]).toEqual([
      true,
      true,
      was.kind.filter((k) => k !== F.NONE).length,
    ]);
  });

  it("is made on the guild land at the first open as today while the world is shut", async () => {
    const { send, stored } = await open({}, true);
    expect((await send("GET", "/v1/game/play/works", bob))[0]).toBe(200);
    expect(F.landsNamed((await stored(bob))?.state ?? "x")).toEqual([]);
  });
});

describe("a site the land maker cannot make a yard's land on", () => {
  // Site one drowned: none of it is ground a yard's land is laid on.
  const ground = worldGround(world.size);
  const place = world.sites.findIndex((s) => s.id === one);
  const site = world.sites[place];
  const drowned = Uint8Array.from(ground.ground);
  const water = GROUNDS.indexOf("water");
  for (let y = site?.y ?? 0; y < (site?.y ?? 0) + (site?.h ?? 0); y++)
    for (let x = site?.x ?? 0; x < (site?.x ?? 0) + (site?.w ?? 0); x++) drowned[y * world.size + x] = water;

  it("is refused for a new yard and a grown one alike, in the land maker's own words (`no_room`)", () => {
    if (site === undefined) throw new Error("no site one");
    const made = F.create({ seed: 1 });
    const refused = placing({ ...ground, ground: drowned }, site, place, F.FACTORY.encode(made), new Map());
    expect(refused).toEqual({ refused: "no_room", why: expect.stringContaining("no room") });
    // Its yard box still holds a built yard's stamp (`fits`), so the land maker is asked, and refuses in its own words.
    const yard = staged("mid");
    expect(placing({ ...ground, ground: drowned }, site, place, F.FACTORY.encode(yard), new Map())).toEqual({
      refused: "no_room",
      why: "This site has no room for your yard.",
    });
  });
});

describe("a first home's land as the page shows it (`siteLandText`, the page's site-land worker)", () => {
  it("is the land the take gives a new yard, to the byte, for every home site the take lays one on", () => {
    const ground = worldGround(world.size);
    const homes = world.sites.flatMap((site, place) => (site.kind === "home" ? [{ site, place }] : [])).slice(0, 6);
    expect(homes.length).toBe(6);
    for (const { site, place } of homes) {
      const take = placing(ground, site, place, F.FACTORY.encode(F.create({ seed: 1 })), new Map());
      const shown = siteLandText(ground, site, place, null);
      if ("refused" in take) expect(shown).toEqual({ refused: take.why });
      else expect(shown).toEqual({ text: take.record.body });
    }
  });
});

describe("a site's land", () => {
  it("is made on the site's outline (sites.png), as the first check judges it: no plot off it", () => {
    const ground = worldGround(world.size);
    const outline = readGrey(
      readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/sites.png"))),
    ).bytes;
    const off = [one, two].map((id) => {
      const place = world.sites.findIndex((s) => s.id === id);
      const site = world.sites[place];
      if (site === undefined) throw new Error(`no site ${id}`);
      const made = placing(ground, site, place, F.FACTORY.encode(F.create({ seed: 1 })), new Map());
      if (!("record" in made)) throw new Error(`site ${id} refused: ${made.why}`);
      const land = F.landFromRecord(made.record.body, made.record.id);
      if (land === null) throw new Error(`site ${id}'s land does not read`);
      expect([land.w, land.h]).toEqual([site.w, site.h]);
      let n = 0;
      land.plot.forEach((p, i) => {
        const t = (site.y + Math.floor(i / land.w)) * world.size + site.x + (i % land.w);
        if (p !== F.NONE && outline[t] !== place + 1) n++;
      });
      return n;
    });
    expect(off).toEqual([0, 0]);
  });
});
