import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import { CRITTERS, newState, type State } from "@sequoia-leaf/critters";
import { xpAt } from "@sequoia-leaf/critters/grow.ts";
import { Effect, Redacted } from "effect";

import type { Picture } from "../src/discord/critter-cards.ts";
import { Interactions } from "../src/discord/interactions.ts";
import { tradesCard } from "../src/discord/trade-cards.ts";
import { TRADE_DEFAULT } from "../src/trade/data.ts";
import type { OfferShown, TradesShown } from "../src/trade/wire.ts";
import { Tuning } from "../src/tuning/tuning.ts";
import { keepStaged } from "./stage-kept.ts";
import { discordLayer, fakeBackend, linkedAccountOf, standInDiscord, testLeaf } from "./support.ts";

const T0 = Date.UTC(2026, 11, 11, 12);
const ANNA = "200000000000000001";
const BEN = "200000000000000002";
const STRANGER = "200000000000000009";
const ANNAS = playerId("6f21c5aa-b75a-43c9-950c-e5058cb7123e");
const BENS = playerId("9b3c51aa-0c1d-4a7e-8f6e-2f0b9a7c1d21");
const EPHEMERAL = 64;
/** What a member of the server who may see the channel has in `permissions`: VIEW_CHANNEL and more. */
const SEES = String((1 << 10) | (1 << 11));

let leafs: ReturnType<typeof testLeaf>;
let discord: ReturnType<typeof standInDiscord>;
let pictures: Picture[];
const clock = { now: T0 };

beforeEach(() => {
  const fake = fakeBackend();
  fake.backend.discordAccounts[ANNA] = () => Response.json(linkedAccountOf(ANNAS, "Anna"));
  fake.backend.discordAccounts[BEN] = () => Response.json(linkedAccountOf(BENS, "Ben"));
  discord = standInDiscord();
  pictures = [];
  clock.now = T0;
  leafs = testLeaf(clock, async (url, init) => (await discord.answer(url, init)) ?? fake.fetcher(url, init), {
    activity: {
      clientId: "1576258873759760577",
      clientSecret: Redacted.make("secret"),
      botToken: Redacted.make("the-bots-token"),
      origin: "https://1576258873759760577.discordsays.com",
    },
  });
});
afterEach(async () => {
  await leafs.dispose();
});

const renderer = {
  make: () => Effect.succeed(null),
  picture: (p: Picture) =>
    Effect.sync(() => {
      pictures.push(p);
      return new Uint8Array(64);
    }),
  rateCard: () => Effect.succeed(null),
  fight: () => Effect.succeed(null),
};
const take = (...heard: unknown[]) =>
  leafs.run(
    Interactions.use((interactions) => Effect.forEach(heard, interactions.take)).pipe(
      Effect.provide(discordLayer(renderer)),
    ),
  );
const opened = () =>
  leafs.run(Tuning.use((tuning) => tuning.put("trade", { ...TRADE_DEFAULT, open: true }, ANNAS)).pipe(Effect.orDie));

let asked = 0;
const user = (who: string) => ({ user: { id: who, username: who === ANNA ? "anna" : who === BEN ? "ben" : "x" } });
/** `/trade with:` in a server channel; `sees`: whether Discord says the one named may see it. */
const trade = (withWhom: string, sees = true, who = ANNA) => {
  const id = String(++asked);
  return {
    id,
    application_id: "77777",
    token: `token-${id}`,
    type: 2,
    channel_id: "300",
    guild_id: "500",
    member: user(who),
    data: {
      name: "trade",
      options: [{ name: "with", value: withWhom }],
      resolved: {
        users: { [withWhom]: { id: withWhom, username: "ben", global_name: "Ben" } },
        members: sees ? { [withWhom]: { permissions: SEES } } : {},
      },
    },
  };
};
const trades = (who = ANNA) => {
  const id = String(++asked);
  return {
    id,
    application_id: "77777",
    token: `token-${id}`,
    type: 2,
    channel_id: "300",
    member: user(who),
    data: { name: "trades" },
  };
};
const press = (customId: string, o: { who?: string; values?: string[] } = {}) => {
  const id = String(++asked);
  return {
    id,
    application_id: "77777",
    token: `token-${id}`,
    type: 3,
    channel_id: "300",
    member: user(o.who ?? ANNA),
    message: { id: "900", flags: (1 << 15) | EPHEMERAL },
    data: { custom_id: customId, ...(o.values === undefined ? {} : { values: o.values }) },
  };
};

const answers = (): unknown[] => discord.sent.flatMap((s) => (s.path.startsWith("/interactions/") ? [s.body] : []));
const last = (): unknown => answers().at(-1);
const said = () => JSON.stringify(last());
const flags = (body: unknown): number => {
  const data = typeof body === "object" && body !== null && "data" in body ? body.data : null;
  return typeof data === "object" && data !== null && "flags" in data && typeof data.flags === "number"
    ? data.flags
    : 0;
};
const told = (content: string) => ({ type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } });
/** Messages Leaf posted after an answer (follow-ups): their bodies as Discord got them. */
const followUps = () => discord.sent.filter((s) => s.method === "POST" && s.path.startsWith("/webhooks/"));

const critter = (n: number, species: string, level: number, by: PlayerId) => ({
  n,
  species,
  moonlit: false,
  xp: xpAt(level),
  met: { at: T0, place: "birchley-copse", by, n },
});
const stage = (player: PlayerId, s: Partial<State>) =>
  leafs.run(
    keepStaged(
      player,
      "critters",
      CRITTERS.encode({ ...newState({ now: T0 }), seen: ["tump"], caught: ["tump"], next: 20, ...s }),
      undefined,
      T0,
    ),
  );
const both = async () => {
  await stage(ANNAS, {
    hollow: [critter(1, "tump", 5, ANNAS), critter(2, "coo", 4, ANNAS)],
    party: [1],
    bag: { clay: 10, glass: 3, amber: 0, sap: 0, honey: 0 },
  });
  await stage(BENS, {
    hollow: [critter(1, "lorn", 30, BENS), critter(2, "dip", 12, BENS)],
    party: [1],
    bag: { clay: 10, glass: 0, amber: 2, sap: 0, honey: 0 },
  });
};
/** Anna offers Ben her Coo and 2 glass jars for his Dip: the offer's number. */
const offered = async (sees = true) => {
  // An offer being built is held by the running app: one `take` is one app's life.
  const begun = trade(BEN, sees);
  const draft = begun.id;
  await take(
    begun,
    press(`td:${ANNA}:gc:${draft}`, { values: ["2"] }),
    press(`td:${ANNA}:gi:${draft}`, { values: ["glass:2"] }),
    press(`td:${ANNA}:tc:${draft}`, { values: ["2"] }),
    press(`td:${ANNA}:go:${draft}`),
  );
  const id = /td:\d+:w:(\d+)/.exec(said())?.[1];
  if (id === undefined) throw new Error(`No offer sent: ${said()}`);
  return id;
};

describe("/trade", () => {
  it("answers that trading is not open while it is shut, and still lists a player's trades", async () => {
    await both();
    await take(trade(BEN));
    expect(last()).toEqual(told("Trading is not open yet."));

    await take(trades());
    expect(said()).toContain("### Your trades");
    expect(said()).toContain("Trading is not open yet.");
  });

  it("builds an offer on a private card from both sides' holdings, and sends it", async () => {
    await opened();
    await both();
    const begun = trade(BEN);
    await take(begun);
    expect(last()).toMatchObject({ type: 4 });
    expect(flags(last()) & EPHEMERAL).toBe(EPHEMERAL);
    expect(said()).toContain(`### A trade with <@${BEN}>`);
    // The kind first: every kind each side holds, with how many.
    expect(said()).toContain(`td:${ANNA}:tk:${begun.id}`);
    expect(said()).toContain('"label":"Dip · 1"');

    const again = trade(BEN);
    await take(again, press(`td:${ANNA}:gc:${again.id}`, { values: ["2"] }));
    expect(last()).toMatchObject({ type: 7 });
    expect(said()).toContain("**You give:** Coo (level 4)");

    const id = await offered();
    expect(said()).toContain(`Offer sent to <@${BEN}>`);
    expect(said()).toContain("**You give:** Coo (level 4) and 2 glass jars");
    expect(said()).toContain("**You take:** Dip (level 12)");
    // When it ends, in each reader's own time and as how long is left: Discord's own timestamps.
    expect(said()).toMatch(/It waits until <t:(\d+):f> \(<t:\1:R>\)\./);
    expect(id).toMatch(/^\d+$/);
  });

  it("tells the taker in the channel, with nothing of the offer, only when they can see it", async () => {
    await opened();
    await both();
    const id = await offered(true);
    const [line] = followUps();
    const text = JSON.stringify(line?.body);
    expect(text).toContain(`<@${ANNA}> offers <@${BEN}> a trade.`);
    expect(text).toContain(`td:${BEN}:v:${id}`);
    expect(text).not.toContain("Coo");
    expect(flags({ data: line?.body }) & EPHEMERAL).toBe(0);
    // Both named, nobody notified: offers made and withdrawn again and again ping nobody.
    expect(line?.body).toMatchObject({ allowed_mentions: { parse: [] } });
    expect(text).not.toContain('"users"');
    expect(text).not.toContain('"roles"');

    await offered(false);
    expect(followUps()).toHaveLength(1);
  });

  it("lets the taker alone view it, accept it, and show the trade in the channel", async () => {
    await opened();
    await both();
    const id = await offered();

    await take(press(`td:${BEN}:v:${id}`, { who: ANNA }));
    expect(last()).toEqual(told("These buttons are someone else's. Start your own with `/walk`."));

    await take(press(`td:${BEN}:v:${id}`, { who: BEN }));
    expect(last()).toMatchObject({ type: 4 });
    expect(flags(last()) & EPHEMERAL).toBe(EPHEMERAL);
    expect(said()).toContain("offers you a trade");
    expect(said()).toContain(`td:${BEN}:a:${id}`);
    expect(pictures.at(-1)).toMatchObject({ kind: "sides" });

    await take(press(`td:${BEN}:a:${id}`, { who: BEN }));
    expect(said()).toContain("### Traded with");
    expect(said()).toContain("**You got:** Coo (level 4) and 2 glass jars");

    await take(press(`td:${BEN}:s:${id}`, { who: BEN }));
    expect(last()).toMatchObject({ type: 4 });
    expect(flags(last()) & EPHEMERAL).toBe(0);
    expect(said()).toContain("traded");

    await take(trades(BEN));
    expect(said()).toContain(`#${id} with`);
  });

  it("declines and withdraws, and says each refusal in the trade server's own words", async () => {
    await opened();
    await both();
    const declined = await offered();
    await take(press(`td:${BEN}:d:${declined}`, { who: BEN }));
    expect(said()).toContain("It was declined.");
    await take(press(`td:${BEN}:a:${declined}`, { who: BEN }));
    expect(last()).toEqual(told("That offer was declined."));

    const withdrawn = await offered();
    await take(trades());
    expect(said()).toContain(`td:${ANNA}:w:${withdrawn}`);
    await take(press(`td:${ANNA}:w:${withdrawn}`));
    expect(said()).toContain("It was withdrawn.");

    const begun = trade(BEN);
    await take(begun, press(`td:${ANNA}:gc:${begun.id}`, { values: ["1", "2"] }), press(`td:${ANNA}:go:${begun.id}`));
    expect(last()).toEqual(told("You would have no critter left."));

    await take(trade(STRANGER));
    expect(last()).toEqual(told("They have never played Critters."));
    await take(trade(ANNA));
    expect(last()).toEqual(told("You cannot trade with yourself."));
  });
});

describe("a big hollow", () => {
  it("reaches every critter on both sides: the kind first, then newest first, 25 to a page", async () => {
    await opened();
    const coos = Array.from({ length: 30 }, (_, k) => critter(k + 1, "coo", 3, ANNAS));
    await stage(ANNAS, {
      hollow: [...coos, { ...critter(31, "dip", 12, ANNAS), moonlit: true }],
      party: [1],
      bag: { clay: 10, glass: 0, amber: 0, sap: 0, honey: 0 },
    });
    await stage(BENS, {
      hollow: Array.from({ length: 27 }, (_, k) => critter(k + 1, "bob", 5, BENS)),
      party: [1],
      bag: { clay: 10, glass: 0, amber: 0, sap: 0, honey: 0 },
    });
    const begun = trade(BEN);
    const d = begun.id;
    // An offer being built lives as long as the app: one `take`.
    await take(
      begun,
      press(`td:${ANNA}:gk:${d}`, { values: ["coo"] }),
      press(`td:${ANNA}:gp:${d}:1`),
      press(`td:${ANNA}:gc:${d}`, { values: ["2"] }),
      press(`td:${ANNA}:gp:${d}:0`),
      press(`td:${ANNA}:gc:${d}`, { values: ["30"] }),
      press(`td:${ANNA}:tk:${d}`, { values: ["bob"] }),
      press(`td:${ANNA}:tp:${d}:1`),
      press(`td:${ANNA}:tc:${d}`, { values: ["1"] }),
      press(`td:${ANNA}:go:${d}`),
    );
    const said = answers()
      .slice(-10)
      .map((a) => JSON.stringify(a));
    const [kinds, first, second, pickedOld, back, pickedNew, theirs, older, took, sent] = said;
    expect(kinds).toContain('"label":"Coo · 30"');
    expect(kinds).toContain('"label":"Dip · 1 · 1 moonlit"');
    expect(kinds).not.toContain(`td:${ANNA}:gc:`);
    expect(first).toContain('{"label":"Coo · level 3 · #30","value":"30","default":false}');
    expect(first).not.toContain('"value":"5"');
    expect(first).toContain("Critters you give: page 1 of 2");
    expect(second).toContain('"value":"5"');
    expect(pickedOld).toContain('{"label":"Coo · level 3 · #2","value":"2","default":true}');
    expect(back).toContain('"value":"30","default":false');
    expect(pickedNew).toContain('"value":"30","default":true');
    expect(pickedNew).toContain("**You give:** Coo (level 3) and Coo (level 3)");
    expect(theirs).toContain('"label":"Bob · 27"');
    expect(older).toContain('{"label":"Bob · level 5 · #1","value":"1","default":false}');
    expect(took).toContain("**You take:** Bob (level 5)");
    expect(sent).toContain(`Offer sent to <@${BEN}>`);
  });
});

describe("/trades", () => {
  it("stays under Discord's 4,000 characters in the worst case the tuning allows: 10 offers each way, 6 things a side", () => {
    const name = "W".repeat(32);
    const who = (id: string) => ({ id, name });
    const side = [
      {
        kind: "critter" as const,
        n: 1,
        critter: { species: "lorn", form: "Lorn", level: 40, moonlit: true, caught: { by: "x", n: 1 } },
      },
      {
        kind: "critter" as const,
        n: 2,
        critter: { species: "coo", form: "Coo", level: 40, moonlit: true, caught: { by: "x", n: 2 } },
      },
      ...(["glass", "amber", "sap", "honey"] as const).map((item) => ({ kind: "item" as const, item, count: 999 })),
    ];
    const offer = (id: number): typeof OfferShown.Type => ({
      id,
      maker: who(ANNAS),
      taker: who(BENS),
      gives: side,
      takes: side,
      made_at: new Date(T0).toISOString(),
      until: new Date(T0 + 48 * 3_600_000).toISOString(),
      status: "waiting",
      ended_at: null,
      void: null,
    });
    const all: typeof TradesShown.Type = {
      open: true,
      limits: { waiting: 10, things: 6, daily: 10, hours: 48 },
      today: 10,
      waiting_in: Array.from({ length: 10 }, (_, k) => offer(9_999_900 + k)),
      waiting_out: Array.from({ length: 10 }, (_, k) => offer(9_999_950 + k)),
      ended: [],
      trades: Array.from({ length: 100 }, (_, k) => ({
        offer: 9_999_000 + k,
        at: new Date(T0).toISOString(),
        maker: who(ANNAS),
        taker: who(BENS),
        moved: [],
      })),
    };
    const card = tradesCard(ANNA, ANNAS, all);
    /** Every piece of text a message holds: its words, and its buttons' and options' labels. */
    const length = (v: unknown): number => {
      if (Array.isArray(v)) return v.reduce<number>((sum, x) => sum + length(x), 0);
      if (typeof v !== "object" || v === null) return 0;
      return Object.entries(v).reduce<number>(
        (sum, [key, x]) =>
          sum + (typeof x === "string" && (key === "content" || key === "label") ? x.length : length(x)),
        0,
      );
    };
    expect(length(card.parts)).toBeLessThanOrEqual(4000);
    expect(JSON.stringify(card.parts)).toContain("2 critters (2 moonlit) and 3996 items");
    expect(JSON.stringify(card.parts).match(/View #/g)).toHaveLength(10);
    expect(JSON.stringify(card.parts).match(/Withdraw #/g)).toHaveLength(10);
  });
});
