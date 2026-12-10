import { afterEach, describe, expect, it } from "bun:test";

import { LIVE_VERSION, type PlayerId, playerId } from "@sequoia-leaf/core";
import { FACTORY, here } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import { Watchers } from "../src/live/watchers.ts";
import type { Catchups } from "../src/play/catchup.ts";
import { GAMES, type Played } from "../src/play/games.ts";
import { type JobTimes, Play } from "../src/play/service.ts";
import type { PlayStore } from "../src/play/store.ts";
import { TEND_AFTER } from "../src/play/tending.ts";
import { fakeBackend, steadyDice, testLeaf } from "./support.ts";
import { until } from "./waits.ts";
import { slicesWatched } from "./warm-workers.ts";

const T0 = Date.UTC(2026, 11, 9, 12);
const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const carol = playerId("10000000-0000-0000-0000-000000000003");
const dave = playerId("10000000-0000-0000-0000-000000000004");

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((leaf) => leaf.dispose()));
});

interface Options {
  readonly keeping?: boolean;
  readonly watchedMs?: number;
  readonly most?: number;
  readonly msASecond?: number;
  readonly gapMs?: number;
  readonly everyMs?: number;
}

/** A Leaf with a catch-up worker, as production runs one: a keep must never become a catch-up, which writes. */
function leafWith({
  keeping = true,
  watchedMs = 75_000,
  most = 64,
  msASecond = 1000,
  gapMs = 3_600_000,
  everyMs = 5,
}: Options = {}) {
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
  const keptLive = keeping ? { keptLive: { everyMs, watchedMs, most, msASecond, gapMs } } : {};
  const fakes = { dice: steadyDice(7), meter: (times: JobTimes) => void jobs.push(times), play, catchup, ...keptLive };
  const leaf = testLeaf(clock, fakeBackend().fetcher, { playWorkers: 1 }, fakes);
  leaves.push(leaf);
  return { clock, leaf, jobs, counted };
}
type Leaf = ReturnType<typeof leafWith>["leaf"];

function keep(leaf: Leaf, player: PlayerId = alice, stage: "mid" | "large" = "mid") {
  const yard = staged(stage);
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
const visit = (leaf: Leaf, player: PlayerId, by: PlayerId) =>
  leaf.run(Play.use((play) => play.visit(player, GAMES.works, as(by))));
const piecesIn = (text: string | undefined) => FACTORY.decode(text ?? "")?.kind.filter((k) => k !== 255).length;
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
  it("spends at most its budget of simulation: one spent, nothing newly kept, and those left behind past the gap let go to the workers", async () => {
    // A budget smaller than any keep that runs anything: one such keep spends it, for good.
    const { clock, leaf, jobs, counted } = leafWith({ msASecond: 1e-6, gapMs: 20_000, everyMs: 200 });
    for (const player of [alice, bob, carol]) {
      // oxlint-disable-next-line no-await-in-loop -- one after another
      await keep(leaf, player);
      // oxlint-disable-next-line no-await-in-loop -- one after another
      await open(leaf, player);
    }
    // Eight seconds for each to run (the Works runs to `LEAD`, 3 s, short of now): a keep with nothing to run spends nothing.
    clock.now = T0 + 8000;
    const spending = () => jobs.filter((job) => job.kind === "keep" && job.simulated > 0);
    await until(() => spending().length > 0, "a keep that spends");
    await keep(leaf, dave);
    await open(leaf, dave);
    await Bun.sleep(500);
    expect([spending().length, keepsOf(jobs, dave)]).toEqual([1, 0]);
    clock.now = T0 + 40_000;
    await Bun.sleep(500);
    const kept = jobs.filter((job) => job.kind === "keep").length;
    await Bun.sleep(500);
    expect(jobs.filter((job) => job.kind === "keep").length).toBe(kept);
    clock.now = T0 + TEND_AFTER + 1;
    const slices = counted.workerSlices;
    await sweep(leaf);
    expect(counted.workerSlices).toBeGreaterThan(slices);
    expect([(await stored(leaf, alice))?.rev, (await stored(leaf, dave))?.rev]).toEqual([2, 2]);
  });

  it("whose stored row changed outside Play (a merge, another Leaf) is written from the new row by the next command", async () => {
    const { clock, leaf, jobs } = leafWith();
    await keep(leaf);
    await open(leaf);
    const large = staged("large");
    large.seen = here(large);
    large.at = T0;
    await leaf.query(
      (sql) => sql`UPDATE play_state SET rev = rev + 1, state = ${FACTORY.encode(large)} WHERE player_id = ${alice}`,
    );
    clock.now = T0 + 5000;
    const keeps = keepsOf(jobs);
    await until(() => keepsOf(jobs) >= keeps + 2, "keeps on the old copy");
    await send(leaf);
    const after = await stored(leaf);
    expect([after?.rev, piecesIn(after?.state)]).toEqual([3, piecesIn(FACTORY.encode(large))]);
  });

  it("let go and pushed out of the copies is caught up by the sweep on the workers, as without keeping", async () => {
    const { clock, leaf, counted } = leafWith({ watchedMs: 1000 });
    await keep(leaf);
    await open(leaf);
    clock.now = T0 + TEND_AFTER + 1;
    await Bun.sleep(50);
    const slices = counted.workerSlices;
    await sweep(leaf);
    expect([(await stored(leaf))?.rev, counted.workerSlices > slices]).toEqual([2, true]);
  });

  it("visited is kept only while somebody is in its room, and never ahead of a member's own", async () => {
    const { clock, leaf, jobs } = leafWith({ most: 1 });
    await keep(leaf, alice);
    await keep(leaf, bob);
    await visit(leaf, alice, bob);
    clock.now = T0 + 1000;
    await Bun.sleep(50);
    expect(keepsOf(jobs, alice)).toBe(0);
    const room = GAMES.works.room(alice) ?? "";
    await leaf.run(
      Watchers.use((watchers) => Effect.sync(() => watchers.hear(room, { send: () => true, connection: () => null }))),
    );
    await visit(leaf, alice, bob);
    await until(() => keepsOf(jobs, alice) >= 2, "kept while somebody is in its room");
    await open(leaf, bob);
    await until(() => keepsOf(jobs, bob) >= 2, "a member's own yard takes the visited one's place");
    const visited = keepsOf(jobs, alice);
    await Bun.sleep(50);
    expect(keepsOf(jobs, alice)).toBe(visited);
  });

  it("whose rules fail during a keep drops its copy, and is not kept until a job loads it again", async () => {
    const fault = { armed: false };
    const faulty: Played = {
      ...GAMES.works,
      read: (text, postcard) => {
        const held = GAMES.works.read(text, postcard);
        return (
          held && {
            ...held,
            run: (ctx, more, command) => {
              if (fault.armed) throw new Error("a fault in the yard's rules");
              return held.run(ctx, more, command);
            },
          }
        );
      },
    };
    const { clock, leaf, jobs, counted } = leafWith();
    await keep(leaf);
    await leaf.run(Play.use((play) => play.open(as(alice), faulty)));
    clock.now = T0 + 2000;
    fault.armed = true;
    await until(() => keepsOf(jobs) >= 1, "the failing keep");
    await Bun.sleep(100);
    const keeps = keepsOf(jobs);
    await Bun.sleep(100);
    expect([keepsOf(jobs), counted.writes, counted.workerSlices]).toEqual([keeps, 0, 0]);
  });
});
