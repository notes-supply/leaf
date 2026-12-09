import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { minecraftId, type PlayerId, playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";
import { Effect } from "effect";

import { mergeInto } from "../src/players/merge.ts";
import { fakeBackend, type Fakes, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token" };
const T0 = Date.UTC(2026, 11, 9, 12);
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const [one = -1, two = -1] = world.sites.filter((s) => s.kind === "home").map((s) => s.id);

/** A field of an answer's body. */
const field = (v: unknown, k: string): unknown => (typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined);

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

/** A Leaf with the world open, Alice's tier 2 yard kept on the guild land. */
async function open(fakes: Fakes = {}) {
  const clock = { now: T0 };
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
  });
  const leaf = testLeaf(clock, fetcher, { worldOpen: true }, fakes);
  const app = leaf.app();
  leaves.push(leaf, app);
  const yard = staged("mid");
  yard.at = T0;
  yard.seen = F.here(yard);
  await leaf.query(
    (sql) =>
      sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${alice}, 'works', 1, ${F.FACTORY.encode(yard)}, ${T0})`,
  );
  const send = async (method: string, path: string, player: PlayerId = alice, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: {
        Cookie: `seq_session=${SESSIONS[player]}`,
        Origin: "https://leaf.seqwawa.com",
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return [res.status, await res.json()] as const;
  };
  const stored = async (player: PlayerId = alice) =>
    (
      await leaf.query<{ rev: number; state: string; placed: number; born: number }>(
        (sql) => sql`SELECT rev, state, placed, born FROM play_state WHERE player_id = ${player} AND game = 'works'`,
      )
    )[0];
  const kept = (id: string) => leaf.query((sql) => sql`SELECT id FROM works_lands WHERE id = ${id}`);
  const homes = () => leaf.query((sql) => sql`SELECT site, player_id AS player FROM world_homes ORDER BY site`);
  /** A batch of no commands, played on the placing `on`. */
  const batch = (on: string | null, player: PlayerId = alice) =>
    send("POST", "/v1/game/play/works", player, { player, on, commands: [] });
  return {
    leaf,
    clock,
    send,
    stored,
    kept,
    homes,
    batch,
    claim: (site: number, player: PlayerId = alice) => send("POST", "/v1/game/world/claim", player, { site }),
  };
}

/** `from` taken into `into` at `at`, as a Minecraft account linked to both. */
const merged = (leaf: Awaited<ReturnType<typeof open>>["leaf"], from: PlayerId, into: PlayerId, at: number) =>
  leaf.run(mergeInto(from, into, minecraftId("b0b0b0b0-0000-4000-8000-000000000626"), at));

describe("a home taken on the world", () => {
  it("sets the yard on its site's land, kept as a record, the state's placings counted and read with it", async () => {
    const { send, stored, kept, claim } = await open();
    expect(await claim(one)).toEqual([200, { site: one }]);
    const after = await stored();
    const [land] = F.landsNamed(after?.state ?? "");
    expect([typeof land, after?.placed]).toEqual(["string", 1]);
    expect(await kept(land ?? "")).toEqual([{ id: land }]);
    const [status, shown] = await send("GET", "/v1/game/play/works");
    expect([status, field(shown, "on"), field(shown, "rev")]).toEqual([200, "1", after?.rev]);
  });

  it("refuses a batch played on the land the yard stood on before (`moved`), and does one played on its new land", async () => {
    const { batch, claim } = await open();
    await claim(one);
    expect(field((await batch(null))[1], "code")).toBe("moved");
    expect((await batch("1"))[0]).toBe(200);
  });

  it("names each placing apart, so a page read on a site the yard left and came back to is refused", async () => {
    const { batch, claim, stored } = await open();
    await claim(one);
    const [first] = F.landsNamed((await stored())?.state ?? "");
    await claim(two);
    expect(await claim(one)).toEqual([200, { site: one }]);
    const back = await stored();
    expect([F.landsNamed(back?.state ?? "")[0] === first, back?.placed]).toEqual([true, 3]);
    expect(field((await batch("1"))[1], "code")).toBe("moved");
    expect((await batch("3"))[0]).toBe(200);
  });

  it("makes a yard for a member who has none, born and placed as it is written", async () => {
    const { batch, claim, stored } = await open();
    expect(await claim(one, bob)).toEqual([200, { site: one }]);
    const made = await stored(bob);
    expect([made?.placed, made?.born]).toEqual([1, T0]);
    expect((await batch("1", bob))[0]).toBe(200);
  });

  it("is asked for at most 20 times at once, then once each 3 seconds", async () => {
    const { clock, claim } = await open();
    // Each ask counts, a site that is not there too.
    const asked = await Promise.all(Array.from({ length: 20 }, () => claim(-1)));
    expect(asked.map(([status]) => status)).toEqual(Array.from({ length: 20 }, () => 404));
    expect(await claim(one)).toEqual([429, expect.objectContaining({ code: "slow_down" })]);
    clock.now += 3000;
    expect((await claim(one))[0]).toBe(200);
  });

  it("is placed again where Leaf's write was lost to another (`Lost`): once, its land kept once", async () => {
    // Armed, the next write finds the state moved on, as when another Leaf or a merge wrote it.
    const losing = { left: 0 };
    const { stored, kept, homes, claim, batch } = await open({
      play: (real) => ({
        ...real,
        isAt: (player, game, rev) =>
          losing.left > 0
            ? Effect.sync(() => {
                losing.left--;
                return false;
              })
            : real.isAt(player, game, rev),
      }),
    });
    losing.left = 1;
    expect(await claim(one)).toEqual([200, { site: one }]);
    const after = await stored();
    const [land] = F.landsNamed(after?.state ?? "");
    expect([losing.left, after?.rev, after?.placed]).toEqual([0, 2, 1]);
    expect(await kept(land ?? "")).toEqual([{ id: land }]);
    expect(await homes()).toEqual([{ site: one, player: alice }]);
    expect((await batch("1"))[0]).toBe(200);
  });

  it("moves while the yard holds none of its site's own plots, its stamp laid on the new site's land", async () => {
    const { stored, claim } = await open();
    await claim(one);
    const [first] = F.landsNamed((await stored())?.state ?? "");
    expect(await claim(two)).toEqual([200, { site: two }]);
    const [second] = F.landsNamed((await stored())?.state ?? "");
    expect([typeof second, second === first]).toEqual(["string", false]);
  });

  it("is settled once the yard holds a plot of its site's own land: no move and no giving up", async () => {
    const { leaf, send, stored, claim } = await open();
    await claim(one);
    const was = await stored();
    const [id] = F.landsNamed(was?.state ?? "");
    const [body] = await leaf.query<{ body: string }>(
      (sql) => sql`SELECT body FROM works_lands WHERE id = ${id ?? ""}`,
    );
    const land = F.landFromRecord(body?.body ?? "", id ?? "");
    const y = land && F.decode(was?.state, land);
    const natural = land?.plots.find((p) => !F.LAND.plots.some((g) => g.id === p.id));
    if (!y || !natural) throw new Error("no yard on its land, or no natural plot");
    y.plots.push(natural.plot);
    await leaf.query(
      (sql) => sql`UPDATE play_state SET rev = rev + 1, state = ${F.FACTORY.encode(y)} WHERE player_id = ${alice}`,
    );
    expect(field((await claim(two))[1], "code")).toBe("settled");
    expect(field((await send("DELETE", "/v1/game/world/claim"))[1], "code")).toBe("settled");
  });

  it("is never given up once the yard stands on its site's land", async () => {
    const { send, claim } = await open();
    await claim(one);
    expect(await send("DELETE", "/v1/game/world/claim")).toEqual([409, expect.objectContaining({ code: "settled" })]);
  });

  it("is given up in the yard's lane: asked while a claim places the yard, it is answered after, as settled", async () => {
    // The claim held at its first read of land records, in the yard's lane, until the give-up has asked for the lane.
    const gate = { armed: false, at: Promise.withResolvers<void>(), open: Promise.withResolvers<void>() };
    const asked = Promise.withResolvers<void>();
    const { send, claim, homes } = await open({
      play: (real) => ({
        ...real,
        lands: (ids) => {
          if (!gate.armed) return real.lands(ids);
          gate.armed = false;
          gate.at.resolve();
          return Effect.andThen(
            Effect.promise(() => gate.open.promise),
            real.lands(ids),
          );
        },
      }),
      playing: (real) => ({
        ...real,
        inLane: (playing, played, effect) =>
          Effect.andThen(
            Effect.sync(() => asked.resolve()),
            real.inLane(playing, played, effect),
          ),
      }),
    });
    gate.armed = true;
    const claimed = claim(one);
    await gate.at.promise;
    const givenUp = send("DELETE", "/v1/game/world/claim");
    const first = await Promise.race([asked.promise.then(() => "lane"), givenUp.then(() => "answered")]);
    expect(first).toBe("lane");
    gate.open.resolve();
    expect(await claimed).toEqual([200, { site: one }]);
    expect(await givenUp).toEqual([409, expect.objectContaining({ code: "settled" })]);
    expect(await homes()).toEqual([{ site: one, player: alice }]);
  });
});

describe("a merge of two members with yards on the world", () => {
  it("gives the kept member the home the kept yard stands on, frees the other, and counts a placing past both", async () => {
    const { leaf, clock, claim, stored, homes, batch } = await open();
    await claim(one);
    clock.now += 60_000;
    await claim(two, bob);
    const bobs = F.landsNamed((await stored(bob))?.state ?? "");
    await merged(leaf, bob, alice, clock.now);
    const kept = await stored();
    expect([F.landsNamed(kept?.state ?? ""), kept?.placed]).toEqual([bobs, 2]);
    expect(await homes()).toEqual([{ site: two, player: alice }]);
    expect(field((await batch("1"))[1], "code")).toBe("moved");
  });

  it("keeps the kept member's home where the kept yard was never placed, and places it there at its next claim", async () => {
    const { leaf, clock, claim, stored, homes } = await open();
    await claim(one);
    // Bob's yard, never placed, written after Alice's: the one kept.
    const yard = staged("mid");
    yard.at = T0;
    yard.seen = F.here(yard);
    clock.now += 60_000;
    await leaf.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${bob}, 'works', 1, ${F.FACTORY.encode(yard)}, ${clock.now})`,
    );
    await merged(leaf, bob, alice, clock.now);
    const unplaced = await stored();
    expect([F.landsNamed(unplaced?.state ?? ""), unplaced?.placed]).toEqual([[], 2]);
    expect(await homes()).toEqual([{ site: one, player: alice }]);
    expect(await claim(one)).toEqual([200, { site: one }]);
    const placed = await stored();
    expect([F.landsNamed(placed?.state ?? "").length, placed?.placed]).toEqual([1, 3]);
    expect(await homes()).toEqual([{ site: one, player: alice }]);
  });
});
