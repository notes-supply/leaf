import { afterEach, describe, expect, it } from "bun:test";

import {
  type Item,
  ITEMS_DEFAULT,
  type ItemsData,
  leaf,
  LIVE_VERSION,
  playerId,
  TALK_DEFAULT,
  type ToClient,
} from "@sequoia-leaf/core";
import { Redacted, Schema } from "effect";
import { SecureRandom } from "effect/crypto";

import { LiveClient, type Opening } from "./live-client.ts";
import { fakeBackend, type Fetcher, sessionOf, testLeaf } from "./support.ts";
import { until } from "./waits.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const carol = playerId("10000000-0000-0000-0000-000000000003");
const dave = playerId("10000000-0000-0000-0000-000000000004");
const ORIGIN = "https://leaf.seqwawa.com";
const JUDGE = "https://moderator.test/judge";
const T0 = Date.UTC(2026, 11, 10, 12);

type Who = "alice" | "bob" | "carol" | "dave";
const ids: Record<Who, string> = { alice, bob, carol, dave };

// The moderator Worker: a line with "unkind" in it scores high, any other low; `down` answers 503.
const moderator = { down: false };
// Leaf's dice: random until a test fixes every byte they give.
const dice: { byte: number | null } = { byte: null };
const fixable = SecureRandom.make((size) =>
  dice.byte === null ? crypto.getRandomValues(new Uint8Array(size)) : new Uint8Array(size).fill(dice.byte),
);

const clock = { now: T0 };
let services: ReturnType<typeof testLeaf> | null = null;
let server: Awaited<ReturnType<ReturnType<typeof testLeaf>["serve"]>> | null = null;
const open: LiveClient[] = [];

async function start(options: { readonly spending?: boolean; readonly worker?: boolean } = {}) {
  clock.now = T0;
  const fake = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
    "carol-token": () => Response.json(sessionOf(carol, "Carol", null)),
    "dave-token": () => Response.json({ ...sessionOf(dave, "Dave", "CHIEF"), website_admin: true }),
  });
  const fetcher: Fetcher = async (url, init) => {
    if (url !== JUDGE) return fake.fetcher(url, init);
    if (moderator.down) return new Response("down", { status: 503 });
    const { text } = Schema.decodeUnknownSync(Schema.Struct({ text: Schema.String }))(
      await new Request(url, init).json(),
    );
    const unkind = text.includes("unkind");
    return Response.json({ unsafe: unkind ? 0.9 : 0.05, label: "test", confidence: 0.9, tokens: 490, policy: "test" });
  };
  const worker = options.worker === false ? {} : { moderator: { url: JUDGE, token: Redacted.make("judge-secret") } };
  services = testLeaf(
    clock,
    fetcher,
    { ...worker, gameLeafSpending: options.spending ?? true },
    { testClock: true, dice: fixable },
  );
  server = await services.serve();
}

afterEach(async () => {
  for (const c of open.splice(0)) c.close();
  await server?.close();
  await services?.dispose();
  server = null;
  services = null;
  moderator.down = false;
  dice.byte = null;
});

const pass = (seconds: number) => services?.adjust(`${seconds} seconds`) ?? Promise.resolve();

function request(who: Who, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return fetch(`${server?.origin ?? ""}${path}`, {
    method,
    headers: { Authorization: `Bearer ${who}-token`, "Content-Type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const Answer = Schema.Struct({ code: Schema.String, message: Schema.String });
const refusal = async (response: Response) => ({
  status: response.status,
  code: Schema.decodeUnknownSync(Answer)(await response.json()).code,
});

const Holding = Schema.Struct({ item: Schema.String, count: Schema.Int, bought: Schema.Int });
const Mine = Schema.Struct({
  rev: Schema.Int,
  items: Schema.Array(Schema.Struct({ id: Schema.String, kind: Schema.String })),
  on_sale: Schema.Array(Schema.String),
  held: Schema.Array(Holding),
  worn: Schema.Array(Schema.String),
});

async function mine(who: Who) {
  const response = await request(who, "GET", "/v1/game/items");
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(Mine)(await response.json());
}

async function earn(who: Who, amount: number) {
  await services?.post(
    {
      kind: "earn",
      playerId: playerId(ids[who]),
      amount: leaf(amount),
      source: "staff",
      idempotencyKey: `seed:${who}`,
    },
    T0,
  );
}

const buy = (who: Who, item: string, n: number) => request(who, "POST", "/v1/game/items/buy", { item, n });

const balance = async (who: Who) => (await services?.account(playerId(ids[who])))?.balance;

/** Staff write the `items` data. */
const putItems = (data: { readonly room: ItemsData["room"]; readonly items: readonly unknown[] }) =>
  request("dave", "PUT", "/v1/game/admin/tuning/items", data);

const GOLD: Item = {
  id: "plate-gold",
  name: "Gold Plate",
  blurb: "Your name in gold.",
  price: leaf(300),
  for: "everyone",
  sold: {},
  uses: null,
  kind: "plate",
  look: "gold",
};

async function openTalk() {
  const put = await request("dave", "PUT", "/v1/game/admin/tuning/talk", { ...TALK_DEFAULT, open: true });
  expect(put.status).toBe(200);
}

async function welcomed(who: Who, speaks?: number) {
  const sent: Opening = { cookie: `${who}-token`, origin: ORIGIN, ...(speaks === undefined ? {} : { speaks }) };
  const client = await LiveClient.open(server?.origin ?? "", sent);
  open.push(client);
  return { client, welcome: await client.welcome() };
}

const inTown = async (who: Who, speaks?: number): Promise<LiveClient> => (await welcomed(who, speaks)).client;

type Answered = Extract<ToClient, { t: "used" | "held" }>;
const answers = (m: ToClient, c: number): m is Answered => (m.t === "used" || m.t === "held") && m.c === c;

let numbered = 0;
/** Uses an item and waits for what the user is told of it: `used`, or `held` and why. */
async function uses(client: LiveClient, item: string, text?: string): Promise<Answered> {
  const c = ++numbered;
  client.send({ t: "use", c, item, ...(text === undefined ? {} : { text }) });
  await until(() => client.texts.some((m) => answers(m, c)), `an answer to a use of ${item}`);
  const told = client.texts.find((m) => answers(m, c));
  if (told === undefined || !answers(told, c)) throw new Error("no answer");
  return told;
}

/** What a use came to: what the room was shown, or why it was held. */
async function useOf(client: LiveClient, item: string, text?: string) {
  const told = await uses(client, item, text);
  return told.t === "held" ? { held: told.why } : { drew: told.drew, text: told.text };
}

describe("buying an item", () => {
  it("takes its price once and gives the holding; a retry of that purchase changes nothing and answers it again", async () => {
    await start();
    await earn("alice", 1000);
    const first = await buy("alice", "knowing-cone", 1);
    expect(first.status).toBe(200);
    const bought = await first.json();
    expect(bought).toEqual({
      item: "knowing-cone",
      n: 1,
      paid: 500,
      held: { item: "knowing-cone", count: 1, bought: 1 },
      leaf: 500,
    });
    const again = await buy("alice", "knowing-cone", 1);
    expect([again.status, await again.json()]).toEqual([200, bought]);
    expect(await balance("alice")).toBe(500);
    const spends = await services?.query(
      (sql) =>
        sql`SELECT idempotency_key AS key, balance_delta AS delta, origin FROM ledger_entries WHERE kind = 'spend'`,
    );
    expect(spends).toEqual([{ key: `item:${alice}:knowing-cone:1`, delta: -500, origin: "shop" }]);
    expect((await mine("alice")).held).toEqual([{ item: "knowing-cone", count: 1, bought: 1 }]);
  });

  it("refuses an n that is not the next purchase, and one never made", async () => {
    await start();
    await earn("alice", 1000);
    expect(await refusal(await buy("alice", "leaf-shower", 2))).toEqual({ status: 409, code: "not_next" });
    expect((await buy("alice", "leaf-shower", 1)).status).toBe(200);
    expect(await refusal(await buy("alice", "leaf-shower", 3))).toEqual({ status: 409, code: "not_next" });
    expect(await balance("alice")).toBe(900);
  });

  it("adds each purchase's charges to those left", async () => {
    await start();
    await earn("alice", 1000);
    await buy("alice", "leaf-shower", 1);
    const second = await buy("alice", "leaf-shower", 2);
    expect(await second.json()).toMatchObject({ held: { item: "leaf-shower", count: 20, bought: 2 } });
    expect(await balance("alice")).toBe(800);
  });

  it("refuses an item kept for good to one who holds it, and short Leaf, taking nothing", async () => {
    await start();
    await earn("alice", 600);
    await buy("alice", "knowing-cone", 1);
    expect(await refusal(await buy("alice", "knowing-cone", 2))).toEqual({ status: 409, code: "already_held" });
    expect(await refusal(await buy("alice", "plate-moss", 1))).toEqual({ status: 409, code: "not_enough_leaf" });
    expect(await refusal(await buy("bob", "emerald-toss", 1))).toEqual({ status: 409, code: "not_enough_leaf" });
    expect(await refusal(await buy("alice", "no-such-thing", 1))).toEqual({ status: 404, code: "no_such_item" });
    expect([await balance("alice"), (await mine("bob")).held]).toEqual([100, []]);
  });

  it("refuses while Leaf is not spent in the game, and a members' item to a guest", async () => {
    await start({ spending: false });
    await earn("alice", 1000);
    expect(await refusal(await buy("alice", "knowing-cone", 1))).toEqual({ status: 409, code: "leaf_closed" });
    await services?.dispose();
    await server?.close();
    await start();
    await earn("carol", 1000);
    const forMembers = ITEMS_DEFAULT.items.map((i) =>
      i.id === "knowing-cone" ? { ...i, for: "members" as const } : i,
    );
    expect((await putItems({ ...ITEMS_DEFAULT, items: forMembers })).status).toBe(200);
    expect(await refusal(await buy("carol", "knowing-cone", 1))).toEqual({ status: 403, code: "members_only" });
    expect((await buy("carol", "emerald-toss", 1)).status).toBe(200);
  });

  it("answers the same list again as unchanged, by its tag", async () => {
    await start();
    const first = await request("alice", "GET", "/v1/game/items");
    const etag = first.headers.get("etag") ?? "";
    const body = Schema.decodeUnknownSync(Mine)(await first.json());
    expect([body.rev, body.on_sale.length, body.held, body.worn]).toEqual([0, ITEMS_DEFAULT.items.length, [], []]);
    expect((await request("alice", "GET", "/v1/game/items", undefined, { "If-None-Match": etag })).status).toBe(304);
    await earn("alice", 1000);
    await buy("alice", "emerald-toss", 1);
    expect((await request("alice", "GET", "/v1/game/items", undefined, { "If-None-Match": etag })).status).toBe(200);
  });
});

describe("wearing an item", () => {
  it("shows it on the roster to whoever comes in, and tells the room as it changes", async () => {
    await start();
    await earn("alice", 1000);
    await buy("alice", "plate-moss", 1);
    const worn = await request("alice", "PUT", "/v1/game/items/worn", { slot: "plate", item: "plate-moss" });
    expect([worn.status, await worn.json()]).toEqual([200, { worn: ["plate-moss"] }]);
    const b = await inTown("bob");
    const a = await inTown("alice");
    const joined = await b.next("joined");
    expect(joined.member).toMatchObject({ name: "Alice", wears: ["plate-moss"] });
    const { welcome } = await welcomed("carol");
    expect(welcome.roster.find((m) => m.name === "Alice")?.wears).toEqual(["plate-moss"]);
    await request("alice", "PUT", "/v1/game/items/worn", { slot: "plate", item: null });
    expect(await b.next("wore")).toEqual({ t: "wore", id: joined.member.id, wears: [] });
    expect(await a.next("wore")).toEqual({ t: "wore", id: joined.member.id, wears: [] });
    expect((await mine("alice")).worn).toEqual([]);
  });

  it("refuses an item not held, and one in another slot", async () => {
    await start();
    await earn("alice", 1000);
    await buy("alice", "plate-moss", 1);
    const notHeld = await request("alice", "PUT", "/v1/game/items/worn", { slot: "bubble", item: "bubble-leaf" });
    expect(await refusal(notHeld)).toEqual({ status: 409, code: "not_held" });
    const elsewhere = await request("alice", "PUT", "/v1/game/items/worn", { slot: "trail", item: "plate-moss" });
    expect(await refusal(elsewhere)).toEqual({ status: 400, code: "invalid_item" });
    expect((await mine("alice")).worn).toEqual([]);
  });
});

describe("using an item", () => {
  it("shows the room the question and the line Leaf's dice drew, the user's copy carrying their number", async () => {
    await start();
    await openTalk();
    await earn("alice", 1000);
    await buy("alice", "knowing-cone", 1);
    const b = await inTown("bob");
    const a = await inTown("alice");
    const { member } = await b.next("joined");
    dice.byte = 0;
    a.send({ t: "use", c: 7, item: "knowing-cone", text: "  will it   rain? " });
    const theirs = await b.next("used");
    expect(theirs).toEqual({
      t: "used",
      id: member.id,
      item: "knowing-cone",
      text: "will it rain?",
      drew: "The roots say yes.",
      at: T0,
    });
    expect(await a.next("used")).toEqual({ ...theirs, c: 7 });
    await pass(20);
    dice.byte = 0xff;
    expect(await useOf(a, "knowing-cone", "and tomorrow?")).toEqual({
      drew: "The forest laughs. No.",
      text: "and tomorrow?",
    });
  });

  it("makes a player wait between uses, saying until when, and holding none waiting", async () => {
    await start();
    await earn("alice", 1000);
    await buy("alice", "emerald-toss", 1);
    const a = await inTown("alice");
    dice.byte = 0;
    expect(await useOf(a, "emerald-toss")).toEqual({ drew: "Shiny side up.", text: undefined });
    expect(await uses(a, "emerald-toss")).toMatchObject({ t: "held", why: "waiting", until: T0 + 5000 });
    await pass(5);
    expect(await useOf(a, "emerald-toss")).toEqual({ drew: "Shiny side up.", text: undefined });
  });

  it("tells a player who holds none of it, and the room nothing", async () => {
    await start();
    const b = await inTown("bob");
    const a = await inTown("alice");
    expect(await useOf(a, "emerald-toss")).toEqual({ held: "not_held" });
    expect(await useOf(a, "no-such-thing")).toEqual({ held: "not_held" });
    await b.settled();
    expect(b.texts.some((m) => m.t === "used")).toBe(false);
  });

  it("spends a charge each time it is used, until none are left", async () => {
    await start();
    await earn("alice", 1000);
    // Two showers a purchase, with no wait between them.
    const items = ITEMS_DEFAULT.items.map((i) => (i.id === "leaf-shower" ? { ...i, uses: 2, wait: 0 } : i));
    expect((await putItems({ ...ITEMS_DEFAULT, items })).status).toBe(200);
    await buy("alice", "leaf-shower", 1);
    const a = await inTown("alice");
    expect(await useOf(a, "leaf-shower")).toEqual({ drew: undefined, text: undefined });
    expect((await mine("alice")).held).toEqual([{ item: "leaf-shower", count: 1, bought: 1 }]);
    expect(await useOf(a, "leaf-shower")).toEqual({ drew: undefined, text: undefined });
    expect(await useOf(a, "leaf-shower")).toEqual({ held: "not_held" });
    expect((await mine("alice")).held).toEqual([{ item: "leaf-shower", count: 0, bought: 1 }]);
  });

  it("holds the use when talk's gates hold its question, spending nothing and starting no wait", async () => {
    await start();
    await openTalk();
    await earn("alice", 1000);
    await buy("alice", "leaf-shower", 1);
    await buy("alice", "knowing-cone", 1);
    const b = await inTown("bob");
    const a = await inTown("alice");
    expect(await useOf(a, "knowing-cone", "see leafsite.com")).toEqual({ held: "link" });
    expect(await useOf(a, "knowing-cone", "are you unkind")).toEqual({ held: "unkind" });
    expect(await useOf(a, "knowing-cone", "a fair question")).toMatchObject({ text: "a fair question" });
    await b.settled();
    expect(b.texts.flatMap((m) => (m.t === "used" ? [m.text] : []))).toEqual(["a fair question"]);
  });

  it("still answers, without the question, when the question cannot be judged", async () => {
    await start();
    await earn("alice", 1000);
    await buy("alice", "knowing-cone", 1);
    const a = await inTown("alice");
    dice.byte = 0;
    // Talk is closed until staff open it: nothing judges the question.
    expect(await useOf(a, "knowing-cone", "is it closed?")).toEqual({ drew: "The roots say yes.", text: undefined });
    await openTalk();
    moderator.down = true;
    await pass(20);
    expect(await useOf(a, "knowing-cone", "is it resting?")).toEqual({ drew: "The roots say yes.", text: undefined });
  });
});

describe("items as runtime data", () => {
  it("lets staff add an item that a player buys at once, every room told the data changed", async () => {
    await start();
    await earn("alice", 1000);
    const b = await inTown("bob");
    const put = await putItems({ ...ITEMS_DEFAULT, items: [...ITEMS_DEFAULT.items, GOLD] });
    expect(put.status).toBe(200);
    expect(await b.next("data")).toEqual({ t: "data", name: "items", rev: 1 });
    expect((await mine("alice")).on_sale).toContain("plate-gold");
    expect((await buy("alice", "plate-gold", 1)).status).toBe(200);
  });

  it("refuses a write that takes out an item somebody holds or changes its kind; it may go off sale, still drawn for all", async () => {
    await start();
    await earn("alice", 1000);
    await buy("alice", "plate-moss", 1);
    const without = ITEMS_DEFAULT.items.filter((i) => i.id !== "plate-moss");
    expect(await refusal(await putItems({ ...ITEMS_DEFAULT, items: without }))).toEqual({
      status: 400,
      code: "invalid_tuning",
    });
    const asBubble = ITEMS_DEFAULT.items.map((i) => (i.id === "plate-moss" ? { ...i, kind: "bubble" as const } : i));
    expect((await putItems({ ...ITEMS_DEFAULT, items: asBubble })).status).toBe(400);
    const offSale = ITEMS_DEFAULT.items.map((i) => (i.id === "plate-moss" ? { ...i, sold: null } : i));
    expect((await putItems({ ...ITEMS_DEFAULT, items: offSale })).status).toBe(200);
    const after = await mine("alice");
    expect([after.items.some((i) => i.id === "plate-moss"), after.on_sale.includes("plate-moss")]).toEqual([
      true,
      false,
    ]);
    // Bob holds none, but still reads how it looks, to draw it on Alice.
    const bobs = await mine("bob");
    expect([bobs.items.some((i) => i.id === "plate-moss"), bobs.on_sale.includes("plate-moss")]).toEqual([true, false]);
    await earn("bob", 1000);
    expect(await refusal(await buy("bob", "plate-moss", 1))).toEqual({ status: 404, code: "no_such_item" });
    await putItems({ ...ITEMS_DEFAULT, items: [...offSale, GOLD] });
    await buy("bob", "plate-gold", 1);
    // Back to the defaults would take the gold plate out from under Bob.
    expect(await refusal(await request("dave", "DELETE", "/v1/game/admin/tuning/items"))).toEqual({
      status: 400,
      code: "invalid_tuning",
    });
  });

  it("lets staff grant an item as a purchase gives it, without the Leaf, and nobody else", async () => {
    await start();
    const granted = await request("dave", "POST", "/v1/game/admin/items/grants", { player: bob, item: "knowing-cone" });
    expect(granted.status).toBe(200);
    expect(await granted.json()).toMatchObject({
      player: { id: bob },
      item: "knowing-cone",
      held: { item: "knowing-cone", count: 1, bought: 0 },
      by: { id: dave, name: "Dave" },
    });
    expect([await balance("bob"), (await mine("bob")).held.map((h) => h.item)]).toEqual([0, ["knowing-cone"]]);
    const notStaff = await request("alice", "POST", "/v1/game/admin/items/grants", {
      player: alice,
      item: "knowing-cone",
    });
    expect(await refusal(notStaff)).toEqual({ status: 403, code: "staff_only" });
  });
});

describe("a page from before items", () => {
  it("keeps working and is told none of it: no wears, uses, wears changing or data changing", async () => {
    await start();
    await earn("alice", 2000);
    await buy("alice", "plate-moss", 1);
    await buy("alice", "emerald-toss", 1);
    await request("alice", "PUT", "/v1/game/items/worn", { slot: "plate", item: "plate-moss" });
    const old = await inTown("bob", LIVE_VERSION - 1);
    const a = await inTown("alice");
    const { member } = await old.next("joined");
    expect(member.wears).toBeUndefined();
    expect(await useOf(a, "emerald-toss")).toMatchObject({ text: undefined });
    await request("alice", "PUT", "/v1/game/items/worn", { slot: "plate", item: null });
    await putItems(ITEMS_DEFAULT);
    await a.next("data");
    await old.settled();
    expect(old.texts.filter((m) => m.t === "used" || m.t === "wore" || m.t === "data")).toEqual([]);
    const { welcome } = await welcomed("carol", LIVE_VERSION - 1);
    expect(welcome.roster.every((m) => m.wears === undefined)).toBe(true);
  });
});

describe("talk as pages read it", () => {
  it("is open only once staff open it and while a moderator is set", async () => {
    await start({ worker: false });
    await openTalk();
    const closed = await request("carol", "GET", "/v1/game/talk");
    expect(await closed.json()).toEqual({ open: false, who: "everyone", most: 200 });
    await services?.dispose();
    await server?.close();
    await start();
    expect(await (await request("carol", "GET", "/v1/game/talk")).json()).toMatchObject({ open: false });
    await openTalk();
    expect(await (await request("carol", "GET", "/v1/game/talk")).json()).toEqual({
      open: true,
      who: "everyone",
      most: 200,
    });
  });
});
