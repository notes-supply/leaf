/**
 * The one-time land refund (`world/land-refund.ts`): a yard that paid more for the land it owns than
 * today's rule charges for it is paid the difference in Coins the first time its page asks for the world, once, and
 * told once; a merged player's purchases count for the yard they went to.
 */
import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { minecraftId, type PlayerId, playerId, PURSE_HEADER } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { readWorld } from "@sequoia-leaf/world";
import { Effect, Option, Schema } from "effect";

import { WorldShown } from "../src/api/schemas.ts";
import { PlayStore } from "../src/play/store.ts";
import { mergeInto } from "../src/players/merge.ts";
import { LAND_REFUND, refundKey } from "../src/world/land-refund.ts";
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
    leaf.query((sql) => sql`SELECT amount, reason, game FROM coin_entries WHERE key = ${refundKey(player)}`);
  return { leaf, send, seen, told, owning, buyingNext, bought, paid };
}

describe("the land refund", () => {
  it("pays a yard what it paid for its land above today's cost of it, the purse after on the answer that pays it", async () => {
    const { leaf, send, owning, bought, paid } = await open();
    const cost = await owning(alice);
    expect(cost).toBeGreaterThan(0);
    await bought(alice, cost);
    await bought(alice, 123_000);
    const res = await send("GET", "/v1/game/world", alice);
    expect(shown(await res.json()).refund).toEqual({ coins: 123_000 });
    expect(await paid(alice)).toEqual([{ amount: 123_000, reason: LAND_REFUND, game: "works" }]);
    const [held] = await leaf.query<{ balance: number }>(
      (sql) => sql`SELECT balance FROM coins WHERE player_id = ${alice}`,
    );
    expect(JSON.parse(res.headers.get(PURSE_HEADER) ?? "null")).toMatchObject({ coins: held?.balance });
    expect(held?.balance).toBeGreaterThanOrEqual(123_000);
  });

  it("is paid once, however often and at once the page asks, and said till told", async () => {
    const { seen, told, owning, bought, paid } = await open();
    await bought(alice, (await owning(alice)) + 50_000);
    const asks = await Promise.all([seen(alice), seen(alice), seen(alice)]);
    expect(asks.map((a) => a.refund?.coins)).toEqual([50_000, 50_000, 50_000]);
    expect(await paid(alice)).toHaveLength(1);
    expect(await told(alice)).toEqual({ told: true });
    expect(await seen(alice)).not.toHaveProperty("refund");
    expect(await told(alice)).toEqual({ told: false });
    expect(await paid(alice)).toHaveLength(1);
  });

  it("pays nothing to a yard that paid today's cost or less, nor to one that bought no land, and says nothing", async () => {
    const { leaf, seen, told, owning, bought, paid } = await open();
    await bought(alice, (await owning(alice)) - 40_000);
    expect(await seen(alice)).not.toHaveProperty("refund");
    expect(await seen(bob)).not.toHaveProperty("refund");
    expect(await told(alice)).toEqual({ told: false });
    expect([...(await paid(alice)), ...(await paid(bob))]).toEqual([]);
    // Settled at nothing, it is not worked out again.
    expect(await leaf.query((sql) => sql`SELECT player_id AS player, coins FROM works_land_refunds`)).toEqual([
      { player: alice, coins: 0 },
    ]);
  });

  it("is not changed by a plot bought after the price rules changed: it adds the same to what was paid and to the cost", async () => {
    const { seen, owning, buyingNext, bought } = await open();
    await bought(alice, (await owning(alice, 1)) + 70_000);
    await bought(alice, await buyingNext(alice), T0);
    expect((await seen(alice)).refund?.coins).toBe(70_000);
  });

  it("is nothing where what was paid is over today's cost by less than 1,000 Coins, as rounding alone can make it", async () => {
    const { seen, owning, bought, paid } = await open();
    await bought(alice, (await owning(alice)) + 999);
    expect(await seen(alice)).not.toHaveProperty("refund");
    expect(await paid(alice)).toEqual([]);
  });

  it("follows the yard: a player merged into its holder counts their purchases for it, and it is paid to the holder", async () => {
    const { leaf, seen, owning, bought, paid } = await open();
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
    expect((await seen(alice)).refund).toEqual({ coins: 20_000 });
    await leaf.run(mergeInto(alice, bob, minecraftId("b0b0b0b0-0000-4000-8000-000000000749"), T0));
    expect((await seen(bob)).refund).toEqual({ coins: 20_000 });
    expect(
      await leaf.query((sql) => sql`SELECT count(*) AS n FROM coin_entries WHERE key LIKE ${"works:land-refund:%"}`),
    ).toEqual([{ n: 1 }]);
  });
});
