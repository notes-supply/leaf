/**
 * A catch-up on a worker, a slice at a time (`catching.ts`, `tending.ts`'s `sliceOf`): a yard caught
 * up in slices ends exactly where one run ends, cut by the rules alone and kept through Leaf; a page
 * reading its state through a long catch-up is told how far along it is, and `done` only rises; and
 * Leaf stopped in the middle of one loses one slice at most, the next Leaf ending where one run ends.
 */
import { describe, expect, it } from "bun:test";
import { join } from "node:path";

import { type Ctx, type PlayerId, playerId } from "@sequoia-leaf/core";
import { FACTORY, here, type Yard } from "@sequoia-leaf/factory";
import { saved, staged, STAGES } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import type { Behind, CatchupPace } from "../src/play/catching.ts";
import type { Catchups } from "../src/play/catchup.ts";
import { GAMES } from "../src/play/games.ts";
import { Play } from "../src/play/service.ts";
import { type SliceAsked, slicer, TEND_AFTER } from "../src/play/tending.ts";
import { fakeBackend, HOUR, steadyDice, testLeaf } from "./support.ts";
import { until } from "./waits.ts";
import { slicesWatched } from "./warm-workers.ts";

/** Sunday 6 December 2026, noon UTC. */
const T0 = Date.UTC(2026, 11, 6, 12);
const alice = playerId("00000000-0000-4000-8000-000000000a11");

/** A yard as kept, its owner gone at `T0`: its text. */
function kept(yard: Yard): string {
  yard.seen = here(yard);
  yard.at = T0;
  return FACTORY.encode(yard);
}

/** What Leaf tells the rules of a moment, as its running on is told it: no dice, nothing to earn. */
const ctxAt = (now: number): Ctx => ({
  now,
  player: { id: alice, guest: false },
  seed: 0,
  room: 0,
  awards: [],
  postcards: {},
});

/** A kept yard brought to `now` by the rules alone in one run, as Leaf keeps it: run on, then opened. */
function oneRun(text: string, now: number): string {
  const y = FACTORY.decode(text);
  if (!y) throw new Error("the yard does not read");
  FACTORY.tend?.(y, ctxAt(now), () => true);
  return FACTORY.encode(FACTORY.advance(y, ctxAt(now)));
}

/** A slice asked of a worker for the kept yard `text`, toward `at`, of `ms` milliseconds. */
const askedOf = (id: number, text: string, at: number, ms: number): SliceAsked => ({
  id,
  game: "works",
  player: alice,
  guest: false,
  text,
  postcard: null,
  due: true,
  at,
  awards: [],
  room: 0,
  records: {},
  ms,
});

/** A Leaf with one catch-up worker at `pace`, on `databasePath`, its clock in hand, and each slice's result. */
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

/** Keeps the yard text `text` as `player`'s, written at `T0`, due a tend as a batch would have it. */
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
  it("ends every staged yard exactly where one run ends, cut by the rules alone, held between slices or read again", () => {
    for (const name of STAGES) {
      const text = kept(staged(name));
      const at = T0 + 8 * HOUR;
      // Slices of 5 ms; every third read again from its text, as on a worker that holds another catch-up's state.
      const [held, fresh] = [slicer(() => GAMES.works), slicer(() => GAMES.works)];
      let [now, slices] = [text, 0];
      for (let further = true; further; slices++) {
        const sliced = (slices % 3 === 2 ? fresh : held)(askedOf(1, now, at, 5));
        if (sliced.status !== "kept") throw new Error(`${name}: a slice came to ${sliced.status}`);
        [now, further] = [sliced.text, sliced.further];
      }
      expect({ name, same: now === oneRun(text, at) }).toEqual({ name, same: true });
      if (name === "large") expect(slices).toBeGreaterThan(10);
    }
  }, 120_000);

  it("ends every staged yard where one run to its last target ends, its target moved three times on the way, by the rules alone", () => {
    for (const name of ["large", "mid", "small", "gate", "hall"] as const) {
      const text = kept(staged(name));
      // A catch-up waited on runs on toward a member's now as it moves (`catching.ts`'s `targetOf`).
      const targets = [T0 + 2 * HOUR, T0 + 3 * HOUR + 1234, T0 + 5 * HOUR + 77, T0 + 7 * HOUR + 4321];
      const [held, fresh] = [slicer(() => GAMES.works), slicer(() => GAMES.works)];
      let [now, slices, further] = [text, 0, true];
      for (const [k, at] of targets.entries()) {
        // A few slices toward each target but the last, which runs to its end.
        for (let s = 0; further && (k === targets.length - 1 || s < 4); s++, slices++) {
          const sliced = (slices % 3 === 2 ? fresh : held)(askedOf(1, now, at, 2));
          if (sliced.status !== "kept") throw new Error(`${name}: a slice came to ${sliced.status}`);
          [now, further] = [sliced.text, sliced.further];
        }
        // A target reached before the next moves: the next slice runs on from there.
        further = true;
      }
      expect({ name, same: now === oneRun(text, targets.at(-1) ?? 0) }).toEqual({ name, same: true });
    }
  }, 120_000);

  it("keeps a yard through Leaf where one run to its last target ends, its target moved many times by a member waiting on it", async () => {
    const { clock, leaf, slices } = leafWith({ sliceMs: 2, answerMs: 40 });
    const text = kept(saved("v8-whole"));
    await keep(leaf, alice, text);
    clock.now = T0 + 20 * HOUR;
    const swept = sweep(leaf);
    await until(() => slices.length > 0, "the first slice");
    // The member's page asks and asks again, Leaf's clock moving on between: the sweep's catch-up runs on to their now.
    for (let asks = 0; asks < 400; asks++) {
      // oxlint-disable-next-line no-await-in-loop -- a page asks again once answered
      if ((await read(leaf, alice)).status !== "catching") break;
      clock.now += 37_000;
    }
    await swept;
    const mine = slices.filter((one) => one.player === alice);
    expect(new Set(mine.map((one) => one.toward)).size).toBeGreaterThan(3);
    // Its last slice ends it, where one run to that slice's target ends.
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
    // The large yard was kept a slice at a time.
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
    // A yard that runs a day while its owner is away.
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
    // The day it was away, as its last answer said it; and the yard as one run keeps it.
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
    // Every slice the worker had given back but the last was kept: the yard stands at the one before it, or later.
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
