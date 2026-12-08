/**
 * After an outage every yard is behind at once: Leaf's sweep puts a tend in each one's line, and its
 * one catch-up worker (`LEAF_PLAY_WORKERS`, production's one) takes them a slice at a time
 * (`catching.ts`). Held here, through Leaf, with the rules' own yards: a member who opens the Works
 * does not stand behind a large yard's catch-up already on the worker; members waiting take turns
 * smallest first; and a member whose page stops asking goes back to the sweep, with what their
 * slices did kept.
 */
import { afterEach, describe, expect, it } from "bun:test";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import { FACTORY, here, type Yard } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import type { CatchupPace } from "../src/play/catching.ts";
import type { Catchups } from "../src/play/catchup.ts";
import { GAMES } from "../src/play/games.ts";
import { Play } from "../src/play/service.ts";
import { TEND_AFTER } from "../src/play/tending.ts";
import { fakeBackend, HOUR, steadyDice, testLeaf } from "./support.ts";
import { until } from "./waits.ts";
import { slicesWatched } from "./warm-workers.ts";

/** Sunday 6 December 2026, noon UTC. */
const T0 = Date.UTC(2026, 11, 6, 12);
const large = playerId("00000000-0000-4000-8000-00000000a7ce");
const small = playerId("00000000-0000-4000-8000-0000000005a1");
const other = playerId("00000000-0000-4000-8000-00000000077e");

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((leaf) => leaf.dispose()));
});

/** One slice on the worker: whose yard, when the worker took it and gave it back, and whether there was further to go. */
interface OnWorker {
  readonly player: PlayerId;
  readonly began: number;
  ended: number | null;
  further: boolean;
}

/** A Leaf with one catch-up worker at `pace`, its clock in hand, and each slice its worker did. */
function leafWith(pace: Partial<CatchupPace> = {}) {
  const clock = { now: T0 };
  const slices: OnWorker[] = [];
  const catchup = (real: Catchups | null): Catchups | null =>
    real &&
    slicesWatched(real, (ask, slice) =>
      Effect.suspend(() => {
        const mine: OnWorker = { player: ask.player, began: performance.now(), ended: null, further: true };
        slices.push(mine);
        return slice.pipe(
          Effect.tap((sliced) =>
            Effect.sync(() => {
              mine.further = sliced.status === "kept" && sliced.further;
            }),
          ),
          Effect.ensuring(
            Effect.sync(() => {
              mine.ended = performance.now();
            }),
          ),
        );
      }),
    );
  const leaf = testLeaf(clock, fakeBackend().fetcher, { playWorkers: 1 }, { dice: steadyDice(7), catchup, pace });
  leaves.push(leaf);
  /** When `player`'s catch-up ended: its last slice given back. */
  const endOf = (player: PlayerId) => slices.find((one) => one.player === player && !one.further)?.ended ?? null;
  /** How long `player`'s catch-up took on the worker, from its first slice taken to its last given back. */
  const tookOf = (player: PlayerId) =>
    (endOf(player) ?? Number.NaN) - (slices.find((one) => one.player === player)?.began ?? Number.NaN);
  return { clock, leaf, slices, endOf, tookOf };
}
type Leaf = ReturnType<typeof leafWith>["leaf"];

/** Keeps a yard as `player`'s, its owner gone at `at`, due a tend at `due` as a batch would have it. */
function keep(leaf: Leaf, player: PlayerId, yard: Yard, at: number, due: number) {
  yard.seen = here(yard);
  yard.at = at;
  const state = FACTORY.encode(yard);
  return leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at)
      VALUES (${player}, 'works', 1, ${state}, ${at}, ${due})
    `,
  );
}

const sweep = (leaf: Leaf) => leaf.run(Play.use((play) => Effect.flatten(play.tend([GAMES.works]))));
const open = (leaf: Leaf, player: PlayerId) =>
  leaf.run(Play.use((play) => play.open({ playerId: player, guest: false }, GAMES.works)));
const read = (leaf: Leaf, player: PlayerId) =>
  leaf.run(Play.use((play) => play.read({ playerId: player, guest: false }, GAMES.works)));
const storedRev = async (leaf: Leaf, player: PlayerId) =>
  (await leaf.query<{ rev: number }>((sql) => sql`SELECT rev FROM play_state WHERE player_id = ${player}`))[0]?.rev;

describe("catching up after an outage, on the one worker", () => {
  it("a member who opens does not stand behind all of a large yard's catch-up", async () => {
    const { clock, leaf, slices, endOf, tookOf } = leafWith();
    // The large yard (503 pieces) due first, so the sweep's first catch-up is its; a yard of 53 pieces, the members' median, after it.
    await keep(leaf, large, staged("large"), T0, T0 + TEND_AFTER - 1);
    await keep(leaf, small, staged("mid"), T0, T0 + TEND_AFTER);

    // Leaf back after eight hours down: the sweep puts a tend in each line, and the worker takes the large yard's.
    clock.now = T0 + 8 * HOUR;
    const swept = sweep(leaf);
    await until(() => slices.some((one) => one.player === large), "the large yard on the worker");

    // The member with the small yard opens the Works.
    const asked = performance.now();
    await open(leaf, small);
    const opened = performance.now();
    await swept;

    const said = `the open took ${Math.round(opened - asked)} ms; the large yard's catch-up ${Math.round(tookOf(large))} ms`;
    // Its open was answered while the large yard was still catching up, in a fraction of that catch-up.
    expect(opened < (endOf(large) ?? 0), said).toBe(true);
    expect((opened - asked) / tookOf(large), said).toBeLessThan(0.5);
  }, 120_000);

  it("members waiting take turns smallest first, whoever asked first", async () => {
    // Short slices, so that each yard takes many.
    const { clock, leaf, slices, endOf } = leafWith({ sliceMs: 10 });
    await keep(leaf, large, staged("large"), T0, T0 + TEND_AFTER);
    await keep(leaf, small, staged("mid"), T0, T0 + TEND_AFTER);
    clock.now = T0 + 8 * HOUR;

    // The member with the large yard opens first; the one with the small yard once the large one's catch-up has begun.
    const largeOpen = open(leaf, large);
    await until(() => slices.some((one) => one.player === large && one.ended !== null), "a slice of the large yard");
    await open(leaf, small);
    await largeOpen;

    // Both caught up in many slices, and the small yard's ended first, while the large yard's went on after it.
    const counts = [large, small].map((player) => slices.filter((one) => one.player === player).length);
    expect(Math.min(...counts)).toBeGreaterThan(1);
    expect((endOf(small) ?? Infinity) < (endOf(large) ?? 0)).toBe(true);
  }, 120_000);

  it("a member whose page stops asking goes back to the sweep, with what their slices did kept", async () => {
    // Short slices, and a read answered within a twentieth of a second.
    const pace = { sliceMs: 10, answerMs: 50 };
    const { clock, leaf, slices, endOf } = leafWith(pace);
    await keep(leaf, other, staged("large"), T0, T0 + TEND_AFTER - 1);
    await keep(leaf, large, staged("large"), T0, T0 + TEND_AFTER);
    clock.now = T0 + 8 * HOUR;

    // The sweep begins the other yard; then the member reads theirs, and their catch-up goes ahead of it.
    const swept = sweep(leaf);
    await until(() => slices.some((one) => one.player === other), "the other yard on the worker");
    const told = await read(leaf, large);
    expect(told.status).toBe("catching");
    await until(() => slices.filter((one) => one.player === large).length >= 3, "three slices of theirs");

    // The page is shut: ten seconds without an ask, and the member waits no more.
    clock.now += 10_001;
    const shut = performance.now();
    await swept;
    // At most the slice the worker had: then the other yard, begun first, to its end, before any more of theirs.
    const theirs = slices.filter((one) => one.player === large && one.began > shut && one.began < (endOf(other) ?? 0));
    expect(theirs.length).toBeLessThanOrEqual(1);
    // Their slices were kept as they went: the yard written more than once.
    expect(await storedRev(leaf, large)).toBeGreaterThan(3);
  }, 120_000);
});
