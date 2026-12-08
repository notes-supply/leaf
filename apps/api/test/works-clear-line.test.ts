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

const ledger = async (): Promise<unknown> => [
  await services.query(
    (sql) => sql`SELECT amount, key FROM coin_entries WHERE player_id = ${alice} AND game = 'works' ORDER BY id`,
  ),
  await services.query(
    (sql) => sql`SELECT kind, data FROM activity WHERE player_id = ${alice} AND game = 'works' ORDER BY id`,
  ),
];

const riding = (y: Yard): number => loadOf(y, beltLine(y, at(y, ...xy(-4, -3)))).items;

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
    clock.now += 6000;
    expect((await send("GET", "/v1/game/play/works")).status).toBe(200);
    expect(riding(await kept())).toBeGreaterThan(0);
    const again = await batch([command]);
    expect(again.results).toEqual(first.results);
    const y = await kept();
    expect(riding(y)).toBeGreaterThan(0);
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
    stepTo(before, tick);
    expect(check(await kept())).toBe(check(before));
  });
});
