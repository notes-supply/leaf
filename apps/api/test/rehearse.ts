/**
 * A dress rehearsal of the country's opening day on a folder of real yards (read, never copied; each
 * named by its file's name, 8 characters of its owner's id; only counts are said):
 *
 * 1. a Leaf as production is the hour before: the country shut, each yard kept as Leaf keeps it, and
 *    a twin of each kept beside it (a second player holding the same yard, who never takes a home);
 * 2. the country opened on the plan in `--plans` (`COUNTRY_PLAN_BAKED` as production has it, the
 *    country made ahead from the start);
 * 3. the first minutes: each member opens the Works (their letter, if they were away), puts it away
 *    (as the page does, `collect`; the twin too), is offered a home and takes the first of the
 *    suggestions drawn for them (`--suggest`); every `--none`th takes none. Half come,
 *    Leaf restarts, the rest come;
 * 4. an hour on by Leaf's clock: each yard against its twin, as Leaf runs both (`memberLine`), and
 *    their Coins; any difference but by design is a finding;
 * 5. the country shut again (what the members with homes see and keep), and opened again; and each
 *    member's page from before their take pressing build and remove on the tiles it drew, naming what
 *    it read (`on`), and again naming nothing, as a page from before pages named it: none of it may
 *    be done, and each yard is held against its twin again. Of every moved yard, the tiles where a
 *    belt the old page could build would have been built on other ground, had Leaf done it.
 *
 *     bun apps/api/test/rehearse.ts <yards folder> --plans <folder> --db <file> [--none 7]
 *       [--suggest drawn|today] [--until arrival]
 *
 * A member takes the first of the suggestions drawn for them (`--suggest drawn`, the page's), or, as
 * before suggestions were drawn, the first free site (`today`); `--until arrival` stops after step 3.
 */
import { mix, playerId } from "@sequoia-leaf/core";
import { drawnOf, NEAREST, NEAREST_FROM, seedOf } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import {
  type Difference,
  fieldsApart,
  forgetting,
  landsBeside,
  yardsIn,
  yardText,
} from "@sequoia-leaf/factory/review/exact.ts";
import { memberLine } from "@sequoia-leaf/factory/review/keeps.ts";

import { threadPlanner } from "../src/country/plan.ts";
import { fakeBackend, type LogLine, sessionOf, testLeaf } from "./support.ts";

const [folder = "", ...flags] = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const at = flags.indexOf(`--${name}`);
  return at >= 0 ? (flags[at + 1] ?? fallback) : fallback;
};
const [plans, db] = [flag("plans", ""), flag("db", "")];
if (folder === "" || plans === "" || db === "") {
  console.error(
    "bun apps/api/test/rehearse.ts <yards folder> --plans <folder> --db <file> [--none 7] [--suggest drawn|today] [--until arrival]",
  );
  process.exit(2);
}
const NONE_EVERY = Number(flag("none", "7"));
// Which home a member presses: the first of the suggestions drawn for them (`drawn`, the page's), or the
// first free site, as every member was shown before suggestions were drawn (`today`).
const SUGGEST = flag("suggest", "drawn");
const began = performance.now();
const s = (): string => `${((performance.now() - began) / 1000).toFixed(1)} s`;
const say = (line: string): void => console.log(`${s()}  ${line}`);

const yards = yardsIn(folder).flatMap(({ yard, file }) => {
  const text = forgetting(yardText(file));
  const read = F.decode(text, landsBeside(file));
  return read === null ? [] : [{ yard: yard.slice(0, 8), text, at: read.at }];
});
const N = yards.length;
// Player k is the member of yard k; player N + k its twin, who never takes a home.
const players = Array.from({ length: 2 * N }, (_, k) =>
  playerId(`00000000-0000-4000-8000-${(k + 1).toString(16).padStart(12, "0")}`),
);
const sessions = Object.fromEntries(
  players.map((p, k) => [
    `y${k}-token`,
    () => Response.json({ ...sessionOf(p, `Yard${k}`), expires_at: "2099-01-01T00:00:00Z" }),
  ]),
);
// Leaf's clock: an hour after the latest yard was last kept, as on the morning of the day.
const clock = { now: Math.max(...yards.map((y) => y.at)) + 3_600_000 };
const logged: LogLine[] = [];
const fetcher = fakeBackend(sessions).fetcher;

/** A Leaf on the one database: the country open or shut, as production starts it. */
function leafOf(open: boolean) {
  const leaf = testLeaf(
    clock,
    fetcher,
    { countryOpen: open, plansDirectory: plans, databasePath: db, countryPlanBaked: true },
    { planner: threadPlanner, warm: true, logged, logLevel: "Info" },
  );
  return { leaf, app: leaf.app() };
}
let current = leafOf(false);
const call = (k: number, method: string, path: string, body?: unknown) =>
  current.app.request(path, {
    method,
    headers: { Authorization: `Bearer y${k}-token`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const json = async (res: Response): Promise<Record<string, unknown>> => {
  const v: unknown = await res.json().catch(() => null);
  return typeof v === "object" && v !== null && !Array.isArray(v) ? { ...v } : {};
};
/** Asked as a page asks: again after each `202`, for at most two minutes. */
async function settled(k: number, method: string, path: string, body?: unknown): Promise<Response> {
  const by = performance.now() + 120_000;
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- a page asks again only once told to
    const res = await call(k, method, path, body);
    if (res.status !== 202 || performance.now() > by) return res;
    // oxlint-disable-next-line no-await-in-loop -- as it is told
    await Bun.sleep(Number(res.headers.get("retry-after") ?? "2") * 1000);
  }
}

/** The yard a page is given (`GET /v1/game/play/works`), read on the land records Leaf keeps: the yard, the clock, and whether it carries a letter. */
async function opened(k: number) {
  const body = await json(await settled(k, "GET", "/v1/game/play/works"));
  const view = F.readView(body["state"]);
  if (!view) return null;
  const ids = F.landsNamed(view.yard);
  const lands = new Map<string, F.Land>();
  for (const id of ids) {
    // oxlint-disable-next-line no-await-in-loop -- a yard names few records
    const [row] = await current.leaf.query<{ body: string }>(
      (sql) => sql`SELECT body FROM works_lands WHERE id = ${id}`,
    );
    const land = row === undefined ? null : F.landFromRecord(row.body, id);
    if (land) lands.set(id, land);
  }
  const yard = F.FACTORY.decode(view.yard, lands);
  const away: unknown = Reflect.get(Object(JSON.parse(view.yard)), "away");
  return yard === null
    ? null
    : { yard, clock: view.clock, away: away !== undefined && away !== null, rev: Number(body["rev"]), on: body["on"] };
}
/** A batch from member `k`'s page, naming what it plays on (`on`), or nothing, as a page from before pages named it. */
const batch = (k: number, commands: unknown[], on?: unknown) =>
  call(k, "POST", "/v1/game/play/works", { player: players[k], commands, ...(on === undefined ? {} : { on }) });
const balance = async (k: number): Promise<number> => {
  const player = players[k];
  if (player === undefined) throw new Error(`no player ${k}`);
  return (await current.leaf.account(player)).balance;
};

const findings: string[] = [];
const BY_DESIGN = new Set(["v", "seen"]);

// ---- 1. the hour before: the country shut ----
for (const [k, y] of yards.entries())
  for (const p of [k, N + k])
    // oxlint-disable-next-line no-await-in-loop -- each kept as Leaf keeps it
    await current.leaf.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${players[p]}, 'works', 1, ${y.text}, ${y.at})`,
    );
const hello = await json(await call(0, "GET", "/v1/game/hello"));
const shutHomes = await call(0, "GET", "/v1/game/country/towns/0/homes");
say(
  `1. shut: ${N} yards and their twins kept; hello says the country is ${hello["country"] === true ? "OPEN" : "shut"}; homes ${shutHomes.status}`,
);
if (hello["country"] === true || shutHomes.status !== 404) findings.push("the country answered while shut");

// ---- 2. opened: a deploy with COUNTRY_OPEN ----
await current.leaf.dispose();
const startedAt = performance.now();
current = leafOf(true);
const helloOpen = await json(await call(0, "GET", "/v1/game/hello"));
say(
  `2. opened: Leaf answered in ${Math.round(performance.now() - startedAt)} ms; country ${helloOpen["country"] === true ? "open" : "SHUT"}`,
);
const warmed = async (town: number) => {
  while (!logged.some((l) => l.message === "country_warm" && Reflect.get(Object(l.annotations), "town") === town))
    // oxlint-disable-next-line no-await-in-loop -- until the making ahead says so
    await Bun.sleep(1000);
};
await warmed(0);
say("2. the capital made ahead (its natural lands and its map)");

// ---- 3. the first minutes ----
const took = new Map<number, number>();
const letters = { first: 0, again: 0 };
const refusals = new Map<string, number>();
// Members who meant to take a home and were refused it at every one of their presses (`PRESSES`).
const outOfPresses = { n: 0 };
/** How many times a member presses before giving up for now. */
const PRESSES = 8;
const before = new Map<number, number>();
// What each member's page played on as it opened, before any take (`on`): their page from before it.
const readBefore = new Map<number, unknown>();
async function firstMinutes(k: number): Promise<void> {
  const [mine, twin] = [await opened(k), await opened(N + k)];
  if (mine === null || twin === null) return void findings.push(`${yards[k]?.yard}: the yard did not open`);
  readBefore.set(k, mine.on);
  if (mine.away) letters.first++;
  before.set(k, await balance(k));
  // The letter put away, as the page does (collect): the twin too, at the same tick.
  for (const [p, v] of [
    [k, mine],
    [N + k, twin],
  ] as const)
    // oxlint-disable-next-line no-await-in-loop -- one then the other
    await batch(p, [{ id: `c-${p}`, do: "collect", tick: v.clock }]);
  if (k % NONE_EVERY === NONE_EVERY - 1) return;
  for (let tries = 0; tries < PRESSES; tries++) {
    // oxlint-disable-next-line no-await-in-loop -- one choice after another, as somebody takes one first
    const choices = await json(await settled(k, "GET", "/v1/game/country/towns/0/homes"));
    const sites = (Array.isArray(choices["sites"]) ? choices["sites"] : []).map((c: unknown): Record<string, unknown> =>
      Object(c),
    );
    const second = sites.find((c) => c["kind"] === "second" && c["free"] === true);
    // The free sites in the plan's order: the page orders them by road to the square, which Leaf does not answer.
    const homes = sites.filter((c) => c["kind"] === "home" && c["free"] === true && c["holds"] === true);
    const nearest = homes.slice(0, NEAREST_FROM);
    const drawn = drawnOf(nearest, NEAREST, mix(seedOf(players[k] ?? ""), 0));
    const pick = second ?? (SUGGEST === "today" ? nearest[0] : drawn[0]);
    if (pick === undefined) return void findings.push(`${yards[k]?.yard}: no site offered`);
    // oxlint-disable-next-line no-await-in-loop -- the take, as the page makes it
    const res = await settled(k, "POST", "/v1/game/country/homes", { site: pick["site"] });
    // oxlint-disable-next-line no-await-in-loop -- its answer
    const body = await json(res);
    if (res.status === 200) return void took.set(k, Number(pick["site"]));
    const code = String(body["code"]);
    refusals.set(code, (refusals.get(code) ?? 0) + 1);
    if (code !== "site_taken") return void findings.push(`${yards[k]?.yard}: take refused ${res.status} ${code}`);
  }
  outOfPresses.n++;
}
const half = Math.ceil(N / 2);
await Promise.all(yards.slice(0, half).map((_, k) => firstMinutes(k)));
say(`3. first half: ${took.size} homes taken of ${half}`);
// A restart in the middle of it.
await current.leaf.dispose();
const restarted = performance.now();
current = leafOf(true);
await call(0, "GET", "/v1/game/hello");
say(`3. restarted: Leaf answered in ${Math.round(performance.now() - restarted)} ms`);
await Promise.all(yards.slice(half).map((_, j) => firstMinutes(half + j)));
for (const k of took.keys()) {
  // oxlint-disable-next-line no-await-in-loop -- each opened again after the take
  const again = await opened(k);
  if (again?.away === true) letters.again++;
}
const claims = await current.leaf.query<{ n: number }>((sql) => sql`SELECT count(*) AS n FROM world_claims`);
say(
  `3. ${took.size} homes taken, ${N - took.size} took none; claims kept ${claims[0]?.n}; letters: ${letters.first} at the first opening, ${letters.again} again after a take; refusals ${JSON.stringify(Object.fromEntries(refusals))}; ${outOfPresses.n} with none after ${PRESSES} presses`,
);
if (Number(claims[0]?.n) !== took.size) findings.push(`claims ${claims[0]?.n} against ${took.size} homes taken`);
// `--until arrival`: the first minutes only, for how members' takes meet (`--suggest`).
if (flag("until", "") === "arrival") {
  await current.leaf.dispose();
  process.exit(0);
}

// ---- 4. an hour on: each yard against its twin ----
async function againstTwins(step: string): Promise<number> {
  let apart = 0;
  for (const [k, y] of yards.entries()) {
    // oxlint-disable-next-line no-await-in-loop -- one yard at a time
    const [mine, twin] = [await opened(k), await opened(N + k)];
    if (mine === null || twin === null) {
      findings.push(`${step} ${y.yard}: did not open`);
      continue;
    }
    const ds: Difference[] = fieldsApart(memberLine(y.yard, twin.yard), memberLine(y.yard, mine.yard)).filter(
      (d) => !BY_DESIGN.has(d.field),
    );
    // oxlint-disable-next-line no-await-in-loop -- their Coins
    const [a, b] = [await balance(N + k), await balance(k)];
    if (a !== b) ds.push({ yard: y.yard, field: "Coins", a: String(a), b: String(b) });
    for (const d of ds)
      findings.push(`${step} ${y.yard}: ${d.field} differs (${took.has(k) ? "took a home" : "took none"})`);
    if (ds.length > 0) apart++;
  }
  return apart;
}
clock.now += 3_600_000;
say(`4. an hour on: ${await againstTwins("hour")} of ${N} yards apart from their twins beyond v and seen`);

// ---- 5. the country shut again, and opened again ----
await current.leaf.dispose();
current = leafOf(false);
const shutAgain = await json(await call(0, "GET", "/v1/game/hello"));
let readable = 0;
for (const k of took.keys()) {
  // oxlint-disable-next-line no-await-in-loop -- each member with a home
  if ((await opened(k)) !== null) readable++;
}
say(
  `5. shut again: country ${shutAgain["country"] === true ? "OPEN" : "shut"}; ${readable} of ${took.size} members with homes open their yard`,
);
if (readable !== took.size) findings.push(`shut again: ${took.size - readable} homes did not open`);
say(`5. shut again, each against its twin: ${await againstTwins("shut")} apart`);
await current.leaf.dispose();
current = leafOf(true);
const reopened = await current.leaf.query<{ n: number }>((sql) => sql`SELECT count(*) AS n FROM world_claims`);
const [k0] = [...took.keys()];
const home0 = k0 === undefined ? {} : await json(await settled(k0, "GET", "/v1/game/country/towns/0/homes"));
say(
  `5. opened again: claims ${reopened[0]?.n}; a member's home said ${home0["home"] === took.get(k0 ?? -1) ? "as taken" : "WRONG"}`,
);

// ---- 5. pages from before the take, pressing build and remove on the tiles they drew ----
/** Of a moved yard, the tiles where a belt a page drawn on the guild land (its twin's) could build is built on the moved yard too. */
function strayTiles(mine: F.Yard, twin: F.Yard): number {
  let n = 0;
  for (let z = 0; z < twin.land.h; z++)
    for (let x = 0; x < twin.land.w; x++) {
      const there = x < mine.land.w && z < mine.land.h;
      if (there && F.refusal(twin, F.BELT, x, z, 1e12) === null && F.refusal(mine, F.BELT, x, z, 1e12) === null) n++;
    }
  return n;
}
/** The first tile of `y`'s that `ok` says of, by its index. */
function firstTile(y: F.Yard, ok: (i: number, x: number, z: number) => boolean): { x: number; y: number } | null {
  for (let i = 0; i < y.kind.length; i++) {
    const [x, z] = [i % y.land.w, Math.floor(i / y.land.w)];
    if (ok(i, x, z)) return { x, y: z };
  }
  return null;
}
/** What an old page presses on a moved yard: a belt where Leaf would build one, and a piece taken up where one stands. */
function oldPresses(mine: F.Yard, tick: number): Record<string, unknown>[] {
  const build = firstTile(mine, (_, x, z) => F.refusal(mine, F.BELT, x, z, 1e12) === null);
  const piece = firstTile(mine, (i) => (mine.kind[i] ?? F.NONE) !== F.NONE && F.FIXED[mine.kind[i] ?? F.NONE] !== 1);
  return [
    ...(build === null ? [] : [{ do: "build", kind: "belt", ...build, dir: 0, tick }]),
    ...(piece === null ? [] : [{ do: "remove", ...piece, tick }]),
  ];
}
/** Commands as a page sends them, each with an id of its own: `prefix` and its place. */
const withIds = (presses: readonly Record<string, unknown>[], prefix: string): Record<string, unknown>[] =>
  presses.map((p, j) => Object.assign({}, p, { id: `${prefix}-${j}` }));
/**
 * Member `k`'s page from before their take presses: naming what it read then (`on`), and as a page
 * from before pages named it, naming nothing. Whether Leaf refused the first as moved, and answered
 * the second as a read: none of either done.
 */
async function pressOld(k: number, presses: readonly Record<string, unknown>[]) {
  const named = await batch(k, withIds(presses, `old-${k}`), readBefore.get(k));
  const namedBody = await json(named);
  const unnamed = await json(await batch(k, withIds(presses, `older-${k}`)));
  const results = unnamed["results"];
  return {
    moved: named.status === 409 && namedBody["code"] === "moved",
    asRead: Array.isArray(results) && results.length === 0,
  };
}
const pressed = { yards: 0, moved: 0, asRead: 0, done: 0 };
const strays: number[] = [];
for (const k of took.keys()) {
  // oxlint-disable-next-line no-await-in-loop -- one yard at a time
  const [mine, twin] = [await opened(k), await opened(N + k)];
  // A yard the check could not look at is a finding: "0 findings" says every moved yard was looked at.
  if (mine === null || twin === null) {
    findings.push(`old pages ${yards[k]?.yard}: not checked, the yard did not open`);
    continue;
  }
  strays.push(strayTiles(mine.yard, twin.yard));
  const presses = oldPresses(mine.yard, mine.clock);
  if (presses.length === 0) {
    findings.push(`old pages ${yards[k]?.yard}: not checked, nothing to press`);
    continue;
  }
  pressed.yards++;
  // oxlint-disable-next-line no-await-in-loop -- one yard at a time
  const got = await pressOld(k, presses);
  if (got.moved) pressed.moved++;
  else pressed.done++;
  if (got.asRead) pressed.asRead++;
  else pressed.done++;
}
say(
  `5. old pages press build and remove on ${pressed.yards} moved yards: ${pressed.moved} refused as moved, ${pressed.asRead} from before pages named it answered as a read, ${pressed.done} done`,
);
if (pressed.done > 0) findings.push(`${pressed.done} old pages' batches were done on a moved yard`);
say(`5. after them, each against its twin: ${await againstTwins("old pages")} apart`);
const astray = strays.filter((n) => n > 0);
say(
  `5. of ${strays.length} moved yards, ${astray.length} where an old page's belt would have been built on other ground had Leaf done it: ${astray.reduce((a, b) => a + b, 0)} tiles, at most ${Math.max(0, ...astray)} in one`,
);

console.log(`\n${findings.length} findings`);
for (const f of findings) console.log(`  ${f}`);
await current.leaf.dispose();
process.exit(0);
