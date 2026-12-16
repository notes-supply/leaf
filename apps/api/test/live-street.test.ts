import { expect, test } from "bun:test";

import { playerId, type StreetInput, visitRoom } from "@sequoia-leaf/core";
import { seedOf, SIT } from "@sequoia-leaf/core/poses.ts";
import { apron, BAY } from "@sequoia-leaf/country/city/buggy.ts";
import { create, FACTORY } from "@sequoia-leaf/factory";
import { WEST_GATE } from "@sequoia-leaf/world/city";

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

async function pair() {
  const { fetcher } = fakeBackend({
    first: () => Response.json(sessionOf(first, "Pine")),
    second: () => Response.json(sessionOf(second, "Juniper")),
  });
  const leaf = testLeaf({ now: Date.UTC(2026, 10, 5) }, fetcher, { worldOpen: true }, { testClock: true });
  const server = await leaf.serve();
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

test("a completed ridge, one personal buggy and another member seeing it move and park", async () => {
  const { one, two, leaf, pass, press, close } = await pair();
  const home = FACTORY.encode(create({ tier: 8, seed: 5 }));
  const waiting = FACTORY.encode(create({ tier: 7, seed: 6 }));
  const workshop = { kind: "tap", x: BAY.x, y: BAY.y - 20 } as const;
  const say = { kind: "reply", index: 0 } as const;
  const wheel = { kind: "wheel", x: 0, y: -1 } as const;
  const key = apron("Cherry");
  try {
    await leaf.query(
      (sql) => sql`INSERT INTO play_state (player_id,game,rev,state,updated_at) VALUES
      (${first},'works',1,${home},0),(${second},'works',1,${waiting},0)`,
    );
    await one.join(visitRoom("works", first));
    await two.join(visitRoom("works", second));
    for (const user of [one, two]) {
      press(user, { kind: "begin" });
      press(user, wheel);
      press(user, say);
      press(user, workshop);
    }
    await pass(4200);
    expect(last(two)).toMatchObject({ line: { who: "Winnie", text: expect.stringContaining("Tier 7") } });
    expect(last(one)).toMatchObject({ line: { who: "Winnie", replies: expect.arrayContaining(["Fit the engine"]) } });
    for (const user of [one, two]) press(user, say);
    await pass(160);
    for (const user of [one, two]) press(user, { kind: "reply", index: 2 });
    await pass(260);
    expect(last(two)).not.toHaveProperty("car");
    expect(last(one)).toMatchObject({ car: { ...key, driving: false } });
    press(one, { kind: "route", index: 0 });
    await pass(900);
    expect(last(one)).toMatchObject({ car: { driving: true } });
    press(one, wheel);
    await pass(400);
    const driving = feetOf(last(one));
    expect(driving.x).toBeGreaterThan(key.x + 20);
    expect(last(two)).toMatchObject({ others: [{ player: first, driving: { paint: "Cherry" } }] });
    press(one, { kind: "use" });
    await pass(600);
    const out = last(one);
    if (!out || typeof out !== "object" || !("car" in out)) throw Error("No buggy");
    const parked = feetOf(out.car);
    expect(out.car).toMatchObject({ speed: 0, driving: false, paint: "Cherry" });
    expect(last(two)).toMatchObject({ parked: [{ ...parked, paint: "Cherry" }] });
    press(two, { kind: "close" });
    press(two, { kind: "tap", ...parked });
    await pass(1800);
    expect(last(two)).not.toHaveProperty("car");
    press(one, { kind: "use" });
    await pass(800);
    expect(last(one)).toMatchObject({ car: { driving: true } });
    press(one, { kind: "end" });
    await pass(100);
    press(one, { kind: "begin" });
    await pass(300);
    expect(last(one)).toMatchObject({ car: { ...key, driving: false }, x, y });
    const rows = await leaf.query((sql) => sql`SELECT player_id AS owner,paint FROM works_buggies`);
    expect(rows).toEqual([{ owner: first, paint: "Cherry" }]);
    const old = await leaf.query((sql) => sql`SELECT state FROM play_state WHERE game='works' AND player_id=${first}`);
    expect(old).toEqual([{ state: home }]);
  } finally {
    await close();
  }
}, 20000);
