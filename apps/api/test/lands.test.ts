/**
 * A yard on a land of its own, through Leaf (`docs/COUNTRY.md` 7.4 and 8): the records Leaf keeps
 * (`works_lands`, `LandRecords`) given to a yard as the play service reads it, on the serving thread
 * and on a catch-up worker, so that a command, a catch-up and a visit answer as the rules alone do;
 * a record read from the database once, however often the yards on it are read; a yard naming a
 * record Leaf does not have, an error that says so; and `GET /land/<id>`.
 */
import { afterEach, describe, expect, it } from "bun:test";

import { type Ctx, landPath, type PlayerId, playerId } from "@sequoia-leaf/core";
import { FACTORY, here, type Land, placeOn, readCommand, type Yard } from "@sequoia-leaf/factory";
import { placedLand } from "@sequoia-leaf/factory/review/placed.ts";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import type { Catchups } from "../src/play/catchup.ts";
import { GAMES } from "../src/play/games.ts";
import { LandRecords } from "../src/play/lands.ts";
import { recent } from "../src/play/recent.ts";
import { Play } from "../src/play/service.ts";
import { type SliceAsked, TEND_AFTER } from "../src/play/tending.ts";
import { fakeBackend, HOUR, type LogLine, MINUTE, steadyDice, testLeaf } from "./support.ts";
import { slicesWatched } from "./warm-workers.ts";

/** Sunday 6 December 2026, noon UTC. */
const T0 = Date.UTC(2026, 11, 6, 12);
const alice = playerId("00000000-0000-4000-8000-000000000a11");
const bob = playerId("00000000-0000-4000-8000-000000000b0b");
const carol = playerId("00000000-0000-4000-8000-0000000000c0");

/** The mid yard placed on the placed check's land (`placedLand`): the yard, its land, and the land's record. */
function placedMid(): { yard: Yard; land: Land; text: string } {
  const mid = staged("mid");
  const { land, text } = placedLand(mid);
  const did = placeOn(mid, land);
  if ("refused" in did) throw new Error(did.refused);
  return { yard: did.yard, land, text };
}

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((leaf) => leaf.dispose()));
});

/** A Leaf with one catch-up worker, its slices `sliceMs` long (as long as a whole catch-up unless given), its clock in hand, what it logs, and what its worker is asked. */
function leafWith(sliceMs = 600_000) {
  const clock = { now: T0 };
  const logged: LogLine[] = [];
  const asked: SliceAsked[] = [];
  const catchup = (real: Catchups | null): Catchups | null =>
    real &&
    slicesWatched(real, (ask, slice) =>
      Effect.andThen(
        Effect.sync(() => asked.push(ask)),
        slice,
      ),
    );
  const pace = { sliceMs };
  const leaf = testLeaf(
    clock,
    fakeBackend().fetcher,
    { playWorkers: 1 },
    { dice: steadyDice(7), logged, catchup, pace },
  );
  leaves.push(leaf);
  return { clock, leaf, logged, asked };
}
type Leaf = ReturnType<typeof leafWith>["leaf"];

/** Keeps a yard as `player`'s, written at `at`, its owner gone then, due a tend as a batch would have it. */
function keep(leaf: Leaf, player: PlayerId, yard: Yard, at = T0) {
  yard.seen = here(yard);
  yard.at = at;
  const state = FACTORY.encode(yard);
  return leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at)
      VALUES (${player}, 'works', 1, ${state}, ${at}, ${at + TEND_AFTER})
    `,
  );
}

const stored = async (leaf: Leaf, player: PlayerId) =>
  (
    await leaf.query<{ state: string; due_at: number | null }>(
      (sql) => sql`SELECT state, due_at FROM play_state WHERE player_id = ${player} AND game = 'works'`,
    )
  )[0];
const sweep = (leaf: Leaf) => leaf.run(Play.use((play) => Effect.flatten(play.tend([GAMES.works]))));
const open = (leaf: Leaf, player: PlayerId) =>
  leaf.run(Play.use((play) => play.open({ playerId: player, guest: false }, GAMES.works)));
const visit = (leaf: Leaf, player: PlayerId, caller: PlayerId) =>
  leaf.run(Play.use((play) => play.visit(player, GAMES.works, { playerId: caller, guest: false })));

/** What Leaf tells the rules of a moment, for `player`, as its running on is told it: no dice, nothing to earn. */
const ctxAt = (now: number, player: PlayerId = alice): Ctx => ({
  now,
  player: { id: player, guest: false },
  seed: 0,
  room: 0,
  awards: [],
  postcards: {},
});

/** A kept yard read on its land and brought to `now` by the rules alone, as Leaf brings one: run on, then opened. */
function rulesAt(text: string, land: Land, now: number): Yard {
  const y = FACTORY.decode(text, new Map([[land.id ?? "", land]]));
  if (!y) throw new Error("the yard does not read on its land");
  FACTORY.tend?.(y, ctxAt(now), () => true);
  return FACTORY.advance(y, ctxAt(now));
}

describe("a yard on a land of its own, played through Leaf", () => {
  // In one slice, and in slices of 2 ms: each slice is given the record.
  it.each([600_000, 2])(
    "is caught up on a worker in slices of %p ms, visited and commanded as the rules alone do it",
    async (sliceMs) => {
      const { clock, leaf, asked } = leafWith(sliceMs);
      const { yard, land, text } = placedMid();
      expect(await leaf.run(LandRecords.use((lands) => lands.keep(text, T0)))).toBe(land.id ?? "");
      await keep(leaf, alice, yard);
      const kept = (await stored(leaf, alice))?.state ?? "";

      // A catch-up, on the worker, given the record with the job: what it keeps is the rules' yard, run on and opened.
      clock.now = T0 + 2 * HOUR;
      await sweep(leaf);
      expect(new Set(asked.map((ask) => JSON.stringify(ask.records)))).toEqual(
        new Set([JSON.stringify({ [land.id ?? ""]: text })]),
      );
      const caught = (await stored(leaf, alice))?.state ?? "";
      expect(caught).not.toBe(kept);
      expect(caught).toBe(FACTORY.encode(rulesAt(kept, land, clock.now)));

      // A visit: what the visitor is shown is the rules' visit of the yard at that moment.
      clock.now += 5 * MINUTE;
      const visited = await visit(leaf, alice, bob);
      expect(visited).toMatchObject({ status: "open" });
      const shown = "view" in visited ? visited.view : null;
      expect(shown).toEqual(FACTORY.visit?.(rulesAt(caught, land, clock.now), ctxAt(clock.now, bob)));

      // A command: what Leaf keeps is the rules' yard with the command done.
      const sent = await leaf.run(
        Play.use((play) =>
          play.send({ playerId: alice, guest: false }, GAMES.works, [{ id: "c-1", do: "collect", tick: 0 }]),
        ),
      );
      expect(sent).toMatchObject({ status: "done" });
      const y = rulesAt(caught, land, clock.now);
      const command = readCommand({ do: "collect", tick: 0 });
      if (!command) throw new Error("collect does not read");
      const done = FACTORY.apply(y, command, ctxAt(clock.now));
      if ("refused" in done) throw new Error(done.refused);
      expect((await stored(leaf, alice))?.state).toBe(FACTORY.encode(done.state));
    },
  );

  it("reads a record from the database once, however often the yards on it are read", async () => {
    const { clock, leaf } = leafWith();
    const { yard, text } = placedMid();
    await leaf.run(LandRecords.use((lands) => lands.keep(text, T0)));
    await keep(leaf, alice, yard);
    await keep(leaf, bob, placedMid().yard);
    expect(await open(leaf, alice)).toMatchObject({ status: "open" });
    // Gone from the database, the record is still held: every read after the first is from memory.
    await leaf.query((sql) => sql`DELETE FROM works_lands`);
    clock.now = T0 + HOUR;
    expect(await open(leaf, bob)).toMatchObject({ status: "open" });
    expect(await visit(leaf, alice, carol)).toMatchObject({ status: "open" });
    await sweep(leaf);
    expect(await visit(leaf, bob, carol)).toMatchObject({ status: "open" });
    expect((await stored(leaf, alice))?.state).not.toBe(FACTORY.encode(yard));
  });

  it("does not read a yard that names a record Leaf does not have, and says which; it stays due", async () => {
    const { clock, leaf, logged, asked } = leafWith();
    const { yard, land } = placedMid();
    await keep(leaf, alice, yard);
    clock.now = T0 + HOUR;
    await sweep(leaf);
    // Not handed to the worker: the serving thread finds it does not read, and says why.
    expect(asked).toEqual([]);
    expect(await open(leaf, alice)).toEqual({ status: "unreadable" });
    expect(await visit(leaf, alice, bob)).toMatchObject({ status: "unreadable" });
    const said = logged.filter((line) => String(line.message).includes(`names the land record ${land.id}`));
    expect(said.length).toBeGreaterThan(0);
    expect(String(said[0]?.message)).toContain("which Leaf does not have; it is left as it is");
    expect((await stored(leaf, alice))?.due_at).toBe(T0 + TEND_AFTER);
  });
});

describe("what Leaf holds of records in memory", () => {
  it("is those asked for or kept last, at most so many: the one asked for longest ago goes first", () => {
    const held = recent<number>(2);
    held.set("a", 1);
    held.set("b", 2);
    expect(held.get("a")).toBe(1);
    held.set("c", 3);
    expect(["a", "b", "c"].map((key) => held.get(key) ?? null)).toEqual([1, null, 3]);
  });
});

describe("GET /land/<id>", () => {
  it("answers a record Leaf keeps, for good, to anybody; and 404 for any other", async () => {
    const { leaf } = leafWith();
    const app = leaf.app();
    leaves.push(app);
    const { land, text } = placedMid();
    const id = land.id ?? "";
    // The country is shut in the tests' settings: the table is empty, and every id is unknown.
    for (const asked of [id, "nothing", "a".repeat(64)]) {
      // oxlint-disable-next-line no-await-in-loop -- one request after another
      const res = await app.request(landPath(asked));
      expect([res.status, res.headers.get("cache-control")]).toEqual([404, "no-store"]);
    }
    await leaf.run(LandRecords.use((lands) => lands.keep(text, T0)));
    const res = await app.request(landPath(id));
    expect([res.status, res.headers.get("content-type"), res.headers.get("cache-control")]).toEqual([
      200,
      "application/json",
      "public, max-age=31536000, immutable",
    ]);
    expect(await res.text()).toBe(text);
    // Keeping it again changes nothing.
    expect(await leaf.run(LandRecords.use((lands) => lands.keep(text, T0 + HOUR)))).toBe(id);
    expect(await leaf.query((sql) => sql`SELECT made_at FROM works_lands`)).toEqual([{ made_at: T0 }]);
  });
});
