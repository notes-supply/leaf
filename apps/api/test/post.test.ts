/* oxlint-disable no-await-in-loop -- a square's runs are ridden one after another, as a member rides them */
/**
 * The towns' post (`world/post.ts`): a member with a Works home rides run `n` from a square to the town it is addressed
 * to, on Leaf's clock, and delivers it there at its box for `POST_PAY` Coins, once. Out of order, again, early, at the
 * wrong box or with no ride under way pays nothing; a run's Coins are keyed by member, origin and run.
 */
import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  minecraftId,
  type PlayerId,
  playerId,
  POST_PAY,
  POST_RUNS,
  postBox,
  postGoods,
  postTo,
  PURSE_HEADER,
} from "@sequoia-leaf/core";
import { marksAt, SHOPS } from "@sequoia-leaf/core/keepers.ts";
import { firstRegion, joinCountry } from "@sequoia-leaf/world/regions";
import { go, seconds } from "@sequoia-leaf/world/ride";
import { Schema } from "effect";

import { PostDone, Signs, TownsShown, WorldShown } from "../src/api/schemas.ts";
import { mergeInto } from "../src/players/merge.ts";
import { postKey } from "../src/world/post.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("80000000-0000-0000-0000-000000000001");
const bob = playerId("80000000-0000-0000-0000-000000000002");
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token" };
const ORIGIN = "https://leaf.seqwawa.com";
const T0 = Date.UTC(2026, 11, 13, 18);

const world = joinCountry([
  firstRegion(readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8")),
]);
const TOWNS = world.towns.length;
const home = world.sites.find((s) => s.kind === "home");
/** How long the trap takes from one town's square to another's, on Leaf's clock (ms). */
const rideMs = (from: number, to: number): number =>
  Math.ceil(seconds(world, go(world, world.towns[from]?.node ?? 0, world.towns[to]?.node ?? 0, 0)) * 1000);

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});
const towns = Schema.decodeUnknownSync(TownsShown);
const done = Schema.decodeUnknownSync(PostDone);
const code = async (res: Response) => [res.status, Reflect.get(Object(await res.json()), "code")];

/** A Leaf with the world open (on a database file where one is given); Alice holding a home, Bob none. */
async function open(databasePath?: string, now = T0) {
  const clock = { now };
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
  });
  const leaf = testLeaf(clock, fetcher, { worldOpen: true, ...(databasePath === undefined ? {} : { databasePath }) });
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
  if (home === undefined) throw new Error("no home site");
  if (now === T0) expect((await send("POST", "/v1/game/world/claim", alice, { site: home.id })).status).toBe(200);
  const post = async (player: PlayerId) => towns(await (await send("GET", "/v1/game/world/towns", player)).json()).post;
  const act = (player: PlayerId, body: { from: number; to: number; n: number; action: string; box: number }) =>
    send("POST", "/v1/game/world/post", player, body);
  const ride = (from: number, n: number, player = alice) =>
    act(player, { from, to: postTo(from, n, TOWNS), n, action: "ride", box: 0 });
  const deliver = (from: number, n: number, box = postBox(from, n), player = alice) =>
    act(player, { from, to: postTo(from, n, TOWNS), n, action: "deliver", box });
  const paid = (player: PlayerId) =>
    leaf.query<{ key: string; amount: number }>(
      (sql) =>
        sql`SELECT key, amount FROM coin_entries WHERE player_id = ${player} AND key LIKE 'works:post:%' ORDER BY key`,
    );
  const link = () => leaf.run(mergeInto(alice, bob, minecraftId("b0b0b0b0-0000-4000-8000-000000000950"), clock.now));
  const job = (body: unknown, player = alice) => send("POST", "/v1/game/world/keeper", player, body);
  const signs = async (player = alice) => towns(await (await send("GET", "/v1/game/world/towns", player)).json()).signs;
  return { leaf, clock, send, post, act, ride, deliver, paid, link, job, signs };
}

describe("the towns' post", () => {
  it("is shown on the towns' answer: nothing sent or received, nothing under way, a count for every town", async () => {
    const { post } = await open();
    expect(await post(alice)).toEqual({
      sent: Array<number>(TOWNS).fill(0),
      received: Array<number>(TOWNS).fill(0),
      riding: null,
    });
  });

  it("rides on Leaf's clock and pays once, delivered at its box after the ride is over: the purse after on the answer", async () => {
    const { clock, post, ride, deliver, paid } = await open();
    const to = postTo(0, 1, TOWNS);
    const ms = rideMs(0, to);
    expect(ms).toBeGreaterThan(0);
    const started = done(await (await ride(0, 1)).json());
    expect(started).toEqual({ post: expect.objectContaining({ riding: { from: 0, to, n: 1, ms } }), paid: 0 });
    // Time passes on Leaf's clock alone: a page waiting earns nothing, and early is refused.
    clock.now += ms - 1;
    expect((await post(alice)).riding?.ms).toBe(1);
    expect(await code(await deliver(0, 1))).toEqual([400, "early"]);
    clock.now += 1;
    expect(await code(await deliver(0, 1, (postBox(0, 1) + 1) % 3))).toEqual([400, "wrong_box"]);
    expect(await paid(alice)).toEqual([]);
    const res = await deliver(0, 1);
    expect(res.status).toBe(200);
    const after = done(await res.json());
    expect(after.paid).toBe(POST_PAY);
    expect(after.post.sent[0]).toBe(1);
    expect(after.post.received[to]).toBe(1);
    expect(after.post.riding).toBeNull();
    expect(JSON.parse(res.headers.get(PURSE_HEADER) ?? "null")).toMatchObject({ coins: 300 + POST_PAY });
    expect(await paid(alice)).toEqual([{ key: postKey(alice, 0, 1), amount: POST_PAY }]);
  });

  it("never pays twice: delivered again, or from two tabs at once, or the run ridden again, it is refused", async () => {
    const { clock, ride, deliver, paid } = await open();
    await ride(0, 1);
    clock.now += rideMs(0, postTo(0, 1, TOWNS));
    const both = await Promise.all([deliver(0, 1), deliver(0, 1)]);
    expect(both.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([200, 400]);
    expect(await code(await deliver(0, 1))).toEqual([400, "not_riding"]);
    expect(await code(await ride(0, 1))).toEqual([400, "not_next"]);
    expect(await paid(alice)).toEqual([{ key: postKey(alice, 0, 1), amount: POST_PAY }]);
  });

  it("takes runs in order, one under way at a time, to where each is addressed; needs a Works home", async () => {
    const { act, ride, deliver } = await open();
    expect(await code(await ride(0, 3))).toEqual([400, "not_next"]);
    expect(
      await code(await act(alice, { from: 0, to: (postTo(0, 1, TOWNS) + 1) % TOWNS, n: 1, action: "ride", box: 0 })),
    ).toEqual([400, "wrong_town"]);
    expect(await code(await act(alice, { from: 0, to: postTo(0, 1, TOWNS), n: 1, action: "ride", box: 1 }))).toEqual([
      400,
      "no_such_town",
    ]);
    expect(await code(await act(alice, { from: TOWNS, to: 0, n: 1, action: "ride", box: 0 }))).toEqual([
      400,
      "no_such_town",
    ]);
    expect(await code(await deliver(0, 1))).toEqual([400, "not_riding"]);
    expect((await ride(0, 1)).status).toBe(200);
    expect(await code(await ride(1, 1))).toEqual([400, "riding"]);
    expect(await code(await ride(0, 1, bob))).toEqual([400, "no_home"]);
    expect(await code(await act(alice, { from: 0, to: 1, n: 1, action: "fly", box: 0 }))).toEqual([
      400,
      "invalid_post",
    ]);
  });

  it("ends at the square's last run, each run paid once; another member's runs count toward what a town received", async () => {
    const { clock, post, ride, deliver, paid } = await open();
    for (let n = 1; n <= POST_RUNS; n++) {
      expect((await ride(2, n)).status).toBe(200);
      clock.now += rideMs(2, postTo(2, n, TOWNS));
      expect((await deliver(2, n)).status).toBe(200);
    }
    expect(await code(await ride(2, POST_RUNS + 1))).toEqual([400, "all_done"]);
    expect((await paid(alice)).length).toBe(POST_RUNS);
    const mine = await post(alice);
    expect(mine.sent[2]).toBe(POST_RUNS);
    expect(mine.received.reduce((a, b) => a + b, 0)).toBe(POST_RUNS);
    // Bob sees the towns' totals too, and his own sends at none.
    const his = await post(bob);
    expect(his.received).toEqual(mine.received);
    expect(his.sent).toEqual(Array<number>(TOWNS).fill(0));
  });

  it("keeps the guest’s book and the time left on the road when they link an account", async () => {
    const { clock, post, ride, deliver, paid, link } = await open();
    expect((await ride(0, 1)).status).toBe(200);
    clock.now += rideMs(0, postTo(0, 1, TOWNS));
    expect((await deliver(0, 1)).status).toBe(200);
    expect((await ride(0, 2)).status).toBe(200);
    clock.now += rideMs(0, postTo(0, 2, TOWNS)) - 1;
    const before = await post(alice);
    await link();
    expect(await post(bob)).toEqual(before);
    expect(await code(await deliver(0, 2, postBox(0, 2), bob))).toEqual([400, "early"]);
    clock.now++;
    expect((await deliver(0, 2, postBox(0, 2), bob)).status).toBe(200);
    expect((await post(bob)).sent[0]).toBe(2);
    expect(await code(await ride(0, 1, bob))).toEqual([400, "not_next"]);
    expect(await paid(bob)).toEqual([{ key: postKey(bob, 0, 2), amount: POST_PAY }]);
  });

  it("only one of two letters delivered together opens the bakery", async () => {
    const { leaf, clock, ride, deliver, send } = await open();
    const site = world.sites.find((s) => s.kind === "home" && s.id !== home?.id);
    expect((await send("POST", "/v1/game/world/claim", bob, { site: site?.id })).status).toBe(200);
    const to = postTo(0, 1, TOWNS);
    await leaf.query(
      (sql) => sql`INSERT INTO town_built VALUES (${to}, 'glass', ${alice}, ${postGoods(2)}, ${clock.now})`,
    );
    for (const player of [alice, bob]) expect((await ride(0, 1, player)).status).toBe(200);
    clock.now += rideMs(0, to);
    const both = await Promise.all(
      [alice, bob].map(async (player) => done(await (await deliver(0, 1, postBox(0, 1), player)).json())),
    );
    expect(both.map((r) => r.marks ?? 0).toSorted((a, b) => a - b)).toEqual([3, 4]);
    expect(both.map((r) => r.paid)).toEqual([POST_PAY, POST_PAY]);
  });

  it("counts a letter once across two books, keeps both arrivals and finishes both distinct rides", async () => {
    const { clock, post, ride, deliver, send, link } = await open();
    const site = world.sites.find((s) => s.kind === "home" && s.id !== home?.id);
    expect((await send("POST", "/v1/game/world/claim", bob, { site: site?.id })).status).toBe(200);
    for (const player of [alice, bob]) {
      expect((await ride(0, 1, player)).status).toBe(200);
      clock.now += rideMs(0, postTo(0, 1, TOWNS));
      expect((await deliver(0, 1, postBox(0, 1), player)).status).toBe(200);
    }
    expect((await ride(1, 1)).status).toBe(200);
    clock.now += rideMs(1, postTo(1, 1, TOWNS));
    expect((await ride(2, 1, bob)).status).toBe(200);
    await link();
    const after = await post(bob);
    expect(after.sent[0]).toBe(1);
    expect(after.received[postTo(0, 1, TOWNS)]).toBe(2);
    expect(after.riding?.from).toBe(1);
    expect((await deliver(1, 1, postBox(1, 1), bob)).status).toBe(200);
    expect((await post(bob)).riding?.from).toBe(2);
    clock.now += rideMs(2, postTo(2, 1, TOWNS));
    expect((await deliver(2, 1, postBox(2, 1), bob)).status).toBe(200);
    expect((await post(bob)).riding).toBeNull();
    expect((await ride(0, 2, bob)).status).toBe(200);
  });

  it("a guest’s delivered letter replaces the other copy still on the road without a second fare", async () => {
    const { clock, post, ride, deliver, send, link, paid } = await open();
    const site = world.sites.find((s) => s.kind === "home" && s.id !== home?.id);
    expect((await send("POST", "/v1/game/world/claim", bob, { site: site?.id })).status).toBe(200);
    expect((await ride(0, 1)).status).toBe(200);
    clock.now += rideMs(0, postTo(0, 1, TOWNS));
    expect((await deliver(0, 1)).status).toBe(200);
    expect((await ride(0, 1, bob)).status).toBe(200);
    await link();
    expect((await post(bob)).riding).toBeNull();
    expect(await code(await deliver(0, 1, postBox(0, 1), bob))).toEqual([400, "not_riding"]);
    expect((await ride(0, 2, bob)).status).toBe(200);
    expect((await post(bob)).received[postTo(0, 1, TOWNS)]).toBe(1);
    expect(await paid(bob)).toEqual([]);
  });

  it("keeps a ride under way through a restart of Leaf: still on Leaf's clock, delivered and paid once after", async () => {
    const dir = mkdtempSync(join(tmpdir(), "post-"));
    try {
      const file = join(dir, "leaf.db");
      const first = await open(file);
      expect((await first.ride(0, 1)).status).toBe(200);
      const ms = rideMs(0, postTo(0, 1, TOWNS));
      await Promise.all(leaves.splice(0).map((l) => l.dispose()));
      const again = await open(file, T0 + ms - 500);
      expect((await again.post(alice)).riding).toEqual({ from: 0, to: postTo(0, 1, TOWNS), n: 1, ms: 500 });
      expect(await code(await again.deliver(0, 1))).toEqual([400, "early"]);
      again.clock.now += 500;
      expect((await again.deliver(0, 1)).status).toBe(200);
      expect(await again.paid(alice)).toEqual([{ key: postKey(alice, 0, 1), amount: POST_PAY }]);
    } finally {
      await Promise.all(leaves.splice(0).map((l) => l.dispose()));
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

const answer = async (res: Response) => Schema.decodeUnknownSync(Signs)(await res.json());

describe("the shopkeepers", () => {
  const print = { town: 1, shop: 0 };
  const loaf = { town: 1, shop: 1 };
  const work = { action: "finish", ...print, moves: [0, 1, 2, 2] };
  const bread = { action: "finish", ...loaf, moves: [1, 3] };
  const hang = { action: "hang", ...print };

  it("checks the square, the open door and each press, and keeps one sign through two tabs and an account link", async () => {
    const { leaf, clock, send, job, ride, deliver, signs, link } = await open();
    expect(await signs()).toEqual({ earned: [], hung: null });
    expect(await code(await job(work, bob))).toEqual([400, "no_home"]);
    expect(await code(await job(work))).toEqual([400, "away"]);
    expect(await code(await job(hang))).toEqual([400, "not_earned"]);
    expect(await code(await job({ ...work, moves: "solved" }))).toEqual([400, "invalid_job"]);
    await ride(0, 1);
    clock.now += rideMs(0, 1);
    expect(await code(await job(work))).toEqual([400, "away"]);
    expect((await deliver(0, 1)).status).toBe(200);
    const yard = () =>
      leaf.query((sql) => sql`SELECT rev, state FROM play_state WHERE game = 'works' AND player_id = ${alice}`);
    const cash = () => leaf.query((sql) => sql`SELECT balance FROM coins WHERE player_id = ${alice}`);
    const before = [await yard(), await cash()];
    expect(await code(await job({ ...work, moves: [0, 2] }))).toEqual([400, "unfinished"]);
    expect(await code(await job(bread))).toEqual([400, "shop_shut"]);
    const both = await Promise.all([job(work).then(answer), job(work).then(answer)]);
    expect(both).toEqual([
      { earned: [print], hung: null },
      { earned: [print], hung: null },
    ]);
    expect(await answer(await job(hang))).toEqual({ earned: [print], hung: print });
    expect([await yard(), await cash()]).toEqual(before);
    const neighbour = async () =>
      Schema.decodeUnknownSync(WorldShown)(await (await send("GET", "/v1/game/world", bob)).json());
    expect((await neighbour()).claims[0]?.sign).toEqual(print);
    expect(await signs(bob)).toEqual({ earned: [], hung: null });
    expect((await link()).status).toBe("merged");
    expect(await signs(bob)).toEqual({ earned: [print], hung: print });
    expect(await answer(await job({ action: "clear" }, bob))).toEqual({ earned: [print], hung: null });
    expect((await neighbour()).claims[0]?.sign).toBeUndefined();
  });

  it("opens on the same good at the counter and on the board, counting a letter, a sale and the current order", async () => {
    const { leaf, clock, job, send, ride, deliver } = await open();
    await ride(0, 1);
    clock.now += rideMs(0, 1);
    expect((await deliver(0, 1)).status).toBe(200);
    const marks = async () => {
      const shown = towns(await (await send("GET", "/v1/game/world/towns", alice)).json());
      return marksAt(shown.towns[1], shown.post.received[1] ?? 0);
    };
    expect(await marks()).toBe(1);
    await leaf.query(
      (sql) => sql`INSERT INTO town_built VALUES (1, 'glass', ${alice}, ${postGoods(2) - 10}, ${clock.now})`,
    );
    await leaf.query((sql) => sql`UPDATE town_orders SET want = '{"glass":1000}' WHERE town=1 AND n=1`);
    await leaf.query(
      (sql) => sql`
      INSERT INTO town_gifts (town, n, player_id, given, counted, at)
      VALUES (1, 1, ${alice}, '{"glass":9}', 9, ${clock.now})
    `,
    );
    expect(await marks()).toBe(2);
    expect(await code(await job(bread))).toEqual([400, "shop_shut"]);
    await leaf.query(
      (sql) => sql`
      UPDATE town_gifts SET given = '{"glass":10}', counted = 10 WHERE town=1 AND n=1
    `,
    );
    expect(await marks()).toBe(3);
    expect(await answer(await job(bread))).toEqual({ earned: [loaf], hung: null });
    const dye = { action: "finish", town: 1, shop: 3, moves: [0, 2, 1, 2, 0, 1] };
    const credit = (glass: number) =>
      leaf.query(
        (sql) =>
          sql`UPDATE town_gifts SET given = ${JSON.stringify({ glass })}, counted = ${glass} WHERE town=1 AND n=1`,
      );
    const opening = SHOPS[dye.shop]?.at;
    if (!opening) throw Error("Missing dye counter");
    const toOpen = postGoods(opening - 1) - (postGoods(2) - 10);
    await credit(toOpen - 1);
    expect(await marks()).toBe(opening - 1);
    expect(await code(await job(dye))).toEqual([400, "shop_shut"]);
    await credit(toOpen);
    expect(await marks()).toBe(opening);
    expect((await job(dye)).status).toBe(200);
  });

  it("takes a normal ride too, on Leaf's clock, even after reloading halfway, and a new destination ends the visit", async () => {
    const { send, leaf, job, clock, signs } = await open();
    await leaf.query((sql) => sql`INSERT INTO post_received (town, received) VALUES (1, 3)`);
    const road = (from: number, to: number, ago = 0) => {
      const r = go(world, world.towns[from]?.node ?? 0, world.towns[to]?.node ?? 0, clock.now / 1000);
      return send("PUT", "/v1/game/world/ride", alice, { ride: { from: r.from, to: r.to, ago } });
    };
    expect((await road(0, 1, 500)).status).toBe(200);
    const ms = rideMs(0, 1);
    clock.now += ms - 300;
    expect(await code(await job(work))).toEqual([400, "away"]);
    await road(0, 1, (ms - 300) / 1000);
    clock.now += 300;
    await send("PUT", "/v1/game/world/ride", alice, { ride: null });
    expect((await job(bread)).status).toBe(200);
    expect(await signs()).toEqual({ earned: [loaf], hung: null });
    await road(1, 0);
    expect(await code(await job(work))).toEqual([400, "away"]);
    expect(await answer(await job({ action: "hang", ...loaf }))).toEqual({ earned: [loaf], hung: loaf });
  });

  it("keeps all 8 town editions and the chosen one after a restart", async () => {
    const dir = mkdtempSync(join(tmpdir(), "signs-"));
    try {
      const file = join(dir, "leaf.db");
      const first = await open(file);
      await first.ride(0, 1);
      first.clock.now += rideMs(0, 1);
      await first.deliver(0, 1);
      await first.leaf.query((sql) => sql`UPDATE post_received SET received = 2187 WHERE town = 1`);
      const jobs = [
        work.moves,
        bread.moves,
        [1, 0, 0, 2],
        [0, 2, 1, 2, 0, 1],
        [1, 2, 0, 3],
        [1, 2, 4],
        [1, 2, 3, 2, 0, 1],
        [2, 1, 0],
      ];
      for (const [shop, moves] of jobs.entries()) expect((await first.job({ ...work, shop, moves })).status).toBe(200);
      await first.job(hang);
      await first.job({ action: "hang", ...loaf });
      await Promise.all(leaves.splice(0).map((l) => l.dispose()));
      const again = await open(file, first.clock.now + 1);
      expect(await again.signs()).toEqual({ earned: jobs.map((_, shop) => ({ town: 1, shop })), hung: loaf });
    } finally {
      await Promise.all(leaves.splice(0).map((l) => l.dispose()));
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
