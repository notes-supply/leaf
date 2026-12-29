import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { minecraftId, type PlayerId, playerId } from "@sequoia-leaf/core";
import { gateSeams } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import { give, must } from "@sequoia-leaf/factory/test/yards.ts";
import { edgeLength, readWorld, route } from "@sequoia-leaf/world";
import { Deferred, Effect, Schema } from "effect";

import { WorldShown } from "../src/api/schemas.ts";
import type { Settings } from "../src/config.ts";
import { yardScope } from "../src/play/catching.ts";
import { Coins } from "../src/play/coins.ts";
import { GAMES } from "../src/play/games.ts";
import { mergeInto } from "../src/players/merge.ts";
import { landWorkers } from "../src/workers/land.ts";
import { landsOf } from "../src/world/land.ts";
import { outposts } from "../src/world/outposts.ts";
import { fakeBackend, type Fakes, type LogLine, sessionOf, type TestClock, testLeaf } from "./support.ts";
import { until } from "./waits.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token" };
const ORIGIN = "https://leaf.seqwawa.com";
const T0 = Date.UTC(2026, 11, 13, 12);

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const HOMES = world.sites.filter((s) => s.kind === "home").map((s) => s.id);
const [one = -1, two = -1] = HOMES;
const [gate = -1, second = -1, third = -1, fourth = -1] = world.sites
  .filter((s) => s.kind === "outpost")
  .map((s) => s.id);
const FIRST = F.outpostPrice(0);

/** The road between two sites' gates by the world's quickest way, in whole tiles: what a yard is told between its own. */
function road(a: number, b: number): number {
  const [x, y] = [world.sites.find((s) => s.id === a), world.sites.find((s) => s.id === b)];
  const way = x === undefined || y === undefined ? null : route(world, x.node, y.node);
  if (way === null) throw new Error(`no road from ${a} to ${b}`);
  return Math.round(way.reduce((n, e) => n + (world.edges[e] === undefined ? 0 : edgeLength(world.edges[e])), 0));
}
function routeHome(y: F.Yard, length: number): void {
  const post = F.yardAt(y, gate);
  if (post === null) throw new Error("no outpost");
  // An empty tile, every fourth each way, so no two docks touch and each is its own.
  const spot = (at: F.Yard, kind: F.Kind): number => {
    for (let z = 0; z < at.land.h; z += 4)
      for (let x = 0; x < at.land.w; x += 4)
        if (at.kind[z * at.land.w + x] === F.NONE && F.refusal(at, kind, x, z, Infinity) === null)
          return z * at.land.w + x;
    throw new Error("nowhere to build");
  };
  const load = spot(post, F.LOADING);
  const [lx, lz] = [load % post.land.w, Math.floor(load / post.land.w)];
  must(y, { do: "build", kind: "loading", x: lx, y: lz, dir: 0, site: gate });
  const drop = spot(y, F.CARTDOCK);
  must(y, { do: "build", kind: "cartdock", x: drop % y.land.w, y: Math.floor(drop / y.land.w), dir: 0 });
  expect(F.joinDocks(y, { from: gate, load, to: null, drop }, length)).toBeNull();
}

/** The roads between yards the yard was told as the page opened it: its view's yard, as the page reads it. */
const Opened = Schema.Struct({
  state: Schema.Struct({
    yard: Schema.fromJsonString(
      Schema.Struct({
        towns: Schema.optionalKey(Schema.Struct({
          between: Schema.optionalKey(
            Schema.Array(
              Schema.Struct({ a: Schema.NullOr(Schema.Int), b: Schema.NullOr(Schema.Int), length: Schema.Int }),
            ),
          ),
        })),
      }),
    ),
  }),
});
/** The roads between yards as told, in one order: the home's first, then by site. */
const byYards = (ways: readonly { readonly a: number | null; readonly b: number | null; readonly length: number }[]) =>
  ways.map((w) => ({ a: w.a ?? -1, b: w.b ?? -1, length: w.length })).toSorted((p, q) => p.a - q.a || p.b - q.b);

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

/** A Leaf with the world open and outposts offered (unless told otherwise), Alice and Bob signed in. */
function open(config: Partial<Settings> = {}, fakes: Fakes = {}) {
  const clock: TestClock = { now: T0 };
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
  });
  const leaf = testLeaf(clock, fetcher, { worldOpen: true, worldOutposts: true, ...config }, fakes);
  const app = leaf.app();
  leaves.push(leaf, app);
  const send = (method: string, path: string, player: PlayerId = alice, body?: unknown, signal?: AbortSignal) =>
    Promise.resolve(
      app.request(path, {
        method,
        ...(signal ? { signal } : {}),
        headers: { Cookie: `seq_session=${SESSIONS[player]}`, Origin: ORIGIN, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  const claim = (player: PlayerId, site: number) => send("POST", "/v1/game/world/claim", player, { site });
  const take = (player: PlayerId, site: number, price = FIRST) =>
    send("POST", "/v1/game/world/outposts", player, { site, price });
  const giveUp = (player: PlayerId, site: number) => send("DELETE", `/v1/game/world/outposts/${site}`, player);
  const seen = async (player: PlayerId = alice) => shown(await (await send("GET", "/v1/game/world", player)).json());
  // The yard opened as a page opens it: one changed by hand is run on and saved, as the rules keep it.
  const settle = async (player: PlayerId) =>
    expect((await send("GET", "/v1/game/play/works", player)).status).toBe(200);
  return { leaf, send, claim, take, giveUp, seen, settle, clock };
}
type Leaf = ReturnType<typeof open>["leaf"];

const shown = Schema.decodeUnknownSync(WorldShown);

/** A response's status and body. */
async function answer(r: Response | Promise<Response>) {
  const res = await r;
  return [res.status, await res.json()] as const;
}

/** The player's Works yard as stored, read on its lands, with its rev. */
async function stored(leaf: Leaf, player: PlayerId) {
  const [row] = await leaf.query(
    (sql) =>
      sql<{
        state: string;
        rev: number;
      }>`SELECT state, rev FROM play_state WHERE player_id = ${player} AND game = 'works'`,
  );
  if (row === undefined) throw new Error("no yard");
  const ids = F.landsNamed(row.state);
  const bodies = await leaf.query(
    (sql) => sql<{ id: string; body: string }>`SELECT id, body FROM works_lands WHERE ${sql.in("id", ids)}`,
  );
  const y = F.decode(row.state, landsOf(row.state, new Map(bodies.map((b) => [b.id, b.body]))));
  if (y === null) throw new Error("the yard does not read");
  return { y, rev: row.rev, text: row.state };
}

/** Changes the player's stored yard by hand, at the next rev, as if the rules had (a test's shortcut to a tier). */
async function changed(leaf: Leaf, player: PlayerId, change: (y: F.Yard) => void) {
  const { y } = await stored(leaf, player);
  change(y);
  const text = F.encode(y);
  await leaf.query(
    (sql) => sql`UPDATE play_state SET state = ${text}, rev = rev + 1 WHERE player_id = ${player} AND game = 'works'`,
  );
}

/** The player's yard at `tier`, its tier's commissions done as the rules' own new yard of that tier has them. */
const atTier = (leaf: Leaf, player: PlayerId, tier: number) =>
  changed(leaf, player, (y) => {
    y.done = F.create({ seed: 1, tier }).done;
    F.reopen(y);
  });

/** Coins given the player, free, keyed once. */
const coinsTo = (leaf: Leaf, player: PlayerId, amount: number) =>
  leaf.run(
    Coins.use((coins) =>
      coins.post(player, { amount, reason: "test", game: null, key: `test:${player}:${amount}`, free: true }, T0),
    ),
  );
const purse = (leaf: Leaf, player: PlayerId) => leaf.run(Coins.use((coins) => coins.balance(player)));

/** An earlier buyer has their answer, but their land worker hasn't said it closed yet. */
async function closingOutpost(leaf: Leaf) {
  const closed = Deferred.makeUnsafe<void>();
  await leaf.run(landWorkers.run("outpost")(Effect.acquireRelease(Effect.void, () => Deferred.await(closed))));
  return () => leaf.run(Deferred.succeed(closed, undefined));
}

/** Everything a take could change: the gates held, the player's coin entries, land records and yard's rev. */
async function everything(leaf: Leaf) {
  type Row = Record<string, unknown>;
  const [outposts, coins, lands, revs] = await Promise.all([
    leaf.query((sql) => sql<Row>`SELECT site, player_id FROM world_outposts ORDER BY site`),
    leaf.query((sql) => sql<Row>`SELECT player_id, amount, key FROM coin_entries ORDER BY id`),
    leaf.query((sql) => sql<{ n: number }>`SELECT count(*) AS n FROM works_lands`),
    leaf.query((sql) => sql<Row>`SELECT player_id, rev FROM play_state WHERE game = 'works' ORDER BY player_id`),
  ]);
  return { outposts, coins, lands: lands[0]?.n ?? 0, revs };
}

/** A home taken and the yard at `tier` with `coins` more, opened once since. */
async function ready(o: ReturnType<typeof open>, player: PlayerId, home: number, tier = 7, coins = 1_000_000) {
  expect((await o.claim(player, home)).status).toBe(200);
  await atTier(o.leaf, player, tier);
  await coinsTo(o.leaf, player, coins);
  await o.settle(player);
}

describe("an outpost", () => {
  it("reports land time only on the slow request that made the land", async () => {
    const logged: LogLine[] = [];
    const o = open({}, { logged });
    await ready(o, alice, one);
    logged.length = 0;
    // Both requests cross the logging threshold, even on a fast test machine.
    let now = 0n;
    o.clock.monotonic = () => (now += 1_100_000_000n);
    expect((await o.take(alice, gate)).status).toBe(200);
    expect((await o.take(alice, gate)).status).toBe(200);
    const slow = logged.filter((line) => line.message === "http_slow").map((line) => line.annotations);
    expect(slow).toHaveLength(2);
    expect(slow[0]).toMatchObject({ landMs: expect.any(Number), landWorkerMs: expect.any(Number) });
    expect(slow[1]).not.toHaveProperty("landMs");
    expect(slow[1]).not.toHaveProperty("landWorkerMs");
  });

  it("is taken at the price shown: the gate held, its land kept, the yard holding it, its price paid; shown to everyone", async () => {
    const o = open();
    const { leaf, take, seen } = o;
    await ready(o, alice, one);
    const before = await purse(leaf, alice);
    const till = Math.floor((await stored(leaf, alice)).y.till / F.MILLI);
    const lands = (await everything(leaf)).lands;
    expect(await answer(take(alice, gate))).toEqual([
      200,
      { outposts: [{ site: gate, since: T0 }], price: F.outpostPrice(1), open: true },
    ]);
    const { y } = await stored(leaf, alice);
    const post = F.yardAt(y, gate);
    expect(post?.site).toBe(gate);
    expect(post?.land.id).toBeDefined();
    // Its price paid out of the purse and the till together: the till paid in, the price paid out.
    expect(await purse(leaf, alice)).toBe(before + till - FIRST);
    expect((await everything(leaf)).lands).toBe(lands + 1);
    const held = { site: gate, player: alice, name: "Alice", rev: expect.any(Number) };
    expect((await seen(bob)).outposts).toEqual([held]);
    expect((await seen(alice)).my_outposts).toEqual({
      outposts: [{ site: gate, since: T0 }],
      price: F.outpostPrice(1),
      open: true,
    });
  });

  it("is laid with the seams its gate holds: its town's two things, as many tiles each, as rich as its road", async () => {
    const o = open();
    await ready(o, alice, one);
    expect((await o.take(alice, gate)).status).toBe(200);
    const post = F.yardAt((await stored(o.leaf, alice)).y, gate);
    const site = world.sites.find((s) => s.id === gate);
    if (post === null || site === undefined) throw new Error("no outpost");
    const at = gateSeams(world, site);
    const { deposit, rich = new Uint8Array(deposit.length) } = post.land;
    const tiles = new Map<number, number>();
    const riches = new Set<number>();
    for (let i = 0; i < deposit.length; i++) {
      const r = rich[i] ?? 0;
      if (r <= 1) continue;
      riches.add(r);
      const d = deposit[i] ?? F.NONE;
      tiles.set(d, (tiles.get(d) ?? 0) + 1);
    }
    expect(Object.fromEntries(tiles)).toEqual(Object.fromEntries(at.tiles.map(([d, n]) => [F.item(d), n])));
    expect([...riches]).toEqual([at.rich]);
  });

  it("taken again, answers as before and pays nothing more", async () => {
    const o = open();
    const { leaf, take } = o;
    await ready(o, alice, one);
    const first = await answer(take(alice, gate));
    const after = await everything(leaf);
    expect(await answer(take(alice, gate))).toEqual(first);
    expect(await everything(leaf)).toEqual(after);
    // Both at once: one take, one answer the same.
    const o2 = open();
    const { leaf: leaf2, take: take2 } = o2;
    await ready(o2, alice, one);
    const both = await Promise.all([answer(take2(alice, gate)), answer(take2(alice, gate))]);
    expect(both[0]).toEqual(both[1]);
    expect((await everything(leaf2)).coins.filter((c) => c["amount"] === -FIRST)).toHaveLength(1);
  });

  it("a yard read after disconnecting mid-take sees the gate and the Coins spent together", async () => {
    const o = open();
    await ready(o, alice, one);
    const before = await purse(o.leaf, alice);
    const till = Math.floor((await stored(o.leaf, alice)).y.till / F.MILLI);
    const close = await closingOutpost(o.leaf);
    try {
      const page = new AbortController();
      const sent = o.send("POST", "/v1/game/world/outposts", alice, { site: gate, price: FIRST }, page.signal);
      await until(() => landWorkers.status().waiting === 1, "the take waiting");
      page.abort();
      const read = o.send("GET", "/v1/game/play/works");
      await close();
      const body = await (await read).json();
      const { rev, y } = await stored(o.leaf, alice);
      expect(body).toMatchObject({ rev, purse: { coins: before + till - FIRST } });
      expect(y.outposts.map((post) => post.site)).toEqual([gate]);
      expect((await everything(o.leaf)).coins.filter((c) => c["amount"] === -FIRST)).toHaveLength(1);
      expect((await sent).ok).toBe(false);
    } finally {
      await close();
    }
  });

  it("at a price that has moved, or short of Coins, or before its tier, is refused and changes nothing", async () => {
    const o = open();
    const { leaf, claim, take } = o;
    expect((await claim(alice, one)).status).toBe(200);
    // A new yard: tier 4's commission not done.
    let before = await everything(leaf);
    expect(await answer(take(alice, gate))).toEqual([409, expect.objectContaining({ code: "not_yet" })]);
    expect(await everything(leaf)).toEqual(before);
    // At tier 5 with the welcome Coins only: short.
    await atTier(leaf, alice, 5);
    await o.settle(alice);
    before = await everything(leaf);
    expect(await answer(take(alice, gate))).toEqual([409, expect.objectContaining({ code: "not_enough_coins" })]);
    expect(await everything(leaf)).toEqual(before);
    // With Coins, at a price the page showed before: the price now said.
    await coinsTo(leaf, alice, 1_000_000);
    before = await everything(leaf);
    expect(await answer(take(alice, gate, FIRST - 1))).toEqual([
      409,
      { code: "price_moved", message: "The price is now 15,000 Coins" },
    ]);
    expect(await everything(leaf)).toEqual(before);
  });

  it("takes a fourth past the tiers, for Coins alone at its price; and is refused on a home site, or with no home", async () => {
    const o = open();
    const { leaf, take } = o;
    expect(await answer(take(alice, gate))).toEqual([409, expect.objectContaining({ code: "no_home" })]);
    await ready(o, alice, one, 9, 10_000_000);
    expect((await take(alice, gate, F.outpostPrice(0))).status).toBe(200);
    expect((await take(alice, second, F.outpostPrice(1))).status).toBe(200);
    expect(await answer(take(alice, third, F.outpostPrice(2)))).toEqual([
      200,
      expect.objectContaining({ price: 225_000 }),
    ]);
    expect(await answer(take(alice, fourth, F.outpostPrice(3)))).toEqual([
      200,
      expect.objectContaining({ price: 337_500 }),
    ]);
    const before = await everything(leaf);
    expect(await answer(take(alice, two))).toEqual([409, expect.objectContaining({ code: "not_outpost" })]);
    expect(await everything(leaf)).toEqual(before);
    const saved = await stored(leaf, alice);
    expect(saved.y.outposts.map((o) => o.site)).toEqual([gate, second, third, fourth]);
    expect(yardScope(saved.text, GAMES.works.needs(saved.text))).toBe("own");
  });

  it("raced for by two members at once, goes to exactly one; the other keeps their Coins and yard", async () => {
    const o = open();
    const { leaf, take } = o;
    await ready(o, alice, one);
    await ready(o, bob, two);
    const revs = (await everything(leaf)).revs;
    const answers = await Promise.all([answer(take(alice, gate)), answer(take(bob, gate))]);
    expect(answers.map(([status]) => status).toSorted((a, b) => a - b)).toEqual([200, 409]);
    expect(answers).toContainEqual([409, expect.objectContaining({ code: "taken" })]);
    const after = await everything(leaf);
    expect(after.outposts).toHaveLength(1);
    const winner = after.outposts[0]?.["player_id"];
    const loser = winner === alice ? bob : alice;
    expect(after.coins.filter((c) => c["player_id"] === loser && c["amount"] === -FIRST)).toEqual([]);
    expect(after.revs.find((r) => r["player_id"] === loser)).toEqual(revs.find((r) => r["player_id"] === loser));
    expect((await stored(leaf, loser)).y.outposts).toEqual([]);
  });

  it("taken while its member moves home, ends with the yard and the gates held agreeing", async () => {
    const o = open();
    const { leaf, claim, take } = o;
    await ready(o, alice, one);
    const [moved, took] = await Promise.all([answer(claim(alice, two)), answer(take(alice, gate))]);
    expect(took[0]).toBe(200);
    expect([200, 409]).toContain(moved[0]);
    const { y } = await stored(leaf, alice);
    const rows = await leaf.query(
      (sql) => sql<{ site: number }>`SELECT site FROM world_outposts WHERE player_id = ${alice}`,
    );
    expect(y.outposts.map((o) => o.site)).toEqual(rows.map((r) => r.site));
    expect(y.outposts.map((o) => o.site)).toEqual([gate]);
  });

  it("given up after a plot was bought on it, pays nothing back for that plot as a land refund", async () => {
    const o = open();
    const { leaf, send, take, giveUp, seen } = o;
    await ready(o, alice, one);
    expect((await take(alice, gate)).status).toBe(200);
    // The first plot by the house cleared, so the next may be bought.
    await changed(leaf, alice, (y) => {
      const post = F.yardAt(y, gate);
      const plot = post?.land.plots.find((p) => F.clearRefusal(post, p.plot) === null);
      if (post === null || plot === undefined) throw new Error("nothing to clear");
      expect(F.takeClearing(post, plot.plot, "clear-1")).toBe(true);
      const { clearing } = post;
      if (clearing === null) throw new Error("no clearing taken");
      clearing.filled.set(clearing.want);
      expect(F.handClearing(post, plot.plot, "clear-1")).toBeNull();
    });
    await o.settle(alice);
    const { y } = await stored(leaf, alice);
    const post = F.yardAt(y, gate);
    const plot = post?.land.plots.find(
      (p) => F.plotPrice(post, p.plot) > 0 && F.plotRefusal(post, p.plot, F.plotPrice(post, p.plot), 1e9) === null,
    );
    if (post === null || plot === undefined) throw new Error("nothing to buy");
    const price = F.plotPrice(post, plot.plot);
    const command = { id: "buy-1", do: "buyPlot", site: gate, price, plot: plot.id, tick: y.tick };
    const [status, bought] = await answer(
      send("POST", "/v1/game/play/works", alice, { player: alice, on: "1", commands: [command] }),
    );
    expect([status, bought]).toEqual([
      200,
      expect.objectContaining({ results: [{ id: "buy-1", notes: expect.any(Array) }] }),
    ]);
    const coins = await purse(leaf, alice);
    expect((await giveUp(alice, gate)).status).toBe(200);
    expect((await seen(alice)).refund).toBeUndefined();
    expect(await purse(leaf, alice)).toBe(coins);
  });

  it("is given up only with nothing but its house standing, for no Coins back, its gate free again", async () => {
    const o = open();
    const { leaf, take, giveUp, seen } = o;
    await ready(o, alice, one);
    expect((await take(alice, gate)).status).toBe(200);
    expect(await answer(giveUp(bob, gate))).toEqual([409, expect.objectContaining({ code: "not_yours" })]);
    // A belt on the outpost: not given up.
    let belt: readonly [number, number] = [0, 0];
    await changed(leaf, alice, (y) => {
      const post = F.yardAt(y, gate);
      if (post === null) throw new Error("no outpost");
      const [dx, dz] = post.land.depot;
      for (let r = 2; r < 12; r++)
        for (const at of [
          [dx + r, dz],
          [dx - r, dz],
          [dx, dz + r],
          [dx, dz - r],
        ] as const)
          if (!("refused" in give(y, { do: "build", kind: "belt", x: at[0], y: at[1], dir: 0, site: gate }))) {
            belt = at;
            return;
          }
      throw new Error("nowhere to build");
    });
    await o.settle(alice);
    let before = await everything(leaf);
    expect(await answer(giveUp(alice, gate))).toEqual([409, expect.objectContaining({ code: "not_bare" })]);
    expect(await everything(leaf)).toEqual(before);
    // Taken up again: given up, nothing paid back.
    await changed(leaf, alice, (y) => {
      if ("refused" in give(y, { do: "remove", x: belt[0], y: belt[1], site: gate })) throw new Error("not removed");
    });
    await o.settle(alice);
    before = await everything(leaf);
    const coins = await purse(leaf, alice);
    expect(await answer(giveUp(alice, gate))).toEqual([200, { outposts: [], price: FIRST, open: true }]);
    expect(await purse(leaf, alice)).toBe(coins);
    expect((await everything(leaf)).outposts).toEqual([]);
    expect((await stored(leaf, alice)).y.outposts).toEqual([]);
    expect((await seen(bob)).outposts).toEqual([]);
    // Free again: Bob may take it.
    await ready(o, bob, two);
    expect((await take(bob, gate)).status).toBe(200);
  });

  it("goes with the yard kept when two accounts are joined, and is freed with the yard that is not", async () => {
    const o = open();
    const { leaf, take } = o;
    await ready(o, alice, one);
    expect((await take(alice, gate)).status).toBe(200);
    // Bob has no yard: Alice's is kept, and with it her gate, Bob's now.
    await leaf.run(mergeInto(alice, bob, minecraftId("b0b0b0b0-0000-4000-8000-000000000569"), T0 + 1));
    expect(await leaf.query((sql) => sql`SELECT site, player_id FROM world_outposts`)).toEqual([
      { site: gate, player_id: bob },
    ]);
    // A newer yard of the other's kept instead: the gate goes with the yard left in save history.
    const o2 = open();
    const { leaf: other, claim: claim2, take: take2 } = o2;
    await ready(o2, alice, one);
    expect((await take2(alice, gate)).status).toBe(200);
    expect((await claim2(bob, two)).status).toBe(200);
    await other.query((sql) => sql`UPDATE play_state SET updated_at = ${T0 + 10 ** 9} WHERE player_id = ${bob}`);
    await other.run(mergeInto(alice, bob, minecraftId("b0b0b0b0-0000-4000-8000-000000000569"), T0 + 1));
    expect(await other.query((sql) => sql`SELECT site FROM world_outposts`)).toEqual([]);
  });

  it("waits through another purchase but leaves everything unchanged after 2 seconds behind region growth", async () => {
    const o = open({}, { testClock: true });
    await ready(o, alice, one);
    const before = await everything(o.leaf);
    const close = await closingOutpost(o.leaf);
    const done = Deferred.makeUnsafe<void>();
    const growing = o.leaf.run(landWorkers.run("grow")(Deferred.await(done)));
    try {
      await until(() => landWorkers.status().waiting === 1, "growth waiting");
      const taking = o.take(alice, gate);
      await until(() => landWorkers.status().waiting === 2, "the take waiting behind growth");
      await o.leaf.adjust("3 seconds");
      expect(landWorkers.status().waiting).toBe(2);
      await close();
      await o.leaf.run(o.leaf.asleep(2000));
      expect(landWorkers.status().active?.kind).toBe("grow");
      await o.leaf.adjust("2 seconds");
      expect(await answer(taking)).toEqual([
        409,
        { code: "not_laid", message: "Leaf could not make that land just now. Try again." },
      ]);
      expect(await everything(o.leaf)).toEqual(before);
    } finally {
      await close();
      await o.leaf.run(Deferred.succeed(done, undefined));
      await growing;
    }
  });

  it("held, tells the yard the roads between its owner's gates as it opens, and tells them anew when the home moves", async () => {
    const o = open();
    const { take, claim, leaf } = o;
    // A yard that reached tier 8 before it took its home, as a real one would have: one promoted by hand once placed
    // does not fit another home's land, so it could not show the move.
    const tier8 = F.encode(F.create({ seed: 1, tier: 8 }));
    await leaf.query(
      (sql) =>
        sql`INSERT INTO play_state ${sql.insert({ playerId: alice, game: "works", rev: 1, state: tier8, updatedAt: T0 })}`,
    );
    expect((await claim(alice, one)).status).toBe(200);
    await coinsTo(leaf, alice, 10_000_000);
    const toldNow = async () =>
      Schema.decodeUnknownSync(Opened)(await (await o.send("GET", "/v1/game/play/works", alice)).json()).state.yard
        .towns?.between;
    // None told with no outpost.
    expect(await toldNow()).toBeUndefined();
    expect((await take(alice, gate)).status).toBe(200);
    expect((await take(alice, second, F.outpostPrice(1))).status).toBe(200);
    const told = (home: number) =>
      byYards([
        { a: null, b: gate, length: road(home, gate) },
        { a: null, b: second, length: road(home, second) },
        { a: gate, b: second, length: road(gate, second) },
      ]);
    expect(byYards((await toldNow()) ?? [])).toEqual(told(one));
    await changed(leaf, alice, (y) => routeHome(y, road(one, gate)));
    await o.settle(alice);
    // Moved: the home's two roads are told anew, the one between the outposts as it was.
    // The first home after hers that takes the yard as it is (a site too small for it refuses, changing nothing).
    let moved = -1;
    for (const site of HOMES.slice(1, 12)) {
      // oxlint-disable-next-line no-await-in-loop -- one move at a time: the first that takes it
      if ((await claim(alice, site)).status === 200) {
        moved = site;
        break;
      }
    }
    expect(moved).not.toBe(-1);
    expect(byYards((await toldNow()) ?? [])).toEqual(told(moved));
    expect(road(moved, gate)).not.toBe(road(one, gate));
    expect((await stored(leaf, alice)).y.routes[0]?.length).toBe(road(moved, gate));
  });

  it("pays for a stage once and keeps its deck on the workers with or without a ground outpost", async () => {
    const o = open();
    const { leaf } = o;
    await ready(o, alice, one, 11, 25_000_000);
    const price = 12_000_000;
    const d = F.STAGES.find((s) => s.deck)?.deck;
    if (!d) throw Error("No deck");
    await changed(leaf, alice, (y) => {
      y.projects = F.newBook();
      F.reopen(y);
    });
    const before = await purse(leaf, alice);
    const { y } = await stored(leaf, alice);
    const post = (command: Record<string, unknown>) =>
      o.send("POST", "/v1/game/play/works", alice, {
        player: alice,
        rules: GAMES.works.rules,
        on: "1",
        commands: [{ ...command, tick: y.tick }],
      });
    const fund = { id: "keel-1", do: "fundStage", stage: "keel", price };
    expect((await post(fund)).status).toBe(200);
    expect((await post(fund)).status).toBe(200);
    expect((await stored(leaf, alice)).y.projects?.stages.keel).toEqual({ plain: 0 });
    expect(await purse(leaf, alice)).toBe(before + Math.floor(y.till / F.MILLI) - price);
    await changed(leaf, alice, (home) => {
      if (!home.projects) throw Error("No book");
      for (const stage of F.STAGES) home.projects.stages[stage.key] = null;
      F.reopen(home);
    });
    const lands = (await everything(leaf)).lands;
    expect((await post({ id: "deck-1", do: "openDeck", deck: d.site })).status).toBe(200);
    const deck = await stored(leaf, alice);
    expect(deck.y.outposts.map((a) => a.site)).toEqual([d.site]);
    expect(yardScope(deck.text, GAMES.works.needs(deck.text))).toBe("own");
    expect(await everything(leaf)).toMatchObject({ lands, outposts: [] });
    expect((await o.take(alice, gate)).status).toBe(200);
    const both = await stored(leaf, alice);
    expect(both.y.outposts.map((a) => a.site)).toEqual([d.site, gate]);
    expect(yardScope(both.text, GAMES.works.needs(both.text))).toBe("own");
  });

  it("keeps its home eligible for a cold worker turn when a gate is taken", async () => {
    const o = open();
    await ready(o, alice, one);
    const before = (await stored(o.leaf, alice)).text;
    expect(yardScope(before, GAMES.works.needs(before))).toBe("own");
    expect((await o.take(alice, gate)).status).toBe(200);
    const after = (await stored(o.leaf, alice)).text;
    expect(yardScope(after, GAMES.works.needs(after))).toBe("own");
  });

  it("is not given up while more routes join its owner's yards than the outposts left allow, in the rules' words", async () => {
    const o = open();
    const { leaf, claim, take, giveUp } = o;
    const tier8 = F.encode(F.create({ seed: 1, tier: 8 }));
    await leaf.query(
      (sql) =>
        sql`INSERT INTO play_state ${sql.insert({ playerId: alice, game: "works", rev: 1, state: tier8, updatedAt: T0 })}`,
    );
    expect((await claim(alice, one)).status).toBe(200);
    await coinsTo(leaf, alice, 10_000_000);
    expect((await take(alice, gate)).status).toBe(200);
    expect((await take(alice, second, F.outpostPrice(1))).status).toBe(200);
    // As many routes from the first outpost home as two outposts allow (`ROUTES_EACH` each); the second holds only its house.
    await changed(leaf, alice, (y) => {
      for (let k = 0; k < 2 * F.ROUTES_EACH; k++) routeHome(y, 500);
    });
    await o.settle(alice);
    const before = await everything(leaf);
    expect(await answer(giveUp(alice, second))).toEqual([
      409,
      {
        code: "routes",
        message: `Take up ${F.ROUTES_EACH} routes between your yards first: you may have ${F.ROUTES_EACH} for each outpost you hold`,
      },
    ]);
    expect(await everything(leaf)).toEqual(before);
  });

  it("held, is read by its site as a home is, by its owner and by anyone: its owner's whole yard; given up, nobody's", async () => {
    const o = open();
    const { send, take, giveUp } = o;
    const yardAt = async (site: number, player: PlayerId) => answer(send("GET", `/v1/game/world/yard/${site}`, player));
    expect(await yardAt(gate, alice)).toEqual([404, expect.objectContaining({ code: "not_held" })]);
    await ready(o, alice, one);
    expect((await take(alice, gate)).status).toBe(200);
    const [status, home] = await yardAt(one, bob);
    expect([status, home]).toEqual([
      200,
      { site: one, player: alice, rev: expect.any(Number), still: expect.anything() },
    ]);
    // The outpost's site answers the same yard as the home's, the site its own: the page draws the outpost from it.
    const { still, rev } = Schema.decodeUnknownSync(Schema.Struct({ still: Schema.Unknown, rev: Schema.Int }))(home);
    expect(await Promise.all([yardAt(gate, alice), yardAt(gate, bob)])).toEqual([
      [200, { site: gate, player: alice, rev, still }],
      [200, { site: gate, player: alice, rev, still }],
    ]);
    // A gate nobody holds is nobody's, as before.
    expect(await yardAt(second, bob)).toEqual([404, expect.objectContaining({ code: "not_held" })]);
    expect((await giveUp(alice, gate)).status).toBe(200);
    expect(await yardAt(gate, bob)).toEqual([404, expect.objectContaining({ code: "not_held" })]);
    expect((await yardAt(one, bob))[0]).toBe(200);
  });

  it("reads a switch on the next request and restores the deployment default", async () => {
    const { leaf, seen, take } = open({ worldOutposts: true });
    const set = (value: number | null) =>
      leaf.query((sql) => sql`INSERT INTO world_switches(name, value, at) VALUES ('WORLD_OUTPOSTS', ${value}, ${T0})`);
    expect((await seen()).my_outposts.open).toBe(true);
    await set(0);
    expect((await seen()).my_outposts.open).toBe(false);
    expect(await answer(take(alice, gate))).toEqual([409, expect.objectContaining({ code: "outposts_shut" })]);
    await set(null);
    expect((await seen()).my_outposts.open).toBe(true);
  });

  it("is not taken while outposts are shut, but one held is shown and may be given up", async () => {
    const o = open({ worldOutposts: false });
    const { leaf, take, giveUp, seen } = o;
    await ready(o, alice, one);
    expect(await answer(take(alice, gate))).toEqual([
      409,
      { code: "outposts_shut", message: "Outposts are not offered yet" },
    ]);
    expect(await leaf.query((sql) => sql`SELECT count(*) AS n FROM world_outposts`)).toEqual([{ n: 0 }]);
    // One taken by the rules' own path while shut to the page (as one taken before it shut).
    const done = await leaf.run(
      Effect.flatMap(outposts, (o) => o.take({ playerId: alice, guest: false }, gate, FIRST, T0)),
    );
    expect(done).toEqual({ is: "done" });
    expect((await seen(bob)).outposts).toEqual([expect.objectContaining({ site: gate, player: alice })]);
    expect((await seen(alice)).my_outposts).toEqual({
      outposts: [{ site: gate, since: T0 }],
      price: F.outpostPrice(1),
      open: false,
    });
    expect((await giveUp(alice, gate)).status).toBe(200);
  });
});
