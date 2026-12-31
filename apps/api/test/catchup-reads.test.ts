import { afterEach, describe, expect, it } from "bun:test";

import { CATCHING_UP, catchingSaid, type PlayerId, playerId, SAVED_YARD } from "@sequoia-leaf/core";
import { FACTORY, here, LEAD, MILLI, TICK_MS, type Yard } from "@sequoia-leaf/factory";
import { running } from "@sequoia-leaf/factory/test/running.ts";
import { saved, staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import { Tripwire } from "../src/memory.ts";
import { type Behind, type CatchupPace, noLower } from "../src/play/catching.ts";
import type { Catchups } from "../src/play/catchup.ts";
import { GAMES } from "../src/play/games.ts";
import { Play } from "../src/play/service.ts";
import type { PlayStore } from "../src/play/store.ts";
import { TEND_AFTER } from "../src/play/tending.ts";
import { fakeBackend, HOUR, type LogLine, sessionOf, steadyDice, testLeaf } from "./support.ts";
import { until } from "./waits.ts";
import { slicesWatched } from "./warm-workers.ts";

const T0 = Date.UTC(2026, 11, 6, 12);
const alice = playerId("10000000-0000-0000-0000-000000000001");
const other = playerId("00000000-0000-4000-8000-00000000077e");

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((leaf) => leaf.dispose()));
});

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
async function timed<A>(asking: Promise<A>): Promise<{ readonly answer: A; readonly ms: number }> {
  const began = performance.now();
  const answer = await asking;
  return { answer, ms: performance.now() - began };
}

const share = (one: Behind) => {
  const { done, of } = catchingSaid(one.done, one.of);
  return done / of;
};

const late = (real: PlayStore["Service"]): PlayStore["Service"] => ({
  ...real,
  read: (player, game) => Effect.andThen(Effect.sleep(1500), real.read(player, game)),
});

const ask = (leaf: Leaf, takes: boolean) =>
  leaf.app().request("/v1/game/play/works", {
    headers: { Cookie: "seq_session=alice-token", ...(takes ? { [CATCHING_UP.header]: CATCHING_UP.value } : {}) },
  });

describe("opening a saved yard", () => {
  const owner = { playerId: alice, guest: false };
  const make = async (away: number) => {
    const { yard, body } = await running(39);
    yard.till = 43 * MILLI;
    const memory = new Tripwire(0);
    let elapsed = 0n;
    const clock = { now: T0 + away, monotonic: () => (elapsed += 1_100_000n) };
    const { fetcher } = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")) });
    const leaf = testLeaf(clock, fetcher, {}, { memory, pace: { answerMs: away > HOUR ? 100 : 5000 } });
    const app = leaf.app();
    leaves.push(app, leaf);
    await leaf.query(
      (sql) => sql`INSERT INTO works_lands (id, body, made_at) VALUES (${yard.land.id}, ${body}, ${T0})`,
    );
    await keepText(leaf, alice, yard);
    const open = () =>
      app.request("/v1/game/play/works", {
        headers: {
          Cookie: "seq_session=alice-token",
          [CATCHING_UP.header]: CATCHING_UP.value,
          [SAVED_YARD.header]: SAVED_YARD.value,
        },
      });
    const press = () =>
      leaf.run(Play.use((p) => p.send(owner, GAMES.works, [{ id: "collect", do: "collect", tick: yard.tick }])));
    const saved = async () => ({
      state: await leaf.query((sql) => sql`SELECT rev, state, updated_at, due_at FROM play_state`),
      awards: await leaf.query((sql) => sql`SELECT id, at FROM awards ORDER BY id`),
      coins: await leaf.query((sql) => sql`SELECT amount, key FROM coin_entries ORDER BY id`),
    });
    return { leaf, open, press, memory, saved, yard };
  };

  it("answers at the saved tick, then applies an early collect once against the same yard as a full open", async () => {
    const away = 60_000;
    const first = await make(away);
    const result = await first.open();
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({
      rev: 1,
      now: new Date(T0).toISOString(),
      state: {
        saved: true,
        ...FACTORY.view(first.yard, {
          player: { id: alice, guest: false },
          now: T0,
          seed: 0,
          room: 0,
          awards: [],
          postcards: {},
        }),
      },
    });
    expect(first.memory.play?.counts().copies).toBe(1);
    expect((await first.saved()).state).toMatchObject([{ rev: 1 }]);
    const pressing = first.press();
    const [answer, retry] = await Promise.all([pressing, first.press()]);
    expect(answer).toMatchObject({
      status: "done",
      results: [{ id: "collect", notes: [] }],
      view: { tick: first.yard.tick + away / TICK_MS - LEAD },
    });
    expect(retry).toEqual(answer);
    const normal = await make(away);
    await normal.leaf.run(Play.use((p) => p.open(owner, GAMES.works)));
    expect(answer).toEqual(await normal.press());
    expect(await first.saved()).toEqual(await normal.saved());
    expect(await read(first.leaf)).toEqual(await read(normal.leaf));
  });

  it("still answers Catching up for a country yard hours behind", async () => {
    const far = await make(7 * HOUR);
    const answer = await far.open();
    expect(answer.status).toBe(202);
    expect(await answer.json()).toMatchObject({ code: "catching_up" });
  });
});

describe("a read of a yard catching up", () => {
  it("is answered by one deadline through a sweep's catch-up, the yard caught up once and what it is told only rising", async () => {
    const pace = { sliceMs: 100, answerMs: 400 };
    const { clock, leaf, slices } = leafWith(pace);
    await keep(leaf, alice);
    clock.now = T0 + 7 * HOUR;
    const swept = sweep(leaf);
    await until(() => slices.length > 0, "the sweep's first slice");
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
      // The next request follows the reply. A 30 s jump forgets the reader after every slice.
      clock.now += pace.answerMs;
    }
    await swept;
    expect(longest, `the longest read took ${Math.round(longest)} ms`).toBeLessThan(pace.answerMs + pace.sliceMs + 300);
    expect(new Set(slices.filter((one) => one.player === alice).map((one) => one.id)).size).toBe(1);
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
    const { clock, leaf } = leafWith({ answerMs: 300 }, 0, late);
    await keep(leaf, alice, T0 + 365 * 24 * HOUR);
    await keep(leaf, other, T0 + 365 * 24 * HOUR);
    clock.now = T0 + 60_000;
    const told = await timed(read(leaf));
    expect(told.answer).toEqual({ status: "catching", done: 0, of: 0, ahead: 0 });
    expect(told.ms).toBeLessThan(300 + 300);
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
});

describe("what a member waiting is told", () => {
  it("never says less of the whole than it said before, in the page's own words", () => {
    const h = 3_600_000;
    expect(noLower({ done: 9.2 * h, of: 24 * h }, { done: 9.5 * h, of: 25 * h })).toEqual({
      done: 9.2 * h,
      of: 24 * h,
    });
    expect(noLower({ done: 9.2 * h, of: 24 * h }, { done: 12 * h, of: 25 * h })).toEqual({ done: 12 * h, of: 25 * h });
    const m = 60_000;
    expect(noLower({ done: 45 * m, of: 110 * m }, { done: 50 * m, of: 125 * m })).toEqual({
      done: 45 * m,
      of: 110 * m,
    });
    expect(noLower({ done: 45 * m, of: 110 * m }, { done: 61 * m, of: 125 * m })).toEqual({
      done: 61 * m,
      of: 125 * m,
    });
    expect(noLower({ done: 0, of: 0 }, { done: m, of: 40 * m })).toEqual({ done: m, of: 40 * m });
  });
});

describe("only a page that takes catching_up is told it", () => {
  it("counts the sweep a GET joins before its own job exists, without giving it the sweep's worker time", async () => {
    let now = 0n;
    const finish = Promise.withResolvers<void>();
    let waiting: (() => boolean) | undefined;
    const logged: LogLine[] = [];
    const clock = { now: T0 + 60_000, monotonic: () => now };
    const { fetcher } = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")) });
    const leaf = testLeaf(
      clock,
      fetcher,
      {},
      {
        logged,
        catchup: () => ({
          ahead: () => 0,
          turn: (_, weigh) =>
            Effect.succeed({
              pass: Effect.void,
              slice: () =>
                Effect.promise(async () => {
                  waiting = () => weigh().waiting;
                  await finish.promise;
                  return { status: "rests" } as const;
                }),
            }),
        }),
      },
    );
    leaves.push(leaf);
    await keep(leaf, alice);
    const tending = sweep(leaf);
    try {
      await until(() => !!waiting, "sweep holding the worker");
      const request = ask(leaf, true);
      await until(() => waiting?.() === true, "open waiting for the sweep");
      now += 1_950_000_000n;
      finish.resolve();
      expect((await request).status).toBe(200);
      const slow = logged.find((line) => line.message === "http_slow")?.annotations;
      expect(slow).toMatchObject({ ms: 1950, workerMs: 0, catchupMs: 0 });
      expect(slow?.requestMs).toEqual({ priorTend: 1950 });
    } finally {
      finish.resolve();
      await tending;
    }
  });

  it("counts time still waiting on a worker at a slow 202 without charging it as a writer pause", async () => {
    let now = 0n;
    const finish = Promise.withResolvers<void>();
    const logged: LogLine[] = [];
    const clock = { now: T0 + 60_000, monotonic: () => now };
    const { fetcher } = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")) });
    const leaf = testLeaf(
      clock,
      fetcher,
      {},
      {
        logged,
        pace: { answerMs: 400 },
        catchup: () => ({
          ahead: () => 0,
          turn: () =>
            Effect.succeed({
              pass: Effect.void,
              slice: () =>
                Effect.gen(function* () {
                  now += 700_000_000n;
                  yield* Effect.sleep(10);
                  now += 600_000_000n;
                  yield* Effect.promise(() => finish.promise);
                  return { status: "rests" } as const;
                }),
            }),
        }),
      },
    );
    leaves.push(leaf);
    await keep(leaf, alice);
    try {
      expect((await ask(leaf, true)).status).toBe(202);
      const slow = logged.find((line) => line.message === "http_slow")?.annotations;
      expect(slow).toMatchObject({ ms: 1300, workerMs: 1300, catchupMs: 1300, writerMaxMs: 698, codecMs: 0 });
      expect(slow?.requestMs).toEqual({ worker: 1300 });
    } finally {
      finish.resolve();
    }
  });

  it("answers a page that says so 202, asking it again in 2 seconds, and holds one that does not until its yard opens", async () => {
    const { clock, leaf, slices } = leafWith({ sliceMs: 20, answerMs: 50 });
    await keep(leaf, alice);
    await keep(leaf, other, T0 + TEND_AFTER - 1);
    clock.now = T0 + 7 * HOUR;
    const swept = sweep(leaf);
    await until(() => slices.some((one) => one.player === other), "the other yard on the worker");
    const told = await ask(leaf, true);
    expect([told.status, told.headers.get("retry-after")]).toEqual([202, "2"]);
    expect(await told.json()).toMatchObject({ code: "catching_up", catchingUp: { done: 0, of: 0 } });
    const held = await ask(leaf, false);
    expect(held.status).toBe(200);
    await swept;
  }, 120_000);
});
