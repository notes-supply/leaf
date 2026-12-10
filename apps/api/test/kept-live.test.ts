import { afterEach, describe, expect, it } from "bun:test";

import { LIVE_VERSION, type PlayerId, playerId } from "@sequoia-leaf/core";
import { FACTORY, here } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import { Watchers } from "../src/live/watchers.ts";
import type { Catchups } from "../src/play/catchup.ts";
import { GAMES } from "../src/play/games.ts";
import { type JobTimes, Play } from "../src/play/service.ts";
import type { PlayStore } from "../src/play/store.ts";
import { TEND_AFTER } from "../src/play/tending.ts";
import { fakeBackend, steadyDice, testLeaf } from "./support.ts";
import { until } from "./waits.ts";
import { slicesWatched } from "./warm-workers.ts";

const T0 = Date.UTC(2026, 11, 9, 12);
const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((leaf) => leaf.dispose()));
});

interface Options {
  readonly keeping?: boolean;
  readonly watchedMs?: number;
  readonly most?: number;
}

/** A Leaf with a catch-up worker, as production runs one: a keep must never become a catch-up, which writes. */
function leafWith({ keeping = true, watchedMs = 75_000, most = 64 }: Options = {}) {
  const clock = { now: T0 };
  const jobs: JobTimes[] = [];
  const counted = { workerSlices: 0, writes: 0, refusing: 0 };
  const play = (real: PlayStore["Service"]): PlayStore["Service"] => ({
    ...real,
    write: (...args) =>
      Effect.andThen(
        Effect.sync(() => void counted.writes++),
        real.write(...args),
      ),
    // Armed, the next writes find the state moved on (`Lost`), as when another Leaf or a merge wrote it.
    isAt: (player, game, rev) =>
      counted.refusing > 0
        ? Effect.sync(() => {
            counted.refusing--;
            return false;
          })
        : real.isAt(player, game, rev),
  });
  const catchup = (real: Catchups | null) =>
    real &&
    slicesWatched(real, (_asked, slice) =>
      Effect.andThen(
        Effect.sync(() => void counted.workerSlices++),
        slice,
      ),
    );
  const keptLive = keeping ? { keptLive: { everyMs: 5, watchedMs, most, msASecond: 40 } } : {};
  const fakes = { dice: steadyDice(7), meter: (times: JobTimes) => void jobs.push(times), play, catchup, ...keptLive };
  const leaf = testLeaf(clock, fakeBackend().fetcher, { playWorkers: 1 }, fakes);
  leaves.push(leaf);
  return { clock, leaf, jobs, counted };
}
type Leaf = ReturnType<typeof leafWith>["leaf"];

function keep(leaf: Leaf, player: PlayerId = alice) {
  const yard = staged("mid");
  yard.seen = here(yard);
  yard.at = T0;
  return leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at)
      VALUES (${player}, 'works', 1, ${FACTORY.encode(yard)}, ${T0}, ${T0 + TEND_AFTER})
    `,
  );
}

const stored = async (leaf: Leaf, player: PlayerId = alice) =>
  (
    await leaf.query<{ rev: number; state: string }>(
      (sql) => sql`SELECT rev, state FROM play_state WHERE player_id = ${player}`,
    )
  )[0];
const as = (player: PlayerId) => ({ playerId: player, guest: false });
const open = (leaf: Leaf, player: PlayerId = alice) => leaf.run(Play.use((play) => play.open(as(player), GAMES.works)));
const send = (leaf: Leaf, player: PlayerId = alice) =>
  leaf.run(Play.use((play) => play.send(as(player), GAMES.works, [])));
const sweep = (leaf: Leaf) => leaf.run(Play.use((play) => Effect.flatten(play.tend([GAMES.works]))));
const keepsOf = (jobs: readonly JobTimes[], player: PlayerId = alice) =>
  jobs.filter((job) => job.kind === "keep" && job.player === player).length;
const lastBatch = (jobs: readonly JobTimes[]) => jobs.findLast((job) => job.kind === "batch");

describe("a yard kept live", () => {
  it("runs on in memory while a page has asked for it, unwritten, so a command meets it no further behind than the last keep", async () => {
    const { clock, leaf, jobs, counted } = leafWith();
    await keep(leaf);
    await open(leaf);
    const { rev } = (await stored(leaf)) ?? { rev: 0 };
    clock.now = T0 + 30_000;
    await until(() => keepsOf(jobs) >= 3, "three keeps");
    expect([(await stored(leaf))?.rev, counted.workerSlices]).toEqual([rev, 0]);
    await send(leaf);
    expect(lastBatch(jobs)?.behind).toBe(0);

    // Without keeping, the same command runs the 30 seconds itself.
    const without = leafWith({ keeping: false });
    await keep(without.leaf);
    await open(without.leaf);
    without.clock.now = T0 + 30_000;
    await send(without.leaf);
    expect(lastBatch(without.jobs)?.behind).toBe(30_000);
  });

  it("is let go once no page has asked for it for a while and nobody is in its room, but kept while somebody is", async () => {
    const { clock, leaf, jobs } = leafWith({ watchedMs: 1000 });
    await keep(leaf);
    await open(leaf);
    const room = GAMES.works.room(alice) ?? "";
    const unhear = await leaf.run(
      Watchers.use((watchers) =>
        Effect.sync(() => watchers.hear(room, { send: () => true, connection: () => null, speaks: LIVE_VERSION })),
      ),
    );
    clock.now = T0 + 5000;
    const before = keepsOf(jobs);
    await until(() => keepsOf(jobs) >= before + 3, "keeps while somebody is in the room");
    unhear();
    await Bun.sleep(50);
    const kept = keepsOf(jobs);
    await Bun.sleep(50);
    expect(keepsOf(jobs)).toBe(kept);
  });

  it("is written by the sweep about a minute after it was last written, never by a keep", async () => {
    const { clock, leaf, jobs } = leafWith();
    await keep(leaf);
    await open(leaf);
    clock.now = T0 + TEND_AFTER - 1;
    await until(() => keepsOf(jobs) >= 2, "two keeps");
    await sweep(leaf);
    expect((await stored(leaf))?.rev).toBe(1);
    clock.now = T0 + TEND_AFTER + 1;
    await sweep(leaf);
    expect((await stored(leaf))?.rev).toBe(2);
    expect(TEND_AFTER).toBeLessThanOrEqual(60_000);
  });

  it("whose copy lost writes let go is not kept: no keep reads it, asks a worker or writes, until a job loads it again", async () => {
    const { clock, leaf, jobs, counted } = leafWith();
    await keep(leaf);
    await open(leaf);
    clock.now = T0 + TEND_AFTER + 1;
    // Every try of the sweep's write is lost, so the tend gives up and its lane holds no copy.
    counted.refusing = 3;
    await sweep(leaf).catch(() => undefined);
    const after = { rev: (await stored(leaf))?.rev, writes: counted.writes, slices: counted.workerSlices };
    const keeps = keepsOf(jobs);
    await Bun.sleep(100);
    expect({ rev: (await stored(leaf))?.rev, writes: counted.writes, slices: counted.workerSlices }).toEqual(after);
    expect(keepsOf(jobs)).toBe(keeps);
    await open(leaf);
    await until(() => keepsOf(jobs) > keeps, "keeping again once a job loads it");
    const resumed = { writes: counted.writes, slices: counted.workerSlices, keeps: keepsOf(jobs) };
    await Bun.sleep(100);
    expect(keepsOf(jobs)).toBeGreaterThan(resumed.keeps);
    expect({ writes: counted.writes, slices: counted.workerSlices }).toEqual({
      writes: resumed.writes,
      slices: resumed.slices,
    });
  });

  it("is kept for at most `most` yards; one past it is not kept at all and is caught up as before", async () => {
    const { clock, leaf, jobs, counted } = leafWith({ most: 1 });
    await keep(leaf, alice);
    await keep(leaf, bob);
    await open(leaf, alice);
    await open(leaf, bob);
    clock.now = T0 + 30_000;
    await until(() => keepsOf(jobs, alice) >= 3, "alice kept");
    expect([keepsOf(jobs, bob), counted.workerSlices]).toEqual([0, 0]);
    await send(leaf, bob);
    expect(lastBatch(jobs)?.behind).toBe(30_000);
  });

  it("changes nothing a command then writes: a restart between keeps and the next write ends as no keeping does", async () => {
    const kept = leafWith();
    const not = leafWith({ keeping: false });
    for (const { leaf, clock } of [kept, not]) {
      // oxlint-disable-next-line no-await-in-loop -- each Leaf in turn
      await keep(leaf);
      // oxlint-disable-next-line no-await-in-loop -- each Leaf in turn
      await open(leaf);
      clock.now = T0 + 40_000;
    }
    await until(() => keepsOf(kept.jobs) >= 3, "keeps");
    await send(kept.leaf);
    await send(not.leaf);
    expect((await stored(kept.leaf))?.state).toBe((await stored(not.leaf))?.state);
  });
});
