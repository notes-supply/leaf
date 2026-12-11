import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { playerId } from "@sequoia-leaf/core";
import { CRITTERS, newState, type State } from "@sequoia-leaf/critters";
import { xpAt } from "@sequoia-leaf/critters/grow.ts";
import { Effect, Redacted } from "effect";

import type { FightClip, Picture } from "../src/discord/critter-cards.ts";
import { Interactions } from "../src/discord/interactions.ts";
import { DISCORD_DEFAULT } from "../src/discord/tuned.ts";
import { Tuning } from "../src/tuning/tuning.ts";
import { keepStaged } from "./stage-kept.ts";
import { discordLayer, fakeBackend, linkedAccountOf, standInDiscord, steadyDice, testLeaf } from "./support.ts";

const T0 = Date.UTC(2026, 11, 11, 12);
const MINUTE = 60_000;
const ANNA = "200000000000000001";
const STRANGER = "200000000000000009";
const BEN = "200000000000000002";
const BENS = playerId("9b3c51aa-0c1d-4a7e-8f6e-2f0b9a7c1d21");
const MEMBER = playerId("6f21c5aa-b75a-43c9-950c-e5058cb7123e");
const EPHEMERAL = 64;
const V2 = 1 << 15;

let leafs: ReturnType<typeof testLeaf>;
let discord: ReturnType<typeof standInDiscord>;
let pictures: Picture[];
/** The fights the renderer was asked to film, and whether it makes their clips. */
let fights: FightClip[];
const filming = { on: false };
const clock = { now: T0 };

beforeEach(() => {
  const fake = fakeBackend();
  fake.backend.discordAccounts[ANNA] = () => Response.json(linkedAccountOf(MEMBER, "Anna"));
  fake.backend.discordAccounts[BEN] = () => Response.json(linkedAccountOf(BENS, "Ben"));
  fake.backend.members = () => Response.json({ guild_rank: "CAPTAIN", website_admin: false });
  discord = standInDiscord();
  pictures = [];
  fights = [];
  filming.on = false;
  clock.now = T0;
  leafs = testLeaf(
    clock,
    async (url, init) => (await discord.answer(url, init)) ?? fake.fetcher(url, init),
    {
      activity: {
        clientId: "1576258873759760577",
        clientSecret: Redacted.make("secret"),
        botToken: Redacted.make("the-bots-token"),
        origin: "https://1576258873759760577.discordsays.com",
      },
    },
    // Fixed dice: a throw at a rare critter with a clay jar slips on these.
    { dice: steadyDice(20_261_211) },
  );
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
  fight: (f: FightClip) =>
    Effect.sync(() => {
      fights.push(f);
      return filming.on ? new Uint8Array(4096) : null;
    }),
};
const take = (...heard: unknown[]) =>
  leafs.run(
    Interactions.use((interactions) => Effect.forEach(heard, interactions.take)).pipe(
      Effect.provide(discordLayer(renderer)),
    ),
  );
let asked = 0;
const user = (who: string) => ({ user: { id: who, username: who === ANNA ? "anna" : "stranger" } });
const command = (name: string, options: Record<string, unknown> = {}, who = ANNA) => {
  const id = String(++asked);
  return {
    id,
    application_id: "77777",
    token: `token-${id}`,
    type: 2,
    channel_id: "300",
    member: user(who),
    data: { name, options: Object.entries(options).map(([option, value]) => ({ name: option, value })) },
  };
};
const press = (customId: string, o: { who?: string; values?: string[]; alone?: boolean; typed?: string } = {}) => {
  const id = String(++asked);
  return {
    id,
    application_id: "77777",
    token: `token-${id}`,
    type: o.typed === undefined ? 3 : 5,
    channel_id: "300",
    member: user(o.who ?? ANNA),
    message: { id: "900", flags: V2 | (o.alone === true ? EPHEMERAL : 0) },
    data: {
      custom_id: customId,
      ...(o.values === undefined ? {} : { values: o.values }),
      ...(o.typed === undefined
        ? {}
        : { components: [{ type: 1, components: [{ type: 4, custom_id: "name", value: o.typed }] }] }),
    },
  };
};
const mine = (what: string) => `cr:${ANNA}:${what}`;

/** The last answer Leaf gave an interaction, as Discord got it. */
const answers = (): unknown[] => discord.sent.flatMap((s) => (s.path.startsWith("/interactions/") ? [s.body] : []));
const last = (): unknown => answers().at(-1);
const said = () => JSON.stringify(last());
const flags = (): number => {
  const answer = last();
  const data = typeof answer === "object" && answer !== null && "data" in answer ? answer.data : null;
  return typeof data === "object" && data !== null && "flags" in data && typeof data.flags === "number"
    ? data.flags
    : 0;
};
const alone = () => (flags() & EPHEMERAL) !== 0;
const seenAlone = async (asking: unknown) => {
  await take(asking);
  return alone();
};
const refused = (content: string) => ({
  type: 4,
  data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } },
});

const TUMP = { n: 1, species: "tump", moonlit: false, xp: xpAt(3), met: { at: T0, place: "start", by: MEMBER, n: 1 } };
const sighting = (n: number, species: string, place: string, level: number, throws = 0) => ({
  n,
  species,
  moonlit: false,
  level,
  at: T0,
  place,
  throws,
});
/** Anna's critters (or another player's) as a test needs them: started with Tump, the rest as said. */
const stage = (s: Partial<State> = {}, player = MEMBER) =>
  leafs.run(
    keepStaged(
      player,
      "critters",
      CRITTERS.encode({
        ...newState({ now: T0 }),
        hollow: [TUMP],
        party: [1],
        seen: ["tump"],
        caught: ["tump"],
        next: 20,
        ...s,
      }),
      undefined,
      T0,
    ),
  );

describe("starting", () => {
  it("shows a player who has not started the three starters, privately, whatever they asked, and starts them on a press", async () => {
    await take(command("dex"));

    expect(last()).toMatchObject({ type: 4 });
    expect(alone()).toBe(true);
    expect(said()).toContain("Pick your first critter");
    for (const starter of ["tump", "smudge", "hush"]) expect(said()).toContain(mine(`st:${starter}`));
    expect(pictures.at(-1)).toMatchObject({ kind: "row", cols: 3 });

    await take(press(mine("st:smudge"), { alone: true }));
    expect(last()).toMatchObject({ type: 7 });
    expect(said()).toContain("You took Smudge!");

    await take(command("party"));
    expect(said()).toContain("**Smudge** · level 3");
  });
});

describe("/walk", () => {
  it("sends the party, shows the walk under way with what happened, and ends it early with Home", async () => {
    await stage();
    await take(command("walk", { place: "guild-lanes", length: 60 }));
    expect(last()).toMatchObject({ type: 4 });
    expect(alone()).toBe(true);
    expect(said()).toContain("Your party set off for the lanes of Guild Town");
    expect(said()).toContain("Carrying 3 sap.");
    expect(said()).toContain(mine("wh"));

    clock.now = T0 + 35 * MINUTE;
    await take(command("walk"));
    expect(said()).toContain("Your party is walking in the lanes of Guild Town");
    expect(said()).toMatch(/Met \d+ \w+/);

    await take(press(mine("wh"), { alone: true }));
    expect(last()).toMatchObject({ type: 7 });
    expect(said()).toContain("Your party is home from the lanes of Guild Town");
    expect(said()).toContain("You called it home.");
    expect(said()).toContain(mine("wa:guild-lanes:60"));
  });

  it("carries the sap a walk that came home by itself brings back, when the next walk sets off", async () => {
    const home = { at: T0 - 45 * MINUTE, why: "done" as const };
    const walked = {
      n: 15,
      place: "guild-lanes",
      from: T0 - 60 * MINUTE,
      minutes: 15,
      sap: 2,
      seed: 1,
      stretches: [],
      coins: 0,
      home,
      setOff: [],
    };
    await stage({ bag: { clay: 10, glass: 0, amber: 0, sap: 1, honey: 0 }, walk: walked });
    await take(command("walk", { place: "guild-lanes", length: 60 }));
    expect(said()).toContain("The last walk brought home 0 Coins.");
    expect(said()).toContain("Carrying 3 sap.");
  });

  it("welcomes a walk that came home by itself when it is looked at", async () => {
    await stage();
    await take(command("walk", { place: "guild-lanes", length: 15 }));
    clock.now = T0 + 20 * MINUTE;
    await take(command("walk"));
    expect(said()).toContain("Your party is home from the lanes of Guild Town");
    expect(said()).toContain("The walk is over.");
  });
});

describe("/catch", () => {
  const waiting = { bag: { clay: 10, glass: 0, amber: 2, sap: 3, honey: 0 } };

  it("shows the sightings in public, with the chance before the throw", async () => {
    await stage({ ...waiting, sightings: [sighting(5, "coo", "guild-lanes", 3)] });
    await take(command("catch"));

    expect(last()).toMatchObject({ type: 4 });
    expect(alone()).toBe(false);
    expect(said()).toContain("Chance: **70%** with a clay jar.");
    expect(said()).toContain("Clay · 10");
    expect(said()).toContain("Amber · 2");
    expect(pictures.at(-1)).toMatchObject({ kind: "row", picked: 0 });
  });

  it("goes back to a clay jar and no honey when the card moves to another sighting, and to no jar with no clay", async () => {
    await stage({
      bag: { clay: 1, glass: 0, amber: 2, sap: 0, honey: 1 },
      sightings: [
        sighting(5, "coo", "guild-lanes", 3),
        sighting(6, "coo", "guild-lanes", 4),
        sighting(7, "coo", "guild-lanes", 5),
      ],
    });
    await take(press(mine("ct:5:amber:1")));
    expect(said()).toContain("caught Coo!");
    expect(said()).toContain("Chance: **70%** with a clay jar.");
    expect(said()).toContain(mine("ct:6:clay:0"));
    expect(said()).not.toContain(mine("ct:6:amber"));

    // The last clay jar thrown, caught or not: nothing is picked, and Throw waits for a jar.
    await take(press(mine("ct:6:clay:0")));
    expect(said()).toContain("Pick a jar to see the chance.");
    expect(said()).toMatch(/"label":"Throw","custom_id":"cr:\d+:ct:\d+:none:0","disabled":true/);
  });

  it("catches with a jar sure to hold, and says it is new in the dex", async () => {
    await stage({ ...waiting, sightings: [sighting(5, "coo", "guild-lanes", 3)] });
    await take(press(mine("ct:5:amber:0")));

    expect(last()).toMatchObject({ type: 7 });
    expect(said()).toContain(`<@${ANNA}> caught Coo!`);
    expect(said()).toContain("Level 3. New in the dex.");
    expect(said()).toContain("Nothing else waits.");
    expect(pictures.at(-1)).toMatchObject({ kind: "one", mark: "NEW", title: "Coo" });
  });

  it("slips on the fixed dice, with the throws left and the same buttons", async () => {
    await stage({ ...waiting, sightings: [sighting(6, "lorn", "birchley-deepwood", 30)] });
    await take(press(mine("ct:6:clay:0")));
    expect(said()).toContain("Lorn slipped out of");
    expect(said()).toContain("2 throws left at it.");
    expect(said()).toContain(mine("ct:6:clay:0"));
  });

  it("lets a sighting go when its last throw slips", async () => {
    await stage({ ...waiting, sightings: [sighting(6, "lorn", "birchley-deepwood", 30, 2)] });
    await take(press(mine("ct:6:clay:0")));
    expect(said()).toContain("Lorn got away from");
    expect(said()).toContain("Nothing else waits.");
  });

  it("shows the bag privately as a new message, and buys with Coins", async () => {
    await stage(waiting);
    await take(press(mine("bg")));
    expect(last()).toMatchObject({ type: 4 });
    expect(alone()).toBe(true);
    expect(said()).toContain("Glass jars: 0 · 150 Coins each");
    expect(said()).not.toContain("Leaf");
  });
});

describe("a card's buttons", () => {
  it("are its player's alone: anyone else is told so privately, and nothing is done", async () => {
    await stage();
    await take(command("walk", { place: "guild-lanes", length: 60 }));
    await take(press(mine("wh"), { who: STRANGER }));

    expect(last()).toEqual(refused("These buttons are someone else's. Start your own with `/walk`."));
    await take(command("walk"));
    expect(said()).toContain("Your party is walking in");
  });

  it("tells each refusal to the player alone, in the game's words", async () => {
    await stage({
      bag: { clay: 1, glass: 0, amber: 0, sap: 0, honey: 0 },
      sightings: [sighting(5, "coo", "guild-lanes", 3)],
    });
    const refusals: [unknown, string][] = [
      [press(mine("ct:5:glass:0")), "You have no jar of that kind."],
      [press(mine("ct:5:clay:1")), "You have no honey."],
      [press(mine("ct:99:clay:0")), "That critter is not waiting any more."],
      [press(mine("by:amber:5"), { alone: true }), "You do not have enough Coins."],
      [press(mine("st:tump"), { alone: true }), "You have your first critter already."],
      [press(mine("nn:1"), { typed: "A name far too long for any critter" }), "That name is too long."],
    ];
    await take(...refusals.map(([asking]) => asking));
    expect(answers().slice(-refusals.length)).toEqual(refusals.map(([, words]) => refused(words)));
    await take(command("walk", { place: "guild-lanes" }), press(mine("pt"), { values: ["1"], alone: true }));
    expect(last()).toEqual(refused("Your party is out on a walk."));
  });
});

describe("who sees an answer", () => {
  it("is the player alone for /walk and /party, everyone for /catch, /critter and /dex, unless they say", async () => {
    await stage();
    expect(await seenAlone(command("walk"))).toBe(true);
    expect(await seenAlone(command("party"))).toBe(true);
    expect(await seenAlone(command("critter"))).toBe(false);
    expect(await seenAlone(command("dex"))).toBe(false);
    expect(await seenAlone(command("party", { private: false }))).toBe(false);
    expect(await seenAlone(command("dex", { private: true }))).toBe(true);
    expect(flags() & V2).toBe(V2);
  });

  it("never shows a nickname where others can see it, nor in any picture", async () => {
    await stage();
    await take(press(mine("nn:1"), { typed: "Bobby" }));
    expect(alone()).toBe(true);
    expect(said()).toContain("is called **Bobby** now");

    await take(command("critter"));
    expect(said()).not.toContain("Bobby");
    await take(command("party", { private: false }));
    expect(said()).not.toContain("Bobby");
    await take(command("critter", { private: true }));
    expect(said()).toContain("Bobby");
    await take(command("party"));
    expect(said()).toContain("Bobby");
    expect(JSON.stringify(pictures)).not.toContain("Bobby");
  });
});

describe("/party", () => {
  it("reaches every critter of a big hollow: the kind first, then newest first, 25 to a page", async () => {
    const coos = Array.from({ length: 30 }, (_, k) => ({
      n: k + 2,
      species: "coo",
      moonlit: k === 0,
      xp: xpAt(3),
      met: { at: T0, place: "guild-lanes", by: MEMBER, n: k + 2 },
    }));
    await stage({ hollow: [TUMP, ...coos], seen: ["tump", "coo"], caught: ["tump", "coo"], next: 40 });
    await take(command("party"));
    expect(said()).toContain('"label":"Tump · 1"');
    expect(said()).toContain('"label":"Coo · 30 · 1 moonlit"');

    await take(press(mine("pk"), { values: ["coo"], alone: true }));
    expect(said()).toContain("Critters for your party: page 1 of 2");
    expect(said()).toContain('"value":"31"');
    expect(said()).not.toContain('"value":"2"');

    await take(press(mine("pp:coo:1"), { alone: true }));
    expect(said()).toContain('{"label":"Coo · level 3 · moonlit · #2","value":"2","default":false}');

    // The oldest Coo, past the first 25, joins Tump.
    await take(press(mine("pt:coo:1"), { values: ["2"], alone: true }));
    expect(said()).toContain("Your party is set.");
    expect(said()).toContain("1. **Tump** · level 3");
    expect(said()).toContain("2. **Coo** · level 3");
    expect(said()).toContain('"value":"2","default":true');
  });
});

describe("/critter", () => {
  it("offers the hollow's critters as they are typed", async () => {
    await stage();
    await take({
      ...command("critter"),
      type: 4,
      data: { name: "critter", options: [{ name: "which", value: "tu", focused: true }] },
    });
    expect(last()).toEqual({ type: 8, data: { choices: [{ name: "Tump · level 3 · #1", value: "1" }] } });
  });

  it("shows one critter: level, what the next needs, and where it was met", async () => {
    await stage();
    await take(command("critter", { which: "1" }));
    expect(said()).toContain("### Tump");
    expect(said()).toContain("xp to level 4.");
    expect(said()).toContain("Becomes Hummock at level 14.");
    expect(said()).toContain("Taken as a first critter");
    expect(said()).toContain(mine("nm:1"));
  });
});

describe("the limit", () => {
  it("tells a player past their asks a minute to slow down, and does nothing more", async () => {
    await leafs.run(
      Tuning.use((tuning) => tuning.put("discord", { ...DISCORD_DEFAULT, critters_per_minute: 2 }, MEMBER)).pipe(
        Effect.orDie,
      ),
    );
    await stage();
    await take(command("dex"), command("dex"), command("walk", { place: "guild-lanes" }));
    expect(last()).toEqual(refused("Slow down a little."));
    await take(command("walk"));
    expect(said()).not.toContain("walking in");
  });
});

describe("matches", () => {
  const grown = (n: number, species: string, level: number) => ({
    n,
    species,
    moonlit: false,
    xp: xpAt(level),
    met: { at: T0, place: "birchley-copse", by: MEMBER, n },
  });
  const three = { hollow: [grown(1, "tump", 40), grown(2, "coo", 6), grown(3, "bandit", 12)], party: [1, 2, 3] };
  /** Ben's party of three, kept for others to meet: any command he makes keeps it. */
  const bensKept = async () => {
    await stage({ ...three, hollow: three.hollow.map((c) => ({ ...c, met: { ...c.met, by: BENS } })) }, BENS);
    await take(press(`cr:${BEN}:pt`, { who: BEN, values: ["1", "2", "3"], alone: true }));
  };

  it("fights a party of the player's size, says it was level, the rating and the xp, in public, with Match again", async () => {
    await bensKept();
    await stage(three);
    await take(command("match"));

    expect(last()).toMatchObject({ type: 4 });
    expect(alone()).toBe(false);
    expect(said()).toMatch(/<@\d+> (won against|lost to|drew with) .*'s party!/);
    expect(said()).toContain("Fought level: every critter on both sides at level 30, whatever its own.");
    expect(said()).toMatch(/Rating 1,000 → \*\*[\d,]+\*\* \([+-]\d+\)\./);
    expect(said()).toContain("xp to each of your party. 9 of 10 matches today still pay xp.");
    expect(said()).toContain(mine("mt"));
    const fought = pictures.at(-1);
    expect(fought).toMatchObject({ kind: "versus", line: "VS · all at level 30" });
    expect(fought?.kind === "versus" ? fought.sides.map((side) => side.panels.length) : []).toEqual([3, 3]);

    await take(command("party"));
    expect(said()).toMatch(/\*\*Rating [\d,]+\*\* · won \d · lost \d · drawn \d\. 9 of 10 matches today still pay xp/);
  });

  it("answers a match with its clip, who won and the rating under a spoiler and the card in the game's colour", async () => {
    filming.on = true;
    await bensKept();
    await stage(three);
    await take(command("match"));

    const sent = discord.sent.at(-1);
    expect(sent?.file).toMatchObject({ name: "critters.mp4", type: "video/mp4", size: 4096 });
    expect(said()).toContain("attachment://critters.mp4");
    expect(said()).toMatch(/### <@\d+>'s party against \w+'s party\\n/);
    expect(said()).toMatch(
      /\|\|<@\d+> (won against|lost to|drew with) \w+'s party! Rating 1,000 → \*\*[\d,]+\*\* \([+-]\d+\)\./,
    );
    expect(said()).toContain("xp to each of your party.||\\n9 of 10 matches today still pay xp.");
    expect(said()).toContain(mine("mt"));
    expect(said()).toContain('"accent_color":6465112');
    expect(pictures.filter((p) => p.kind === "versus")).toEqual([]);
    const [fight] = fights;
    expect(fight?.names).toEqual(["anna", "Someone"]);
    expect(fight?.match.ours.map((c) => c.species)).toEqual(["tump", "coo", "bandit"]);
    expect(fight?.match.level).toBe(30);
    expect(Number.isInteger(fight?.match.seed)).toBe(true);
  });

  it("answers with the match's picture when a channel has had its clips for the minute", async () => {
    filming.on = true;
    await leafs.run(
      Tuning.use((tuning) => tuning.put("discord", { ...DISCORD_DEFAULT, videos_per_minute: 0 }, MEMBER)).pipe(
        Effect.orDie,
      ),
    );
    await bensKept();
    await stage(three);
    await take(command("match"));

    expect(fights).toEqual([]);
    expect(discord.sent.at(-1)?.file).toMatchObject({ name: "critters.png" });
    expect(said()).toMatch(/### <@\d+> (won against|lost to|drew with) \w+'s party!/);
    expect(pictures.at(-1)).toMatchObject({ kind: "versus" });
  });

  it("spars with a named player's party for nothing, and says plainly to the asker alone when there is none to fight", async () => {
    await stage(three);
    await take(command("spar", { who: STRANGER }));
    expect(last()).toEqual(refused("They have never played Critters."));

    await take(command("spar", { who: BEN }));
    expect(last()).toEqual(refused("They have no party of 3 to meet."));
  });

  it("spars with the party a player keeps, with no rating and no xp, and Spar again", async () => {
    await bensKept();
    await stage(three);
    await take(command("spar", { who: BEN }));
    expect(said()).toContain("A friendly fight: no rating and no xp.");
    expect(said()).toContain(mine(`sp:${BENS}`));
    expect(said()).not.toContain("Rating");
  });

  it("refuses a match to a party under three, to the player alone", async () => {
    await stage();
    await take(command("match"));
    expect(last()).toEqual(refused("A match takes a party of 3 critters or more."));
  });

  it("refuses a match when nobody else keeps a party of its size, to the player alone", async () => {
    await stage(three);
    await take(command("match"));
    expect(last()).toEqual(refused("Nobody else of your party's strength has a party to meet right now."));
  });
});
