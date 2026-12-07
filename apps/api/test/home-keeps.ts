/**
 * Proof that a member loses nothing by taking a home (`docs/COUNTRY.md` 6 and 8): every yard in a
 * folder named on the command line (read, never copied, and named by its file's name, 8 characters of
 * its owner's id) is kept as a player's, as Leaf keeps it today, and takes a home through Leaf's own
 * calls (`GET /v1/game/country/towns/0/homes`, `POST /v1/game/country/homes`) on the real country, the
 * plan worked out on Leaf's own threads as production's is. Then:
 *
 * - took: the yard as Leaf kept it on its site against the same yard left where it was, as its member
 *   has it (`memberLine`: every field of the kept record, its tiles as offsets from the yard plot's
 *   corner), the member's Coins, and both run an hour on (`hourLine`: what each makes);
 * - moved: moved through the same call to another site that holds it, against the yard it took, and
 *   its hour against the yard left where it was;
 * - second: the same yard, kept as a second player's, takes one of the capital's second-kind sites,
 *   against the yard left where it was. Leaf offers those only where fewer than `SECONDS_UNDER` free
 *   home sites hold a yard, as on a country nearly full, so every home site is first claimed by
 *   somebody standing in (claims written straight to the database: only the setting, never the
 *   take), and each yard's claim on its second-kind site is let go after it, for the next.
 *
 * Leaf's clock stands at each yard's own moment (its `at`), so nothing runs between the keeping and
 * the take. Prints a line for each yard and each difference (field, the yard left where it was | the
 * yard on its site). A field that differs by design (`BY_DESIGN`) is said with why, apart; exits 1 on
 * any other difference or a refusal.
 *
 *     bun apps/api/test/home-keeps.ts <yards folder> [--plans <folder the plan's parts are kept in>] [--natural] [--homes]
 *
 * `--natural` makes the capital's natural lands before any take, as Leaf makes them ahead from its
 * start, so a take within the first ring is given its site's natural land; `--homes` stops after the
 * homes taken and moved.
 */
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import {
  type Difference,
  fieldsApart,
  forgetting,
  inWords,
  landsBeside,
  yardsIn,
  yardText,
} from "@sequoia-leaf/factory/review/exact.ts";
import { hourLine, memberLine } from "@sequoia-leaf/factory/review/keeps.ts";

import { threadPlanner } from "../src/country/plan.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const [folder = "", ...flags] = process.argv.slice(2);
if (folder === "" || folder.startsWith("--")) {
  console.error("bun apps/api/test/home-keeps.ts <yards folder> [--plans <folder>]");
  process.exit(2);
}
const at = flags.indexOf("--plans");
const plans = at >= 0 ? (flags[at + 1] ?? "") : join(process.env["TMPDIR"] ?? tmpdir(), "home-keeps-plans");
mkdirSync(plans, { recursive: true });

/** The yards that read, each with its text as Leaf would read it (its Undo let go, as a deploy does) and its moment. */
const yards = yardsIn(folder).flatMap(({ yard, file }) => {
  const text = forgetting(yardText(file));
  const read = F.decode(text, landsBeside(file));
  return read === null ? [] : [{ yard, text, at: read.at }];
});
/** A player for each yard, and a second for each, for its second-kind site: one with no home takes it at once. */
const players = [...yards, ...yards].map((_, k) =>
  playerId(`00000000-0000-4000-8000-${(k + 1).toString(16).padStart(12, "0")}`),
);
const sessions = Object.fromEntries(
  players.map((p, k) => [
    `y${k}-token`,
    () => Response.json({ ...sessionOf(p, `Yard${k}`), expires_at: "2099-01-01T00:00:00Z" }),
  ]),
);
const clock = { now: yards[0]?.at ?? 0 };
const leaf = testLeaf(
  clock,
  fakeBackend(sessions).fetcher,
  { countryOpen: true, plansDirectory: plans },
  { planner: threadPlanner },
);
const app = leaf.app();

const call = (k: number, method: string, path: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { Authorization: `Bearer y${k}-token`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
/** A call answered once what it waits for is worked out: asked again while `202`, for at most ten minutes (the plan's first parts). */
async function settled(k: number, method: string, path: string, body?: unknown, by = performance.now() + 600_000) {
  const res = await call(k, method, path, body);
  if (res.status !== 202 || performance.now() > by) return res;
  await Bun.sleep(250);
  return settled(k, method, path, body, by);
}
const json = async (res: Response): Promise<Record<string, unknown>> => {
  const v: unknown = await res.json();
  return typeof v === "object" && v !== null && !Array.isArray(v) ? Object.fromEntries(Object.entries(v)) : {};
};

/** The player's yard as Leaf keeps it, read on the land record it names. */
async function keptYard(player: string): Promise<F.Yard | null> {
  const [row] = await leaf.query<{ state: string }>(
    (sql) => sql`SELECT state FROM play_state WHERE player_id = ${player}`,
  );
  const text = row?.state ?? "";
  const records = await Promise.all(
    F.landsNamed(text).map(async (id) => {
      const [land] = await leaf.query<{ body: string }>((sql) => sql`SELECT body FROM works_lands WHERE id = ${id}`);
      return land === undefined ? null : F.landFromRecord(land.body, id);
    }),
  );
  return F.decode(text, new Map(records.flatMap((land) => (land === null ? [] : [[land.id ?? "", land] as const]))));
}

/** The sites Leaf offers the player's yard, in its order: free, holding it, not theirs, of a kind. */
async function offers(k: number, kind: "home" | "second"): Promise<number[]> {
  const choices = await json(await settled(k, "GET", "/v1/game/country/towns/0/homes"));
  const sites = Array.isArray(choices["sites"]) ? choices["sites"] : [];
  return sites.flatMap((c) => {
    if (typeof c !== "object" || c === null) return [];
    const choice = Object.fromEntries(Object.entries(c));
    const fits = choice["kind"] === kind && choice["free"] === true && choice["holds"] === true;
    return fits && choice["yours"] !== true && typeof choice["site"] === "number" ? [choice["site"]] : [];
  });
}
/** The first site Leaf offers the player's yard, of a kind (`offers`); none where there is none. */
const offered = async (k: number, kind: "home" | "second"): Promise<number | null> =>
  (await offers(k, kind))[0] ?? null;

/** The player of a number among `players`. */
function playerOf(k: number): PlayerId {
  const p = players[k];
  if (p === undefined) throw new Error(`no player ${k}`);
  return p;
}

/** Takes the site for the player, or moves their home there; the yard as Leaf then keeps it, or why not. */
async function takes(k: number, site: number): Promise<F.Yard | string> {
  const res = await settled(k, "POST", "/v1/game/country/homes", { site });
  if (res.status !== 200) return `${res.status} ${JSON.stringify(await json(res))}`;
  return (await keptYard(playerOf(k))) ?? "kept as a yard that does not read";
}

/** Takes the first of these sites Leaf will make the land of, each tried in turn, a refusal noted by site (`refusedSites`); or the last refusal. */
async function firstTaken(k: number, sites: readonly number[]): Promise<{ site: number; yard: F.Yard } | string> {
  const [site, ...rest] = sites;
  if (site === undefined) return "no second-kind site holds it";
  const there = await takes(k, site);
  if (typeof there !== "string") return { site, yard: there };
  if (!refusedSites.has(site)) refusedSites.set(site, there);
  return rest.length === 0 ? there : firstTaken(k, rest);
}

/** Runs `step` for each yard in turn, one after another: they share Leaf's clock and its claims. */
async function eachYard(step: (k: number) => Promise<void>, k = 0): Promise<void> {
  if (k >= yards.length) return;
  await step(k);
  return eachYard(step, k + 1);
}

/**
 * Fields of a kept yard that differ by design between the yard on the guild land and the same yard on
 * a land of its own, and why. A yard's land id is taken out of every line already (`memberLine`).
 */
const BY_DESIGN: Readonly<Record<string, string>> = {
  v: "the version it is kept at: the rules keep each yard at the first version that holds all it has, and a yard on a land of its own is kept at 20 or later (`codec.ts`)",
  seen: "where its owner last saw it: taking or moving a home is its owner there, so the yard is seen as it is placed (`placeOn`), and the minutes spent choosing are never a time away",
};

const found: Difference[] = [];
/** Second-kind sites a take was refused on, and how: not the member's loss, but said. */
const refusedSites = new Map<number, string>();
const kinds = new Map<string, number>();
const designed = new Map<string, number>();
/** Notes each difference, by yard, step and field, those by design apart; says how many are not. */
function note(step: string, ds: readonly Difference[]): number {
  let faults = 0;
  for (const d of ds) {
    const field = `${step} ${d.field}`;
    if (d.field in BY_DESIGN) {
      designed.set(d.field, (designed.get(d.field) ?? 0) + 1);
      continue;
    }
    faults++;
    found.push({ ...d, field });
    kinds.set(field, (kinds.get(field) ?? 0) + 1);
  }
  return faults;
}

/** Keeps a yard's text as the player's, at its moment. */
const keep = (player: string, text: string, moment: number) =>
  leaf.query(
    (sql) =>
      sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${player}, 'works', 1, ${text}, ${moment})`,
  );

/** A yard's text read again, as it is today. */
function readOf(yard: string, text: string): () => F.Yard {
  return () => {
    const y = F.decode(text, new Map());
    if (y === null) throw new Error(`${yard} does not read`);
    return y;
  };
}

/** A yard takes a home, and moves it, as its member: each against the yard left where it was. */
async function tookAndMoved(k: number): Promise<void> {
  const { yard, text, at: moment } = yards[k] ?? { yard: "", text: "", at: 0 };
  const player = playerOf(k);
  clock.now = moment;
  await keep(player, text, moment);
  const read = readOf(yard, text);
  const coins = (await leaf.account(player)).balance;
  const left = memberLine(yard, read());
  const leftHour = hourLine(yard, read());
  const said: string[] = [
    `${yard} ring ${Math.max(1, ...F.reachedPlots(read()).map((id) => F.LAND.plots.find((p) => p.id === id)?.ring ?? 1))}`,
  ];

  const home = await offered(k, "home");
  const took = home === null ? "no home site holds it" : await takes(k, home);
  if (typeof took === "string") {
    found.push({ yard, field: "took (refused)", a: "", b: took });
    console.log(`${said.join(", ")}: took refused: ${took}`);
    return;
  }
  const coinsAfter = (await leaf.account(player)).balance;
  const n =
    note("took", fieldsApart(left, memberLine(yard, took))) +
    note("took Coins", coins === coinsAfter ? [] : [{ yard, field: "", a: String(coins), b: String(coinsAfter) }]);
  const tookText = F.encode(took);
  const again = (): F.Yard => {
    const y = F.decode(tookText, new Map([[took.land.id ?? "", took.land]]));
    if (y === null) throw new Error(`${yard} on its site does not read`);
    return y;
  };
  const h = note("took hour", fieldsApart(leftHour, hourLine(yard, again())));
  said.push(`took ${home}: ${n} differences, hour ${h}`);

  const other = await offered(k, "home");
  const moved = other === null ? "no other home site holds it" : await takes(k, other);
  if (typeof moved === "string") said.push(`moved refused: ${moved}`);
  else {
    const m = note("moved", fieldsApart(memberLine(yard, again()), memberLine(yard, moved)));
    const mh = note("moved hour", fieldsApart(leftHour, hourLine(yard, moved)));
    said.push(`moved ${other}: ${m} differences, hour ${mh}`);
  }
  console.log(said.join(", "));
}

/**
 * The same yard, a second player's, takes a second-kind site, against the yard left where it was:
 * each Leaf offers tried in turn until one is taken (`firstTaken`), and its claim let go after, for
 * the next yard.
 */
async function second(k: number): Promise<void> {
  const { yard, text, at: moment } = yards[k] ?? { yard: "", text: "", at: 0 };
  const k2 = yards.length + k;
  const player = playerOf(k2);
  clock.now = moment;
  await keep(player, text, moment);
  const read = readOf(yard, text);
  const taken = await firstTaken(k2, await offers(k2, "second"));
  if (typeof taken === "string") {
    found.push({ yard, field: "second (refused)", a: "", b: taken });
    console.log(`${yard} second: none taken: ${taken}`);
    return;
  }
  const s = note("second", fieldsApart(memberLine(yard, read()), memberLine(yard, taken.yard)));
  const sh = note("second hour", fieldsApart(hourLine(yard, read()), hourLine(yard, taken.yard)));
  console.log(`${yard} second ${taken.site}: ${s} differences, hour ${sh}`);
  await leaf.query((sql) => sql`DELETE FROM world_claims WHERE player_id = ${player}`);
}

// With `--natural`, the capital's natural lands are made first, as Leaf makes them ahead from its start
// (`warm.ts`): a take within the first ring is then given its site's natural land (`naturalTaking`).
if (flags.includes("--natural")) {
  const allMade = async (): Promise<boolean> => {
    const lands = await json(await settled(0, "GET", "/v1/game/country/towns/0/lands"));
    const sites = Array.isArray(lands["sites"]) ? lands["sites"] : [];
    return sites.length > 0 && sites.every((s: unknown) => Reflect.get(Object(s), "land") !== null);
  };
  // oxlint-disable-next-line no-await-in-loop -- until every one is made, a second apart
  while (!(await allMade())) await Bun.sleep(1000);
  console.log("the capital's natural lands made first: takes within the first ring are given them");
}
await eachYard(tookAndMoved);
// `--homes`: the homes taken and moved alone, no second-kind sites.
if (flags.includes("--homes")) {
  for (const d of found) console.log(inWords(d));
  for (const [field, count] of designed) console.log(`by design, ${field} (${count} times): ${BY_DESIGN[field] ?? ""}`);
  console.log(
    found.length === 0
      ? `${yards.length} yards took a home and moved, and lost nothing but by design`
      : `${found.length} differences`,
  );
  await leaf.dispose();
  process.exit(found.length === 0 ? 0 : 1);
}
// The country nearly full: every capital home site claimed, so that Leaf offers its second-kind sites.
const homes = await json(await settled(0, "GET", "/v1/game/country/towns/0/homes"));
const [record] = await leaf.query<{ id: string }>((sql) => sql`SELECT id FROM works_lands LIMIT 1`);
const free = (Array.isArray(homes["sites"]) ? homes["sites"] : []).flatMap((c) => {
  const choice = typeof c === "object" && c !== null ? Object.fromEntries(Object.entries(c)) : {};
  const fits = choice["kind"] === "home" && choice["free"] === true && typeof choice["site"] === "number";
  return fits ? [choice["site"]] : [];
});
await Promise.all(
  free.map((site, n) =>
    leaf.query(
      (sql) => sql`
        INSERT INTO world_claims (site, player_id, kind, town, x, y, w, h, gate_x, gate_y, land_id, taken_at, moved_at)
        VALUES (${site}, ${`00000000-0000-4000-9000-${n.toString(16).padStart(12, "0")}`}, 'home', 0, 0, 0, 1, 1, 0, 0, ${record?.id ?? ""}, ${clock.now}, NULL)
      `,
    ),
  ),
);
await eachYard(second);

for (const d of found) console.log(inWords(d));
for (const [site, why] of refusedSites) console.log(`second-kind site ${site} refused a take: ${why}`);
for (const [field, count] of designed) console.log(`by design, ${field} (${count} times): ${BY_DESIGN[field] ?? ""}`);
console.log(
  found.length === 0
    ? `${yards.length} yards took a home, moved, and took a second-kind site, and lost nothing but by design`
    : `${found.length} differences: ${[...kinds].map(([field, count]) => `${field} ×${count}`).join("; ")}`,
);
if (refusedSites.size > 0) console.log(`${refusedSites.size} second-kind sites refused a take`);
await app.dispose();
await leaf.dispose();
process.exit(found.length === 0 && refusedSites.size === 0 ? 0 : 1);
