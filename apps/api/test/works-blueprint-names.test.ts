/**
 * Naming blueprints in the Works, against Leaf on SQLite in memory with the production migrations.
 * A name is kept in the player's yard (`play_state`, by their player id and the game), so it needs no
 * table of its own: a signed-in member saves a blueprint with a name and names it again, and the yard
 * Leaf keeps has the name as the rules clean it, kept as version 19, the notes saying it as kept. A
 * name too long or dirty is kept cleaned; one that is not text is no command, and one past what Leaf
 * reads of a body is refused whole, nothing done. The same command sent again names nothing again.
 * Another member's yard is not touched, a guest names as a member does, and a visitor is given no
 * name.
 */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { playerId } from "@sequoia-leaf/core";
import {
  BLUEPRINT_NAMES,
  create,
  FACTORY,
  here,
  nameLength,
  PRINT_NAMES,
  printName,
  readView,
  within,
  type Yard,
} from "@sequoia-leaf/factory";
import { near, xy } from "@sequoia-leaf/factory/test/near.ts";
import { Schema } from "effect";

import { asPage, fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
/** Not in the guild: a guest. */
const carol = playerId("10000000-0000-0000-0000-000000000003");
const TOKENS = { [alice]: "alice-token", [bob]: "bob-token", [carol]: "carol-token" } as const;
type Who = typeof alice;
/** Wednesday 25 November 2026, 12:00 UTC. */
const T0 = Date.UTC(2026, 10, 25, 12);
const ORIGIN = "https://leaf.seqwawa.com";
const clock = { now: T0 };
let services: ReturnType<typeof testLeaf>;
let app: ReturnType<(typeof services)["app"]>;

beforeEach(() => {
  clock.now = T0;
  const fake = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
    "carol-token": () => Response.json(sessionOf(carol, "Carol", null)),
  });
  services = testLeaf(clock, fake.fetcher);
  app = services.app();
});
afterEach(async () => {
  await app.dispose();
  // The database each test opened is closed with it.
  await services.dispose();
});

/** A request as a player's page sends it: the website's cookie, from Leaf's own page, with the player it believes it is. */
function send(who: Who, method: string, path: string, body?: string | Record<string, unknown>): Promise<Response> {
  const text = typeof body === "string" ? body : body && JSON.stringify(asPage(path, { player: who, ...body }));
  return Promise.resolve(
    app.request(path, {
      method,
      headers: { Cookie: `seq_session=${TOKENS[who]}`, Origin: ORIGIN, "Content-Type": "application/json" },
      ...(text === undefined ? {} : { body: text }),
    }),
  );
}

const Answered = Schema.Struct({
  results: Schema.Array(
    Schema.Union([
      Schema.Struct({ id: Schema.String, notes: Schema.Array(Schema.Unknown) }),
      Schema.Struct({ id: Schema.String, refused: Schema.String }),
    ]),
  ),
});
/** A batch of the Works' commands, as a player's page sends it, and what Leaf answered each. */
async function batch(who: Who, commands: readonly Record<string, unknown>[]) {
  const response = await send(who, "POST", "/v1/game/play/works", { commands });
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(Answered)(await response.json());
}

/** A player's yard as Leaf keeps it, as text. */
async function keptText(who: Who): Promise<string> {
  const [row] = await services.query(
    (sql) => sql<{ state: string }>`SELECT state FROM play_state WHERE player_id = ${who} AND game = 'works'`,
  );
  if (!row) throw new Error("no yard kept");
  return row.state;
}
async function kept(who: Who): Promise<Yard> {
  const y = FACTORY.decode(await keptText(who));
  if (!y) throw new Error("the yard does not read");
  return y;
}

/** Puts a yard with two belts and one blueprint of them, in place 0, in a player's place, standing at Leaf's clock now; opens it; gives Leaf's tick. */
async function keepYard(who: Who): Promise<number> {
  const w = create({ seed: 5, tier: 5 });
  for (const [dx, kind] of [
    [4, "belt"],
    [5, "belt"],
  ] as const) {
    const c = FACTORY.command({ do: "build", kind, ...near(dx, 2), dir: 2, tick: 0 });
    if (
      !c ||
      "refused" in
        FACTORY.apply(w, c, {
          now: clock.now,
          player: { id: who, guest: false },
          seed: 1,
          room: 0,
          awards: [],
          postcards: {},
        })
    )
      throw new Error("not built");
  }
  const saved = FACTORY.command({ do: "saveBlueprint", slot: 0, tiles: within(w, ...xy(4, 2), ...xy(5, 2)), tick: 0 });
  if (
    !saved ||
    "refused" in
      FACTORY.apply(w, saved, {
        now: clock.now,
        player: { id: who, guest: false },
        seed: 1,
        room: 0,
        awards: [],
        postcards: {},
      })
  )
    throw new Error("not saved");
  Object.assign(w, { at: clock.now, seen: here(w), history: [] });
  await services.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${who}, 'works', 1, ${FACTORY.encode(w)}, ${clock.now})
    `,
  );
  const opened = await send(who, "GET", "/v1/game/play/works");
  expect(opened.status).toBe(200);
  const view = readView(Schema.decodeUnknownSync(Schema.Struct({ state: Schema.Unknown }))(await opened.json()).state);
  if (!view) throw new Error("not a yard");
  return view.clock;
}

const versionOf = (text: string): unknown =>
  Schema.decodeUnknownSync(Schema.Struct({ v: Schema.Number }))(JSON.parse(text)).v;

describe("naming a blueprint in the Works", () => {
  it("saved with a name and named again, the yard Leaf keeps has the name as the rules clean it, and the notes say it", async () => {
    const tick = await keepYard(alice);
    const tiles = within(await kept(alice), ...xy(4, 2), ...xy(5, 2));
    const saved = await batch(alice, [
      { id: "s-1", do: "saveBlueprint", slot: 1, tiles, name: "  Belts \t for   the mill ", tick },
    ]);
    expect(saved.results).toEqual([{ id: "s-1", notes: [{ kind: "named", slot: 1, name: "Belts for the mill" }] }]);
    const named = await batch(alice, [{ id: "n-1", do: "namePrint", slot: 0, name: "Two belts \u{1F69C}", tick }]);
    expect(named.results).toEqual([{ id: "n-1", notes: [{ kind: "named", slot: 0, name: "Two belts \u{1F69C}" }] }]);
    const text = await keptText(alice);
    expect(versionOf(text)).toBe(BLUEPRINT_NAMES);
    const y = await kept(alice);
    expect([printName(y, 0), printName(y, 1), printName(y, 2)]).toEqual([
      "Two belts \u{1F69C}",
      "Belts for the mill",
      "Blueprint 3",
    ]);
    // Opened again, the page is given the names.
    const opened = await send(alice, "GET", "/v1/game/play/works");
    expect(JSON.stringify(await opened.json())).toContain("Belts for the mill");
  });

  it("keeps a name too long or dirty cleaned, and a name that is not text is no command: nothing is done", async () => {
    const tick = await keepYard(alice);
    const before = await keptText(alice);
    const notText = await send(alice, "POST", "/v1/game/play/works", {
      commands: [{ id: "n-1", do: "namePrint", slot: 0, name: 42, tick }],
    });
    expect([notText.status, await notText.json()]).toEqual([400, expect.objectContaining({ code: "invalid_command" })]);
    const savedNotText = await send(alice, "POST", "/v1/game/play/works", {
      commands: [{ id: "s-1", do: "saveBlueprint", slot: 1, tiles: [1], name: { evil: true }, tick }],
    });
    expect(savedNotText.status).toBe(400);
    expect(await keptText(alice)).toBe(before);
    const dirty = await batch(alice, [
      { id: "n-2", do: "namePrint", slot: 0, name: `\u{202e}${"Iron ".repeat(20)}\u{0000}\u{200b}`, tick },
    ]);
    expect(dirty.results).toEqual([
      { id: "n-2", notes: [{ kind: "named", slot: 0, name: "Iron Iron Iron Iron Iron" }] },
    ]);
    // As long as Leaf reads a body, it is cleaned without error.
    const long = await batch(alice, [
      { id: "n-3", do: "namePrint", slot: 0, name: `${"\u{1F468}\u{200d}".repeat(1500)}x`, tick },
    ]);
    expect(long.results).toEqual([{ id: "n-3", notes: [expect.objectContaining({ kind: "named", slot: 0 })] }]);
    const name = printName(await kept(alice), 0);
    expect(nameLength(name)).toBe(PRINT_NAMES.most);
    expect(name.match(/./gsu)?.length).toBeLessThanOrEqual(PRINT_NAMES.most * PRINT_NAMES.parts);
  });

  it("a name past what Leaf reads of a body (16 KiB) is refused whole, and nothing is done", async () => {
    const tick = await keepYard(alice);
    const before = await keptText(alice);
    const huge = await send(alice, "POST", "/v1/game/play/works", {
      commands: [{ id: "n-1", do: "namePrint", slot: 0, name: "x".repeat(64 * 1024), tick }],
    });
    expect(huge.status).toBe(413);
    expect(await keptText(alice)).toBe(before);
  });

  it("naming a place with no blueprint is refused no_blueprint, and the same command sent again names nothing again", async () => {
    const tick = await keepYard(alice);
    const none = await batch(alice, [{ id: "n-0", do: "namePrint", slot: 3, name: "Nothing here", tick }]);
    expect(none.results).toEqual([{ id: "n-0", refused: "no_blueprint" }]);
    const first = await batch(alice, [{ id: "n-1", do: "namePrint", slot: 0, name: "First", tick }]);
    await batch(alice, [{ id: "n-2", do: "namePrint", slot: 0, name: "Second", tick }]);
    // The page lost Leaf's answer to the first and sends it again: answered as before, and named nothing.
    const again = await batch(alice, [{ id: "n-1", do: "namePrint", slot: 0, name: "First", tick }]);
    expect(again.results).toEqual(first.results);
    expect(printName(await kept(alice), 0)).toBe("Second");
  });

  it("is kept in the player's own yard: another's is not touched, a guest names as a member does, and a visitor is given no name", async () => {
    const tick = await keepYard(alice);
    await keepYard(bob);
    await keepYard(carol);
    const bobs = await keptText(bob);
    await batch(alice, [{ id: "n-1", do: "namePrint", slot: 0, name: "Alice's secret", tick }]);
    expect(await keptText(bob)).toBe(bobs);
    expect(printName(await kept(bob), 0)).toBe("Blueprint 1");
    const guest = await batch(carol, [{ id: "n-1", do: "namePrint", slot: 0, name: "Carol's", tick }]);
    expect(guest.results).toEqual([{ id: "n-1", notes: [{ kind: "named", slot: 0, name: "Carol's" }] }]);
    expect(printName(await kept(carol), 0)).toBe("Carol's");
    // Bob visits Alice's yard: her blueprint is there, called by its place.
    const visit = await send(bob, "GET", `/v1/game/play/works/of/${alice}`);
    expect(visit.status).toBe(200);
    const body = await visit.text();
    expect(body).not.toContain("secret");
    const view = readView(Schema.decodeUnknownSync(Schema.Struct({ state: Schema.Unknown }))(JSON.parse(body)).state);
    const seen = view ? FACTORY.decode(view.yard) : null;
    expect(seen && [printName(seen, 0), seen.blueprints[0] !== null]).toEqual(["Blueprint 1", true]);
  });
});
