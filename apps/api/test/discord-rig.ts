// bun apps/api/test/discord-rig.ts <out dir> [kept dir] [--critters | --rates]
// Plays Discord's part for `/pull`, without Discord: each interaction is handed to Leaf's own Interactions as the
// gateway hands it (`discord/presence.ts`), the real renderer makes the videos, and what Leaf sends Discord (each
// answer, and each edit with its file) is written to <out dir>. Three rolls by one linked member: a free pull, a
// pull with Leaf, and a 10-pull on the 80th pull since a top prize, so its first is one.
// With --critters it plays every card of Critters instead (`critters-rig.ts`), and writes them as Discord shows
// them, at a desktop's width and a phone's, to <out dir>/sheet.html.
// With --rates it starts Leaf's rate card four times against a webhook of this stand-in: with no renderer (the card
// in words, which is also what Leaf posted before it had pictures), with the real one, with nothing changed, and with
// a rate changed. The sheet shows each message under the face the webhook had when it was posted.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { DEFAULT_RULES, leaf, playerId, RULE_CHANGES } from "@sequoia-leaf/core";
import { CRITTERS, newState } from "@sequoia-leaf/critters";
import { xpAt } from "@sequoia-leaf/critters/grow.ts";
import { Effect, Layer, Redacted } from "effect";

import { announce } from "../src/announce/publish.ts";
import { altsOf, rateBoard } from "../src/announce/rate-board.ts";
import { ratesOf } from "../src/announce/rates.ts";
import { Identities } from "../src/auth/session.ts";
import { DiscordCritters } from "../src/discord/critters.ts";
import { Interactions } from "../src/discord/interactions.ts";
import { DiscordPulls } from "../src/discord/pulls.ts";
import { DiscordTrades } from "../src/discord/trades.ts";
import { DISCORD_DEFAULT } from "../src/discord/tuned.ts";
import { Renderer } from "../src/discord/videos.ts";
import { PlayerNames } from "../src/game/names.ts";
import { rateCardUpdate } from "../src/jobs.ts";
import { TRADE_DEFAULT } from "../src/trade/data.ts";
import { Tuning } from "../src/tuning/tuning.ts";
import { sheetOf, type Shown } from "./discord-sheet.ts";
import { keepStaged } from "./stage-kept.ts";
import { stagePulls } from "./stage-pulls.ts";
import { fakeBackend, linkedAccountOf, testConfig, testLeaf } from "./support.ts";

const critters = process.argv.includes("--critters");
const rates = process.argv.includes("--rates");
const [out = "", kept = join(out, "kept")] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (out === "") {
  console.error("bun apps/api/test/discord-rig.ts <out dir> [kept dir]");
  process.exit(2);
}
mkdirSync(out, { recursive: true });

const ANNA = "200000000000000001";
const MEMBER = playerId("6f21c5aa-b75a-43c9-950c-e5058cb7123e");
const clock = { now: Date.now() };
let sent = 0;
/** What Leaf sent Discord, in order: the body, and the file beside it (or each file, by its name). */
const shown: Shown[] = [];
/** The rate card's webhook: the messages it has up, and the face it would post one under now. */
const WEBHOOK = "https://discord.com/api/webhooks/900/rig-token";
const hook = { up: new Set<string>(), avatar: null as string | null };

const discord = async (url: string, init: RequestInit): Promise<Response | null> => {
  if (!url.startsWith("https://discord.com/api/v10/")) return null;
  const request = new Request(url, init);
  const path = new URL(url).pathname.slice("/api/v10".length);
  const n = ++sent;
  // A webhook's own message: one that is gone answers 404, and a new one is posted under the webhook's face then.
  const message = /^\/webhooks\/900\/rig-token\/messages\/(\d+)$/.exec(path)?.[1];
  if (message !== undefined && !hook.up.has(message)) {
    console.log(`${request.method} ${path}: 404, no such message`);
    return Response.json({ message: "Unknown Message" }, { status: 404 });
  }
  const by = { method: request.method, avatar: hook.avatar };
  if ((request.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("files[0]");
    const payload = form.get("payload_json");
    writeFileSync(join(out, `${n}-${request.method}.json`), typeof payload === "string" ? payload : "");
    const sentFiles = [...form.values()].filter((value) => value instanceof File);
    const files = Object.fromEntries(sentFiles.map((each) => [each.name, `${n}-${each.name}`]));
    await Promise.all(sentFiles.map((each) => Bun.write(join(out, `${n}-${each.name}`), each)));
    shown.push({
      ...by,
      path,
      body: typeof payload === "string" ? JSON.parse(payload) : null,
      file: file instanceof File ? `${n}-${file.name}` : null,
      files,
    });
    console.log(
      `${request.method} ${path.replace(/token-\d+/, "…")} with ${file instanceof File ? `${file.name}, ${file.size} bytes` : "no file"}`,
    );
  } else {
    const text = await request.text();
    writeFileSync(join(out, `${n}-${request.method}.json`), text);
    const body: unknown = text === "" ? null : JSON.parse(text);
    const avatar =
      path === "/webhooks/900/rig-token" && typeof body === "object" && body !== null && "avatar" in body
        ? /^data:image\/png;base64,(.+)$/.exec(String(body.avatar))?.[1]
        : undefined;
    if (avatar !== undefined) {
      hook.avatar = `${n}-avatar.png`;
      writeFileSync(join(out, hook.avatar), Buffer.from(avatar, "base64"));
    }
    shown.push({
      ...by,
      path,
      body: avatar === undefined ? body : null,
      file: avatar === undefined ? null : hook.avatar,
    });
    console.log(`${request.method} ${path.replace(/token-\d+/, "…")} ${text.slice(0, 120)}`);
  }
  if (message !== undefined && request.method === "DELETE") hook.up.delete(message);
  if (path === "/webhooks/900/rig-token" && request.method === "POST") hook.up.add(String(n));
  return path.startsWith("/interactions/") || request.method === "DELETE"
    ? new Response(null, { status: 204 })
    : Response.json({ id: String(n) });
};

const fake = fakeBackend();
fake.backend.discordAccounts[ANNA] = () => Response.json(linkedAccountOf(MEMBER, "Anna"));
fake.backend.members = () => Response.json({ guild_rank: "CAPTAIN", website_admin: false });
const leafs = testLeaf(clock, async (url, init) => (await discord(url, init)) ?? fake.fetcher(url, init), {
  activity: {
    clientId: "1576258873759760577",
    clientSecret: Redacted.make("secret"),
    botToken: Redacted.make("the-bots-token"),
    origin: "https://1576258873759760577.discordsays.com",
  },
  gameLeafSpending: true,
  ratesWebhook: Redacted.make(WEBHOOK),
  // LEAF_VIDEO_RENDERER runs another renderer, such as the bundle the image ships (`/app/render/main.js`).
  videos: { ...testConfig().videos, kept, renderer: process.env.LEAF_VIDEO_RENDERER ?? testConfig().videos.renderer },
});
const interactions = Interactions.layer.pipe(
  Layer.provide(
    Layer.mergeAll(DiscordPulls.layer, DiscordCritters.layer, DiscordTrades.layer).pipe(
      Layer.provide([Renderer.layer, Identities.layer]),
    ),
  ),
);
const pull = (id: string, count: number) => ({
  id,
  application_id: "77777",
  token: `token-${id}`,
  type: 2,
  channel_id: "300",
  member: { user: { id: ANNA, username: "anna", global_name: "Anna" } },
  data: { name: "pull", options: [{ name: "count", value: count }] },
});

// ---------- Critters: every card, by a new player (Anna) and one with a hollow full (Ben) ----------

const BEN = "200000000000000002";
const BENS = playerId("9b3c51aa-0c1d-4a7e-8f6e-2f0b9a7c1d21");
fake.backend.discordAccounts[BEN] = () => Response.json(linkedAccountOf(BENS, "Ben"));
// Cara keeps a party of 6 for Ben's match to meet, Dan one of 3 for his spar.
const CARA = "200000000000000003";
const DAN = "200000000000000004";
const CARAS = playerId("3d2e1f00-6a5b-4c8d-9e0f-1a2b3c4d5e6f");
const DANS = playerId("7e6d5c4b-3a29-4180-9f7e-6d5c4b3a2910");
fake.backend.discordAccounts[CARA] = () => Response.json(linkedAccountOf(CARAS, "Cara"));
fake.backend.discordAccounts[DAN] = () => Response.json(linkedAccountOf(DANS, "Dan"));
// Fay keeps a party of 6 that Ben's beats, for his second match: Cara's beats his.
const FAY = "200000000000000006";
const FAYS = playerId("2c3d4e5f-6a7b-4c8d-9e0f-a1b2c3d4e5f6");
fake.backend.discordAccounts[FAY] = () => Response.json(linkedAccountOf(FAYS, "Fay"));
// Eve holds 30 Coo, more than a select holds: Ben's offer to her reaches the oldest by its pages.
const EVE = "200000000000000005";
const EVES = playerId("5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d");
fake.backend.discordAccounts[EVE] = () => Response.json(linkedAccountOf(EVES, "Eve"));
let asked = 5000;
/** Each member by the name Discord shows, which a match's clip names their side by. */
const NAMED: Readonly<Record<string, string>> = {
  [ANNA]: "Anna",
  [BEN]: "Ben",
  [CARA]: "Cara",
  [DAN]: "Dan",
  [FAY]: "Fay",
};
const by = (who: string) => ({
  user: { id: who, username: (NAMED[who] ?? "ben").toLowerCase(), global_name: NAMED[who] ?? null },
});
const command = (who: string, name: string, options: Record<string, unknown> = {}) => {
  const id = String(++asked);
  const said = Object.entries(options).map(([option, value]) => ({ name: option, value }));
  return {
    id,
    application_id: "77777",
    token: `token-${id}`,
    type: 2,
    channel_id: "300",
    member: by(who),
    data: { name, options: said },
  };
};
const press = (
  who: string,
  customId: string,
  o: { values?: string[]; alone?: boolean; as?: string; prefix?: string } = {},
) => {
  const id = String(++asked);
  return {
    id,
    application_id: "77777",
    token: `token-${id}`,
    type: 3,
    channel_id: "300",
    member: by(o.as ?? who),
    message: { id: "900", flags: (1 << 15) | (o.alone === true ? 64 : 0) },
    data: { custom_id: `${o.prefix ?? "cr"}:${who}:${customId}`, ...(o.values ? { values: o.values } : {}) },
  };
};
const grown = (n: number, species: string, level: number, moonlit = false) => ({
  n,
  species,
  moonlit,
  xp: xpAt(level),
  met: { at: clock.now - 86_400_000 * n, place: n === 1 ? "start" : "birchley-copse", by: BENS, n },
});
const wild = (n: number, species: string, place: string, level: number, moonlit = false) => ({
  n,
  species,
  moonlit,
  level,
  at: clock.now,
  place,
  throws: 0,
});
const bens = CRITTERS.encode({
  ...newState({ now: clock.now }),
  hollow: [
    grown(1, "tump", 15),
    grown(2, "smudge", 8),
    grown(3, "coo", 5),
    grown(4, "bandit", 9),
    grown(5, "quill", 12, true),
    grown(6, "dip", 14),
    grown(7, "bask", 6),
    grown(8, "nip", 4),
  ],
  party: [1, 2, 3, 4, 5, 6],
  sightings: [
    wild(20, "coo", "guild-lanes", 3),
    wild(21, "bob", "cornton-fields", 5),
    wild(22, "skitter", "saltby-shore", 4, true),
    wild(23, "nip", "stonebridge-pond", 12),
    wild(24, "lorn", "birchley-deepwood", 30),
  ],
  bag: { clay: 12, glass: 2, amber: 3, sap: 4, honey: 2 },
  seen: ["tump", "smudge", "coo", "bandit", "quill", "dip", "bask", "nip", "bob", "skitter", "lorn", "stoop"],
  caught: ["tump", "smudge", "coo", "bandit", "quill", "dip", "bask", "nip"],
  next: 30,
});
/** Another player's critters, a party of `party.length`, kept once they press anything. */
const keeper = (player: string, party: readonly (readonly [string, number])[]) =>
  CRITTERS.encode({
    ...newState({ now: clock.now }),
    hollow: party.map(([species, level], k) => ({
      n: k + 1,
      species,
      moonlit: false,
      xp: xpAt(level),
      met: { at: clock.now, place: "birchley-copse", by: player, n: k + 1 },
    })),
    party: party.map((_, k) => k + 1),
    seen: party.map(([species]) => species),
    caught: party.map(([species]) => species),
    next: 20,
  });

const playCritters = Effect.gen(function* () {
  const answering = yield* Interactions;
  const step = (label: string, heard: unknown) =>
    Effect.gen(function* () {
      shown.push({ path: "label", body: { label, now: clock.now }, file: null });
      const began = performance.now();
      yield* answering.take(heard);
      console.log(`${label}: answered in ${Math.round(performance.now() - began)} ms\n`);
    });
  yield* step("/walk, by a player who has not started", command(ANNA, "walk"));
  yield* step("Take Tump", press(ANNA, "st:tump", { alone: true }));
  yield* step(
    "/walk place: the lanes of Guild Town length: 1 hour",
    command(ANNA, "walk", { place: "guild-lanes", length: 60 }),
  );
  clock.now += 40 * 60_000;
  yield* step("/walk, 40 minutes on", command(ANNA, "walk"));
  yield* step("Home", press(ANNA, "wh", { alone: true }));
  yield* step("/walk, the party home", command(ANNA, "walk"));
  yield* keepStaged(BENS, "critters", bens, undefined, clock.now);
  yield* step("/catch", command(BEN, "catch"));
  yield* step("Glass", press(BEN, "cj:20:glass:0"));
  yield* step("Honey", press(BEN, "ch:20:glass:1"));
  yield* step("Throw an amber jar at Coo", press(BEN, "ct:20:amber:0"));
  yield* step("Throw an amber jar at the moonlit Skitter", press(BEN, "ct:22:amber:0"));
  yield* step("Pick Lorn", press(BEN, "cs", { values: ["24"] }));
  yield* step("Throw a clay jar at Lorn", press(BEN, "ct:24:clay:0"));
  yield* step("Bag", press(BEN, "bg"));
  yield* step("Buy 5 amber jars, with no Coins", press(BEN, "by:amber:5", { alone: true }));
  yield* step("Someone else presses Throw", press(BEN, "ct:21:clay:0", { as: ANNA }));
  yield* step("/party", command(BEN, "party"));
  yield* step("Kind for your party: Coo", press(BEN, "pk", { values: ["coo"], alone: true }));
  yield* step("/critter which: Hummock", command(BEN, "critter", { which: "1" }));
  yield* step("/critter which: the moonlit Quill", command(BEN, "critter", { which: "5" }));
  yield* step("Name", press(BEN, "nm:1"));
  yield* step("/dex", command(BEN, "dex"));
  yield* step("/catch again: its picture kept", command(BEN, "catch"));
  yield* step("/dex again: its picture kept", command(BEN, "dex"));
  const six = [
    ["smudge", 22],
    ["lorn", 30],
    ["dip", 18],
    ["scree", 26],
    ["lorn", 28],
    ["hush", 12],
  ] as const;
  yield* keepStaged(CARAS, "critters", keeper(CARAS, six), undefined, clock.now);
  const weak = [
    ["coo", 6],
    ["nip", 5],
    ["bob", 8],
    ["bask", 7],
    ["skitter", 9],
    ["coo", 4],
  ] as const;
  yield* keepStaged(FAYS, "critters", keeper(FAYS, weak), undefined, clock.now);
  yield* keepStaged(
    DANS,
    "critters",
    keeper(DANS, [
      ["hush", 35],
      ["stoop", 30],
      ["quill", 20],
    ]),
    undefined,
    clock.now,
  );
  yield* answering.take(press(CARA, "pt", { values: ["1", "2", "3", "4", "5", "6"], alone: true }));
  yield* answering.take(press(DAN, "pt", { values: ["1", "2", "3"], alone: true }));
  yield* answering.take(press(FAY, "pt", { values: ["1", "2", "3", "4", "5", "6"], alone: true }));
  shown.splice(shown.length - 3, 3);
  // Leaf names the other side of a match as it names players on its boards.
  yield* PlayerNames.use((names) =>
    Effect.all([
      names.remember(CARAS, "Cara", clock.now),
      names.remember(DANS, "Dan", clock.now),
      names.remember(FAYS, "Fay", clock.now),
    ]),
  );
  // Each match is answered with its clip, the last with its picture: the channel has had its clips for the minute.
  yield* step("/match: one of the parties of 6 (Cara's beats Ben's, Fay's loses to it)", command(BEN, "match"));
  yield* step("/spar who: Dan, whose party is 3", command(BEN, "spar", { who: DAN }));
  yield* step("/spar who: someone who never played", command(BEN, "spar", { who: "200000000000000099" }));
  yield* step("/match again: the other party of 6", command(BEN, "match"));
  yield* Tuning.use((tuning) => tuning.put("discord", { ...DISCORD_DEFAULT, videos_per_minute: 0 }, BENS)).pipe(
    Effect.orDie,
  );
  yield* step("/match, with the channel's clips for the minute spent: its picture", command(BEN, "match"));
  yield* Tuning.use((tuning) => tuning.put("discord", DISCORD_DEFAULT, BENS)).pipe(Effect.orDie);
  yield* step("/party after a match: the rating", command(BEN, "party"));
  // Trades: Ben offers Anna a gift for a little sap; she sees it from the line in the channel, accepts, and shows it.
  const td = { prefix: "td", alone: true } as const;
  const tradeWith = (who: string, name: string) => {
    const ask = command(BEN, "trade", { with: who });
    const resolved = {
      users: { [who]: { id: who, username: name.toLowerCase(), global_name: name } },
      members: { [who]: { permissions: String(1 << 10) } },
    };
    return { ...ask, guild_id: "500", data: { ...ask.data, resolved } };
  };
  const tradeWithAnna = () => tradeWith(ANNA, "Anna");
  yield* step("/trade with: Anna, while trading is shut", tradeWithAnna());
  yield* Tuning.use((tuning) => tuning.put("trade", { ...TRADE_DEFAULT, open: true }, BENS)).pipe(Effect.orDie);
  const draft = tradeWithAnna();
  yield* step("/trade with: Anna", draft);
  yield* step("Kind you give: Coo", press(BEN, `gk:${draft.id}`, { ...td, values: ["coo"] }));
  yield* step("Give that Coo", press(BEN, `gc:${draft.id}`, { ...td, values: ["3"] }));
  yield* step("Kind you give: Quill", press(BEN, `gk:${draft.id}`, { ...td, values: ["quill"] }));
  yield* step("Give the moonlit Quill", press(BEN, `gc:${draft.id}`, { ...td, values: ["5"] }));
  yield* step("Jars you give: 2 glass jars", press(BEN, `gi:${draft.id}`, { ...td, values: ["glass:2"] }));
  yield* step("You take: 1 sap", press(BEN, `ti:${draft.id}`, { ...td, values: ["sap:1"] }));
  yield* step("Send (and the line in the channel)", press(BEN, `go:${draft.id}`, td));
  const offer = Number(/td:\d+:w:(\d+)/.exec(JSON.stringify(shown.at(-2)?.body ?? shown.at(-1)?.body))?.[1] ?? 0);
  yield* step("Anna presses View", press(ANNA, `v:${offer}`, { prefix: "td" }));
  yield* step("Accept", press(ANNA, `a:${offer}`, td));
  yield* step("Show", press(ANNA, `s:${offer}`, td));
  yield* keepStaged(
    EVES,
    "critters",
    keeper(EVES, [...Array.from({ length: 30 }, () => ["coo", 3] as const), ["dip", 12] as const]),
    undefined,
    clock.now,
  );
  const toEve = tradeWith(EVE, "Eve");
  yield* step("/trade with: Eve, who holds 30 Coo", toEve);
  yield* step("Kind you take: Coo", press(BEN, `tk:${toEve.id}`, { ...td, values: ["coo"] }));
  yield* step("Older: the second page", press(BEN, `tp:${toEve.id}:1`, td));
  yield* step("Take her oldest Coo", press(BEN, `tc:${toEve.id}`, { ...td, values: ["1"] }));
  yield* step("Send", press(BEN, `go:${toEve.id}`, td));
  yield* step("/trades, by Ben: an offer in a line", command(BEN, "trades"));
});

const take = (label: string, heard: unknown) =>
  leafs.run(
    Effect.gen(function* () {
      const began = performance.now();
      yield* (yield* Interactions).take(heard);
      console.log(`${label}: answered in ${Math.round(performance.now() - began)} ms\n`);
    }).pipe(Effect.provide(interactions)),
  );

// ---------- The rate card: Leaf's start, four times ----------

const noRenderer = Layer.succeed(Renderer)(
  Renderer.of({
    make: () => Effect.succeed(null),
    picture: () => Effect.succeed(null),
    rateCard: () => Effect.succeed(null),
    fight: () => Effect.succeed(null),
  }),
);
const playRates = Effect.gen(function* () {
  const step = (label: string) =>
    Effect.sync(() => void shown.push({ path: "label", body: { label, now: clock.now }, file: null }));
  yield* step("The card in words: what Leaf posted before, and what it sends when no picture can be made");
  yield* rateCardUpdate.pipe(Effect.provide(noRenderer));
  yield* step("The first start with the boards: Leaf's mark set, the boards posted, the card in words deleted");
  yield* rateCardUpdate;
  yield* step("The next start: nothing is drawn, the message is only looked for");
  yield* rateCardUpdate;
  yield* step("A rate changes (wars to 0.75, and a change is said): the same message is edited, with new boards");
  const renderer = yield* Renderer;
  const changed = ratesOf({ ...DEFAULT_RULES, earning: { ...DEFAULT_RULES.earning, leafPerWarPoint: 0.75 } }, [
    { date: "2026-12-11", text: "Wars pay 0.75 Leaf per war point in FFA wars and snipes, up from 0.5." },
    ...RULE_CHANGES,
  ]);
  yield* announce(
    "rates",
    Redacted.make(WEBHOOK),
    rateBoard(changed, (picture) => renderer.rateCard(picture, 20)),
    clock.now,
  );
  yield* step("What the boards say to someone who cannot see them (their alt text)");
  for (const alt of altsOf(ratesOf(DEFAULT_RULES, RULE_CHANGES)))
    shown.push({ path: "said", body: { content: alt }, file: null });
});

if (critters) {
  await leafs.run(playCritters.pipe(Effect.provide(interactions)));
  writeFileSync(join(out, "sheet.html"), sheetOf(shown));
  console.log(`${join(out, "sheet.html")}: ${shown.length} answers`);
} else if (rates) {
  await leafs.run(playRates.pipe(Effect.provide(Renderer.layer)));
  writeFileSync(join(out, "sheet.html"), sheetOf(shown));
  console.log(`${join(out, "sheet.html")}: ${shown.length} requests`);
} else {
  await leafs.post(
    { kind: "earn", playerId: MEMBER, amount: leaf(20_000), source: "raid", idempotencyKey: "rig" },
    clock.now,
  );
  await take("a free pull", pull("1001", 1));
  await take("a pull with Leaf", pull("1002", 1));
  await leafs.run(stagePulls(MEMBER, [{ groveTop: 79 }], [], clock.now));
  await take("10 pulls, the first a top prize", pull("1003", 10));
}
await leafs.dispose();
