import { expect, test } from "bun:test";

import { playerId, type StreetInput, visitRoom } from "@sequoia-leaf/core";
import { seedOf, SIT } from "@sequoia-leaf/core/poses.ts";
import { shopTrail } from "@sequoia-leaf/country/city/walk.ts";
import { WEST_GATE } from "@sequoia-leaf/world/city";
import { Effect, Schema } from "effect";

import { keepers } from "../src/world/keepers.ts";
import { WorldRegions } from "../src/world/regions.ts";
import { LiveClient } from "./live-client.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const first = playerId("10000000-0000-0000-0000-000000000001");
const second = playerId("10000000-0000-0000-0000-000000000002");
const x = WEST_GATE.x * 16,
  y = WEST_GATE.y * 16;

const feetOf = (p: unknown) => {
  if (!p || typeof p !== "object" || !("x" in p) || typeof p.x !== "number" || !("y" in p) || typeof p.y !== "number")
    throw Error("No feet");
  return { x: p.x, y: p.y };
};
const last = (who: LiveClient) => who.texts.findLast((m) => m.t === "street")?.state;
const fight = Schema.decodeUnknownSync(
  Schema.Struct({
    field: Schema.Struct({
      self: Schema.Struct({ tag: Schema.Int, life: Schema.Number, pvp: Schema.optional(Schema.Number) }),
      challenge: Schema.optional(Schema.Struct({ kind: Schema.String, tag: Schema.Int })),
      place: Schema.optional(Schema.Int),
    }),
  }),
);

async function pair(dressed = false) {
  const { fetcher } = fakeBackend({
    first: () => Response.json(sessionOf(first, "Pine")),
    second: () => Response.json(sessionOf(second, "Juniper")),
  });
  const leaf = testLeaf({ now: Date.UTC(2026, 10, 5) }, fetcher, { worldOpen: true }, { testClock: true });
  const server = await leaf.serve();
  if (dressed) {
    // This is the journal written before research and production arrived.
    const journal = JSON.stringify({
      book: {
        made: ["mallet", "canvas", "work"],
        outfit: { weapon: "mallet", coat: "canvas", boots: "work" },
        samples: { burr: 0, moth: 0, hart: 0, bell: 0 },
      },
      hat: null,
      met: [],
      supper: false,
      tune: false,
      parking: null,
    });
    await leaf.query(
      (sql) => sql`INSERT INTO works_travellers(player_id,journal) VALUES (${first},${journal}),(${second},${journal})`,
    );
  }
  const open = async (cookie: string) => {
    const client = await LiveClient.open(server.origin, { origin: "https://leaf.seqwawa.com", cookie });
    await client.welcome();
    return client;
  };
  const one = await open("first");
  const two = await open("second");
  let seq = 0;
  const press = (who: LiveClient, input: StreetInput) => who.send({ t: "street", seq: ++seq, input });
  const settle = () => Promise.all([one.settled(), two.settled()]);
  const pass = async (ms: number) => {
    await settle();
    await leaf.adjust(ms);
    await settle();
  };
  const close = async () => {
    one.close();
    two.close();
    await server.close();
    await leaf.dispose();
  };
  return { one, two, leaf, press, pass, close };
}

test("a vacant site stays walkable until another yard takes it, then the traveller steps out at its gate", async () => {
  const { one, press, leaf, pass, close } = await pair();
  try {
    await one.join(visitRoom("works", first));
    press(one, { kind: "begin" });
    await pass(250);
    const { site, land } = await leaf.run(
      WorldRegions.use((r) => Effect.succeed({ site: r.now()?.world.sites[7], land: r.terrain(0) })),
    );
    if (!site || !land?.sites) throw Error("No home by the gate");
    const dx = site.faces === "e" ? -16 : site.faces === "w" ? 16 : 0,
      dy = site.faces === "n" ? 16 : site.faces === "s" ? -16 : 0;
    const edge = { x: Math.floor(site.gate.x) * 16 + 8, y: Math.floor(site.gate.y) * 16 + 8 };
    const inside = { x: edge.x + dx * 4, y: edge.y + dy * 4 };
    press(one, { kind: "travel", ...inside });
    await pass(31000);
    expect(feetOf(last(one))).toEqual(inside);
    await leaf.query((sql) => sql`INSERT INTO world_homes(site,player_id,moved_at) VALUES (${site.id},${second},0)`);
    await pass(5500);
    const door = feetOf(last(one));
    expect(door).toEqual({ x: edge.x - dx, y: edge.y - dy });
    expect(
      one.texts.some(
        (m) =>
          m.t === "street" &&
          !!m.state &&
          typeof m.state === "object" &&
          "held" in m.state &&
          Array.isArray(m.state.held) &&
          m.state.held.includes(site.id),
      ),
    ).toBeTrue();
    press(one, { kind: "travel", ...inside });
    await pass(1800);
    const blocked = feetOf(last(one));
    const indexOf = (p: { x: number; y: number }) => Math.floor(p.y / 16) * land.size + Math.floor(p.x / 16);
    expect(land.sites[indexOf(inside)]).toBe(site.id + 1);
    expect(land.sites[indexOf(blocked)]).toBe(0);
    expect(Math.hypot(blocked.x - inside.x, blocked.y - inside.y)).toBeGreaterThan(16);
  } finally {
    await close();
  }
});

test("a printer checks the whole job upstairs, even when the walker has a previous postal receipt", async () => {
  const { one, two, press, pass, leaf, close } = await pair();
  const finish = (player: typeof first, town: number, shop: number, moves: number[]) =>
    leaf.run(
      Effect.flatMap(keepers, ({ change }) =>
        change(player, { action: "finish", town, shop, moves }, Date.UTC(2026, 10, 5)),
      ),
    );
  try {
    await leaf.query(
      (sql) => sql`INSERT INTO world_homes(site,player_id,moved_at) VALUES (0,${first},0),(1,${second},0)`,
    );
    await leaf.query((sql) => sql`INSERT INTO post_received(town,received) VALUES(0,3),(1,3)`);
    await one.join(visitRoom("works", first));
    await two.join(visitRoom("works", second));
    for (const who of [one, two]) press(who, { kind: "begin" });
    await pass(250);
    press(one, { kind: "tap", x: x - 44, y: y + 14 });
    await pass(1200);
    expect(last(one)).toMatchObject({ line: { who: "West Gate" } });
    press(one, { kind: "reply", index: 1 });
    await pass(250);
    expect(last(one)).toMatchObject({
      line: { choices: expect.arrayContaining([expect.objectContaining({ link: { id: "orders", index: 0 } })]) },
    });
    const run = [0, 0, 1, 2, 2];
    expect(await finish(second, 0, 0, run)).toEqual({ refused: "away" });
    expect(await finish(first, 1, 0, [0, 1, 2, 2])).toEqual({ refused: "away" });
    await leaf.query((sql) => sql`INSERT INTO market_stop(player_id,town,arrives_at) VALUES(${first},0,0)`);
    expect(await finish(first, 0, 0, run)).toEqual({ refused: "away" });
    press(one, { kind: "track", index: shopTrail("books") });
    await pass(23000);
    expect(last(one)).toMatchObject({ room: "books", floor: 0 });
    press(one, { kind: "tap", x: 1881.5 * 16, y: 1775 * 16 });
    await pass(1700);
    expect(last(one)).toMatchObject({ room: "books", floor: 1 });
    press(one, { kind: "tap", x: 1884 * 16, y: 1775.25 * 16 });
    await pass(1900);
    expect(last(one)).toMatchObject({ line: { who: "Finn", choices: [{ label: "Run the press" }] } });
    press(one, { kind: "reply", index: 0 });
    await pass(200);
    expect(last(one)).toMatchObject({ line: { work: { town: 0, shop: 0, moves: [] } } });
    expect(await finish(first, 0, 0, run)).toEqual({ refused: "away" });
    for (const index of run) press(one, { kind: "reply", index });
    await pass(320);
    expect(last(one)).toMatchObject({ line: { work: { town: 0, shop: 0, moves: run } } });
    expect(await finish(first, 0, 0, run)).toEqual({ earned: [{ town: 0, shop: 0 }], hung: null });
    press(one, { kind: "close" });
    await pass(250);
    expect(await finish(first, 0, 1, [3, 0])).toEqual({ refused: "away" });
  } finally {
    await close();
  }
});

test("the inn band checks each note upstairs, then awards just its own sign to the player who played", async () => {
  const { one, two, press, pass, leaf, close } = await pair();
  const tune = [0, 1, 2, 1, 3, 0];
  const claim = (player: typeof first, shop = 6, moves = tune) =>
    leaf.run(
      Effect.flatMap(keepers, ({ change }) =>
        change(player, { action: "finish", town: 0, shop, moves }, Date.UTC(2026, 10, 5)),
      ),
    );
  const reply = async (index: number) => {
    press(one, { kind: "reply", index });
    await pass(160);
  };
  try {
    await leaf.query(
      (sql) => sql`INSERT INTO world_homes(site,player_id,moved_at) VALUES (0,${first},0),(1,${second},0)`,
    );
    await leaf.query((sql) => sql`INSERT INTO post_received(town,received) VALUES(0,13)`);
    await one.join(visitRoom("works", first));
    await two.join(visitRoom("works", second));
    for (const user of [one, two]) press(user, { kind: "begin" });
    await pass(250);
    press(one, { kind: "use" });
    await pass(2100);
    const climb = async (floor: number) => {
      press(one, { kind: "tap", x: 1968.3 * 16, y: 1805.5 * 16 });
      await pass(1900);
      expect(last(one)).toMatchObject({ room: "inn", floor });
    };
    await climb(1);
    await climb(2);
    press(one, { kind: "tap", x: 1966 * 16, y: 1806 * 16 });
    await pass(1900);
    expect(last(one)).toMatchObject({
      line: { who: "Bea", choices: expect.arrayContaining([{ label: "Play a tune" }]) },
    });
    await reply(2);
    expect(last(one)).toMatchObject({ line: { work: { town: 0, shop: 6, moves: [] } } });
    await reply(1);
    expect(last(one)).toMatchObject({ line: { work: { moves: [] } } });
    expect(await claim(first)).toEqual({ refused: "away" });
    for (const index of tune) press(one, { kind: "reply", index });
    await pass(420);
    expect(last(one)).toMatchObject({ line: { work: { town: 0, shop: 6, moves: tune } } });
    expect(last(two)).toMatchObject({ line: null });
    expect(await claim(second)).toEqual({ refused: "away" });
    expect(await claim(first, 1, [3, 0])).toEqual({ refused: "away" });
    expect(await claim(first, 6, [0])).toEqual({ refused: "unfinished" });
    expect(await claim(first)).toEqual({ earned: [{ town: 0, shop: 6 }], hung: null });
  } finally {
    await close();
  }
});

test("the hall sends only a reading key to the person standing at the sign", async () => {
  const { one, two, press, pass, close } = await pair();
  try {
    await one.join(visitRoom("works", first));
    await two.join(visitRoom("works", second));
    for (const who of [one, two]) press(who, { kind: "begin" });
    await pass(250);
    for (const who of [one, two]) press(who, { kind: "track", index: shopTrail("assembly") });
    await pass(13500);
    expect(last(one)).toMatchObject({ room: "assembly", floor: 0, others: [{ player: second }], line: null });
    press(one, { kind: "use" });
    await pass(1800);
    expect(last(one)).toMatchObject({ line: { object: true, reading: "thanks", text: "", choices: [] } });
    expect(last(two)).toMatchObject({ room: "assembly", floor: 0, others: [{ player: first }], line: null });
    expect(JSON.stringify(last(two))).not.toContain("reading");
    press(one, { kind: "close" });
    await pass(250);
    expect(last(one)).toMatchObject({ line: null });
  } finally {
    await close();
  }
});
test("two Works links meet on the street and on the same inn floor, with private conversations", async () => {
  const { one, two, pass, press, close } = await pair();
  try {
    await one.join(visitRoom("works", second));
    press(one, { kind: "begin" });
    await pass(100);
    expect(last(one)).toBeUndefined();
    await one.join(visitRoom("works", first));
    await two.join(visitRoom("works", second));
    press(one, { kind: "begin" });
    press(two, { kind: "begin" });
    await pass(180);
    expect(last(one)).toMatchObject({ x, y, room: null, others: [{ player: second, seed: seedOf("Juniper"), x, y }] });
    expect(JSON.stringify(last(one))).not.toContain("Juniper");
    // Tapping a door only starts a route. An out-of-context reply cannot produce a visit.
    press(one, { kind: "reply", index: 0 });
    press(one, { kind: "use" });
    await pass(200);
    expect(last(one)).toMatchObject({ room: null, line: null, hat: null });
    const moving = last(one);
    if (!moving || typeof moving !== "object" || !("y" in moving) || typeof moving.y !== "number")
      throw Error("No feet");
    expect(moving.y).toBeWithin(y - 24, y);
    await pass(1700);
    expect(last(one)).toMatchObject({ room: "inn", floor: 0, others: [] });
    expect(last(two)).toMatchObject({ room: null, others: [] });
    press(one, { kind: "use" });
    press(two, { kind: "use" });
    await pass(2200);
    expect(last(one)).toMatchObject({ line: { who: "Nell" }, others: [{ player: second }] });
    expect(last(two)).toMatchObject({ line: null, others: [{ player: first }] });
    press(one, { kind: "reply", index: 0 });
    await pass(150);
    expect(last(one)).toMatchObject({ line: { who: "Nell", text: expect.stringContaining("Bea") } });
    press(one, { kind: "close" });
    press(one, { kind: "tap", x: 1968.3 * 16, y: 1805.5 * 16 });
    await pass(2000);
    expect(last(one)).toMatchObject({ room: "inn", floor: 1, others: [] });
    expect(last(two)).toMatchObject({ room: "inn", floor: 0, others: [] });
    press(two, { kind: "tap", x: 1968.3 * 16, y: 1805.5 * 16 });
    await pass(2000);
    expect(last(two)).toMatchObject({ room: "inn", floor: 1, others: [{ player: first }] });
    press(one, { kind: "end" });
    await pass(200);
    expect(last(two)).toMatchObject({ others: [] });
    press(two, { kind: "end" });
    press(one, { kind: "begin" });
    press(two, { kind: "begin" });
    await pass(170);
    const bench = { kind: "tap", x: x + 71, y: y - 10 } as const;
    press(one, bench);
    await pass(1900);
    expect(last(one)).toMatchObject({ seat: { x: x + 71, y: y - 4 } });
    expect(last(two)).toMatchObject({ others: [{ player: first, pose: SIT, x: x + 71, y: y - 4 }] });
    press(two, bench);
    await pass(1900);
    expect(last(two)).toMatchObject({ seat: null, line: { object: true } });
    press(one, { kind: "end" });
    press(two, { kind: "close" });
    press(two, bench);
    await pass(300);
    expect(last(two)).toMatchObject({ seat: { x: x + 71, y: y - 4 } });
    press(two, { kind: "steer", x: 0, y: 1 });
    await pass(200);
    expect(last(two)).toMatchObject({ seat: null });
  } finally {
    await close();
  }
}, 20000);

test("only the holder can set out from a yard gate, with a working road back to it", async () => {
  const { one, two, press, pass, leaf, close } = await pair();
  try {
    await leaf.query((sql) => sql`INSERT INTO world_homes(site,player_id,moved_at) VALUES (0,${first},0)`);
    await one.join(visitRoom("works", first));
    await two.join(visitRoom("works", second));
    for (const user of [one, two]) press(user, { kind: "depart", index: 0 });
    await pass(350);
    const home = feetOf(last(one));
    expect(home).not.toEqual({ x, y });
    expect(feetOf(last(two))).toEqual({ x, y });
    press(one, { kind: "steer", x: 0, y: -1 });
    await pass(350);
    expect(feetOf(last(one))).not.toEqual(home);
    press(one, { kind: "gate", index: 0 });
    await pass(1600);
    expect(feetOf(last(one))).toEqual(home);
  } finally {
    await close();
  }
}, 20000);

test("the same two visitors can decline a duel, spar on open ground and put their weapons away", async () => {
  const { one, two, press, pass, close } = await pair(true);
  const blow = { kind: "strike", x: 0, y: 0 } as const;
  const end = { kind: "challenge", index: 0 } as const;
  try {
    await one.join(visitRoom("works", first));
    await two.join(visitRoom("works", second));
    for (const user of [one, two]) press(user, { kind: "begin" });
    await pass(250);
    const offer = { kind: "challenge", index: fight(last(two)).field.self.tag } as const;
    const accept = { kind: "challenge", index: fight(last(one)).field.self.tag } as const;
    press(one, offer);
    await pass(250);
    expect(fight(last(two)).field.challenge).toBeUndefined();
    for (const user of [one, two]) press(user, { kind: "track", index: 0 });
    await pass(15500);
    expect(fight(last(one)).field.challenge).toEqual({ kind: "ask", tag: offer.index });
    press(one, offer);
    await pass(200);
    expect(fight(last(two)).field.challenge).toEqual({ kind: "answer", tag: accept.index });
    press(two, end);
    press(one, blow);
    await pass(400);
    expect(fight(last(two)).field.self.life).toBe(100);
    expect(fight(last(one)).field.challenge).toBeUndefined();
    await pass(2200);
    press(one, offer);
    await pass(200);
    press(two, accept);
    await pass(200);
    expect(fight(last(two)).field.challenge?.kind).toBe("spar");
    press(one, blow);
    await pass(1900);
    expect(fight(last(two)).field.self.life).toBe(100);
    press(one, blow);
    await pass(400);
    expect(fight(last(two)).field.self.life).toBe(82);
    press(two, end);
    await pass(200);
    expect(fight(last(two)).field.self.life).toBe(100);
    expect(fight(last(one)).field.self.pvp).toBeUndefined();
  } finally {
    await close();
  }
}, 20000);

test("red flags give both arrivals time to turn back and protect the path home", async () => {
  const { one, two, press, pass, close } = await pair(true);
  const blow = { kind: "strike", x: 0, y: 0 } as const;
  try {
    await one.join(visitRoom("works", first));
    await two.join(visitRoom("works", second));
    for (const user of [one, two]) press(user, { kind: "begin" });
    await pass(300);
    for (const user of [one, two]) press(user, { kind: "track", index: 2 });
    await pass(60000);
    for (const user of [one, two]) press(user, { kind: "use" });
    await pass(450);
    expect(last(two)).toMatchObject({ line: { choices: expect.arrayContaining([{ label: "Enter open PvP" }]) } });
    for (const user of [one, two]) press(user, { kind: "reply", index: 0 });
    await pass(1200);
    expect(fight(last(two)).field.place).toBe(2);
    expect(fight(last(two)).field.self.pvp).toBeDefined();
    press(one, blow);
    await pass(380);
    expect(fight(last(two)).field.self.life).toBe(100);
    await pass(2000);
    const before = fight(last(two)).field.self.life;
    press(one, blow);
    await pass(340);
    expect(fight(last(two)).field.self.life).toBe(before - 18);
    press(two, { kind: "track", index: 2 });
    await pass(4500);
    expect(fight(last(two)).field.self.pvp).toBeUndefined();
    expect(fight(last(two)).field.place).toBeUndefined();
  } finally {
    await close();
  }
}, 20000);
