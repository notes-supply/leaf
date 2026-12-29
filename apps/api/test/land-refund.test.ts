/**
 * The second land refund (`world/land-refund.ts`, 13-12: land stops rising at step 10): a yard that paid more for the land
 * it owns than the rule now charges for it, less what the first refund paid back, is paid the difference in Coins once:
 * the first time its page asks for the world, or before a batch of its buys a plot. Told once; a merged player's purchases
 * count for the yard they went to.
 */
import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { minecraftId, type PlayerId, playerId, PURSE_HEADER } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { readNotes } from "@sequoia-leaf/factory/page.ts";
import { REASON } from "@sequoia-leaf/factory/reasons.ts";
import { readWorld } from "@sequoia-leaf/world";
import { Effect, Option, Schema } from "effect";

import payOutposts, { outpostPrices, outpostRefunds } from "../migrations/0089_works_outpost_refunds.ts";
import refundIslands from "../migrations/0091_works_sky_refunds.ts";
import { Played, WorldShown } from "../src/api/schemas.ts";
import { PlayStore } from "../src/play/store.ts";
import { mergeInto } from "../src/players/merge.ts";
import {
  CLERK_REFUND,
  clerkRefundKey,
  FELL_REFUND,
  fellRefundKey,
  flatRefundKey,
  LAND_REFUND,
  refundKey,
  roomRefundKey,
} from "../src/world/land-refund.ts";
import { landsOf } from "../src/world/land.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const carol = playerId("10000000-0000-0000-0000-000000000003");
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token" };
const ORIGIN = "https://leaf.seqwawa.com";
const T0 = Date.UTC(2026, 11, 12, 12);
const BEFORE = Date.UTC(2026, 11, 11, 12);

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const [one = -1, two = -1] = world.sites.filter((s) => s.kind === "home").map((s) => s.id);

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

const shown = Schema.decodeUnknownSync(WorldShown);

/** A Leaf with the world open, Alice and Bob each holding a home with a new yard on it. */
async function open() {
  const clock = { now: T0 };
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
  });
  const leaf = testLeaf(clock, fetcher, { worldOpen: true });
  const app = leaf.app();
  leaves.push(leaf, app);
  const send = (method: string, path: string, player: PlayerId, body?: unknown) =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: { Cookie: `seq_session=${SESSIONS[player]}`, Origin: ORIGIN, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  const seen = async (player: PlayerId) => shown(await (await send("GET", "/v1/game/world", player)).json());
  const told = async (player: PlayerId) => (await send("POST", "/v1/game/world/refund", player)).json();
  expect((await send("POST", "/v1/game/world/claim", alice, { site: one })).status).toBe(200);
  expect((await send("POST", "/v1/game/world/claim", bob, { site: two })).status).toBe(200);
  const yardOf = (player: PlayerId) =>
    leaf.run(
      Effect.gen(function* () {
        const store = yield* PlayStore;
        const text = Option.getOrThrow(yield* store.read(player, "works")).state;
        const yard = F.decode(text, landsOf(text, yield* store.lands(F.landsNamed(text))));
        if (yard === null) throw new Error("the yard does not read");
        return yard;
      }),
    );
  const keep = (player: PlayerId, y: F.Yard) => {
    const text = F.encode(y);
    return leaf.query(
      (sql) => sql`UPDATE play_state SET state = ${text}, rev = rev + 1 WHERE player_id = ${player} AND game = 'works'`,
    );
  };
  /** Gives the player's yard every plot of its land it does not own but the last `leave`, as if bought: what its land costs today. */
  const owning = async (player: PlayerId, leave = 0): Promise<number> => {
    const y = await yardOf(player);
    const more = y.land.plots.filter((p) => !y.plots.includes(p.plot));
    for (const p of more.slice(0, more.length - leave)) y.plots.push(p.plot);
    await keep(player, y);
    return F.landCost(await yardOf(player));
  };
  /** Gives the player's yard the next plot it does not own, at what today's rules ask for it: that price. */
  const buyingNext = async (player: PlayerId): Promise<number> => {
    const y = await yardOf(player);
    const p = y.land.plots.find((q) => !y.plots.includes(q.plot));
    if (p === undefined) throw new Error("the yard owns all its land");
    const price = F.plotPrice(y, p.plot);
    y.plots.push(p.plot);
    await keep(player, y);
    return price;
  };
  let n = 0;
  /** A plot purchase on the ledger, as the Works posts it, for `coins` at `at`. */
  const bought = (player: PlayerId, coins: number, at = BEFORE) =>
    leaf.query((sql) =>
      Effect.gen(function* () {
        n++;
        yield* sql`INSERT OR IGNORE INTO coins (player_id, balance) VALUES (${player}, 0)`;
        yield* sql`INSERT INTO coin_entries (player_id, amount, reason, game, key, at, earned)
          VALUES (${player}, ${coins}, 'Earned in the Works', 'works', ${`t:${n}:in`}, ${at}, 1)`;
        return yield* sql`INSERT INTO coin_entries (player_id, amount, reason, game, key, at, earned)
          VALUES (${player}, ${-coins}, 'A plot for the Works', 'works', ${`t:${n}:plot`}, ${at}, 1)`;
      }),
    );
  const paid = (player: PlayerId) =>
    leaf.query((sql) => sql`SELECT amount, reason, game FROM coin_entries WHERE key = ${flatRefundKey(player)}`);
  /** The first refund settled for the player at `coins`, told or not, as migration 70's table keeps it. */
  const firstPaid = (player: PlayerId, coins: number, said: boolean) =>
    leaf.query(
      (sql) =>
        sql`INSERT INTO works_land_refunds (player_id, coins, at, told_at) VALUES (${player}, ${coins}, ${BEFORE}, ${said ? BEFORE : null})`,
    );
  /**
   * Redwoods felled, as the Works posts them: `prices` paid, one entry a tree; and the player's yard owning all its land
   * (a redwood is felled only on land the yard owns) with that many felled. Says how many its yard reads back felled.
   */
  const felling = async (player: PlayerId, prices: readonly number[]) => {
    await owning(player);
    const y = await yardOf(player);
    for (let t = 0, k = 0; t < y.felled.length && k < prices.length; t++, k++) y.felled[t] = 1;
    await keep(player, y);
    await leaf.query((sql) =>
      Effect.gen(function* () {
        yield* sql`INSERT OR IGNORE INTO coins (player_id, balance) VALUES (${player}, 0)`;
        for (const price of prices) {
          n++;
          yield* sql`INSERT INTO coin_entries (player_id, amount, reason, game, key, at, earned)
            VALUES (${player}, ${price}, 'Earned in the Works', 'works', ${`t:${n}:in`}, ${BEFORE}, 1)`;
          yield* sql`INSERT INTO coin_entries (player_id, amount, reason, game, key, at, earned)
            VALUES (${player}, ${-price}, 'Felled in the Works', 'works', ${`t:${n}:fell`}, ${BEFORE}, 1)`;
        }
        return [];
      }),
    );
    return (await yardOf(player)).felled.filter((t) => t === 1).length;
  };
  const fellPaid = (player: PlayerId) =>
    leaf.query((sql) => sql`SELECT amount, reason, game FROM coin_entries WHERE key = ${fellRefundKey(player)}`);
  /** The player's yard knowing the order clerk, and, where `owed`, noted as knowing it when it got cheaper (migration 87). */
  const knowingClerk = async (player: PlayerId, owed = true) => {
    const y = await yardOf(player);
    y.done = [...y.done, F.goal("clerk")];
    F.reopen(y);
    await keep(player, y);
    if (owed) await leaf.query((sql) => sql`INSERT INTO works_clerk_owed (player_id) VALUES (${player})`);
    return F.clerkRefund(await yardOf(player));
  };
  const clerkPaid = (player: PlayerId) =>
    leaf.query((sql) => sql`SELECT amount, reason, game FROM coin_entries WHERE key = ${clerkRefundKey(player)}`);
  const roomPaid = (player: PlayerId) =>
    leaf.query((sql) => sql`SELECT amount, reason, game FROM coin_entries WHERE key = ${roomRefundKey(player)}`);
  return {
    roomPaid,
    leaf,
    send,
    seen,
    told,
    yardOf,
    keep,
    owning,
    buyingNext,
    bought,
    paid,
    firstPaid,
    felling,
    fellPaid,
    knowingClerk,
    clerkPaid,
  };
}

/** What each redwood cost before 13-12: the first 1,000, each after half as much again, rounded down to a whole 100, for ever. */
const oldFellPrices = (n: number): number[] => {
  const out: number[] = [];
  for (let p = 1000; out.length < n; p = Math.floor((p + Math.floor(p / 2)) / 100) * 100) out.push(p);
  return out;
};

/** One step of the old rise from `r` thousandths: 8%, rounded down. */
const step = (r: number): number => Math.floor((r * 8) / 100);
/** The area under the old rise from none to `n` steps, in thousandths. */
const to = (n: number): number => {
  let [r, sum] = [1000, 0];
  for (let k = 0; k < Math.floor(n); k++) [sum, r] = [sum + r + step(r) / 2, r + step(r)];
  const f = n - Math.floor(n);
  return sum + r * f + (step(r) * f * f) / 2;
};
/** The rise before 13-12, 8% a step for ever: what a yard paid for land bought under it. */
function oldCost(land: F.Land, order: readonly F.Plot[]): number {
  let [coins, worth] = [0, 0];
  for (const id of order) {
    const p = land.plots[id];
    if (p === undefined) continue;
    const base = F.riseWorth(land, p);
    coins += F.rises(p)
      ? Math.floor((500_000 * (to((worth + base) / 500_000) - to(worth / 500_000))) / 1_000_000) * 1000
      : base;
    if (F.rises(p)) worth += base;
  }
  return coins;
}

describe("home land refunds", () => {
  it("subtracts both earlier payments and never pays more than the saving on the home", async () => {
    const { leaf, seen, owning, bought, roomPaid, firstPaid, told } = await open();
    const cost = await owning(alice);
    await bought(alice, cost + 1_000_000);
    await firstPaid(alice, 100_000, true);
    await leaf.query(
      (sql) =>
        sql`INSERT INTO works_flat_land_refunds (player_id,coins,at,told_at) VALUES (${alice},300000,${BEFORE},${BEFORE})`,
    );
    expect((await seen(alice)).refund).toEqual({ coins: 600_000, room: true });
    await told(alice);
    expect((await seen(alice)).refund).toBeUndefined();
    expect(await roomPaid(alice)).toHaveLength(1);
    await bought(bob, (await owning(bob)) + 8_000_000);
    await leaf.query(
      (sql) => sql`INSERT INTO works_flat_land_refunds (player_id,coins,at) VALUES (${bob},0,${BEFORE})`,
    );
    expect((await seen(bob)).refund).toEqual({ coins: 4_500_000, room: true });
  });

  it("pays a yard that bought across step 10, bare and built plots, what it paid above the new cost, the purse after on the answer", async () => {
    const { leaf, send, yardOf, owning, bought, paid } = await open();
    const cost = await owning(alice);
    const y = await yardOf(alice);
    const owned = y.land.plots.filter((p) => y.plots.includes(p.plot));
    // Its land climbs past the join, and holds bare land and land with something in the ground.
    expect(F.risingWorth(y)).toBeGreaterThan(5_000_000);
    expect(owned.some((p) => F.rises(p) && F.isBare(y.land, p.plot))).toBe(true);
    expect(owned.some((p) => F.rises(p) && !F.isBare(y.land, p.plot))).toBe(true);
    const before = oldCost(y.land, y.plots);
    expect(before).toBeGreaterThan(cost);
    await bought(alice, before);
    const res = await send("GET", "/v1/game/world", alice);
    expect(shown(await res.json()).refund).toEqual({ coins: before - cost, flat: true, room: true });
    expect(await paid(alice)).toEqual([{ amount: before - F.fullLandCost(y), reason: LAND_REFUND, game: "works" }]);
    const [held] = await leaf.query<{ balance: number }>(
      (sql) => sql`SELECT balance FROM coins WHERE player_id = ${alice}`,
    );
    expect(JSON.parse(res.headers.get(PURSE_HEADER) ?? "null")).toMatchObject({ coins: held?.balance });
  });

  it("is paid once, however often and at once the page asks: a second run pays nothing; said till told", async () => {
    const { seen, told, owning, bought, roomPaid: paid } = await open();
    await bought(alice, (await owning(alice)) + 50_000);
    const asks = await Promise.all([seen(alice), seen(alice), seen(alice)]);
    expect(asks.map((a) => a.refund?.coins)).toEqual([50_000, 50_000, 50_000]);
    expect(await paid(alice)).toHaveLength(1);
    expect(await told(alice)).toEqual({ told: true });
    expect(await seen(alice)).not.toHaveProperty("refund");
    // More paid on the ledger after it settled changes nothing: it is not worked out again.
    await bought(alice, 80_000);
    expect(await seen(alice)).not.toHaveProperty("refund");
    expect(await told(alice)).toEqual({ told: false });
    expect(await paid(alice)).toHaveLength(1);
  });

  it("counts what the first refund paid as paid back, never takes Coins, and says a first refund not yet told with it", async () => {
    const { seen, owning, bought, roomPaid: paid, firstPaid } = await open();
    await bought(alice, (await owning(alice)) + 50_000);
    await firstPaid(alice, 30_000, false);
    expect((await seen(alice)).refund).toEqual({ coins: 50_000, room: true });
    expect(await paid(alice)).toEqual([{ amount: 20_000, reason: LAND_REFUND, game: "works" }]);
    await bought(bob, (await owning(bob)) + 10_000);
    await firstPaid(bob, 60_000, true);
    expect(await seen(bob)).not.toHaveProperty("refund");
    expect(await paid(bob)).toEqual([]);
  });

  it("pays nothing to a yard that paid the new cost or less, nor to one that bought no land; settles the first refund too", async () => {
    const { leaf, seen, told, owning, bought, roomPaid: paid } = await open();
    await bought(alice, (await owning(alice)) - 40_000);
    expect(await seen(alice)).not.toHaveProperty("refund");
    expect(await seen(bob)).not.toHaveProperty("refund");
    expect(await told(alice)).toEqual({ told: false });
    expect([...(await paid(alice)), ...(await paid(bob))]).toEqual([]);
    // Settled at nothing, neither refund is worked out again.
    expect(await leaf.query((sql) => sql`SELECT player_id AS player, coins FROM works_flat_land_refunds`)).toEqual([
      { player: alice, coins: 0 },
    ]);
    expect(
      await leaf.query(
        (sql) => sql`SELECT coins, told_at IS NOT NULL AS told FROM works_land_refunds WHERE player_id = ${alice}`,
      ),
    ).toEqual([{ coins: 0, told: 1 }]);
    expect(
      await leaf.query((sql) => sql`SELECT count(*) AS n FROM coin_entries WHERE key = ${refundKey(alice)}`),
    ).toEqual([{ n: 0 }]);
  });

  it("pays sums under 1,000 Coins too", async () => {
    const { seen, owning, bought, roomPaid: paid } = await open();
    await bought(alice, (await owning(alice)) + 999);
    expect((await seen(alice)).refund).toEqual({ coins: 999, room: true });
    expect(await paid(alice)).toHaveLength(1);
  });

  it("is not changed by a plot bought at the new price: it adds the same to what was paid and to the cost", async () => {
    const { seen, owning, buyingNext, bought } = await open();
    await bought(alice, (await owning(alice, 1)) + 70_000);
    await bought(alice, await buyingNext(alice), T0);
    expect((await seen(alice)).refund?.coins).toBe(70_000);
  });

  it("is settled before a batch that buys a plot is played, whatever the batch comes to", async () => {
    const { leaf, send, owning, bought, roomPaid: paid } = await open();
    await bought(alice, (await owning(alice, 1)) + 15_000);
    const [row] = await leaf.query<{ placed: number }>(
      (sql) => sql`SELECT placed FROM play_state WHERE player_id = ${alice} AND game = 'works'`,
    );
    await send("POST", "/v1/game/play/works", alice, {
      player: alice,
      on: (row?.placed ?? 0) > 0 ? String(row?.placed) : null,
      commands: [{ id: "buy-1", tick: 0, do: "buyPlot", plot: "nowhere", price: 1 }],
    });
    expect(await paid(alice)).toEqual([{ amount: 15_000, reason: LAND_REFUND, game: "works" }]);
  });

  it("follows the yard: a player merged into its holder counts their purchases for it, and it is paid to the holder", async () => {
    const { leaf, seen, owning, bought, roomPaid: paid } = await open();
    const cost = await owning(alice);
    await bought(alice, cost - 10_000);
    await bought(carol, 35_000);
    await leaf.query(
      (sql) =>
        sql`INSERT INTO merges (from_id, into_id, account, moved, merged_at) VALUES (${carol}, ${alice}, 'discord:3', '{}', ${T0})`,
    );
    expect((await seen(alice)).refund?.coins).toBe(25_000);
    expect(await paid(alice)).toHaveLength(1);
    expect(await paid(carol)).toEqual([]);
  });

  it("stays settled when the account is linked to another: carried to the player merged into, never paid twice", async () => {
    const { leaf, seen, owning, bought } = await open();
    await bought(alice, (await owning(alice)) + 20_000);
    expect((await seen(alice)).refund).toEqual({ coins: 20_000, room: true });
    await leaf.run(mergeInto(alice, bob, minecraftId("b0b0b0b0-0000-4000-8000-000000000749"), T0));
    expect((await seen(bob)).refund).toEqual({ coins: 20_000, room: true });
    expect(
      await leaf.query(
        (sql) => sql`SELECT count(*) AS n FROM coin_entries WHERE key LIKE ${"works:land-refund-room:%"}`,
      ),
    ).toEqual([{ n: 1 }]);
  });
});

describe("the felling refund", () => {
  it("pays a yard that felled more than ten redwoods what it paid above today's cost, once, said till told", async () => {
    const { seen, told, felling, fellPaid } = await open();
    const old = oldFellPrices(12);
    expect(old.slice(10)).toEqual([54_900, 82_300]);
    expect(await felling(alice, old)).toBe(12);
    const owed = old.reduce((a, b) => a + b, 0) - F.felledCost(12);
    expect(owed).toBe(54_900 + 82_300 - 2 * 36_600);
    const asks = await Promise.all([seen(alice), seen(alice)]);
    expect(asks.map((a) => a.refund)).toEqual([
      { coins: owed, felled: true },
      { coins: owed, felled: true },
    ]);
    expect(await fellPaid(alice)).toEqual([{ amount: owed, reason: FELL_REFUND, game: "works" }]);
    expect(await told(alice)).toEqual({ told: true });
    expect(await seen(alice)).not.toHaveProperty("refund");
    expect(await fellPaid(alice)).toHaveLength(1);
  });

  it("pays nothing to a yard that felled ten or fewer, nor to one that felled none; settled, it is not worked out again", async () => {
    const { leaf, seen, felling, fellPaid } = await open();
    await felling(alice, oldFellPrices(10));
    expect(await seen(alice)).not.toHaveProperty("refund");
    expect(await seen(bob)).not.toHaveProperty("refund");
    expect([...(await fellPaid(alice)), ...(await fellPaid(bob))]).toEqual([]);
    expect(await leaf.query((sql) => sql`SELECT player_id AS player, coins FROM works_fell_refunds`)).toEqual([
      { player: alice, coins: 0 },
    ]);
  });

  it("is said beside a land refund on the one card, and carried to the player merged into", async () => {
    const { leaf, seen, owning, bought, felling } = await open();
    await bought(alice, (await owning(alice)) + 20_000);
    await felling(alice, oldFellPrices(11));
    expect((await seen(alice)).refund).toEqual({ coins: 20_000 + 54_900 - 36_600, room: true, felled: true });
    await leaf.run(mergeInto(alice, bob, minecraftId("b0b0b0b0-0000-4000-8000-000000000750"), T0));
    expect((await seen(bob)).refund).toEqual({ coins: 20_000 + 54_900 - 36_600, room: true, felled: true });
    expect(
      await leaf.query((sql) => sql`SELECT count(*) AS n FROM coin_entries WHERE key LIKE ${"works:fell-refund:%"}`),
    ).toEqual([{ n: 1 }]);
  });
});

describe("the outpost refund", () => {
  it("uses each old receipt, including repeats, and follows a merged account", () => {
    const receipts = outpostPrices.map(([paid], n) => {
      expect(F.outpostPrice(n)).toEqual(outpostPrices[n]?.[1] ?? -1);
      return { player: alice, paid };
    });
    const all = outpostPrices.reduce((sum, [paid, now]) => sum + paid - now, 0);
    const refunds = outpostRefunds(
      [...receipts, { player: bob, paid: 50_000 }],
      [
        { previous: alice, current: bob },
        { previous: bob, current: carol },
      ],
    );
    expect([...refunds]).toEqual([[carol, all + 35_000]]);
  });

  it("pays the purse once at cutover and shows the refund until told, even with no gate left", async () => {
    const { leaf, seen, told, knowingClerk, bought, owning } = await open();
    const room = 999;
    await bought(alice, (await owning(alice)) + room);
    const clerk = await knowingClerk(alice);
    const buy = async (id: string, price: number) => {
      await leaf.query(
        (sql) => sql`
        INSERT INTO coin_entries (player_id, amount, reason, game, key, at, earned)
        VALUES (${alice}, ${price}, 'Earned in the Works', 'works', ${id + ":in"}, ${T0}, 1),
               (${alice}, ${-price}, 'An outpost for the Works', 'works', ${id}, ${T0}, 1)
      `,
      );
    };
    await buy("first", 50_000);
    await buy("second", 150_000);
    const balance = async () =>
      (await leaf.query<{ n: number }>((sql) => sql`SELECT balance AS n FROM coins WHERE player_id = ${alice}`))[0]
        ?.n ?? 0;
    const before = await balance();
    await leaf.query((sql) => sql`DROP TABLE works_outpost_refunds`);
    await leaf.run(payOutposts);
    expect(await balance()).toBe(before + 135_000);
    // The new second gate costs what the old first did.
    await buy("later", 50_000);
    const asks = await Promise.all([seen(alice), seen(alice)]);
    for (const ask of asks)
      expect(ask.refund).toEqual({ coins: 135_000 + clerk + room, outposts: true, clerk: true, room: true });
    expect(await told(alice)).toEqual({ told: true });
    expect(await seen(alice)).not.toHaveProperty("refund");
    expect(await balance()).toBe(before + 135_000 + clerk + room);
    expect(
      await leaf.query((sql) => sql`SELECT amount, earned FROM coin_entries WHERE reason = 'Outposts got cheaper'`),
    ).toEqual([{ amount: 135_000, earned: 0 }]);
  });
});

describe("the Sky Islands refund", () => {
  it("returns paid flights at upgrade, leaving Crates and specialist launches alone", async () => {
    const { leaf, seen, told, yardOf, keep, owning, bought } = await open();
    await bought(alice, (await owning(alice)) + 20_000);
    const yard = await yardOf(alice);
    yard.launches.ever.set([27, 0, 0, 0, 9]);
    yard.launches.spent.set([27, 0, 0, 0, 1]);
    yard.launches.levels[F.TRACK_IDS.indexOf("crates")] = 2;
    yard.launches.levels[F.TRACK_IDS.indexOf("mainspring")] = 1;
    await keep(alice, yard);
    await leaf.query(
      (sql) => sql`
      UPDATE play_state SET state = json_set(state, '$.sky', json('{"flights":"orhbp","show":1}'))
      WHERE player_id = ${alice} AND game = 'works'
    `,
    );
    await leaf.query((sql) => sql`DROP TABLE works_sky_refunds`);
    await leaf.run(refundIslands);
    yard.launches.spent[F.LAUNCH_KINDS.indexOf("any")] = 3;
    expect(F.encode(await yardOf(alice))).toBe(F.encode(yard));
    const entries = () =>
      leaf.query(
        (sql) => sql`
      SELECT amount, earned FROM coin_entries WHERE player_id = ${alice} AND reason = 'Sky Islands refund'
    `,
      );
    expect(await entries()).toEqual([{ amount: 30_000_000, earned: 0 }]);
    const refund = { coins: 30_020_000, room: true, sky: { coins: 30_000_000, launches: 24 } };
    expect((await seen(alice)).refund).toEqual(refund);
    expect((await seen(alice)).refund).toEqual(refund);
    expect(await seen(bob)).not.toHaveProperty("refund");
    await leaf.run(mergeInto(alice, bob, minecraftId("b0b0b0b0-0000-4000-8000-000000000751"), T0));
    expect((await seen(bob)).refund).toEqual(refund);
    expect(await told(bob)).toEqual({ told: true });
    expect(await told(bob)).toEqual({ told: false });
    expect(await seen(bob)).not.toHaveProperty("refund");
    expect(await entries()).toHaveLength(1);
  });
});

describe("the order clerk's refund", () => {
  it("pays a yard that knew the clerk when it got cheaper what it paid above the price now, once, said till told", async () => {
    const { seen, told, knowingClerk, clerkPaid } = await open();
    const owed = await knowingClerk(alice);
    expect(owed).toBeGreaterThan(0);
    const asks = await Promise.all([seen(alice), seen(alice)]);
    expect(asks.map((a) => a.refund)).toEqual([
      { coins: owed, clerk: true },
      { coins: owed, clerk: true },
    ]);
    expect(await clerkPaid(alice)).toEqual([{ amount: owed, reason: CLERK_REFUND, game: "works" }]);
    expect(await told(alice)).toEqual({ told: true });
    expect(await seen(alice)).not.toHaveProperty("refund");
    expect(await clerkPaid(alice)).toHaveLength(1);
  });

  it("pays nothing to a yard that learnt the clerk at the new price, nor to one owed that does not know it", async () => {
    const { leaf, seen, knowingClerk, clerkPaid } = await open();
    await knowingClerk(alice, false);
    await leaf.query((sql) => sql`INSERT INTO works_clerk_owed (player_id) VALUES (${bob})`);
    expect(await seen(alice)).not.toHaveProperty("refund");
    expect(await seen(bob)).not.toHaveProperty("refund");
    expect([...(await clerkPaid(alice)), ...(await clerkPaid(bob))]).toEqual([]);
    expect(await leaf.query((sql) => sql`SELECT player_id AS player, coins FROM works_clerk_refunds`)).toEqual([
      { player: bob, coins: 0 },
    ]);
  });

  it("is owed by the player merged into when the merged yard knew it, and paid once", async () => {
    const { leaf, seen, knowingClerk } = await open();
    const owed = await knowingClerk(alice);
    await leaf.run(mergeInto(alice, bob, minecraftId("b0b0b0b0-0000-4000-8000-000000000751"), T0));
    expect(await leaf.query((sql) => sql`SELECT player_id AS player FROM works_clerk_owed`)).toEqual([{ player: bob }]);
    const refund = (await seen(bob)).refund;
    expect(refund === undefined || refund.clerk === true).toBe(true);
    expect(
      await leaf.query((sql) => sql`SELECT count(*) AS n FROM coin_entries WHERE key LIKE ${"works:clerk-refund:%"}`),
    ).toEqual([{ n: refund === undefined ? 0 : 1 }]);
    expect(owed).toBeGreaterThan(0);
  });
});

describe("equipment study refunds", () => {
  async function waiting() {
    const { leaf, send, yardOf } = await open();
    const y = await yardOf(alice);
    const owed = Math.ceil((4800 * F.arrivalOf(F.item("star"), y.open.tier)) / F.MILLI);
    await leaf.query(
      (sql) => sql`UPDATE play_state SET state = json_insert(state, '$.done[#]', 'fieldbuggy'), rev = rev + 1
      WHERE player_id = ${alice} AND game = 'works'`,
    );
    await leaf.query(
      (sql) => sql`UPDATE play_state SET updated_at = ${BEFORE} WHERE player_id = ${bob} AND game = 'works'`,
    );
    const collect = async (player: PlayerId, id: string) => {
      const [row] = await leaf.query<{ placed: number }>(
        (sql) => sql`SELECT placed FROM play_state WHERE player_id = ${player} AND game = 'works'`,
      );
      const response = await send("POST", "/v1/game/play/works", player, {
        player,
        on: row?.placed ? String(row.placed) : null,
        commands: [{ id, tick: y.tick, do: "collect" }],
      });
      expect(response.status).toBe(200);
      const batch = Schema.decodeUnknownSync(Played)(await response.json());
      return batch.results
        .flatMap((r) => ("notes" in r ? (readNotes(r.notes) ?? []) : []))
        .filter((n) => n.kind === "equipmentRefund");
    };
    const refunds = () =>
      leaf.query(
        (sql) => sql`SELECT amount, earned FROM coin_entries WHERE game = 'works' AND reason = ${REASON.equipment}`,
      );
    const merge = () => leaf.run(mergeInto(alice, bob, minecraftId("b0b0b0b0-0000-4000-8000-000000000751"), T0));
    return { collect, refunds, merge, owed, yardOf };
  }

  it("two pages collecting together pay and announce the refund once, even after the paid yard changes account", async () => {
    const { collect, refunds, merge, owed, yardOf } = await waiting();
    const pages = await Promise.all([collect(alice, "page-a"), collect(alice, "page-b")]);
    expect(pages.flat()).toEqual([{ kind: "equipmentRefund", pay: owed }]);
    expect((await yardOf(alice)).retired.owed).toBe(0);
    await merge();
    expect(await collect(bob, "after-merge")).toEqual([]);
    expect(await refunds()).toEqual([{ amount: owed, earned: 0 }]);
  });

  it("an unpaid yard moved into an existing account pays its new holder once", async () => {
    const { collect, refunds, merge, owed } = await waiting();
    await merge();
    expect(await collect(bob, "first")).toEqual([{ kind: "equipmentRefund", pay: owed }]);
    expect(await collect(bob, "again")).toEqual([]);
    expect(await refunds()).toEqual([{ amount: owed, earned: 0 }]);
  });
});
