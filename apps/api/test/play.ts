// bun apps/api/test/play.ts <port> <public-dir> [--guest] [--down] [--busy] [--admin] [--spending] [--talk] [--crowd <n> [--inn]] [--at <place>:<n>[:<away>],...] [--dice <n>] [--leaf <n>] [--origin <url>] [--world <n> [--riders <n>] [--regions <dir>:<n>]]
// Leaf on this machine for trying the game: the real app on a database in memory, seeded with a day of play for Tester, serving the built pages under `/play`. The backend, Sierra and Mojang are stand-ins, so nothing leaves the machine.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import {
  CLIENT_HZ,
  Flag,
  leaf as leafOf,
  type PlayerId,
  playerId,
  TALK_DEFAULT,
  utcDay,
  visitRoom,
} from "@sequoia-leaf/core";
import { exampleOffice } from "@sequoia-leaf/core/review/office.ts";
import { crowdName } from "@sequoia-leaf/factory/test/crowd.ts";
import { go, seconds } from "@sequoia-leaf/world/ride";
import { Effect, Layer, Redacted, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { SqlClient } from "effect/sql";

import { runAchievementSync } from "../src/achievements/run.ts";
import { runCreditSync } from "../src/earning/run.ts";
import { Events } from "../src/events/store.ts";
import type { PlayerNames } from "../src/game/names.ts";
import type { Coins } from "../src/play/coins.ts";
import type { Play } from "../src/play/service.ts";
import type { PlayStore } from "../src/play/store.ts";
import { KeptLive } from "../src/play/tending.ts";
import type { Quests } from "../src/quests/store.ts";
import type { WorldClaims } from "../src/world/claims.ts";
import { Companies } from "../src/world/companies.ts";
import type { TownOrders } from "../src/world/orders.ts";
import { WorldRegions } from "../src/world/regions.ts";
import { Rides } from "../src/world/rides.ts";
import { journeyLog } from "./journey-log.ts";
import { LiveClient } from "./live-client.ts";
import { stageCritters } from "./stage-critters.ts";
import { stageOrders } from "./stage-orders.ts";
import { stagePulls } from "./stage-pulls.ts";
import { heldSlot, stageRaid, stageWoods } from "./stage-raid.ts";
import { stageTally } from "./stage-tally.ts";
import { stageTown } from "./stage-town.ts";
import { stageWorks } from "./stage-works.ts";
import { seedNeighbours, stageWorld } from "./stage-world.ts";
import {
  DAY,
  fakeBackend,
  fakeMojang,
  type Fetcher,
  HOUR,
  MINUTE,
  rewardQueue,
  type Rgba,
  sessionOf,
  skinPng,
  steadyDice,
  type TestClock,
  testLeaf,
} from "./support.ts";

const USAGE =
  "Usage: bun apps/api/test/play.ts <port> <public-dir> [--guest] [--down] [--busy] [--admin] [--spending] [--log] [--talk] [--crowd <n> [--inn]] [--at <place>:<n>[:<away>],...] [--dice <n>] [--leaf <n>] [--discord <name>[:member]] [--still] [--origin <url>] [--world <n> [--riders <n>] [--regions <dir>:<n>]]";

const [portText = "", publicDirText = "", ...given] = process.argv.slice(2);
const port = Number(portText);
const known = new Set(["--guest", "--down", "--busy", "--admin", "--spending", "--log", "--still", "--talk", "--inn"]);
const crowdAt = given.indexOf("--crowd");
const crowdSize = crowdAt < 0 ? 0 : Number(given[crowdAt + 1]);
const diceAt = given.indexOf("--dice");
const diceText = diceAt >= 0 ? given[diceAt + 1] : undefined;
const steady = diceText === undefined ? undefined : Number(diceText);
const leafAt = given.indexOf("--leaf");
const leftLeaf = leafAt < 0 ? undefined : Number(given[leafAt + 1]);
const busyAt = given.indexOf("--at");
const atGames = (busyAt < 0 ? "" : (given[busyAt + 1] ?? "?"))
  .split(",")
  .filter((part) => part !== "")
  .map((part) => {
    const [place = "", n = "", afk = "0"] = part.split(":");
    return { place, n: Number(n), afk: Number(afk) };
  });
const discordAt = given.indexOf("--discord");
// Where pages are opened, when not at this machine's own address (a preview served on, as the tailnet's).
const originAt = given.indexOf("--origin");
const originGiven = originAt < 0 ? undefined : given[originAt + 1];
// The world open, with this many neighbours holding homes over its towns (`stage-world.ts`).
const worldAt = given.indexOf("--world");
const worldSize = worldAt < 0 ? 0 : Number(given[worldAt + 1]);
// So many of the crowd riding the world's ways, one ride after another (`Rides`): the country seen with others about.
const ridersAt = given.indexOf("--riders");
const ridersSize = ridersAt < 0 ? 0 : Number(given[ridersAt + 1]);
// The first `n` regions grown past the first, from a folder the world's grow tool wrote (`packages/world/tools/grow.ts`).
const regionsAt = given.indexOf("--regions");
const [regionsDir = "", regionsText = "0"] = regionsAt < 0 ? [] : (given[regionsAt + 1] ?? "").split(":");
const regionsCount = Number(regionsText);
const valued = new Set(
  [crowdAt, diceAt, leafAt, busyAt, discordAt, originAt, worldAt, ridersAt, regionsAt].flatMap((i) =>
    i >= 0 ? [i, i + 1] : [],
  ),
);
const flags = given.filter((_, i) => !valued.has(i));
if (
  !Number.isInteger(port) ||
  port <= 0 ||
  port > 65_535 ||
  publicDirText === "" ||
  !Number.isInteger(crowdSize) ||
  crowdSize < 0 ||
  crowdSize > 200 ||
  flags.some((o) => !known.has(o)) ||
  (diceAt >= 0 && (steady === undefined || !Number.isInteger(steady))) ||
  (leftLeaf !== undefined && (!Number.isInteger(leftLeaf) || leftLeaf < 0)) ||
  (busyAt >= 0 && atGames.length === 0) ||
  (originAt >= 0 && !/^https?:\/\/[^/]+$/.test(originGiven ?? "")) ||
  !Number.isInteger(worldSize) ||
  worldSize < 0 ||
  worldSize > 120 ||
  !Number.isInteger(ridersSize) ||
  ridersSize < 0 ||
  ridersSize > crowdSize ||
  (ridersSize > 0 && worldSize === 0) ||
  !Number.isInteger(regionsCount) ||
  regionsCount < 0 ||
  (regionsCount > 0 && (worldAt < 0 || !existsSync(join(regionsDir, String(regionsCount), "world.json")))) ||
  atGames.some(
    ({ place, n, afk }) =>
      !["works", "table", "grove"].includes(place) ||
      !Number.isInteger(n) ||
      n < 1 ||
      n > 12 ||
      !Number.isInteger(afk) ||
      afk < 0 ||
      afk > n,
  )
) {
  console.error(USAGE);
  process.exit(2);
}
const publicDir = resolve(publicDirText);
if (!existsSync(publicDir)) {
  console.error(`${publicDir} does not exist. Build the pages into it first.\n${USAGE}`);
  process.exit(2);
}
const guest = flags.includes("--guest");
const down = flags.includes("--down");
const busy = flags.includes("--busy");
// Talk open, judged by a stand-in moderator: a line with "unkind" in it is held, any other said. Staff can tune it.
const talk = flags.includes("--talk");
const admin = flags.includes("--admin") || talk;
const [discordName, discordMember] = (discordAt === -1 ? "" : (given[discordAt + 1] ?? "")).split(":");
const spending = flags.includes("--spending");
const printLog = flags.includes("--log");
const still = flags.includes("--still");
const local = `http://127.0.0.1:${port}`;
const origin = originGiven ?? local;

interface Member {
  readonly id: PlayerId;
  readonly name: string;
  readonly rank: string;
  readonly look: { readonly skin: Rgba; readonly hair: Rgba; readonly shirt: Rgba; readonly legs: Rgba };
}

const members: readonly Member[] = [
  {
    id: playerId("7e570000-0000-4000-8000-000000000001"),
    name: "Tester",
    rank: "Strategist",
    look: { skin: [224, 172, 140, 255], hair: [92, 58, 33, 255], shirt: [52, 110, 70, 255], legs: [58, 62, 92, 255] },
  },
  {
    id: playerId("7e570000-0000-4000-8000-000000000002"),
    name: "Birchwood",
    rank: "Captain",
    look: { skin: [198, 140, 104, 255], hair: [30, 26, 24, 255], shirt: [150, 60, 48, 255], legs: [70, 52, 40, 255] },
  },
  {
    id: playerId("7e570000-0000-4000-8000-000000000003"),
    name: "Mossling",
    rank: "Recruiter",
    look: { skin: [236, 196, 168, 255], hair: [214, 176, 92, 255], shirt: [96, 128, 60, 255], legs: [44, 60, 44, 255] },
  },
  {
    id: playerId("7e570000-0000-4000-8000-000000000004"),
    name: "Fernhollow",
    rank: "Recruit",
    look: { skin: [150, 100, 72, 255], hair: [60, 40, 30, 255], shirt: [62, 92, 140, 255], legs: [40, 40, 52, 255] },
  },
  {
    id: playerId("7e570000-0000-4000-8000-000000000005"),
    name: "Quillon",
    rank: "Chief",
    look: { skin: [226, 180, 150, 255], hair: [150, 60, 40, 255], shirt: [120, 90, 150, 255], legs: [66, 56, 80, 255] },
  },
];
const [tester, ...mates] = members;
if (tester === undefined) {
  throw new Error("Tester is missing");
}
const pebblefoot = {
  id: playerId("7e570000-0000-4000-8000-000000000006"),
  name: "Pebblefoot",
  look: { skin: [240, 200, 170, 255], hair: [200, 200, 205, 255], shirt: [180, 130, 60, 255], legs: [90, 70, 50, 255] },
} as const;

const away: readonly Member[] = [
  {
    id: playerId("7e570000-0000-4000-8000-000000000008"),
    name: "Alderwick",
    rank: "Captain",
    look: { skin: [214, 160, 124, 255], hair: [70, 50, 36, 255], shirt: [40, 96, 110, 255], legs: [52, 48, 60, 255] },
  },
  {
    id: playerId("7e570000-0000-4000-8000-000000000009"),
    name: "Sedgewren",
    rank: "Recruit",
    look: {
      skin: [176, 122, 92, 255],
      hair: [224, 214, 190, 255],
      shirt: [150, 110, 40, 255],
      legs: [60, 70, 48, 255],
    },
  },
];

const warden = { id: playerId("7e570000-0000-4000-8000-000000000007"), name: "Warden" } as const;
const STAFF = "staff";

const CROWD_RANKS = ["Recruit", "Recruiter", "Captain", "Strategist", "Chief"] as const;

const shade = (n: number, part: number): Rgba => {
  const h = Math.imul(n * 7 + part * 131 + 17, 2_654_435_761) >>> 0;
  return [40 + (h % 200), 40 + ((h >>> 8) % 200), 40 + ((h >>> 16) % 200), 255];
};
const crowd: readonly Member[] = Array.from({ length: crowdSize }, (_, n) => ({
  id: playerId(`7e570000-0000-4000-8000-${String(100 + n).padStart(12, "0")}`),
  name: crowdName(n),
  rank: CROWD_RANKS[n % CROWD_RANKS.length] ?? "Recruit",
  look: { skin: shade(n, 0), hair: shade(n, 1), shirt: shade(n, 2), legs: shade(n, 3) },
}));

const AT_NAMES = [
  "Wickerby",
  "Bramblewit",
  "Quarrystone",
  "Tumbleburr",
  "Cinderfern",
  "Pinewhistle",
  "Oakhollow",
  "Reedmoor",
  "Thornapple",
  "Willowmere",
  "Lichenby",
  "Copperkettle",
] as const;
const atMembers: readonly (Member & { readonly place: string; readonly afk: boolean })[] = atGames.flatMap(
  ({ place, n, afk }, g) =>
    Array.from({ length: n }, (_, k) => {
      const i = g * 12 + k;
      return {
        id: playerId(`7e570000-0000-4000-8000-${String(300 + i).padStart(12, "0")}`),
        name: `${AT_NAMES[k % AT_NAMES.length] ?? "Busy"}${g === 0 ? "" : String(g + 1)}`,
        rank: CROWD_RANKS[i % CROWD_RANKS.length] ?? "Recruit",
        look: { skin: shade(i + 60, 0), hair: shade(i + 60, 1), shirt: shade(i + 60, 2), legs: shade(i + 60, 3) },
        place,
        afk: k < afk,
      };
    }),
);

const WORLD_NAMES = [
  "Ashgrove",
  "Brackenridge",
  "Coldharbour",
  "Dunmere",
  "Elderwick",
  "Foxglove",
  "Gorsefield",
  "Heathcote",
  "Ivybridge",
  "Juniper",
  "Kestrelby",
  "Larchmont",
  "Marrowfield",
  "Nettlecombe",
] as const;
const neighbours: readonly Member[] = Array.from({ length: worldSize }, (_, n) => ({
  id: playerId(`7e570000-0000-4000-8000-${String(500 + n).padStart(12, "0")}`),
  name: `${WORLD_NAMES[n % WORLD_NAMES.length] ?? "Neighbour"}${n < WORLD_NAMES.length ? "" : String(Math.floor(n / WORLD_NAMES.length) + 1)}`,
  rank: CROWD_RANKS[n % CROWD_RANKS.length] ?? "Recruit",
  look: { skin: shade(n + 120, 0), hair: shade(n + 120, 1), shirt: shade(n + 120, 2), legs: shade(n + 120, 3) },
}));

let playingAt: number | undefined;
let ahead = 0;
const clock: TestClock = {
  get now() {
    return playingAt ?? Date.now() + ahead;
  },
  set now(at: number) {
    playingAt = at;
  },
};

const SEEDING = "seeding";
let seeding = true;
const sessionFor = (member: { readonly name: string }) => `as-${member.name.toLowerCase()}`;
let signedOut = false;
const { backend, fetcher } = fakeBackend({
  tester: () =>
    down
      ? new Response("down", { status: 502 })
      : signedOut
        ? Response.json({ error: "unauthorized" }, { status: 401 })
        : Response.json(sessionOf(tester.id, tester.name, guest ? null : tester.rank)),
  [SEEDING]: () =>
    seeding
      ? Response.json(sessionOf(tester.id, tester.name, tester.rank))
      : Response.json({ error: "unauthorized" }, { status: 401 }),
  ...Object.fromEntries(
    [...mates, ...crowd, ...atMembers].map((mate) => [
      sessionFor(mate),
      () => Response.json(sessionOf(mate.id, mate.name, mate.rank)),
    ]),
  ),
  [sessionFor(pebblefoot)]: () => Response.json(sessionOf(pebblefoot.id, pebblefoot.name, null)),
  ...(admin
    ? Object.fromEntries(
        [STAFF, sessionFor(warden)].map((token) => [
          token,
          () => Response.json({ ...sessionOf(warden.id, warden.name, null), website_admin: true }),
        ]),
      )
    : {}),
});

const MODERATOR = "https://moderator.test/judge";
const judging: Fetcher = async (url, init) => {
  if (url !== MODERATOR) return fetcher(url, init);
  const { text } = Schema.decodeUnknownSync(Schema.Struct({ text: Schema.String }))(
    await new Request(url, init).json(),
  );
  const unkind = text.includes("unkind");
  return Response.json({
    unsafe: unkind ? 0.9 : 0.05,
    label: unkind ? "harassment" : "fine",
    confidence: 0.9,
    tokens: 490,
    policy: "play",
  });
};

const mojang = fakeMojang();
for (const [index, member] of [...members, pebblefoot, ...crowd, ...away, ...atMembers, ...neighbours].entries()) {
  const texture = `5e1f${index.toString(16)}a`;
  mojang.profiles.set(member.id, { name: member.name, skin: `http://textures.minecraft.net/texture/${texture}` });
  mojang.textures.set(`https://textures.minecraft.net/texture/${texture}`, skinPng(member.look));
}

// The rollout journey runs two successive copies of the real app against
// one disposable file. Seed it only once. The replacement must read the first writer's saves.
const database = process.env.LEAF_JOURNEY_ROLL ? process.env.LEAF_JOURNEY_DB : undefined;
const resume = database !== undefined && existsSync(database);
const keptLive = database && KeptLive.defaultValue();
const journal = process.env.LEAF_JOURNEY_SERVER_LOG ? journeyLog(process.env.LEAF_JOURNEY_SERVER_LOG) : null;
const leaf = testLeaf(
  clock,
  judging,
  {
    ...(talk ? { moderator: { url: MODERATOR, token: Redacted.make("play") } } : {}),
    publicDir,
    ...(database ? { databasePath: database, playWorkers: 1 } : {}),
    gzipPages: true,
    publicOrigin: origin,
    gameSignInUrl: `${origin}/sign-in?return_to=`,
    gameLeafSpending: spending,
    worldOpen: process.env["WORLD_OPEN"] === "1" || worldAt >= 0,
    worldGrow: process.env["WORLD_GROW"] === "1",
    worldOutposts: process.env["WORLD_OUTPOSTS"] === "1",
  },
  {
    mojang: mojang.service,
    ...(keptLive ? { keptLive } : {}),
    log: journal?.record ?? printLog,
    ...(steady === undefined ? {} : { dice: steadyDice(steady) }),
  },
);
const app = leaf.app();
for (let k = 1; k <= regionsCount; k++) {
  const read = (f: string): Uint8Array => new Uint8Array(readFileSync(join(regionsDir, String(k), f)));
  const files = {
    text: readFileSync(join(regionsDir, String(k), "world.json"), "utf8"),
    ground: read("ground.png"),
    sites: read("sites.png"),
    height: read("height.png"),
  };
  // oxlint-disable-next-line no-await-in-loop -- one region after another, each numbered on from those before
  await leaf.run(WorldRegions.use((r) => r.add(files, clock.now)));
}
backend.api = rewardQueue("tester", tester.id, (path, init) => app.request(path, init)).api;

interface RaidCredit {
  completion_id: number;
  completed_at: string;
  raid_name: string;
  season_rating: number;
  player_uuid: string;
}
interface WarCredit {
  war_submission_id: number;
  completed_at: string;
  territory: string;
  in_claim: boolean;
  war_points: number;
  season_rating: number;
  player_uuid: string;
}
const raids: RaidCredit[] = [];
const wars: WarCredit[] = [];
const awards: unknown[] = [];

const RAID_NAMES = [
  "Nest of the Grootslangs",
  "Orphion's Nexus of Light",
  "The Canyon Colossus",
  "The Nameless Anomaly",
  "The Wartorn Palace",
];
const TERRITORIES = ["Detlas", "Ragni", "Almuj", "Nemract", "Troms", "Cinfras", "Thesead", "Rodoroc", "Llevigar"];

const dayStart = Math.floor((Date.now() - 24 * HOUR) / MINUTE) * MINUTE;
const at = (minutes: number) => new Date(dayStart + minutes * MINUTE).toISOString();

function raid(minutes: number, party: readonly Member[], name: string, rating = 110) {
  const completion = 5000 + raids.length;
  for (const member of party) {
    raids.push({
      completion_id: completion,
      completed_at: at(minutes),
      raid_name: name,
      season_rating: rating,
      player_uuid: member.id,
    });
  }
}

function war(minutes: number, party: readonly Member[], territory: string, inClaim: boolean, points: number) {
  const submission = 9000 + wars.length;
  for (const member of party) {
    wars.push({
      war_submission_id: submission,
      completed_at: at(minutes),
      territory,
      in_claim: inClaim,
      war_points: points,
      season_rating: 30,
      player_uuid: member.id,
    });
  }
}

function award(minutes: number, member: Member, ladder: string, milestone: string, threshold: number) {
  awards.push({
    award_id: `${member.id}:${ladder}:${milestone}`,
    player_uuid: member.id,
    achievement_key: ladder,
    milestone_id: milestone,
    tier: milestone,
    threshold,
    label: milestone.charAt(0).toUpperCase() + milestone.slice(1),
    earned_at: at(minutes),
  });
}

const pick = <A>(list: readonly A[], index: number): A => {
  const value = list[index % list.length];
  if (value === undefined) {
    throw new Error("An empty list");
  }
  return value;
};

const windowsOfTheDay = Array.from({ length: 6 }, (_, k) => (Math.ceil(dayStart / (4 * HOUR)) + k) * 4 * HOUR)
  .filter((opens) => opens + 2 * HOUR < Date.now() - 5 * MINUTE)
  .map((opens) => (opens - dayStart) / MINUTE);
for (let n = 0; n < 12; n++) {
  const opens = pick(windowsOfTheDay, Math.floor(n / 3));
  const party = [tester, pick(mates, n), pick(mates, n + 1), ...(n % 3 === 0 ? [pick(mates, n + 2)] : [])];
  raid(opens + 10 + (n % 3) * 25, party, pick(RAID_NAMES, Math.floor(n / 3)), n % 4 === 0 ? 80 : 110);
  war(
    pick(windowsOfTheDay, n) + 85 + (n % 2) * 12,
    n % 2 === 0 ? [tester, pick(mates, n)] : [tester],
    pick(TERRITORIES, n),
    n % 3 === 0,
    20 + (n % 5) * 9,
  );
}
for (const [index, mate] of mates.entries()) {
  for (let n = 0; n < 4; n++) {
    raid(45 + index * 17 + n * 260, [mate, pick(mates, index + 1)], pick(RAID_NAMES, index + n), 110);
  }
  war(400 + index * 90, [mate], pick(TERRITORIES, index + 3), index % 2 === 0, 35);
  award(300 + index * 200, mate, `raid:${["NOTG", "NOL", "TCC", "TNA"][index] ?? "TNA"}`, "bronze", 25);
}
for (const [n, [ladder, milestone, threshold]] of (
  [
    ["raid:NOTG", "bronze", 25],
    ["raid:NOL", "bronze", 25],
    ["raid:TCC", "bronze", 25],
    ["raid:TNA", "bronze", 25],
    ["raid:WTP", "bronze", 25],
    ["raid:NOTG", "silver", 50],
    ["raid:NOL", "silver", 50],
    ["raid:TCC", "silver", 50],
    ["raid:TNA", "silver", 50],
    ["raid:WTP", "silver", 50],
    ["war:all", "bronze", 25],
    ["war:all", "silver", 50],
  ] as const
).entries()) {
  award(50 + n * 110, tester, ladder, milestone, threshold);
}

const within = (iso: string, from: number, to: number) => {
  const t = Date.parse(iso);
  return t >= from && t < to;
};
backend.credits = (from, to) => ({
  raids: raids.filter((credit) => within(credit.completed_at, from, to)),
  wars: wars.filter((credit) => within(credit.completed_at, from, to)),
});
backend.awards = (from, to) => ({
  awards: awards.filter(
    (each) =>
      typeof each === "object" &&
      each !== null &&
      "earned_at" in each &&
      typeof each.earned_at === "string" &&
      within(each.earned_at, from, to),
  ),
});

const quests = async (): Promise<unknown> =>
  (await app.request("/v1/me/quests", { headers: { Authorization: `Bearer ${SEEDING}` } })).json();

async function reroll(slot: "daily" | "weekly") {
  const board = await quests();
  const quest =
    typeof board === "object" && board !== null && "quests" in board && Array.isArray(board.quests)
      ? board.quests.find(
          (each: unknown) => typeof each === "object" && each !== null && "slot" in each && each.slot === slot,
        )
      : undefined;
  if (typeof quest !== "object" || quest === null || !("id" in quest) || !("reroll_leaf" in quest)) {
    return;
  }
  await app.request(`/v1/me/quests/${String(quest.id)}/reroll`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SEEDING}`, "Content-Type": "application/json" },
    body: JSON.stringify({ leaf: quest.reroll_leaf }),
  });
}

async function playTheDay() {
  clock.now = dayStart - 2 * DAY;
  await leaf.run(Effect.all([runCreditSync("recent"), runAchievementSync("recent")]));
  await reroll("daily");
  const end = Date.now() - MINUTE;
  const steps = Math.floor((end - dayStart) / (10 * MINUTE));
  const rerollAt = new Set([20, 70, 110]);
  for (let step = 0; step <= steps; step++) {
    clock.now = Math.min(dayStart + step * 10 * MINUTE, end);
    // oxlint-disable-next-line no-await-in-loop -- the feeds are read in order, as time passes
    await leaf.run(Effect.all([runCreditSync("recent"), runAchievementSync("recent")]));
    if (rerollAt.has(step) && utcDay(clock.now) < utcDay(end)) {
      // oxlint-disable-next-line no-await-in-loop -- after the feeds, at that moment
      await reroll(step === 70 ? "weekly" : "daily");
    }
  }
  playingAt = undefined;
}

if (!resume) await playTheDay();
const held = (await leaf.account(tester.id)).balance;
// Tester's Leaf as `--leaf` says after the day: spent down to it, or a staff grant up to it (the widest purse).
if (leftLeaf !== undefined && held > leftLeaf) {
  await leaf.post(
    { kind: "spend", playerId: tester.id, amount: leafOf(held - leftLeaf), sink: "shop", idempotencyKey: "tour:spent" },
    clock.now,
  );
}
if (leftLeaf !== undefined && held < leftLeaf) {
  await leaf.post(
    {
      kind: "earn",
      playerId: tester.id,
      amount: leafOf(leftLeaf - held),
      xp: 0,
      source: "staff",
      idempotencyKey: "tour:given",
    },
    clock.now,
  );
}
seeding = false;

async function arrive(member: { readonly name: string }, place: string) {
  await app.request("/v1/game/presence", {
    method: "PUT",
    headers: { Authorization: `Bearer ${sessionFor(member)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ place }),
  });
}

const [birchwood, mossling, fernhollow, quillon] = mates;
if (birchwood && mossling && fernhollow && quillon) {
  clock.now = Date.now() - 3 * HOUR;
  await arrive(fernhollow, "town");
  clock.now = Date.now() - 40 * MINUTE;
  await arrive(quillon, "works");
  playingAt = undefined;
  const here = () => Promise.all([arrive(birchwood, "town"), arrive(mossling, "table"), arrive(pebblefoot, "town")]);
  await here();
  setInterval(() => void here(), 30_000);
}
if (still) playingAt = Date.now() + ahead;

let busyActs = 0;
async function busyAct(member: Member) {
  const headers = { Authorization: `Bearer ${sessionFor(member)}`, "Content-Type": "application/json" };
  await app.request("/v1/game/play/town", { headers });
  busyActs += 1;
  await app.request("/v1/game/play/town", {
    method: "POST",
    headers,
    body: JSON.stringify({ player: member.id, commands: [{ id: `busy-${busyActs}`, do: "stay", on: true }] }),
  });
}
if (atMembers.length > 0) {
  const sayWhere = () => Promise.all(atMembers.map((m) => arrive(m, m.place)));
  await sayWhere();
  const act = () => Promise.all(atMembers.filter((m) => !m.afk).map((m) => busyAct(m)));
  await act();
  setInterval(() => void sayWhere(), 30_000);
  setInterval(() => void act(), 60_000);
}

function justNow(what: "raid" | "war", party: readonly Member[], n: number): Promise<void> {
  const ended = new Date(Date.now() - 40_000).toISOString();
  for (const member of party) {
    if (what === "raid")
      raids.push({
        completion_id: 7000 + n,
        completed_at: ended,
        raid_name: pick(RAID_NAMES, n),
        season_rating: 110,
        player_uuid: member.id,
      });
    else
      wars.push({
        war_submission_id: 9500 + n,
        completed_at: ended,
        territory: pick(TERRITORIES, n),
        in_claim: true,
        war_points: 35,
        season_rating: 30,
        player_uuid: member.id,
      });
  }
  return leaf.run(runCreditSync("recent").pipe(Effect.ignore));
}

function keepBusy() {
  let n = 0;
  setInterval(() => {
    n += 1;
    void justNow("raid", [pick(mates, n), pick(mates, n + 1), ...(n % 2 === 0 ? [pick(mates, n + 2)] : [])], n);
  }, MINUTE);
}
if (busy) {
  keepBusy();
}

function signing(request: Request): Response | undefined {
  const url = new URL(request.url);
  if (url.pathname !== "/sign-in" && url.pathname !== "/sign-out") {
    return undefined;
  }
  const back = url.searchParams.get("return_to") ?? `${origin}/play/town/`;
  if (!back.startsWith(`${origin}/`)) {
    return new Response("return_to must be an address on this server", { status: 400 });
  }
  if (url.pathname === "/sign-out") {
    if (request.headers.get("cookie")?.includes("seq_session=tester") ?? true) signedOut = true;
    return new Response(null, {
      status: 302,
      headers: { Location: back, "Set-Cookie": "seq_session=; Path=/; Max-Age=0" },
    });
  }
  if (discordName && url.searchParams.get("allow_unlinked") === "true") {
    const code = `leafd_${crypto.randomUUID()}`;
    backend.proofs[code] = () =>
      Response.json({
        discord_id: "100000000000000187",
        username: discordName,
        display_name: discordName,
        avatar: null,
        return_to: back,
        sequoia_member: discordMember === "member",
      });
    return new Response(null, { status: 302, headers: { Location: `${back}&leaf_discord=${code}` } });
  }
  const as = url.searchParams.get("as")?.toLowerCase();
  const other = [...mates, pebblefoot, ...crowd, ...(admin ? [warden] : [])].find((m) => m.name.toLowerCase() === as);
  if (as !== undefined && !other) return new Response("There is nobody of that name here", { status: 404 });
  if (!other) signedOut = false;
  const session = other ? sessionFor(other) : "tester";
  return new Response(null, {
    status: 302,
    headers: { Location: back, "Set-Cookie": `seq_session=${session}; Path=/; HttpOnly; SameSite=Lax` },
  });
}

const signingRoute = (path: "/sign-in" | "/sign-out") =>
  HttpRouter.add(
    "GET",
    path,
    Effect.map(HttpServerRequest.HttpServerRequest, (request) =>
      HttpServerResponse.fromWeb(
        signing(new Request(`${origin}${request.url}`, { headers: request.headers })) ??
          new Response(null, { status: 404 }),
      ),
    ),
  );
const asking = (request: HttpServerRequest.HttpServerRequest) => {
  const said = /seq_session=as-([a-z0-9]+)/.exec(request.headers.cookie ?? "")?.[1];
  return [...mates, ...crowd].find((m) => m.name.toLowerCase() === said) ?? tester;
};
const stagingRoute = (
  game: string,
  stage: (
    ops: readonly unknown[],
    who: { readonly id: PlayerId; readonly name: string },
  ) => Effect.Effect<
    unknown,
    unknown,
    | SqlClient.SqlClient
    | Quests
    | Coins
    | WorldClaims
    | Companies
    | WorldRegions
    | PlayerNames
    | Play
    | PlayStore
    | TownOrders
    | Rides
  >,
) =>
  HttpRouter.add(
    "POST",
    `/test/play/${game}`,
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const body: unknown = yield* request.json.pipe(Effect.orElseSucceed(() => null));
      const ops =
        typeof body === "object" && body !== null && "stage" in body && Array.isArray(body.stage) ? body.stage : [];
      const made = yield* Effect.promise(() => leaf.run(stage(ops, asking(request)).pipe(Effect.orDie)));
      return HttpServerResponse.jsonUnsafe({ made: made ?? null });
    }),
  );
const stageThePulls = (ops: readonly unknown[]) =>
  Effect.gen(function* () {
    for (const op of ops) {
      if (typeof op !== "object" || op === null) continue;
      if ("ahead" in op && typeof op.ahead === "number") ahead = op.ahead * DAY;
      if ("leaf" in op && typeof op.leaf === "number" && Number.isInteger(op.leaf) && op.leaf >= 0) {
        const want = op.leaf;
        const key = `tour:leaf:${Date.now()}:${want}`;
        const has = yield* Effect.promise(async () => (await leaf.account(tester.id)).balance);
        if (has > want) {
          const amount = leafOf(has - want);
          yield* Effect.promise(() =>
            leaf.post({ kind: "spend", playerId: tester.id, amount, sink: "shop", idempotencyKey: key }, clock.now),
          );
        } else if (has < want) {
          const amount = leafOf(want - has);
          yield* Effect.promise(() =>
            leaf.post({ kind: "earn", playerId: tester.id, amount, source: "staff", idempotencyKey: key }, clock.now),
          );
        }
      }
    }
    return yield* stagePulls(tester.id, ops, others, clock.now);
  });
let staged = 0;
const stageTheTown = (ops: readonly unknown[]) =>
  Effect.gen(function* () {
    for (const op of ops) {
      if (typeof op !== "object" || op === null) continue;
      const party = "home" in op && op.home === true ? [...away, ...mates.slice(1, 2)] : null;
      if (party) yield* Effect.promise(() => justNow("raid", party, 500 + ++staged));
      if ("war" in op && op.war === true) yield* Effect.promise(() => justNow("war", away, 500 + ++staged));
      const levels = "levels" in op && typeof op.levels === "number" ? op.levels : 0;
      for (let n = 0; n < levels; n++) {
        const reached = Events.use((events) =>
          events.insert(pick(mates, n).id, { type: "level_up", data: { level: 20 + n, leaf: 0 } }, clock.now),
        );
        yield* Effect.promise(() => leaf.run(reached));
      }
    }
    return yield* stageTown(tester.id, ops, others);
  });
const stageTheSittings = (ops: readonly unknown[]) =>
  Effect.gen(function* () {
    for (const op of ops) {
      if (typeof op === "object" && op !== null && "later" in op && typeof op.later === "number" && op.later > 0)
        ahead += op.later;
    }
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql`SELECT max(length(state)) AS largest FROM raid_sittings`.pipe(
      Effect.flatMap(
        Schema.decodeUnknownEffect(Schema.Array(Schema.Struct({ largest: Schema.NullOr(Schema.Number) }))),
      ),
    );
    return { now: clock.now, largest: row?.largest ?? 0 };
  });

const stageTheRaid = (ops: readonly unknown[]) =>
  Effect.gen(function* () {
    yield* stageWoods(
      mates.map((m) => m.id),
      ops,
      clock.now,
    );
    for (const op of ops) {
      const taken = typeof op === "object" && op !== null && "taken" in op ? op.taken : null;
      if (typeof taken !== "object" || taken === null || !("room" in taken) || typeof taken.room !== "number") continue;
      const by = pick(mates, "by" in taken && typeof taken.by === "number" ? taken.by : 0);
      const data = { game: "raid", slot: heldSlot(taken.room), by: { id: by.id, username: by.name } };
      yield* Effect.promise(() =>
        leaf.run(Events.use((events) => events.insert(tester.id, { type: "held_taken", data }, clock.now))),
      );
    }
    return yield* stageRaid(tester.id, ops);
  });
const others = [
  ...mates.map((m) => ({ id: m.id, guest: false })),
  { id: pebblefoot.id, guest: true },
  ...crowd.map((m) => ({ id: m.id, guest: false })),
];
// Neighbours' homes are placed before the server answers, so a page never opens on a country half seeded.
// Each split visit needs the same occupied sites, signs and company neighbours.
// Only Post also needs the neighbours' loading docks and carts.
if (!resume && neighbours.length > 0) {
  const visit = process.env.LEAF_JOURNEY_PART;
  await leaf.run(seedNeighbours(neighbours, visit && visit !== "post" ? ["small", "short"] : undefined));
}
// Restore the settled yard on its own land. Taking the site again would try
// to move the yard. All identities and spending money belong to this rig.
const preview = process.env["LEAF_PREVIEW_YARD"];
if (preview) {
  const state = readFileSync(preview, "utf8");
  const lands = join(preview, "..", "lands");
  const claims = Schema.decodeUnknownSync(
    Schema.Struct({
      home: Schema.NullOr(Schema.Number),
      outposts: Schema.Array(Schema.Number),
    }),
  )(JSON.parse(readFileSync(join(preview, "..", "claims"), "utf8")));
  await leaf.run(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const regions = yield* WorldRegions;
      if (claims.home !== null) {
        if (regions.site(claims.home)?.site.kind !== "home") throw new Error("Missing preview home");
        yield* sql`INSERT INTO world_homes (site, player_id, moved_at) VALUES (${claims.home}, ${tester.id}, ${clock.now})`;
      }
      for (const site of claims.outposts) {
        if (regions.site(site)?.site.kind !== "outpost") throw new Error("Missing preview outpost");
        yield* sql`INSERT INTO world_outposts (site, player_id, taken_at) VALUES (${site}, ${tester.id}, ${clock.now})`;
      }
      for (const file of readdirSync(lands)) {
        const body = readFileSync(join(lands, file), "utf8");
        yield* sql`INSERT OR IGNORE INTO works_lands (id, body, made_at)
          VALUES (${file.slice(0, -4)}, ${body}, ${clock.now})`;
      }
      yield* sql`INSERT INTO play_state (player_id, game, rev, state, updated_at, placed)
        VALUES (${tester.id}, 'works', 1, ${state}, ${clock.now}, 1)`;
      if (process.env["WORLD_OUTPOSTS"] === "1") yield* stageTown(tester.id, [{ coins: 1_000_000 }], others);
    }),
  );
}
const served = await leaf.serve(
  port,
  Layer.mergeAll(
    journal?.requests ?? Layer.empty,
    signingRoute("/sign-in"),
    signingRoute("/sign-out"),
    stagingRoute("raid", stageTheRaid),
    stagingRoute("town", stageTheTown),
    stagingRoute("works", (ops, who) =>
      stageWorks(
        who.id,
        ops,
        others.filter((o) => o.id !== who.id),
      ),
    ),
    stagingRoute("pulls", (ops) => stageThePulls(ops)),
    stagingRoute("critters", (ops, who) => stageCritters(who.id, ops, clock.now)),
    stagingRoute("tally", () => stageTally(tester.id, others, clock.now)),
    stagingRoute("sittings", stageTheSittings),
    stagingRoute("world", (ops, who) => stageWorld(who, ops)),
    stagingRoute("orders", (ops, who) => stageOrders(who.id, ops)),
    stagingRoute("company", (_, who) =>
      Effect.gen(function* () {
        const founder = neighbours[0]?.id;
        if (!founder) return false;
        const companies = yield* Companies;
        const made = yield* companies.change(founder, { action: "found" }, clock.now);
        if ("refused" in made || !made.hq) return false;
        const { id, rev } = made.hq;
        const sql = yield* SqlClient.SqlClient;
        yield* sql`UPDATE works_companies SET building=${JSON.stringify(exampleOffice())} WHERE id=${id}`;
        const invited = yield* companies.change(founder, { action: "invite", id, rev, player: who.id }, clock.now);
        return "hq" in invited && !!invited.hq;
      }),
    ),
  ),
);

/** Each rider on a ride from where the last one left them to a town or a home site, a few seconds' rest between. */
async function ride(riders: readonly Member[]): Promise<void> {
  const world = await leaf.run(Rides.use((r) => Effect.succeed(r.world())));
  if (world === null) return;
  const places = [
    ...world.towns.map((t) => t.node),
    ...world.sites.filter((x) => x.kind === "home").map((x) => x.node),
  ];
  const standing = riders.map(() => chance(places));
  const until = riders.map(() => 0);
  const next = (): void => {
    riders.forEach((member, n) => {
      if (Date.now() < (until[n] ?? 0)) return;
      const from = standing[n] ?? 0;
      const to = chance(places.filter((p) => p !== from));
      const r = go(world, from, to, clock.now / 1000);
      void leaf.run(
        Rides.use((rides) =>
          Effect.succeed(rides.keep(member.id, member.name, { from: r.from, to, ago: 0 }, clock.now)),
        ),
      );
      [standing[n], until[n]] = [to, Date.now() + seconds(world, r) * 1000 + between(1, 4) * 1000];
    });
  };
  next();
  setInterval(next, 1000);
}

let stopping = false;
const stop = (): void => {
  if (stopping) return;
  stopping = true;
  void served.close().finally(() => process.exit(0));
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

async function walk(who: { readonly name: string }, path: readonly (readonly [number, number])[], pause: number) {
  const client = await LiveClient.open(local, { bearer: sessionFor(who), device: "desktop" });
  await client.welcome();
  const speed = 30;
  let leg = 0;
  let [x, y] = path[0] ?? [256, 200];
  let resting = 0;
  setInterval(() => {
    const dt = 1 / CLIENT_HZ;
    const [tx, ty] = path[(leg + 1) % path.length] ?? [x, y];
    if (resting > 0) {
      resting -= dt;
      return;
    }
    const dx = tx - x;
    const dy = ty - y;
    const d = Math.hypot(dx, dy);
    const step = speed * dt;
    const facing = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0;
    if (d <= step) {
      [x, y] = [tx, ty];
      leg = (leg + 1) % path.length;
      resting = pause;
      client.move({ x, y, vx: 0, vy: 0, facing, pose: 0, flags: 0, jump: 0 });
      return;
    }
    x += (dx / d) * step;
    y += (dy / d) * step;
    client.move({ x, y, vx: (dx / d) * speed, vy: (dy / d) * speed, facing, pose: 0, flags: Flag.Moving, jump: 0 });
  }, 1000 / CLIENT_HZ);
}
if (birchwood) {
  await walk(
    birchwood,
    [
      [200, 190],
      [320, 190],
      [320, 250],
      [200, 250],
    ],
    0,
  );
}
await walk(
  pebblefoot,
  [
    [256, 120],
    [150, 220],
    [210, 258],
    [300, 258],
    [380, 230],
  ],
  3,
);

const SPOTS: Readonly<Record<string, readonly [number, number]>> = {
  gate: [256, 112],
  road: [256, 137],
  roadW: [180, 137],
  treasury: [104, 136],
  roadE: [330, 140],
  works: [380, 138],
  board: [206, 168],
  squareN: [256, 182],
  squareNW: [222, 186],
  squareW: [206, 222],
  squareSW: [222, 248],
  squareS: [256, 252],
  squareSE: [292, 246],
  squareE: [306, 222],
  squareNE: [290, 186],
  market: [190, 262],
  stalls: [120, 264],
  pondW: [340, 247],
  pond: [378, 252],
  tree: [352, 218],
  stumpW: [400, 210],
  stumpS: [444, 232],
  south: [252, 280],
  garden: [240, 300],
  gardenW: [200, 318],
  bench: [130, 322],
  logN: [248, 188],
  logSW: [248, 246],
  logSE: [264, 246],
  logE: [300, 214],
};
const WAYS: readonly (readonly [string, string])[] = [
  ["gate", "road"],
  ["road", "roadW"],
  ["roadW", "treasury"],
  ["road", "roadE"],
  ["roadE", "works"],
  ["road", "board"],
  ["road", "squareN"],
  ["squareN", "squareNW"],
  ["squareN", "squareNE"],
  ["squareN", "logN"],
  ["squareNW", "squareW"],
  ["squareW", "squareSW"],
  ["squareSW", "squareS"],
  ["squareS", "logSW"],
  ["squareS", "logSE"],
  ["squareS", "squareSE"],
  ["squareSE", "squareE"],
  ["squareE", "logE"],
  ["squareE", "squareNE"],
  ["squareSW", "market"],
  ["market", "stalls"],
  ["squareSE", "pondW"],
  ["pondW", "pond"],
  ["squareE", "tree"],
  ["tree", "stumpW"],
  ["stumpW", "stumpS"],
  ["squareS", "south"],
  ["south", "garden"],
  ["garden", "gardenW"],
  ["gardenW", "bench"],
];
const LOGS: readonly { readonly x: number; readonly y: number; readonly facing: number; readonly from: string }[] = [
  { x: 248, y: 201, facing: 0, from: "logN" },
  { x: 248, y: 236, facing: 3, from: "logSW" },
  { x: 264, y: 236, facing: 3, from: "logSE" },
  { x: 291, y: 213, facing: 1, from: "logE" },
];
const NEXT = new Map<string, string[]>();
for (const [a, b] of WAYS) {
  NEXT.set(a, [...(NEXT.get(a) ?? []), b]);
  NEXT.set(b, [...(NEXT.get(b) ?? []), a]);
}
function way(from: string, to: string): string[] {
  const back = new Map<string, string>([[from, from]]);
  const queue = [from];
  for (let here = queue.shift(); here !== undefined && here !== to; here = queue.shift()) {
    for (const next of NEXT.get(here) ?? []) {
      if (back.has(next)) continue;
      back.set(next, here);
      queue.push(next);
    }
  }
  const out: string[] = [];
  for (let here = to; here !== from; here = back.get(here) ?? from) out.unshift(here);
  return out;
}
const chance = <A>(list: readonly A[]): A => pick(list, Math.floor(Math.random() * list.length));
const between = (low: number, high: number) => low + Math.random() * (high - low);
const facingOf = (dx: number, dy: number) => (Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0);
const sitting = new Set<number>();
const WANDER = Object.keys(SPOTS).filter((name) => !name.startsWith("log"));

// With --talk, the crowd's first member says hello once and answers every line said by someone else.
const ANSWERS = ["hey! welcome to town", "the grove was kind to me today", "anyone up for the fire later?", "nice hat"];

// A second Works connection at the inn, using exactly the same doors as the visiting player.
async function visitInn(member: Member) {
  const client = await LiveClient.open(local, { bearer: sessionFor(member) });
  await client.welcome();
  await client.join(visitRoom("works", member.id));
  client.onSnapshot = () => {
    client.snapshots.length = 0;
  };
  client.send({ t: "street", seq: 1, input: { kind: "begin" } });
  await client.next("street");
  client.send({ t: "street", seq: 2, input: { kind: "use" } });
  await client.next(
    "street",
    ({ state }) => typeof state === "object" && !!state && "room" in state && state.room === "inn",
  );
  client.send({ t: "street", seq: 3, input: { kind: "tap", x: 1967 * 16, y: 1809 * 16 } });
}

async function wander(member: Member, phone: boolean, talks = false) {
  const client = await LiveClient.open(local, { bearer: sessionFor(member), device: phone ? "phone" : "desktop" });
  await client.welcome();
  client.onSnapshot = () => {
    client.snapshots.length = 0;
  };
  let spot = chance(WANDER);
  let [x, y] = SPOTS[spot] ?? [256, 200];
  let facing = 0;
  let route: string[] = [];
  let going: number | null = null;
  let seat: number | null = null;
  let resting = between(0, 4);
  const speed = between(48, 64);
  const say = (moving: boolean, vx = 0, vy = 0) =>
    client.move({ x, y, vx, vy, facing, pose: seat === null ? 0 : 1, flags: moving ? Flag.Moving : 0, jump: 0 });
  const emote = (sometimes: number) => {
    if (Math.random() >= sometimes) return;
    client.send({ t: "act", kind: "emote", arg: Math.random() < 0.6 ? "wave" : chance(["cheer", "laugh", "heart"]) });
  };
  const letGo = () => {
    for (const log of [going, seat]) if (log !== null) sitting.delete(log);
    going = null;
    seat = null;
  };
  say(false);
  const answers = { c: 0 };
  const answer = (text: string) => client.send({ t: "say", c: ++answers.c, text });
  if (talks) answer("anyone around?");
  const tick = setInterval(() => {
    if (talks)
      for (const m of client.texts)
        if (m.t === "said" && m.line.player !== member.id)
          setTimeout(() => answer(ANSWERS[answers.c % ANSWERS.length] ?? "hi"), 1500);
    client.texts.length = 0;
    client.arrived.length = 0;
    if (client.closed) {
      clearInterval(tick);
      letGo();
      return;
    }
    const dt = 1 / CLIENT_HZ;
    if (resting > 0) {
      resting -= dt;
      if (resting > 0) return;
      if (seat !== null) {
        letGo();
        [x, y] = SPOTS[spot] ?? [x, y];
        say(false);
      }
      const free = LOGS.map((_, i) => i).filter((i) => !sitting.has(i));
      if (free.length > 0 && Math.random() < 0.25) {
        going = chance(free);
        sitting.add(going);
        route = way(spot, LOGS[going]?.from ?? spot);
      } else route = way(spot, chance(WANDER.filter((name) => name !== spot)));
    }
    const next = route[0];
    if (next === undefined) return;
    const [tx, ty] = SPOTS[next] ?? [x, y];
    const dx = tx - x;
    const dy = ty - y;
    const d = Math.hypot(dx, dy);
    const step = speed * dt;
    if (d > 0) facing = facingOf(dx, dy);
    if (d > step) {
      x += (dx / d) * step;
      y += (dy / d) * step;
      say(true, (dx / d) * speed, (dy / d) * speed);
      return;
    }
    [x, y] = [tx, ty];
    spot = next;
    route.shift();
    if (route.length > 0) return;
    const log = going === null ? undefined : LOGS[going];
    if (log) {
      seat = going;
      going = null;
      [x, y] = [log.x, log.y];
      facing = log.facing;
      resting = between(10, 25);
      say(false);
      emote(0.5);
      return;
    }
    resting = between(2, 7);
    facing = chance([0, 0, 1, 2]);
    say(false);
    emote(0.3);
  }, 1000 / CLIENT_HZ);
}
if (talk) {
  // Through the served Leaf, whose tuning is the one its rooms read.
  const opened = await fetch(`http://127.0.0.1:${port}/v1/game/admin/tuning/talk`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${STAFF}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...TALK_DEFAULT, open: true }),
  });
  console.log(`Talk is open (${opened.status}): a line with "unkind" in it is held.`);
}
await Promise.all(
  crowd.map((member, n) => (flags.includes("--inn") ? visitInn(member) : wander(member, n % 3 === 0, talk && n === 0))),
);
if (ridersSize > 0) await ride(crowd.slice(0, ridersSize));

const state = `${guest ? " (Tester is a guest)" : down ? " (the backend is down)" : ""}${spending ? " (Leaf's spending is on)" : ""}`;
console.log(
  `Leaf is playing at ${origin}/play/town/${state}${crowd.length > 0 ? `, with a crowd of ${crowd.length}` : ""}${neighbours.length > 0 ? `, the world open with ${neighbours.length} neighbours` : ""}${atMembers.length > 0 ? `, with ${atGames.map((g) => `${g.n} at ${g.place} (${g.afk} away)`).join(", ")}` : ""}`,
);
console.log(
  `Sign in: ${origin}/sign-in?return_to=${encodeURIComponent(`${origin}/play/town/`)}, or send the cookie seq_session=tester`,
);
if (admin) {
  console.log(`Who played: curl -H 'Authorization: Bearer ${STAFF}' ${origin}/v1/game/admin/activity`);
}
