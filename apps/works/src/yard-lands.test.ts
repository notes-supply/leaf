/**
 * The page taking Leaf's yard when it stands on a land the page has not (`lands.ts`, `yard.ts`'s
 * `read`): a read the kit makes of itself while the page is in step brings it. From before the land
 * is asked for until the yard is taken the page gives way, so nothing the member does is done to a
 * copy about to be replaced; and a land that does not come leaves the page giving way, to ask again
 * with Leaf's yard in a moment, never loading itself again.
 */
import { describe, expect, test } from "bun:test";

import { landPath } from "@sequoia-leaf/core";
import { FACTORY, placeOn, type Yard } from "@sequoia-leaf/factory";
import { sitedLand } from "@sequoia-leaf/factory/review/sited.ts";
import { STILL_HERE } from "@sequoia-leaf/kit/play.ts";
import { type Reply, standin } from "@sequoia-leaf/kit/standin.ts";

import { act, clear, ctx, fakeLeaf, net, until, useFakeLeaf } from "../test/fake-leaf.ts";
import { S } from "./state.ts";
import { doNow, openYard, runYard, takesCommands } from "./yard.ts";

useFakeLeaf();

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

describe("a yard Leaf has placed on a land the page has not", () => {
  test("is taken once its land has come, the page giving way meanwhile: what the member does then is refused, not lost", async () => {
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
    held.resolve();
    await until(() => S.world.land.id === id);
    expect([S.world.land.id, takesCommands(), fake.leaf.commands.length]).toEqual([id, true, 0]);
  });

  test("whose land does not come at once waits for it, asked again with the yard, and the page does not load itself again", async () => {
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
    await until(() => S.world.land.id === id);
    expect([asked.length, takesCommands(), net.world?.reloaded.count]).toEqual([2, true, 0]);
  });
});
