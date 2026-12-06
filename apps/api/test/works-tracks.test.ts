/**
 * Endless research in the Works (`raiseTrack`, tier 10), against Leaf on SQLite in memory with the
 * production migrations: Leaf raises a track of its own yard from the level the page showed, spends
 * that level's launches of the track's kind, and answers as the page's copy of the same command does,
 * check for check, moving no Coins and logging nothing. Sent again under the same id, as a page that
 * lost Leaf's answer sends it, it is answered as before and spends nothing more. Short of launches, at
 * another level, at a track's top, or before the scholars' log unlocks it, Leaf refuses it and changes
 * nothing; a track there is none of is no command; and Leaf refuses a launch pad set to a rocket its
 * yard has not researched.
 */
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
/** Sunday 6 December 2026, 12:00 UTC. */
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
  // The database each test opened is closed with it.
  await services.dispose();
});

/** A request as Alice's page sends it: the website's cookie, from Leaf's own page, with the player it believes it is. */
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
/** A batch of the Works' commands, as Alice's page sends it, and what Leaf answered each. */
async function batch(commands: readonly Record<string, unknown>[]) {
  const response = await send("POST", "/v1/game/play/works", { commands });
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(Answered)(await response.json());
}

/** Alice's yard as Leaf keeps it. */
async function kept(): Promise<Yard> {
  const [row] = await services.query(
    (sql) => sql<{ state: string }>`SELECT state FROM play_state WHERE player_id = ${alice} AND game = 'works'`,
  );
  const y = row && FACTORY.decode(row.state);
  if (!y) throw new Error("no yard kept");
  return y;
}

/** Puts a yard of the guild land in Alice's place, standing at Leaf's clock now, opens it, and gives Leaf's tick. */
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

/** A yard of the guild land with every goal of tier 10 done (`tier: 11`), or of tier 9 alone (`tier: 10`), and launches to spend. */
const tenth = (tier: 10 | 11, ever?: readonly number[]): Yard => launched(create({ seed: 5, tier }), ever);

/** Stands a launch pad, by the rules, on the first tiles of the yard's plot where one may stand: its own tile. */
function padIn(y: Yard): readonly [number, number] {
  const [x0, z0] = LAND.origin;
  for (let z = z0; z < z0 + 12; z++)
    for (let x = x0; x < x0 + 16; x++) if (build(y, kind("launchpad"), x, z, 0, Infinity).ok) return [x, z];
  throw new Error("no room for a launch pad");
}

/** Alice's Coins entries and what her commands logged, for the Works. */
const ledger = async (): Promise<unknown> => [
  await services.query(
    (sql) => sql`SELECT amount, key FROM coin_entries WHERE player_id = ${alice} AND game = 'works' ORDER BY id`,
  ),
  await services.query(
    (sql) => sql`SELECT kind, data FROM activity WHERE player_id = ${alice} AND game = 'works' ORDER BY id`,
  ),
];

/** What a yard's launches are: ever, spent and levels. */
const launchesOf = (y: Yard): number[][] => [[...y.launches.ever], [...y.launches.spent], [...y.launches.levels]];

describe("raising a track of endless research in the Works", () => {
  it("raises it as the page's copy does, check for check, spends the level's launches of its kind, and moves no Coins and logs nothing", async () => {
    const tick = await keep(tenth(11));
    const before = await kept();
    const ledgerBefore = await ledger();
    // The page's copy, doing the same commands at the same tick.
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
    // A crate holds 10% more of the yard's own 4,096, and the depot makes 5% more of its 750 power.
    expect([after.open.crate, after.open.depot]).toEqual([4096 + 409, 750 + 37]);
    expect(await ledger()).toEqual(ledgerBefore);
  });

  it("sent again under the same id, is answered as before and spends nothing more", async () => {
    const tick = await keep(tenth(11));
    const command = { id: "roots-1", do: "raiseTrack", track: "roots", from: 0, tick };
    const firstAnswer = await batch([command]);
    expect(firstAnswer.results).toEqual([{ id: "roots-1", notes: [] }]);
    clock.now += 6000;
    const again = await batch([command]);
    expect(again.results).toEqual(firstAnswer.results);
    const y = await kept();
    expect(launchesOf(y)[2]).toEqual([0, 0, 0, 0, 1]);
    // Under a new id, from the level it is at now, it is raised again.
    const fresh = await batch([{ ...command, id: "roots-2", from: 1, tick: y.tick }]);
    expect(fresh.results).toEqual([{ id: "roots-2", notes: [] }]);
    expect(launchesOf(await kept())[1]).toEqual([0, 0, 0, 0, 3]);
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
    // A track there is none of is no command: the batch is turned away whole.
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
