/**
 * A hand-over the Works' page sends by itself (`auto`), against Leaf on SQLite in memory with the
 * production migrations: on a yard without the order clerk (tier 8 research) it is refused `locked`,
 * pays and logs nothing, and is not the player at the keys, while one they pressed is paid as always;
 * on a yard with it, sent again, as a page that lost Leaf's answer sends it, it pays and logs once;
 * and a batch of nothing else is not the player at the keys, while a hand-over they pressed is.
 */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { playerId } from "@sequoia-leaf/core";
import { FACTORY, here, isFilled, LOCKED, MILLI, readView, type Yard } from "@sequoia-leaf/factory";
import { boardFilled, clerkFilled } from "@sequoia-leaf/factory/test/player.ts";
import { Schema } from "effect";

import { asPage, fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
/** Wednesday 25 November 2026, 12:00 UTC. */
const T0 = Date.UTC(2026, 10, 25, 12);
const ORIGIN = "https://leaf.seqwawa.com";
const clock = { now: T0 };
let services: ReturnType<typeof testLeaf>;
let app: ReturnType<(typeof services)["app"]>;

beforeEach(() => {
  clock.now = T0;
  const fake = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")) });
  services = testLeaf(clock, fake.fetcher);
  app = services.app();
});
afterEach(async () => {
  await app.dispose();
});

/** A request as Alice's page sends it: the website's cookie, from Leaf's own page, with the player it believes it is. */
function send(method: string, path: string, body?: Record<string, unknown>): Promise<Response> {
  return Promise.resolve(
    app.request(path, {
      method,
      headers: { Cookie: "seq_session=alice-token", Origin: ORIGIN, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(asPage(path, { player: alice, ...body })) }),
    }),
  );
}

const Answered = Schema.Struct({
  rev: Schema.Number,
  results: Schema.Array(
    Schema.Union([
      Schema.Struct({ id: Schema.String, notes: Schema.Array(Schema.Unknown) }),
      Schema.Struct({ id: Schema.String, refused: Schema.String }),
    ]),
  ),
});
/** A batch of the Works' commands, as Alice's page sends it, and what Leaf answered each. */
async function batch(commands: readonly Record<string, unknown>[]) {
  const response = await send("POST", "/v1/game/play/works", { commands });
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(Answered)(await response.json());
}

/**
 * Puts a yard with its board filled in Alice's place (by default one at tier 8 that knows the order
 * clerk), standing at Leaf's clock now, her there now; opens it, and gives Leaf's tick and the filled orders.
 */
async function keepFilled(w: Yard = clerkFilled(true)): Promise<{ tick: number; filled: Yard["board"] }> {
  Object.assign(w, { at: clock.now, seen: here(w) });
  const text = FACTORY.encode(w);
  await services.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${alice}, 'works', 1, ${text}, ${clock.now})
    `,
  );
  const opened = await send("GET", "/v1/game/play/works");
  expect(opened.status).toBe(200);
  const view = readView(Schema.decodeUnknownSync(Schema.Struct({ state: Schema.Unknown }))(await opened.json()).state);
  if (!view) throw new Error("not a yard");
  const filled = w.board.filter((o) => isFilled(o.want, o.filled));
  expect(filled.length).toBeGreaterThanOrEqual(2);
  return { tick: view.clock, filled };
}

/** Alice's yard as Leaf keeps it. */
async function kept(): Promise<Yard> {
  const [row] = await services.query(
    (sql) => sql<{ state: string }>`SELECT state FROM play_state WHERE player_id = ${alice} AND game = 'works'`,
  );
  const y = row && FACTORY.decode(row.state);
  if (!y) throw new Error("no yard kept");
  return y;
}
/** Alice's Coins entries for the Works, as the ledger has them. */
const earned = () =>
  services.query(
    (sql) => sql`SELECT amount, key FROM coin_entries WHERE player_id = ${alice} AND game = 'works' ORDER BY id`,
  );
/** What Alice's Works commands logged. */
const logged = () =>
  services.query(
    (sql) => sql`SELECT kind, data FROM activity WHERE player_id = ${alice} AND game = 'works' ORDER BY id`,
  );

/** When Alice last did something, as Leaf's list of who is about has it, a couple of seconds on. */
async function actedAt(): Promise<unknown> {
  clock.now += 2000;
  const lists: unknown = await (await send("GET", "/v1/game/presence")).json();
  const present = Schema.decodeUnknownSync(
    Schema.Struct({ present: Schema.Array(Schema.Struct({ acted_at: Schema.NullOr(Schema.String) })) }),
  )(lists).present;
  expect(present).toHaveLength(1);
  return present[0]?.acted_at;
}

describe("a hand-over the Works' page sends by itself, on a yard without the order clerk", () => {
  it.each([
    ["a yard of tier 4", boardFilled],
    ["a yard of tier 8", () => clerkFilled(false)],
  ])(
    "on %s is refused `locked`, paying, handing over and logging nothing, and is not the player at the keys; one pressed is paid as always",
    async (_, yard) => {
      const { tick, filled } = await keepFilled(yard());
      const [a, b] = filled;
      if (!a || !b) throw new Error("not two filled orders");
      const before = await kept();
      expect(before.open.autohand).toBe(false);
      expect((await send("PUT", "/v1/game/presence", { place: "works" })).status).toBe(200);
      const marked = [
        { id: "auto-1", do: "handOver", order: a.id, auto: true, tick },
        { id: "auto-2", do: "handOver", order: b.id, auto: true, tick },
      ];
      expect((await batch(marked)).results).toEqual([
        { id: "auto-1", refused: LOCKED },
        { id: "auto-2", refused: LOCKED },
      ]);
      const after = await kept();
      expect([after.handed, after.board.map((o) => o.id), await earned(), await logged()]).toEqual([
        before.handed,
        before.board.map((o) => o.id),
        [],
        [],
      ]);
      expect(await actedAt()).toBeNull();
      // Sent again, as a page that lost Leaf's answer sends it: answered as before, and still nothing.
      expect((await batch(marked)).results).toEqual([
        { id: "auto-1", refused: LOCKED },
        { id: "auto-2", refused: LOCKED },
      ]);
      expect([(await kept()).handed, await earned(), await logged()]).toEqual([before.handed, [], []]);
      // Pressed, the same order is handed over, paid into the till and logged, and Alice is at the keys.
      const pressedAt = clock.now;
      expect((await batch([{ id: "hand-1", do: "handOver", order: a.id, tick }])).results).toEqual([
        { id: "hand-1", notes: expect.any(Array) },
      ]);
      const pressed = await kept();
      expect([pressed.handed - before.handed, pressed.till - before.till >= a.pay * MILLI]).toEqual([1, true]);
      expect((await logged()).map((l) => [l.kind, JSON.parse(String(l.data)).order])).toEqual([["works_order", a.id]]);
      expect(await actedAt()).toBe(new Date(pressedAt).toISOString());
    },
  );
});

describe("a hand-over the Works' page sends by itself, on a yard with the order clerk", () => {
  it("sent again in the same batch, as a page that lost Leaf's answer sends it, is answered as before and pays, hands over and logs once", async () => {
    const { tick, filled } = await keepFilled();
    const [a, b] = filled;
    if (!a || !b) throw new Error("not two filled orders");
    const before = await kept();
    const commands = [
      { id: "auto-1", do: "handOver", order: a.id, auto: true, tick },
      { id: "auto-2", do: "handOver", order: b.id, auto: true, tick },
      // The page collects too, now and then: the till paid into the ledger.
      { id: "collect-1", do: "collect", tick },
    ];
    const first = await batch(commands);
    expect(first.results.map((r) => ("refused" in r ? r.refused : r.id))).toEqual(["auto-1", "auto-2", "collect-1"]);
    const once = { yard: await kept(), coins: await earned(), log: await logged() };
    const pay = Math.floor((before.till + (a.pay + b.pay) * MILLI) / MILLI);
    expect([once.yard.handed - before.handed, once.yard.till < MILLI]).toEqual([2, true]);
    expect(once.coins).toEqual([{ amount: pay, key: expect.stringMatching(/^works:.+:bank:\d+$/) }]);
    expect(once.log.map((l) => [l.kind, JSON.parse(String(l.data)).order])).toEqual([
      ["works_order", a.id],
      ["works_order", b.id],
    ]);

    // The answer was lost: the page sends the same batch again, under the same ids.
    clock.now += 2000;
    const again = await batch(commands);
    expect(again.results).toEqual(first.results);
    const twice = { yard: await kept(), coins: await earned(), log: await logged() };
    expect([twice.yard.handed, twice.yard.till, twice.coins, twice.log]).toEqual([
      once.yard.handed,
      once.yard.till,
      once.coins,
      once.log,
    ]);
    // Under a new id, the order is not there to hand over: an order's id is never used again.
    const fresh = await batch([{ id: "auto-3", do: "handOver", order: a.id, auto: true, tick }]);
    expect(fresh.results).toEqual([{ id: "auto-3", refused: "not_filled" }]);
    expect((await kept()).handed).toBe(once.yard.handed);
  });

  it("is not the player at the keys: a batch of nothing else leaves them away, and one they pressed does not", async () => {
    const { tick, filled } = await keepFilled();
    const [a, b] = filled;
    if (!a || !b) throw new Error("not two filled orders");
    const handed = (await kept()).handed;
    expect((await send("PUT", "/v1/game/presence", { place: "works" })).status).toBe(200);
    expect(await actedAt()).toBeNull();
    expect((await batch([{ id: "auto-1", do: "handOver", order: a.id, auto: true, tick }])).results).toEqual([
      { id: "auto-1", notes: expect.any(Array) },
    ]);
    expect(await actedAt()).toBeNull();
    const pressedAt = clock.now;
    expect((await batch([{ id: "hand-1", do: "handOver", order: b.id, tick }])).results).toEqual([
      { id: "hand-1", notes: expect.any(Array) },
    ]);
    expect(await actedAt()).toBe(new Date(pressedAt).toISOString());
    // Both were handed over, and both logged as hand-overs.
    expect([(await kept()).handed - handed, (await logged()).map((l) => l.kind)]).toEqual([
      2,
      ["works_order", "works_order"],
    ]);
  });
});
