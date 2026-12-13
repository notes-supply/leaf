import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { playerId } from "@sequoia-leaf/core";
import {
  build,
  check,
  create,
  FACTORY,
  here,
  kind,
  LAND,
  play,
  readCommand,
  readView,
  stepTo,
  TRACK_IDS,
  type Yard,
} from "@sequoia-leaf/factory";
import { launched, raised } from "@sequoia-leaf/factory/test/longroadyard.ts";
import { Schema } from "effect";

import { asPage, fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const T0 = Date.UTC(2026, 11, 6, 12);
const ORIGIN = "https://leaf.seqwawa.com";
const clock = { now: T0 };
let services: ReturnType<typeof testLeaf>;
let app: ReturnType<(typeof services)["app"]>;

beforeEach(() => {
  clock.now = T0;
  const fake = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")) });
  services = testLeaf(clock, fake.fetcher);
  app = services.app();
});
afterEach(async () => {
  await app.dispose();
  await services.dispose();
});

function send(method: string, path: string, body?: Record<string, unknown>): Promise<Response> {
  return Promise.resolve(
    app.request(path, {
      method,
      headers: { Cookie: "seq_session=alice-token", Origin: ORIGIN, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(asPage(path, { player: alice, ...body })) }),
    }),
  );
}

const Answered = Schema.Struct({
  rev: Schema.Number,
  results: Schema.Array(
    Schema.Union([
      Schema.Struct({ id: Schema.String, notes: Schema.Array(Schema.Unknown) }),
      Schema.Struct({ id: Schema.String, refused: Schema.String }),
    ]),
  ),
});
async function batch(commands: readonly Record<string, unknown>[]) {
  const response = await send("POST", "/v1/game/play/works", { commands });
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(Answered)(await response.json());
}

async function kept(): Promise<Yard> {
  const [row] = await services.query(
    (sql) => sql<{ state: string }>`SELECT state FROM play_state WHERE player_id = ${alice} AND game = 'works'`,
  );
  const y = row && FACTORY.decode(row.state);
  if (!y) throw new Error("no yard kept");
  return y;
}

async function keep(w: Yard): Promise<number> {
  Object.assign(w, { at: clock.now, seen: here(w) });
  await services.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${alice}, 'works', 1, ${FACTORY.encode(w)}, ${clock.now})
    `,
  );
  const opened = await send("GET", "/v1/game/play/works");
  expect(opened.status).toBe(200);
  const view = readView(Schema.decodeUnknownSync(Schema.Struct({ state: Schema.Unknown }))(await opened.json()).state);
  if (!view) throw new Error("not a yard");
  return view.clock;
}

const tenth = (tier: 10 | 11, ever?: readonly number[]): Yard => launched(create({ seed: 5, tier }), ever);

function padIn(y: Yard): readonly [number, number] {
  const [x0, z0] = LAND.origin;
  for (let z = z0; z < z0 + 12; z++)
    for (let x = x0; x < x0 + 16; x++) if (build(y, kind("launchpad"), x, z, 0, Infinity).ok) return [x, z];
  throw new Error("no room for a launch pad");
}

const ledger = async (): Promise<unknown> => [
  await services.query(
    (sql) => sql`SELECT amount, key FROM coin_entries WHERE player_id = ${alice} AND game = 'works' ORDER BY id`,
  ),
  await services.query(
    (sql) => sql`SELECT kind, data FROM activity WHERE player_id = ${alice} AND game = 'works' ORDER BY id`,
  ),
];

const launchesOf = (y: Yard): number[][] => [[...y.launches.ever], [...y.launches.spent], [...y.launches.levels]];

it("pays for the island once even after a retry, with the same rocket log and check as the page", async () => {
  const y = tenth(11);
  y.till = 1_000_000_000;
  const tick = await keep(y);
  const page = await kept();
  const command = {
    id: "sky-1",
    do: "flyIsland",
    tick,
    from: 0,
    price: 1_000_000,
    launches: 1,
    cargo: "beacon",
  } as const;
  const predicted = play(page, command);
  if ("refused" in predicted) throw new Error(predicted.why);
  const one = await batch([command]);
  expect(one.results).toEqual([{ id: "sky-1", notes: [] }]);
  expect(await batch([command])).toEqual(one);
  expect((await batch([{ ...command, id: "sky-2" }])).results).toEqual([{ id: "sky-2", refused: "cannot_fly" }]);
  const after = await kept();
  expect([check(after), after.sky.flights, after.launches.spent[0]]).toEqual([check(page), "b", 1]);
  const debits = await services.query(
    (sql) => sql`SELECT amount FROM coin_entries WHERE player_id = ${alice} AND game = 'works' AND amount < 0`,
  );
  expect(debits).toEqual([{ amount: -1_000_000 }]);
});

describe("raising a track of endless research in the Works", () => {
  it("raises it as the page's copy does, check for check, spends the level's launches of its kind, and moves no Coins and logs nothing", async () => {
    const tick = await keep(tenth(11));
    const before = await kept();
    const ledgerBefore = await ledger();
    const page = FACTORY.decode(FACTORY.encode(before));
    if (!page) throw new Error("the yard does not read");
    const commands = [
      { id: "crates-1", do: "raiseTrack", track: "crates", from: 0, tick },
      { id: "crates-2", do: "raiseTrack", track: "crates", from: 1, tick },
      { id: "flywheel-1", do: "raiseTrack", track: "flywheel", from: 0, tick },
    ] as const;
    for (const c of commands) {
      const read = readCommand(c);
      const mine = read && play(page, read);
      if (!mine || "refused" in mine) throw new Error(`${c.id} was not done on the page's copy`);
    }
    const answered = await batch(commands);
    expect(answered.results).toEqual(commands.map((c) => ({ id: c.id, notes: [] })));
    const after = await kept();
    expect(check(after)).toBe(check(page));
    expect(launchesOf(after)).toEqual([
      [80, 30, 30, 30, 30],
      [3, 1, 0, 0, 0],
      [0, 1, 0, 2, 0],
    ]);
    expect([after.open.crate, after.open.depot]).toEqual([4096 + 409, 1000 + 50]);
    expect(await ledger()).toEqual(ledgerBefore);
  });

  it("sent again under the same id, is answered as before and spends nothing more", async () => {
    const tick = await keep(tenth(11));
    const command = { id: "sidings-1", do: "raiseTrack", track: "sidings", from: 0, tick };
    const firstAnswer = await batch([command]);
    expect(firstAnswer.results).toEqual([{ id: "sidings-1", notes: [] }]);
    clock.now += 6000;
    const again = await batch([command]);
    expect(again.results).toEqual(firstAnswer.results);
    const y = await kept();
    expect(launchesOf(y)[2]).toEqual([1, 0, 0, 0, 0]);
    const fresh = await batch([{ ...command, id: "sidings-2", from: 1, tick: y.tick }]);
    expect(fresh.results).toEqual([{ id: "sidings-2", notes: [] }]);
    expect(launchesOf(await kept())[1]).toEqual([0, 0, 3, 0, 0]);
  });

  it("short of launches, from another level than it is at, at its top, or before endless research is unlocked, is refused and changes nothing", async () => {
    const tick = await keep(raised(tenth(11, [0, 0, 0, 60, 0]), Array(10).fill("nights")));
    const before = await kept();
    const answered = await batch([
      { id: "t-1", do: "raiseTrack", track: "crates", from: 0, tick },
      { id: "t-2", do: "raiseTrack", track: "nights", from: 3, tick },
      { id: "t-3", do: "raiseTrack", track: "nights", from: 10, tick },
    ]);
    expect(answered.results).toEqual([
      { id: "t-1", refused: "cannot_raise" },
      { id: "t-2", refused: "cannot_raise" },
      { id: "t-3", refused: "cannot_raise" },
    ]);
    const moss = await send("POST", "/v1/game/play/works", {
      commands: [{ id: "t-4", do: "raiseTrack", track: "moss", from: 0, tick }],
    });
    expect(moss.status).toBe(400);
    expect(await moss.json()).toMatchObject({ code: "invalid_command" });
    stepTo(before, tick);
    expect(check(await kept())).toBe(check(before));
    expect(launchesOf(await kept())[2]).toEqual([0, 0, 10, 0, 0]);
  });

  it("before the scholars' log of launches, is refused as locked; and a launch pad is refused a rocket its yard has not researched", async () => {
    const y = tenth(10);
    const [x, z] = padIn(y);
    const tick = await keep(y);
    const answered = await batch([
      { id: "t-1", do: "raiseTrack", track: TRACK_IDS[3], from: 0, tick },
      { id: "heavy", do: "recipe", x, y: z, item: "heavyrocket", was: "testrocket", tick },
      { id: "dish", do: "recipe", x, y: z, item: "dish", was: "testrocket", tick },
      { id: "plain", do: "recipe", x, y: z, item: "rocket", was: "testrocket", tick },
    ]);
    expect(answered.results).toEqual([
      { id: "t-1", refused: "locked" },
      { id: "heavy", refused: "cannot_set_recipe" },
      { id: "dish", refused: "cannot_set_recipe" },
      { id: "plain", notes: [] },
    ]);
  });
});
