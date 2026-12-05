/**
 * Clearing a belt line in the Works (`clearLine`), against Leaf on SQLite in memory with the
 * production migrations: Leaf works the line out from its own yard and empties it, and its notes say
 * how many things went from how many belts; it pays, takes and logs nothing, and leaves the till, the
 * depot, the orders and what the machines hold as the page's copy of the same command leaves them,
 * check for check. Sent again under the same id, as a page that lost Leaf's answer sends it, it is
 * answered as before and clears nothing more. Aimed where no belt of the player's stands (a plot
 * they do not own, bare ground), it is refused and changes nothing.
 */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { playerId } from "@sequoia-leaf/core";
import {
  at,
  beltLine,
  check,
  FACTORY,
  here,
  loadOf,
  NONE,
  play,
  readView,
  stepTo,
  type Yard,
} from "@sequoia-leaf/factory";
import { near, xy } from "@sequoia-leaf/factory/test/near.ts";
import { delivering } from "@sequoia-leaf/factory/test/yards.ts";
import { Schema } from "effect";

import { asPage, fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
/** Wednesday 25 November 2026, 12:00 UTC. */
const T0 = Date.UTC(2026, 10, 25, 12);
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

/** Puts a delivering yard in Alice's place, standing at Leaf's clock now, opens it, and gives Leaf's tick. */
async function keepDelivering(): Promise<number> {
  const w = delivering(5);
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

/** Alice's Coins entries and what her commands logged, for the Works. */
const ledger = async (): Promise<unknown> => [
  await services.query(
    (sql) => sql`SELECT amount, key FROM coin_entries WHERE player_id = ${alice} AND game = 'works' ORDER BY id`,
  ),
  await services.query(
    (sql) => sql`SELECT kind, data FROM activity WHERE player_id = ${alice} AND game = 'works' ORDER BY id`,
  ),
];

/** How many things ride on the gatherer's line north-west of the depot. */
const riding = (y: Yard): number => loadOf(y, beltLine(y, at(y, ...xy(-4, -3)))).items;

/** What a yard holds that clearing a line must leave be. */
const untouched = (y: Yard): unknown => ({
  till: y.till,
  bank: y.bank,
  depot: Array.from(y.depot),
  board: y.board.map((o) => [o.id, Array.from(o.filled)]),
  holders: [Array.from(y.holders.stock), Array.from(y.holders.out), Array.from(y.holders.work)],
});

describe("clearing a belt line in the Works", () => {
  it("empties the line Leaf works out, as the page's copy does, check for check, and moves no Coins and logs nothing", async () => {
    const tick = await keepDelivering();
    const before = await kept();
    const ledgerBefore = await ledger();
    // The page's copy, doing the same command at the same tick.
    const page = FACTORY.decode(FACTORY.encode(before));
    if (!page) throw new Error("the yard does not read");
    const command = { id: "line-1", do: "clearLine", ...near(-4, -3), tick } as const;
    const mine = play(page, { do: "clearLine", ...near(-4, -3), tick, id: "line-1" });
    if ("refused" in mine) throw new Error(mine.why);
    const line = beltLine(page, at(page, ...xy(-4, -3)));

    const first = await batch([command]);
    expect(first.results).toEqual([{ id: "line-1", notes: JSON.parse(JSON.stringify(mine.notes)) }]);
    expect(mine.notes).toEqual([{ kind: "cleared", items: expect.any(Number), carriers: line.length }]);
    const after = await kept();
    expect(check(after)).toBe(check(page));
    expect(line.map((i) => after.item[i])).toEqual(line.map(() => NONE));
    expect(untouched(after)).toEqual(untouched(page));
    expect(await ledger()).toEqual(ledgerBefore);
  });

  it("sent again under the same id, is answered as before and clears nothing more", async () => {
    const tick = await keepDelivering();
    const command = { id: "line-1", do: "clearLine", ...near(-4, -3), tick };
    const first = await batch([command]);
    expect(first.results).toEqual([{ id: "line-1", notes: [expect.objectContaining({ kind: "cleared" })] }]);
    // Six seconds on, opened again, the gatherer has put more on the line.
    clock.now += 6000;
    expect((await send("GET", "/v1/game/play/works")).status).toBe(200);
    expect(riding(await kept())).toBeGreaterThan(0);
    // The page lost Leaf's answer and sends the command again: answered as before, and what rides on the line stays.
    const again = await batch([command]);
    expect(again.results).toEqual(first.results);
    const y = await kept();
    expect(riding(y)).toBeGreaterThan(0);
    // Under a new id it is a new command: the line is cleared again.
    const fresh = await batch([{ ...command, id: "line-2", tick: y.tick }]);
    expect(fresh.results).toEqual([{ id: "line-2", notes: [expect.objectContaining({ kind: "cleared" })] }]);
  });

  it("aimed at a plot the player does not own, or where no belt stands, is refused and changes nothing", async () => {
    const tick = await keepDelivering();
    const before = await kept();
    const meadow = before.land.plots[before.land.plot[at(before, ...xy(-6, 6))] ?? NONE];
    expect(meadow && before.plots.includes(meadow.plot)).toBe(false);
    const answered = await batch([
      { id: "line-1", do: "clearLine", ...near(-6, 6), tick },
      { id: "line-2", do: "clearLine", ...near(-2, 5), tick },
      { id: "line-3", do: "clearLine", ...near(0, 0), tick },
    ]);
    expect(answered.results).toEqual([
      { id: "line-1", refused: "nothing_to_clear" },
      { id: "line-2", refused: "nothing_to_clear" },
      { id: "line-3", refused: "nothing_to_clear" },
    ]);
    // Leaf ran the yard on to the commands' tick, and did nothing else to it.
    stepTo(before, tick);
    expect(check(await kept())).toBe(check(before));
  });
});
