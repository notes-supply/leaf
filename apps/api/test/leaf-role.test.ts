import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { DAY_MS, playerId } from "@sequoia-leaf/core";
import { Effect, Fiber, Redacted, Schema } from "effect";
import { TestClock } from "effect/testing";

import { Visits } from "../src/activity/visits.ts";
import { CANNOT_OPEN, inLeaf, Interactions, LEAF_URL, playingCard, whoPlays } from "../src/discord/interactions.ts";
import { BUTTONS, LeafRole, REPLIES } from "../src/discord/roles.ts";
import { Logins } from "../src/players/logins.ts";
import { CallMembers } from "../src/sittings/members.ts";
import { DiscordId } from "../src/wire.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";
import { until } from "./waits.ts";

/** Sunday 29 November 2026, 12:00 UTC. */
const T0 = Date.UTC(2026, 10, 29, 12);
const GUILD = "1030187086722109570";
const ROLE = "1576702762731831416";
const ACTIVITY = {
  clientId: "1576258873759760577",
  clientSecret: Redacted.make("secret"),
  botToken: Redacted.make("the-bots-token"),
  origin: "https://1576258873759760577.discordsays.com",
};
const ROLE_AT = { guildId: GUILD, roleId: ROLE };
const ICON = "https://cdn.discordapp.com/app-icons/1576258873759760577/abc123.png?size=256";
const ANNA = Schema.decodeSync(DiscordId)("200000000000000001");
const BEN = Schema.decodeSync(DiscordId)("200000000000000002");
const CARA = Schema.decodeSync(DiscordId)("200000000000000003");
const MEMBER = "6f21c5aa-b75a-43c9-950c-e5058cb7123e";

/** What the stand-in Discord was asked: the method and path, and the body of an answer to a press. */
interface Asked {
  readonly method: string;
  readonly path: string;
  readonly body?: unknown;
}

/** A stand-in Discord: who is in the server, and what it answers a role change with when not 204. */
function standInDiscord() {
  const discord = {
    members: new Set<string>([ANNA, BEN]),
    /** An answer to every role change instead of Discord's usual, as when the bot lacks permission. */
    refuse: null as (() => Response) | null,
    /** Whether Discord refuses to open the Activity (answer type 12). */
    refuseLaunch: false,
    /** Custom answer for interaction callbacks, overriding the default type-12 response. */
    callback: null as ((parsed: URL, text: string) => Response | Promise<Response>) | null,
    /** Custom answer for webhook card PATCH edits, e.g. to hold an edit in flight. */
    onPatch: null as (() => Response | Promise<Response>) | null,
    /** Activity instance id returned when a `type: 12` callback asks `with_response=true`. */
    launchInstance: null as string | null,
    /** Live Discord user ids in each Activity instance (or a custom response for 404/429/500/hold tests). */
    instances: new Map<string, readonly string[] | (() => Response | Promise<Response>)>(),
    /** While set, role changes wait for it, as a slow Discord would. */
    hold: null as PromiseWithResolvers<void> | null,
    asked: [] as Asked[],
  };
  const answer = async (url: string, init: RequestInit): Promise<Response | null> => {
    if (!url.startsWith("https://discord.com/api/v10/")) return null;
    const request = new Request(url, init);
    const parsed = new URL(url);
    const path = parsed.pathname.slice("/api/v10".length);
    const text = await request.text();
    discord.asked.push({ method: request.method, path, ...(text === "" ? {} : { body: JSON.parse(text) }) });
    if (path.startsWith("/webhooks/")) {
      if (request.method === "PATCH" && discord.onPatch !== null) return discord.onPatch();
      return Response.json({ id: "1" });
    }
    if (path === "/applications/@me") return Response.json({ id: "1576258873759760577", icon: "abc123" });
    const inst = /^\/applications\/[^/]+\/activity-instances\/(.+)$/.exec(path)?.[1];
    if (inst !== undefined) {
      if (request.headers.get("authorization") !== "Bot the-bots-token") return new Response(null, { status: 401 });
      const entry = discord.instances.get(decodeURIComponent(inst));
      if (entry === undefined) return new Response(null, { status: 404 });
      return typeof entry === "function"
        ? entry()
        : Response.json({ instance_id: decodeURIComponent(inst), users: entry });
    }
    if (path.startsWith("/interactions/")) {
      if (discord.callback !== null) return discord.callback(parsed, text);
      if (discord.refuseLaunch && text.includes('"type":12'))
        return Response.json({ message: "Cannot launch here", code: 50035 }, { status: 400 });
      if (parsed.searchParams.get("with_response") === "true" && discord.launchInstance !== null)
        return Response.json({
          interaction: { id: "5", type: 2, activity_instance_id: discord.launchInstance },
          resource: { type: 12, activity_instance: { id: discord.launchInstance } },
        });
      return new Response(null, { status: 204 });
    }
    const member = /^\/guilds\/\d+\/members\/(\d+)\/roles\/\d+$/.exec(path)?.[1];
    if (member === undefined) return new Response("not found", { status: 404 });
    if (request.headers.get("authorization") !== "Bot the-bots-token") return new Response(null, { status: 401 });
    if (discord.hold) await discord.hold.promise;
    if (discord.refuse) return discord.refuse();
    if (!discord.members.has(member)) return Response.json({ message: "Unknown Member", code: 10007 }, { status: 404 });
    return new Response(null, { status: 204 });
  };
  return { discord, answer };
}

let leafs: ReturnType<typeof testLeaf>;
let discordApi: ReturnType<typeof standInDiscord>["discord"];
let backend: ReturnType<typeof fakeBackend>["backend"];
const clock = { now: T0 };

function leafWith(settings: Parameters<typeof testLeaf>[2], fakes: Parameters<typeof testLeaf>[3] = {}) {
  const fake = fakeBackend();
  const stand = standInDiscord();
  backend = fake.backend;
  discordApi = stand.discord;
  clock.now = T0;
  return testLeaf(
    clock,
    async (url, init) => (await stand.answer(url, init)) ?? fake.fetcher(url, init),
    settings,
    fakes,
  );
}

beforeEach(() => {
  leafs = leafWith({ activity: ACTIVITY, leafRole: ROLE_AT });
});
afterEach(async () => {
  await leafs.dispose();
});

/** Makes these Discord accounts Leaf players, each signing in as a player of its own. */
const players = (...accounts: DiscordId[]) =>
  leafs.run(
    Logins.use((logins) =>
      Effect.forEach(accounts, (account, k) =>
        logins.linkDiscord(account, playerId(`00000000-0000-4000-8000-00000000000${k}`), T0),
      ),
    ),
  );
const catchUp = () => leafs.run(LeafRole.use((role) => role.catchUp));
const changes = () => discordApi.asked.filter((asked) => asked.path.startsWith("/guilds/"));
const roleOf = (member: string) => `/guilds/${GUILD}/members/${member}/roles/${ROLE}`;
/** A press of a button by a member of `guild`, as the gateway hands it on. */
const press = (custom_id: string, member: string, guild = GUILD) =>
  take({
    id: "900",
    token: "press-token",
    type: 3,
    guild_id: guild,
    data: { custom_id },
    member: { user: { id: member } },
  });
/** Hands interactions to Leaf, as the gateway does, one after another. */
const take = (...heard: unknown[]) =>
  leafs.run(
    Interactions.use((interactions) => Effect.forEach(heard, interactions.take)).pipe(
      Effect.provide(Interactions.layer),
    ),
  );
/** Players here now, one in each place given, as their pages say. */
const arrive = (...places: ("town" | "works" | "table" | "grove" | "camp")[]) =>
  Visits.use((visits) =>
    Effect.forEach(places, (place, k) =>
      visits.called(
        {
          playerId: playerId(`30000000-0000-4000-8000-00000000000${k}`),
          username: `P${k}`,
          guest: false,
          device: null,
        },
        { place, camp: null },
        null,
        clock.now,
      ),
    ),
  );
/** /leaf from Anna, in a server, as the gateway hands it on. */
const LEAF_FROM_ANNA = {
  id: "5",
  application_id: "77777",
  token: "e",
  type: 2,
  member: { user: { id: ANNA } },
  data: { name: "leaf" },
};
/** A press of Play on an active `/leaf` card (message id `1`). */
const joinCard = (id: string, token: string, who: string) => ({
  id,
  application_id: "77777",
  token,
  type: 3,
  member: { user: { id: who } },
  message: { id: "1" },
  data: { custom_id: "leaf:join" },
});
/** A 200 JSON response whose body stream never closes, simulating a stalled Discord body read. */
const stalledJson = () =>
  new Response(
    new ReadableStream({
      start() {},
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
/** Every `/activity-instances` lookup Discord received. */
const instanceCalls = () => discordApi.asked.filter((a) => a.path.includes("/activity-instances/"));

/** The card's edits Discord was asked for. */
const edits = () => discordApi.asked.filter((a) => a.method === "PATCH");
/** Waits, in real time, until what Discord was asked shows `ok` (`until`). */
const seen = (ok: () => boolean, what: string) => Effect.promise(() => until(ok, what));
/** Moves Leaf's clock on, and waits until the `due` edits of the card that fell due by then have reached Discord. */
const after = (seconds: number, due = 1) =>
  Effect.gen(function* () {
    const before = edits().length;
    yield* TestClock.adjust(`${seconds} seconds`);
    yield* seen(() => edits().length >= before + due, `${due} more edits of the card after ${seconds} s`);
  });
/** An answer to a press, of what the tests read: its words. */
const Said = Schema.Struct({ data: Schema.Struct({ content: Schema.String }) });
const answers = () => discordApi.asked.filter((asked) => asked.path.startsWith("/interactions/"));

describe("the Leaf role", () => {
  it("is given to every Leaf player in the server, once, and to nobody else", async () => {
    await players(ANNA, BEN);

    expect(await catchUp()).toBe("done");
    expect(changes()).toEqual([
      { method: "PUT", path: roleOf(ANNA) },
      { method: "PUT", path: roleOf(BEN) },
    ]);
    // Given once: taken away by hand in Discord, it stays away.
    expect(await catchUp()).toBe("idle");
    expect(changes()).toHaveLength(2);
  });

  it("asks again for a player not in the server only after a day, and gives it once they join", async () => {
    await players(CARA);

    await catchUp();
    await catchUp();
    expect(changes()).toEqual([{ method: "PUT", path: roleOf(CARA) }]);

    discordApi.members.add(CARA);
    clock.now = T0 + DAY_MS;
    await catchUp();
    expect(changes()).toEqual([
      { method: "PUT", path: roleOf(CARA) },
      { method: "PUT", path: roleOf(CARA) },
    ]);
    expect(await catchUp()).toBe("idle");
  });

  it("is taken away at once when a player says no, and not given back", async () => {
    await players(ANNA);
    await catchUp();

    const outcome = await leafs.run(LeafRole.use((role) => role.choose(ANNA, false)));
    expect(outcome).toEqual({ kind: "done" });
    expect(changes().at(-1)).toEqual({ method: "DELETE", path: roleOf(ANNA) });
    expect(await catchUp()).toBe("idle");
    expect(await leafs.run(LeafRole.use((role) => role.switchOf(ANNA)))).toBe("off");
  });

  it("takes an unticked sign-in box as no, and a ticked one as yes only from someone who never said", async () => {
    await players(ANNA, BEN);
    await leafs.run(LeafRole.use((role) => role.choose(ANNA, false)));
    await leafs.run(LeafRole.use((role) => role.signedIn(ANNA, true)));
    await leafs.run(LeafRole.use((role) => role.signedIn(BEN, false)));

    expect(await leafs.run(LeafRole.use((role) => role.switchOf(ANNA)))).toBe("off");
    expect(await leafs.run(LeafRole.use((role) => role.switchOf(BEN)))).toBe("off");
    // Nobody is given it; Ben's no takes away one a mod may have given by hand, once.
    expect(await catchUp()).toBe("done");
    expect(changes()).toEqual([
      { method: "DELETE", path: roleOf(ANNA) },
      { method: "DELETE", path: roleOf(BEN) },
    ]);
    expect(await catchUp()).toBe("idle");
  });

  it("stops a catch-up at the first refusal that would fail every change alike, and tries next minute", async () => {
    await players(ANNA, BEN);
    discordApi.refuse = () => Response.json({ message: "Missing Permissions", code: 50013 }, { status: 403 });

    expect(await catchUp()).toBe("done");
    expect(changes()).toHaveLength(1);

    discordApi.refuse = null;
    await catchUp();
    expect(changes()).toHaveLength(3);
  });

  it("takes the role away again after Discord failed to, even from someone Leaf never gave it", async () => {
    // A mod gave Ben the role by hand: Leaf has no record of giving it.
    await players(BEN);
    discordApi.refuse = () => new Response(null, { status: 503 });
    expect(await leafs.run(LeafRole.use((role) => role.choose(BEN, false)))).toMatchObject({ kind: "trouble" });

    discordApi.refuse = null;
    await catchUp();
    expect(changes().at(-1)).toEqual({ method: "DELETE", path: roleOf(BEN) });
    expect(await catchUp()).toBe("idle");
  });

  it("counts taking the role from someone not in the server as done, not asked again each day", async () => {
    await players(CARA);
    await leafs.run(LeafRole.use((role) => role.choose(CARA, false)));
    clock.now = T0 + 2 * DAY_MS;

    expect(await catchUp()).toBe("idle");
    expect(changes()).toEqual([{ method: "DELETE", path: roleOf(CARA) }]);
  });

  it("makes each change as the player wants it when it is made, not when the catch-up looked", async () => {
    await players(ANNA);
    // The catch-up has Anna due a role; she says no while its change waits its turn.
    discordApi.hold = Promise.withResolvers<void>();
    const running = catchUp();
    await until(() => changes().length === 1, "the catch-up's change, held at Discord");
    const choice = leafs.run(LeafRole.use((role) => role.choose(ANNA, false)));
    discordApi.hold.resolve();
    await Promise.all([running, choice]);

    expect(changes()).toEqual([
      { method: "PUT", path: roleOf(ANNA) },
      { method: "DELETE", path: roleOf(ANNA) },
    ]);
    expect(await catchUp()).toBe("idle");
  });

  it("does nothing without the bot", async () => {
    await leafs.dispose();
    leafs = leafWith({});
    await players(ANNA);

    expect(await catchUp()).toBe("idle");
    expect(discordApi.asked).toEqual([]);
  });
});

describe("the Leaf role's buttons and /leaf", () => {
  it("takes the role away for whoever presses Remove, answering them alone and pinging nobody", async () => {
    await press(BUTTONS.off, BEN);

    expect(changes()).toEqual([{ method: "DELETE", path: roleOf(BEN) }]);
    expect(answers()).toEqual([
      {
        method: "POST",
        path: "/interactions/900/press-token/callback",
        body: { type: 4, data: { content: REPLIES.off, flags: 64, allowed_mentions: { parse: [] } } },
      },
    ]);
    expect(await leafs.run(LeafRole.use((role) => role.switchOf(BEN)))).toBe("off");
  });

  it("gives the role to a Leaf player who presses Get, and sends anyone else to sign in", async () => {
    await players(ANNA);
    await leafs.run(LeafRole.use((role) => role.choose(ANNA, false)));

    await press(BUTTONS.on, ANNA);
    await press(BUTTONS.on, BEN);

    expect(changes()).toEqual([
      { method: "DELETE", path: roleOf(ANNA) },
      { method: "PUT", path: roleOf(ANNA) },
    ]);
    expect(answers().map((asked) => Schema.decodeUnknownSync(Said)(asked.body).data.content)).toEqual([
      REPLIES.on,
      REPLIES.notPlayer,
    ]);
  });

  it("answers a press in time when Discord is slow, saying the change comes within a minute", async () => {
    await leafs.dispose();
    leafs = leafWith({ activity: ACTIVITY, leafRole: ROLE_AT }, { testClock: true });
    await players(ANNA);
    const hold = Promise.withResolvers<void>();
    discordApi.hold = hold;
    // The press waits 1.8 s for Discord (`PRESS_WITHIN`), and answers once that has passed, Discord still holding the change.
    await leafs.run(
      Interactions.use((interactions) =>
        Effect.gen(function* () {
          const made = leafs.sleepsMade();
          const pressing = yield* Effect.forkChild(
            interactions.take({
              id: "900",
              token: "press-token",
              type: 3,
              guild_id: GUILD,
              data: { custom_id: BUTTONS.off },
              member: { user: { id: ANNA } },
            }),
          );
          yield* seen(() => changes().length === 1, "the change, held at Discord");
          yield* leafs.asleep(1800, made);
          yield* TestClock.adjust(1799);
          expect(answers()).toEqual([]);
          yield* TestClock.adjust(1);
          yield* Fiber.join(pressing);
        }),
      ).pipe(Effect.provide(Interactions.layer)),
    );
    expect(answers()[0]?.body).toMatchObject({ data: { content: REPLIES.later } });
    hold.resolve();
    expect(await leafs.run(LeafRole.use((role) => role.switchOf(ANNA)))).toBe("off");
  });

  it("changes nothing for a press from another server", async () => {
    await players(ANNA);
    await press(BUTTONS.off, ANNA, "1234567890");

    expect(changes()).toEqual([]);
    expect(answers()[0]?.body).toMatchObject({ data: { content: REPLIES.elsewhere } });
  });

  it("puts a card in the channel after /leaf, naming who plays without a ping, whose Join opens Leaf for the presser", async () => {
    await leafs.run(arrive("town", "works", "town"));
    await take(LEAF_FROM_ANNA, {
      id: "6",
      application_id: "77777",
      token: "f",
      type: 3,
      member: { user: { id: BEN } },
      data: { custom_id: "leaf:join" },
    });

    const card = playingCard(ANNA, ICON, { town: 2, works: 1 }, T0);
    expect(discordApi.asked.filter((a) => !a.path.startsWith("/guilds/"))).toEqual([
      { method: "POST", path: "/interactions/5/e/callback", body: { type: 12 } },
      { method: "GET", path: "/applications/@me" },
      { method: "POST", path: "/webhooks/77777/e", body: card },
      { method: "POST", path: "/interactions/6/f/callback", body: { type: 12 } },
    ]);
    expect(card.allowed_mentions).toEqual({ parse: [] });
    expect(card.embeds[0]).toMatchObject({
      title: "Game invitation",
      url: LEAF_URL,
      thumbnail: { url: ICON },
      fields: [{ name: "In Leaf now", value: "**3** online\nGuild Town 2 · Works 1" }],
    });
  });

  it("says who is in Leaf by place, in the game's order, leaving out places nobody is in", () => {
    expect(inLeaf({})).toBe("Nobody yet");
    expect(inLeaf({ camp: 1, table: 4, town: 2, grove: 0 })).toBe(
      "**7** online\nGuild Town 2 · Little Raid 4 · Camps 1",
    );
  });

  it("formats who is playing in the Discord session from unavailable, zero to many unique players", () => {
    expect(whoPlays(null)).toBe("Play Leaf together here. Press Play to join.");
    expect(whoPlays([])).toBe("Nobody is in this session now. Press Play to start.");
    expect(whoPlays(ANNA)).toBe(`<@${ANNA}> is playing Leaf. Press Play to join.`);
    expect(whoPlays([ANNA, ANNA])).toBe(`<@${ANNA}> is playing Leaf. Press Play to join.`);
    expect(whoPlays([ANNA, BEN])).toBe(`<@${ANNA}> and <@${BEN}> are playing Leaf. Press Play to join.`);
    expect(whoPlays([ANNA, BEN, CARA])).toBe(
      `<@${ANNA}>, <@${BEN}> and <@${CARA}> are playing Leaf. Press Play to join.`,
    );
    expect(whoPlays(["1", "2", "3", "4", "5"])).toBe(
      "<@1>, <@2>, <@3>, <@4> and <@5> are playing Leaf. Press Play to join.",
    );
    expect(whoPlays(["1", "2", "3", "4", "5", "6"])).toBe(
      "<@1>, <@2>, <@3>, <@4> and 2 others are playing Leaf. Press Play to join.",
    );
  });

  it("updates the /leaf card when others join or leave the Discord Activity, and refreshes quickly on Play", async () => {
    await leafs.dispose();
    leafs = leafWith({ activity: ACTIVITY, leafRole: ROLE_AT }, { testClock: true });
    discordApi.launchInstance = "i-1-gc-2-3";
    discordApi.instances.set("i-1-gc-2-3", [ANNA]);
    await leafs.run(
      Interactions.use((interactions) =>
        Effect.gen(function* () {
          yield* interactions.take(LEAF_FROM_ANNA);
          // Ben joins via Discord's Activity shelf (without clicking Play on the card).
          discordApi.instances.set("i-1-gc-2-3", [BEN, ANNA]);
          yield* after(30);
          expect(edits().at(-1)?.body).toEqual(playingCard([ANNA, BEN], ICON, {}, T0 + 30_000));

          // Cara clicks Play on the card: card refreshes after 2 s without waiting for the 30 s tick.
          discordApi.instances.set("i-1-gc-2-3", [ANNA, BEN, CARA]);
          yield* interactions.take(joinCard("7", "g", CARA));
          yield* after(2);
          expect(edits().at(-1)?.body).toEqual(playingCard([ANNA, BEN, CARA], ICON, {}, T0 + 32_000));

          // Anna leaves; remaining players stay named without pinging.
          discordApi.instances.set("i-1-gc-2-3", [BEN, CARA]);
          yield* after(28);
          expect(edits().at(-1)?.body).toEqual(playingCard([BEN, CARA], ICON, {}, T0 + 60_000));

          // Transient Discord 500 keeps the last known players instead of clearing them.
          discordApi.instances.set("i-1-gc-2-3", () => new Response(null, { status: 500 }));
          yield* after(30);
          expect(edits().at(-1)?.body).toEqual(playingCard([BEN, CARA], ICON, {}, T0 + 90_000));

          // Discord 429 shares backoff with CallMembers and skips lookups during Retry-After.
          discordApi.instances.set(
            "i-1-gc-2-3",
            () => new Response(null, { status: 429, headers: { "retry-after": "20" } }),
          );
          yield* after(30);
          expect(edits().at(-1)?.body).toEqual(playingCard([BEN, CARA], ICON, {}, T0 + 120_000));
          const callsAtLimit = instanceCalls().length;
          // Inside the 20 s backoff: neither a Play refresh nor CallMembers hits Discord.
          discordApi.instances.set("i-1-gc-2-3", [CARA]);
          yield* interactions.take(joinCard("7b", "gb", CARA));
          yield* after(2);
          expect(
            yield* CallMembers.use((members) => members.check("i-1-gc-2-3", { playerId: MEMBER, discord: CARA })),
          ).toBe("unchecked");
          expect(instanceCalls()).toHaveLength(callsAtLimit);
          expect(edits().at(-1)?.body).toEqual(playingCard([BEN, CARA], ICON, {}, T0 + 122_000));

          // Everyone leaves (404 once backoff passes and live users were seen): card says nobody is in the session.
          discordApi.instances.delete("i-1-gc-2-3");
          yield* after(28);
          expect(edits().at(-1)?.body).toEqual(playingCard([], ICON, {}, T0 + 150_000));
          // Once ended, subsequent 30 s recounts stop polling /activity-instances until Play restarts a session.
          const callsWhenEnded = instanceCalls().length;
          yield* after(30);
          expect(instanceCalls()).toHaveLength(callsWhenEnded);

          // Ben presses Play on the same card to start a fresh instance: card tracks the new instance.
          discordApi.launchInstance = "i-2-gc-2-3";
          discordApi.instances.set("i-2-gc-2-3", [BEN]);
          yield* interactions.take(joinCard("8", "h", BEN));
          yield* after(2);
          expect(edits().at(-1)?.body).toEqual(playingCard([BEN], ICON, {}, T0 + 182_000));
        }),
      ).pipe(Effect.provide(Interactions.layer)),
    );
  });

  it("includes anyone already in the Discord Activity on the initial card and coalesces rapid Play presses", async () => {
    await leafs.dispose();
    leafs = leafWith({ activity: ACTIVITY, leafRole: ROLE_AT }, { testClock: true });
    discordApi.launchInstance = "i-shared";
    discordApi.instances.set("i-shared", [BEN]);
    await leafs.run(
      Interactions.use((interactions) =>
        Effect.gen(function* () {
          yield* interactions.take(LEAF_FROM_ANNA);
          const posted = discordApi.asked.find((a) => a.method === "POST" && a.path === "/webhooks/77777/e");
          expect(posted?.body).toEqual(playingCard([ANNA, BEN], ICON, {}, T0));

          // Two rapid Play presses within 2 s coalesce into one card edit.
          discordApi.instances.set("i-shared", [ANNA, BEN, CARA]);
          const before = edits().length;
          yield* interactions.take(joinCard("9", "j", CARA));
          yield* interactions.take(joinCard("10", "k", BEN));
          yield* after(2);
          // The 30 s recount's edit comes after every edit before it (one at a time): two in all, not three.
          yield* after(28);
          expect(edits().length - before).toBe(2);
          expect(edits().at(-2)?.body).toEqual(playingCard([ANNA, BEN, CARA], ICON, {}, T0 + 2000));
        }),
      ).pipe(Effect.provide(Interactions.layer)),
    );
  });

  it("keeps the starter named during startup grace, then clears on 404 once grace passes", async () => {
    await leafs.dispose();
    leafs = leafWith({ activity: ACTIVITY, leafRole: ROLE_AT }, { testClock: true });
    discordApi.launchInstance = "i-pending";
    await leafs.run(
      Interactions.use((interactions) =>
        Effect.gen(function* () {
          yield* interactions.take(LEAF_FROM_ANNA);
          yield* after(30);
          expect(edits().at(-1)?.body).toEqual(playingCard([ANNA], ICON, {}, T0 + 30_000));
          // Past the 45 s startup grace, a definitive 404 clears the optimistic starter.
          yield* after(30);
          expect(edits().at(-1)?.body).toEqual(playingCard([], ICON, {}, T0 + 60_000));
        }),
      ).pipe(Effect.provide(Interactions.layer)),
    );
  });

  it("discards a superseded instance's late lookup and serializes overlapping card edits", async () => {
    await leafs.dispose();
    leafs = leafWith({ activity: ACTIVITY, leafRole: ROLE_AT }, { testClock: true });
    discordApi.launchInstance = "i-old";
    discordApi.instances.set("i-old", [ANNA]);
    await leafs.run(
      Interactions.use((interactions) =>
        Effect.gen(function* () {
          yield* interactions.take(LEAF_FROM_ANNA);
          // Hold the 30 s recount lookup for the old instance while Ben starts a fresh instance via Play.
          const heldLookup = Promise.withResolvers<Response>();
          discordApi.instances.set("i-old", () => heldLookup.promise);
          const looked = instanceCalls().length;
          yield* TestClock.adjust("30 seconds");
          yield* seen(() => instanceCalls().length > looked, "the 30 s recount's lookup, held at Discord");
          const editsBeforeSwitch = edits().length;

          discordApi.launchInstance = "i-new";
          yield* interactions.take(joinCard("11", "l", BEN));
          // Release the old instance's lookup: it must not overwrite i-new's starter or set sawLive.
          const made = leafs.sleepsMade();
          heldLookup.resolve(Response.json({ instance_id: "i-old", users: [ANNA] }));
          // Its recount over, the card's counting sleeps till the next at 60 s.
          yield* leafs.asleep(30_000, made);
          expect(edits()).toHaveLength(editsBeforeSwitch);

          // i-new's first 404 is within its fresh startup grace, so Ben remains named.
          yield* after(2);
          expect(edits().at(-1)?.body).toEqual(playingCard([BEN], ICON, {}, T0 + 32_000));

          // Now overlap a held Play PATCH at t = 58 s with the 60 s recount on the same instance.
          yield* after(24, 0);
          discordApi.instances.set("i-new", [BEN, CARA]);
          const heldPatch = Promise.withResolvers<Response>();
          let patchedFirst = false;
          discordApi.onPatch = () => {
            if (!patchedFirst) {
              patchedFirst = true;
              return heldPatch.promise;
            }
            return Response.json({ id: "1" });
          };
          const editsBeforeOverlap = edits().length;
          yield* interactions.take(joinCard("12", "m", CARA));
          yield* after(2);
          // At t = 58 s, the Play refresh PATCH is held in flight with [BEN, CARA].
          discordApi.instances.set("i-new", [BEN]);
          yield* after(2, 0);
          // At t = 60 s, the recount is waiting behind the semaphore until the held Play PATCH finishes.
          expect(edits().length - editsBeforeOverlap).toBe(1);
          heldPatch.resolve(Response.json({ id: "1" }));
          yield* seen(
            () => edits().length - editsBeforeOverlap >= 2,
            "the 60 s recount's edit, once the held one is let go",
          );
          expect(edits().length - editsBeforeOverlap).toBe(2);
          expect(edits().at(-2)?.body).toEqual(playingCard([BEN, CARA], ICON, {}, T0 + 58_000));
          expect(edits().at(-1)?.body).toEqual(playingCard([BEN], ICON, {}, T0 + 60_000));
        }),
      ).pipe(Effect.provide(Interactions.layer)),
    );
  });

  it("falls back cleanly on with_response rejection, stalled bodies, malformed JSON, and interaction-only ids", async () => {
    await leafs.dispose();
    leafs = leafWith({ activity: ACTIVITY, leafRole: ROLE_AT }, { testClock: true });
    await leafs.run(
      Interactions.use((interactions) =>
        Effect.gen(function* () {
          // 1. Discord rejects ?with_response=true with 400, accepts plain type 12 with 204.
          discordApi.callback = (parsed) =>
            parsed.searchParams.get("with_response") === "true"
              ? Response.json({ message: "Invalid query" }, { status: 400 })
              : new Response(null, { status: 204 });
          yield* interactions.take({ ...LEAF_FROM_ANNA, id: "20", token: "t20" });
          expect(answers()).toEqual([
            { method: "POST", path: "/interactions/20/t20/callback", body: { type: 12 } },
            { method: "POST", path: "/interactions/20/t20/callback", body: { type: 12 } },
          ]);
          expect(discordApi.asked.some((a) => a.method === "POST" && a.path === "/webhooks/77777/t20")).toBe(true);

          // 2. Malformed callback JSON still posts the card cleanly.
          discordApi.callback = () => new Response("{not-json", { status: 200 });
          yield* interactions.take({ ...LEAF_FROM_ANNA, id: "21", token: "t21" });
          expect(discordApi.asked.some((a) => a.method === "POST" && a.path === "/webhooks/77777/t21")).toBe(true);

          // 3. Stalled callback JSON body times out within 1 s and still posts the card.
          discordApi.callback = () => stalledJson();
          const beforeCb = leafs.sleepsMade();
          const stalledCb = yield* Effect.forkChild(interactions.take({ ...LEAF_FROM_ANNA, id: "22", token: "t22" }));
          yield* leafs.asleep(1000, beforeCb);
          yield* TestClock.adjust("1 second");
          yield* Fiber.join(stalledCb);
          expect(discordApi.asked.some((a) => a.method === "POST" && a.path === "/webhooks/77777/t22")).toBe(true);

          // 4. Stalled /activity-instances JSON body times out within 2 s and still posts the card.
          discordApi.callback = null;
          discordApi.launchInstance = "i-stalled";
          discordApi.instances.set("i-stalled", () => stalledJson());
          const beforeInst = leafs.sleepsMade();
          const stalledInst = yield* Effect.forkChild(interactions.take({ ...LEAF_FROM_ANNA, id: "23", token: "t23" }));
          yield* leafs.asleep(2000, beforeInst);
          yield* TestClock.adjust("2 seconds");
          yield* Fiber.join(stalledInst);
          expect(discordApi.asked.some((a) => a.method === "POST" && a.path === "/webhooks/77777/t23")).toBe(true);

          // 5. Interaction-only activity_instance_id (without resource) is still read and tracked.
          discordApi.callback = () =>
            Response.json({ interaction: { id: "24", type: 2, activity_instance_id: "i-from-interaction" } });
          discordApi.instances.set("i-from-interaction", [ANNA, BEN]);
          yield* interactions.take({ ...LEAF_FROM_ANNA, id: "24", token: "t24" });
          const posted = discordApi.asked.find((a) => a.method === "POST" && a.path === "/webhooks/77777/t24");
          expect(posted?.body).toEqual(playingCard([ANNA, BEN], ICON, {}, T0 + 3000));
        }),
      ).pipe(Effect.provide(Interactions.layer)),
    );
  });

  it("ignores late Play callbacks for older instances, respects 429 and shared 3 s callback deadline, coalesces lookups, and clears null-instance cards after grace", async () => {
    await leafs.dispose();
    leafs = leafWith({ activity: ACTIVITY, leafRole: ROLE_AT }, { testClock: true });
    await leafs.run(
      Interactions.use((interactions) =>
        Effect.gen(function* () {
          // 1. A card without an instance id switches to neutral copy after startup grace, then attaches on Play.
          discordApi.launchInstance = null;
          yield* interactions.take({ ...LEAF_FROM_ANNA, id: "30", token: "t30" });
          yield* after(30);
          expect(edits().at(-1)?.body).toEqual(playingCard([ANNA], ICON, {}, T0 + 30_000));
          yield* after(30);
          expect(edits().at(-1)?.body).toEqual(playingCard(null, ICON, {}, T0 + 60_000));

          // 2. Late older Play callback must not overwrite a newer Play callback's live instance.
          const oldBody = Promise.withResolvers<void>();
          discordApi.callback = (parsed) => {
            if (parsed.pathname.includes("/31/")) {
              return new Response(
                new ReadableStream({
                  async start(controller) {
                    await oldBody.promise;
                    controller.enqueue(
                      new TextEncoder().encode(
                        JSON.stringify({ resource: { type: 12, activity_instance: { id: "i-ended" } } }),
                      ),
                    );
                    controller.close();
                  },
                }),
                { status: 200, headers: { "content-type": "application/json" } },
              );
            }
            return Response.json({ resource: { type: 12, activity_instance: { id: "i-live" } } });
          };
          discordApi.instances.set("i-live", [BEN, CARA]);
          const olderJoin = yield* Effect.forkChild(interactions.take(joinCard("31", "t31", ANNA)));
          yield* seen(() => answers().some((a) => a.path.startsWith("/interactions/31/")), "the older Play's callback");
          yield* interactions.take(joinCard("32", "t32", BEN));
          oldBody.resolve();
          yield* Fiber.join(olderJoin);
          yield* after(2);
          expect(edits().at(-1)?.body).toEqual(playingCard([BEN, CARA], ICON, {}, T0 + 62_000));

          // 3. Callback 429 sends no plain retry and no type-4 fallback.
          const before429 = answers().length;
          discordApi.callback = () => new Response(null, { status: 429, headers: { "retry-after": "5" } });
          yield* interactions.take({ ...LEAF_FROM_ANNA, id: "33", token: "t33" });
          expect(answers().length - before429).toBe(1);

          // 4. A 400 refusal with a stalled error body still sends type-4 immediately inside the shared 3 s deadline.
          const beforeStall = answers().length;
          let sentType4At: number | null = null;
          discordApi.callback = (_parsed, text) => {
            if (text.includes('"type":4')) {
              sentType4At = answers().length;
              return new Response(null, { status: 204 });
            }
            return new Response(
              new ReadableStream({
                start() {},
              }),
              { status: 400 },
            );
          };
          const beforeRefused = leafs.sleepsMade();
          const refused = yield* Effect.forkChild(interactions.take({ ...LEAF_FROM_ANNA, id: "34", token: "t34" }));
          yield* seen(() => sentType4At !== null, "the type 4 answer");
          expect(sentType4At).not.toBeNull();
          expect(answers().length - beforeStall).toBe(3); // with_response 400 -> plain 400 -> type 4 immediately
          // Then the refusal's stalled body is read for at most a second (`BODY_WITHIN`).
          yield* leafs.asleep(1000, beforeRefused);
          yield* TestClock.adjust("1 second");
          yield* Fiber.join(refused);

          // 5. Two cards tracking the same instance coalesce their /activity-instances lookup.
          discordApi.callback = null;
          discordApi.launchInstance = "i-shared-2";
          discordApi.instances.set("i-shared-2", [ANNA, BEN]);
          const beforeCoalesce = instanceCalls().length;
          yield* interactions.take({ ...LEAF_FROM_ANNA, id: "35", token: "t35" });
          yield* interactions.take({ ...LEAF_FROM_ANNA, id: "36", token: "t36" });
          expect(instanceCalls().length - beforeCoalesce).toBe(1);
        }),
      ).pipe(Effect.provide(Interactions.layer)),
    );
  });

  it("counts again on its card every 30 seconds while Discord lets it be edited, and then stops", async () => {
    await leafs.dispose();
    leafs = leafWith({ activity: ACTIVITY, leafRole: ROLE_AT }, { testClock: true });
    await leafs.run(
      Interactions.use((interactions) =>
        Effect.gen(function* () {
          yield* interactions.take(LEAF_FROM_ANNA);
          clock.now = T0 + 10_000;
          yield* arrive("table");
          yield* after(30);
          expect(edits()).toEqual([
            {
              method: "PATCH",
              path: "/webhooks/77777/e/messages/1",
              body: playingCard(ANNA, ICON, { table: 1 }, T0 + 30_000),
            },
          ]);
          // The 28th count is at 14 minutes; after it, the clock passes the 15 with none.
          for (let k = 0; k < 40; k++) yield* after(30, k < 27 ? 1 : 0);
          expect(edits()).toHaveLength(28);
        }),
      ).pipe(Effect.provide(Interactions.layer)),
    );
  });

  it("tells the player, for their eyes alone, when Discord will not open Leaf where they asked", async () => {
    discordApi.refuseLaunch = true;
    await take({ id: "4", token: "d", type: 2, context: 0, data: { name: "leaf" } });

    expect(answers()).toEqual([
      { method: "POST", path: "/interactions/4/d/callback", body: { type: 12 } },
      {
        method: "POST",
        path: "/interactions/4/d/callback",
        body: { type: 4, data: { content: CANNOT_OPEN, flags: 64, allowed_mentions: { parse: [] } } },
      },
    ]);
  });

  it("opens Leaf's Activity for /leaf and for the Play button", async () => {
    await take(
      { id: "1", token: "a", type: 2, data: { name: "leaf" } },
      { id: "2", token: "b", type: 3, data: { custom_id: "leaf:play" } },
      { id: "3", token: "c", type: 2, data: { name: "launch" } },
    );

    expect(answers()).toEqual([
      { method: "POST", path: "/interactions/1/a/callback", body: { type: 12 } },
      { method: "POST", path: "/interactions/2/b/callback", body: { type: 12 } },
    ]);
  });
});

describe("the Leaf role in the game", () => {
  it("shows a member's switch and turns it off and on from Leaf's own pages", async () => {
    backend.sessions["member-session"] = () => Response.json(sessionOf(MEMBER, "Notedes"));
    const app = leafs.app();
    const cookie = { Cookie: "seq_session=member-session", Origin: "https://leaf.seqwawa.com" };
    try {
      const me = async () =>
        Schema.decodeUnknownSync(Schema.Struct({ leaf_role: Schema.Unknown }))(
          await (await app.request("/v1/game/me", { headers: cookie })).json(),
        ).leaf_role;
      expect(await me()).toBe("on");

      const off = await app.request("/v1/game/me/leaf-role", { method: "DELETE", headers: cookie });
      expect(off.status).toBe(200);
      expect(await off.json()).toEqual({ leaf_role: "off" });
      expect(await me()).toBe("off");
      expect(changes().at(-1)?.method).toBe("DELETE");

      const on = await app.request("/v1/game/me/leaf-role", { method: "PUT", headers: cookie });
      expect(await on.json()).toEqual({ leaf_role: "on" });
      expect(await me()).toBe("on");

      const elsewhere = await app.request("/v1/game/me/leaf-role", {
        method: "PUT",
        headers: { ...cookie, Origin: "https://evil.example" },
      });
      expect(elsewhere.status).toBe(403);
    } finally {
      await app.dispose();
    }
  });
});
