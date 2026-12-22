import { describe, expect, it } from "bun:test";

import { minecraftId, ownPlayer, playerId } from "@sequoia-leaf/core";
import { Effect } from "effect";

import { runEventAwards } from "../src/event-awards.ts";
import { Events } from "../src/events/store.ts";
import { FeedError } from "../src/feeds.ts";
import { guildEvents } from "../src/game/guild.ts";
import { Ledger } from "../src/ledger/store.ts";
import { Logins } from "../src/players/logins.ts";
import { type Fetcher, MINUTE, noNetwork, readSettings, rejection, testLeaf } from "./support.ts";

const now = Date.parse("2026-12-20T12:00:00Z");
const playerUuid = minecraftId("10000000-0000-0000-0000-000000000001");
const player = playerId("10000000-0000-0000-0000-000000000002");
const webUrl = "https://web.test";
const ALTS = "https://backend.test/internal/leaf/alts";
const noAlts =
  (site: Fetcher): Fetcher =>
  async (url, init) =>
    url === ALTS ? Response.json({ alts: [] }) : site(url, init);
const award = {
  awardId: `event:play-the-saviour:4f8f:${playerUuid}`,
  playerUuid,
  leaf: 500,
  event: "play-the-saviour",
  eventName: "Play the Saviour",
  milestone: "Bronze NoL badge + 16 LE",
  at: 25,
};

describe("guild event awards", () => {
  it("reads the site's snapshot and pays and announces each ID once to the linked player", async () => {
    const clock = { now };
    const calls: string[] = [];
    const leaf = testLeaf(
      clock,
      noAlts(async (url, init) => {
        calls.push(url);
        expect(init.method).toBe("GET");
        expect(new Headers(init.headers).get("Authorization")).toBe("Bearer internal-token");
        return Response.json({ awards: [award, award] });
      }),
      { webUrl: readSettings({ WEB_URL: webUrl }).webUrl },
    );
    await leaf.run(Logins.use((logins) => logins.linkMinecraft(playerUuid, player, now)));
    expect(await leaf.run(runEventAwards)).toEqual({ recorded: 1, leafPaid: 500 });
    clock.now += 5 * MINUTE;
    expect(await leaf.run(runEventAwards)).toEqual({ recorded: 0, leafPaid: 0 });
    const endpoint = "https://web.test/internal/v1/events/awards";
    expect(calls).toEqual([endpoint, endpoint]);
    expect(await leaf.account(player)).toMatchObject({ balance: 500, xp: 0 });
    expect((await leaf.account(ownPlayer(playerUuid))).balance).toBe(0);
    const earns = await leaf.run(Ledger.use((ledger) => ledger.earns(player, "event")));
    expect(earns.map(({ entry }) => entry.idempotencyKey)).toEqual([award.awardId]);
    const events = await leaf.run(Events.use((store) => store.allAfter(0, 10)));
    const data = {
      source: "event",
      detail: "Play the Saviour: Bronze NoL badge + 16 LE",
      occurred_at: new Date(now).toISOString(),
    };
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ playerId: player, type: "leaf_earned", createdAt: now });
    expect(JSON.parse(events[0]?.data ?? "null")).toEqual({ ...data, leaf: 500, xp: 0 });
    const guild = guildEvents(events, new Map([[player, "Alice"]]));
    expect(JSON.parse(guild[0]?.json ?? "{}").data).toEqual(data);
  });

  it.each([
    ["a refused request", null],
    ["a zero reward", { leaf: 0 }],
    ["a fractional reward", { leaf: 1.5 }],
    ["an oversized reward", { leaf: 50_001 }],
    ["an invalid player UUID", { playerUuid: "bad" }],
    ["an empty award ID", { awardId: "" }],
  ])("pays nothing on %s and catches up on the next valid snapshot", async (_, bad) => {
    const replies = [
      bad === null ? new Response(null, { status: 401 }) : Response.json({ awards: [award, { ...award, ...bad }] }),
      Response.json({ awards: [award] }),
    ];
    const leaf = testLeaf(
      { now },
      noAlts(async () => replies.shift() ?? Response.error()),
      { webUrl },
    );
    expect(await rejection(leaf.run(runEventAwards))).toBeInstanceOf(FeedError);
    expect((await leaf.account(ownPlayer(playerUuid))).balance).toBe(0);
    expect(await leaf.run(Events.use((store) => store.latestId))).toBe(0);
    expect(await leaf.run(runEventAwards)).toEqual({ recorded: 1, leafPaid: 500 });
    expect((await leaf.account(ownPlayer(playerUuid))).balance).toBe(500);
  });

  it("rolls the payment back if the notification fails and pays once when two retries overlap", async () => {
    let fail = true;
    const leaf = testLeaf(
      { now },
      noAlts(async () => Response.json({ awards: [award] })),
      { webUrl },
      {
        events: (real) => ({
          ...real,
          insert: (...args) => (fail ? Effect.die(new Error("disk full")) : real.insert(...args)),
        }),
      },
    );
    await rejection(leaf.run(runEventAwards));
    expect((await leaf.account(ownPlayer(playerUuid))).balance).toBe(0);
    fail = false;
    await Promise.all([leaf.run(runEventAwards), leaf.run(runEventAwards)]);
    expect((await leaf.account(ownPlayer(playerUuid))).balance).toBe(500);
    expect(await leaf.run(Events.use((store) => store.allAfter(0, 10)))).toHaveLength(1);
  });

  it("stays off without the site origin or internal token", async () => {
    expect(await testLeaf({ now }, noNetwork).run(runEventAwards)).toBeUndefined();
    const leaf = testLeaf({ now }, noNetwork, { webUrl, backendToken: undefined });
    expect(await leaf.run(runEventAwards)).toBeUndefined();
  });
});
