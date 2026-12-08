/**
 * A page's read of a yard catching up (`catching.ts`'s `readingOf`): answered by one deadline, counted
 * from when it came, whatever it waits on; a member who waits through a sweep's catch-up sees their
 * yard caught up once, and what they are told only rises across their whole wait; and only a page that
 * says it takes `catching_up` (`CATCHING_UP`) is told it, any other read held until it is answered.
 */
import { afterEach, describe, expect, it } from "bun:test";

import { CATCHING_UP, type PlayerId, playerId } from "@sequoia-leaf/core";
import { FACTORY, here, type Yard } from "@sequoia-leaf/factory";
import { saved, staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import { type Behind, type CatchupPace, noLower } from "../src/play/catching.ts";
import type { Catchups } from "../src/play/catchup.ts";
import { GAMES } from "../src/play/games.ts";
import { Play } from "../src/play/service.ts";
import type { PlayStore } from "../src/play/store.ts";
import { TEND_AFTER } from "../src/play/tending.ts";
import { fakeBackend, HOUR, sessionOf, steadyDice, testLeaf } from "./support.ts";
import { until } from "./waits.ts";
import { slicesWatched } from "./warm-workers.ts";

/** Sunday 6 December 2026, noon UTC. */
const T0 = Date.UTC(2026, 11, 6, 12);
const alice = playerId("10000000-0000-0000-0000-000000000001");
const other = playerId("00000000-0000-4000-8000-00000000077e");

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((leaf) => leaf.dispose()));
});

/** A Leaf with `workers` catch-up workers at `pace`, its clock in hand, which catch-up each slice was of, and a store `play` steps between. */
function leafWith(
  pace: Partial<CatchupPace>,
  workers = 1,
  play?: (real: PlayStore["Service"]) => PlayStore["Service"],
) {
  const clock = { now: T0 };
  const slices: { readonly player: PlayerId; readonly id: number; readonly toward: number }[] = [];
  const catchup = (real: Catchups | null): Catchups | null =>
    real &&
    slicesWatched(real, (ask, slice) =>
      Effect.andThen(
        Effect.sync(() => slices.push({ player: ask.player, id: ask.id, toward: ask.at })),
        slice,
      ),
    );
  const { fetcher } = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")) });
  const fakes = { dice: steadyDice(7), catchup, pace, ...(play ? { play } : {}) };
  const leaf = testLeaf(clock, fetcher, { playWorkers: workers }, fakes);
  leaves.push(leaf);
  return { clock, leaf, slices };
}
type Leaf = ReturnType<typeof leafWith>["leaf"];

/** Keeps the large staged yard as `player`'s, its owner gone at `T0`, due a tend at `due`. */
function keep(leaf: Leaf, player: PlayerId, due = T0 + TEND_AFTER) {
  const yard = staged("large");
  yard.seen = here(yard);
  yard.at = T0;
  const state = FACTORY.encode(yard);
  return leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at)
      VALUES (${player}, 'works', 1, ${state}, ${T0}, ${due})
    `,
  );
}

/** Keeps a yard as `player`'s, its owner gone at `T0`, due a tend as a batch would have it. */
function keepText(leaf: Leaf, player: PlayerId, yard: Yard) {
  yard.seen = here(yard);
  yard.at = T0;
  const state = FACTORY.encode(yard);
  return leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at)
      VALUES (${player}, 'works', 1, ${state}, ${T0}, ${T0 + TEND_AFTER})
    `,
  );
}

const sweep = (leaf: Leaf) => leaf.run(Play.use((play) => Effect.flatten(play.tend([GAMES.works]))));
const read = (leaf: Leaf) => leaf.run(Play.use((play) => play.read({ playerId: alice, guest: false }, GAMES.works)));
/** A read timed: its answer, and how long it took in milliseconds. */
async function timed<A>(asking: Promise<A>): Promise<{ readonly answer: A; readonly ms: number }> {
  const began = performance.now();
  const answer = await asking;
  return { answer, ms: performance.now() - began };
}

/** How far along a read was told its catch-up is, as a share of all of it. */
const share = (one: Behind) => (one.of === 0 ? 0 : one.done / one.of);

/** A store that reads a yard a second and a half late. */
const late = (real: PlayStore["Service"]): PlayStore["Service"] => ({
  ...real,
  read: (player, game) => Effect.andThen(Effect.sleep(1500), real.read(player, game)),
});

/** The member's read of their yard over the route, with the header that says the page takes `catching_up`, or without. */
const ask = (leaf: Leaf, takes: boolean) =>
  leaf.app().request("/v1/game/play/works", {
    headers: { Cookie: "seq_session=alice-token", ...(takes ? { [CATCHING_UP.header]: CATCHING_UP.value } : {}) },
  });

describe("a read of a yard catching up", () => {
  it("is answered by one deadline through a sweep's catch-up, the yard caught up once and what it is told only rising", async () => {
    // A tenth of a second a slice, and four tenths to answer: the large yard's catch-up takes several deadlines.
    const pace = { sliceMs: 100, answerMs: 400 };
    const { clock, leaf, slices } = leafWith(pace);
    await keep(leaf, alice);
    // Leaf back seven hours on (the yard runs eight while its owner is away): the sweep takes the yard.
    clock.now = T0 + 7 * HOUR;
    const swept = sweep(leaf);
    await until(() => slices.length > 0, "the sweep's first slice");
    // The member's page asks, and asks again once answered, half a minute of Leaf's clock passing between asks.
    const told: Behind[] = [];
    let longest = 0;
    for (let asks = 0; asks < 200; asks++) {
      // oxlint-disable-next-line no-await-in-loop -- a page asks again once answered
      const { answer, ms } = await timed(read(leaf));
      longest = Math.max(longest, ms);
      if (answer.status !== "catching") {
        expect(answer.status).toBe("open");
        break;
      }
      told.push(answer);
      clock.now += 30_000;
    }
    await swept;
    // Every read answered within its deadline and a slice (and a margin for a loaded machine).
    expect(longest, `the longest read took ${Math.round(longest)} ms`).toBeLessThan(pace.answerMs + pace.sliceMs + 300);
    // One catch-up of the yard, however long it was waited on.
    expect(new Set(slices.filter((one) => one.player === alice).map((one) => one.id)).size).toBe(1);
    // What the member was told only rose: done, of, and done over of.
    const rose = told.every(
      (one, k) =>
        k === 0 ||
        (one.done >= (told[k - 1]?.done ?? 0) &&
          one.of >= (told[k - 1]?.of ?? 0) &&
          share(one) >= share(told[k - 1] ?? one)),
    );
    expect([told.length > 1, rose]).toEqual([true, true]);
  }, 120_000);

  it("is answered by its deadline with nothing catching up, however slow what it waits on is", async () => {
    // A store that reads the yard late, and no catch-up workers.
    const { clock, leaf } = leafWith({ answerMs: 300 }, 0, late);
    await keep(leaf, alice, T0 + 365 * 24 * HOUR);
    await keep(leaf, other, T0 + 365 * 24 * HOUR);
    clock.now = T0 + 60_000;
    const told = await timed(read(leaf));
    expect(told.answer).toEqual({ status: "catching", done: 0, of: 0, ahead: 0 });
    expect(told.ms).toBeLessThan(300 + 300);
    // An open, which no page reads (asked from inside Leaf), is held until it is answered, as before.
    const held = await timed(leaf.run(Play.use((play) => play.open({ playerId: other, guest: false }, GAMES.works))));
    expect([held.answer.status, held.ms >= 1500]).toEqual(["open", true]);
  }, 60_000);
});

describe("a catch-up waited on, against the jobs in its line", () => {
  it("does a command sent while a waited-on sweep runs on at the moment it came, no slice past it", async () => {
    const { clock, leaf, slices } = leafWith({ sliceMs: 2, answerMs: 60 });
    await keepText(leaf, alice, saved("v8-whole"));
    clock.now = T0 + 20 * HOUR;
    const swept = sweep(leaf);
    await until(() => slices.length > 0, "the first slice");
    // The member's page waits, Leaf's clock moving on: the sweep runs on toward their now.
    for (let k = 0; k < 3; k++) {
      // oxlint-disable-next-line no-await-in-loop -- a page asks again once answered
      await read(leaf);
      clock.now += 60_000;
    }
    const came = clock.now;
    const sent = leaf.run(
      Play.use((play) =>
        play.send({ playerId: alice, guest: false }, GAMES.works, [{ id: "c1", do: "collect", tick: 1e12 }]),
      ),
    );
    for (let k = 0; k < 6; k++) {
      clock.now += 60_000;
      // oxlint-disable-next-line no-await-in-loop -- a page asks again once answered
      await read(leaf);
    }
    const batch = await sent;
    await swept;
    expect([batch.status, batch.status === "done" ? batch.now : 0]).toEqual(["done", came]);
    expect(Math.max(...slices.filter((one) => one.player === alice).map((one) => one.toward))).toBeLessThanOrEqual(
      came,
    );
  }, 120_000);

  it("does a change whose caller has gone during its own catch-up at its own moment, never past it", async () => {
    const { clock, leaf, slices } = leafWith({ sliceMs: 2, answerMs: 60 });
    await keepText(leaf, alice, saved("v8-whole"));
    clock.now = T0 + 10 * HOUR;
    const seen: { at: number; yardAt: number }[] = [];
    // A change (as an outpost taken, a route joined) whose caller gives up a moment after asking.
    const change = leaf.run(
      Effect.raceFirst(
        Play.use((play) =>
          play.change({ playerId: alice, guest: false }, GAMES.works, (now) =>
            Effect.sync(() => {
              const y = now.text === null ? null : FACTORY.decode(now.text);
              seen.push({ at: now.at, yardAt: y?.at ?? -1 });
              return { answer: "looked" };
            }),
          ),
        ),
        Effect.as(Effect.sleep(150), "gone"),
      ),
    );
    await until(() => slices.length > 0, "the first slice");
    // The owner's page waits on the yard meanwhile, Leaf's clock moving on.
    for (let k = 0; k < 40 && seen.length === 0; k++) {
      clock.now += 10 * 60_000;
      // oxlint-disable-next-line no-await-in-loop -- a page asks again once answered
      await read(leaf);
    }
    expect(await change).toBe("gone");
    await until(() => seen.length > 0, "the change done");
    // Done on the yard at its own moment: the yard a tend's lead behind it (`LEAD`, 3 s), never further on.
    expect((seen[0]?.yardAt ?? 0) - (seen[0]?.at ?? 0)).toBeLessThanOrEqual(3000);
  }, 120_000);
});

describe("what a member waiting is told", () => {
  it("never says less of the whole than it said before, in the page's own words", () => {
    const h = 3_600_000;
    // "9 of 24 hours", then the yard's target moving on faster than it runs: "9 of 25" would say less.
    expect(noLower({ done: 9.2 * h, of: 24 * h }, { done: 9.5 * h, of: 25 * h })).toEqual({
      done: 9.2 * h,
      of: 24 * h,
    });
    // Once it says no less: told.
    expect(noLower({ done: 9.2 * h, of: 24 * h }, { done: 12 * h, of: 25 * h })).toEqual({ done: 12 * h, of: 25 * h });
    // From minutes to hours: "45 of 110 minutes", then "0 of 2 hours" would say less; "1 of 2 hours" does not.
    const m = 60_000;
    expect(noLower({ done: 45 * m, of: 110 * m }, { done: 50 * m, of: 125 * m })).toEqual({
      done: 45 * m,
      of: 110 * m,
    });
    expect(noLower({ done: 45 * m, of: 110 * m }, { done: 61 * m, of: 125 * m })).toEqual({
      done: 61 * m,
      of: 125 * m,
    });
    // Nothing told yet: whatever comes.
    expect(noLower({ done: 0, of: 0 }, { done: m, of: 40 * m })).toEqual({ done: m, of: 40 * m });
  });
});

describe("only a page that takes catching_up is told it", () => {
  it("answers a page that says so 202, asking it again in 2 seconds, and holds one that does not until its yard opens", async () => {
    const { clock, leaf, slices } = leafWith({ sliceMs: 20, answerMs: 50 });
    await keep(leaf, alice);
    await keep(leaf, other, T0 + TEND_AFTER - 1);
    clock.now = T0 + 7 * HOUR;
    // The other yard holds the worker; alice's waits behind it.
    const swept = sweep(leaf);
    await until(() => slices.some((one) => one.player === other), "the other yard on the worker");
    const told = await ask(leaf, true);
    expect([told.status, told.headers.get("retry-after")]).toEqual([202, "2"]);
    expect(await told.json()).toMatchObject({ code: "catching_up", catchingUp: { done: 0, of: 0 } });
    // A page from before, which takes a 202 as no state at all, is answered once the yard is caught up.
    const held = await ask(leaf, false);
    expect(held.status).toBe(200);
    await swept;
  }, 120_000);
});
