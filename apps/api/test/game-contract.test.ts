import { describe, expect, it } from "bun:test";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { gameId, leaf as leafOf, playerId } from "@sequoia-leaf/core";
import { create as createYard, FACTORY } from "@sequoia-leaf/factory";
import { near } from "@sequoia-leaf/factory/test/near.ts";
import { codeOfRow } from "@sequoia-leaf/factory/test/yards.ts";

import { GAME_CONTRACT, gameContract, gameContractGroups } from "../../../contracts/game.ts";
import { runAchievementSync } from "../src/achievements/run.ts";
import { runCreditSync } from "../src/earning/run.ts";
import { catchingExchanges } from "./catching-contract.ts";
import { sittingExchanges } from "./sittings-contract.ts";
import { asPage, fakeBackend, fakeMojang, MINUTE, rewardQueue, sessionOf, steadyDice, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const visitor = playerId("10000000-0000-0000-0000-000000000003");
const T0 = Date.UTC(2026, 10, 25, 12, 30);
const ORIGIN = "https://leaf.seqwawa.com";

function creditFeed() {
  const raid = (completion: number, player: string) => ({
    completion_id: completion,
    completed_at: new Date(T0 + (completion - 99) * 40_000).toISOString(),
    raid_name: "Nest of the Grootslangs",
    season_rating: 110,
    player_uuid: player,
  });
  return {
    raids: [
      raid(100, alice),
      raid(100, bob),
      raid(101, alice),
      raid(101, bob),
      ...[102, 103, 104, 105, 106, 107, 108].map((completion) => raid(completion, alice)),
    ],
    wars: [
      {
        war_submission_id: 900,
        completed_at: new Date(T0 + 7 * MINUTE).toISOString(),
        territory: "Detlas",
        in_claim: true,
        war_points: 73,
        season_rating: 60,
        player_uuid: alice,
      },
    ],
  };
}

const award = {
  award_id: `${alice}:raid:NOG:bronze`,
  player_uuid: alice,
  achievement_key: "raid:NOG",
  milestone_id: "bronze",
  tier: "bronze",
  threshold: 25,
  label: "Bronze",
  earned_at: new Date(T0 + 4 * MINUTE).toISOString(),
};

interface Exchange {
  readonly request: { readonly method: string; readonly path: string; readonly body?: unknown };
  readonly status: number;
  readonly body: unknown;
}

async function exchanges(): Promise<Record<string, Exchange>> {
  const clock = { now: T0 };
  const { backend, fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
    "visitor-token": () => Response.json(sessionOf(visitor, "Visitor", null)),
    "staff-token": () =>
      Response.json({
        ...sessionOf(playerId("10000000-0000-0000-0000-000000000004"), "Steward", null),
        website_admin: true,
      }),
  });
  const mojang = fakeMojang();
  mojang.profiles.set(bob, { name: "Bob", skin: undefined });
  mojang.profiles.set(visitor, { name: "Visitor", skin: undefined });
  const leaf = testLeaf(clock, fetcher, { gameLeafSpending: true }, { mojang: mojang.service, dice: steadyDice(1) });
  const app = leaf.app();
  await leaf.run(runCreditSync("recent"));
  await leaf.run(runAchievementSync("recent"));
  backend.credits = creditFeed;
  backend.awards = () => ({ awards: [award] });
  clock.now = T0 + 10 * MINUTE;
  await leaf.run(runCreditSync("recent"));
  await leaf.run(runAchievementSync("recent"));

  const recorded: Record<string, Exchange> = {};
  async function call(
    name: string,
    method: string,
    path: string,
    body?: unknown,
    session = "alice-token",
    server = app,
  ) {
    const response = await server.request(path, {
      method,
      headers: { Cookie: `seq_session=${session}`, Origin: ORIGIN, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(asPage(path, body)) }),
    });
    recorded[name] = {
      request: body === undefined ? { method, path } : { method, path, body },
      status: response.status,
      body: withoutRules(await response.json()),
    };
  }
  await call("GET /v1/game/hello", "GET", "/v1/game/hello");
  await leaf.post(
    { kind: "earn", playerId: alice, amount: leafOf(30_000), source: "staff", idempotencyKey: "staff:look" },
    clock.now,
  );
  await call("GET /v1/game/me", "GET", "/v1/game/me");
  await call("GET /v1/game/me, signed out", "GET", "/v1/game/me", undefined, "stale-token");
  await call("GET /v1/game/me, a guest", "GET", "/v1/game/me", undefined, "visitor-token");
  await call("DELETE /v1/game/me/leaf-role", "DELETE", "/v1/game/me/leaf-role");
  await call("PUT /v1/game/me/leaf-role", "PUT", "/v1/game/me/leaf-role");
  await call("GET /v1/game/guild/events", "GET", "/v1/game/guild/events");
  await call("GET /v1/game/guild/events?after=", "GET", "/v1/game/guild/events?after=6");
  await call("GET /v1/game/guild/events, a guest", "GET", "/v1/game/guild/events", undefined, "visitor-token");
  await app.request("/v1/game/presence", {
    method: "PUT",
    headers: { Authorization: "Bearer bob-token", "Content-Type": "application/json" },
    body: JSON.stringify({ place: "works" }),
  });
  clock.now = T0 + 25 * MINUTE;
  await app.request("/v1/game/presence", {
    method: "PUT",
    headers: { Authorization: "Bearer visitor-token", "Content-Type": "application/json" },
    body: JSON.stringify({ place: "town" }),
  });
  clock.now = T0 + 24 * MINUTE + 30_000;
  await app.request("/v1/game/presence", {
    method: "PUT",
    headers: { Authorization: "Bearer alice-token", "Content-Type": "application/json" },
    body: JSON.stringify({ place: "town", device: "desktop" }),
  });
  clock.now = T0 + 25 * MINUTE;
  await call("PUT /v1/game/presence", "PUT", "/v1/game/presence", { place: "town", stay: true, device: "desktop" });
  await call("GET /v1/game/presence", "GET", "/v1/game/presence");
  await call("PUT /v1/game/presence, without stay", "PUT", "/v1/game/presence", { place: "table" });
  await call("GET /v1/game/play/{game}", "GET", "/v1/game/play/raid");
  const firstRoom = {
    player: alice,
    commands: [
      { id: "c-1", do: "start", trail: 0 },
      { id: "c-2", do: "choose", option: 0 },
    ],
  };
  await call("POST /v1/game/play/{game}", "POST", "/v1/game/play/raid", firstRoom);
  await call("POST /v1/game/play/{game}, a refusal", "POST", "/v1/game/play/raid", {
    player: alice,
    commands: [{ id: "c-3", do: "take" }],
  });
  await call("POST /v1/game/play/{game}, sent again", "POST", "/v1/game/play/raid", firstRoom);
  await call("POST /v1/game/play/{game}, not a command", "POST", "/v1/game/play/raid", {
    player: alice,
    commands: [{ id: "c-4", do: "win" }],
  });
  await call("GET /v1/game/play/{game}, not a game", "GET", "/v1/game/play/chess");
  const buyLook = { player: alice, commands: [{ id: "c-5", do: "buyLook", kind: "cloth", look: "plum" }] };
  await call("POST /v1/game/play/{game}, a look bought with Leaf", "POST", "/v1/game/play/raid", buyLook);
  await call("POST /v1/game/play/{game}, a look bought, sent again", "POST", "/v1/game/play/raid", buyLook);
  await call(
    "POST /v1/game/play/{game}, a guest with too little Leaf",
    "POST",
    "/v1/game/play/raid",
    { player: visitor, commands: [{ id: "v-1", do: "buyLook", kind: "cloth", look: "plum" }] },
    "visitor-token",
  );
  await call("GET /v1/game/me, after a look bought", "GET", "/v1/game/me");
  await call("GET /v1/game/play/{game}, the town", "GET", "/v1/game/play/town");
  await call("POST /v1/game/play/{game}, the town", "POST", "/v1/game/play/town", {
    player: alice,
    commands: [
      { id: "t-1", do: "welcome", cursor: null },
      { id: "t-2", do: "buy", stall: "lamps", thing: "rock" },
      { id: "t-3", do: "looked", through: 1 },
      { id: "t-4", do: "setOut", thing: "rock", x: 30, y: 20, t: 0 },
      { id: "t-5", do: "choosePet", pet: "glorp" },
    ],
  });
  for (const [player, score, tier, guest] of [
    [bob, 5120, 2, 0],
    [alice, 1840, 1, 0],
    [visitor, 960, 1, 1],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await leaf.query(
      (sql) => sql`
        INSERT INTO standings (player_id, game, score, also, guest, updated_at)
        VALUES (${player}, 'works', ${score}, ${JSON.stringify({ tier })}, ${guest}, ${clock.now})
      `,
    );
  }
  await call("GET /v1/game/play/{game}/standings", "GET", "/v1/game/play/works/standings");
  for (const token of ["bob-token", "visitor-token"]) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await app.request("/v1/game/play/town", { headers: { Authorization: `Bearer ${token}` } });
  }
  await call("PUT /v1/game/camps/{player}/like", "PUT", `/v1/game/camps/${bob}/like`);
  await app.request(`/v1/game/camps/${alice}/like`, {
    method: "PUT",
    headers: { Authorization: "Bearer visitor-token" },
  });
  await call("GET /v1/game/camps", "GET", "/v1/game/camps");
  await call("GET /v1/game/camps/visitors", "GET", "/v1/game/camps/visitors");
  await call("PUT /v1/game/camps/{player}/like, own camp", "PUT", `/v1/game/camps/${alice}/like`);
  await call("DELETE /v1/game/camps/{player}/like", "DELETE", `/v1/game/camps/${bob}/like`);
  const visiting = { place: "camp", camp_owner: bob };
  await call("PUT /v1/game/presence, visiting a camp", "PUT", "/v1/game/presence", visiting, "visitor-token");
  const refused = { place: "town", camp_owner: bob };
  await call("PUT /v1/game/presence, a camp refused", "PUT", "/v1/game/presence", refused, "visitor-token");
  await call("GET /v1/game/tally/{board}/{period}", "GET", "/v1/game/tally/raids/week");
  await call("GET /v1/game/tally/{board}/{period}, all time", "GET", "/v1/game/tally/level/all");
  await call("GET /v1/game/tally/{board}/{period}, no such board", "GET", "/v1/game/tally/level/week");
  await app.request("/v1/game/play/works", { headers: { Authorization: "Bearer bob-token" } });
  await call("GET /v1/game/play/{game}/of/{player}", "GET", `/v1/game/play/works/of/${bob}`);
  await call("GET /v1/game/play/{game}/of/{player}, nothing to visit", "GET", `/v1/game/play/raid/of/${bob}`);
  await call(
    "GET /v1/game/play/{game}/of/{player}, a camp",
    "GET",
    `/v1/game/play/town/of/${alice}`,
    undefined,
    "bob-token",
  );
  await call("GET /v1/game/banners, no headliner yet", "GET", "/v1/game/banners");
  await leaf.query((sql) => sql`INSERT INTO banner_people (banner, player_id) VALUES ('banner-1', ${bob})`);
  await call("GET /v1/game/banners", "GET", "/v1/game/banners");
  await leaf.query(
    (sql) =>
      sql`INSERT INTO banner_called (banner, seat, player_id) VALUES ('groot-night', 2, ${bob}), ('groot-night', 1, ${alice})`,
  );
  const was = clock.now;
  clock.now = Date.UTC(2026, 11, 8);
  await call("GET /v1/game/banners, a banner that calls", "GET", "/v1/game/banners");
  clock.now = was;
  await call("POST /v1/game/play/{game}, not you", "POST", "/v1/game/play/raid", { ...firstRoom, player: bob });
  for (const [minute, kind, data] of [
    [5, "raid_started", { trail: 0 }],
    [8, "raid_room", { room: 1, kind: "trouble", won: true, resolve: 3, seconds: 41 }],
    [12, "raid_room", { room: 2, kind: "trouble", won: false, resolve: 0, seconds: 63 }],
    [12, "raid_ended", { trail: 0, rooms_won: 1, ended: "lost", coins: 20 }],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- in order
    await leaf.query(
      (sql) => sql`
        INSERT INTO activity (player_id, at, game, kind, data)
        VALUES (${alice}, ${T0 + minute * MINUTE}, 'raid', ${kind}, ${JSON.stringify(data)})
      `,
    );
  }
  await call("GET /v1/game/admin/activity, a member", "GET", "/v1/game/admin/activity");
  await call("GET /v1/game/admin/activity", "GET", "/v1/game/admin/activity?days=2", undefined, "staff-token");
  for (const [at, place] of [
    [26, "table"],
    [27, "table"],
    [27, "town"],
    [28, "town"],
    [29, "town"],
    [30, "town"],
    [31, "town"],
    [32, "town"],
  ] as const) {
    clock.now = T0 + at * MINUTE;
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await app.request("/v1/game/presence", {
      method: "PUT",
      headers: { Authorization: "Bearer alice-token", "Content-Type": "application/json" },
      body: JSON.stringify({ place }),
    });
  }
  await call("GET /v1/game/people/{player}", "GET", `/v1/game/people/${alice}`, undefined, "bob-token");
  clock.now = T0 + 25 * MINUTE;
  await call("GET /v1/game/people/{player}, unknown", "GET", "/v1/game/people/20000000-0000-0000-0000-000000000009");
  await call("POST /v1/game/play/{game}, setting out on an endless run", "POST", "/v1/game/play/raid", {
    player: alice,
    commands: [{ id: "endless-1", do: "endless", way: "wilds" }],
  });
  for (const [slot, room, at] of [
    ["depth:wilds:ever", 31, T0 - 9 * 24 * 60 * MINUTE],
    ["depth:wilds:week", 24, clock.now - MINUTE],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await leaf.query(
      (sql) => sql`
        INSERT INTO play_kept (player_id, game, slot, data, updated_at)
        VALUES (${bob}, 'raid', ${slot}, ${JSON.stringify({ room })}, ${at})
      `,
    );
  }
  await call("GET /v1/game/raid/depths/{way}/{span}", "GET", "/v1/game/raid/depths/wilds/ever");
  await call("GET /v1/game/raid/depths/{way}/{span}, this week", "GET", "/v1/game/raid/depths/wilds/week");
  await call("GET /v1/game/raid/held", "GET", "/v1/game/raid/held");
  backend.api = rewardQueue("alice-token", alice, (path, init) => app.request(path, init)).api;
  await call("GET /v1/game/requests", "GET", "/v1/game/requests");
  const tome = { type: "tome", reason: "For the war tower" };
  await call("POST /v1/game/requests", "POST", "/v1/game/requests", tome);
  await call("POST /v1/game/requests, refused", "POST", "/v1/game/requests", tome);
  await leaf.post(
    { kind: "earn", playerId: alice, amount: leafOf(8000), source: "staff", idempotencyKey: "staff:le" },
    clock.now,
  );
  await call("POST /v1/game/requests, LE", "POST", "/v1/game/requests", { type: "le", amount: 40 });
  await call("GET /v1/game/requests, a guest", "GET", "/v1/game/requests", undefined, "visitor-token");
  const works = await app.request("/v1/game/play/works", { headers: { Authorization: "Bearer bob-token" } });
  const tick = field(field(await works.json(), "state"), "clock");
  const gatherer = { id: "w-1", do: "build", kind: "gatherer", ...near(-4, -3), dir: 0, tick };
  await call(
    "POST /v1/game/play/{game}, the Works",
    "POST",
    "/v1/game/play/works",
    {
      player: bob,
      commands: [gatherer],
    },
    "bob-token",
  );
  const yard = createYard({ seed: 5, tier: 3 });
  yard.at = clock.now;
  const staged = FACTORY.encode(yard);
  await leaf.query(
    (sql) => sql`UPDATE play_state SET rev = rev + 1, state = ${staged}, updated_at = ${clock.now}
                 WHERE player_id = ${bob} AND game = 'works'`,
  );
  const code = codeOfRow(3, ["mill", "belt"]);
  await call(
    "POST /v1/game/play/{game}, the Works, a blueprint code",
    "POST",
    "/v1/game/play/works",
    {
      player: bob,
      commands: [
        { id: "w-2", do: "pasteBlueprint", slot: 0, code, tick: yard.tick },
        { id: "w-3", do: "pasteBlueprint", slot: 0, code: code.slice(0, -2), tick: yard.tick },
      ],
    },
    "bob-token",
  );
  await sittingExchanges(call, recorded, (statement) => leaf.query(statement), { alice, bob, now: clock.now });
  const grants = "/v1/game/admin/grants";
  await call("POST /v1/game/admin/grants, a member", "POST", grants, { player: bob, figure: "crab40" });
  const crab = { player: bob, figure: "crab40", copies: 2 };
  await call("POST /v1/game/admin/grants, dry", "POST", grants, { ...crab, dry: true }, "staff-token");
  await call("POST /v1/game/admin/grants", "POST", grants, crab, "staff-token");
  await app.dispose();
  // The world open on a fresh Leaf, a founder's home seen by another player.
  const country = testLeaf(clock, fetcher, { worldOpen: true });
  const page = country.app();
  await country.query((sql) => sql`INSERT INTO world_homes VALUES (1, ${alice}, ${T0})`);
  await country.query((sql) => sql`INSERT INTO player_names VALUES (${alice}, 'Alice', ${T0}, ${T0})`);
  await country.query(
    (sql) =>
      sql`INSERT INTO works_relaid (player_id, state, housed, returned, at) VALUES (${alice}, '', 0, '[]', ${T0})`,
  );
  await call("GET /v1/game/world", "GET", "/v1/game/world", undefined, "bob-token", page);
  await call("GET /v1/game/me/titles", "GET", "/v1/game/me/titles", undefined, "alice-token", page);
  await call("DELETE /v1/game/me/title", "DELETE", "/v1/game/me/title", undefined, "alice-token", page);
  await call("PUT /v1/game/me/title/founder", "PUT", "/v1/game/me/title/founder", undefined, "alice-token", page);
  await page.dispose();
  await country.dispose();
  await catchingExchanges(clock.now, (name, exchange) => (recorded[name] = exchange));
  return recorded;
}

function withoutRules(body: unknown): unknown {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return body;
  return Object.fromEntries(Object.entries(body).filter(([key]) => key !== "rules"));
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
}

function groupOf({ request }: Exchange): string {
  const [first = "", second = ""] = request.path.replace(/^\/v1\/game\//, "").split(/[/?]/);
  if (first !== "play") return first;
  const game = gameId(second);
  return game === undefined ? "play" : `play-${game}`;
}

function byGroup(all: Record<string, Exchange>): Record<string, Record<string, Exchange>> {
  const groups: Record<string, Record<string, Exchange>> = {};
  for (const [name, exchange] of Object.entries(all)) (groups[groupOf(exchange)] ??= {})[name] = exchange;
  return groups;
}

describe("The game's contract", () => {
  it("answers as contracts/game/ says, each exchange in its group's file", async () => {
    const actual = byGroup(await exchanges());
    if (process.env["WRITE_CONTRACTS"] === "1") {
      mkdirSync(GAME_CONTRACT, { recursive: true });
      for (const f of readdirSync(GAME_CONTRACT)) if (f.endsWith(".json")) rmSync(join(GAME_CONTRACT, f));
      for (const [group, kept] of Object.entries(actual))
        writeFileSync(join(GAME_CONTRACT, `${group}.json`), `${JSON.stringify(kept, null, 2)}\n`);
    }

    expect(gameContractGroups()).toEqual(actual);
  });

  it("shows every kind of guild event, so the game sees each one", () => {
    const contract = gameContract();
    const events = field(field(field(contract, "GET /v1/game/guild/events"), "body"), "events");
    const types = Array.isArray(events) ? events.map((event: unknown) => field(event, "type")) : [];

    expect(new Set(types)).toEqual(new Set(["achievement_paid", "leaf_earned", "level_up"]));
  });
});
