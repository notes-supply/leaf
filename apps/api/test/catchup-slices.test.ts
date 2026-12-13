import { describe, expect, it } from "bun:test";
import { join } from "node:path";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import { FACTORY } from "@sequoia-leaf/factory";
import { saved, staged, STAGES } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import type { Behind, CatchupPace } from "../src/play/catching.ts";
import type { Catchups } from "../src/play/catchup.ts";
import { GAMES } from "../src/play/games.ts";
import { Play } from "../src/play/service.ts";
import { TEND_AFTER } from "../src/play/tending.ts";
import { alice, kept, oneRun, T0 } from "./slice-yard.ts";
import { fakeBackend, HOUR, steadyDice, testLeaf } from "./support.ts";
import { until } from "./waits.ts";
import { slicesWatched } from "./warm-workers.ts";

function leafWith(pace: Partial<CatchupPace>, databasePath = ":memory:") {
  const clock = { now: T0 };
  const slices: {
    readonly player: PlayerId;
    readonly toward: number;
    readonly at: number | null;
    readonly further: boolean | null;
    readonly text: string | null;
  }[] = [];
  const catchup = (real: Catchups | null): Catchups | null =>
    real &&
    slicesWatched(real, (ask, slice) =>
      slice.pipe(
        Effect.tap((sliced) =>
          Effect.sync(() => {
            const done = sliced.status === "kept" ? sliced : null;
            slices.push({
              player: ask.player,
              toward: ask.at,
              at: done?.at ?? null,
              further: done?.further ?? null,
              text: done?.text ?? null,
            });
          }),
        ),
      ),
    );
  const leaf = testLeaf(
    clock,
    fakeBackend().fetcher,
    { playWorkers: 1, databasePath },
    { dice: steadyDice(7), catchup, pace },
  );
  return { clock, leaf, slices };
}
type Leaf = ReturnType<typeof leafWith>["leaf"];

const keep = (leaf: Leaf, player: PlayerId, text: string) =>
  leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at)
      VALUES (${player}, 'works', 1, ${text}, ${T0}, ${T0 + TEND_AFTER})
    `,
  );
const stored = async (leaf: Leaf, player: PlayerId) =>
  (await leaf.query<{ state: string }>((sql) => sql`SELECT state FROM play_state WHERE player_id = ${player}`))[0]
    ?.state ?? "";
const sweep = (leaf: Leaf) => leaf.run(Play.use((play) => Effect.flatten(play.tend([GAMES.works]))));
const read = (leaf: Leaf, player: PlayerId) =>
  leaf.run(Play.use((play) => play.read({ playerId: player, guest: false }, GAMES.works)));
const owner = (k: number): PlayerId => playerId(`00000000-0000-4000-8000-${String(k + 1).padStart(12, "0")}`);

describe("a catch-up in slices", () => {
  it("keeps a yard through Leaf where one run to its last target ends, its target moved many times by a member waiting on it", async () => {
    const { clock, leaf, slices } = leafWith({ sliceMs: 2, answerMs: 40 });
    const text = kept(saved("v8-whole"));
    await keep(leaf, alice, text);
    clock.now = T0 + 20 * HOUR;
    const swept = sweep(leaf);
    await until(() => slices.length > 0, "the first slice");
    for (let asks = 0; asks < 400; asks++) {
      // oxlint-disable-next-line no-await-in-loop -- a page asks again once answered
      if ((await read(leaf, alice)).status !== "catching") break;
      clock.now += 37_000;
    }
    await swept;
    const mine = slices.filter((one) => one.player === alice);
    expect(new Set(mine.map((one) => one.toward)).size).toBeGreaterThan(3);
    const last = mine.at(-1);
    expect([last?.further, last?.text === oneRun(text, last?.toward ?? 0)]).toEqual([false, true]);
  }, 120_000);

  it("keeps every staged yard through Leaf where one run ends, slice after slice", async () => {
    const { clock, leaf, slices } = leafWith({ sliceMs: 5 });
    const texts = STAGES.map((name) => kept(staged(name)));
    for (const [k, text] of texts.entries())
      // oxlint-disable-next-line no-await-in-loop -- one row after another
      await keep(leaf, owner(k), text);
    clock.now = T0 + 8 * HOUR;
    await sweep(leaf);
    const after = await Promise.all(texts.map((_, k) => stored(leaf, owner(k))));
    expect(after).toEqual(texts.map((text) => oneRun(text, clock.now)));
    expect(slices.filter((one) => one.player === owner(STAGES.indexOf("large"))).length).toBeGreaterThan(10);
    await leaf.dispose();
  }, 120_000);

  it("counts each slice on its own (its wait for a turn, its run), and the catch-up as one job", async () => {
    const { clock, leaf, slices } = leafWith({ sliceMs: 5 });
    await keep(leaf, alice, kept(staged("large")));
    clock.now = T0 + 8 * HOUR;
    await sweep(leaf);
    const text = await leaf.metrics();
    const count = (name: string, phase: string): number =>
      Number(
        new RegExp(`^${name}_count\\{game="works",kind="tend",phase="${phase}"\\} (\\d+)$`, "m").exec(text)?.[1] ?? -1,
      );
    expect(slices.length).toBeGreaterThan(10);
    expect([count("leaf_play_slice_seconds", "queue"), count("leaf_play_slice_seconds", "simulation")]).toEqual([
      slices.length,
      slices.length,
    ]);
    expect(count("leaf_play_job_seconds", "simulation")).toBe(1);
    await leaf.dispose();
  }, 120_000);

  it("tells a page reading through a 24-hour catch-up how far along it is, done only rising, until it opens", async () => {
    const { clock, leaf } = leafWith({ sliceMs: 2, answerMs: 20 });
    await keep(leaf, alice, kept(saved("v8-whole")));
    clock.now = T0 + 24 * HOUR;
    const told: Behind[] = [];
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- a page asks again once answered
      const answer = await read(leaf, alice);
      if (answer.status !== "catching") {
        expect(answer.status).toBe("open");
        break;
      }
      told.push(answer);
    }
    expect(told.length).toBeGreaterThan(2);
    const rises = told.every((one, k) => k === 0 || one.done >= (told[k - 1]?.done ?? 0));
    expect([rises, told.every((one) => one.of >= one.done)]).toEqual([true, true]);
    expect(Math.round((told.at(-1)?.of ?? 0) / HOUR)).toBe(24);
    await leaf.dispose();
  }, 120_000);

  it("loses one slice at most when Leaf stops in the middle of one; the next Leaf ends where one run ends", async () => {
    const path = join(process.env["TMPDIR"] ?? "/tmp", `slices-${crypto.randomUUID()}.db`);
    const text = kept(staged("large"));
    const stopping = leafWith({ sliceMs: 10 }, path);
    await keep(stopping.leaf, alice, text);
    stopping.clock.now = T0 + 8 * HOUR;
    const swept = sweep(stopping.leaf).catch(() => "stopped");
    await until(() => stopping.slices.length >= 5, "five slices");
    await stopping.leaf.dispose();
    expect(await swept).toBe("stopped");
    const given = stopping.slices.map((one) => one.at ?? 0);
    const next = leafWith({ sliceMs: 10 }, path);
    next.clock.now = T0 + 8 * HOUR;
    const yard = FACTORY.decode(await stored(next.leaf, alice));
    const at = yard === null ? 0 : (FACTORY.running?.(yard, next.clock.now).at ?? 0);
    expect(at).toBeGreaterThanOrEqual(given.at(-2) ?? Infinity);
    await sweep(next.leaf);
    expect(await stored(next.leaf, alice)).toBe(oneRun(text, next.clock.now));
    await next.leaf.dispose();
  }, 120_000);
});
