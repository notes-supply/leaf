/**
 * The dress rehearsals' common ground: `rehearse.ts` (the opening day) and `rehearse-week.ts` (the
 * week after). A folder of real yards (read, never copied; each named by its file's name, 8
 * characters of its owner's id; only counts are said), each kept as a member's state and again as
 * its twin's (a second player holding the same yard, who never takes a home), a Leaf as production
 * runs it on one database file, the calls a page makes, and the opening's first minutes (`arrive`).
 *
 * Player k is the member of yard k, player N + k its twin, and any players past 2N are the caller's
 * own (`extra`). Leaf's clock starts an hour after the latest yard was last kept, as on the morning
 * of the day, and moves only as the caller moves it.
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
import { Effect } from "effect";

import { threadPlanner } from "../src/country/plan.ts";
import { Coins } from "../src/play/coins.ts";
import { GAMES } from "../src/play/games.ts";
import { type JobTimes, Play } from "../src/play/service.ts";
import { fakeBackend, type LogLine, sessionOf, testLeaf } from "./support.ts";

/** Where a rehearsal reads its yards and plan and keeps its database, how many players of its own it has past the members and their twins, and how many catch-up workers its Leaf runs (production's one by default). */
export interface Options {
  readonly folder: string;
  readonly plans: string;
  readonly db: string;
  readonly extra?: number;
  readonly workers?: number;
}

/** How the opening's members choose (`arrive`): every `none`th takes no home; each takes the first of the suggestions drawn for them (`drawn`), or the first free site (`today`). */
export interface Arriving {
  readonly none: number;
  readonly suggest: string;
}

/** Fields a member's yard and its twin's are apart in by design: the codec's version and where its owner last saw it. */
export const BY_DESIGN = new Set(["v", "seen"]);
/** How many times a member presses before giving up for now. */
export const PRESSES = 8;

/** The first `n` players of a rehearsal, by id (`00000000-0000-4000-8000-` and their place, from 1). */
const playersOf = (n: number) =>
  Array.from({ length: n }, (_, k) => playerId(`00000000-0000-4000-8000-${(k + 1).toString(16).padStart(12, "0")}`));

/** How many pieces stand in a yard: its size, as the rehearsals sort yards by it. */
export const piecesIn = (y: F.Yard): number => y.kind.filter((k) => k !== F.NONE && F.FIXED[k] !== 1).length;

/** The yards of a folder, as a rehearsal keeps them: the yard's 8 characters, its text, when it was last kept, how many pieces stand in it, and its tier. */
function yardsOf(folder: string) {
  return yardsIn(folder).flatMap(({ yard, file }) => {
    const text = forgetting(yardText(file));
    const read = F.decode(text, landsBeside(file));
    return read === null
      ? []
      : [{ yard: yard.slice(0, 8), text, at: read.at, pieces: piecesIn(read), tier: read.open.tier }];
  });
}

/** A JSON answer as a record: an empty one for anything else. */
export const json = async (res: Response): Promise<Record<string, unknown>> => {
  const v: unknown = await res.json().catch(() => null);
  return typeof v === "object" && v !== null && !Array.isArray(v) ? { ...v } : {};
};

/** A rehearsal on `o`'s folder and database: its yards, players, clock, Leaf and a page's calls. */
export function rehearsal(o: Options) {
  const began = performance.now();
  const yards = yardsOf(o.folder);
  const N = yards.length;
  const players = playersOf(2 * N + (o.extra ?? 0));
  const sessions = Object.fromEntries(
    players.map((p, k) => [
      `y${k}-token`,
      () => Response.json({ ...sessionOf(p, `Yard${k}`), expires_at: "2099-01-01T00:00:00Z" }),
    ]),
  );
  const clock = { now: Math.max(...yards.map((y) => y.at)) + 3_600_000 };
  const logged: LogLine[] = [];
  const fetcher = fakeBackend(sessions).fetcher;
  const findings: string[] = [];
  // Each tend Leaf did (its own catch-up of a state away, `tendAll`), as the play service's meter tells it.
  const tended: JobTimes[] = [];
  const say = (line: string): void => console.log(`${((performance.now() - began) / 1000).toFixed(1)} s  ${line}`);

  /** A Leaf on the one database: the country open or shut, as production starts it. */
  const leafOf = (open: boolean) => {
    const leaf = testLeaf(
      clock,
      fetcher,
      {
        countryOpen: open,
        plansDirectory: o.plans,
        databasePath: o.db,
        countryPlanBaked: true,
        playWorkers: o.workers ?? 1,
      },
      {
        planner: threadPlanner,
        warm: true,
        logged,
        logLevel: "Info",
        meter: (times) => void (times.kind === "tend" && tended.push(times)),
      },
    );
    return { leaf, app: leaf.app() };
  };
  const at = { current: leafOf(false) };
  /** Stops Leaf, as a deploy or a night's restart does: its routes first (they hold a database connection of their own), then the rest. */
  const stop = async () => {
    await at.current.app.dispose();
    await at.current.leaf.dispose();
  };
  /** Starts Leaf again on the database, the country open or shut; how long it took to answer. */
  const start = async (open: boolean): Promise<number> => {
    const from = performance.now();
    at.current = leafOf(open);
    await call(0, "GET", "/v1/game/hello");
    return Math.round(performance.now() - from);
  };
  const call = (k: number, method: string, path: string, body?: unknown) =>
    at.current.app.request(path, {
      method,
      headers: { Authorization: `Bearer y${k}-token`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  /** Asked as a page asks: again after each `202`, for at most two minutes. */
  const settled = async (k: number, method: string, path: string, body?: unknown): Promise<Response> => {
    const by = performance.now() + 120_000;
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- a page asks again only once told to
      const res = await call(k, method, path, body);
      if (res.status !== 202 || performance.now() > by) return res;
      // oxlint-disable-next-line no-await-in-loop -- as it is told
      await Bun.sleep(Number(res.headers.get("retry-after") ?? "2") * 1000);
    }
  };
  /** The land records a yard's text names, read as Leaf keeps them. */
  const landsFor = async (text: string): Promise<Map<string, F.Land>> => {
    const lands = new Map<string, F.Land>();
    for (const id of F.landsNamed(text)) {
      // oxlint-disable-next-line no-await-in-loop -- a yard names few records
      const [row] = await at.current.leaf.query<{ body: string }>(
        (sql) => sql`SELECT body FROM works_lands WHERE id = ${id}`,
      );
      const land = row === undefined ? null : F.landFromRecord(row.body, id);
      if (land) lands.set(id, land);
    }
    return lands;
  };
  /** The yard a page is given (`GET /v1/game/play/works`), read on its land records: the yard, the clock, whether it carries a letter, its `rev`, what it plays on, and how long Leaf took. */
  const opened = async (k: number) => {
    const from = performance.now();
    const body = await json(await settled(k, "GET", "/v1/game/play/works"));
    const ms = performance.now() - from;
    const view = F.readView(body["state"]);
    if (!view) return null;
    const yard = F.FACTORY.decode(view.yard, await landsFor(view.yard));
    const away: unknown = Reflect.get(Object(JSON.parse(view.yard)), "away");
    if (yard === null) return null;
    return {
      yard,
      clock: view.clock,
      away: away !== undefined && away !== null,
      rev: Number(body["rev"]),
      on: body["on"],
      ms,
    };
  };
  /** A batch from player `k`'s page, naming what it plays on (`on`), or nothing, as a page from before pages named it. */
  const batch = (k: number, commands: unknown[], on?: unknown) =>
    call(k, "POST", "/v1/game/play/works", { player: players[k], commands, ...(on === undefined ? {} : { on }) });
  /** Player `k`'s Coins in the purse, as Leaf's ledger of Coins keeps them (`Coins`; not the Leaf ledger). */
  const balance = async (k: number): Promise<number> => {
    const player = players[k];
    if (player === undefined) throw new Error(`no player ${k}`);
    return at.current.leaf.run(Coins.use((c) => c.balance(player)));
  };
  /**
   * Each member's yard against its twin's, as Leaf runs both (`memberLine`), and their Coins, but those
   * `skip` says: how many are apart beyond what is apart by design (`BY_DESIGN`), each difference a
   * finding, named for `step` and `why` the member is as they are.
   */
  const againstTwins = async (step: string, why: (k: number) => string, skip: (k: number) => boolean = () => false) => {
    let apart = 0;
    for (const [k, y] of yards.entries()) {
      if (skip(k)) continue;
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
      for (const d of ds) findings.push(`${step} ${y.yard}: ${d.field} differs (${why(k)})`);
      if (ds.length > 0) apart++;
    }
    return apart;
  };
  /**
   * Leaf's own sweep of the states due a tend, as production's minute job makes it (`Play.tend`: on its
   * catch-up workers), waited for: how long it took, and each tend's times (whose, and how long it worked).
   */
  const tendAll = async () => {
    const from = performance.now();
    const before = tended.length;
    await at.current.leaf.run(Effect.flatten(Play.use((play) => play.tend(Object.values(GAMES)))));
    return { ms: Math.round(performance.now() - from), tends: tended.slice(before) };
  };
  /** Until the making ahead says it made a town (`country_warm`). */
  const warmed = async (town: number) => {
    while (!logged.some((l) => l.message === "country_warm" && Reflect.get(Object(l.annotations), "town") === town))
      // oxlint-disable-next-line no-await-in-loop -- until the making ahead says so
      await Bun.sleep(1000);
  };
  return {
    yards,
    N,
    players,
    clock,
    logged,
    findings,
    say,
    leaf: () => at.current.leaf,
    stop,
    start,
    call,
    settled,
    opened,
    batch,
    balance,
    landsFor,
    againstTwins,
    warmed,
    tendAll,
  };
}
export type Rehearsal = ReturnType<typeof rehearsal>;

/**
 * The opening day as production will have it, steps 1 to 3 (`rehearse.ts`): the hour before (each
 * yard and its twin kept, the country shut); the country opened, the capital made ahead; and the first
 * minutes, half the members, a restart, the other half: each opens the Works, puts the letter away
 * (the twin too), and takes a home as `a` says. Says which members took which sites, what each page
 * played on before its take (`readBefore`), and the counts the rehearsal reports.
 */
export async function arrive(r: Rehearsal, a: Arriving) {
  const { yards, N, players, findings, say } = r;
  for (const [k, y] of yards.entries())
    for (const p of [k, N + k])
      // oxlint-disable-next-line no-await-in-loop -- each kept as Leaf keeps it
      await r
        .leaf()
        .query(
          (sql) =>
            sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${players[p]}, 'works', 1, ${y.text}, ${y.at})`,
        );
  const hello = await json(await r.call(0, "GET", "/v1/game/hello"));
  const shutHomes = await r.call(0, "GET", "/v1/game/country/towns/0/homes");
  say(
    `1. shut: ${N} yards and their twins kept; hello says the country is ${hello["country"] === true ? "OPEN" : "shut"}; homes ${shutHomes.status}`,
  );
  if (hello["country"] === true || shutHomes.status !== 404) findings.push("the country answered while shut");
  await r.stop();
  const answered = await r.start(true);
  const helloOpen = await json(await r.call(0, "GET", "/v1/game/hello"));
  say(`2. opened: Leaf answered in ${answered} ms; country ${helloOpen["country"] === true ? "open" : "SHUT"}`);
  await r.warmed(0);
  say("2. the capital made ahead (its natural lands and its map)");
  const took = new Map<number, number>();
  const letters = { first: 0, again: 0 };
  const refusals = new Map<string, number>();
  const outOfPresses = { n: 0 };
  const readBefore = new Map<number, unknown>();
  const firstMinutes = async (k: number): Promise<void> => {
    const [mine, twin] = [await r.opened(k), await r.opened(N + k)];
    if (mine === null || twin === null) return void findings.push(`${yards[k]?.yard}: the yard did not open`);
    readBefore.set(k, mine.on);
    if (mine.away) letters.first++;
    // The letter put away, as the page does (collect): the twin too, at the same tick.
    for (const [p, v] of [
      [k, mine],
      [N + k, twin],
    ] as const)
      // oxlint-disable-next-line no-await-in-loop -- one then the other
      await r.batch(p, [{ id: `c-${p}`, do: "collect", tick: v.clock }]);
    if (k % a.none === a.none - 1) return;
    for (let tries = 0; tries < PRESSES; tries++) {
      // oxlint-disable-next-line no-await-in-loop -- one choice after another, as somebody takes one first
      const choices = await json(await r.settled(k, "GET", "/v1/game/country/towns/0/homes"));
      const sites = (Array.isArray(choices["sites"]) ? choices["sites"] : []).map(
        (c: unknown): Record<string, unknown> => Object(c),
      );
      const second = sites.find((c) => c["kind"] === "second" && c["free"] === true);
      // The free sites in the plan's order: the page orders them by road to the square, which Leaf does not answer.
      const homes = sites.filter((c) => c["kind"] === "home" && c["free"] === true && c["holds"] === true);
      const nearest = homes.slice(0, NEAREST_FROM);
      const drawn = drawnOf(nearest, NEAREST, mix(seedOf(players[k] ?? ""), 0));
      const pick = second ?? (a.suggest === "today" ? nearest[0] : drawn[0]);
      if (pick === undefined) return void findings.push(`${yards[k]?.yard}: no site offered`);
      // oxlint-disable-next-line no-await-in-loop -- the take, as the page makes it
      const res = await r.settled(k, "POST", "/v1/game/country/homes", { site: pick["site"] });
      // oxlint-disable-next-line no-await-in-loop -- its answer
      const body = await json(res);
      if (res.status === 200) return void took.set(k, Number(pick["site"]));
      const code = String(body["code"]);
      refusals.set(code, (refusals.get(code) ?? 0) + 1);
      if (code !== "site_taken") return void findings.push(`${yards[k]?.yard}: take refused ${res.status} ${code}`);
    }
    outOfPresses.n++;
  };
  const half = Math.ceil(N / 2);
  await Promise.all(yards.slice(0, half).map((_, k) => firstMinutes(k)));
  say(`3. first half: ${took.size} homes taken of ${half}`);
  // A restart in the middle of it.
  await r.stop();
  say(`3. restarted: Leaf answered in ${await r.start(true)} ms`);
  await Promise.all(yards.slice(half).map((_, j) => firstMinutes(half + j)));
  for (const k of took.keys()) {
    // oxlint-disable-next-line no-await-in-loop -- each opened again after the take
    const again = await r.opened(k);
    if (again?.away === true) letters.again++;
  }
  const claims = await r.leaf().query<{ n: number }>((sql) => sql`SELECT count(*) AS n FROM world_claims`);
  say(
    `3. ${took.size} homes taken, ${N - took.size} took none; claims kept ${claims[0]?.n}; letters: ${letters.first} at the first opening, ${letters.again} again after a take; refusals ${JSON.stringify(Object.fromEntries(refusals))}; ${outOfPresses.n} with none after ${PRESSES} presses`,
  );
  if (Number(claims[0]?.n) !== took.size) findings.push(`claims ${claims[0]?.n} against ${took.size} homes taken`);
  return { took, readBefore };
}
