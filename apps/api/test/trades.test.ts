import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import { decodeState, encodeState, newState, type State } from "@sequoia-leaf/critters";
import { levelOf } from "@sequoia-leaf/critters/grow.ts";
import type { Bag, Critter } from "@sequoia-leaf/critters/shapes.ts";
import { type Identity, identityOf, type Thing, type TRADED_ITEMS } from "@sequoia-leaf/critters/trade.ts";
import { Option, Schema } from "effect";

import { TRADE_DEFAULT, type TradeData } from "../src/trade/data.ts";
import { OfferShown, TradeableShown, TradeShown, TradesShown } from "../src/trade/wire.ts";
import { DAY, fakeBackend, HOUR, MINUTE, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const carol = playerId("10000000-0000-0000-0000-000000000003");
const dave = playerId("10000000-0000-0000-0000-000000000004");
const erin = playerId("10000000-0000-0000-0000-000000000005");
type Who = "alice" | "bob" | "carol" | "dave" | "erin";
const ids: Record<Who, PlayerId> = { alice, bob, carol, dave, erin };
/** Thursday 10 December 2026, 12:00 UTC. */
const T0 = Date.UTC(2026, 11, 10, 12);

const clock = { now: T0 };
const open: { leaf: ReturnType<typeof testLeaf>; app: ReturnType<ReturnType<typeof testLeaf>["app"]> }[] = [];
const keys = { made: 0 };

function fresh() {
  clock.now = T0;
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
    "carol-token": () => Response.json(sessionOf(carol, "Carol", null)),
    "dave-token": () => Response.json({ ...sessionOf(dave, "Dave", "CHIEF"), website_admin: true }),
    "erin-token": () => Response.json(sessionOf(erin, "Erin", "RECRUIT")),
  });
  const leaf = testLeaf(clock, fetcher);
  const one = { leaf, app: leaf.app() };
  open.push(one);
  return one;
}
let leaf = fresh().leaf;

beforeEach(() => {
  leaf = fresh().leaf;
});
afterEach(async () => {
  await Promise.all(open.splice(0).map(async (one) => [await one.app.dispose(), await one.leaf.dispose()]));
});

/** Runs `f` on each item in turn, each after the last has finished. */
const inTurn = <A>(items: readonly A[], f: (item: A) => Promise<unknown>): Promise<unknown> =>
  items.reduce<Promise<unknown>>((before, item) => before.then(() => f(item)), Promise.resolve());

const app = () => {
  const last = open.at(-1);
  if (last === undefined) throw new Error("no Leaf");
  return last.app;
};
const call = (who: Who, method: string, path: string, body?: unknown) =>
  app().request(path, {
    method,
    headers: { Authorization: `Bearer ${who}-token`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

async function tune(changes: Partial<TradeData> = {}) {
  const put = await call("dave", "PUT", "/v1/game/admin/tuning/trade", { ...TRADE_DEFAULT, open: true, ...changes });
  expect(put.status).toBe(200);
}

const critter = (by: PlayerId, n: number, species = "fern", more: Partial<Critter> = {}): Critter => ({
  n,
  species,
  moonlit: false,
  xp: 100,
  met: { at: T0, place: "start", by, n },
  ...more,
});

/** A player's critters stored as Leaf keeps them: these critters, the first in the party, and this bag. */
async function seed(player: PlayerId, critters: readonly Critter[], bag: Partial<Bag> = {}, guest = false) {
  const blank = newState({ now: T0 });
  const species = [...new Set(critters.map((c) => c.species))];
  const state: State = {
    ...blank,
    hollow: critters,
    party: critters.slice(0, 1).map((c) => c.n),
    seen: species,
    caught: species,
    next: Math.max(0, ...critters.map((c) => c.n)) + 1,
    bag: { ...blank.bag, ...bag },
  };
  await leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at, guest)
      VALUES (${player}, 'critters', 1, ${encodeState(state)}, ${T0}, ${guest ? 1 : 0})
    `,
  );
}

async function stateOf(player: PlayerId): Promise<State> {
  const [row] = await leaf.query(
    (sql) =>
      sql<{ readonly state: string }>`SELECT state FROM play_state WHERE player_id = ${player} AND game = 'critters'`,
  );
  const state = row === undefined ? null : decodeState(row.state);
  if (state === null) throw new Error(`no critters for ${player}`);
  return state;
}

const one = (n: number): Thing => ({ kind: "critter", n });
const some = (item: (typeof TRADED_ITEMS)[number], count: number): Thing => ({ kind: "item", item, count });
const offerTo = (
  who: Who,
  to: Who,
  gives: readonly unknown[],
  takes: readonly unknown[],
  id = `offer-${++keys.made}`,
) => call(who, "POST", "/v1/game/trades", { id, with: ids[to], gives, takes });
const readOffer = Schema.decodeUnknownSync(OfferShown);
const readTrade = Schema.decodeUnknownSync(TradeShown);
const readTrades = Schema.decodeUnknownSync(TradesShown);
const readTradeable = Schema.decodeUnknownSync(TradeableShown);
const tradeableOf = (who: Who, player: string) => call(who, "GET", `/v1/game/trades/with/${player}`);

async function made(who: Who, to: Who, gives: readonly Thing[], takes: readonly Thing[]) {
  const response = await offerTo(who, to, gives, takes);
  const body: unknown = await response.json();
  expect([response.status, body]).toMatchObject([200, { status: "waiting" }]);
  return readOffer(body);
}
const act = (who: Who, offer: number, what: "accept" | "decline" | "withdraw") =>
  call(who, "POST", `/v1/game/trades/${offer}/${what}`);
async function tradedBy(who: Who, offer: number) {
  const response = await act(who, offer, "accept");
  const body: unknown = await response.json();
  expect([response.status, body]).toMatchObject([200, { offer }]);
  return readTrade(body);
}
/** An answer's status and body. */
async function answered(response: Promise<Response>) {
  const answer = await response;
  return [answer.status, await answer.json()];
}
async function mine(who: Who) {
  const response = await call(who, "GET", "/v1/game/trades");
  expect(response.status).toBe(200);
  return readTrades(await response.json());
}
const play = (who: Who, ...commands: object[]) =>
  call(who, "POST", "/v1/game/play/critters", {
    player: ids[who],
    commands: commands.map((c, i) => Object.assign({ id: `play-${++keys.made}-${i}` }, c)),
  });

describe("an offer accepted", () => {
  it("swaps critters and items between both players' states at once, and both read the trade", async () => {
    await tune();
    await seed(alice, [critter(alice, 1), critter(alice, 2, "puff", { name: "Bramble", moonlit: true, xp: 900 })], {
      honey: 5,
    });
    await seed(bob, [critter(bob, 1, "digger"), critter(bob, 4, "digger")], { amber: 2 });
    const offer = await made("alice", "bob", [one(2), some("honey", 3)], [one(4), some("amber", 1)]);
    expect(offer.gives).toEqual([
      {
        kind: "critter",
        n: 2,
        critter: { species: "puff", form: "puff", level: levelOf(900), moonlit: true, caught: { by: alice, n: 2 } },
      },
      { kind: "item", item: "honey", count: 3 },
    ]);
    expect([offer.maker.id, offer.taker.id]).toEqual([alice, bob]);

    const trade = await tradedBy("bob", offer.id);
    expect(trade.moved).toEqual([
      {
        kind: "critter",
        from: "maker",
        species: "puff",
        moonlit: true,
        xp: 900,
        caught: { by: alice, n: 2 },
        was: 2,
        now: 5,
      },
      { kind: "item", from: "maker", item: "honey", count: 3 },
      {
        kind: "critter",
        from: "taker",
        species: "digger",
        moonlit: false,
        xp: 100,
        caught: { by: bob, n: 4 },
        was: 4,
        now: 3,
      },
      { kind: "item", from: "taker", item: "amber", count: 1 },
    ]);
    const [a, b] = [await stateOf(alice), await stateOf(bob)];
    expect(a.hollow.map((c) => [c.n, identityOf(c)])).toEqual([
      [1, { by: alice, n: 1 }],
      [3, { by: bob, n: 4 }],
    ]);
    expect(b.hollow.map((c) => [c.n, identityOf(c)])).toEqual([
      [1, { by: bob, n: 1 }],
      [5, { by: alice, n: 2 }],
    ]);
    expect([a.bag.honey, a.bag.amber, b.bag.honey, b.bag.amber]).toEqual([2, 1, 4, 1]);
    expect(b.caught).toEqual(["digger", "puff"]);
    expect(b.hollow.find((c) => c.n === 5)).toEqual({ ...critter(alice, 2, "puff", { moonlit: true, xp: 900 }), n: 5 });

    // The play service holds what was written: each player's own page shows it.
    const page: unknown = await (await call("bob", "GET", "/v1/game/play/critters")).json();
    expect(page).toMatchObject({ state: { hollow: [{ n: 1 }, { n: 5, species: "puff", met: { by: alice, n: 2 } }] } });
    for (const theirs of await Promise.all([mine("alice"), mine("bob")])) {
      expect(theirs.trades).toEqual([trade]);
      expect([theirs.waiting_in, theirs.waiting_out, theirs.today]).toEqual([[], [], 1]);
    }
    expect((await mine("alice")).ended).toEqual([]);
  });

  it("is a gift when the offer takes nothing", async () => {
    await tune();
    await seed(alice, [critter(alice, 1)], { glass: 4 });
    await seed(bob, [critter(bob, 1)]);
    const gift = await made("alice", "bob", [some("glass", 4)], []);
    const trade = await tradedBy("bob", gift.id);
    expect(trade.moved).toEqual([{ kind: "item", from: "maker", item: "glass", count: 4 }]);
    expect([(await stateOf(alice)).bag.glass, (await stateOf(bob)).bag.glass]).toEqual([0, 4]);
  });

  it("is void, saying why, when a side no longer holds what it names, and says so again when asked again", async () => {
    await tune();
    await seed(alice, [critter(alice, 1), critter(alice, 2)]);
    await seed(bob, [critter(bob, 1)], { sap: 1 });
    const offer = await made("alice", "bob", [one(2)], [some("sap", 1)]);
    const freed: unknown = await (await play("alice", { do: "free", n: 2 })).json();
    expect(freed).toMatchObject({ results: [{ notes: [{ t: "freed", n: 2 }] }] });
    const voided = {
      code: "void",
      message: "That offer is void. That critter is not in their hollow.",
      by: "maker",
      why: "no_such_critter",
    };
    expect(await answered(act("bob", offer.id, "accept"))).toEqual([409, voided]);
    expect(await answered(act("bob", offer.id, "accept"))).toEqual([409, voided]);
    const ended = (await mine("alice")).ended;
    expect(ended.map((o) => [o.id, o.status, o.void])).toEqual([
      [offer.id, "void", { code: "no_such_critter", by: "maker" }],
    ]);
    expect((await stateOf(bob)).bag.sap).toBe(1);
  });

  it("is refused for a critter out on a walk, which stays with its holder", async () => {
    await tune();
    await seed(alice, [critter(alice, 1), critter(alice, 2)]);
    await seed(bob, [critter(bob, 1)]);
    const offer = await made("alice", "bob", [one(1)], []);
    expect((await play("alice", { do: "walk", place: "guild-lanes", minutes: 60, sap: 0 })).status).toBe(200);
    expect(await answered(offerTo("alice", "bob", [one(1)], []))).toEqual([
      409,
      { code: "walking", message: "That critter is out on a walk.", by: "maker" },
    ]);
    expect(await answered(act("bob", offer.id, "accept"))).toMatchObject([409, { code: "void", why: "walking" }]);
    expect((await stateOf(alice)).hollow.map((c) => c.n)).toEqual([1, 2]);
  });

  it("runs out after its hours, and cannot be accepted after", async () => {
    await tune({ hours: 48 });
    await seed(alice, [critter(alice, 1)], { honey: 1 });
    await seed(bob, [critter(bob, 1)]);
    const offer = await made("alice", "bob", [some("honey", 1)], []);
    clock.now = T0 + 48 * HOUR;
    expect(await answered(act("bob", offer.id, "accept"))).toEqual([
      409,
      { code: "ended", message: "That offer has run out." },
    ]);
    const theirs = await mine("bob");
    expect([theirs.waiting_in, theirs.ended.map((o) => [o.status, o.ended_at])]).toEqual([
      [],
      [["expired", new Date(T0 + 48 * HOUR).toISOString()]],
    ]);
    expect((await stateOf(bob)).bag.honey).toBe(newState({ now: T0 }).bag.honey);
  });

  it("happens at most as many times a day for a player as tuning says, and again the next day", async () => {
    await tune({ daily: 1 });
    await seed(alice, [critter(alice, 1)], { honey: 5 });
    await seed(bob, [critter(bob, 1)]);
    await seed(erin, [critter(erin, 1)]);
    const first = await made("alice", "bob", [some("honey", 1)], []);
    const second = await made("alice", "erin", [some("honey", 1)], []);
    await tradedBy("bob", first.id);
    expect(await answered(act("erin", second.id, "accept"))).toEqual([
      409,
      { code: "daily_limit", message: "They have finished as many trades today as a day allows.", by: "maker" },
    ]);
    expect((await stateOf(erin)).bag.honey).toBe(newState({ now: T0 }).bag.honey);
    clock.now = T0 + 12 * HOUR;
    await tradedBy("erin", second.id);
    expect((await stateOf(alice)).bag.honey).toBe(3);
  });

  it("retried, or sent twice at once, makes one trade and answers each with it", async () => {
    await tune();
    await seed(alice, [critter(alice, 1)], { honey: 6 });
    await seed(bob, [critter(bob, 1)]);
    const offer = await made("alice", "bob", [some("honey", 2)], []);
    const answers = await Promise.all([act("bob", offer.id, "accept"), act("bob", offer.id, "accept")]);
    const bodies = await Promise.all(answers.map(async (a) => [a.status, await a.json()]));
    expect(bodies[0]).toEqual(bodies[1]);
    expect(bodies[0]?.[0]).toBe(200);
    expect(await tradedBy("bob", offer.id)).toEqual(readTrade(bodies[0]?.[1]));
    expect([(await stateOf(alice)).bag.honey, (await stateOf(bob)).bag.honey]).toEqual([
      4,
      newState({ now: T0 }).bag.honey + 2,
    ]);
    expect((await mine("bob")).trades).toHaveLength(1);
  });

  it("of two offers naming one critter, accepted at once, makes one trade and voids the other", async () => {
    await tune();
    await seed(alice, [critter(alice, 1), critter(alice, 2)]);
    await seed(bob, [critter(bob, 1)]);
    await seed(erin, [critter(erin, 1)]);
    const toBob = await made("alice", "bob", [one(2)], []);
    const toErin = await made("alice", "erin", [one(2)], []);
    const [b, e] = await Promise.all([act("bob", toBob.id, "accept"), act("erin", toErin.id, "accept")]);
    expect([b.status, e.status].toSorted((x, y) => x - y)).toEqual([200, 409]);
    const all = [...(await stateOf(alice)).hollow, ...(await stateOf(bob)).hollow, ...(await stateOf(erin)).hollow];
    expect(all.filter((c) => c.met.by === alice && c.met.n === 2)).toHaveLength(1);
    expect((await mine("alice")).ended.map((o) => o.void?.code)).toEqual(["no_such_critter"]);
  });
});

describe("an offer", () => {
  it("made again with the same id is the same offer", async () => {
    await tune();
    await seed(alice, [critter(alice, 1)], { honey: 1 });
    await seed(bob, [critter(bob, 1)]);
    const first = await offerTo("alice", "bob", [some("honey", 1)], [], "same");
    const again = await offerTo("alice", "bob", [some("honey", 1)], [], "same");
    expect(await again.json()).toEqual(await first.json());
    expect((await mine("bob")).waiting_in).toHaveLength(1);
  });

  it("is refused, in plain words, for what it gets wrong", async () => {
    await tune({ things: 2 });
    await seed(alice, [critter(alice, 1), critter(alice, 2)], { honey: 1 });
    await seed(bob, [critter(bob, 1)]);
    const cases: [Who, Who, Thing[], Thing[], object][] = [
      ["alice", "alice", [some("honey", 1)], [], { code: "self", message: "You cannot trade with yourself." }],
      ["alice", "bob", [], [], { code: "empty", message: "An offer gives or takes something.", by: "maker" }],
      [
        "alice",
        "bob",
        [one(2), one(2)],
        [],
        { code: "twice", message: "An offer names each thing once.", by: "maker" },
      ],
      [
        "alice",
        "bob",
        [one(1), one(2), some("honey", 1)],
        [],
        { code: "too_many_things", message: "A side of an offer names at most 2 things." },
      ],
      [
        "alice",
        "erin",
        [some("honey", 1)],
        [],
        { code: "not_started", message: "They have not picked their first critter.", by: "taker" },
      ],
      [
        "bob",
        "alice",
        [one(7)],
        [],
        { code: "no_such_critter", message: "That critter is not in your hollow.", by: "maker" },
      ],
      [
        "alice",
        "bob",
        [],
        [some("honey", 9)],
        { code: "not_enough", message: "Their bag does not hold that many.", by: "taker" },
      ],
      [
        "alice",
        "bob",
        [],
        [one(1)],
        { code: "last_critter", message: "They would have no critter left.", by: "taker" },
      ],
    ];
    const told = await Promise.all(
      cases.map(async ([who, to, gives, takes]) => [gives, takes, await answered(offerTo(who, to, gives, takes))]),
    );
    expect(told).toEqual(cases.map(([, , gives, takes, said]) => [gives, takes, [409, said]]));
    expect((await mine("bob")).waiting_in).toEqual([]);
  });

  it("names only critters and glass, amber, sap or honey: never clay, Leaf, Coins or a pulled figure", async () => {
    await tune();
    await seed(alice, [critter(alice, 1)], { clay: 5 });
    await seed(bob, [critter(bob, 1)]);
    const things = [
      { kind: "item", item: "clay", count: 1 },
      { kind: "leaf", count: 10 },
      { kind: "coins", count: 10 },
      { kind: "figure", id: "emberkit" },
      { kind: "item", item: "honey", count: 0 },
    ];
    const told = await Promise.all(things.map((thing) => answered(offerTo("alice", "bob", [thing], []))));
    expect(told.map(([status]) => status)).toEqual(things.map(() => 400));
    expect(told.map(([, body]) => body)).toMatchObject(things.map(() => ({ code: "invalid_offer" })));
  });

  it("waits only as many to and from one player as tuning says", async () => {
    await tune({ waiting: 1 });
    await seed(alice, [critter(alice, 1)], { honey: 3 });
    await seed(bob, [critter(bob, 1)], { honey: 3 });
    await seed(erin, [critter(erin, 1)], { honey: 3 });
    await made("alice", "bob", [some("honey", 1)], []);
    expect(await answered(offerTo("alice", "erin", [some("honey", 1)], []))).toEqual([
      409,
      { code: "too_many_waiting", message: "You have 1 offers waiting already.", by: "maker" },
    ]);
    expect(await answered(offerTo("erin", "bob", [some("honey", 1)], []))).toEqual([
      409,
      { code: "too_many_waiting", message: "They have 1 offers waiting already.", by: "taker" },
    ]);
  });

  it("is declined by its taker or withdrawn by its maker, once, and by nobody else", async () => {
    await tune();
    await seed(alice, [critter(alice, 1)], { honey: 3 });
    await seed(bob, [critter(bob, 1)]);
    const declined = await made("alice", "bob", [some("honey", 1)], []);
    const withdrawn = await made("alice", "bob", [some("honey", 1)], []);
    expect(await answered(act("alice", declined.id, "decline"))).toMatchObject([404, { code: "no_such_offer" }]);
    expect(await answered(act("bob", withdrawn.id, "withdraw"))).toMatchObject([404, { code: "no_such_offer" }]);
    expect(await answered(act("erin", declined.id, "accept"))).toMatchObject([404, { code: "no_such_offer" }]);
    const ending = async () => {
      expect(await answered(act("bob", declined.id, "decline"))).toMatchObject([200, { status: "declined" }]);
      expect(await answered(act("alice", withdrawn.id, "withdraw"))).toMatchObject([200, { status: "withdrawn" }]);
    };
    await ending();
    await ending();
    expect(await answered(act("bob", declined.id, "accept"))).toEqual([
      409,
      { code: "ended", message: "That offer was declined." },
    ]);
    expect(await answered(act("bob", withdrawn.id, "accept"))).toEqual([
      409,
      { code: "ended", message: "That offer was withdrawn." },
    ]);
    expect((await mine("bob")).ended.map((o) => o.status)).toEqual(["withdrawn", "declined"]);
  });
});

describe("what another player could trade", () => {
  it("is each critter in their hollow, never with its nickname, and each item they hold, as an offer names them", async () => {
    await tune();
    await seed(alice, [critter(alice, 1)]);
    const bramble = critter(bob, 4, "puff", { name: "Bramble", moonlit: true, xp: 900 });
    await seed(bob, [critter(bob, 1, "digger"), bramble], { amber: 2, sap: 0, honey: 5 });
    const response = await tradeableOf("alice", bob);
    const body: unknown = await response.json();
    expect([response.status, JSON.stringify(body).includes("Bramble")]).toEqual([200, false]);
    const caught = (n: number) => ({ by: bob, n });
    expect(readTradeable(body)).toEqual({
      player: { id: bob, name: expect.any(String) },
      things: [
        {
          kind: "critter",
          n: 1,
          critter: { species: "digger", form: "digger", level: levelOf(100), moonlit: false, caught: caught(1) },
        },
        {
          kind: "critter",
          n: 4,
          critter: { species: "puff", form: "puff", level: levelOf(900), moonlit: true, caught: caught(4) },
        },
        { kind: "item", item: "amber", count: 2 },
        { kind: "item", item: "honey", count: 5 },
      ],
      walking: [],
    });
    // What it lists is what an offer to them may take.
    await made("alice", "bob", [], [one(4), some("honey", 5)]);
  });

  it("lists a critter out on a walk, named in walking, which an offer cannot take until it is home", async () => {
    await tune();
    await seed(alice, [critter(alice, 1)]);
    await seed(bob, [critter(bob, 1), critter(bob, 2)]);
    expect((await play("bob", { do: "walk", place: "guild-lanes", minutes: 60, sap: 0 })).status).toBe(200);
    const listed = readTradeable(await (await tradeableOf("alice", bob)).json());
    expect([listed.things.map((t) => (t.kind === "critter" ? t.n : t.item)), listed.walking]).toEqual([
      [1, 2, "sap", "honey"],
      [1],
    ]);
    expect(await answered(offerTo("alice", "bob", [], [one(1)]))).toMatchObject([
      409,
      { code: "walking", by: "taker" },
    ]);
  });

  it("is refused while trading is shut, for oneself, for one who never started, and for nobody Leaf knows", async () => {
    await seed(alice, [critter(alice, 1)]);
    await seed(bob, [critter(bob, 1)]);
    expect(await answered(tradeableOf("alice", bob))).toEqual([
      409,
      { code: "closed", message: "Trading is not open yet." },
    ]);
    await tune();
    expect((await call("erin", "GET", "/v1/game/play/critters")).status).toBe(200);
    expect(await answered(tradeableOf("alice", alice))).toEqual([
      409,
      { code: "self", message: "You cannot trade with yourself." },
    ]);
    expect(await answered(tradeableOf("alice", erin))).toEqual([
      409,
      { code: "not_started", message: "They have not picked their first critter.", by: "taker" },
    ]);
    const nobody = [404, { code: "no_such_player", message: "Leaf does not know that player" }];
    expect(await answered(tradeableOf("alice", "10000000-0000-0000-0000-0000000000ff"))).toEqual(nobody);
    expect(await answered(tradeableOf("alice", "not-a-player"))).toEqual(nobody);
  });
});

describe("trading", () => {
  it("is shut until tuning opens it: nothing is offered or accepted, though an offer may still end", async () => {
    await seed(alice, [critter(alice, 1)], { honey: 3 });
    await seed(bob, [critter(bob, 1)]);
    const closed = [409, { code: "closed", message: "Trading is not open yet." }];
    expect(await answered(offerTo("alice", "bob", [some("honey", 1)], []))).toEqual(closed);
    expect((await mine("alice")).open).toBe(false);
    await tune();
    const offer = await made("alice", "bob", [some("honey", 1)], []);
    const other = await made("alice", "bob", [some("honey", 1)], []);
    await tune({ open: false });
    expect(await answered(act("bob", offer.id, "accept"))).toEqual(closed);
    expect(await answered(act("alice", other.id, "withdraw"))).toMatchObject([200, { status: "withdrawn" }]);
    expect((await stateOf(alice)).bag.honey).toBe(3);
  });

  it("is for everyone who plays: a player outside the guild trades with a member, either way round", async () => {
    await tune();
    await seed(alice, [critter(alice, 1)], { honey: 3 });
    await seed(carol, [critter(carol, 1)], { glass: 3 }, true);
    const guestOf = async (player: PlayerId) => {
      const [row] = await leaf.query(
        (sql) =>
          sql<{
            readonly guest: number;
          }>`SELECT guest FROM play_state WHERE player_id = ${player} AND game = 'critters'`,
      );
      return row?.guest;
    };
    const fromCarol = await made("carol", "alice", [some("glass", 2)], []);
    await tradedBy("alice", fromCarol.id);
    expect([await guestOf(carol), await guestOf(alice)]).toEqual([1, 0]);
    const fromAlice = await made("alice", "carol", [some("honey", 2)], []);
    await tradedBy("carol", fromAlice.id);
    expect([await guestOf(alice), await guestOf(carol)]).toEqual([0, 1]);
    const [a, c] = [await stateOf(alice), await stateOf(carol)];
    expect([a.bag.glass, a.bag.honey, c.bag.glass, c.bag.honey]).toEqual([
      2,
      1,
      1,
      newState({ now: T0 }).bag.honey + 2,
    ]);
  });

  it("forgets an offer 30 days after it ended without a trade, and keeps a trade and its offer for good", async () => {
    await tune({ waiting: 20 });
    await seed(alice, [critter(alice, 1)], { honey: 9 });
    await seed(bob, [critter(bob, 1)]);
    const offers = async () => {
      const rows = await leaf.query((sql) => sql<{ readonly id: number }>`SELECT id FROM trade_offers ORDER BY id`);
      return rows.map((r) => r.id);
    };
    const declined = await made("alice", "bob", [some("honey", 1)], []);
    expect(await answered(act("bob", declined.id, "decline"))).toMatchObject([200, { status: "declined" }]);
    const traded = await made("alice", "bob", [some("honey", 1)], []);
    const trade = await tradedBy("bob", traded.id);
    const ranOut = await made("alice", "bob", [some("honey", 1)], []);
    clock.now = T0 + 2 * DAY;
    const withdrawn = await made("alice", "bob", [some("honey", 1)], []);
    expect(await answered(act("alice", withdrawn.id, "withdraw"))).toMatchObject([200, { status: "withdrawn" }]);
    const waiting = await made("alice", "bob", [some("honey", 1)], []);

    clock.now = T0 + 31 * DAY;
    await mine("alice");
    // Declined 31 days ago: gone. Withdrawn 29 days ago, and run out 29 days ago (48 hours after it was made): kept.
    expect(await offers()).toEqual([traded.id, ranOut.id, withdrawn.id, waiting.id]);

    clock.now = T0 + 365 * DAY;
    await mine("bob");
    expect(await offers()).toEqual([traded.id]);
    expect((await mine("bob")).trades).toEqual([trade]);
  });

  it("never names the ledger, Coins, the pulls or the town's items in its code", () => {
    const src = join(import.meta.dir, "..", "src");
    const files = [
      ...readdirSync(join(src, "trade")).map((f) => join(src, "trade", f)),
      join(src, "http", "routes", "trades.ts"),
    ];
    for (const file of files) {
      const from = [...readFileSync(file, "utf8").matchAll(/from\s+"([^"]+)"/g)].map(([, path]) => path ?? "");
      expect([file, from.filter((path) => /ledger|coins|pulls|items|purchases|raid/.test(path))]).toEqual([file, []]);
    }
  });
});

const BAG = { ...newState({ now: T0 }).bag, glass: 4, amber: 2, sap: 4, honey: 4 };
const byText = (x: string, y: string) => x.localeCompare(y);

/** Small dice for the property run, seeded so a failing run can be run again. */
function dice(from: number) {
  let s = from >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const below = (n: number) => Math.floor(next() * n);
  return { next, below, pick: <T>(list: readonly T[]): T | undefined => list[below(list.length)] };
}

describe("over many runs of offers, accepts, ends and play in any order", () => {
  it("no critter is ever in two hollows or lost, and bags change only by what walks find", async () => {
    const players = ["alice", "bob", "erin"] as const;
    const STRETCH_ITEMS = ["glass", "amber", "sap", "honey"] as const;
    let trades = 0;
    let walks = 0;
    const statesNow = async () =>
      new Map(await Promise.all(players.map(async (who) => [who, await stateOf(ids[who])] as const)));
    await inTurn([11, 23, 37, 41], async (run) => {
      leaf = fresh().leaf;
      const roll = dice(run);
      await tune({ daily: 1000, waiting: 20 });
      const fourEach = (who: Who) => [1, 2, 3, 4].map((n) => critter(ids[who], n, n % 2 === 0 ? "puff" : "fern"));
      await Promise.all(players.map((who) => seed(ids[who], fourEach(who), BAG)));
      const everyone: Identity[] = players.flatMap((who) => [1, 2, 3, 4].map((n) => ({ by: ids[who], n })));
      const start = Object.fromEntries(STRETCH_ITEMS.map((item) => [item, players.length * BAG[item]]));
      const welcomed = Object.fromEntries(STRETCH_ITEMS.map((item) => [item, 0]));
      const offers: number[] = [];
      let states: ReadonlyMap<Who, State> = await statesNow();

      const step = async () => {
        const kind = roll.next();
        const who = roll.pick(players) ?? "alice";
        const mineNow = states.get(who)?.hollow.map((c) => c.n) ?? [];
        if (kind < 0.35) {
          const to = roll.pick(players.filter((p) => p !== who)) ?? "bob";
          const theirs = states.get(to)?.hollow.map((c) => c.n) ?? [];
          const side = (ns: readonly number[]): Thing[] => [
            ...(roll.next() < 0.7 ? [one(roll.pick(ns) ?? 9)] : []),
            ...(roll.next() < 0.5 ? [some(roll.pick(STRETCH_ITEMS) ?? "honey", 1 + roll.below(3))] : []),
          ];
          const response = await offerTo(who, to, side(mineNow), roll.next() < 0.6 ? side(theirs) : []);
          if (response.status === 200) offers.push(readOffer(await response.json()).id);
          return;
        }
        const offer = roll.pick(offers);
        if (kind < 0.65 && offer !== undefined) {
          const response = await act(roll.pick(players) ?? "bob", offer, "accept");
          if (response.status === 200) trades++;
          return;
        }
        if (kind < 0.72 && offer !== undefined) {
          await act(roll.pick(players) ?? "bob", offer, roll.next() < 0.5 ? "decline" : "withdraw");
          return;
        }
        const command = roll.pick([
          { do: "walk", place: "guild-lanes", minutes: 15, sap: roll.below(2) },
          { do: "home" },
          { do: "party", ns: mineNow.slice(0, 1 + roll.below(2)) },
          { do: "name", n: roll.pick(mineNow) ?? 1, name: "Bo" },
        ]);
        const response = await play(who, command ?? { do: "home" });
        const body: unknown = await response.json();
        if (JSON.stringify(body).includes('"t":"set_off"')) walks++;
        for (const found of foundOnWalksHome(body)) welcomed[found] = (welcomed[found] ?? 0) + 1;
      };

      await inTurn(
        Array.from({ length: 30 }, (_, batch) => batch),
        async (batch) => {
          await Promise.all(Array.from({ length: 1 + roll.below(3) }, step));
          clock.now += roll.next() < 0.05 ? 49 * HOUR : roll.below(20) * MINUTE;
          states = await statesNow();
          const all = [...states.values()];
          const held = all.flatMap((s) => s.hollow.map((c) => `${c.met.by}:${c.met.n}`));
          const caught = everyone.map((c) => `${c.by}:${c.n}`);
          expect([run, batch, held.toSorted(byText)]).toEqual([run, batch, caught.toSorted(byText)]);
          for (const item of STRETCH_ITEMS) {
            const onWalks = all.flatMap((s) => s.walk?.stretches ?? []).filter((x) => x.found === item).length;
            const carried = item === "sap" ? all.reduce((sum, s) => sum + (s.walk?.sap ?? 0), 0) : 0;
            const inBags = all.reduce((sum, s) => sum + s.bag[item], 0);
            expect([run, batch, item, inBags + carried]).toEqual([
              run,
              batch,
              item,
              (start[item] ?? 0) + (welcomed[item] ?? 0) + onWalks,
            ]);
          }
        },
      );
    });
    expect([trades > 10, walks > 10]).toEqual([true, true]);
  });
});

/** What the walks welcomed home by a play batch had found, one entry a find. */
function foundOnWalksHome(body: unknown): string[] {
  const read = Schema.decodeUnknownOption(
    Schema.Struct({
      results: Schema.Array(
        Schema.Union([
          Schema.Struct({
            notes: Schema.Array(
              Schema.Union([
                Schema.Struct({
                  t: Schema.Literal("home"),
                  walk: Schema.Struct({
                    stretches: Schema.Array(Schema.Struct({ found: Schema.optional(Schema.String) })),
                  }),
                }),
                Schema.Struct({ t: Schema.String }),
              ]),
            ),
          }),
          Schema.Struct({ refused: Schema.String }),
        ]),
      ),
    }),
  )(body);
  if (Option.isNone(read)) return [];
  return read.value.results.flatMap((r) =>
    "notes" in r ? r.notes.flatMap((n) => ("walk" in n ? n.walk.stretches.flatMap((x) => x.found ?? []) : [])) : [],
  );
}
