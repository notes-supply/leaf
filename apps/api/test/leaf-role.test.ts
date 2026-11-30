import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { DAY_MS, playerId } from "@sequoia-leaf/core";
import { Effect, Redacted, Schema } from "effect";
import { TestClock } from "effect/testing";

import { Visits } from "../src/activity/visits.ts";
import { CANNOT_OPEN, inLeaf, Interactions, playingCard } from "../src/discord/interactions.ts";
import { BUTTONS, LeafRole, REPLIES } from "../src/discord/roles.ts";
import { Logins } from "../src/players/logins.ts";
import { DiscordId } from "../src/wire.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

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
    /** While set, role changes wait for it, as a slow Discord would. */
    hold: null as PromiseWithResolvers<void> | null,
    asked: [] as Asked[],
  };
  const answer = async (url: string, init: RequestInit): Promise<Response | null> => {
    if (!url.startsWith("https://discord.com/api/v10/")) return null;
    const request = new Request(url, init);
    const path = new URL(url).pathname.slice("/api/v10".length);
    const text = await request.text();
    discord.asked.push({ method: request.method, path, ...(text === "" ? {} : { body: JSON.parse(text) }) });
    if (path.startsWith("/webhooks/")) return Response.json({ id: "1" });
    if (path === "/applications/@me") return Response.json({ id: "1576258873759760577", icon: "abc123" });
    if (path.startsWith("/interactions/"))
      return discord.refuseLaunch && text.includes('"type":12')
        ? Response.json({ message: "Cannot launch here", code: 50035 }, { status: 400 })
        : new Response(null, { status: 204 });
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
/** The card's edits Discord was asked for. */
const edits = () => discordApi.asked.filter((a) => a.method === "PATCH");
/** Moves Leaf's clock on, and waits for the edits that were due to reach Discord. */
const after = (seconds: number) =>
  Effect.gen(function* () {
    yield* TestClock.adjust(`${seconds} seconds`);
    yield* Effect.promise(() => Bun.sleep(20));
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
    await Bun.sleep(20);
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
    await players(ANNA);
    discordApi.hold = Promise.withResolvers<void>();
    const began = Date.now();
    await press(BUTTONS.off, ANNA);
    discordApi.hold.resolve();

    expect(Date.now() - began).toBeLessThan(2500);
    expect(answers()[0]?.body).toMatchObject({ data: { content: REPLIES.later } });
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
          for (let k = 0; k < 40; k++) yield* after(30);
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
