import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { join } from "node:path";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import { FACTORY, here, type Yard } from "@sequoia-leaf/factory";
import { saved, SAVES, staged, STAGES } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import type { Catchups } from "../src/play/catchup.ts";
import { GAMES } from "../src/play/games.ts";
import { type Batch, Play } from "../src/play/service.ts";
import { type SliceAsked, TEND_AFTER } from "../src/play/tending.ts";
import { fakeBackend, HOUR, MINUTE, steadyDice, testLeaf } from "./support.ts";
import { slicesWatched, warmCatchups } from "./warm-workers.ts";

const T0 = Date.UTC(2026, 10, 29, 12);
const owner = (k: number): PlayerId => playerId(`00000000-0000-4000-8000-${String(k).padStart(12, "0")}`);
const alice = owner(999);

const fixtures = (): Yard[] => [...STAGES.map((name) => staged(name)), ...SAVES.map((name) => saved(name))];

const PASSES = [
  { name: "in one slice", pace: { sliceMs: 600_000 }, whole: true },
  { name: "in slices of 2 ms", pace: { sliceMs: 2 }, whole: false },
] as const;
type Pass = (typeof PASSES)[number];

const pool: { catchups: Catchups | null; close: () => Promise<void> } = {
  catchups: null,
  close: () => Promise.resolve(),
};
beforeAll(async () => {
  const warm = await warmCatchups();
  pool.catchups = warm.catchups;
  pool.close = warm.close;
}, 60_000);
afterAll(() => pool.close());

function leafWith(
  pass: Pass,
  workers: number,
  catchup?: (real: Catchups | null) => Catchups | null,
  databasePath = ":memory:",
) {
  const clock = { now: T0 };
  const given = workers > 0 ? pool.catchups : null;
  const leaf = testLeaf(
    clock,
    fakeBackend().fetcher,
    { databasePath },
    { dice: steadyDice(7), catchup: () => (catchup === undefined ? given : catchup(given)), pace: pass.pace },
  );
  return { clock, leaf };
}
type Leaf = ReturnType<typeof leafWith>["leaf"];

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

const kept = async (leaf: Leaf) => ({
  states: await leaf.query(
    (sql) => sql`SELECT player_id, rev, state, guest, born, due_at, stood, updated_at FROM play_state ORDER BY 1`,
  ),
  standings: await leaf.query((sql) => sql`SELECT player_id, score, also, updated_at FROM standings ORDER BY 1`),
  awards: await leaf.query((sql) => sql`SELECT player_id, id, at FROM awards ORDER BY 1, 2`),
  postcards: await leaf.query((sql) => sql`SELECT player_id, rev, postcard FROM play_postcards ORDER BY 1`),
});

const asRules = (k: Awaited<ReturnType<typeof kept>>) => ({
  states: k.states.map(({ rev, stood, updated_at: _at, ...rest }: Record<string, unknown>) => ({
    ...rest,
    stoodAsStored: stood === rev,
  })),
  standings: k.standings.map(({ updated_at: _at, ...rest }: Record<string, unknown>) => rest),
  awards: k.awards.map(({ at: _at, ...rest }: Record<string, unknown>) => rest),
  postcards: k.postcards.map(({ rev: _rev, ...rest }: Record<string, unknown>) => rest),
});
const same = (
  pass: Pass,
  a: Awaited<ReturnType<typeof kept>> | undefined,
  b: Awaited<ReturnType<typeof kept>> | undefined,
) => (pass.whole ? expect(a).toEqual(b) : expect(a && asRules(a)).toEqual(b && asRules(b)));
const catchupsIn = (asked: readonly SliceAsked[]) => new Set(asked.map((ask) => ask.id)).size;

const sweep = (leaf: Leaf) => leaf.run(Play.use((play) => Effect.flatten(play.tend([GAMES.works]))));
const open = (leaf: Leaf, player: PlayerId) =>
  leaf.run(Play.use((play) => play.open({ playerId: player, guest: false }, GAMES.works)));
const collect = (leaf: Leaf, player: PlayerId, id: string) =>
  leaf.run(
    Play.use((play) => play.send({ playerId: player, guest: false }, GAMES.works, [{ id, do: "collect", tick: 0 }])),
  );

function asking() {
  const asked: SliceAsked[] = [];
  const started: PlayerId[] = [];
  const gate = Promise.withResolvers<void>();
  const first = Promise.withResolvers<void>();
  const catchup = (real: Catchups | null): Catchups | null =>
    real &&
    slicesWatched(real, (ask, slice) =>
      Effect.suspend(() => {
        asked.push(ask);
        started.push(ask.player);
        first.resolve();
        return asked.length === 1 ? Effect.promise(() => gate.promise) : Effect.void;
      }).pipe(Effect.andThen(slice)),
    );
  return { asked, started, catchup, release: () => gate.resolve(), first: first.promise };
}

const failing = (real: Catchups | null): Catchups | null =>
  real && slicesWatched(real, () => Effect.die(new Error("The worker stopped")));

const waiting = (promise: Promise<unknown>) =>
  Promise.race([promise.then(() => false), Bun.sleep(150).then(() => true)]);

for (const pass of PASSES)
  describe(`catching the Works up on a worker, ${pass.name}`, () => {
    it("keeps every yard the tests have as the serving thread keeps it, tended or opened, to the bit", async () => {
      const results = [];
      for (const workers of [0, 1]) {
        const { asked, catchup, release } = asking();
        release();
        const { clock, leaf } = leafWith(pass, workers, catchup);
        const yards = fixtures();
        // oxlint-disable-next-line no-await-in-loop -- one row after another
        for (const [k, yard] of yards.entries()) await keep(leaf, owner(k), yard);
        clock.now = T0 + 2 * HOUR;
        const openings = [];
        for (let k = Math.ceil(yards.length / 2); k < yards.length; k++)
          // oxlint-disable-next-line no-await-in-loop -- each open on its own
          openings.push(await open(leaf, owner(k)));
        // oxlint-disable-next-line no-await-in-loop -- the two Leafs one after the other
        await sweep(leaf);
        // oxlint-disable-next-line no-await-in-loop -- the two Leafs one after the other
        results.push({ kept: await kept(leaf), openings });
        expect(catchupsIn(asked)).toBe(workers === 0 ? 0 : yards.length);
        // oxlint-disable-next-line no-await-in-loop -- the two Leafs one after the other
        await leaf.dispose();
      }
      same(pass, results[1]?.kept, results[0]?.kept);
      const shown = (o: unknown) => (pass.whole || typeof o !== "object" || o === null ? o : { ...o, rev: 0 });
      expect(results[1]?.openings.map(shown)).toEqual(results[0]?.openings.map(shown));
    }, 120_000);

    it("keeps a command sent while the worker runs the yard on once, after it, as the serving thread would", async () => {
      const results: { sent: Batch; coins: readonly unknown[]; kept: Awaited<ReturnType<typeof kept>> }[] = [];
      for (const workers of [0, 1]) {
        const { catchup, release, first } = asking();
        const { clock, leaf } = leafWith(pass, workers, catchup);
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        await keep(leaf, alice, staged("mid"));
        clock.now = T0 + 10 * MINUTE;
        const swept = sweep(leaf);
        // oxlint-disable-next-line no-await-in-loop -- the worker has the yard
        if (workers > 0) await first;
        const collected = collect(leaf, alice, "c-1");
        // oxlint-disable-next-line no-await-in-loop -- the command waits behind the catch-up
        if (workers > 0) expect(await waiting(collected)).toBe(true);
        release();
        // oxlint-disable-next-line no-await-in-loop -- both done
        const [, sent] = await Promise.all([swept, collected]);
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        const coins = await leaf.query((sql) => sql`SELECT key, amount FROM coin_entries ORDER BY id`);
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        results.push({ sent, coins, kept: await kept(leaf) });
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        await leaf.dispose();
      }
      same(pass, results[1]?.kept, results[0]?.kept);
      const [w, none] = [results[1], results[0]];
      expect([w?.coins, w?.sent.status]).toEqual([none?.coins, none?.sent.status]);
      expect(w?.sent.status === "done" ? w.sent.results : null).toEqual(
        none?.sent.status === "done" ? none.sent.results : null,
      );
      if (pass.whole) expect(results[1]).toEqual(results[0]);
      if (pass.whole) expect(results[1]?.kept.states).toMatchObject([{ rev: 2 }]);
    });

    it("asks once for a yard two sweeps find due while its worker runs", async () => {
      const { asked, catchup, release, first } = asking();
      const { clock, leaf } = leafWith(pass, 1, catchup);
      await keep(leaf, alice, staged("mid"));
      clock.now = T0 + 10 * MINUTE;
      const one = sweep(leaf);
      await first;
      const two = sweep(leaf);
      release();
      await Promise.all([one, two]);
      const states = (await kept(leaf)).states;
      expect([catchupsIn(asked), states.length]).toEqual([1, 1]);
      if (pass.whole) expect(states).toMatchObject([{ rev: 2 }]);
      await leaf.dispose();
    });

    it("catches a yard up on the serving thread when its worker fails, kept once, and counts it", async () => {
      const results = [];
      for (const [workers, catchup] of [
        [0, undefined],
        [1, failing],
      ] as const) {
        const { clock, leaf } = leafWith(pass, workers, catchup);
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        await keep(leaf, alice, staged("mid"));
        clock.now = T0 + 10 * MINUTE;
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        await sweep(leaf);
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        results.push({ kept: await kept(leaf), metrics: await leaf.metrics() });
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        await leaf.dispose();
      }
      expect(results[1]?.kept).toEqual(results[0]?.kept);
      expect(results[1]?.metrics).toMatch(/^leaf_play_catchup_failed_total\{game="works"\} 1$/m);
    });

    it("leaves a yard as it was, still due, when Leaf stops while its worker runs it on; the next Leaf tends it", async () => {
      const path = join(process.env["TMPDIR"] ?? "/tmp", `catchup-${crypto.randomUUID()}.db`);
      const { catchup, first } = asking();
      const stopping = leafWith(pass, 1, catchup, path);
      await keep(stopping.leaf, alice, staged("mid"));
      const before = await kept(stopping.leaf);
      stopping.clock.now = T0 + 10 * MINUTE;
      const swept = sweep(stopping.leaf).catch(() => "stopped");
      await first;
      await stopping.leaf.dispose();
      expect(await swept).toBe("stopped");
      const next = leafWith(pass, 1, undefined, path);
      next.clock.now = T0 + 10 * MINUTE;
      expect(await kept(next.leaf)).toEqual(before);
      await sweep(next.leaf);
      const states = (await kept(next.leaf)).states;
      if (pass.whole) expect(states).toMatchObject([{ rev: 2 }]);
      else expect(Number(states[0]?.["rev"])).toBeGreaterThanOrEqual(2);
      await next.leaf.dispose();
    });

    it("puts a player's yard before a backlog of Leaf's own: their open waits for one catch-up, not all", async () => {
      const { asked, started, catchup, release, first } = asking();
      const { clock, leaf } = leafWith(pass, 1, catchup);
      for (let k = 0; k < 8; k++)
        // oxlint-disable-next-line no-await-in-loop -- one row after another
        await keep(leaf, owner(k), staged("mid"));
      await keep(leaf, alice, staged("mid"));
      clock.now = T0 + 10 * MINUTE;
      const swept = sweep(leaf);
      await first;
      const opened = open(leaf, alice);
      const order: string[] = [];
      const done = Promise.all([opened.then(() => order.push("open")), swept.then(() => order.push("sweep"))]);
      release();
      await done;
      expect([...new Set(started)][1]).toBe(alice);
      expect(order).toEqual(["open", "sweep"]);
      expect(catchupsIn(asked)).toBe(9);
      const states = (await kept(leaf)).states;
      expect(states.length).toBe(9);
      if (pass.whole) expect(states).toMatchObject(Array.from({ length: 9 }, () => ({ rev: 2 })));
      await leaf.dispose();
    });

    it("drops a worker's yard over a rev another Leaf wrote meanwhile, and tends what that Leaf wrote", async () => {
      const moved = staged("mid");
      moved.seen = here(moved);
      moved.at = T0;
      FACTORY.advance(moved, {
        now: T0 + 5 * MINUTE,
        player: { id: alice, guest: false },
        seed: 0,
        room: 0,
        awards: [],
        postcards: {},
      });
      const movedText = FACTORY.encode(moved);
      const results = [];
      for (const workers of [0, 1]) {
        const writes = { done: false };
        const leafs: { leaf?: Leaf } = {};
        const catchup = (real: Catchups | null): Catchups | null =>
          real &&
          slicesWatched(real, (_, slice) =>
            slice.pipe(
              Effect.tap(() =>
                writes.done
                  ? Effect.void
                  : Effect.promise(async () => {
                      writes.done = true;
                      await leafs.leaf?.query(
                        (sql) => sql`UPDATE play_state SET rev = rev + 1, state = ${movedText}, due_at = ${T0}`,
                      );
                    }),
              ),
            ),
          );
        const { clock, leaf } = leafWith(pass, workers, catchup);
        leafs.leaf = leaf;
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        await keep(leaf, alice, staged("mid"));
        const moving =
          workers === 0
            ? leaf.query((sql) => sql`UPDATE play_state SET rev = rev + 1, state = ${movedText}, due_at = ${T0}`)
            : Promise.resolve([]);
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        await moving;
        clock.now = T0 + 10 * MINUTE;
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        await sweep(leaf);
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        results.push({ kept: await kept(leaf), metrics: await leaf.metrics() });
        // oxlint-disable-next-line no-await-in-loop -- one Leaf after the other
        await leaf.dispose();
      }
      same(pass, results[1]?.kept, results[0]?.kept);
      if (pass.whole) expect(results[1]?.kept.states).toMatchObject([{ rev: 3 }]);
      expect(results[1]?.metrics).toMatch(/^leaf_play_catchup_dropped_total\{game="works"\} 1$/m);
    });
  });
