import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { minecraftId, type PlayerId, playerId, PURSE_HEADER, visitRoom } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";
import { Effect, Option, Schema } from "effect";

import { WorldShown } from "../src/api/schemas.ts";
import { PlayStore } from "../src/play/store.ts";
import { mergeInto } from "../src/players/merge.ts";
import { giftKey } from "../src/world/founders.ts";
import { landsOf } from "../src/world/land.ts";
import { LiveClient } from "./live-client.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token" };
const ORIGIN = "https://leaf.seqwawa.com";
const T0 = Date.UTC(2026, 11, 11, 12);

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const [one = -1, two = -1] = world.sites.filter((s) => s.kind === "home").map((s) => s.id);

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

const shown = Schema.decodeUnknownSync(WorldShown);

/** A Leaf with the world open, Alice (unless `aliceHomeless`) and Bob each holding a home with a new yard on it. */
async function open(aliceHomeless = false) {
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
  const told = async (player: PlayerId) => (await send("POST", "/v1/game/world/gift", player)).json();
  if (!aliceHomeless) expect((await send("POST", "/v1/game/world/claim", alice, { site: one })).status).toBe(200);
  expect((await send("POST", "/v1/game/world/claim", bob, { site: two })).status).toBe(200);
  // As the re-lay of a yard of before the world keeps it (`world/relay.ts`), in its transaction.
  const relaid = (player: PlayerId) =>
    leaf.query(
      (sql) =>
        sql`INSERT INTO works_relaid (player_id, state, housed, returned, at) VALUES (${player}, '', 0, '[]', ${T0})`,
    );
  const paid = (player: PlayerId) =>
    leaf.query((sql) => sql`SELECT amount, reason, game FROM coin_entries WHERE key = ${giftKey(player)}`);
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
  return { leaf, send, seen, told, relaid, paid, yardOf };
}

describe("a founder", () => {
  it("earns Founder on re-lay, can take it off without losing the banner, and put it back on", async () => {
    const { leaf, relaid, send, seen } = await open();
    await relaid(alice);
    const home = async () => (await seen(bob)).claims.find((c) => c.player === alice);
    const title = { id: "founder", at: T0 };
    expect(await home()).toMatchObject({ name: "Alice", title, founder: true });
    expect(await (await send("GET", "/v1/game/me/titles", alice)).json()).toEqual({
      held: ["founder"],
      worn: "founder",
    });
    expect((await send("DELETE", "/v1/game/me/title", alice)).status).toBe(200);
    expect(await home()).not.toHaveProperty("title");
    expect(await home()).toHaveProperty("founder", true);
    await leaf.query((sql) => sql`DELETE FROM works_relaid`);
    await relaid(alice);
    expect(await home()).not.toHaveProperty("title");
    expect((await send("PUT", "/v1/game/me/title/founder", alice)).status).toBe(200);
    expect(await home()).toHaveProperty("title", title);
  });

  it("tells another player already in their yard when the title changes", async () => {
    const { leaf, relaid, send, seen } = await open();
    await relaid(alice);
    const server = await leaf.serve();
    const other = await LiveClient.open(
      server.origin,
      { cookie: "bob-token", origin: ORIGIN },
      visitRoom("works", bob),
    );
    try {
      await other.welcome();
      expect((await send("DELETE", "/v1/game/me/title", alice)).status).toBe(200);
      expect(await other.next("data")).toMatchObject({ name: "titles" });
      expect((await seen(bob)).claims.find((c) => c.player === alice)).not.toHaveProperty("title");
    } finally {
      other.close();
      await server.close();
    }
  });

  it("cannot wear an unearned title or an award that gives no title", async () => {
    const { leaf, send, seen } = await open();
    await leaf.query((sql) => sql`INSERT INTO awards VALUES (${alice}, 'model-crab', ${T0})`);
    expect(await (await send("GET", "/v1/game/me/titles", alice)).json()).toEqual({ held: [], worn: null });
    expect((await send("PUT", "/v1/game/me/title/founder", alice)).status).toBe(409);
    expect((await send("PUT", "/v1/game/me/title/model-crab", alice)).status).toBe(409);
    expect((await seen(bob)).claims.find((c) => c.player === alice)).not.toHaveProperty("title");
  });

  it("keeps an explicit None through a merge and dates a shared award from the earlier win", async () => {
    const { leaf, relaid, send, seen } = await open();
    await relaid(alice);
    await leaf.query((sql) => sql`INSERT INTO awards VALUES (${bob}, 'founder', ${T0 + 1})`);
    await send("DELETE", "/v1/game/me/title", alice);
    await leaf.run(mergeInto(alice, bob, minecraftId("b0b0b0b0-0000-4000-8000-000000000721"), T0));
    expect((await seen(bob)).claims[0]).not.toHaveProperty("title");
    expect(await (await send("GET", "/v1/game/me/titles", bob)).json()).toEqual({ held: ["founder"], worn: null });
    await send("PUT", "/v1/game/me/title/founder", bob);
    expect((await seen(bob)).claims[0]).toHaveProperty("title", { id: "founder", at: T0 });
  });

  it("is a member whose yard was laid again; their home carries the mark everyone reads, for good", async () => {
    const { leaf, seen, relaid } = await open();
    await relaid(alice);
    const claims = (await seen(bob)).claims;
    expect(claims.find((c) => c.player === alice)).toMatchObject({ site: one, founder: true });
    expect(claims.find((c) => c.player === bob)).not.toHaveProperty("founder");
    // The re-lay's row gone (undone by hand, or its table dropped), the founder stays one.
    await leaf.query((sql) => sql`DELETE FROM works_relaid`);
    expect((await seen(bob)).claims.find((c) => c.player === alice)).toMatchObject({ founder: true });
  });

  it("is a member whose yard of before the world the sweep lays again: paid the full price of its cheapest plot before the home discount", async () => {
    const { leaf, seen, paid, yardOf } = await open(true);
    // A yard of the guild land with a plot it could buy, as the 43 laid on 12-12 were: no home, so Leaf houses it.
    const before = staged("hall");
    const text = F.encode(Object.assign(before, { at: T0 }));
    await leaf.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${alice}, 'works', 1, ${text}, ${T0})`,
    );
    // Asking for the world lays it again first (`relays.due`); the re-lay's row makes Alice a founder (the trigger).
    const { gift, claims } = await seen(alice);
    expect(await leaf.query((sql) => sql`SELECT player_id AS player FROM works_founders`)).toEqual([{ player: alice }]);
    expect(claims.find((c) => c.player === alice)).toMatchObject({ founder: true });
    const after = await yardOf(alice);
    expect(after.land.id).not.toBeUndefined();
    const forSale = after.land.plots
      .filter((p) => F.plotState(after, p.plot).state === "for sale")
      .map((p) => F.fullPlotPrice(after, p.plot));
    expect(forSale.length).toBeGreaterThan(0);
    expect(gift).toEqual({ coins: Math.min(...forSale) });
    // The plot it could buy before is laid again at the same Coin (#697's gate), so the gift is what it was going to be.
    expect(gift?.coins).toBe(F.founderCoins(before));
    expect(await paid(alice)).toEqual([expect.objectContaining({ amount: gift?.coins })]);
  });

  it("is paid Coins once, as many as the cheapest plot their yard can buy next, however often and at once they ask", async () => {
    const { seen, relaid, paid, yardOf } = await open();
    await relaid(alice);
    const coins = F.founderCoins(await yardOf(alice));
    expect(coins).toBeGreaterThan(0);
    const asks = await Promise.all([seen(alice), seen(alice), seen(alice)]);
    expect(asks.map((a) => a.gift)).toEqual([{ coins }, { coins }, { coins }]);
    expect(await seen(alice)).toMatchObject({ gift: { coins } });
    expect(await paid(alice)).toEqual([{ amount: coins, reason: "A founder's gift", game: "works" }]);
  });

  it("sees the gift on their Coins at once: the answer that pays it carries the purse as it stands after", async () => {
    const { leaf, send, relaid } = await open();
    await relaid(alice);
    const res = await send("GET", "/v1/game/world", alice);
    const { gift } = shown(await res.json());
    const purse: unknown = JSON.parse(res.headers.get(PURSE_HEADER) ?? "null");
    const [held] = await leaf.query<{ balance: number }>(
      (sql) => sql`SELECT balance FROM coins WHERE player_id = ${alice}`,
    );
    expect(purse).toMatchObject({ coins: held?.balance });
    expect(held?.balance).toBeGreaterThanOrEqual(gift?.coins ?? Number.POSITIVE_INFINITY);
  });

  it("stays one when they link another account, their gift carried and paid once", async () => {
    const { leaf, seen, relaid } = await open();
    await relaid(alice);
    const { gift } = await seen(alice);
    await leaf.run(mergeInto(alice, bob, minecraftId("b0b0b0b0-0000-4000-8000-000000000721"), T0));
    expect(await leaf.query((sql) => sql`SELECT player_id AS player, gift_key AS key, at FROM works_founders`)).toEqual(
      [{ player: bob, key: giftKey(alice), at: T0 }],
    );
    // Bob's page says the gift Alice's was paid, and pays nothing more.
    const after = await seen(bob);
    expect(after.gift).toEqual(gift);
    expect(after.claims.filter((c) => c.player === bob)).toEqual([
      expect.objectContaining({ founder: true, title: { id: "founder", at: T0 } }),
    ]);
    expect(
      await leaf.query((sql) => sql`SELECT count(*) AS n FROM coin_entries WHERE key LIKE ${"works:founder:%"}`),
    ).toEqual([{ n: 1 }]);
  });

  it("is told once: after the card's button, the gift is not said again, nor paid again", async () => {
    const { seen, told, relaid, paid } = await open();
    await relaid(alice);
    const { gift } = await seen(alice);
    expect(await told(alice)).toEqual({ told: true });
    expect(await seen(alice)).not.toHaveProperty("gift");
    expect(await told(alice)).toEqual({ told: false });
    expect(await paid(alice)).toEqual([expect.objectContaining({ amount: gift?.coins })]);
  });

  it("is nobody else: a member whose yard was never laid again is paid nothing and told nothing", async () => {
    const { seen, told, paid } = await open();
    expect(await seen(bob)).not.toHaveProperty("gift");
    expect(await told(bob)).toEqual({ told: false });
    expect(await paid(bob)).toEqual([]);
  });
});
