import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { join } from "node:path";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import { yardNeeds } from "@sequoia-leaf/country";
import {
  addOutpost,
  check,
  clockAt,
  decode,
  FACTORY,
  GATHERER,
  here,
  holderOf,
  item,
  LEAD,
  LOADING,
  MILLI,
  play as playYard,
  sendToTown,
  stepTo,
  TICK_MS,
  untally,
  type Yard,
} from "@sequoia-leaf/factory";
import { push, WAITING } from "@sequoia-leaf/factory/kinds/rings.ts";
import { running } from "@sequoia-leaf/factory/test/running.ts";
import { saved, SAVES, staged, STAGES } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import type { Catchups } from "../src/play/catchup.ts";
import { GAMES } from "../src/play/games.ts";
import { type Batch, Play } from "../src/play/service.ts";
import { type SliceAsked, slicer, TEND_AFTER } from "../src/play/tending.ts";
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
  pass: { readonly pace: { readonly sliceMs: number }; readonly worldOpen?: boolean },
  workers: number,
  catchup?: (real: Catchups | null) => Catchups | null,
  databasePath = ":memory:",
) {
  const clock = { now: T0 };
  const given = workers > 0 ? pool.catchups : null;
  const leaf = testLeaf(
    clock,
    fakeBackend().fetcher,
    { databasePath, worldOpen: pass.worldOpen ?? false },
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
      INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at, placed)
      VALUES (${player}, 'works', 1, ${state}, ${at}, ${at + TEND_AFTER}, ${yard.land.id ? 1 : 0})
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

    it("leaves a failed tend due for the next sweep, then keeps it once", async () => {
      let fail = true;
      const failing = (real: Catchups | null) =>
        real && slicesWatched(real, (_, slice) => (fail ? Effect.die(new Error("The worker stopped")) : slice));
      const run = async (workers: number) => {
        const { clock, leaf } = leafWith(pass, workers, failing);
        try {
          await keep(leaf, alice, staged("mid"));
          clock.now = T0 + 10 * MINUTE;
          if (workers > 0) {
            const before = await kept(leaf);
            await sweep(leaf);
            expect(await kept(leaf)).toEqual(before);
            expect(await leaf.metrics()).toMatch(/^leaf_play_catchup_failed_total\{game="works"\} 1$/m);
            fail = false;
          }
          await sweep(leaf);
          return await kept(leaf);
        } finally {
          await leaf.dispose();
        }
      };
      same(pass, await run(1), await run(0));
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

const keepLand = (leaf: Leaf, yard: Yard, body: string) =>
  leaf.query((sql) => sql`INSERT INTO works_lands (id, body, made_at) VALUES (${yard.land.id}, ${body}, ${T0})`);

describe("a cold Works home on its own land", () => {
  it("fetches a second home's save and land only after the first gives back its turn", async () => {
    const { yard, body } = await running(39);
    const { first, catchup, release } = asking();
    const both = Promise.withResolvers<void>();
    const workers = pool.catchups;
    if (!workers) throw new Error("Missing worker");
    let turns = 0;
    let reads = 0;
    let saves = 0;
    const clock = { now: T0 };
    const leaf = testLeaf(
      clock,
      fakeBackend().fetcher,
      {},
      {
        catchup: () =>
          catchup({
            ...workers,
            turn: (id, weigh) => {
              if (++turns === 2) both.resolve();
              return workers.turn(id, weigh);
            },
          }),
        play: (store) => ({
          ...store,
          read: (...args) => Effect.tap(store.read(...args), () => Effect.sync(() => void saves++)),
          lands: (ids) => Effect.tap(store.lands(ids), () => Effect.sync(() => void reads++)),
        }),
      },
    );
    try {
      await keepLand(leaf, yard, body);
      await keep(leaf, owner(1), yard);
      await keep(leaf, owner(2), yard);
      clock.now += MINUTE;
      const done = sweep(leaf);
      await Promise.all([first, both.promise]);
      expect([saves, reads]).toEqual([1, 1]);
      release();
      await done;
      expect([saves, reads]).toEqual([2, 2]);
    } finally {
      release();
      await leaf.dispose();
    }
  });

  it("needs the supplied land again on every slice, even in the same worker", async () => {
    const { yard, body } = await running(39);
    const id = yard.land.id;
    if (!id) throw new Error("Missing home");
    yard.at = T0;
    yard.seen = here(yard);
    const slice = slicer(() => GAMES.works);
    const ask: SliceAsked = {
      id: 1,
      game: "works",
      player: alice,
      guest: false,
      text: FACTORY.encode(yard),
      lands: [{ id, body }],
      postcard: null,
      due: true,
      at: T0 + MINUTE,
      awards: [],
      room: 0,
      ms: 0,
    };
    const first = slice(ask);
    if (first.status !== "kept" || !first.further) throw new Error("Expected an unfinished slice");
    const resume = { ...ask, text: first.text };
    // Either a retained game or a retained land would let this invalid body pass.
    expect(slice({ ...resume, lands: [{ id, body: "{}" }] })).toEqual({ status: "unreadable" });
    expect(slice(resume).status).toBe("kept");
  });

  it("resumes a failed worker turn from the last written slice, without repeating its ticks", async () => {
    const { yard, body } = await running(39);
    const asks: string[] = [];
    const stop = (workers: Catchups | null) =>
      workers &&
      slicesWatched(workers, (ask, slice) => {
        asks.push(ask.text);
        return asks.length === 2 ? Effect.die(new Error("Lost the second slice")) : slice;
      });
    const { clock, leaf } = leafWith({ pace: { sliceMs: 0 } }, 1, stop);
    try {
      await keepLand(leaf, yard, body);
      await keep(leaf, alice, yard);
      clock.now += MINUTE;
      await sweep(leaf);
      expect(asks).toHaveLength(2);
      expect(asks[1]).not.toBe(asks[0]);
      expect((await kept(leaf)).states).toMatchObject([{ rev: 2, state: asks[1] }]);
      await sweep(leaf);
      expect(asks[2]).toBe(asks[1]);
      stepTo(yard, yard.tick + Math.floor(MINUTE / TICK_MS) - LEAD);
      expect((await kept(leaf)).states).toMatchObject([
        { state: FACTORY.encode(yard), due_at: clock.now + TEND_AFTER },
      ]);
    } finally {
      await leaf.dispose();
    }
  });

  it("keeps every slice of a large home on the worker after the save shrinks", async () => {
    const { yard, body } = await running(39, { w: 512, h: 400 });
    const { asked, catchup, release } = asking();
    release();
    const { clock, leaf } = leafWith({ pace: { sliceMs: 0 } }, 1, catchup);
    try {
      await keepLand(leaf, yard, body);
      await keep(leaf, alice, yard);
      await leaf.query((sql) => sql`UPDATE play_state SET state = state || ${" ".repeat(1024 * 1024)}`);
      clock.now += MINUTE;
      await sweep(leaf);
      expect(asked.length).toBeGreaterThan(1);
      expect(asked[0]?.text.length).toBeGreaterThan(1024 * 1024);
      expect(asked[1]?.text.length).toBeLessThan(1024 * 1024);
      const { states } = await kept(leaf);
      expect(states).toMatchObject([{ rev: 1 + asked.length, due_at: clock.now + TEND_AFTER }]);
      stepTo(yard, yard.tick + Math.floor(MINUTE / TICK_MS) - LEAD);
      expect(states[0]?.["state"]).toBe(FACTORY.encode(yard));
    } finally {
      await leaf.dispose();
    }
  });

  it("resumes a clocked yard on a second worker with its fractions and carry, paying a past route's gift once", async () => {
    const { yard, body } = await running(39);
    const id = yard.land.id;
    if (!id) throw new Error("Missing home");
    const i = yard.kind.indexOf(GATHERER);
    const j = yard.kind.lastIndexOf(GATHERER);
    for (const [tile, n, d] of [
      [i, 2, 7],
      [j, 3, 2],
    ] as const) {
      const did = playYard(yard, { do: "clock", tick: yard.tick, tiles: [tile], n, d });
      if ("refused" in did) throw new Error(did.why);
    }
    stepTo(yard, yard.tick + 1);
    yard.routesMade = 1;
    yard.gifts = [{ town: 0, n: 1, gave: untally({ pipe: 400 }, 400) }];
    const second = await warmCatchups();
    const asks: SliceAsked[] = [];
    const switching = (real: Catchups | null) =>
      real &&
      slicesWatched(real, (ask, slice) => {
        asks.push(ask);
        if (asks.length !== 2) return slice;
        return Effect.scoped(
          Effect.flatMap(
            second.catchups.turn(ask.id, () => ({ waiting: false, begun: true, left: 0, seq: 0 })),
            (turn) => turn.slice(ask),
          ),
        );
      });
    const run = async (workers: number) => {
      const { clock, leaf } = leafWith({ pace: { sliceMs: 0 } }, workers, switching);
      try {
        await keepLand(leaf, yard, body);
        await keep(leaf, alice, yard);
        await leaf.query(
          (sql) => sql`
          INSERT INTO town_orders (town, n, want, pay, givers, posted_at, filled_at)
          VALUES (0, 1, '{"pipe":1600}', 100, 4, ${T0}, ${T0})`,
        );
        clock.now += MINUTE + 23;
        await sweep(leaf);
        const result = await kept(leaf);
        const back = decode(String(result.states[0]?.["state"]), yard.land);
        if (!back) throw new Error("Unreadable home");
        return {
          saved: asRules(result),
          check: check(back),
          coins: await leaf.query((sql) => sql`SELECT key, amount FROM coin_entries WHERE game = 'works' ORDER BY id`),
          gifts: await leaf.query((sql) => sql`SELECT given, counted, paid, late FROM town_gifts`),
        };
      } finally {
        await leaf.dispose();
      }
    };
    try {
      const sliced = await run(1);
      expect(asks.length).toBeGreaterThan(2);
      for (const ask of asks) expect(ask.lands).toEqual([{ id, body }]);
      const resumed = decode(asks[1]?.text, yard.land);
      if (!resumed) throw new Error("Unreadable slice");
      const row = holderOf(resumed, i);
      expect(clockAt(resumed.holders, row)).toEqual({ n: 2, d: 7 });
      expect(clockAt(resumed.holders, holderOf(resumed, j))).toEqual({ n: 3, d: 2 });
      expect(resumed.holders.carry[row]).toBeGreaterThan(0);
      expect(sliced.gifts).toHaveLength(1);
      expect(sliced.coins).toHaveLength(1);
      expect(sliced.saved.states).toMatchObject([{ due_at: T0 + MINUTE + 23 + TEND_AFTER, stoodAsStored: true }]);
      expect(sliced).toEqual(await run(0));
    } finally {
      await second.close();
    }
  }, 60_000);

  it("hands the final slice to a waiting collect on the same placing and pays once", async () => {
    const { yard, body } = await running(78);
    yard.till = 7 * MILLI;
    const { asked, first, catchup, release } = asking();
    const clock = { now: T0 };
    let reads = 0;
    const leaf = testLeaf(
      clock,
      fakeBackend().fetcher,
      {},
      {
        catchup: () => catchup(pool.catchups),
        play: (store) => ({
          ...store,
          lands: (ids) => Effect.tap(store.lands(ids), () => Effect.sync(() => void reads++)),
        }),
      },
    );
    await keepLand(leaf, yard, body);
    await keep(leaf, alice, yard);
    clock.now += MINUTE;
    const swept = sweep(leaf);
    await first;
    const sent = leaf.run(
      Play.use((p) =>
        p.send(
          { playerId: alice, guest: false },
          GAMES.works,
          [{ do: "collect", tick: yard.tick, id: "collect" }],
          "1",
        ),
      ),
    );
    expect(await waiting(sent)).toBe(true);
    release();
    const [, answer] = await Promise.all([swept, sent]);
    expect(asked).toHaveLength(1);
    expect(reads).toBe(1);
    expect(answer).toMatchObject({ status: "done", on: "1", rev: 2 });
    expect((await kept(leaf)).states).toMatchObject([{ rev: 2 }]);
    expect(await leaf.query((sql) => sql`SELECT amount FROM coin_entries WHERE game = 'works'`)).toEqual([
      { amount: 7 },
    ]);
    await leaf.dispose();
  });

  it("drops a stale worker result and reads the new home's land on retry", async () => {
    const old = await running(39);
    const moved = await running(117);
    const { asked, first, catchup, release } = asking();
    const { clock, leaf } = leafWith(PASSES[0], 1, catchup);
    await keepLand(leaf, old.yard, old.body);
    await keepLand(leaf, moved.yard, moved.body);
    await keep(leaf, alice, old.yard);
    clock.now += MINUTE;
    const swept = sweep(leaf);
    await first;
    moved.yard.at = T0;
    await leaf.query(
      (sql) => sql`
      UPDATE play_state SET rev = 2, placed = 2, state = ${FACTORY.encode(moved.yard)} WHERE player_id = ${alice}`,
    );
    release();
    await swept;
    expect(asked.map((a) => a.lands?.[0]?.id)).toEqual([old.yard.land.id, moved.yard.land.id]);
    const [row] = (await kept(leaf)).states;
    expect(row?.["rev"]).toBe(3);
    expect(decode(String(row?.["state"]), moved.yard.land)?.land.id).toBe(moved.yard.land.id);
    expect(
      await leaf.query(
        (sql) => sql`SELECT estate_w AS w, estate_h AS h FROM play_state WHERE game = 'works' AND estate_rev = rev`,
      ),
    ).toEqual([{ ...yardNeeds(moved.yard).room }]);
    await leaf.dispose();
  });

  it("leaves a missing land due even if a decoder has kept it", async () => {
    const { yard, body } = await running(39);
    const { asked, catchup, release } = asking();
    release();
    const { clock, leaf } = leafWith(PASSES[0], 1, catchup);
    await keep(leaf, alice, yard);
    expect(GAMES.works.read(FACTORY.encode(yard), null, new Map([[yard.land.id ?? "", body]]))).not.toBeNull();
    const before = await kept(leaf);
    clock.now += MINUTE;
    await sweep(leaf);
    expect(asked).toHaveLength(0);
    expect(await kept(leaf)).toEqual(before);
    await leaf.dispose();
  });

  it("delivers the old order and building goods once before refreshing towns, even across cold cuts", async () => {
    const { yard, body } = await running(39);
    const made = playYard(yard, { do: "build", kind: LOADING, x: 1, y: 1, dir: 0, grade: 1, tick: yard.tick });
    if ("refused" in made) throw Error(made.why);
    yard.towns = {
      names: ["Town"],
      ways: [10],
      orders: [{ n: 1, want: untally({ pipe: 1600 }, 1600), cap: untally({ pipe: 400 }, 400), last: [] }],
      builds: [[item("tarmac")]],
    };
    expect(sendToTown(yard, null, yard.kind.indexOf(LOADING), 0)).toBeNull();
    const route = yard.routes[0];
    if (!route) throw Error("missing town route");
    stepTo(yard, route.since - 1);
    push(route, WAITING, item("pipe"));
    push(route, WAITING, item("tarmac"));
    const asks: SliceAsked[] = [];
    const run = async (workers: number) => {
      const { leaf, clock } = leafWith(
        { pace: { sliceMs: 0 }, worldOpen: true },
        workers,
        (poolHere) =>
          poolHere &&
          slicesWatched(poolHere, (ask, slice) => {
            asks.push(ask);
            return slice;
          }),
      );
      try {
        await keepLand(leaf, yard, body);
        await keep(leaf, alice, yard);
        await leaf.query((sql) => sql`INSERT INTO world_homes(site,player_id,moved_at) VALUES (197,${alice},${T0})`);
        await leaf.query(
          (sql) => sql`INSERT INTO town_orders(town,n,want,pay,givers,posted_at,filled_at)
          VALUES (0,1,'{"pipe":1600}',100,4,${T0},${T0})`,
        );
        clock.now += MINUTE;
        await sweep(leaf);
        return {
          saved: await kept(leaf),
          gifts: await leaf.query((sql) => sql`SELECT given,counted,paid,late FROM town_gifts`),
          built: await leaf.query((sql) => sql`SELECT thing,sold FROM town_built`),
          coins: await leaf.query((sql) => sql`SELECT key,amount FROM coin_entries WHERE game='works' ORDER BY id`),
        };
      } finally {
        await leaf.dispose();
      }
    };
    const worker = await run(1);
    expect(asks.length).toBeGreaterThan(2);
    expect(asks[0]?.world?.ways.length).toBeGreaterThan(0);
    expect(asks[0]?.world?.orders?.length).toBeGreaterThan(0);
    expect(asks[0]?.world?.builds?.length).toBeGreaterThan(0);
    expect(worker.saved.states).toMatchObject([{ rev: 2 }]);
    expect(worker.gifts).toHaveLength(1);
    expect(worker.built).toEqual([{ thing: "tarmac", sold: 1 }]);
    expect(worker).toEqual(await run(0));
  });

  it("sends cold outposts and town routes to the worker while player jobs and hot copies stay local", async () => {
    const { yard, body, copy } = await running(39);
    const { asked, catchup, release } = asking();
    release();
    const { clock, leaf } = leafWith(PASSES[0], 1, catchup);
    await keepLand(leaf, yard, body);
    await keep(leaf, owner(1), yard);
    await keep(leaf, owner(2), yard);
    const several = copy();
    for (let site = 2; site <= 11; site++) addOutpost(several, yard.land, site);
    await keep(leaf, owner(3), several);
    const routed = copy();
    routed.towns = { names: ["Town"], ways: [10], orders: [] };
    const made = playYard(routed, { do: "build", kind: LOADING, x: 1, y: 1, dir: 0, grade: 1, tick: routed.tick });
    if ("refused" in made) throw new Error(made.why);
    expect(sendToTown(routed, null, routed.kind.indexOf(LOADING), 0)).toBeNull();
    await keep(leaf, owner(4), routed);
    clock.now += MINUTE;
    expect((await open(leaf, owner(1))).status).toBe("open");
    expect((await collect(leaf, owner(2), "collect")).status).toBe("done");
    clock.now += MINUTE;
    await sweep(leaf);
    expect(new Set(asked.map((a) => a.player))).toEqual(new Set([owner(3), owner(4)]));
    expect(asked.find((a) => a.player === owner(3))?.lands).toHaveLength(11);
    expect((await kept(leaf)).states).toMatchObject(
      Array.from({ length: 4 }, () => ({ due_at: clock.now + TEND_AFTER })),
    );
    await leaf.dispose();
  });
});
