/**
 * The page given Leaf's yard on a land the page has not (`lands.ts`, `yard.ts`'s `read` and `take`): a
 * read the kit makes of itself while the page is in step brings it. From before the land is asked
 * for, the page gives way, so nothing the member does is done to a copy about to be replaced. A land
 * that does not come leaves the page giving way, to ask again with Leaf's yard in a moment; never
 * loading itself again for it. Once the land has come, a yard on another land than the one the
 * page's art was made for loads the page again, straight onto it; one on the same land is taken.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { landPath, playerId, visitRoom } from "@sequoia-leaf/core";
import { FACTORY, placeOn, type Yard } from "@sequoia-leaf/factory";
import { sitedLand } from "@sequoia-leaf/factory/review/sited.ts";
import { restart, start } from "@sequoia-leaf/kit/live.ts";
import { STILL_HERE } from "@sequoia-leaf/kit/play.ts";
import { type FakeSocket, HELLO, liveSockets, type Reply, standin, TESTER } from "@sequoia-leaf/kit/standin.ts";

import { act, clear, ctx, fakeLeaf, net, until, useFakeLeaf } from "../test/fake-leaf.ts";
import { S } from "./state.ts";
import { doNow, openYard, runYard, takesCommands, yardReads } from "./yard.ts";

useFakeLeaf();

const OWNER = playerId("10000000-0000-0000-0000-0000000000c1");
const live: { sockets: { sockets: FakeSocket[]; done: () => void } | null } = { sockets: null };
afterEach(() => {
  live.sockets?.done();
  live.sockets = null;
  S.visiting = null;
  restart();
});

/**
 * A new yard, and the same yard placed on a land of its own made with `seed` (a land of its own for
 * each test: the page holds every land it fetched for its life), with that land's id and record.
 */
function placing(seed: number): { guild: Yard; placed: Yard; id: string; text: string } {
  const guild = FACTORY.create(ctx());
  const { land, text } = sitedLand({ w: 330, h: 290, ring: 1, at: [90, 80], cell: 26, seed });
  const did = placeOn(FACTORY.decode(FACTORY.encode(guild)) ?? guild, land);
  if ("refused" in did) throw new Error(did.refused);
  return { guild, placed: did.yard, id: land.id ?? "", text };
}

/**
 * Opens the page on a stand-in Leaf with `land` answering the land's address, with a window whose
 * timers are held: gives the kit's own read of Leaf's yard after a minute without a call (`STILL_HERE`).
 */
async function openWith(
  fake: ReturnType<typeof fakeLeaf>,
  id: string,
  land: () => Promise<Reply | Response>,
): Promise<() => void> {
  const timers: (() => void)[] = [];
  const window = {
    setInterval: (fn: () => void) => timers.push(fn),
    clearInterval: () => undefined,
    setTimeout: () => 0,
  };
  Object.defineProperty(globalThis, "window", { value: window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: { hidden: false }, configurable: true });
  net.world = standin({ ...fake.routes, [`GET ${landPath(id)}`]: land });
  expect(await openYard("p", () => undefined)).toBeNull();
  return () => {
    if (net.world) net.world.clock.now += STILL_HERE;
    for (const tick of timers) tick();
  };
}

describe("a yard Leaf has placed on another land than the page opened on", () => {
  test("loads the page again once its land has come, the page giving way meanwhile: what the member does then is refused, not lost", async () => {
    const { guild, placed, id, text } = placing(1);
    const fake = fakeLeaf(guild);
    const held = Promise.withResolvers<void>();
    const asked: number[] = [];
    const stillHere = await openWith(fake, id, async () => {
      asked.push(1);
      await held.promise;
      return new Response(text);
    });
    const [a] = clear(1);
    if (!a) throw new Error("no room");
    fake.leaf.yard = placed;
    stillHere();
    await until(() => asked.length > 0);
    expect(takesCommands()).toBe(false);
    expect(doNow(act({ do: "build", kind: "belt", dir: 0, ...a }))).toMatchObject({ refused: "catching_up" });
    expect(net.world?.reloaded.count).toBe(0);
    held.resolve();
    await until(() => (net.world?.reloaded.count ?? 0) > 0);
    // The page loads again onto the new land; the yard it drew is not given another land's pieces.
    expect([net.world?.reloaded.count, S.world.land.id, fake.leaf.commands.length]).toEqual([1, undefined, 0]);
  });

  test("whose land does not come at once waits for it, asked again with the yard, and loads the page again only once it has", async () => {
    const { guild, placed, id, text } = placing(2);
    const fake = fakeLeaf(guild);
    const asked: number[] = [];
    const stillHere = await openWith(fake, id, () => {
      asked.push(1);
      return Promise.resolve(asked.length === 1 ? { status: 503, body: null } : new Response(text));
    });
    fake.leaf.yard = placed;
    stillHere();
    await until(() => asked.length === 1);
    await Bun.sleep(5);
    expect([S.world.land.id, takesCommands(), net.world?.reloaded.count]).toEqual([undefined, false, 0]);
    // The page's next frame asks for Leaf's yard again, and its land with it.
    runYard(performance.now());
    await until(() => (net.world?.reloaded.count ?? 0) > 0);
    expect([asked.length, net.world?.reloaded.count]).toEqual([2, 1]);
  });
});

describe("a page opened on a yard on a land of its own", () => {
  test("whose land did not come at once loads again once it has: its art was begun on no yard of that land", async () => {
    const { placed, id, text } = placing(3);
    const fake = fakeLeaf(placed);
    const asked: number[] = [];
    await openWith(fake, id, () => {
      asked.push(1);
      return Promise.resolve(asked.length === 1 ? "offline" : new Response(text));
    });
    expect([asked.length, takesCommands(), net.world?.reloaded.count]).toEqual([1, false, 0]);
    runYard(performance.now());
    await until(() => (net.world?.reloaded.count ?? 0) > 0);
    expect([asked.length, net.world?.reloaded.count]).toEqual([2, 1]);
  });

  test("takes Leaf's yard on that land again in place, the land asked for once", async () => {
    const { placed, id, text } = placing(4);
    const fake = fakeLeaf(placed);
    const asked: number[] = [];
    const stillHere = await openWith(fake, id, () => {
      asked.push(1);
      return Promise.resolve(new Response(text));
    });
    expect([S.world.land.id, takesCommands()]).toEqual([id, true]);
    const reads = yardReads();
    stillHere();
    await until(() => yardReads() > reads);
    expect([S.world.land.id, takesCommands(), asked.length, net.world?.reloaded.count]).toEqual([id, true, 1, 0]);
  });
});

describe("a page in its yard's room", () => {
  test("told the yard changed under it (a home taken or moved) reads it again, and on another land loads again", async () => {
    const { guild, placed, id, text } = placing(5);
    const fake = fakeLeaf(guild);
    const reads: number[] = [];
    net.world = standin({
      "GET /v1/game/hello": HELLO,
      "GET /v1/game/me": { status: 200, body: TESTER },
      [`GET /v1/game/play/works/of/${OWNER}`]: (): Reply => {
        reads.push(1);
        return { status: 200, body: { rev: reads.length, now: "x", state: FACTORY.visit?.(fake.leaf.yard, ctx()) } };
      },
      [`GET ${landPath(id)}`]: new Response(text),
    });
    await start();
    live.sockets = liveSockets();
    S.visiting = { id: OWNER, name: "Owner" };
    expect(await openYard(TESTER.player.id, () => undefined)).toBeNull();
    const room = live.sockets.sockets[0];
    if (!room) throw new Error("the page did not go into the yard's room");
    room.open();
    room.says({ t: "welcome", v: 2, you: 1, room: `${visitRoom("works", OWNER)}/1`, hz: 30, time: 0, roster: [] });
    for (let k = 0; k < 50 && reads.length < 2; k++) {
      runYard(performance.now());
      // oxlint-disable-next-line no-await-in-loop -- a frame, then what it asked for answered
      await Bun.sleep(1);
    }
    const before = reads.length;
    // The owner takes a home: Leaf has the yard on its site's land, and tells the room it changed.
    fake.leaf.yard = placed;
    room.says({ t: "changed", rev: 9 });
    for (let k = 0; k < 200 && (net.world?.reloaded.count ?? 0) === 0; k++) {
      runYard(performance.now());
      // oxlint-disable-next-line no-await-in-loop -- a frame, then what it asked for answered
      await Bun.sleep(1);
    }
    expect([reads.length > before, net.world?.reloaded.count]).toEqual([true, 1]);
  });
});
