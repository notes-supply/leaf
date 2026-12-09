import { afterEach, describe, expect, it } from "bun:test";

import { playerId } from "@sequoia-leaf/core";
import { FACTORY, here } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import { GAMES } from "../src/play/games.ts";
import { type JobTimes, Play } from "../src/play/service.ts";
import { TEND_AFTER } from "../src/play/tending.ts";
import { fakeBackend, steadyDice, testLeaf } from "./support.ts";
import { until } from "./waits.ts";

const T0 = Date.UTC(2026, 11, 9, 12);
const alice = playerId("10000000-0000-0000-0000-000000000001");
const asAlice = { playerId: alice, guest: false };

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((leaf) => leaf.dispose()));
});

function leafWith(keeping: boolean, watchedMs = 75_000) {
  const clock = { now: T0 };
  const jobs: JobTimes[] = [];
  const keptLive = keeping ? { keptLive: { everyMs: 5, watchedMs } } : {};
  const fakes = { dice: steadyDice(7), meter: (times: JobTimes) => void jobs.push(times), ...keptLive };
  // On a catch-up worker, as production runs: a keep must not become a catch-up, which writes.
  const leaf = testLeaf(clock, fakeBackend().fetcher, { playWorkers: 1 }, fakes);
  leaves.push(leaf);
  return { clock, leaf, jobs };
}
type Leaf = ReturnType<typeof leafWith>["leaf"];

function keep(leaf: Leaf) {
  const yard = staged("mid");
  yard.seen = here(yard);
  yard.at = T0;
  return leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at)
      VALUES (${alice}, 'works', 1, ${FACTORY.encode(yard)}, ${T0}, ${T0 + TEND_AFTER})
    `,
  );
}

const revOf = async (leaf: Leaf) =>
  (await leaf.query<{ rev: number }>((sql) => sql`SELECT rev FROM play_state WHERE player_id = ${alice}`))[0]?.rev;
const open = (leaf: Leaf) => leaf.run(Play.use((play) => play.open(asAlice, GAMES.works)));
const send = (leaf: Leaf) => leaf.run(Play.use((play) => play.send(asAlice, GAMES.works, [])));
const sweep = (leaf: Leaf) => leaf.run(Play.use((play) => Effect.flatten(play.tend([GAMES.works]))));
const keeps = (jobs: readonly JobTimes[]) => jobs.filter((job) => job.kind === "keep").length;

describe("a yard kept live", () => {
  it("runs on in memory while a page has asked for it, unwritten, so a command meets it no further behind than the last keep", async () => {
    const { clock, leaf, jobs } = leafWith(true);
    await keep(leaf);
    await open(leaf);
    const rev = await revOf(leaf);
    clock.now = T0 + 30_000;
    await until(() => keeps(jobs) >= 3, "three keeps");
    expect(await revOf(leaf)).toBe(rev);
    await send(leaf);
    expect(jobs.findLast((job) => job.kind === "batch")?.behind).toBe(0);

    // Without keeping, the same command runs the 30 seconds itself.
    const without = leafWith(false);
    await keep(without.leaf);
    await open(without.leaf);
    without.clock.now = T0 + 30_000;
    await send(without.leaf);
    expect(without.jobs.findLast((job) => job.kind === "batch")?.behind).toBe(30_000);
  });

  it("is let go once no page has asked for it for a while and nobody is in its room", async () => {
    const { clock, leaf, jobs } = leafWith(true, 1000);
    await keep(leaf);
    await open(leaf);
    clock.now = T0 + 500;
    await until(() => keeps(jobs) >= 1, "a keep");
    clock.now = T0 + 5000;
    await Bun.sleep(50);
    const kept = keeps(jobs);
    await Bun.sleep(50);
    expect(keeps(jobs)).toBe(kept);
  });

  it("is written by the sweep about a minute after it was last written, never by a keep", async () => {
    const { clock, leaf, jobs } = leafWith(true);
    await keep(leaf);
    await open(leaf);
    clock.now = T0 + TEND_AFTER - 1;
    await until(() => keeps(jobs) >= 2, "two keeps");
    await sweep(leaf);
    expect(await revOf(leaf)).toBe(1);
    clock.now = T0 + TEND_AFTER + 1;
    await sweep(leaf);
    expect(await revOf(leaf)).toBe(2);
    expect(TEND_AFTER).toBeLessThanOrEqual(60_000);
  });
});
