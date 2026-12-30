import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  type Game,
  GAME_IDS,
  KEPT_BYTES,
  leaf,
  type LeafFor,
  type Met,
  MOST_COMMANDS,
  MOST_FLUSHED,
  type PlayerId,
  playerId,
  rulesVersion,
} from "@sequoia-leaf/core";
import {
  ALL_ITEMS,
  applyWithPurse,
  BELT,
  BENCH,
  blueprintCode,
  BLUEPRINTS_MOST,
  check,
  clockOf,
  counts,
  countsOf,
  CRATE,
  create as createYard,
  deliver,
  FACTORY,
  GATHERER,
  GOALS,
  here,
  isFilled,
  item,
  itemName,
  LEAD,
  MILLI,
  NONE,
  play as playWorks,
  plotOn,
  plotPrice,
  readAnswer,
  readCommand,
  readView as readYardView,
  redwoodAt,
  route,
  stepTo,
  swapRefusal,
  TICK_MS,
  within as inArea,
  writeAct,
  type Yard,
} from "@sequoia-leaf/factory";
import { near, tileNear, xy } from "@sequoia-leaf/factory/test/near.ts";
import { outward } from "@sequoia-leaf/factory/test/ring.ts";
import { staged as stagedYard } from "@sequoia-leaf/factory/test/yards.ts";
import { PULLS } from "@sequoia-leaf/pulls";
import {
  beatenBosses,
  eraAt,
  foughtOf,
  picksOf,
  planCommands,
  RAID,
  type RaidCommand,
  readNotes,
  readView,
  SENSIBLE,
  TABLE_VERSION,
  type TableView,
} from "@sequoia-leaf/raid";
import { ALL_OPEN, NEXUS_OPENS } from "@sequoia-leaf/raid/content/releases.ts";
import { regularOf } from "@sequoia-leaf/raid/content/rooms.ts";
import { keptBoard } from "@sequoia-leaf/raid/foe.ts";
import { decodeTown, readView as readTownView, type TownView } from "@sequoia-leaf/town";
import { Effect, Exit, Fiber, Logger, Option, References, Schema } from "effect";
import { SqlClient } from "effect/sql";

import { Banners, Person, Standings } from "../src/api/schemas.ts";
import type { Settings } from "../src/config.ts";
import { knownAmong } from "../src/game/known.ts";
import { PlayerNames } from "../src/game/names.ts";
import type { Catchups } from "../src/play/catchup.ts";
import { Coins } from "../src/play/coins.ts";
import { GAMES, type Played, played } from "../src/play/games.ts";
import { keptPieces } from "../src/play/kept.ts";
import { ACTIVITY_KEPT_MS, LOGGED_A_DAY } from "../src/play/logs.ts";
import { type JobTimes, Play, SLICE_NS } from "../src/play/service.ts";
import { ANSWERS_KEPT, BOARD_MOST, dueAgain, PlayStore } from "../src/play/store.ts";
import { TEND_AFTER } from "../src/play/tending.ts";
import {
  asPage,
  DAY,
  fakeBackend,
  fakeMojang,
  type Fakes,
  noNetwork,
  sessionOf,
  steadyDice,
  type TestClock,
  testLeaf,
} from "./support.ts";
import { warmCatchups } from "./warm-workers.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const bob = playerId("10000000-0000-0000-0000-000000000002");
const carol = playerId("10000000-0000-0000-0000-000000000003");
const dave = playerId("10000000-0000-0000-0000-000000000004");
const T0 = Date.UTC(2026, 10, 25, 12);
const ORIGIN = "https://leaf.seqwawa.com";
const SESSIONS: Record<PlayerId, string> = { [alice]: "alice-token", [bob]: "bob-token", [carol]: "carol-token" };

const clock: TestClock = { now: T0 };
let services: ReturnType<typeof testLeaf>;
let app: ReturnType<(typeof services)["app"]>;

let onBatch = () => {};
function nextBatch(): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  onBatch = resolve;
  return promise;
}
const heard = (real: Play["Service"]): Play["Service"] => ({
  ...real,
  send: (playing, game, commands) => Effect.andThen(Effect.sync(onBatch), real.send(playing, game, commands)),
});

let catchups: Catchups | null = null;

function start(fakes: Fakes = {}, config: Partial<Settings> = {}) {
  onBatch = () => {};
  clock.now = T0;
  const fake = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
    "carol-token": () => Response.json(sessionOf(carol, "Carol", null)),
    "dave-token": () => Response.json({ ...sessionOf(dave, "Dave", null), website_admin: true }),
  });
  services = testLeaf(clock, fake.fetcher, config, {
    dice: steadyDice(7),
    playing: heard,
    ...(catchups === null ? {} : { catchup: () => catchups }),
    ...fakes,
  });
  app = services.app();
}

beforeEach(() => start());
afterEach(async () => {
  await app.dispose();
});

function send(method: string, path: string, body?: unknown, player: PlayerId = alice): Promise<Response> {
  const sent =
    typeof body === "object" && body !== null && !Array.isArray(body) ? asPage(path, { player, ...body }) : body;
  return Promise.resolve(
    app.request(path, {
      method,
      headers: { Cookie: `seq_session=${SESSIONS[player]}`, Origin: ORIGIN, "Content-Type": "application/json" },
      ...(sent === undefined ? {} : { body: typeof sent === "string" ? sent : JSON.stringify(sent) }),
    }),
  );
}

const Shown = Schema.Struct({ rev: Schema.Number, now: Schema.String, state: Schema.Unknown });
const Answered = Schema.Struct({
  ...Shown.fields,
  results: Schema.Array(
    Schema.Union([
      Schema.Struct({ id: Schema.String, notes: Schema.Array(Schema.Unknown) }),
      Schema.Struct({ id: Schema.String, refused: Schema.String }),
    ]),
  ),
});
const ErrorAnswer = Schema.Struct({ code: Schema.String });

function viewOf(state: unknown): TableView {
  const view = readView(state);
  if (!view) throw new Error(`Not a raid table: ${JSON.stringify(state)}`);
  return view;
}

async function opened(player: PlayerId = alice) {
  const response = await send("GET", "/v1/game/play/raid", undefined, player);
  expect(response.status).toBe(200);
  const body = Schema.decodeUnknownSync(Shown)(await response.json());
  return { ...body, view: viewOf(body.state) };
}

let made = 0;
const ided = (commands: readonly RaidCommand[]) => commands.map(command);
const command = (c: RaidCommand) => ({ id: `c-${++made}`, ...c });
const rustles = (n: number) => ided(Array.from({ length: n }, () => ({ do: "rustle" }) as const));

async function commanded(commands: readonly unknown[], player: PlayerId = alice) {
  clock.now += Math.max(1, commands.length) * 100;
  const response = await send("POST", "/v1/game/play/raid", { commands }, player);
  expect(response.status).toBe(200);
  const body = Schema.decodeUnknownSync(Answered)(await response.json());
  return { ...body, view: viewOf(body.state) };
}

async function codeOf(response: Response): Promise<string> {
  return Schema.decodeUnknownSync(ErrorAnswer)(await response.json()).code;
}

const bornOf = async (player: PlayerId, game: string): Promise<number> =>
  Number(
    Object(
      (
        await services.query((sql) => sql`SELECT born FROM play_state WHERE player_id = ${player} AND game = ${game}`)
      )[0],
    ).born,
  );

const coinsOf = async (player: PlayerId) =>
  Schema.decodeUnknownSync(Schema.Struct({ coins: Schema.Number }))(
    await (await send("GET", "/v1/game/me", undefined, player)).json(),
  ).coins;

const entries = (player: PlayerId) =>
  services.query(
    (sql) => sql`SELECT amount, reason, game, key FROM coin_entries WHERE player_id = ${player} ORDER BY id`,
  );
const stored = (player: PlayerId, game = "raid") =>
  services.query((sql) => sql`SELECT rev, state FROM play_state WHERE player_id = ${player} AND game = ${game}`);
const SHOP: Game<{ bought: number }, { price: number }, { bought: number }, string> = {
  id: "town",
  create: () => ({ bought: 0 }),
  advance: (state) => state,
  apply: (state, bought) => ({
    state: { bought: state.bought + 1 },
    notes: ["a lantern"],
    coins: [{ amount: -bought.price, reason: "A lantern", key: `lantern:${state.bought + 1}` }],
  }),
  view: (state) => state,
  decode: (text) => {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null && "bought" in v && typeof v.bought === "number"
      ? { bought: v.bought }
      : null;
  },
  encode: (state) => JSON.stringify(state),
  command: (v) =>
    typeof v === "object" && v !== null && "price" in v && typeof v.price === "number" ? { price: v.price } : null,
};

const rulesOf = async (response: Response): Promise<unknown> => Object(await response.json()).rules;

it("checks each yard read against its own sign-in and names the player who opened it", async () => {
  const path = "/v1/game/play/works";
  const [mine, theirs, out] = await Promise.all([
    send("GET", path),
    send("GET", path, undefined, bob),
    app.request(path),
  ]);
  expect(out.status).toBe(401);
  expect(await mine.json()).toMatchObject({ player: alice });
  expect(await theirs.json()).toMatchObject({ player: bob });
});

describe("the rules' version", () => {
  it("is said by every answer: the version of the game's rules Leaf plays it by, as the files it runs make it", async () => {
    const root = join(import.meta.dir, "..", "..", "..");
    const read = (path: string): string | null => {
      try {
        return readFileSync(join(root, path), "utf8");
      } catch {
        return null;
      }
    };
    const raid = rulesVersion("raid", read);
    expect(await rulesOf(await send("GET", "/v1/game/play/raid"))).toBe(raid);
    expect(await rulesOf(await send("POST", "/v1/game/play/raid", { commands: rustles(1) }))).toBe(raid);
    expect(await rulesOf(await send("GET", "/v1/game/play/works"))).toBe(rulesVersion("works", read));
    expect(await rulesOf(await send("GET", `/v1/game/play/works/of/${alice}`, undefined, bob))).toBe(
      rulesVersion("works", read),
    );
    expect(new Set(GAME_IDS.map((game) => GAMES[game].rules)).size).toBe(GAME_IDS.length);
  });
});

describe("a state made again", () => {
  it("pays for what it buys again: a command's money keys name the state's generation, not only the count kept inside it", async () => {
    const buy = (id: string) =>
      services.run(Play.use((play) => play.send({ playerId: alice, guest: false }, played(SHOP), [{ id, price: 10 }])));
    expect(await buy("l-1")).toMatchObject({ status: "done", results: [{ id: "l-1", notes: ["a lantern"] }] });
    expect(await coinsOf(alice)).toBe(290);
    await services.query((sql) => sql`DELETE FROM play_state WHERE player_id = ${alice} AND game = 'town'`);
    clock.now += 1000;
    expect(await buy("l-2")).toMatchObject({ status: "done", results: [{ id: "l-2", notes: ["a lantern"] }] });
    expect(await coinsOf(alice)).toBe(280);
  });
});

const purseOf = async (response: Response) =>
  Schema.decodeUnknownSync(Schema.Struct({ purse: Schema.Struct({ coins: Schema.Number }) }))(await response.json())
    .purse.coins;
function beltTile(text: string, tick: number) {
  const { land, kind, plots } = yardIn(text);
  for (let i = 0; i < land.w * land.h; i++) {
    if (kind[i] !== NONE || !plots.some((owned) => owned === land.plot[i])) continue;
    const at = { x: i % land.w, y: Math.floor(i / land.w) };
    const belt = FACTORY.command({ id: "t", do: "build", kind: "belt", ...at, dir: 0, tick });
    const did = belt && FACTORY.apply(yardIn(text), belt, ctxAt(clock.now));
    if (did && !("refused" in did)) return { ...at, moved: (did.coins ?? []).reduce((sum, c) => sum + c.amount, 0) };
  }
  throw new Error("No tile takes a belt");
}

describe("a player with a state and no Coins account yet", () => {
  it("is shown the Coins a command is weighed against: the welcome, which their first spend opens their account with", async () => {
    const large = stagedYard("large");
    large.at = clock.now;
    const text = FACTORY.encode(large);
    await services.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${alice}, 'works', 1, ${text}, ${clock.now})`,
    );
    const opening = await send("GET", "/v1/game/play/works");
    const tick = yardOf(Schema.decodeUnknownSync(Shown)(await opening.clone().json()).state).clock;
    expect(await purseOf(opening)).toBe(300);
    const belt = beltTile(text, tick);
    expect(belt.moved).toBe(-1);
    const built = await send("POST", "/v1/game/play/works", {
      commands: [{ id: "b-1", do: "build", kind: "belt", x: belt.x, y: belt.y, dir: 0, tick }],
    });
    const answer = await built.clone().json();
    expect(Schema.decodeUnknownSync(Answered)(answer).results).toEqual([{ id: "b-1", notes: expect.any(Array) }]);
    expect(await purseOf(built)).toBe(300 + belt.moved);
    expect(await coinsOf(alice)).toBe(300 + belt.moved);
    expect((await entries(alice))[0]).toEqual({
      amount: 300,
      reason: "Welcome to Guild Town",
      game: null,
      key: `welcome:${alice}`,
    });
  });

  it("keeps the welcome when its first entry pays in", async () => {
    clock.now -= 60 * 60_000;
    await keepMid();
    clock.now += 60 * 60_000;
    const opening = await send("GET", "/v1/game/play/works");
    const { clock: tick, yard } = yardOf(Schema.decodeUnknownSync(Shown)(await opening.json()).state);
    stepTo(yard, tick);
    const till = Math.floor(yard.till / MILLI);
    expect(till).toBeGreaterThan(0);
    const collected = await send("POST", "/v1/game/play/works", {
      on: null,
      commands: [{ id: "c-1", do: "collect", tick }],
    });
    expect(await purseOf(collected)).toBe(300 + till);
    expect((await entries(alice)).map((e) => e.amount)).toEqual([300, till]);
  });
});

describe("a new player", () => {
  it("gets a new table, untouched, and 300 Coins, once", async () => {
    const first = await opened();
    expect(first.rev).toBe(0);
    expect(first.view.held.main).toBeNull();
    expect(first.now).toBe(new Date(clock.now).toISOString());
    const again = await opened();
    expect(again.state).toEqual(first.state);
    expect(await coinsOf(alice)).toBe(300);
    expect(await coinsOf(alice)).toBe(300);
    expect(await entries(alice)).toEqual([
      { amount: 300, reason: "Welcome to Guild Town", game: null, key: `welcome:${alice}` },
    ]);
    expect(await stored(alice)).toEqual([{ rev: 0, state: expect.any(String) }]);
  });

  it("is a guest as readily as a member", async () => {
    const table = await opened(carol);
    expect(table.view.held.main).toBeNull();
    const done = await commanded(ided([{ do: "start", trail: 0 }]), carol);
    expect(done.view.held.main && picksOf(done.view.held.main)[0]?.kind).toBe("starter");
    expect(await coinsOf(carol)).toBe(300);
  });
});

async function playRun(player: PlayerId = alice) {
  let view = (await opened(player)).view;
  let rev = 0;
  const take = (answer: Awaited<ReturnType<typeof commanded>>) => {
    expect(answer.rev).toBeGreaterThan(rev);
    rev = answer.rev;
    view = answer.view;
    return answer;
  };
  take(await commanded(ided([{ do: "start", trail: 0 }]), player));
  let paid = 0;
  let last: unknown[] = [];
  for (let room = 0; room < 40 && view.held.main; room++) {
    for (let again = 0; again < 30; again++) {
      const commands = planCommands(view, SENSIBLE);
      if (commands.length === 0) break;
      // oxlint-disable-next-line no-await-in-loop -- each batch is planned from Leaf's answer to the last
      take(await commanded(ided(commands), player));
    }
    last = ided([{ do: "fight" }, { do: "take" }]);
    // oxlint-disable-next-line no-await-in-loop -- the next room is planned from Leaf's answer
    const answer = take(await commanded(last, player));
    const notes = answer.results.flatMap((r) => ("notes" in r ? (readNotes(r.notes) ?? []) : []));
    for (const note of notes) if (note.t === "ended") paid = note.paid.coins;
  }
  return { paid, last, view, rev };
}

describe("a whole run, played by commands through HTTP", () => {
  it("goes from a new table to its end, paying its Coins once and logging what happened", async () => {
    const { paid, last, view, rev } = await playRun();
    expect(view.held.main).toBeNull();
    expect(paid).toBeGreaterThan(0);
    expect(await coinsOf(alice)).toBe(300 + paid);
    expect(await entries(alice)).toEqual([
      { amount: 300, reason: "Welcome to Guild Town", game: null, key: `welcome:${alice}` },
      {
        amount: paid,
        reason: "The Little Raid",
        game: "raid",
        key: `raid:${alice}:${await bornOf(alice, "raid")}:run:1`,
      },
    ]);
    const repeat = await commanded(last);
    expect(repeat.rev).toBe(rev);
    expect(await coinsOf(alice)).toBe(300 + paid);

    const activity = await services.run(PlayStore.use((store) => store.activity(alice)));
    const kinds = activity.map((a) => a.kind);
    expect(kinds[0]).toBe("raid_started");
    expect(kinds.at(-1)).toBe("raid_ended");
    expect(kinds.slice(1, -1).every((k) => k === "raid_room")).toBe(true);
    expect(activity.every((a) => a.game === "raid" && a.playerId === alice && a.at > T0)).toBe(true);
    expect(activity.map((a) => a.at)).toEqual(activity.map((a) => a.at).toSorted((a, b) => a - b));
    const rooms = activity.filter((a) => a.kind === "raid_room").map((a) => JSON.parse(a.data));
    const way = { course: "trail", pool: "fair", tallied: true };
    expect(rooms[0]).toEqual({
      room: 1,
      kind: "trouble",
      won: expect.any(Boolean),
      resolve: expect.any(Number),
      seconds: expect.any(Number),
      trail: 0,
      ...way,
    });
    expect(JSON.parse(activity.at(-1)?.data ?? "{}")).toEqual({
      trail: 0,
      rooms_won: expect.any(Number),
      ended: expect.stringMatching(/^(won|lost)$/),
      coins: paid,
      ...way,
    });
    expect(JSON.parse(activity[0]?.data ?? "{}")).toEqual({ trail: 0, ...way });
  });
});

async function report() {
  const response = await app.request("/v1/game/admin/activity", { headers: { Authorization: "Bearer dave-token" } });
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(
    Schema.Struct({
      raid: Schema.Struct({
        began: Schema.Number,
        runs: Schema.Array(Schema.Struct({ rooms_won: Schema.Number, runs: Schema.Number })),
      }),
      odd: Schema.Array(
        Schema.Struct({ id: Schema.String, rule: Schema.String, at: Schema.String, value: Schema.Number }),
      ),
    }),
  )(await response.json());
}

describe("the staff's report", () => {
  it("shows the runs begun and how far they got, from what a played run logged", async () => {
    await playRun();
    let view = (await commanded(ided([{ do: "start", trail: 0 }]))).view;
    for (let again = 0; again < 30; again++) {
      const commands = planCommands(view, SENSIBLE);
      if (commands.length === 0) break;
      // oxlint-disable-next-line no-await-in-loop -- each batch is planned from Leaf's answer to the last
      view = (await commanded(ided(commands))).view;
    }
    await commanded(ided([{ do: "fight" }, { do: "take" }]));

    const activity = await services.run(PlayStore.use((store) => store.activity(alice)));
    const won: number[] = [];
    for (const a of activity) {
      if (a.kind === "raid_started") won.push(0);
      else if (a.kind === "raid_room" && JSON.parse(a.data).won === true) won[won.length - 1] = (won.at(-1) ?? 0) + 1;
    }
    const ended = activity.find((a) => a.kind === "raid_ended");
    expect(won).toHaveLength(2);
    expect(JSON.parse(ended?.data ?? "{}").rooms_won).toBe(won[0]);
    const runs = [...new Set(won)]
      .toSorted((a, b) => a - b)
      .map((n) => ({ rooms_won: n, runs: won.filter((w) => w === n).length }));
    expect((await report()).raid).toEqual({ began: 2, runs });
  });

  it("counts each player's commands done and refused by the day, once each, and lists a day with more refused", async () => {
    await commanded(ided([{ do: "start", trail: 0 }]));
    const refusals = ided([{ do: "take" }, { do: "take" }, { do: "fight" }]);
    const refused = await commanded(refusals);
    expect(refused.results.every((r) => "refused" in r)).toBe(true);
    await commanded(refusals);
    clock.now += 100;
    expect((await send("POST", "/v1/game/play/raid", { commands: [{ id: "x-1", do: "win" }] })).status).toBe(400);
    expect(
      await services.query((sql) => sql`SELECT player_id, day, done, refused FROM command_days ORDER BY player_id`),
    ).toEqual([{ player_id: alice, day: Date.UTC(2026, 10, 25), done: 1, refused: 3 }]);
    expect((await report()).odd).toEqual([
      { id: alice, rule: "refused_in_a_day", at: new Date(Date.UTC(2026, 10, 25)).toISOString(), value: 3 },
    ]);
    await commanded(ided([{ do: "choose", option: 0 }, { do: "rustle" }]));
    expect((await report()).odd).toEqual([]);
  });
});

describe("commands", () => {
  it("are done once: one sent again answers what it answered then and changes nothing", async () => {
    const batch = ided([
      { do: "start", trail: 0 },
      { do: "choose", option: 0 },
    ]);
    const first = await commanded(batch);
    expect(first.rev).toBe(1);
    const again = await commanded(batch);
    expect(again.results).toEqual(first.results);
    expect(again.rev).toBe(1);
    expect(again.state).toEqual(first.state);
    const rustle = command({ do: "rustle" });
    const mixed = await commanded([...batch, rustle]);
    expect(mixed.results.slice(0, 2)).toEqual([...first.results]);
    expect(mixed.results[2]).toMatchObject({ id: rustle.id, notes: [{ t: "rustled" }] });
    expect(mixed.rev).toBe(2);
    const later = await commanded(batch);
    expect(later.results).toEqual(first.results);
    expect(later.rev).toBe(2);
    expect(later.state).toEqual(mixed.state);
  });

  it("refused say why and change nothing", async () => {
    const begun = await commanded(ided([{ do: "start", trail: 0 }]));
    const take = command({ do: "take" });
    const refused = await commanded([take]);
    expect(refused.results).toEqual([{ id: take.id, refused: "no_fight" }]);
    expect(refused.rev).toBe(begun.rev);
    expect(refused.state).toEqual(begun.state);
    const bad = command({ do: "buy", offer: 0 });
    const good = command({ do: "choose", option: 1 });
    const both = await commanded([bad, good]);
    expect(both.results[0]).toEqual({ id: bad.id, refused: "pick_starter" });
    expect(both.results[1]).toMatchObject({ id: good.id, notes: [{ t: "starter" }] });
  });

  it("have only each player's newest 256 answers to a game kept, each as its notes or refusal and never the state", async () => {
    const setOut = command({ do: "start", trail: 0 });
    const first = [setOut];
    await commanded(first);
    for (let batch = 0; batch < 9; batch++) {
      clock.now += 4000;
      // oxlint-disable-next-line no-await-in-loop -- in order
      await commanded(rustles(MOST_COMMANDS));
    }
    const kept = await services.query(
      (sql) =>
        sql`SELECT command_id, result FROM play_commands WHERE player_id = ${alice} AND game = 'raid' ORDER BY id`,
    );
    expect(kept).toHaveLength(ANSWERS_KEPT);
    expect(kept.at(-1)).toEqual({ command_id: `c-${made}`, result: '{"refused":"pick_starter"}' });
    expect(kept.some((row) => Object(row).command_id === setOut.id)).toBe(false);
    clock.now += 4000;
    const again = await commanded(first);
    expect(again.results).toEqual([{ id: setOut.id, refused: "unfought" }]);
    expect(again.rev).toBe(1);
  });

  it("are all done in one transaction: a failure in the middle of a batch leaves nothing half done", async () => {
    await app.dispose();
    let logs = 0;
    start({
      play: (real) => ({
        ...real,
        log: (player, game, logged, now) =>
          Effect.suspend(() => {
            logs += 1;
            return logs === 1 ? Effect.die(new Error("the disk is full")) : real.log(player, game, logged, now);
          }),
      }),
    });
    const batch = ided([{ do: "start", trail: 0 }, { do: "choose", option: 0 }, { do: "rustle" }]);
    const failed = await send("POST", "/v1/game/play/raid", { commands: batch });
    expect(failed.status).toBe(500);
    expect(await codeOf(failed)).toBe("internal_error");
    expect(await stored(alice)).toEqual([]);
    expect(await entries(alice)).toEqual([
      { amount: 300, reason: "Welcome to Guild Town", game: null, key: `welcome:${alice}` },
    ]);
    expect(await services.query((sql) => sql`SELECT count(*) AS n FROM activity`)).toEqual([{ n: 0 }]);
    expect(await services.query((sql) => sql`SELECT count(*) AS n FROM play_commands`)).toEqual([{ n: 0 }]);
    expect(await services.query((sql) => sql`SELECT count(*) AS n FROM play_postcards`)).toEqual([{ n: 0 }]);
    const done = await commanded(batch);
    expect(done.results.map((r) => ("notes" in r ? "done" : r.refused))).toEqual(["done", "done", "done"]);
    expect(done.view.begun.main).toBe(1);
    expect(done.view.held.main?.rustles).toBe(0);
    expect(await services.query((sql) => sql`SELECT kind FROM activity`)).toEqual([{ kind: "raid_started" }]);
    expect(
      await services.query(
        (sql) => sql`SELECT s.rev, p.rev AS kept FROM play_state s JOIN play_postcards p USING (player_id, game)`,
      ),
    ).toEqual([{ rev: done.rev, kept: done.rev }]);
  });

  it("that are not the game's, or a batch that is not one, are refused whole and do nothing", async () => {
    await opened();
    const cases: unknown[] = [
      { commands: [{ id: "x-1", do: "win" }] },
      { commands: [{ do: "rustle" }] },
      { commands: [{ id: "has space", do: "rustle" }] },
      {
        commands: [
          { id: "x-2", do: "start", trail: 0 },
          { id: "x-2", do: "rustle" },
        ],
      },
      { commands: Array.from({ length: MOST_FLUSHED + 1 }, (_, i) => ({ id: `x-${i + 3}`, do: "rustle" })) },
      { orders: [] },
      "not json",
      [],
    ];
    const answers = await Promise.all(cases.map((body) => send("POST", "/v1/game/play/raid", body)));
    expect(answers.map((response) => response.status)).toEqual(cases.map(() => 400));
    expect(await Promise.all(answers.map(codeOf))).toEqual(cases.map(() => "invalid_command"));
    expect(await stored(alice)).toEqual([{ rev: 0, state: expect.any(String) }]);
  });

  it("go only to a game Leaf plays", async () => {
    const paths = ["/v1/game/play/chess", "/v1/game/play/lobby"];
    const answers = await Promise.all(
      paths.flatMap((path) => [send("GET", path), send("POST", path, { commands: [] })]),
    );
    expect(answers.map((response) => response.status)).toEqual(answers.map(() => 404));
    expect(await Promise.all(answers.map(codeOf))).toEqual(answers.map(() => "no_such_game"));
  });
});

describe("a stored state that does not read", () => {
  it("answers 409 state_unreadable to the page, changes nothing, and logs whose it is", async () => {
    await commanded(ided([{ do: "start", trail: 0 }]));
    await services.query(
      (sql) => sql`UPDATE play_state SET rev = rev + 1, state = '{"game":"little-raid-table","v":0}'`,
    );
    const before = await stored(alice);
    const opening = await send("GET", "/v1/game/play/raid");
    expect([opening.status, await codeOf(opening)]).toEqual([409, "state_unreadable"]);
    const batch = await send("POST", "/v1/game/play/raid", { commands: ided([{ do: "rustle" }]) });
    expect([batch.status, await codeOf(batch)]).toEqual([409, "state_unreadable"]);
    expect(await stored(alice)).toEqual(before);
    expect(await services.query((sql) => sql`SELECT count(*) AS n FROM play_commands`)).toEqual([{ n: 1 }]);
    const logs: unknown[] = [];
    const capture = Logger.layer([Logger.make(({ message }) => void logs.push(message))]);
    const sent = await services.run(
      Play.use((play) =>
        play.send({ playerId: alice, guest: false }, played(RAID), [{ id: "u-1", do: "rustle" }]),
      ).pipe(Effect.provide(capture), Effect.provideService(References.MinimumLogLevel, "All")),
    );
    expect(sent).toEqual({ status: "unreadable" });
    expect(logs).toEqual([[`The raid state stored for ${alice} does not read; it is kept as it is`]]);
  });
});

describe("one player's game", () => {
  it("cannot be read or commanded by another: each has their own, by their session", async () => {
    await commanded(
      ided([
        { do: "start", trail: 0 },
        { do: "choose", option: 0 },
      ]),
      alice,
    );
    const bobs = await opened(bob);
    expect(bobs.view.held.main).toBeNull();
    expect(bobs.rev).toBe(0);
    const shared = [{ id: "c-shared", do: "start", trail: 0 }];
    const fromAlice = await commanded(shared, alice);
    const fromBob = await commanded(shared, bob);
    expect(fromBob.results[0]).toMatchObject({ notes: [{ t: "started", run: 1 }] });
    expect(fromAlice.results[0]).toEqual({ id: "c-shared", refused: "unfought" });
    const alices = (await opened(alice)).view.held.main;
    expect(alices && picksOf(alices)).toEqual([]);
    const bobsNow = (await opened(bob)).view.held.main;
    expect(bobsNow && picksOf(bobsNow)[0]?.kind).toBe("starter");
  });

  it("is commanded only by a page that is the session's player: another gets 409 not_you, and nothing is done", async () => {
    await opened();
    const fromBobsPage = await send("POST", "/v1/game/play/raid", {
      player: bob,
      commands: ided([{ do: "start", trail: 0 }]),
    });
    expect(fromBobsPage.status).toBe(409);
    expect(await codeOf(fromBobsPage)).toBe("not_you");
    const unnamed = await app.request("/v1/game/play/raid", {
      method: "POST",
      headers: { Cookie: "seq_session=alice-token", Origin: ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ commands: ided([{ do: "start", trail: 0 }]) }),
    });
    expect(unnamed.status).toBe(400);
    expect(await codeOf(unnamed)).toBe("invalid_command");
    expect(await stored(alice)).toEqual([{ rev: 0, state: expect.any(String) }]);
    expect(await services.query((sql) => sql`SELECT count(*) AS n FROM play_commands`)).toEqual([{ n: 0 }]);
  });

  it("needs a session, and a write with the cookie must come from Leaf's own pages", async () => {
    expect((await app.request("/v1/game/play/raid")).status).toBe(401);
    const elsewhere = await app.request("/v1/game/play/raid", {
      method: "POST",
      headers: {
        Cookie: "seq_session=alice-token",
        Origin: "https://evil.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ player: alice, commands: [{ id: "c-x", do: "start", trail: 0 }] }),
    });
    expect(elsewhere.status).toBe(403);
    expect(await codeOf(elsewhere)).toBe("bad_origin");
    expect(await stored(alice)).toEqual([]);
  });
});

const toRaid = (commands: readonly unknown[]) => send("POST", "/v1/game/play/raid", { commands });

describe("the limits", () => {
  it("are ten batches a second, in bursts of twenty: more gets slow_down and does nothing", async () => {
    await opened();
    const burst = await Promise.all(
      Array.from({ length: 20 }, () => send("POST", "/v1/game/play/raid", { commands: [] })),
    );
    expect(burst.map((response) => response.status)).toEqual(burst.map(() => 200));
    const tooMany = await send("POST", "/v1/game/play/raid", { commands: ided([{ do: "start", trail: 0 }]) });
    expect(tooMany.status).toBe(429);
    expect(await codeOf(tooMany)).toBe("slow_down");
    expect(await stored(alice)).toEqual([{ rev: 0, state: expect.any(String) }]);
    clock.now += 100;
    expect((await send("POST", "/v1/game/play/raid", { commands: [] })).status).toBe(200);
    expect((await send("POST", "/v1/game/play/raid", { commands: [] })).status).toBe(429);
    expect((await send("POST", "/v1/game/play/raid", { commands: [] }, bob)).status).toBe(200);
  });

  it("refuse a batch that comes too fast as nothing the player did: it keeps nobody from being away", async () => {
    await opened();
    expect((await send("PUT", "/v1/game/presence", { place: "table" })).status).toBe(200);
    for (let n = 0; n < 20; n++) {
      // oxlint-disable-next-line no-await-in-loop -- one after another, as a page sends them
      await send("POST", "/v1/game/play/raid", { commands: [] });
    }
    const tooMany = await send("POST", "/v1/game/play/raid", { commands: ided([{ do: "start", trail: 0 }]) });

    expect(tooMany.status).toBe(429);
    expect(await (await send("GET", "/v1/game/presence")).json()).toMatchObject({
      present: [{ id: alice, acted_at: null }],
    });
  });

  it("are ten commands a second done, in bursts of forty, across all games: a batch past it is refused whole", async () => {
    await opened();
    const post = (commands: readonly unknown[], player: PlayerId = alice) =>
      send("POST", "/v1/game/play/raid", { commands }, player);
    clock.now += 100;
    expect((await post(rustles(MOST_COMMANDS))).status).toBe(200);
    const nine = [command({ do: "start", trail: 0 }), ...rustles(8)];
    const past = await post(nine);
    expect(past.status).toBe(429);
    expect(await codeOf(past)).toBe("slow_down");
    expect(await stored(alice)).toEqual([{ rev: 0, state: expect.any(String) }]);
    clock.now += 100;
    expect((await post(nine)).status).toBe(200);
    expect(await stored(alice)).toEqual([{ rev: 1, state: expect.any(String) }]);
    const elsewhere = await services.run(
      Play.use((play) => play.send({ playerId: alice, guest: false }, played(SHOP), [{ id: "l-1", price: 1 }])),
    );
    expect(elsewhere).toEqual({ status: "slow" });
    expect((await post(rustles(MOST_COMMANDS), bob)).status).toBe(200);
  });

  it("take a page going away's one request of everything Leaf has not answered, up to 128, the commands answered before taking nothing of the allowance", async () => {
    await opened();
    clock.now += 100;
    const first = rustles(MOST_COMMANDS);
    expect((await toRaid(first)).status).toBe(200);
    const all = [...first, ...rustles(8)];
    const going = await toRaid(all);
    expect(going.status).toBe(200);
    const done = Schema.decodeUnknownSync(Answered)(await going.json());
    expect(done.results.map((r) => r.id)).toEqual(all.map((c) => c.id));
    clock.now += 60_000;
    expect((await toRaid(rustles(MOST_FLUSHED))).status).toBe(429);
    expect((await toRaid(rustles(MOST_FLUSHED + 1))).status).toBe(400);
  });

  it("read no body over 16 KiB", async () => {
    const big = { commands: [{ id: "c-big", do: "start", trail: 0, padding: "x".repeat(17 * 1024) }] };
    const response = await send("POST", "/v1/game/play/raid", big);
    expect(response.status).toBe(413);
    expect(await codeOf(response)).toBe("body_too_large");
  });
});

describe("the view", () => {
  it("never holds the stream, though Leaf keeps one", async () => {
    const done = await commanded(ided([{ do: "start", trail: 0 }, { do: "choose", option: 0 }, { do: "fight" }]));
    const shown = JSON.stringify(done.state);
    const [row] = await stored(alice);
    const kept = Schema.decodeUnknownSync(Schema.Struct({ state: Schema.String }))(row).state;
    expect(kept).toContain('"rng"');
    expect(shown).not.toContain('"rng"');
    const run = done.view.held.main;
    expect(run && "seed" in run).toBe(false);
    expect(Object.keys(Object(Object(done.state).run))).not.toContain("seed");
    expect(run && foughtOf(run)?.setup.seed).toEqual(expect.any(Number));
  });
});

describe("Coins", () => {
  it("are taken by a command only while the balance covers them; otherwise it is refused, in the same transaction", async () => {
    const shop = played(SHOP);
    const batch = await services.run(
      Play.use((play) =>
        play.send({ playerId: alice, guest: false }, shop, [
          { id: "l-1", price: 200 },
          { id: "l-2", price: 200 },
          { id: "l-3", price: 100 },
        ]),
      ),
    );
    expect(batch).toMatchObject({
      status: "done",
      rev: 1,
      results: [
        { id: "l-1", notes: ["a lantern"] },
        { id: "l-2", refused: "not_enough_coins" },
        { id: "l-3", notes: ["a lantern"] },
      ],
      view: { bought: 2 },
    });
    expect(await coinsOf(alice)).toBe(0);
    expect(await entries(alice)).toEqual([
      { amount: 300, reason: "Welcome to Guild Town", game: null, key: `welcome:${alice}` },
      {
        amount: -200,
        reason: "A lantern",
        game: "town",
        key: `town:${alice}:${await bornOf(alice, "town")}:lantern:1`,
      },
      {
        amount: -100,
        reason: "A lantern",
        game: "town",
        key: `town:${alice}:${await bornOf(alice, "town")}:lantern:2`,
      },
    ]);
  });
});

const STALL: typeof SHOP = {
  ...SHOP,
  id: "works",
  apply: (state, sold) => ({
    state: { bought: state.bought + 1 },
    notes: ["sold"],
    coins: [{ amount: sold.price, reason: "A sale", key: `sale:${state.bought + 1}` }],
  }),
};

describe("what play pays", () => {
  it("is at most 5,000 Coins in any hour and 20,000 in a UTC day, whatever the games: past it a command is done all the same and pays what is left", async () => {
    clock.now = Date.UTC(2026, 10, 25, 1);
    const stall = played(STALL);
    const sold = async (id: string, price: number) => {
      const batch = await services.run(
        Play.use((play) => play.send({ playerId: alice, guest: false }, stall, [{ id, price }])),
      );
      expect(batch).toMatchObject({ status: "done", results: [{ id, notes: ["sold"] }] });
      return coinsOf(alice);
    };

    expect(await sold("s-1", 4000)).toBe(4300);
    expect(await sold("s-2", 4000)).toBe(5300);
    expect(await sold("s-3", 50)).toBe(5300);
    expect(await entries(alice)).toEqual([
      { amount: 300, reason: "Welcome to Guild Town", game: null, key: `welcome:${alice}` },
      { amount: 4000, reason: "A sale", game: "works", key: `works:${alice}:${await bornOf(alice, "works")}:sale:1` },
      { amount: 1000, reason: "A sale", game: "works", key: `works:${alice}:${await bornOf(alice, "works")}:sale:2` },
    ]);
    for (const hour of [3, 5, 7]) {
      clock.now = Date.UTC(2026, 10, 25, hour);
      // oxlint-disable-next-line no-await-in-loop -- in order
      await sold(`h-${hour}`, 9000);
    }
    expect(await coinsOf(alice)).toBe(20_300);
    clock.now = Date.UTC(2026, 10, 25, 23);
    expect(await sold("s-4", 9000)).toBe(20_300);
    clock.now = Date.UTC(2026, 10, 26);
    expect(await sold("s-5", 9000)).toBe(25_300);
  });
});

const TILL: Game<{ bought: number }, { pay: number; price: number; free: boolean }, { bought: number }, string> = {
  ...SHOP,
  id: "works",
  apply: (state, c) => ({
    state: { bought: state.bought + 1 },
    notes: ["paid"],
    coins: [
      ...(c.pay > 0
        ? [
            {
              amount: c.pay,
              reason: "The till",
              key: `till:${state.bought}`,
              ...(c.free ? { free: true as const } : {}),
            },
          ]
        : []),
      ...(c.price > 0 ? [{ amount: -c.price, reason: "A price", key: `price:${state.bought}` }] : []),
    ],
  }),
  command: (v) =>
    typeof v === "object" &&
    v !== null &&
    "pay" in v &&
    typeof v.pay === "number" &&
    "price" in v &&
    typeof v.price === "number" &&
    "free" in v &&
    typeof v.free === "boolean"
      ? { pay: v.pay, price: v.price, free: v.free }
      : null,
};

describe("a command's Coins", () => {
  const till = played(TILL);
  const paid = (id: string, pay: number, price: number, free = true) =>
    services.run(Play.use((play) => play.send({ playerId: alice, guest: false }, till, [{ id, pay, price, free }])));

  it("are worked out in order from the balance: a till paid in and then a price taken is done; a price without it is refused, and nothing of it kept", async () => {
    expect(await paid("t-1", 500, 700)).toMatchObject({
      results: [{ id: "t-1", notes: ["paid"] }],
      view: { bought: 1 },
    });
    expect(await coinsOf(alice)).toBe(100);
    expect(await paid("t-2", 0, 200)).toMatchObject({ results: [{ id: "t-2", refused: "not_enough_coins" }] });
    expect(await paid("t-3", 50, 400)).toMatchObject({
      results: [{ id: "t-3", refused: "not_enough_coins" }],
      view: { bought: 1 },
    });
    expect(await coinsOf(alice)).toBe(100);
    expect(await entries(alice)).toEqual([
      { amount: 300, reason: "Welcome to Guild Town", game: null, key: `welcome:${alice}` },
      { amount: 500, reason: "The till", game: "works", key: `works:${alice}:${await bornOf(alice, "works")}:till:0` },
      { amount: -700, reason: "A price", game: "works", key: `works:${alice}:${await bornOf(alice, "works")}:price:0` },
    ]);
  });

  it("of a state made by a placing are keyed by when it was made, as stored, however long after it the first comes", async () => {
    const record = { id: "f".repeat(64), body: "{}" };
    const placing = await services.run(
      Play.use((play) =>
        play.place({ playerId: alice, guest: false }, till, (text) => Effect.succeed({ text, record }), Effect.void),
      ),
    );
    expect(placing.status).toBe("placed");
    clock.now += 60_000;
    await paid("t-1", 500, 0);
    expect(await entries(alice)).toContainEqual({
      amount: 500,
      reason: "The till",
      game: "works",
      key: `works:${alice}:${await bornOf(alice, "works")}:till:0`,
    });
  });

  it("that are free are paid past the cap, and leave what may still be earned as it was", async () => {
    clock.now = Date.UTC(2026, 10, 25, 1);
    const room = () => services.run(Coins.use((coins) => coins.room(alice, clock.now)));
    await paid("t-1", 4000, 0, false);
    expect(await room()).toBe(1000);
    await paid("t-2", 3000, 0);
    expect(await coinsOf(alice)).toBe(7300);
    expect(await room()).toBe(1000);
    await paid("t-3", 3000, 0, false);
    expect(await coinsOf(alice)).toBe(8300);
    expect(await room()).toBe(0);
    expect(
      await services.query((sql) => sql`SELECT amount, earned FROM coin_entries WHERE game = 'works' ORDER BY id`),
    ).toEqual([
      { amount: 4000, earned: 1 },
      { amount: 3000, earned: 0 },
      { amount: 1000, earned: 1 },
    ]);
  });
});

const ledgerOf = (player: PlayerId) =>
  services.query(
    (sql) => sql`
      SELECT kind, origin, idempotency_key AS key, balance_delta AS delta, xp_delta AS xp, memo
      FROM ledger_entries WHERE player_id = ${player} ORDER BY id
    `,
  );
const raided = (player: PlayerId, amount: number) =>
  services.post(
    { kind: "earn", playerId: player, amount: leaf(amount), source: "raid", idempotencyKey: `raid:${player}` },
    clock.now,
  );
async function spending() {
  await app.dispose();
  start({}, { gameLeafSpending: true });
}
// What a refused command must leave as it was: the state, the ledger and the Coins.
const untouched = async (player: PlayerId, game = "raid") => [
  await stored(player, game),
  await ledgerOf(player),
  await entries(player),
];
const buyCloth = (look: string) => command({ do: "buyLook", kind: "cloth", look });

describe("Leaf a command takes", () => {
  it("buys a look through HTTP once: taken from the ledger as a spend on the shop sink, logged, with no XP or Coins", async () => {
    await spending();
    await raided(alice, 30_000);
    await opened();
    const buy = buyCloth("plum");
    const done = await commanded([buy]);
    expect(done.results).toEqual([{ id: buy.id, notes: [{ t: "look", kind: "cloth", id: "plum" }] }]);
    expect(done.view.looks).toEqual({
      place: "clearing",
      cloth: "plum",
      lantern: "iron",
      bases: "plain",
      owned: ["plum"],
    });
    expect(await services.account(alice)).toEqual({ playerId: alice, balance: 2000, xp: 30_000 });
    const spent = {
      kind: "spend",
      origin: "shop",
      key: `play:raid:${alice}:${await bornOf(alice, "raid")}:look:plum`,
      delta: -28_000,
      xp: 0,
      memo: "Raid table look: Dusk velvet",
    };
    expect(await ledgerOf(alice)).toEqual([
      { kind: "earn", origin: "raid", key: `raid:${alice}`, delta: 30_000, xp: 30_000, memo: null },
      spent,
    ]);
    expect((await commanded([buy])).results).toEqual(done.results);
    const again = buyCloth("plum");
    expect((await commanded([again])).results).toEqual([{ id: again.id, refused: "owned" }]);
    expect((await ledgerOf(alice)).slice(1)).toEqual([spent]);
    expect(await coinsOf(alice)).toBe(300);
    expect(await services.run(Coins.use((coins) => coins.room(alice, clock.now)))).toBe(5000);
    const activity = await services.run(PlayStore.use((store) => store.activity(alice)));
    expect(activity.map((a) => [a.kind, JSON.parse(a.data)])).toEqual([
      ["leaf_spent", { leaf: 28_000, reason: "Raid table look: Dusk velvet" }],
    ]);
  });

  it("is refused, changing nothing, for too little Leaf and while spending is off", async () => {
    await spending();
    await raided(alice, 20);
    await opened();
    const before = await untouched(alice);
    const dear = command({ do: "buyLook", kind: "bases", look: "gilt" });
    expect((await commanded([dear])).results).toEqual([{ id: dear.id, refused: "not_enough_leaf" }]);
    expect(await untouched(alice)).toEqual(before);
    expect(await services.account(alice)).toMatchObject({ balance: 20 });

    await app.dispose();
    start();
    await raided(alice, 100);
    await opened();
    const off = await untouched(alice);
    const shut = buyCloth("baize");
    expect((await commanded([shut])).results).toEqual([{ id: shut.id, refused: "leaf_closed" }]);
    expect(await untouched(alice)).toEqual(off);
  });

  it("buys a guest a look with the Leaf they have, as it does a member", async () => {
    await spending();
    await opened(carol);
    const none = buyCloth("baize");
    expect((await commanded([none], carol)).results).toEqual([{ id: none.id, refused: "not_enough_leaf" }]);
    await raided(carol, 12_000);
    const theirs = buyCloth("baize");
    const done = await commanded([theirs], carol);
    expect(done.results).toEqual([{ id: theirs.id, notes: [{ t: "look", kind: "cloth", id: "baize" }] }]);
    expect(await services.account(carol)).toMatchObject({ balance: 0 });
    expect((await ledgerOf(carol)).map((e) => [e.kind, e.origin, e.key, e.delta])).toEqual([
      ["earn", "raid", `raid:${carol}`, 12_000],
      ["spend", "shop", `play:raid:${carol}:${await bornOf(carol, "raid")}:look:baize`, -12_000],
    ]);
  });
});

const MARKET: Game<
  { bought: number },
  { leaf: readonly number[]; keys: readonly string[]; pay: number; for: LeafFor },
  { bought: number },
  string
> = {
  id: "works",
  create: (ctx) => SHOP.create(ctx),
  advance: (state, ctx) => SHOP.advance(state, ctx),
  view: (state, ctx) => SHOP.view(state, ctx),
  decode: (text) => SHOP.decode(text),
  encode: (state) => SHOP.encode(state),
  apply: (state, c) => ({
    state: { bought: state.bought + 1 },
    notes: ["sold"],
    leaf: c.leaf.map((amount, i) => ({ amount, reason: "A stall", key: c.keys[i] ?? `stall:${i}`, for: c.for })),
    coins: c.pay > 0 ? [{ amount: c.pay, reason: "A sale", key: `sale:${state.bought}` }] : [],
  }),
  command: (v) =>
    typeof v === "object" &&
    v !== null &&
    "leaf" in v &&
    Array.isArray(v.leaf) &&
    v.leaf.every((n) => typeof n === "number") &&
    "keys" in v &&
    Array.isArray(v.keys) &&
    v.keys.every((k) => typeof k === "string") &&
    "pay" in v &&
    typeof v.pay === "number"
      ? { leaf: v.leaf, keys: v.keys, pay: v.pay, for: "for" in v && v.for === "members" ? "members" : "everyone" }
      : null,
};

describe("a command's Leaf", () => {
  const market = played(MARKET);
  const sold = (
    id: string,
    leafTaken: readonly number[],
    keys: readonly string[],
    pay = 0,
    {
      player = alice,
      guest = false,
      for: forWhom = "everyone",
    }: { player?: PlayerId; guest?: boolean; for?: LeafFor } = {},
  ) =>
    services.run(
      Play.use((play) =>
        play.send({ playerId: player, guest }, market, [{ id, leaf: leafTaken, keys, pay, for: forWhom }]),
      ),
    );

  it("is weighed with the Coins in the batch's transaction: taken and paid together, added up against the balance", async () => {
    await spending();
    await raided(alice, 100);
    expect(await sold("m-1", [30, 20], ["a", "b"], 500)).toMatchObject({
      results: [{ id: "m-1", notes: ["sold"] }],
      view: { bought: 1 },
    });
    expect(await services.account(alice)).toEqual({ playerId: alice, balance: 50, xp: 100 });
    expect(await coinsOf(alice)).toBe(800);
    expect(await sold("m-2", [30, 30], ["c", "d"], 500)).toMatchObject({
      results: [{ id: "m-2", refused: "not_enough_leaf" }],
      view: { bought: 1 },
    });
    expect(await coinsOf(alice)).toBe(800);
    expect(await sold("m-3", [30], ["a"])).toMatchObject({
      results: [{ id: "m-3", notes: ["sold"] }],
      view: { bought: 2 },
    });
    expect(await services.account(alice)).toMatchObject({ balance: 50 });
    expect((await ledgerOf(alice)).map((e) => [e.key, e.delta])).toEqual([
      [`raid:${alice}`, 100],
      [`play:works:${alice}:${await bornOf(alice, "works")}:a`, -30],
      [`play:works:${alice}:${await bornOf(alice, "works")}:b`, -20],
    ]);
  });

  it("that is not a whole number above 0 is the game's defect: the batch is undone whole, and nothing credited", async () => {
    await spending();
    await raided(alice, 100);
    await sold("m-1", [10], ["a"]);
    const before = [await ledgerOf(alice), await entries(alice)];
    for (const [n, bad] of [-50, 0, 2.5].entries()) {
      // oxlint-disable-next-line no-await-in-loop -- one after another
      const exit = await services.run(
        Effect.exit(
          Play.use((play) =>
            play.send({ playerId: alice, guest: false }, market, [
              { id: `x-${n}`, leaf: [bad], keys: [`x-${n}`], pay: 100 },
            ]),
          ),
        ),
      );
      expect(Exit.isFailure(exit)).toBe(true);
    }
    expect([await ledgerOf(alice), await entries(alice)]).toEqual(before);
    expect(await services.account(alice)).toMatchObject({ balance: 90 });
  });

  it("is a guest's to spend on what is for everyone, and refused members_only, taking nothing, on what is for members", async () => {
    await spending();
    await raided(carol, 100);
    const asCarol = { player: carol, guest: true };
    expect(await sold("g-1", [30], ["a"], 0, asCarol)).toMatchObject({ results: [{ id: "g-1", notes: ["sold"] }] });
    expect(await services.account(carol)).toMatchObject({ balance: 70 });
    const before = [await ledgerOf(carol), await entries(carol)];
    expect(await sold("g-2", [20], ["b"], 500, { ...asCarol, for: "members" })).toMatchObject({
      results: [{ id: "g-2", refused: "members_only" }],
      view: { bought: 1 },
    });
    expect([await ledgerOf(carol), await entries(carol)]).toEqual(before);
    expect(await services.account(carol)).toMatchObject({ balance: 70 });
    await raided(alice, 100);
    expect(await sold("m-1", [20], ["b"], 0, { for: "members" })).toMatchObject({
      results: [{ id: "m-1", notes: ["sold"] }],
    });
    expect(await services.account(alice)).toMatchObject({ balance: 80 });
  });
});

const keptOf = async (player: PlayerId) =>
  Schema.decodeUnknownSync(
    Schema.Array(
      Schema.Struct({
        game: Schema.String,
        slot: Schema.String,
        data: Schema.fromJsonString(Schema.Unknown),
        at: Schema.Number,
      }),
    ),
  )(
    await services.query(
      (sql) =>
        sql`SELECT game, slot, data, updated_at AS at FROM play_kept WHERE player_id = ${player} ORDER BY game, slot`,
    ),
  );

interface Meeting {
  readonly slot: string;
  readonly text: string;
  readonly meet: string | null;
}
const isMeeting = (v: unknown): v is Meeting =>
  typeof v === "object" &&
  v !== null &&
  "slot" in v &&
  typeof v.slot === "string" &&
  "text" in v &&
  typeof v.text === "string" &&
  "meet" in v &&
  (v.meet === null || typeof v.meet === "string");
const MEETER: Game<{ n: number }, Meeting, { n: number }, Met | null> = {
  id: "town",
  create: () => ({ n: 0 }),
  advance: (state) => state,
  meets: (_, meeting) => (meeting.meet === null ? null : { slot: meeting.meet, avoid: [] }),
  apply: (state, meeting, ctx) =>
    meeting.text === "refuse"
      ? { refused: "refused" }
      : { state: { n: state.n + 1 }, notes: [ctx.met ?? null], keep: [{ slot: meeting.slot, data: meeting.text }] },
  view: (state) => state,
  decode: (text) => {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null && "n" in v && typeof v.n === "number" ? { n: v.n } : null;
  },
  encode: (state) => JSON.stringify(state),
  command: (v) => (isMeeting(v) ? { slot: v.slot, text: v.text, meet: v.meet } : null),
};
async function meetings(player: PlayerId, commands: readonly (Partial<Meeting> & { id: string })[], guest = false) {
  clock.now += 100;
  const sent = commands.map((c) => ({ id: c.id, slot: c.slot ?? "s", text: c.text ?? "", meet: c.meet ?? null }));
  const batch = await services.run(Play.use((play) => play.send({ playerId: player, guest }, played(MEETER), sent)));
  if (batch.status !== "done") throw new Error(`The batch was ${batch.status}`);
  return batch.results.map((r) => ("notes" in r ? r.notes[0] : r.refused));
}

const pick = (slot: string, not: PlayerId, roll: number, avoid: readonly PlayerId[] = []) =>
  services.run(Effect.flatMap(keptPieces, (kept) => kept.pick("town", slot, not, avoid, roll)));

describe("what a command leaves for others to meet", () => {
  it("is kept if the command is, newest over older; one past 16 KiB or at a slot Leaf does not allow is not, and the batch stands", async () => {
    const lines: unknown[] = [];
    const capture = Logger.layer([
      Logger.map(Logger.formatStructured, ({ annotations }) => void lines.push(annotations)),
    ]);
    const commands = [
      { id: "k-1", slot: "fits", text: "x".repeat(KEPT_BYTES - 2) },
      { id: "k-2", slot: "wide", text: "é".repeat(KEPT_BYTES / 2) },
      { id: "k-3", slot: "Not a slot", text: "" },
      { id: "k-4", slot: "x".repeat(65), text: "" },
      { id: "k-5", slot: "board:0:3", text: "older" },
      { id: "k-6", slot: "board:0:3", text: "newer" },
      { id: "k-7", slot: "nope", text: "refuse" },
    ].map(({ id, slot, text }) => ({ id, slot, text, meet: null }));
    const batch = await services.run(
      Play.use((play) => play.send({ playerId: alice, guest: false }, played(MEETER), commands)).pipe(
        Effect.provide(capture),
        Effect.provideService(References.MinimumLogLevel, "All"),
      ),
    );
    expect(batch).toMatchObject({ status: "done", rev: 1, view: { n: 6 } });
    expect(batch.status === "done" && batch.results.map((r) => ("notes" in r ? r.notes : r.refused))).toEqual([
      ...Array.from({ length: 6 }, () => [null]),
      "refused",
    ]);
    expect(await keptOf(alice)).toEqual([
      { game: "town", slot: "board:0:3", data: "newer", at: clock.now },
      { game: "town", slot: "fits", data: "x".repeat(KEPT_BYTES - 2), at: clock.now },
    ]);
    expect(lines.filter((a) => JSON.stringify(a).includes('"slot"'))).toEqual(
      ["wide", "Not a slot", "x".repeat(65)].map((slot) => ({ player: alice, game: "town", slot })),
    );
  });

  it("is nothing of a command refused", async () => {
    expect(await meetings(alice, [{ id: "r-1", text: "refuse" }])).toEqual(["refused"]);
    expect(await keptOf(alice)).toEqual([]);
  });

  it("is given to another player's command that meets its slot, picked by that command's dice, named as the boards name players, and never their own", async () => {
    await coinsOf(alice);
    await coinsOf(bob);
    expect(await meetings(alice, [{ id: "a-1", text: "Alice's", meet: "s" }])).toEqual([null]);
    expect(
      await meetings(bob, [
        { id: "b-1", text: "Bob's", meet: "s" },
        { id: "b-2", slot: "t", meet: "s" },
        { id: "b-3", slot: "w" },
      ]),
    ).toEqual([
      { player: alice, name: "Alice", data: "Alice's", of: 1 },
      { player: alice, name: "Alice", data: "Alice's", of: 1 },
      null,
    ]);
    expect(await meetings(bob, [{ id: "b-4", slot: "u", meet: "s" }])).toEqual([
      { player: alice, name: "Alice", data: "Alice's", of: 1 },
    ]);
    expect(
      await meetings(alice, [
        { id: "a-2", slot: "v", meet: "s" },
        { id: "a-3", slot: "v", meet: "nowhere" },
      ]),
    ).toEqual([{ player: bob, name: "Bob", data: "Bob's", of: 1 }, null]);
    await meetings(carol, [{ id: "c-1", text: "Carol's" }], true);
    const [met] = await meetings(alice, [{ id: "a-4", slot: "v", meet: "s" }]);
    expect([bob, carol]).toContain(Object(met).player);
    expect(met).toMatchObject({ of: 2, data: Object(met).player === bob ? "Bob's" : "Carol's" });
    const picked = (roll: number, not: PlayerId) => pick("s", not, roll).then(Option.map((l) => l.playerId));
    expect(await Promise.all([0, 1, 2, 0xffffffff].map((roll) => picked(roll, alice)))).toEqual(
      [bob, carol, bob, carol].map(Option.some),
    );
    expect(await Promise.all([0, 1, 2].map((roll) => picked(roll, dave)))).toEqual(
      [alice, bob, carol].map(Option.some),
    );
    expect(await pick("nowhere", dave, 3)).toEqual(Option.none());
    const avoiding = (roll: number) => pick("s", dave, roll, [bob]).then(Option.map((l) => [l.playerId, l.of]));
    expect(await Promise.all([0, 1, 2].map(avoiding))).toEqual(
      [
        [alice, 2],
        [carol, 2],
        [alice, 2],
      ].map(Option.some),
    );
    expect(await pick("s", dave, 0, [alice, bob, carol])).toEqual(Option.none());
  });
});

const given: { readonly room: number | undefined; readonly met: Met | undefined }[] = [];
const spied = played({
  ...RAID,
  apply: (state, c, ctx) => {
    if (c.do === "take") given.push({ room: state.held.main?.room, met: ctx.met });
    return RAID.apply(state, c, ctx);
  },
});
async function asBob(commands: readonly RaidCommand[]) {
  clock.now += Math.max(1, commands.length) * 100;
  const batch = await services.run(
    Play.use((play) => play.send({ playerId: bob, guest: false }, spied, ided(commands))),
  );
  if (batch.status !== "done") throw new Error(`The batch was ${batch.status}`);
  return { results: batch.results, view: viewOf(batch.view) };
}
type Table = (commands: readonly RaidCommand[]) => Promise<{ readonly view: TableView; readonly results: unknown }>;
const atHttp =
  (player: PlayerId): Table =>
  (commands) =>
    commanded(ided(commands), player);
async function planRoom(table: Table, view: TableView): Promise<TableView> {
  let now = view;
  for (let again = 0; again < 30; again++) {
    const commands = planCommands(now, SENSIBLE);
    if (commands.length === 0) return now;
    // oxlint-disable-next-line no-await-in-loop -- each batch is planned from Leaf's answer to the last
    now = (await table(commands)).view;
  }
  return now;
}
async function setOutTo(table: Table, room: number): Promise<TableView> {
  let view = (await table([{ do: "start", trail: 0 }])).view;
  for (let guard = 0; guard < 40 && view.held.main && view.held.main.room < room; guard++) {
    // oxlint-disable-next-line no-await-in-loop -- each room is planned from Leaf's answer to the last
    view = await planRoom(table, view);
    // oxlint-disable-next-line no-await-in-loop -- the next room is planned from Leaf's answer
    view = (await table([{ do: "fight" }, { do: "take" }])).view;
  }
  if (view.held.main?.room !== room) throw new Error(`The run did not reach room ${room}`);
  return view;
}
function sideOf(view: TableView) {
  const fought = view.held.main ? foughtOf(view.held.main) : null;
  return fought ? keptBoard(fought.setup) : undefined;
}

describe("a member's board at a sparring room of the Little Raid", () => {
  it("is kept as fought there, the newest over the older, and nothing of a command refused", async () => {
    const table = atHttp(alice);
    const view = await setOutTo(table, 2);
    expect(view.held.main ? picksOf(view.held.main)[0]?.kind : null).toBe("component");
    const refused = await table([{ do: "fight" }]);
    expect(refused.results).toEqual([{ id: expect.any(String), refused: "pick_component" }]);
    expect(await keptOf(alice)).toEqual([]);
    await planRoom(table, view);
    const first = sideOf((await table([{ do: "fight" }])).view);
    expect(first?.figures.length).toBeGreaterThan(0);
    expect(await keptOf(alice)).toEqual([{ game: "raid", slot: "board:0:2", data: first, at: clock.now }]);
    await table([{ do: "take" }]);
    await planRoom(table, await setOutTo(table, 2));
    const second = sideOf((await table([{ do: "fight" }])).view);
    expect(await keptOf(alice)).toEqual([{ game: "raid", slot: "board:0:2", data: second, at: clock.now }]);
  });

  it("is given to another member's take into that room, with their name, never their own; with nobody else's, nothing is", async () => {
    given.length = 0;
    await coinsOf(alice);
    await planRoom(asBob, await setOutTo(asBob, 1));
    await asBob([{ do: "fight" }, { do: "take" }]);
    expect(given.map((g) => g.room)).toEqual([0, 1]);
    expect(given.every((g) => g.met === undefined)).toBe(true);
    await planRoom(asBob, (await asBob([])).view);
    await asBob([{ do: "fight" }, { do: "take" }]);
    const alices = atHttp(alice);
    await planRoom(alices, await setOutTo(alices, 2));
    const board = sideOf((await alices([{ do: "fight" }])).view);
    given.length = 0;
    await planRoom(asBob, await setOutTo(asBob, 1));
    const taken = await asBob([{ do: "fight" }, { do: "take" }]);
    expect(given.at(-1)).toEqual({ room: 1, met: { player: alice, name: "Alice", data: board, of: 1 } });
    expect(given.slice(0, -1).every((g) => g.met === undefined)).toBe(true);
    const foe = taken.view.held.main?.foe;
    if (foe?.by === undefined) expect(foe && regularOf(foe)).not.toBeNull();
    else
      expect(foe).toMatchObject({
        who: "Alice",
        by: alice,
        title: "their board at this room",
        figures: board?.figures,
      });
  });
});

const standings = () => services.query((sql) => sql`SELECT * FROM standings`);

describe("a standing", () => {
  const till = played({ ...TILL, standing: (state) => ({ score: state.bought * 10, also: { bought: state.bought } }) });
  const paid = (id: string, price: number, playing = { playerId: alice, guest: false }) =>
    services.run(Play.use((play) => play.send(playing, till, [{ id, pay: 0, price, free: true }])));

  it("is written in the transaction of a batch that changed the state, and not by one that changed nothing", async () => {
    expect(await paid("t-1", 1000)).toMatchObject({ results: [{ id: "t-1", refused: "not_enough_coins" }] });
    expect(await standings()).toEqual([]);
    clock.now += 1000;
    await paid("t-2", 100);
    const written = {
      player_id: alice,
      game: "works",
      score: 10,
      also: '{"bought":1}',
      guest: 0,
      updated_at: clock.now,
    };
    expect(await standings()).toEqual([written]);
    clock.now += 1000;
    await paid("t-3", 1000);
    expect(await standings()).toEqual([written]);
    await paid("t-4", 100, { playerId: carol, guest: true });
    expect(await standings()).toContainEqual({ ...written, player_id: carol, guest: 1, updated_at: clock.now });
  });
});

const stand = (player: PlayerId, score: number, at: number, guest = false) =>
  services.run(
    PlayStore.use((store) => store.stand(player, "works", null, null, { score, also: { tier: score % 5 } }, guest, at)),
  );
const named = (player: PlayerId, name: string) =>
  services.run(PlayerNames.use((names) => names.remember(player, name, clock.now)));
const boardOf = async (game = "works", player: PlayerId = alice) => {
  const response = await send("GET", `/v1/game/play/${game}/standings`, undefined, player);
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(Standings)(await response.json());
};
const stranger = (n: number) => playerId(`20000000-0000-0000-0000-${String(n).padStart(12, "0")}`);
const row = (place: number, id: PlayerId, name: string, score: number, more: object = {}) => ({
  place,
  id,
  name,
  guest: false,
  score,
  also: { tier: score % 5 },
  you: false,
  ...more,
});

describe("the board", () => {
  it("lists the highest scores first, a tie going to whoever reached it first, guests too, with each place and the caller's own", async () => {
    await named(alice, "Alice");
    await named(bob, "Bob");
    await named(carol, "Carol");
    await stand(bob, 500, T0 + 2);
    await stand(carol, 500, T0 + 1, true);
    await stand(alice, 200, T0);
    await stand(stranger(1), 300, T0);
    await stand(dave, 0, T0);
    expect(await boardOf()).toEqual({
      top: [
        row(1, carol, "Carol", 500, { guest: true }),
        row(1, bob, "Bob", 500),
        row(3, stranger(1), "Someone", 300),
        row(4, alice, "Alice", 200, { you: true }),
      ],
      you: { place: 4, score: 200, also: { tier: 0 } },
    });
    await stand(bob, 500, T0 + 9);
    expect((await boardOf()).top.map((r) => r.name)).toEqual(["Carol", "Bob", "Someone", "Alice"]);
  });

  it("keeps whoever is on a board known to Leaf, so a guest long gone still has their name and face looked up", async () => {
    await stand(stranger(2), 700, T0, true);
    const known = await services.run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        return yield* knownAmong(sql, [stranger(2), stranger(3)], T0 + 3 * DAY);
      }),
    );
    expect([...known]).toEqual([stranger(2)]);
  });

  it(`shows only the top ${BOARD_MOST}, and the caller's place among everyone when they are not in it`, async () => {
    for (let n = 1; n <= BOARD_MOST + 2; n++) {
      // oxlint-disable-next-line no-await-in-loop -- one after another
      await stand(stranger(n), 1000 - n * 10, T0);
    }
    await stand(alice, 1000 - BOARD_MOST * 10, T0 + 1);
    const board = await boardOf();
    expect(board.top).toHaveLength(BOARD_MOST);
    expect(board.top.at(-1)).toMatchObject({ place: BOARD_MOST, score: 1000 - BOARD_MOST * 10, you: false });
    expect(board.top.some((r) => r.you)).toBe(false);
    expect(board.you).toMatchObject({ place: BOARD_MOST, score: 1000 - BOARD_MOST * 10 });
  });

  it("is empty for a game nobody stands in yet, has no place for a player not on it, and is only for a game Leaf plays", async () => {
    await stand(bob, 500, T0);
    expect(await boardOf("raid")).toEqual({ top: [], you: null });
    expect((await boardOf()).you).toBeNull();
    const chess = await send("GET", "/v1/game/play/chess/standings");
    expect([chess.status, await codeOf(chess)]).toEqual([404, "no_such_game"]);
    const signedOut = await app.request("/v1/game/play/works/standings");
    expect(signedOut.status).toBe(401);
  });
});

describe("setting out afresh", () => {
  it("before a room is fought is refused: no new opening, nothing paid, nothing logged", async () => {
    const begun = await commanded(
      ided([
        { do: "start", trail: 0 },
        { do: "choose", option: 0 },
      ]),
    );
    const again = await commanded(ided([{ do: "start", trail: 0 }, { do: "abandon" }, { do: "start", trail: 0 }]));
    expect(again.results.map((r) => ("notes" in r ? r.notes : r.refused))).toEqual([
      "unfought",
      "unfought",
      "unfought",
    ]);
    expect(again.rev).toBe(begun.rev);
    expect(again.state).toEqual(begun.state);
    expect(await services.query((sql) => sql`SELECT kind FROM activity`)).toEqual([{ kind: "raid_started" }]);
    expect(await entries(alice)).toHaveLength(1);
  });
});

const logged = (n: number) => Array.from({ length: n }, (_, i) => ({ kind: "raid_room", data: { room: i } }));
const log = (n: number, now = clock.now) =>
  services.run(PlayStore.use((store) => store.log(alice, "raid", logged(n), now)));
const count = async (player: PlayerId = alice) =>
  Object((await services.query((sql) => sql`SELECT count(*) AS n FROM activity WHERE player_id = ${player}`))[0]).n;

describe("what players did", () => {
  it("is logged up to 1,000 a player a UTC day, and past that not, while the play goes on", async () => {
    await log(LOGGED_A_DAY - 2);
    await log(5);
    expect(await count()).toBe(LOGGED_A_DAY);
    const begun = await commanded(ided([{ do: "start", trail: 0 }]));
    expect(begun.view.begun.main).toBe(1);
    expect(await count()).toBe(LOGGED_A_DAY);
    await commanded(ided([{ do: "start", trail: 0 }]), bob);
    expect(await count(bob)).toBe(1);
    await log(3, Date.UTC(2026, 10, 26));
    expect(await count()).toBe(LOGGED_A_DAY + 3);
  });

  it("is kept 180 days: older rows go when new ones are written", async () => {
    await log(1, T0 - ACTIVITY_KEPT_MS - 1);
    await log(1, T0 - ACTIVITY_KEPT_MS + DAY);
    expect(await count()).toBe(2);
    await log(1);
    expect(await services.query((sql) => sql`SELECT at FROM activity ORDER BY at`)).toEqual([
      { at: T0 - ACTIVITY_KEPT_MS + DAY },
      { at: T0 },
    ]);
  });
});

function yardOf(state: unknown) {
  const view = readYardView(state);
  const yard = view && FACTORY.decode(view.yard);
  if (!view || !yard) throw new Error(`Not a yard: ${JSON.stringify(state)}`);
  return { clock: view.clock, yard };
}
function answerOf(state: unknown) {
  const answer = readAnswer(state);
  if (!answer) throw new Error(`Not an answer: ${JSON.stringify(state)}`);
  return answer;
}

describe("the Works", () => {
  const MINUTE = 60_000;

  it("discards the whole unsaved batch when a command throws after changing the held yard", async () => {
    const owner = { playerId: alice, guest: false };
    let fail = true;
    const game = played(FACTORY, {
      inPlace: (yard, command, ctx, balance) => {
        const did = applyWithPurse(yard, command, ctx, balance);
        if (fail && command.id === "second" && !("refused" in did)) {
          fail = false;
          throw new Error("failed after building");
        }
        return did;
      },
    });
    const commands = [
      { id: "first", do: "build", kind: "belt", ...near(-4, -3), dir: 0, tick: 0 },
      { id: "second", do: "build", kind: "belt", ...near(-3, -3), dir: 0, tick: 0 },
    ];
    const play = await services.run(Play);
    const opened = await services.run(play.open(owner, game));
    const saved = await storedYard();
    const failed = await services.run(Effect.exit(play.send(owner, game, commands)));
    expect(Exit.isFailure(failed)).toBe(true);
    expect(fail).toBe(false);
    expect(await storedYard()).toEqual(saved);
    expect(await services.run(play.open(owner, game))).toEqual(opened);
    expect(await services.run(play.send(owner, game, commands))).toMatchObject({
      status: "done",
      results: commands.map(({ id }) => ({ id, notes: [] })),
    });
  });

  it("spends from the remaining balance and keeps both sides of a refused command", async () => {
    const y = createYard({ seed: 7, tier: 6 });
    y.at = clock.now;
    y.till = 100 * MILLI;
    const text = FACTORY.encode(y);
    await services.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${alice}, 'works', 1, ${text}, ${clock.now})`,
    );
    const batch = [
      { id: "built", do: "build", kind: "assembler", ...near(-6, -4), dir: 0, tick: 0 },
      { id: "short", do: "build", kind: "assembler", ...near(3, -4), dir: 0, tick: 0 },
      { id: "recipe", do: "recipe", ...near(-5, -3), item: "lantern", tick: 0 },
    ];
    const done = await send("POST", "/v1/game/play/works", { commands: batch });
    expect(Schema.decodeUnknownSync(Answered)(await done.json()).results).toEqual([
      { id: "built", notes: [] },
      { id: "short", refused: "not_enough_coins" },
      { id: "recipe", notes: [] },
    ]);
    expect(await coinsOf(alice)).toBe(0);
    for (const raw of batch) {
      if (raw.id === "short") continue;
      const c = readCommand(raw);
      if (!c || "refused" in playWorks(y, c)) throw new Error("the control command failed");
    }
    expect((await storedYard()).state).toBe(FACTORY.encode(y));
  });

  it("is Leaf's: a yard opened, built on, worked a minute by Leaf's clock, and its till paid into the ledger", async () => {
    const opening = await send("GET", "/v1/game/play/works");
    const { clock: tick, yard } = yardOf(Schema.decodeUnknownSync(Shown)(await opening.json()).state);
    expect(yard.seed).toBeNull();
    const { legs } = writeAct({ do: "lay", legs: route(yard, xy(-2, -3), xy(-1, -1)) ?? [] });
    expect(Array.isArray(legs) && legs.length).toBeGreaterThan(0);
    const built = await send("POST", "/v1/game/play/works", {
      commands: [
        { id: "w-1", do: "build", kind: "gatherer", ...near(-4, -3), dir: 0, tick },
        { id: "w-2", do: "build", kind: "mill", ...near(-3, -3), dir: 0, tick },
        { id: "w-3", do: "lay", legs, tick },
      ],
    });
    const after = Schema.decodeUnknownSync(Answered)(await built.json());
    expect(after.results).toEqual([
      { id: "w-1", notes: [] },
      { id: "w-2", notes: [] },
      { id: "w-3", notes: [] },
    ]);
    expect(await coinsOf(alice)).toBe(300);
    clock.now += MINUTE;
    const collected = await send("POST", "/v1/game/play/works", {
      commands: [{ id: "w-4", do: "collect", tick: tick + 600 }],
    });
    expect(collected.status).toBe(200);
    const yardNow = yardIn((await storedYard()).state);
    expect(yardNow.done.map((g) => GOALS[g]?.id)).toEqual(["planks"]);
    expect(yardNow.till).toBeLessThan(MILLI);
    expect(await coinsOf(alice)).toBeGreaterThanOrEqual(380);
    expect(await entries(alice)).toEqual([
      { amount: 300, reason: "Welcome to Guild Town", game: null, key: `welcome:${alice}` },
      {
        amount: (await coinsOf(alice)) - 300,
        reason: "Earned in the Works",
        game: "works",
        key: `works:${alice}:${await bornOf(alice, "works")}:bank:0`,
      },
    ]);
    expect(await services.query((sql) => sql`SELECT kind FROM activity WHERE game = 'works'`)).toEqual([
      { kind: "works_story" },
    ]);
    const earned = (await coinsOf(alice)) - 300;
    expect(await boardOf()).toEqual({
      top: [{ place: 1, id: alice, name: "Alice", guest: false, score: earned, also: { tier: 0 }, you: true }],
      you: { place: 1, score: earned, also: { tier: 0 } },
    });

    clock.now += MINUTE;
    const coinsBefore = await entries(alice);
    const visited = Schema.decodeUnknownSync(Shown)(await (await visit(alice, "works", bob)).json());
    const own = Schema.decodeUnknownSync(Shown)(await (await send("GET", "/v1/game/play/works")).json());
    expect(visited).toEqual(own);
    expect(yardOf(visited.state).yard.tick).toBeGreaterThan(yardNow.tick);
    expect((await storedPlay(alice)).map((found) => found.rev)).toEqual([visited.rev]);
    expect(await entries(alice)).toEqual(coinsBefore);
    expect(await personOf(alice, bob)).toEqual({
      id: alice,
      name: "Alice",
      games: { works: { place: 1, score: earned, also: { tier: 0 }, played: 0, afk: 0, spent: 0 } },
      played: 0,
      afk: 0,
    });
  });
});

const roomNow = () => services.run(Coins.use((coins) => coins.room(alice, clock.now)));
const yardShown = async (): Promise<Yard> =>
  yardOf(Schema.decodeUnknownSync(Shown)(await (await send("GET", "/v1/game/play/works")).json()).state).yard;

describe("a page playing by other rules than Leaf's", () => {
  it("has none of its batch done, from a land other than Leaf's: it is answered as a read, with Leaf's rules", async () => {
    const opening = await send("GET", "/v1/game/play/works");
    const { clock: tick } = yardOf(Schema.decodeUnknownSync(Shown)(await opening.json()).state);
    const built = await send("POST", "/v1/game/play/works", {
      commands: [{ id: "w-1", do: "build", kind: "belt", ...near(-4, -3), dir: 0, tick }],
    });
    expect(Schema.decodeUnknownSync(Answered)(await built.json()).results).toEqual([{ id: "w-1", notes: [] }]);
    const before = await storedYard();
    const remove = async (rules: string | undefined) => {
      const sent = await send("POST", "/v1/game/play/works", {
        rules,
        commands: [{ id: `r-${String(rules)}`, do: "remove", ...near(-4, -3), tick }],
      });
      const body: unknown = await sent.json();
      return { answer: [sent.status, Object(body).results, Object(body).rules], kept: await storedYard() };
    };
    const answered = { answer: [200, [], GAMES.works.rules], kept: before };
    expect(await remove("a-page-of-other-rules")).toEqual(answered);
    expect((await yardShown()).kind[tileNear(-4, -3)]).toBe(BELT);
    const legacy = await remove(undefined);
    expect(legacy.answer[0]).toBe(200);
    expect(legacy.answer[1]).toHaveLength(1);
    expect(legacy.answer[2]).toBe(GAMES.works.rules);
    expect((await yardShown()).kind[tileNear(-4, -3)]).not.toBe(BELT);
  });
});

describe("a yard kept on more land than Leaf's", () => {
  it("is left exactly as it is, as a newer Leaf's: still due, through a tend, a read and a command", async () => {
    const text = FACTORY.encode(outward());
    await services.query(
      (sql) => sql`
        INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at) VALUES (${alice}, 'works', 1, ${text}, ${T0}, ${T0})
      `,
    );
    const before = await services.query((sql) => sql`SELECT * FROM play_state WHERE player_id = ${alice}`);
    clock.now += 60_000;
    await tending();
    const opening = await send("GET", "/v1/game/play/works");
    expect([opening.status, await codeOf(opening)]).toEqual([409, "state_unreadable"]);
    const sent = await send("POST", "/v1/game/play/works", { commands: [{ id: "w-1", do: "collect", tick: 0 }] });
    expect([sent.status, await codeOf(sent)]).toEqual([409, "state_unreadable"]);
    expect(await services.query((sql) => sql`SELECT * FROM play_state WHERE player_id = ${alice}`)).toEqual(before);
    expect(await dueOf("works")).toBe(T0);
  });
});

describe("a blueprint code in the Works", () => {
  it("keeps the blueprint a code from another yard is, as Leaf reads it; a broken code is refused and keeps nothing", async () => {
    const other = createYard({ seed: 3, tier: 5 });
    const done = (c: Record<string, unknown>): void => {
      const read = readCommand({ tick: other.tick, ...c });
      if (!read || "refused" in playWorks(other, read)) throw new Error(`${JSON.stringify(c)} was not done`);
    };
    done({ do: "build", kind: "mill", ...near(-3, -3), dir: 0 });
    done({ do: "build", kind: "belt", ...near(-2, -3), dir: 0 });
    done({ do: "saveBlueprint", slot: 0, tiles: inArea(other, ...xy(-3, -3), ...xy(-2, -3)) });
    const kept = other.blueprints[0];
    const code = kept ? blueprintCode(kept) : null;
    await yardShown();
    const w = createYard({ seed: 7, tier: 3 });
    w.at = clock.now;
    const text = FACTORY.encode(w);
    await services.query(
      (sql) =>
        sql`UPDATE play_state SET rev = rev + 1, state = ${text}, updated_at = ${clock.now}
            WHERE player_id = ${alice} AND game = 'works'`,
    );
    const opening = await send("GET", "/v1/game/play/works");
    const { clock: tick } = yardOf(Schema.decodeUnknownSync(Shown)(await opening.json()).state);
    const sent = [
      { id: "p-1", tick, do: "pasteBlueprint", slot: 0, code: `${code ?? ""}A` },
      { id: "p-2", tick, do: "pasteBlueprint", slot: 0, code },
    ];
    const answered = await send("POST", "/v1/game/play/works", { commands: sent });
    expect(Schema.decodeUnknownSync(Answered)(await answered.json()).results).toEqual([
      { id: "p-1", refused: "cannot_paste_blueprint" },
      { id: "p-2", notes: [] },
    ]);
    expect((await yardShown()).blueprints).toEqual(
      Array.from({ length: BLUEPRINTS_MOST }, (_, k) => (k === 0 ? (kept ?? null) : null)),
    );
  });
});

describe("the assembler in the Works", () => {
  it("is built, told what to make and raised from its card by Leaf as the page does it, to the same check, for 400 and then 800 Coins", async () => {
    await yardShown();
    const w = createYard({ seed: 7, tier: 6 });
    w.history = [];
    w.at = clock.now;
    const text = FACTORY.encode(w);
    await services.query(
      (sql) =>
        sql`UPDATE play_state SET rev = rev + 1, state = ${text}, updated_at = ${clock.now} WHERE player_id = ${alice}`,
    );
    const grant = { amount: 1200, reason: "A test's grant", game: null, key: `grant:${alice}` };
    await services.run(Coins.use((coins) => coins.post(alice, grant, clock.now)));
    const opening = Schema.decodeUnknownSync(Shown)(await (await send("GET", "/v1/game/play/works")).json());
    const { clock: tick, yard: copy } = yardOf(opening.state);
    const own = tileNear(-6, -4);
    const commands = [
      { id: "a-1", do: "build", kind: "assembler", ...near(-6, -4), dir: 0, tick },
      { id: "a-2", do: "recipe", ...near(-5, -3), item: "lantern", tick },
      { id: "a-3", do: "upgrade", tiles: [tileNear(-7, -5)], grade: 2, kind: "assembler", from: 1, price: 800, tick },
    ];
    const answered = await send("POST", "/v1/game/play/works", { commands });
    const { results, state } = Schema.decodeUnknownSync(Answered)(await answered.json());
    expect(results).toEqual(commands.map((c) => ({ id: c.id, notes: [] })));
    for (const c of commands) {
      const read = readCommand(c);
      if (!read || "refused" in playWorks(copy, read)) throw new Error(`${c.id} was not done on the copy`);
    }
    expect(state).toMatchObject({ clock: tick, tick, check: check(copy) });
    const yard = await yardShown();
    expect([yard.kind[own], yard.grade[own], yard.set[own]]).toEqual([copy.kind[own], 2, item("lantern")]);
    expect((await entries(alice)).slice(-2).map((e) => [e.amount, e.reason])).toEqual([
      [-400, "Built in the Works"],
      [-800, "Upgraded in the Works"],
    ]);
  });
});

describe("an Undo in the Works", () => {
  let ids = 0;
  async function works(commands: readonly Record<string, unknown>[]) {
    const opening = await send("GET", "/v1/game/play/works");
    const { clock: tick, yard } = yardOf(Schema.decodeUnknownSync(Shown)(await opening.json()).state);
    const sent = commands.map((c) => ({ id: `u-${++ids}`, tick, ...c }));
    const answered = await send("POST", "/v1/game/play/works", { commands: sent });
    return { yard, results: Schema.decodeUnknownSync(Answered)(await answered.json()).results };
  }
  const millTaken = [
    { do: "build", kind: "mill", ...near(-3, -3), dir: 0 },
    { do: "build", kind: "mill", ...near(0, -6), dir: 0 },
    { do: "remove", ...near(0, -6) },
  ];

  it("puts back what was taken away and takes back what it gave; undone again, gives back what it cost: the Coins net to nothing, none of it earned", async () => {
    const roomBefore = await roomNow();
    expect((await works(millTaken)).results.map((r) => "refused" in r)).toEqual([false, false, false]);
    const [, paid, gave] = await entries(alice);
    expect([paid?.amount, gave?.amount]).toEqual([-Number(gave?.amount), Number(gave?.amount)]);
    const undone = async () => (await works([{ do: "undo", entry: (await yardShown()).history.at(-1)?.id }])).results;
    expect(await undone()).toEqual([{ id: `u-${ids}`, notes: [] }]);
    expect(await undone()).toEqual([{ id: `u-${ids}`, notes: [] }]);
    expect((await yardShown()).history.length).toBe(1);
    const back = (await entries(alice)).slice(3);
    expect(back.map((e) => [e.amount, e.reason])).toEqual([
      [-Number(gave?.amount), "Undone in the Works"],
      [Number(gave?.amount), "Undone in the Works"],
    ]);
    expect(
      await services.query(
        (sql) => sql`SELECT amount, earned FROM coin_entries WHERE reason = 'Undone in the Works' ORDER BY id`,
      ),
    ).toEqual([
      { amount: -Number(gave?.amount), earned: 1 },
      { amount: Number(gave?.amount), earned: 0 },
    ]);
    expect([await coinsOf(alice), await roomNow()]).toEqual([300, roomBefore]);
  });

  it("names what it undoes by the command that did it: a page's Undo of its own build Leaf turned down is refused, and another page's build stands", async () => {
    const opening = await send("GET", "/v1/game/play/works");
    const { clock: tick } = yardOf(Schema.decodeUnknownSync(Shown)(await opening.json()).state);
    const commands = (...cs: Record<string, unknown>[]) =>
      send("POST", "/v1/game/play/works", { commands: cs.map((c) => Object.assign({ tick }, c)) }).then(
        async (r) => Schema.decodeUnknownSync(Answered)(await r.json()).results,
      );
    expect(await commands({ id: "a-1", do: "build", kind: "belt", ...near(-3, -3), dir: 0 })).toEqual([
      { id: "a-1", notes: [] },
    ]);
    expect(
      await commands(
        { id: "b-1", do: "build", kind: "mill", ...near(-3, -3), dir: 0 },
        { id: "b-2", do: "undo", entry: "b-1" },
      ),
    ).toEqual([
      { id: "b-1", refused: "cannot_build" },
      { id: "b-2", refused: "cannot_undo" },
    ]);
    const yard = await yardShown();
    expect([yard.kind[tileNear(-3, -3)], yard.history.map((e) => e.id)]).toEqual([BELT, ["a-1"]]);
  });

  it("puts a plan of the whole yard back as one command for its net price, and undoes it as one: the ledger nets to nothing", async () => {
    const w = createYard({ seed: 7, tier: 5 });
    const done = (c: Record<string, unknown>): void => {
      const read = readCommand({ tick: w.tick, ...c });
      if (!read || "refused" in playWorks(w, read)) throw new Error(`${JSON.stringify(c)} was not done`);
    };
    done({ do: "build", kind: "mill", ...near(-3, -3), dir: 0 });
    done({ do: "build", kind: "crate", ...near(0, -6), dir: 0 });
    done({ do: "build", kind: "bench", ...near(1, -6), dir: 0 });
    done({ do: "saveYard", slot: 0 });
    done({ do: "remove", ...near(0, -6) });
    done({ do: "remove", ...near(1, -6) });
    w.history = [];
    w.at = clock.now;
    await yardShown();
    const text = FACTORY.encode(w);
    await services.query(
      (sql) =>
        sql`UPDATE play_state SET rev = rev + 1, state = ${text}, updated_at = ${clock.now} WHERE player_id = ${alice}`,
    );
    const before = await yardShown();
    expect((await works([{ do: "placeBlueprint", slot: 0, turns: 0, x: 0, y: 0 }])).results).toEqual([
      { id: `u-${ids}`, notes: [] },
    ]);
    const placed = await yardShown();
    expect([placed.kind[tileNear(0, -6)], placed.kind[tileNear(1, -6)], placed.kind[tileNear(-3, -3)]]).toEqual([
      CRATE,
      BENCH,
      before.kind[tileNear(-3, -3)],
    ]);
    expect((await entries(alice)).slice(-1)).toEqual([
      { amount: -60, reason: "Built in the Works", game: "works", key: expect.any(String) },
    ]);
    expect(await coinsOf(alice)).toBe(240);
    const entry = placed.history.at(-1)?.id;
    expect((await works([{ do: "undo", entry }])).results).toEqual([{ id: `u-${ids}`, notes: [] }]);
    expect((await entries(alice)).slice(-1)).toEqual([
      { amount: 60, reason: "Undone in the Works", game: "works", key: expect.any(String) },
    ]);
    expect([await coinsOf(alice), (await yardShown()).kind]).toEqual([300, before.kind]);
  });

  it("fells a redwood on a plot the yard owns, once felling is studied, for 1,000 Coins the first, and refuses one on a plot it does not; it is never undone", async () => {
    const w = createYard({ seed: 7, tier: 6 });
    const read = readCommand({ tick: w.tick, do: "buyPlot", plot: "meadow", price: 300 });
    if (!read || "refused" in playWorks(w, read)) throw new Error("the Meadow was not bought");
    w.history = [];
    w.at = clock.now;
    await yardShown();
    const text = FACTORY.encode(w);
    await services.query(
      (sql) =>
        sql`UPDATE play_state SET rev = rev + 1, state = ${text}, updated_at = ${clock.now} WHERE player_id = ${alice}`,
    );
    const grant = { amount: 1000, reason: "A test's grant", game: null, key: `grant:${alice}` };
    await services.run(Coins.use((coins) => coins.post(alice, grant, clock.now)));
    const tree = tileNear(-2, 15);
    expect((await works([{ do: "fell", ...near(-14, -4), price: 1000 }])).results).toEqual([
      { id: `u-${ids}`, refused: "cannot_fell" },
    ]);
    const opening = await send("GET", "/v1/game/play/works");
    const { clock: tick } = yardOf(Schema.decodeUnknownSync(Shown)(await opening.json()).state);
    const priceless = await send("POST", "/v1/game/play/works", {
      commands: [{ id: `u-${++ids}`, tick, do: "fell", ...near(-1, 16) }],
    });
    expect([priceless.status, await codeOf(priceless)]).toEqual([400, "invalid_command"]);
    expect((await works([{ do: "fell", ...near(-1, 16), price: 1000 }])).results).toEqual([
      { id: `u-${ids}`, notes: [] },
    ]);
    expect((await entries(alice)).slice(-1)).toEqual([
      { amount: -1000, reason: "Felled in the Works", game: "works", key: expect.any(String) },
    ]);
    const felled = await yardShown();
    expect([await coinsOf(alice), redwoodAt(felled, tree), felled.history]).toEqual([300, false, []]);
    expect((await works([{ do: "build", kind: "belt", ...near(-2, 15), dir: 0 }])).results).toEqual([
      { id: `u-${ids}`, notes: [] },
    ]);
    const built = (await yardShown()).history.at(-1)?.id;
    expect((await works([{ do: "undo", entry: built }])).results).toEqual([{ id: `u-${ids}`, notes: [] }]);
    expect((await yardShown()).history).toEqual([]);
    expect((await works([{ do: "undo", entry: "the-felling" }])).results).toEqual([
      { id: `u-${ids}`, refused: "cannot_undo" },
    ]);
    expect([await coinsOf(alice), redwoodAt(await yardShown(), tree)]).toEqual([300, false]);
  });

  it("buys a plot only at the price the page showed: of two plots of the new land in one batch, the second, risen by the first, is refused and charges nothing", async () => {
    const w = createYard({ seed: 7, tier: 5 });
    for (const plot of ["meadow", "bank", "stream", "grove", "seam", "quarry", "hollow", "pond"] as const) {
      const read = readCommand({ tick: w.tick, do: "buyPlot", plot, price: plotPrice(w, plotOn(w.land, plot)) });
      if (!read || "refused" in playWorks(w, read)) throw new Error(`${plot} was not bought`);
    }
    w.cleared.push(plotOn(w.land, "workings"), plotOn(w.land, "skyfall"));
    w.history = [];
    w.at = clock.now;
    await yardShown();
    const text = FACTORY.encode(w);
    await services.query(
      (sql) =>
        sql`UPDATE play_state SET rev = rev + 1, state = ${text}, updated_at = ${clock.now} WHERE player_id = ${alice}`,
    );
    const grant = { amount: 300_000, reason: "A test's grant", game: null, key: `grant:${alice}` };
    await services.run(Coins.use((coins) => coins.post(alice, grant, clock.now)));
    const { results } = await works([
      { do: "buyPlot", plot: "workings", price: 3500 },
      { do: "buyPlot", plot: "skyfall", price: 22_300 },
    ]);
    expect(results).toEqual([
      { id: `u-${ids - 1}`, notes: [] },
      { id: `u-${ids}`, refused: "plot_not_for_sale" },
    ]);
    expect((await entries(alice)).slice(-1)).toEqual([
      { amount: -3500, reason: "A plot for the Works", game: "works", key: expect.any(String) },
    ]);
    expect(await coinsOf(alice)).toBe(296_800);
    expect((await works([{ do: "buyPlot", plot: "skyfall", price: 22_500 }])).results).toEqual([
      { id: `u-${ids}`, notes: [] },
    ]);
    expect([await coinsOf(alice), (await yardShown()).plots.length]).toEqual([274_300, 11]);
  });

  it("is refused whole when another game has spent the Coins it would take back since: the yard and the ledger as they were", async () => {
    await works(millTaken);
    const gave = Number((await entries(alice)).at(-1)?.amount);
    const entry = (await yardShown()).history.at(-1)?.id;
    const spend = (await coinsOf(alice)) - gave + 1;
    await services.run(
      Play.use((play) => play.send({ playerId: alice, guest: false }, played(SHOP), [{ id: "l-1", price: spend }])),
    );
    expect(await coinsOf(alice)).toBe(gave - 1);
    const before = [await stored(alice, "works"), await entries(alice)];
    const { results } = await works([{ do: "undo", entry }]);
    expect(results).toEqual([{ id: `u-${ids}`, refused: "not_enough_coins" }]);
    expect([await stored(alice, "works"), await entries(alice)]).toEqual(before);
    expect((await yardShown()).history.at(-1)?.id).toBe(entry);
  });
});

describe("a batch's answer", () => {
  it("for the Works holds no yard: Leaf's clock, and the yard's tick, check, orders hung that do not count yet and designs' measures on their way, as the page works them out", async () => {
    const opening = Schema.decodeUnknownSync(Shown)(await (await send("GET", "/v1/game/play/works")).json());
    const { clock: tick, yard: copy } = yardOf(opening.state);
    const built = await send("POST", "/v1/game/play/works", {
      commands: [{ id: "w-1", do: "build", kind: "gatherer", ...near(-4, -3), dir: 0, tick }],
    });
    const same = readCommand({ id: "w-1", do: "build", kind: "gatherer", ...near(-4, -3), dir: 0, tick });
    if (!same) throw new Error("not a command");
    expect("refused" in playWorks(copy, same)).toBe(false);
    const { state } = Schema.decodeUnknownSync(Answered)(await built.json());
    expect(state).toEqual({ clock: tick, tick, check: check(copy), hung: [], landing: [] });
    expect(
      yardOf(Schema.decodeUnknownSync(Shown)(await (await send("GET", "/v1/game/play/works")).json()).state).yard.kind,
    ).toEqual(copy.kind);
    expect((await shownYard(await visit(alice, "works", bob))).yard.kind).toEqual(copy.kind);
    clock.now += 60 * 60_000;
    expect((await shownYard(await send("GET", "/v1/game/play/works"))).yard.away?.seconds).toBe(3600 - LEAD / 10);
  });

  it("once its page found its copy not Leaf's, is followed by an opening that says the tick, which Leaf logs with whose and which game, once a minute", async () => {
    const lines: { message: unknown; annotations: unknown }[] = [];
    const capture = Logger.layer([
      Logger.map(Logger.formatStructured, ({ message, annotations }) => void lines.push({ message, annotations })),
    ]);
    const opening = await services.run(
      Play.use((play) => play.open({ playerId: alice, guest: false }, GAMES.works, 1234)).pipe(
        Effect.provide(capture),
        Effect.provideService(References.MinimumLogLevel, "All"),
      ),
    );
    expect(opening.status).toBe("open");
    const again = (tick: number) =>
      services.run(
        Play.use((play) => play.open({ playerId: alice, guest: false }, GAMES.works, tick)).pipe(
          Effect.provide(capture),
          Effect.provideService(References.MinimumLogLevel, "All"),
        ),
      );
    await again(1235);
    clock.now += 59_000;
    await again(1236);
    clock.now += 1_000;
    await again(1237);
    expect(lines.filter((l) => JSON.stringify(l.message).includes("not Leaf's")).map((l) => l.annotations)).toEqual([
      { player: alice, game: "works", tick: 1234 },
      { player: alice, game: "works", tick: 1237 },
    ]);
    expect(lines.filter((l) => JSON.stringify(l.message).includes("not Leaf's")).slice(0, 1)).toEqual([
      {
        message: "A page's copy of the works state was not Leaf's",
        annotations: { player: alice, game: "works", tick: 1234 },
      },
    ]);
    expect((await send("GET", "/v1/game/play/works?differs=1234")).status).toBe(200);
  });

  it("for the other games is their state, as an opening gives it", async () => {
    for (const game of ["raid", "town", "pulls"]) {
      // oxlint-disable-next-line no-await-in-loop -- one game after another
      const shown = Schema.decodeUnknownSync(Shown)(await (await send("GET", `/v1/game/play/${game}`)).json());
      // oxlint-disable-next-line no-await-in-loop -- one game after another
      const sent = await send("POST", `/v1/game/play/${game}`, { commands: [] });
      // oxlint-disable-next-line no-await-in-loop -- one game after another
      expect([game, Schema.decodeUnknownSync(Answered)(await sent.json()).state]).toEqual([game, shown.state]);
    }
  });
});

const ctxAt = (now: number) => ({
  now,
  player: { id: alice, guest: false },
  seed: 0,
  room: 0,
  awards: [],
  postcards: {},
});
const sweep = (games: readonly Played[]) => Play.use((play) => Effect.flatten(play.tend(games)));
const tendAll = sweep(Object.values(GAMES));
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
function yardIn(text: string) {
  const w = FACTORY.decode(text);
  if (!w) throw new Error("not a yard");
  return w;
}
let midText: string | null = null;
const mid = (): Yard => yardIn((midText ??= FACTORY.encode(stagedYard("mid"))));
async function keepMid(on = services, shape: (w: Yard) => void = () => undefined, owner: PlayerId = alice) {
  const w = mid();
  shape(w);
  w.at = clock.now;
  const text = FACTORY.encode(w);
  await on.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${owner}, 'works', 1, ${text}, ${clock.now})
    `,
  );
  return text;
}
const ranOn = (text: string) => FACTORY.encode(FACTORY.advance(yardIn(text), ctxAt(clock.now)));
async function storedYard(on = services) {
  const [found] = await on.query(
    (sql) =>
      sql<{
        rev: number;
        state: string;
      }>`SELECT rev, state FROM play_state WHERE player_id = ${alice} AND game = 'works'`,
  );
  if (!found) throw new Error("no yard stored");
  return found;
}
const shownYard = async (response: Response) => yardOf(Schema.decodeUnknownSync(Shown)(await response.json()).state);
async function afterEachRead(then: () => Promise<void>) {
  await app.dispose();
  start({
    play: (real) => ({
      ...real,
      read: (player, game) => real.read(player, game).pipe(Effect.tap(() => Effect.promise(then))),
    }),
  });
}
async function holdingFirstRead() {
  let reads = 0;
  const gate = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  await afterEachRead(() => {
    if (++reads !== 1) return Promise.resolve();
    held.resolve();
    return gate.promise;
  });
  return { held: held.promise, release: () => gate.resolve() };
}
function painting(text: string) {
  const w = yardIn(text);
  const belt = beltIn(w);
  const paint = {
    do: "paint",
    x: belt % w.land.w,
    y: Math.floor(belt / w.land.w),
    tint: 3,
    tick: clockOf(w, clock.now),
  };
  const twin = FACTORY.advance(yardIn(text), ctxAt(clock.now));
  const read = FACTORY.command({ id: "p-1", ...paint });
  if (!read) throw new Error("not a command");
  FACTORY.apply(twin, read, ctxAt(clock.now));
  return { paint, after: FACTORY.encode(twin) };
}
const beltIn = (w: Yard): number => w.kind.indexOf(BELT);

function counted(fails: (owner: string) => boolean = () => false) {
  const waiting: { readonly n: number; readonly resolve: () => void }[] = [];
  const run = {
    ticks: 0,
    advanced: 0,
    applied: 0,
    visits: 0,
    turns: 0,
    slices: [] as { owner: string; turn: number }[],
    starting: (_before: number): void => undefined,
    sliced: (n: number): Promise<void> => {
      if (run.slices.length >= n) return Promise.resolve();
      const { promise, resolve } = Promise.withResolvers<void>();
      waiting.push({ n, resolve });
      return promise;
    },
  };
  const game = played({
    ...FACTORY,
    advance: (w, ctx) => {
      const from = w.tick;
      const out = FACTORY.advance(w, ctx);
      run.advanced += out.tick - from;
      return out;
    },
    apply: (w, c, ctx) => {
      const from = w.tick;
      const out = FACTORY.apply(w, c, ctx);
      run.applied += w.tick - from;
      return out;
    },
    tend: (w, ctx, more, c) => {
      run.starting(run.slices.length);
      let ticks = 0;
      const further =
        FACTORY.tend?.(
          w,
          ctx,
          () => {
            if (!more()) return false;
            if (++ticks === 100 && fails(ctx.player.id)) throw new Error("A yard that cannot be run");
            run.ticks++;
            return true;
          },
          c,
        ) ?? false;
      if (ticks > 0) {
        run.slices.push({ owner: ctx.player.id, turn: run.turns });
        for (const waiter of waiting) if (run.slices.length >= waiter.n) waiter.resolve();
      }
      return further;
    },
    visit: (w, ctx) => {
      run.visits++;
      return FACTORY.visit?.(w, ctx) ?? FACTORY.view(w, ctx);
    },
  });
  return { game, run };
}
const LOOK = 1000n;
async function fixedSlices<A>(body: () => Promise<A>): Promise<A> {
  const looked = { at: 0n };
  clock.monotonic = () => (looked.at += LOOK);
  try {
    return await body();
  } finally {
    delete clock.monotonic;
  }
}
function beating(run: { turns: number }): { stop: () => void } {
  const beat = { on: true };
  const next = () => {
    run.turns++;
    if (beat.on) setImmediate(next);
  };
  setImmediate(next);
  return { stop: () => void (beat.on = false) };
}
async function mostInATurn(ran: () => number, job: () => Promise<unknown>): Promise<number> {
  let last = ran();
  let most = 0;
  const beat = (): void => {
    most = Math.max(most, ran() - last);
    last = ran();
    next = setImmediate(beat);
  };
  let next = setImmediate(beat);
  try {
    await job();
  } finally {
    clearImmediate(next);
  }
  return Math.max(most, ran() - last);
}
function nextFill(text: string, from: number) {
  const w = yardIn(text);
  stepTo(w, clockOf(w, from));
  for (let n = 0; n < 36_000; n++) {
    const open = w.board.filter((o) => !isFilled(o.want, o.filled));
    stepTo(w, w.tick + 1);
    const filled = open.find((o) => isFilled(o.want, o.filled));
    if (filled) return { order: filled.id, tick: w.tick };
  }
  throw new Error("No order fills");
}
function swapped(text: string, order: number, tick: number) {
  const w = yardIn(text);
  stepTo(w, tick);
  return swapRefusal(w, order) === null;
}

const tending = () => services.run(tendAll);
const outcome = (job: Promise<unknown>) =>
  job.then(
    () => "finished",
    () => "stopped",
  );

describe("a yard the Works' first design kept", () => {
  it("opens as a yard of this design at the tier its story reached, and its till pays back the plots that tier does not sell", async () => {
    const first = JSON.stringify({
      v: 3,
      seed: 9,
      tick: 4000,
      at: clock.now,
      till: 0,
      bank: 2,
      story: 20,
      plots: ["yard", "meadow", "bank", "stream", "grove", "seam", "quarry", "hollow", "pond"],
      board: [],
      done: 27,
      depot: { plank: 300 },
      sold: 16_597,
      paid: 40_230,
      cells: [{ i: 15 * 48 + 20, k: "gatherer", d: 0, g: 1 }],
    });
    await services.query(
      (sql) => sql`
        INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${alice}, 'works', 7, ${first}, ${clock.now})
      `,
    );
    await services.query(
      (sql) => sql`
        INSERT INTO coin_entries (player_id, amount, reason, game, key, at) VALUES
          (${alice}, 100, 'Earned in the Works', 'works', ${`works:${alice}:bank:0`}, ${clock.now}),
          (${alice}, 100, 'Earned in the Works', 'works', ${`works:${alice}:bank:1`}, ${clock.now})
      `,
    );
    const opening = await send("GET", "/v1/game/play/works");
    expect(opening.status).toBe(200);
    const { clock: tick, yard } = yardOf(Schema.decodeUnknownSync(Shown)(await opening.json()).state);
    expect([yard.open.tier, yard.handed, Math.floor((yard.paid + yard.sold) / MILLI)]).toEqual([2, 27, 56_827]);
    expect(yard.kind[tileNear(-4, -3)]).toBe(GATHERER);
    expect(yard.till).toBe(11_600 * MILLI);
    const collected = await send("POST", "/v1/game/play/works", { commands: [{ id: "f-1", do: "collect", tick }] });
    expect(collected.status).toBe(200);
    expect((await entries(alice)).map((e) => [e.amount, e.key])).toEqual([
      [100, `works:${alice}:bank:0`],
      [100, `works:${alice}:bank:1`],
      [11_600, `works:${alice}:bank:2`],
    ]);
    expect(yardIn((await storedYard()).state).open.tier).toBe(2);
  });
});

const tendingTheWorks = () => {
  const SECOND = 1000;
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;

  it("runs a yard no page keeps up tick for tick, and keeps where it stands as a batch would; a watched one is left be", async () => {
    const kept = await keepMid();
    clock.now += 10 * MINUTE;
    await tending();
    const first = await storedYard();
    expect(first).toEqual({ rev: 2, state: ranOn(kept) });
    expect(yardIn(first.state).tick).toBe(yardIn(kept).tick + 6000 - LEAD);
    const scored = (await boardOf()).you?.score ?? 0;
    expect(scored).toBe(Math.floor((yardIn(first.state).sold + yardIn(first.state).paid) / MILLI));
    clock.now += TEND_AFTER - SECOND;
    await tending();
    expect((await storedYard()).rev).toBe(2);
    clock.now += 9 * MINUTE;
    await tending();
    expect((await storedYard()).state).toBe(ranOn(first.state));
    expect((await boardOf()).you?.score).toBeGreaterThan(scored);
  });

  it("is seen by a visitor: one nobody watches moves, and one left behind is brought up before it is shown", async () => {
    const kept = await keepMid();
    const before = (await shownYard(await visit(alice, "works", bob))).yard.tick;
    clock.now += 10 * MINUTE;
    const behind = await shownYard(await visit(alice, "works", bob));
    expect(behind.yard.tick).toBe(before + 6000 - LEAD);
    expect(await storedYard()).toEqual({ rev: 2, state: ranOn(kept) });
    clock.now += 10 * MINUTE;
    await tending();
    const moved = await storedYard();
    expect(moved.rev).toBe(3);
    expect((await shownYard(await visit(alice, "works", bob))).yard.tick).toBe(before + 12_000 - LEAD);
    expect(await storedYard()).toEqual(moved);
  });

  it("tells its owner, back after an hour, what it did, counted; and their next command puts that away", async () => {
    const kept = yardIn(await keepMid());
    clock.now += HOUR;
    const opening = await shownYard(await send("GET", "/v1/game/play/works"));
    const now = yardIn((await storedYard()).state);
    const takenIn = counts();
    for (const n of ALL_ITEMS) takenIn[n] = Math.max(0, (now.depot[n] ?? 0) - (kept.depot[n] ?? 0));
    expect(ALL_ITEMS.filter((n) => (takenIn[n] ?? 0) > 0).map(itemName).length).toBeGreaterThan(0);
    expect(opening.yard.away).toEqual({
      seconds: 3600 - LEAD / 10,
      coins: Math.floor(now.till / MILLI) - Math.floor(kept.till / MILLI),
      made: takenIn,
    });
    const rev = (await storedYard()).rev;
    expect((await shownYard(await send("GET", "/v1/game/play/works"))).yard.away).toEqual(opening.yard.away);
    expect((await storedYard()).rev).toBe(rev);
    const back = await send("POST", "/v1/game/play/works", {
      commands: [{ id: "w-1", do: "collect", tick: opening.clock }],
    });
    expect(back.status).toBe(200);
    expect((await shownYard(await send("GET", "/v1/game/play/works"))).yard.away).toBeNull();
    expect(await coinsOf(alice)).toBeGreaterThanOrEqual(opening.yard.away?.coins ?? Infinity);
  });

  it("gives a page left open while Leaf tended its yard Leaf's yard for its next command, never a refusal", async () => {
    const kept = await keepMid();
    const tick = clockOf(yardIn(kept), clock.now);
    clock.now += 10 * MINUTE;
    await tending();
    const late = await send("POST", "/v1/game/play/works", { commands: [{ id: "w-1", do: "collect", tick }] });
    const body = Schema.decodeUnknownSync(Answered)(await late.json());
    expect(body.results).toEqual([{ id: "w-1", notes: [] }]);
    expect(body.rev).toBe(3);
    expect(answerOf(body.state).tick).toBe(yardIn(kept).tick + 6000 - LEAD);
  });

  it("and a batch for the same yard: the tend first, the batch waits for it, and both are kept", async () => {
    const { held, release } = await holdingFirstRead();
    const kept = await keepMid();
    clock.now += 10 * MINUTE;
    const { paint, after } = painting(kept);
    const tend = tending();
    await held;
    let answered = false;
    const inLine = nextBatch();
    const sending = send("POST", "/v1/game/play/works", { commands: [{ id: "p-1", ...paint }] }).then((r) => {
      answered = true;
      return r;
    });
    await inLine;
    expect(answered).toBe(false);
    release();
    await tend;
    const painted = Schema.decodeUnknownSync(Answered)(await (await sending).json());
    expect(painted.results).toEqual([{ id: "p-1", notes: [] }]);
    expect(await storedYard()).toEqual({ rev: 2, state: after });
  });

  it("and a batch for the same yard: the batch first, the tend waits for it, and both are kept", async () => {
    const { held, release } = await holdingFirstRead();
    const kept = await keepMid();
    clock.now += 10 * MINUTE;
    const { paint, after } = painting(kept);
    const sending = send("POST", "/v1/game/play/works", { commands: [{ id: "p-1", ...paint }] });
    await held;
    const queued = await services.run(Play.use((play) => play.tend(Object.values(GAMES))));
    const tend = services.run(queued);
    release();
    const painted = Schema.decodeUnknownSync(Answered)(await (await sending).json());
    expect(painted.results).toEqual([{ id: "p-1", notes: [] }]);
    await tend;
    expect(await storedYard()).toEqual({ rev: 2, state: after });
  });

  it("does a batch at the moment it arrived, however long the yard took to catch up: a swap made just before an order filled stands", async () => {
    let reads = 0;
    await afterEachRead(() => {
      if (++reads === 1) clock.now += 5 * SECOND;
      return Promise.resolve();
    });
    const kept = await keepMid(services, (w) => {
      const [first] = w.board;
      if (first) w.board[0] = { ...first, want: countsOf({ tool: 40 }), filled: counts() };
    });
    const { order, tick } = nextFill(kept, clock.now);
    const at = tick - 5;
    expect(swapped(kept, order, at)).toBe(true);
    expect(swapped(kept, order, at + 50 - LEAD)).toBe(false);
    clock.now += (at - yardIn(kept).tick) * TICK_MS;
    const answer = await send("POST", "/v1/game/play/works", {
      commands: [{ id: "s-1", do: "swap", order, tick: at }],
    });
    const body = Schema.decodeUnknownSync(Answered)(await answer.json());
    expect(body.results).toEqual([{ id: "s-1", notes: [] }]);
    expect(answerOf(body.state).tick).toBe(at);
  });

  it("brings a yard up once however many ask for it at once, in slices with a turn of the thread between", () =>
    fixedSlices(async () => {
      const { game, run } = counted();
      await keepMid();
      clock.now += 8 * HOUR;
      const visits = await services.run(
        Play.use((play) =>
          Effect.all(
            [bob, carol, dave, bob].map((caller) => play.visit(alice, game, { playerId: caller, guest: false })),
            { concurrency: "unbounded" },
          ),
        ),
      );
      expect(run.ticks).toBe(8 * 36_000 - LEAD);
      expect(visits.map((v) => ("rev" in v ? v.rev : null))).toEqual([1, 1, 1, 2]);
      expect((await storedYard()).rev).toBe(2);
      expect(run.slices.length).toBeGreaterThan(1);
    }));

  it("rests between slices only for what waits for the thread: a timer due during one runs before the next, and with nothing waiting the next comes at once", () =>
    fixedSlices(async () => {
      const { game, run } = counted();
      await keepMid();
      clock.now += 8 * HOUR;
      const fired: number[] = [];
      const armed = { done: false };
      run.starting = (before) => {
        if (before !== 2 || armed.done) return;
        armed.done = true;
        setTimeout(() => fired.push(run.slices.length), 0);
        const set = performance.now();
        while (performance.now() - set < 5);
      };
      const beat = beating(run);
      try {
        await services.run(Play.use((play) => play.visit(alice, game, { playerId: bob, guest: false })));
      } finally {
        beat.stop();
      }
      expect(fired).toEqual([3]);
      expect(run.slices.length).toBeGreaterThan(13);
      const gaps = run.slices.slice(1).map((slice, n) => slice.turn - (run.slices[n]?.turn ?? 0));
      expect(Math.max(...gaps)).toBeLessThanOrEqual(2);
    }));

  it("brings a yard written lately up once for its whole line: fifty visitors, and its owner's command behind them", async () => {
    const { game, run } = counted();
    await keepMid();
    clock.now += TEND_AFTER - 4 * SECOND;
    const visitors = Array.from({ length: 50 }, (_, n) =>
      playerId(`30000000-0000-0000-0000-${String(n).padStart(12, "0")}`),
    );
    const [visits, sent] = await services.run(
      Play.use((play) =>
        Effect.all(
          [
            Effect.all(
              visitors.map((v) => play.visit(alice, game, { playerId: v, guest: false })),
              { concurrency: "unbounded" },
            ),
            play.send({ playerId: alice, guest: false }, game, [{ id: "w-1", do: "collect", tick: 0 }]),
          ],
          { concurrency: "unbounded" },
        ),
      ),
    );
    expect(run.ticks).toBe((TEND_AFTER - 4 * SECOND) / TICK_MS - LEAD);
    expect(new Set(visits.map((v) => ("rev" in v ? v.rev : v.status)))).toEqual(new Set([1]));
    expect(sent.status === "done" && sent.rev).toBe(2);
  });

  it("drops a visit let go of while it waits in the line, and does a batch let go of all the same", async () => {
    const { held, release } = await holdingFirstRead();
    const { game, run } = counted();
    await keepMid();
    clock.now += 10 * MINUTE;
    const owner = { playerId: alice, guest: false };
    const opening = services.run(Play.use((play) => play.open(owner, game)));
    await held;
    const after = await services.run(
      Play.use((play) =>
        Effect.gen(function* () {
          const now = { startImmediately: true } as const;
          const visit = yield* Effect.forkChild(play.visit(alice, game, { playerId: bob, guest: false }), now);
          const batch = yield* Effect.forkChild(play.send(owner, game, [{ id: "w-1", do: "collect", tick: 0 }]), now);
          yield* Effect.yieldNow;
          yield* Fiber.interrupt(visit);
          yield* Fiber.interrupt(batch);
          yield* Effect.sync(release);
          return yield* play.visit(alice, game, { playerId: carol, guest: false });
        }),
      ),
    );
    expect(await opening).toEqual(expect.objectContaining({ status: "open", rev: 1 }));
    expect(after).toEqual(expect.objectContaining({ status: "open", rev: 2 }));
    expect(run.visits).toBe(1);
    expect(await services.query((sql) => sql`SELECT command_id AS id FROM play_commands`)).toEqual([{ id: "w-1" }]);
  });

  it("shares one budget: a batch waits behind at most one slice of Leaf tending others at a time, and the tending goes on", () =>
    fixedSlices(async () => {
      const { game, run } = counted();
      clock.now -= 8 * HOUR;
      await keepMid(services, undefined, bob);
      await keepMid(services, undefined, carol);
      clock.now += 2 * HOUR;
      await keepMid();
      clock.now += 6 * HOUR;
      const tend = services.run(sweep([game]));
      await run.sliced(1);
      const before = run.slices.length;
      const sent = await services.run(
        Play.use((play) => play.send({ playerId: alice, guest: false }, game, [{ id: "w-1", do: "collect", tick: 0 }])),
      );
      const meanwhile = run.slices.slice(before);
      await tend;
      expect(sent.status).toBe("done");
      const hers = meanwhile.flatMap((s, n) => (s.owner === alice ? [n] : []));
      const between = meanwhile.slice(hers[0], (hers.at(-1) ?? 0) + 1).map((s) => (s.owner === alice ? "a" : "t"));
      expect(hers.length).toBeGreaterThan(8);
      expect(between.join("")).not.toContain("tt");
      expect(between.join("")).not.toContain("aaaaaaaa");
      expect(between.join("")).toContain("aaaaaaa");
      expect(between.filter((s) => s === "t").length).toBeGreaterThan(1);
      expect(run.slices.length).toBeGreaterThan(before + meanwhile.length);
    }));

  it("goes round the yards catching up, so a command to a yard kept up waits for a slice of each, not all of theirs", () =>
    fixedSlices(async () => {
      const { game, run } = counted();
      clock.now -= 6 * HOUR;
      for (const owner of [bob, carol, dave]) {
        // oxlint-disable-next-line no-await-in-loop -- one after another
        await keepMid(services, undefined, owner);
      }
      clock.now += 6 * HOUR - MINUTE;
      await keepMid();
      clock.now += MINUTE;
      let caughtUp = 0;
      const opens = [bob, carol, dave].map((owner) =>
        services
          .run(Play.use((play) => play.open({ playerId: owner, guest: false }, game)))
          .then(() => void caughtUp++),
      );
      await run.sliced(3);
      const before = run.slices.length;
      const sent = await services.run(
        Play.use((play) => play.send({ playerId: alice, guest: false }, game, [{ id: "w-1", do: "collect", tick: 0 }])),
      );
      const answered = run.slices.length;
      const caughtUpBy = caughtUp;
      await Promise.all(opens);

      expect(sent.status).toBe("done");
      expect(caughtUpBy).toBe(0);
      const turns = run.slices.slice(before, answered).map((s) => s.owner);
      expect(turns.filter((owner, n) => owner !== alice && owner === turns[n - 1])).toEqual([]);
      const first = turns.indexOf(alice);
      const ahead = first < 0 ? turns : turns.slice(0, first);
      expect(new Set(ahead).size).toBe(ahead.length);
      const hers = turns.filter((owner) => owner === alice).length;
      expect([bob, carol, dave].map((owner) => turns.filter((o) => o === owner).length <= hers + 1)).toEqual([
        true,
        true,
        true,
      ]);
      expect(run.slices.length - answered).toBeGreaterThan(30);
    }));

  it("logs a yard it cannot tend, whose and of which game, and tends the others all the same", async () => {
    const { game } = counted((owner) => owner === bob);
    await keepMid(services, undefined, bob);
    clock.now += SECOND;
    await keepMid();
    clock.now += 10 * MINUTE;
    const lines: { message: unknown; annotations: unknown }[] = [];
    const capture = Logger.layer([
      Logger.map(Logger.formatStructured, ({ message, annotations }) => void lines.push({ message, annotations })),
    ]);
    await services.run(
      sweep([game]).pipe(Effect.provide(capture), Effect.provideService(References.MinimumLogLevel, "All")),
    );
    expect(await storedPlay(bob)).toEqual([expect.objectContaining({ rev: 1 })]);
    expect((await storedYard()).rev).toBe(2);
    const failed = lines.filter((l) => JSON.stringify(l.message).includes("failed"));
    expect(failed).toEqual([
      {
        message: [`Tending the works state of ${bob} failed`, expect.anything()],
        annotations: { player: bob, game: "works" },
      },
    ]);
    expect(JSON.stringify(failed)).not.toContain('"cells"');
  });

  it(
    "never runs more than a slice of a yard's catching up in a turn of the thread, however far behind: opened, sent to, visited, tended, or written meanwhile",
    () =>
      fixedSlices(async () => {
        let written: (() => Promise<void>) | null = null;
        await afterEachRead(() => {
          const write = written;
          written = null;
          return write?.() ?? Promise.resolve();
        });
        const { game, run } = counted();
        const ran = () => run.ticks + run.advanced + run.applied;
        const owner = { playerId: alice, guest: false };
        const open = () => services.run(Play.use((play) => play.open(owner, game)));
        const behind = async () => {
          await services.query((sql) => sql`DELETE FROM play_state WHERE player_id = ${alice}`);
          const now = clock.now;
          clock.now -= 8 * HOUR;
          await keepMid();
          clock.now = now;
        };
        const paths: Record<string, () => Promise<unknown>> = {
          opened: open,
          sent: () =>
            services.run(Play.use((play) => play.send(owner, game, [{ id: `c-${++made}`, do: "collect", tick: 0 }]))),
          visited: () => services.run(Play.use((play) => play.visit(alice, game, { playerId: bob, guest: false }))),
          tended: () => services.run(Play.use((play) => Effect.flatten(play.tend([game])))),
          written: async () => {
            const moved = yardIn((await storedYard()).state);
            moved.at -= 8 * HOUR;
            written = () =>
              services
                .query(
                  (sql) =>
                    sql`UPDATE play_state SET rev = rev + 1, state = ${FACTORY.encode(moved)}, updated_at = ${clock.now - 9 * HOUR} WHERE player_id = ${alice}`,
                )
                .then(() => undefined);
            return open();
          },
        };
        const most: Record<string, number> = {};
        const all: Record<string, number> = {};
        for (const [name, path] of Object.entries(paths)) {
          // oxlint-disable-next-line no-await-in-loop -- one after another, each counted alone
          await behind();
          const before = ran();
          // oxlint-disable-next-line no-await-in-loop -- one after another, each counted alone
          most[name] = await mostInATurn(ran, path);
          all[name] = ran() - before;
        }
        expect((await storedYard()).rev).toBe(3);
        expect(Object.entries(all).filter(([, n]) => n < 8 * 36_000 - LEAD)).toEqual([]);
        expect(Object.entries(most).filter(([, n]) => n > Number(SLICE_NS / LOOK))).toEqual([]);
      }),
    20_000,
  );

  it("runs nothing in a transaction: a yard far behind is run on in slices first, whoever asks, and opening it finds nothing left", async () => {
    const { game, run } = counted();
    const owner = { playerId: alice, guest: false };
    const paths = {
      opened: Play.use((play) => play.open(owner, game)),
      sent: Play.use((play) => play.send(owner, game, [{ id: "w-1", do: "collect", tick: 0 }])),
      visited: Play.use((play) => play.visit(alice, game, { playerId: bob, guest: false })),
      tended: sweep([game]),
    };
    const ran: Record<string, unknown> = {};
    for (const [name, path] of Object.entries(paths)) {
      // oxlint-disable-next-line no-await-in-loop -- one after another, each from a yard eight hours behind
      await services.query((sql) => sql`DELETE FROM play_state`);
      clock.now -= 8 * HOUR;
      // oxlint-disable-next-line no-await-in-loop -- as above
      await keepMid();
      clock.now += 8 * HOUR;
      run.ticks = 0;
      run.advanced = 0;
      run.applied = 0;
      // oxlint-disable-next-line no-await-in-loop -- as above
      await services.run(path);
      ran[name] = { ticks: run.ticks, advanced: run.advanced, applied: run.applied };
    }
    const each = { ticks: 8 * 36_000 - LEAD, advanced: 0, applied: 0 };
    expect(ran).toEqual({ opened: each, sent: each, visited: each, tended: each });
  }, 20_000);

  it("puts a job in its line as it arrives: a batch sent just before a visit is done first, at the tick it arrived at", async () => {
    const { game } = counted();
    const kept = await keepMid();
    clock.now += 10 * MINUTE;
    const tick = clockOf(yardIn(kept), clock.now) - LEAD;
    const [sent, seen] = await services.run(
      Play.use((play) =>
        Effect.gen(function* () {
          const now = { startImmediately: true } as const;
          const owner = { playerId: alice, guest: false };
          const batch = yield* Effect.forkChild(play.send(owner, game, [{ id: "w-1", do: "collect", tick: 0 }]), now);
          yield* Effect.sync(() => void (clock.now += 10 * SECOND));
          const visit = yield* Effect.forkChild(play.visit(alice, game, { playerId: bob, guest: false }), now);
          return [yield* Fiber.join(batch), yield* Fiber.join(visit)] as const;
        }),
      ),
    );
    if (sent.status !== "done" || seen.status !== "open") throw new Error(`${sent.status}, ${seen.status}`);
    expect([sent.rev, answerOf(sent.view).tick]).toEqual([2, tick]);
    expect([seen.rev, yardOf(seen.view).yard.tick]).toEqual([3, tick + 100]);
  });

  it("keeps what two visits either side of the sweep's two minutes ran, finds it not standing still, and tends it next time", async () => {
    const { game, run } = counted();
    const { held, release } = await holdingFirstRead();
    const kept = await keepMid();
    clock.now += TEND_AFTER;
    const first = services.run(Play.use((play) => play.visit(alice, game, { playerId: bob, guest: false })));
    await held;
    clock.now += 1;
    const second = services.run(Play.use((play) => play.visit(alice, game, { playerId: carol, guest: false })));
    release();
    await Promise.all([first, second]);
    const visited = await storedYard();
    expect([visited.rev, yardIn(visited.state).tick]).toEqual([2, yardIn(kept).tick + TEND_AFTER / TICK_MS - LEAD]);
    clock.now += TEND_AFTER + MINUTE;
    run.ticks = 0;
    await services.run(sweep([game]));
    expect((await storedYard()).rev).toBe(3);
    expect(run.ticks).toBe((TEND_AFTER + MINUTE) / TICK_MS);
  });

  it("ends a sweep though one yard has a steady line of visits, and tends the one nobody watches meanwhile", () =>
    fixedSlices(async () => {
      const { game } = counted();
      clock.now -= 40 * MINUTE;
      const bobs = await keepMid(services, undefined, bob);
      clock.now += 10 * MINUTE;
      const alices = await keepMid();
      clock.now += 30 * MINUTE;
      const ended = { sweep: false };
      let visits = 0;
      const fourth = Promise.withResolvers<void>();
      const visitor = async (): Promise<void> => {
        while (!ended.sweep) {
          const caller = { playerId: stranger(10 + (visits++ % 200)), guest: false };
          if (visits === 4) fourth.resolve();
          // oxlint-disable-next-line no-await-in-loop -- one visit after another, as a page makes them
          await services.run(Play.use((play) => play.visit(alice, game, caller)));
        }
      };
      const visitors = [visitor(), visitor(), visitor()];
      await fourth.promise;
      await services.run(sweep([game]));
      ended.sweep = true;
      await Promise.all(visitors);
      expect(visits).toBeGreaterThan(6);
      expect(await storedPlay(bob)).toEqual([{ rev: 2, state: ranOn(bobs) }]);
      expect(await storedYard()).toEqual({ rev: 2, state: ranOn(alices) });
    }));

  it("drops its copy when a batch fails: nothing of the batch is in what the next job is shown, or Leaf keeps", async () => {
    await app.dispose();
    let fails = 1;
    start({
      play: (real) => ({
        ...real,
        answer: (...args) => (fails-- > 0 ? Effect.die(new Error("the disk is full")) : real.answer(...args)),
      }),
    });
    const kept = await keepMid();
    clock.now += 10 * MINUTE;
    const { paint } = painting(kept);
    const [failed, seen] = await services.run(
      Play.use((play) =>
        Effect.gen(function* () {
          const now = { startImmediately: true } as const;
          const owner = { playerId: alice, guest: false };
          const batch = yield* Effect.forkChild(play.send(owner, GAMES.works, [{ id: "p-1", ...paint }]), now);
          const visit = yield* Effect.forkChild(play.visit(alice, GAMES.works, { playerId: bob, guest: false }), now);
          return [yield* Fiber.await(batch), yield* Fiber.join(visit)] as const;
        }),
      ),
    );
    expect(Exit.isFailure(failed)).toBe(true);
    expect(seen).toEqual(expect.objectContaining({ status: "open", rev: 2 }));
    expect(await storedYard()).toEqual({ rev: 2, state: ranOn(kept) });
    expect(await services.query((sql) => sql`SELECT command_id FROM play_commands`)).toEqual([]);
  });

  it("notices a state written behind its back: the next job in the line reads what was written", async () => {
    let reads = 0;
    const staged = mid();
    staged.at = clock.now + 10 * MINUTE;
    staged.bank += 5;
    const text = FACTORY.encode(staged);
    await afterEachRead(async () => {
      if (++reads !== 1) return;
      await services.query(
        (sql) =>
          sql`UPDATE play_state SET rev = rev + 1, state = ${text}, updated_at = ${clock.now} WHERE player_id = ${alice}`,
      );
    });
    const kept = await keepMid();
    clock.now += 10 * MINUTE;
    const [bobs, carols] = await services.run(
      Play.use((play) =>
        Effect.all(
          [bob, carol].map((caller) => play.visit(alice, GAMES.works, { playerId: caller, guest: false })),
          { concurrency: "unbounded" },
        ),
      ),
    );
    if (bobs?.status !== "open" || carols?.status !== "open") throw new Error("not shown");
    expect([bobs.rev, yardOf(bobs.view).yard.tick]).toEqual([1, yardIn(kept).tick + 6000 - LEAD]);
    expect([carols.rev, yardOf(carols.view).yard.bank]).toEqual([2, staged.bank]);
    expect(await storedYard()).toEqual({ rev: 2, state: text });
  });

  it("holds a yard's copy past its line: while the stored rev is the copy's it reads nothing more, and a write behind its back is read", async () => {
    let reads = 0;
    await afterEachRead(() => Promise.resolve(void reads++));
    await keepMid();
    const owner = { playerId: alice, guest: false };
    await services.run(Play.use((play) => play.open(owner, GAMES.works)));
    clock.now += 5000;
    const sent = await services.run(
      Play.use((play) => play.send(owner, GAMES.works, [{ id: "w-1", do: "collect", tick: 0 }])),
    );
    clock.now += 5000;
    const seen = await services.run(
      Play.use((play) => play.visit(alice, GAMES.works, { playerId: bob, guest: false })),
    );
    expect([sent.status, seen.status, reads]).toEqual(["done", "open", 1]);
    await services.query((sql) => sql`UPDATE play_state SET rev = rev + 1 WHERE player_id = ${alice}`);
    const after = await services.run(
      Play.use((play) => play.visit(alice, GAMES.works, { playerId: carol, guest: false })),
    );
    expect([after.status, "rev" in after ? after.rev : null, reads]).toEqual(["open", (await storedYard()).rev, 2]);
  });

  it("answers a batch sent again while it is still in its line once, as a page whose wait timed out sends it", async () => {
    await app.dispose();
    const gate = Promise.withResolvers<void>();
    const firstRead = Promise.withResolvers<void>();
    const batches: JobTimes[] = [];
    let reads = 0;
    start({
      play: (real) => ({
        ...real,
        read: (player, game) =>
          real.read(player, game).pipe(
            Effect.tap(() =>
              ++reads === 1
                ? Effect.andThen(
                    Effect.sync(firstRead.resolve),
                    Effect.promise(() => gate.promise),
                  )
                : Effect.void,
            ),
          ),
      }),
      meter: (times) => void (times.kind === "batch" && batches.push(times)),
    });
    await keepMid();
    const owner = { playerId: alice, guest: false };
    const commands = [{ id: "w-1", do: "collect", tick: 0 }];
    const first = services.run(Play.use((play) => play.send(owner, GAMES.works, commands)));
    await firstRead.promise;
    const again = services.run(Play.use((play) => play.send(owner, GAMES.works, commands)));
    gate.resolve();
    const [answered, answeredAgain] = await Promise.all([first, again]);

    expect(answered.status).toBe("done");
    expect(answeredAgain).toEqual(answered);
    expect(batches).toHaveLength(1);
  });

  it("keeps a guest's yard a guest's, though they left it before their first command", async () => {
    expect((await send("GET", "/v1/game/play/works", undefined, carol)).status).toBe(200);
    clock.now += 10 * MINUTE;
    await tending();
    expect(await storedPlay(carol)).toEqual([expect.objectContaining({ rev: 1 })]);
    expect(await services.query((sql) => sql`SELECT guest FROM standings WHERE player_id = ${carol}`)).toEqual([
      { guest: 1 },
    ]);
  });

  it("after a deploy, runs a yard kept before it knew its owner's last command eight hours on from its last tick, once; its owner opening it meanwhile waits", async () => {
    const { game, run } = counted();
    const w = mid();
    w.at = clock.now;
    const kept: unknown = JSON.parse(FACTORY.encode(w));
    const text = JSON.stringify(
      isRecord(kept) ? Object.fromEntries(Object.entries(kept).filter(([k]) => k !== "seen")) : {},
    );
    expect(text).not.toContain('"seen"');
    await services.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${alice}, 'works', 1, ${text}, ${clock.now})`,
    );
    clock.now += 20 * HOUR;
    const owner = { playerId: alice, guest: false };
    const tend = services.run(sweep([game]));
    await run.sliced(1);
    const opening = await services.run(Play.use((play) => play.open(owner, game)));
    await tend;
    expect(run.ticks).toBe(8 * 36_000);
    if (opening.status !== "open") throw new Error(opening.status);
    const { yard } = yardOf(opening.view);
    expect(yard.tick).toBe(w.tick + 8 * 36_000);
    expect(yard.away?.seconds).toBe(8 * 3600);
    expect((await storedYard()).rev).toBe(2);
  });

  it("stopped part-way, with jobs waiting, leaves the yard as it was, only behind, and the next Leaf runs it on from there", async () => {
    const directory = join(tmpdir(), `leaf-tend-${crypto.randomUUID()}`);
    const path = `${directory}.db`;
    try {
      let reading = Promise.withResolvers<void>();
      const first = testLeaf(
        clock,
        noNetwork,
        { databasePath: path },
        {
          play: (real) => ({
            ...real,
            read: (player, game) => Effect.tap(real.read(player, game), () => Effect.sync(() => reading.resolve())),
          }),
        },
      );
      const kept = await keepMid(first);
      clock.now += 8 * HOUR;
      const owner = { playerId: alice, guest: false };
      reading = Promise.withResolvers<void>();
      const cut = outcome(first.run(tendAll));
      await reading.promise;
      const waiting = [
        outcome(first.run(Play.use((play) => play.visit(alice, GAMES.works, { playerId: bob, guest: false })))),
        outcome(first.run(Play.use((play) => play.send(owner, GAMES.works, [{ id: "w-1", do: "collect", tick: 0 }])))),
      ];
      await first.dispose();
      expect(await Promise.all([cut, ...waiting])).toEqual(["stopped", "stopped", "stopped"]);
      const next = testLeaf(clock, noNetwork, { databasePath: path });
      expect(await storedYard(next)).toEqual({ rev: 1, state: kept });
      expect(await next.query((sql) => sql`SELECT command_id FROM play_commands`)).toEqual([]);
      await next.run(tendAll);
      expect(await storedYard(next)).toEqual({ rev: 2, state: ranOn(kept) });
      await next.dispose();
    } finally {
      for (const end of ["", "-wal", "-shm"]) rmSync(`${path}${end}`, { force: true });
    }
  });

  it("tends a yard it found standing still no more, nor does the next Leaf, until a command moves it", async () => {
    const path = join(tmpdir(), `leaf-still-${crypto.randomUUID()}.db`);
    const tends: string[] = [];
    const meter = (times: JobTimes) => void (times.kind === "tend" && tends.push(times.game));
    try {
      const first = testLeaf(clock, noNetwork, { databasePath: path }, { meter });
      await keepMid(first);
      clock.now += 9 * HOUR;
      await first.run(tendAll);
      expect([tends.length, (await storedYard(first)).rev]).toEqual([1, 2]);
      clock.now += 3 * MINUTE;
      await first.run(tendAll);
      expect(tends).toHaveLength(1);
      await first.dispose();
      const next = testLeaf(clock, noNetwork, { databasePath: path }, { meter });
      clock.now += 3 * MINUTE;
      await next.run(tendAll);
      expect(tends).toHaveLength(1);
      const owner = { playerId: alice, guest: false };
      await next.run(Play.use((play) => play.send(owner, GAMES.works, [{ id: "w-1", do: "collect", tick: 0 }])));
      clock.now += 3 * MINUTE;
      await next.run(tendAll);
      expect([tends.length, (await storedYard(next)).rev]).toEqual([2, 4]);
      await next.dispose();
    } finally {
      for (const end of ["", "-wal", "-shm"]) rmSync(`${path}${end}`, { force: true });
    }
  });

  it("does a batch's commands to its copy before its transaction, each tick once: thirty-two refused a tick ahead run on once, in slices, and none in the transaction", async () => {
    const { game, run } = counted();
    const ran = () => run.ticks + run.advanced + run.applied;
    const during: number[] = [];
    const note = () => Effect.sync(() => void during.push(ran()));
    await app.dispose();
    start({
      play: (real) => ({
        ...real,
        isAt: (...args) => Effect.tap(real.isAt(...args), note),
        count: (...args) => Effect.tap(real.count(...args), note),
      }),
    });
    const kept = await keepMid();
    clock.now += 10 * MINUTE;
    const tick = clockOf(yardIn(kept), clock.now) + LEAD;
    const commands = Array.from({ length: MOST_COMMANDS }, (_, n) => ({
      id: `h-${n}`,
      do: "handOver",
      order: 999,
      tick,
    }));
    const sent = await services.run(Play.use((play) => play.send({ playerId: alice, guest: false }, game, commands)));
    if (sent.status !== "done") throw new Error(sent.status);
    expect(new Set(sent.results.map((r) => ("refused" in r ? r.refused : "done")))).toEqual(new Set(["not_filled"]));
    expect([run.ticks, run.advanced, run.applied]).toEqual([6000 + LEAD, 0, 0]);
    expect(during).toEqual([6000 + LEAD, 6000 + LEAD]);
    expect(yardIn((await storedYard()).state).tick).toBe(tick);
  });

  it("checks the stored rev before it writes anything: a batch whose copy went stale is done again from what was written, and keeps its answer at that rev", async () => {
    const w = mid();
    const belt = beltIn(w);
    const spot = { x: belt % w.land.w, y: Math.floor(belt / w.land.w) };
    w.at = clock.now;
    const staged = FACTORY.encode(w);
    let reads = 0;
    await afterEachRead(async () => {
      if (++reads !== 1) return;
      await services.query(
        (sql) =>
          sql`UPDATE play_state SET rev = rev + 1, state = ${staged}, updated_at = ${clock.now} WHERE player_id = ${alice}`,
      );
    });
    const kept = await keepMid(
      services,
      (y) => void FACTORY.apply(y, { do: "remove", ...spot, tick: y.tick }, ctxAt(clock.now)),
    );
    const paint = { id: "p-1", do: "paint", ...spot, tint: 3, tick: clockOf(yardIn(kept), clock.now) };
    const painted = async () =>
      Schema.decodeUnknownSync(Answered)(
        await (await send("POST", "/v1/game/play/works", { commands: [paint] })).json(),
      );
    const first = await painted();
    expect([first.rev, first.results]).toEqual([3, [{ id: "p-1", notes: [] }]]);
    expect(await services.query((sql) => sql`SELECT command_id AS id, rev, result FROM play_commands`)).toEqual([
      { id: "p-1", rev: 3, result: JSON.stringify({ notes: [] }) },
    ]);
    const again = await painted();
    expect([again.rev, again.results]).toEqual([3, first.results]);
  });

  it("lets the row decide between two Leafs on one database: a batch read in one while the other's tend writes is done once, over what was written, and answered", async () => {
    const path = join(tmpdir(), `leaf-two-${crypto.randomUUID()}.db`);
    try {
      const starting = testLeaf(clock, noNetwork, { databasePath: path });
      await starting.query((sql) => sql`SELECT 1`);
      let reads = 0;
      const tend = () => starting.run(tendAll);
      const stopping = testLeaf(
        clock,
        noNetwork,
        { databasePath: path },
        {
          play: (real) => ({
            ...real,
            read: (player, game) =>
              real.read(player, game).pipe(Effect.tap(() => (++reads === 1 ? Effect.promise(tend) : Effect.void))),
          }),
        },
      );
      const kept = await keepMid(stopping);
      clock.now += 10 * MINUTE;
      const { paint, after } = painting(kept);
      const owner = { playerId: alice, guest: false };
      const sent = await stopping.run(Play.use((play) => play.send(owner, GAMES.works, [{ id: "p-1", ...paint }])));
      if (sent.status !== "done") throw new Error(sent.status);
      expect(sent.results).toEqual([{ id: "p-1", notes: [] }]);
      expect([sent.rev, await storedYard(starting)]).toEqual([3, { rev: 3, state: after }]);
      expect(await starting.query((sql) => sql`SELECT command_id AS id, rev FROM play_commands`)).toEqual([
        { id: "p-1", rev: 3 },
      ]);
      await Promise.all([starting.dispose(), stopping.dispose()]);
    } finally {
      for (const end of ["", "-wal", "-shm"]) rmSync(`${path}${end}`, { force: true });
    }
  });

  it("puts a tend in the line of every yard due and is done, waiting for none, though the first is eight hours behind; a sweep meanwhile adds none", async () => {
    const { game, run } = counted();
    clock.now -= 8 * HOUR;
    const bobs = await keepMid(services, undefined, bob);
    clock.now += 8 * HOUR - 10 * MINUTE;
    const alices = await keepMid();
    clock.now += 10 * MINUTE;
    const tended = await services.run(Play.use((play) => play.tend([game])));
    expect(run.ticks).toBeLessThan(8 * 36_000 - LEAD);
    const expected = [[{ rev: 2, state: ranOn(bobs) }], { rev: 2, state: ranOn(alices) }];
    clock.now += MINUTE;
    const next = await services.run(Play.use((play) => play.tend([game])));
    await services.run(Effect.andThen(tended, next));
    expect(run.ticks).toBe(8 * 36_000 - LEAD + 6000 - LEAD);
    expect([await storedPlay(bob), await storedYard()]).toEqual(expected);
  });

  it("shows a visitor behind its owner's first open the yard that open made, before it is stored", async () => {
    await app.dispose();
    const gate = Promise.withResolvers<void>();
    const looked = Promise.withResolvers<void>();
    const found: boolean[] = [];
    start({
      play: (real) => ({
        ...real,
        storedAt: (player, game) =>
          real.storedAt(player, game).pipe(
            Effect.tap((state) => Effect.sync(() => void found.push(Option.isSome(state)))),
            Effect.tap(() =>
              found.length === 1
                ? Effect.andThen(
                    Effect.sync(looked.resolve),
                    Effect.promise(() => gate.promise),
                  )
                : Effect.void,
            ),
          ),
      }),
    });
    const opening = services.run(Play.use((play) => play.open({ playerId: alice, guest: false }, GAMES.works)));
    await looked.promise;
    const visiting = services.run(Play.use((play) => play.visit(alice, GAMES.works, { playerId: bob, guest: false })));
    gate.resolve();
    const [owners, seen] = await Promise.all([opening, visiting]);
    expect(found).toEqual([false, false]);
    if (owners.status !== "open") throw new Error(owners.status);
    expect(seen).toEqual({ ...owners, purse: { coins: 300, leaf: 0, version: 0 } });
    expect((await storedYard()).rev).toBe(0);
  });
};
describe("Leaf tending the Works", tendingTheWorks);
describe("Leaf tending the Works on a catch-up worker", () => {
  const pool: { close: () => Promise<void> } = { close: () => Promise.resolve() };
  beforeAll(async () => {
    const warm = await warmCatchups();
    catchups = warm.catchups;
    pool.close = warm.close;
  }, 60_000);
  afterAll(async () => {
    catchups = null;
    await pool.close();
  });
  tendingTheWorks();
});

const storedPlay = (player: PlayerId, game = "works") =>
  services.query((sql) => sql`SELECT rev, state FROM play_state WHERE player_id = ${player} AND game = ${game}`);
const visit = (player: string, game: string, visitor: PlayerId = alice) =>
  send("GET", `/v1/game/play/${game}/of/${player}`, undefined, visitor);
async function personOf(player: string, asker: PlayerId = alice) {
  const response = await send("GET", `/v1/game/people/${player}`, undefined, asker);
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(Person)(await response.json());
}

describe("a visit", () => {
  it("finds nothing in a game that cannot be visited, nor of a player with no state there, and makes none", async () => {
    await opened(bob);
    const raid = await visit(bob, "raid");
    expect([raid.status, await codeOf(raid)]).toEqual([404, "nothing_to_visit"]);
    for (const nobody of [carol, "not-a-player"]) {
      // oxlint-disable-next-line no-await-in-loop -- one after another
      const none = await visit(nobody, "works");
      // oxlint-disable-next-line no-await-in-loop -- one after another
      expect([none.status, await codeOf(none)]).toEqual([404, "nothing_to_visit"]);
    }
    expect(await services.query((sql) => sql`SELECT player_id FROM play_state WHERE player_id = ${carol}`)).toEqual([]);
    expect(await entries(carol)).toEqual([]);
    const chess = await visit(bob, "chess");
    expect([chess.status, await codeOf(chess)]).toEqual([404, "no_such_game"]);
  });

  it("takes one of the visitor's batches: past twenty at once, slow_down", async () => {
    await send("GET", "/v1/game/play/works", undefined, bob);
    const answers = await Promise.all(Array.from({ length: 21 }, () => visit(bob, "works")));
    expect(answers.map((a) => a.status).toSorted((a, b) => a - b)).toEqual([
      ...Array.from({ length: 20 }, () => 200),
      429,
    ]);
    const slow = answers.find((a) => a.status === 429);
    expect(slow && (await codeOf(slow))).toBe("slow_down");
    const held = await send("POST", "/v1/game/play/raid", { commands: ided([{ do: "start", trail: 0 }]) });
    expect(held.status).toBe(429);
    expect((await visit(alice, "works", bob)).status).toBe(404);
  });
});

describe("a person's numbers", () => {
  it("are where they stand in each game, placed as the board places them, the raid's written as their table changes", async () => {
    await named(bob, "Bob");
    const { view } = await playRun(bob);
    await stand(stranger(1), 900, T0);
    await stand(bob, 500, T0);
    const bosses = beatenBosses(view.almanac).size;
    expect(await personOf(bob)).toEqual({
      id: bob,
      name: "Bob",
      games: {
        raid: {
          place: 1,
          score: bosses,
          also: { runs: 1, room: Math.max(...view.almanac.best) },
          played: 0,
          afk: 0,
          spent: 0,
        },
        works: { place: 2, score: 500, also: { tier: 500 % 5 }, played: 0, afk: 0, spent: 0 },
      },
      played: 0,
      afk: 0,
    });
  });

  it("name one Leaf knows but cannot name Someone, and list no games for one who has played none", async () => {
    await stand(stranger(4), 0, T0);
    expect(await personOf(stranger(4))).toEqual({
      id: stranger(4),
      name: "Someone",
      games: { works: { place: 1, score: 0, also: { tier: 0 }, played: 0, afk: 0, spent: 0 } },
      played: 0,
      afk: 0,
    });
    expect(await personOf(carol, carol)).toEqual({ id: carol, name: "Someone", games: {}, played: 0, afk: 0 });
  });

  it("are not given of a player Leaf does not know", async () => {
    for (const nobody of [stranger(5), "not-a-player"]) {
      // oxlint-disable-next-line no-await-in-loop -- one after another
      const answer = await send("GET", `/v1/game/people/${nobody}`);
      // oxlint-disable-next-line no-await-in-loop -- one after another
      expect([answer.status, await codeOf(answer)]).toEqual([404, "no_such_player"]);
    }
  });
});

const awarded = (player: PlayerId) =>
  services.query((sql) => sql`SELECT id, at FROM awards WHERE player_id = ${player} ORDER BY at, id`);
const storedIn = (game: string) =>
  services.query<{ state: string }>(
    (sql) => sql`SELECT state FROM play_state WHERE player_id = ${alice} AND game = ${game}`,
  );

describe("awards", () => {
  it("are written once, when the raid beats a boss, those held keeping the moment they were won", async () => {
    let won = await awarded(alice);
    for (let runs = 0; runs < 8 && won.length === 0; runs++) {
      // oxlint-disable-next-line no-await-in-loop -- one run after another
      await playRun();
      // oxlint-disable-next-line no-await-in-loop -- one run after another
      won = await awarded(alice);
    }
    expect(won.length).toBeGreaterThan(0);
    for (const award of won) expect(award.id).toStartWith("trophy-");
    let all = won;
    for (let runs = 0; runs < 16 && all.length === won.length; runs++) {
      // oxlint-disable-next-line no-await-in-loop -- one run after another
      await playRun();
      // oxlint-disable-next-line no-await-in-loop -- one run after another
      all = await awarded(alice);
    }
    expect(all.length).toBeGreaterThan(won.length);
    expect(all.slice(0, won.length)).toEqual([...won]);
    const trophies = all.flatMap((a) => (typeof a.id === "string" ? [a.id] : []));
    expect(trophies).toHaveLength(all.length);
    expect(new Set(trophies).size).toBe(trophies.length);
  });

  it("are written once, when the Works' depot takes a capstone in", async () => {
    const { clock: tick } = yardOf(
      Schema.decodeUnknownSync(Shown)(await (await send("GET", "/v1/game/play/works")).json()).state,
    );
    const yard = FACTORY.decode((await storedIn("works"))[0]?.state ?? "");
    if (!yard) throw new Error("no yard");
    deliver(yard, item("crab"), 1);
    await services.query(
      (sql) =>
        sql`UPDATE play_state SET rev = rev + 1, state = ${FACTORY.encode(yard)} WHERE player_id = ${alice} AND game = 'works'`,
    );
    clock.now += 5000;
    await send("POST", "/v1/game/play/works", { commands: [{ id: "w-1", do: "collect", tick: tick + 50 }] });
    expect((await awarded(alice)).map((a) => a.id)).toEqual(["model-crab"]);
    clock.now += 5000;
    await send("POST", "/v1/game/play/works", { commands: [{ id: "w-2", do: "collect", tick: tick + 100 }] });
    expect((await awarded(alice)).map((a) => a.id)).toEqual(["model-crab"]);
  });

  it("reach the camp by the trail: each in the tray, new, once", async () => {
    const trophies = ["trophy-oldbramble"];
    await services.run(PlayStore.use((store) => store.award(alice, trophies, clock.now)));
    clock.now += 5000;
    await services.run(PlayStore.use((store) => store.award(alice, ["model-crab"], clock.now)));
    await townDid([{ id: "t-1", do: "readMail" }]);
    await townDid([{ id: "t-2", do: "readMail" }]);
    const camp = decodeTown((await storedIn("town"))[0]?.state ?? "")?.camp;
    const kept = [...trophies, "model-crab"];
    expect([camp?.tray, camp?.fresh]).toEqual([Object.fromEntries(kept.map((id) => [id, 1])), kept]);
    expect(camp?.earned).toEqual(kept);
    expect(await awarded(alice)).toHaveLength(trophies.length + 1);
  });
});

async function townDid(commands: readonly unknown[]) {
  clock.now += 200;
  const response = await send("POST", "/v1/game/play/town", { commands });
  expect(response.status).toBe(200);
  const body = Schema.decodeUnknownSync(Answered)(await response.json());
  return { results: body.results, view: townOf(body.state) };
}
function townOf(state: unknown): TownView {
  const view = readTownView(state);
  if (!view) throw new Error(`Not a town: ${JSON.stringify(state)}`);
  return view;
}
const townNow = async () =>
  townOf(Schema.decodeUnknownSync(Shown)(await (await send("GET", "/v1/game/play/town")).json()).state);
const nOf = (view: TownView, id: string) => view.camp.placed.find((p) => p.id === id)?.n ?? -1;

async function postcardsOf(player: PlayerId = alice) {
  const rows = await services.query<{ game: string; postcard: string }>(
    (sql) => sql`SELECT game, postcard FROM play_postcards WHERE player_id = ${player} ORDER BY game`,
  );
  return Object.fromEntries(rows.map((kept): [string, unknown] => [kept.game, JSON.parse(kept.postcard)]));
}
const TABLE_SET_OUT = { waiting: "The board is set out. One crab is uncounted.", till: 0 };
async function keepTable(dueAt: number | null = T0, text = RAID.encode(RAID.create(ctxAt(T0)))) {
  await services.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at) VALUES (${alice}, 'raid', 1, ${text}, ${T0}, ${dueAt})
    `,
  );
}
async function dueOf(game: string) {
  const [state] = await services.query<{ dueAt: number | null }>(
    (sql) => sql`SELECT due_at AS dueAt FROM play_state WHERE player_id = ${alice} AND game = ${game}`,
  );
  return state?.dueAt;
}
function cardOf(text: string) {
  const card = FACTORY.postcard?.(yardIn(text));
  if (!card) throw new Error("the Works writes no postcard");
  return card;
}
const yardCard = async () => cardOf((await storedYard()).state);

const doorsSent = async () =>
  Schema.decodeUnknownSync(Schema.Struct({ state: Schema.Struct({ doors: Schema.Unknown }) }))(
    await (await send("GET", "/v1/game/play/town")).json(),
  ).state.doors;
async function refusedCard(rev: number, postcard: object) {
  await services.query((sql) => sql`UPDATE play_state SET rev = ${rev} WHERE player_id = ${alice} AND game = 'raid'`);
  await services.query(
    (sql) => sql`
      INSERT INTO play_postcards (player_id, game, rev, postcard) VALUES (${alice}, 'raid', ${rev}, ${JSON.stringify(postcard)})
      ON CONFLICT (player_id, game) DO UPDATE SET rev = excluded.rev, postcard = excluded.postcard
    `,
  );
  clock.now += 60_000;
  expect(await doorsSent()).toEqual({});
  expect(await dueOf("raid")).toBe(clock.now);
  clock.now += 60_000;
  await tending();
  expect([await doorsSent(), await dueOf("raid")]).toEqual([{ raid: TABLE_SET_OUT }, null]);
}

describe("what each state tells the town", () => {
  const MINUTE = 60_000;

  it("is written with the state, by her commands and by Leaf's runs while she is away, and her town is given it", async () => {
    await keepMid();
    const { clock: tick } = yardOf(
      Schema.decodeUnknownSync(Shown)(await (await send("GET", "/v1/game/play/works")).json()).state,
    );
    await send("POST", "/v1/game/play/works", { commands: [{ id: "w-1", do: "collect", tick }] });
    const collected = await yardCard();
    expect(collected?.till).toBe(0);
    expect(await postcardsOf()).toEqual({ works: collected });
    clock.now += 60 * MINUTE;
    await tending();
    const away = await yardCard();
    expect(away?.till).toBeGreaterThan(0);
    expect(await postcardsOf()).toEqual({ works: away });
    expect((await townNow()).doors).toEqual({ works: away });
    expect((await townDid([{ id: "t-1", do: "readMail" }])).view.doors).toEqual({ works: away });
    const seen = Schema.decodeUnknownSync(Shown)(await (await visit(alice, "town", bob)).json()).state;
    expect(townOf(seen).doors).toEqual({});
  });

  it("is written by Leaf's sweep for a state stored before Leaf kept postcards, which then stands still again", async () => {
    const kept = await keepMid(services, (w) => {
      w.seen = here(w);
      stepTo(w, w.tick + w.open.away);
    });
    const table = RAID.encode(RAID.create(ctxAt(clock.now)));
    await services.query(
      (sql) => sql`
        INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${alice}, 'raid', 1, ${table}, ${clock.now})
      `,
    );
    await services.query((sql) => sql`UPDATE play_state SET due_at = ${clock.now} WHERE player_id = ${alice}`);
    expect(await postcardsOf()).toEqual({});
    clock.now += MINUTE;
    await tending();
    const works = cardOf(kept);
    expect(works.till).toBe(Math.floor(yardIn(kept).till / MILLI));
    expect(works.till).toBeGreaterThan(0);
    expect(await postcardsOf()).toEqual({
      raid: { waiting: "The board is set out. One crab is uncounted.", till: 0 },
      works,
    });
    expect(await yardCard()).toEqual(works);
    const due = await services.query<{ dueAt: number | null }>(
      (sql) => sql`SELECT due_at AS dueAt FROM play_state WHERE player_id = ${alice} ORDER BY game`,
    );
    expect(due).toEqual([{ dueAt: null }, { dueAt: null }]);
  });

  it("stays due when its first write fails, and is written by the next sweep", async () => {
    await app.dispose();
    let posts = 0;
    start({
      play: (real) => ({
        ...real,
        post: (player, game, rev, postcard, dueAt) =>
          Effect.suspend(() =>
            postcard !== null && ++posts === 1
              ? Effect.die(new Error("the disk is full"))
              : real.post(player, game, rev, postcard, dueAt),
          ),
      }),
    });
    await keepTable();
    clock.now += MINUTE;
    await tending();
    expect([await postcardsOf(), await dueOf("raid")]).toEqual([{}, T0]);
    clock.now += MINUTE;
    await tending();
    expect([await postcardsOf(), await dueOf("raid")]).toEqual([{ raid: TABLE_SET_OUT }, null]);
  });

  it("of another rev than its state's, or none, is not shown: the town makes the state due, and the sweep writes it", async () => {
    await keepMid();
    const { clock: tick } = yardOf(
      Schema.decodeUnknownSync(Shown)(await (await send("GET", "/v1/game/play/works")).json()).state,
    );
    await send("POST", "/v1/game/play/works", { commands: [{ id: "w-1", do: "collect", tick }] });
    await services.query(
      (sql) => sql`UPDATE play_state SET rev = rev + 1, due_at = NULL WHERE player_id = ${alice} AND game = 'works'`,
    );
    await keepTable(null);
    clock.now += MINUTE;
    expect((await townNow()).doors).toEqual({});
    expect([await dueOf("works"), await dueOf("raid")]).toEqual([clock.now, clock.now]);
    clock.now += MINUTE;
    await tending();
    expect((await townNow()).doors).toEqual({ raid: TABLE_SET_OUT, works: await yardCard() });
    expect([await dueOf("works"), await dueOf("raid")]).toEqual([clock.now + TEND_AFTER, null]);
  });

  it("that the town would not read (Coins below 0, a line over 160 letters) is not sent: the state is made due, and the sweep writes it", async () => {
    await keepTable(null);
    await refusedCard(1, { waiting: "Ready.", till: -1 });
    await refusedCard(2, { waiting: "a".repeat(161), till: 0 });
  });

  it("that the town would not read is written again by the sweep while Leaf still holds the table, at the same rev", async () => {
    await keepTable(null);
    expect((await send("GET", "/v1/game/play/raid")).status).toBe(200);
    expect(await postcardsOf()).toEqual({ raid: TABLE_SET_OUT });
    await refusedCard(1, { waiting: "Ready.", till: -1 });
  });

  it("is made due by the town only as the town saw it: a state put right meanwhile, at the same rev, is left be", async () => {
    await keepTable(null);
    const seen = { game: "raid", rev: 1, kept: null, postcard: null, dueAt: null };
    await services.query((sql) => dueAgain(sql, alice, seen, clock.now));
    expect(await dueOf("raid")).toBe(clock.now);
    clock.now += MINUTE;
    await tending();
    expect([await postcardsOf(), await dueOf("raid")]).toEqual([{ raid: TABLE_SET_OUT }, null]);
    await services.query((sql) => dueAgain(sql, alice, seen, clock.now));
    expect(await dueOf("raid")).toBeNull();
  });

  it("stays due for a state that does not read when keeping it as telling nothing fails", async () => {
    await keepTable(T0, "{}");
    await services.query(
      (sql) => sql`
        CREATE TRIGGER no_room BEFORE INSERT ON play_postcards WHEN NEW.postcard IS NULL
        BEGIN SELECT RAISE(ABORT, 'the disk is full'); END
      `,
    );
    clock.now += MINUTE;
    await tending();
    expect(await dueOf("raid")).toBe(T0);
    expect(await services.query((sql) => sql`SELECT count(*) AS n FROM play_postcards`)).toEqual([{ n: 0 }]);
    await services.query((sql) => sql`DROP TRIGGER no_room`);
    clock.now += MINUTE;
    await tending();
    expect(await dueOf("raid")).toBeNull();
    expect(await services.query((sql) => sql`SELECT rev, postcard FROM play_postcards`)).toEqual([
      { rev: 1, postcard: null },
    ]);
  });

  it("is kept as nothing for a state that does not read, which the town then leaves be; and goes with its state", async () => {
    await keepTable(null, "{}");
    expect((await townNow()).doors).toEqual({});
    clock.now += MINUTE;
    await tending();
    expect(await services.query((sql) => sql`SELECT rev, postcard FROM play_postcards`)).toEqual([
      { rev: 1, postcard: null },
    ]);
    expect((await townNow()).doors).toEqual({});
    expect(await dueOf("raid")).toBeNull();
    await services.query((sql) => sql`DELETE FROM play_state WHERE player_id = ${alice} AND game = 'raid'`);
    expect(await services.query((sql) => sql`SELECT count(*) AS n FROM play_postcards`)).toEqual([{ n: 0 }]);
  });

  it("leaves a state a newer Leaf stored as it is: still due, told nothing, through a tend and a read", async () => {
    const table = RAID.encode(RAID.create(ctxAt(T0)));
    await keepTable(T0, table.replace(`"v":${TABLE_VERSION},`, `"v":${TABLE_VERSION + 1},`));
    const before = await services.query((sql) => sql`SELECT * FROM play_state WHERE player_id = ${alice}`);
    clock.now += MINUTE;
    await tending();
    const opening = await send("GET", "/v1/game/play/raid");
    expect([opening.status, await codeOf(opening)]).toEqual([409, "state_unreadable"]);
    expect(await services.query((sql) => sql`SELECT * FROM play_state WHERE player_id = ${alice}`)).toEqual(before);
    expect(await dueOf("raid")).toBe(T0);
    expect(await services.query((sql) => sql`SELECT count(*) AS n FROM play_postcards`)).toEqual([{ n: 0 }]);
  });
});

describe("the town, played by commands through HTTP", () => {
  it("opens a new member's camp, welcomes them, sells into the tray, sets out, moves and puts away by id, and pays the chest once a day", async () => {
    const first = await townNow();
    expect([first.arrival.first, first.camp.placed.length, first.camp.letters]).toEqual([true, 9, []]);

    const { results, view } = await townDid([
      { id: "a-1", do: "welcome", cursor: null },
      { id: "a-2", do: "buy", stall: "plants", thing: "pumpkin" },
    ]);
    expect(results.map((r) => ("notes" in r ? r.notes : r.refused))).toEqual([[], []]);
    expect([view.camp.tray, view.camp.fresh, view.camp.placed.length]).toEqual([{ pumpkin: 1 }, ["pumpkin"], 9]);
    const { view: set } = await townDid([
      { id: "a-3", do: "looked", through: 1 },
      { id: "a-3b", do: "setOut", thing: "pumpkin", x: 30, y: 20, t: 0 },
    ]);
    expect([set.camp.tray, set.camp.fresh, set.camp.placed.length]).toEqual([{}, [], 10]);
    expect(view.camp.letters.map((l) => [l.from, l.gift])).toEqual([["Tindra", "toadstool"]]);
    expect(await coinsOf(alice)).toBe(300 - 180);

    const pumpkin = nOf(set, "pumpkin");
    const moved = await townDid([
      { id: "a-4", do: "move", n: pumpkin, x: 31, y: 33, t: 0 },
      { id: "a-5", do: "toggle", n: nOf(view, "lantern-post") },
    ]);
    expect(moved.view.camp.placed.find((p) => p.n === pumpkin)).toMatchObject({ x: 31, y: 33 });
    expect(moved.view.camp.placed.find((p) => p.id === "lantern-post")?.s).toBe(1);
    const away = await townDid([
      { id: "a-6", do: "putAway", n: pumpkin },
      { id: "a-7", do: "putAway", n: nOf(view, "cabin") },
      { id: "a-8", do: "buy", stall: "lamps", thing: "well" },
    ]);
    expect(away.results).toEqual([
      { id: "a-6", notes: [] },
      { id: "a-7", refused: "rooted" },
      { id: "a-8", refused: "not_enough_coins" },
    ]);
    expect([away.view.camp.tray, away.view.camp.fresh]).toEqual([{ pumpkin: 1 }, []]);

    const chest = await townDid([
      { id: "c-1", do: "openChest" },
      { id: "c-2", do: "openChest" },
    ]);
    expect(chest.results).toEqual([
      { id: "c-1", notes: [] },
      { id: "c-2", refused: "opened_today" },
    ]);
    expect(await coinsOf(alice)).toBe(300 - 180 + 3);
  });

  it("sends a caller by Leaf's clock, who is greeted by id and leaves what they brought in the mailbox", async () => {
    await townDid([{ id: "w-1", do: "welcome", cursor: null }]);
    expect((await townNow()).visit).toBeNull();
    clock.now += 80_000;
    const waiting = await townNow();
    const caller = waiting.visit;
    if (!caller) throw new Error("nobody called");
    expect((await townNow()).visit).toEqual(caller);
    const { results, view } = await townDid([
      { id: "g-1", do: "greet", visit: caller.id },
      { id: "g-2", do: "greet", visit: caller.id },
    ]);
    expect(results).toEqual([
      { id: "g-1", notes: [] },
      { id: "g-2", refused: "no_such_visit" },
    ]);
    expect([view.visit, view.camp.greeted]).toEqual([null, 1]);
    expect(view.camp.letters.some((l) => l.id === `v-${caller.id}`)).toBe(caller.note !== "" || caller.gift !== "");
  });

  it("is visited as what stands there, the stored text, the rev and the Coins as before; a player with no camp, 404", async () => {
    const lantern = nOf(await townNow(), "lantern-post");
    const { view } = await townDid([
      { id: "v-1", do: "welcome", cursor: null },
      { id: "v-2", do: "choosePet", pet: "fox" },
      { id: "v-3", do: "toggle", n: lantern },
    ]);
    clock.now += 80_000;
    const before = { stored: await storedPlay(alice, "town"), coins: await entries(alice) };
    const answer = await visit(alice, "town", bob);
    expect(answer.status).toBe(200);
    const seen = townOf(Schema.decodeUnknownSync(Shown)(await answer.json()).state);
    expect(seen.camp).toEqual({ ...view.camp, letters: [], tray: {}, fresh: [], looked: 0, greeted: 0, earned: [] });
    expect(seen.camp.placed.find((p) => p.id === "lantern-post")?.s).toBe(1);
    expect([seen.visit, seen.arrival.mail, seen.made]).toEqual([null, [], 0]);
    expect({ stored: await storedPlay(alice, "town"), coins: await entries(alice) }).toEqual(before);
    const none = await visit(bob, "town");
    expect([none.status, await codeOf(none)]).toEqual([404, "nothing_to_visit"]);
  });
});

async function pulled(commands: readonly unknown[], player: PlayerId = alice) {
  clock.now += Math.max(1, commands.length) * 100;
  const response = await send("POST", "/v1/game/play/pulls", { commands }, player);
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(Answered)(await response.json());
}
const tenPulls = (id: string) => ({ id, do: "pull", pool: "grove", n: 10, with: "leaf", era: eraAt(T0) });

describe("pulls", () => {
  it("ten take 10,000 Leaf once, as one spend; sent again, they take nothing; and each prize won is awarded", async () => {
    await spending();
    await raided(alice, 25_000);
    const ten = tenPulls("p-1");
    const done = await pulled([ten]);
    expect(done.results.map((r) => ("notes" in r ? r.notes.length : r.refused))).toEqual([10]);
    expect(await services.account(alice)).toEqual({ playerId: alice, balance: 15_000, xp: 25_000 });
    const spent = {
      kind: "spend",
      origin: "shop",
      key: `play:pulls:${alice}:${await bornOf(alice, "pulls")}:pull:0`,
      delta: -10_000,
      xp: 0,
      memo: "Pulls: 10 in grove",
    };
    expect((await ledgerOf(alice)).slice(1)).toEqual([spent]);
    expect((await pulled([ten])).results).toEqual(done.results);
    expect((await ledgerOf(alice)).slice(1)).toEqual([spent]);
    const have = PULLS.decode((await storedIn("pulls"))[0]?.state ?? "")?.have ?? {};
    expect(Object.values(have).reduce((sum, n) => sum + n, 0)).toBe(10);
    const copies = Object.entries(have).flatMap(([id, n]) =>
      Array.from({ length: n - 1 }, (_, i) => `copies:${id}:${i + 2}`),
    );
    expect(new Set((await awarded(alice)).map((a) => a.id))).toEqual(
      new Set([...Object.keys(have).map((id) => `pull:${id}`), ...copies]),
    );
  });

  it("take a guest's Leaf as they take a member's", async () => {
    await spending();
    await raided(carol, 10_000);
    await send("GET", "/v1/game/play/pulls", undefined, carol);
    expect((await pulled([tenPulls("g-1")], carol)).results).toMatchObject([{ id: "g-1", notes: expect.any(Array) }]);
    expect(await services.account(carol)).toMatchObject({ balance: 0 });
    expect((await ledgerOf(carol)).at(-1)).toMatchObject({
      kind: "spend",
      key: `play:pulls:${carol}:${await bornOf(carol, "pulls")}:pull:0`,
      delta: -10_000,
    });
  });

  it("are refused, changing nothing, for too little Leaf and while spending is off", async () => {
    await spending();
    await raided(alice, 9_999);
    await send("GET", "/v1/game/play/pulls");
    const before = await untouched(alice, "pulls");
    expect((await pulled([tenPulls("p-1")])).results).toEqual([{ id: "p-1", refused: "not_enough_leaf" }]);
    expect(await untouched(alice, "pulls")).toEqual(before);

    await app.dispose();
    start();
    await raided(alice, 20_000);
    await send("GET", "/v1/game/play/pulls");
    const off = await untouched(alice, "pulls");
    expect((await pulled([tenPulls("p-2")])).results).toEqual([{ id: "p-2", refused: "leaf_closed" }]);
    expect(await untouched(alice, "pulls")).toEqual(off);
  });
});

async function banners() {
  const response = await send("GET", "/v1/game/banners");
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(Banners)(await response.json());
}

const bannerDates = (id: string, from: string, until: string) => ({
  id,
  from: `${from}T00:00:00.000Z`,
  until: `${until}T00:00:00.000Z`,
});
const unnamed = (b: ReturnType<typeof bannerDates>) => Object.assign({ headliner: null, called: [], cast: [] }, b);

describe("the banners", () => {
  const NIGHT = { id: "groot-night", from: "2026-12-06T00:00:00.000Z", until: "2026-12-22T00:00:00.000Z" };
  const OPENS = ALL_OPEN;

  it("are listed with their dates and headliner, who Leaf then knows, so their name and face are looked up", async () => {
    await app.dispose();
    const mojang = fakeMojang();
    const headliner = stranger(5);
    mojang.profiles.set(headliner, { name: "Fernwhistle", skin: undefined });
    start({ mojang: mojang.service });
    const dates = { id: "banner-1", from: "2026-11-23T00:00:00.000Z", until: "2026-12-08T00:00:00.000Z" };
    expect(await banners()).toEqual({ banners: [{ ...dates, headliner: null, called: [], cast: [] }] });
    const known = () =>
      services.run(
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          return [...(yield* knownAmong(sql, [headliner], clock.now))];
        }),
      );
    expect(await known()).toEqual([]);

    await services.query((sql) => sql`INSERT INTO banner_people (banner, player_id) VALUES ('banner-1', ${headliner})`);
    expect(await banners()).toEqual({
      banners: [{ ...dates, headliner: { id: headliner, name: "Fernwhistle" }, called: [], cast: [] }],
    });
    expect(await known()).toEqual([headliner]);
    expect((await app.request("/v1/game/banners")).status).toBe(401);
  });

  it("list a banner only once its day has come on Leaf's clock, people and all; one that has ended stays", async () => {
    await app.dispose();
    const mojang = fakeMojang();
    const [commodore, first] = [stranger(9), stranger(6)];
    mojang.profiles.set(commodore, { name: "Mossway", skin: undefined });
    mojang.profiles.set(first, { name: "Ashgrove", skin: undefined });
    start({ mojang: mojang.service });
    await services.query(
      (sql) => sql`INSERT INTO banner_people (banner, player_id) VALUES ('groot-night', ${commodore})`,
    );
    await services.query(
      (sql) => sql`INSERT INTO banner_called (banner, seat, player_id) VALUES ('groot-night', 1, ${first})`,
    );
    clock.now = OPENS - 1;
    expect((await banners()).banners.map((b) => b.id)).toEqual(["banner-1"]);
    clock.now = OPENS;
    expect((await banners()).banners.map((b) => b.id)).toEqual([
      "banner-1",
      "groot-night",
      "penguin-month",
      "up-the-tree",
    ]);
    expect((await banners()).banners.find((b) => b.id === "groot-night")).toEqual({
      ...NIGHT,
      headliner: { id: commodore, name: "Mossway" },
      called: [{ seat: 1, id: first, name: "Ashgrove" }],
      cast: [],
    });
  });

  it("name the people on them, each with the figure they are, on every banner that features it; one run again keeps its people", async () => {
    await app.dispose();
    const mojang = fakeMojang();
    const [commodore, both, light] = [stranger(31), stranger(32), stranger(33)];
    mojang.profiles.set(commodore, { name: "Mossway", skin: undefined });
    mojang.profiles.set(both, { name: "Ashgrove", skin: undefined });
    mojang.profiles.set(light, { name: "Birchwood", skin: undefined });
    start({ mojang: mojang.service });
    await services.query(
      (sql) =>
        sql`INSERT INTO banner_people (banner, player_id) VALUES ('groot-night', ${commodore}), ('nexus', ${light})`,
    );
    await services.query(
      (sql) => sql`INSERT INTO figure_people (figure, player_id) VALUES ('suit', ${both}), ('paws', 'not a player')`,
    );
    clock.now = NEXUS_OPENS - 1;
    expect((await banners()).banners.flatMap((b) => b.cast)).toEqual([]);
    clock.now = NEXUS_OPENS;
    const open = (await banners()).banners;
    const suit = { figure: "suit", id: both, name: "Ashgrove" };
    expect(open.filter((b) => b.cast.length > 0).map((b) => [b.id, b.cast])).toEqual([
      ["nexus", [suit]],
      ["groot-night-again", [suit]],
    ]);
    expect(open.find((b) => b.id === "groot-night-again")?.headliner).toEqual({ id: commodore, name: "Mossway" });
    expect(open.find((b) => b.id === "nexus")?.headliner).toEqual({ id: light, name: "Birchwood" });
  });

  it("list whom Groot Night calls by their seats, who Leaf then knows; a row naming no player names nobody", async () => {
    await app.dispose();
    const mojang = fakeMojang();
    const [first, second, fourth] = [stranger(6), stranger(7), stranger(8)];
    mojang.profiles.set(first, { name: "Ashgrove", skin: undefined });
    mojang.profiles.set(second, { name: "Birchwood", skin: undefined });
    start({ mojang: mojang.service });
    clock.now = OPENS;
    const knows = () =>
      services.run(
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          return [...(yield* knownAmong(sql, [first, second, fourth], clock.now))].toSorted();
        }),
      );
    expect(await knows()).toEqual([]);
    await services.query(
      (sql) => sql`
        INSERT INTO banner_called (banner, seat, player_id)
        VALUES ('groot-night', 4, ${fourth}), ('groot-night', 1, ${first}), ('groot-night', 3, 'not a player'), ('groot-night', 2, ${second})
      `,
    );
    const night = (await banners()).banners.find((b) => b.id === "groot-night");
    expect(night?.called).toEqual([
      { seat: 1, id: first, name: "Ashgrove" },
      { seat: 2, id: second, name: "Birchwood" },
      { seat: 4, id: fourth, name: "Someone" },
    ]);
    expect(night?.headliner).toBeNull();
    expect(await knows()).toEqual([first, second, fourth].toSorted());
    const fifth = await services
      .query((sql) => sql`INSERT INTO banner_called (banner, seat, player_id) VALUES ('groot-night', 5, ${first})`)
      .then(
        () => "kept",
        () => "refused",
      );
    expect(fifth).toBe("refused");
  });

  it("list all four while they are open together, each with its own dates and people; a pull on each takes 1,000 Leaf once, keyed by the pulls before it", async () => {
    await app.dispose();
    const mojang = fakeMojang();
    const [gaz, commodore] = [stranger(21), stranger(22)];
    const grooters = [23, 24, 25, 26].map(stranger);
    const names = ["Ashgrove", "Birchwood", "Cedarfall", "Dunmere"];
    mojang.profiles.set(gaz, { name: "Fernwhistle", skin: undefined });
    mojang.profiles.set(commodore, { name: "Mossway", skin: undefined });
    for (const [i, id] of grooters.entries()) mojang.profiles.set(id, { name: names[i] ?? "", skin: undefined });
    start({ mojang: mojang.service }, { gameLeafSpending: true });
    clock.now = OPENS + 1000;
    const [gazs, nights, penguins, tree] = [
      bannerDates("banner-1", "2026-11-23", "2026-12-08"),
      bannerDates("groot-night", "2026-12-06", "2026-12-22"),
      bannerDates("penguin-month", "2026-12-06", "2027-01-05"),
      bannerDates("up-the-tree", "2026-12-06", "2027-01-19"),
    ];
    const FOUR = [gazs, nights, penguins, tree];
    expect((await banners()).banners).toEqual(FOUR.map(unnamed));
    await services.query(
      (sql) =>
        sql`INSERT INTO banner_people (banner, player_id) VALUES ('banner-1', ${gaz}), ('groot-night', ${commodore})`,
    );
    await services.query(
      (sql) => sql`
        INSERT INTO banner_called (banner, seat, player_id)
        VALUES ('groot-night', 1, ${grooters[0] ?? ""}), ('groot-night', 2, ${grooters[1] ?? ""}),
          ('groot-night', 3, ${grooters[2] ?? ""}), ('groot-night', 4, ${grooters[3] ?? ""})
      `,
    );
    const [first, night, ...set] = (await banners()).banners;
    expect(first).toEqual({ ...gazs, headliner: { id: gaz, name: "Fernwhistle" }, called: [], cast: [] });
    expect(night).toEqual({
      ...nights,
      headliner: { id: commodore, name: "Mossway" },
      called: grooters.map((id, i) => ({ seat: i + 1, id, name: names[i] ?? "" })),
      cast: [],
    });
    expect(set).toEqual([penguins, tree].map(unnamed));

    await raided(alice, 10_000);
    const view = await send("GET", "/v1/game/play/pulls");
    const era = eraAt(clock.now);
    const pools = FOUR.map((b) => b.id);
    const each = pools.map((pool, i) => ({ id: `b-${i}`, do: "pull", pool, n: 1, with: "leaf", era }));
    expect(view.status).toBe(200);
    const done = await pulled(each);
    expect(done.results.map((r) => ("notes" in r ? r.notes.length : r.refused))).toEqual([1, 1, 1, 1]);
    expect(await services.account(alice)).toMatchObject({ balance: 6000 });
    const born = await bornOf(alice, "pulls");
    const spent = pools.map((pool, n) => ({
      kind: "spend",
      origin: "shop",
      key: `play:pulls:${alice}:${born}:pull:${n}`,
      delta: -1000,
      xp: 0,
      memo: `Pulls: 1 in ${pool}`,
    }));
    expect((await ledgerOf(alice)).slice(1)).toEqual(spent);
    expect((await pulled(each)).results).toEqual(done.results);
    expect((await ledgerOf(alice)).slice(1)).toEqual(spent);
    const [pulls] = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ state: Schema.String })))(
      await stored(alice, "pulls"),
    );
    const kept = PULLS.decode(pulls?.state ?? "");
    expect(kept?.history.map((p) => p.pool)).toEqual(pools);
    expect(kept?.counters.grove).toEqual({ top: 0, mid: 0, owed: false });
    expect(kept?.counters.banner.top).toBe(kept?.history.at(-1)?.top);
  });
});
