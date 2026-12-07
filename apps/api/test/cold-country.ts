/**
 * How a Leaf just started answers the country's first members (opening day, or a deploy in the middle
 * of one): a Leaf as production runs it, the country open, the plan's parts baked on disk (`--plans`,
 * as `/data/plans`), its own plan and sites threads, and nothing else warm. Each member asks what a
 * page asks in its first minutes, in order, as a page asks: again after the `Retry-After` of each
 * `202`, until an answer that is not. For each answer, the time from Leaf's start to it, how long it
 * took, how many "coming" were seen first, and its status. Meanwhile Leaf's everyday answers (hello,
 * the town, a Works yard on the guild land) are asked every half second, to see what they wait.
 *
 *     bun apps/api/test/cold-country.ts --plans <folder> [--members 1] [--db <file>] [--out <json>]
 *       [--after <seconds>] [--warm 0]
 *
 * Leaf makes the country ahead from its start as production does (`warm.ts`) unless `--warm 0`; the
 * members arrive `--after` seconds after the start (0 by default: all at once, at the start).
 * `--db` keeps the database in a file: given one an earlier run kept, it is a restart (natural lands
 * made before are kept). Stops itself after `--most` seconds (180 by default). Prints a table.
 */
import { appendFileSync, writeFileSync } from "node:fs";

import { playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";

import { threadPlanner } from "../src/country/plan.ts";
import { capitalIn } from "./stage-site.ts";
import { fakeBackend, type LogLine, sessionOf, testLeaf } from "./support.ts";

const args = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? (args[at + 1] ?? fallback) : fallback;
};
const plans = flag("plans", "");
if (plans === "") {
  console.error("bun apps/api/test/cold-country.ts --plans <folder> [--members n] [--db <file>] [--out <json>]");
  process.exit(2);
}
const MEMBERS = Number(flag("members", "1"));
const MOST_MS = Number(flag("most", "180")) * 1000;
const began = performance.now();
const since = (): number => Math.round(performance.now() - began);

/** The town nearest the capital that takes outposts, from the plan's base. */
const OUTPOST_TOWN = (() => {
  const { towns } = capitalIn(plans).layout;
  const capital = towns[0] ?? { x: 0, y: 0 };
  const far = (t: { x: number; y: number }): number => Math.hypot(t.x - capital.x, t.y - capital.y);
  return towns.filter((t) => t.id > 0).toSorted((a, b) => far(a) - far(b))[0]?.id ?? 1;
})();

// Members, and one bystander who never goes near the country: each run's its own (a restart's members
// are new ones, taking their first homes, never those an earlier run on the same database left there).
const run0 = (Date.now() & 0xffffffff).toString(16).padStart(8, "0");
const members = Array.from({ length: MEMBERS }, (_, k) =>
  playerId(`${run0}-0000-4000-8000-${(k + 1).toString(16).padStart(12, "0")}`),
);
const bystander = playerId(`${run0}-0000-4000-8000-ffffffffffff`);
/** What is left of the run's time (`--most`), in milliseconds: every wait is bounded by it. */
const left = (): number => Math.max(0, MOST_MS - since());
const sessions = Object.fromEntries(
  [...members, bystander].map((p, k) => [
    `m${k}-token`,
    () => Response.json({ ...sessionOf(p, `Member${k}`), expires_at: "2099-01-01T00:00:00Z" }),
  ]),
);
const clock = { now: Date.now() };
/** Leaf's own log lines, for what it says it made ahead and when. */
const logged: LogLine[] = [];
const leaf = testLeaf(
  clock,
  fakeBackend(sessions).fetcher,
  { countryOpen: true, plansDirectory: plans, ...(flag("db", "") === "" ? {} : { databasePath: flag("db", "") }) },
  { planner: threadPlanner, warm: flag("warm", "1") === "1", logged, logLevel: "Info" },
);
const app = leaf.app();
const started = since();

// Asked as a browser asks: gzip taken (a town's map far out is megabytes, served gzipped).
const call = (k: number, method: string, path: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { Authorization: `Bearer m${k}-token`, "Content-Type": "application/json", "Accept-Encoding": "gzip" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

/** One answer as a page has it: asked again after each `202`'s `Retry-After`, until one that is not. */
interface Asked {
  readonly what: string;
  readonly member: number;
  readonly at: number;
  readonly ms: number;
  readonly coming: number;
  readonly status: number;
  readonly body: Record<string, unknown>;
}
const answers: Asked[] = [];
async function asked(k: number, what: string, method: string, path: string, body?: unknown): Promise<Asked> {
  const from = performance.now();
  let coming = 0;
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- a page asks again only once told to
    const res = await call(k, method, path, body);
    // oxlint-disable-next-line no-await-in-loop -- its body, read before it asks again: as bytes, never a map decoded as text
    const bytes = new Uint8Array(await res.arrayBuffer());
    const json = (res.headers.get("content-type") ?? "").includes("json");
    const text = json ? new TextDecoder().decode(bytes) : "";
    if (res.status !== 202 || since() > MOST_MS) {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      const record = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? { ...parsed } : {};
      const one = {
        what,
        member: k,
        at: since(),
        ms: Math.round(performance.now() - from),
        coming,
        status: res.status,
        body: record,
      };
      answers.push(one);
      return one;
    }
    coming++;
    const wait = Number(res.headers.get("retry-after") ?? "2");
    // oxlint-disable-next-line no-await-in-loop -- the page waits as it is told, within the run's time
    await Bun.sleep(Math.min(Math.max(0.1, wait) * 1000, left()));
  }
}

const sitesOf = (a: Asked): Record<string, unknown>[] =>
  (Array.isArray(a.body["sites"]) ? a.body["sites"] : []).filter(
    (s: unknown): s is Record<string, unknown> => typeof s === "object" && s !== null,
  );

/** A member's first minutes: the capital's choices, its lands and map; a home taken; an outpost town's sites and map; an outpost taken; Your places; the routes. */
async function firstMinutes(k: number): Promise<void> {
  const choices = await asked(k, "the capital's choices", "GET", "/v1/game/country/towns/0/homes");
  await asked(k, "the capital's lands list", "GET", "/v1/game/country/towns/0/lands");
  await asked(k, "the capital's site map", "GET", "/v1/game/country/towns/0/sitemap");
  const free = sitesOf(choices).filter((s) => s["free"] === true && s["holds"] === true && s["kind"] === "home");
  const home = free[(k * 7) % Math.max(1, free.length)]?.["site"];
  await asked(k, "a home taken", "POST", "/v1/game/country/homes", { site: home });
  const outposts = await asked(
    k,
    "an outpost town's sites (drives)",
    "GET",
    `/v1/game/country/towns/${OUTPOST_TOWN}/outposts`,
  );
  await asked(k, "an outpost town's site map", "GET", `/v1/game/country/towns/${OUTPOST_TOWN}/sitemap`);
  const open = sitesOf(outposts).filter((s) => s["free"] === true);
  const site = open[(k * 5) % Math.max(1, open.length)]?.["site"];
  await asked(k, "an outpost taken", "POST", "/v1/game/country/outposts", { site, price: F.OUTPOST_FIRST });
  await asked(k, "Your places", "GET", "/v1/game/country/places");
  await asked(k, "the routes list", "GET", "/v1/game/country/routes");
}

/** Leaf's everyday answers, each every half second while the members go: how long each takes. */
const everyday: { what: string; at: number; ms: number }[] = [];
const BYSTANDER = MEMBERS;
async function everydayLoop(done: () => boolean): Promise<void> {
  const paths: [string, string][] = [
    ["hello", "/v1/game/hello"],
    ["the town", "/v1/game/play/town"],
    ["a Works yard", "/v1/game/play/works"],
  ];
  while (!done() && since() < MOST_MS) {
    for (const [what, path] of paths) {
      const from = performance.now();
      // oxlint-disable-next-line no-await-in-loop -- one at a time, as one page would
      await (await call(BYSTANDER, "GET", path)).arrayBuffer();
      everyday.push({ what, at: since(), ms: Math.round(performance.now() - from) });
    }
    // oxlint-disable-next-line no-await-in-loop -- every half second, within the run's time
    await Bun.sleep(Math.min(500, left()));
  }
}

// Each member a tier 7 yard on the guild land at Leaf's now, with Coins for an outpost; the bystander a new yard.
for (const [k, p] of [...members, bystander].entries()) {
  const y = F.create({ seed: 100 + k, tier: k === BYSTANDER ? 0 : 7 });
  y.at = clock.now;
  y.till = 60_000 * F.MILLI;
  // oxlint-disable-next-line no-await-in-loop -- each kept before any asks
  await leaf.query(
    (sql) =>
      sql`INSERT OR REPLACE INTO play_state (player_id, game, rev, state, updated_at) VALUES (${p}, 'works', 1, ${F.FACTORY.encode(y)}, ${clock.now})`,
  );
}

const run = { going: true };
const loop = everydayLoop(() => !run.going);
// How late the serving thread wakes from a 5 ms sleep, where it is 50 ms or more: when, and by how much.
const lags: { at: number; ms: number }[] = [];
const lagging = (async () => {
  while (run.going) {
    const from = performance.now();
    // oxlint-disable-next-line no-await-in-loop -- one look every 5 ms
    await Bun.sleep(5);
    const late = performance.now() - from - 5;
    if (late >= 50) lags.push({ at: since(), ms: Math.round(late) });
  }
})();
// Leaf's clock goes with the machine's, as production's does.
const ticking = (async () => {
  while (run.going) {
    clock.now = Date.now();
    // oxlint-disable-next-line no-await-in-loop -- a tenth of a second at a time
    await Bun.sleep(100);
  }
})();
// The members arrive so many seconds after Leaf's start (`--after`), as on a day Leaf deployed before.
await Bun.sleep(Math.min(Number(flag("after", "0")) * 1000, left()));
const ready = since();
await Promise.all(members.map((_, k) => firstMinutes(k)));
run.going = false;
const done = since();
await Promise.all([loop, ticking, lagging]);

// ---- the table ----
/** Milliseconds as seconds to a tenth. */
const s = (v: number): string => `${(v / 1000).toFixed(1)} s`;
const median = (v: readonly number[]): number => v.toSorted((a, b) => a - b)[v.length >> 1] ?? 0;
const most = (v: readonly number[]): number => Math.max(0, ...v);
const order = [...new Set(answers.map((a) => a.what))];
const lines = [
  `Leaf made in ${started} ms; members began at ${ready} ms; ${MEMBERS} member(s); outpost town ${OUTPOST_TOWN}; done at ${since()} ms.`,
  "",
  '| What | First real answer, from start (median / most) | Took (median / most) | "Coming" seen (median / most) | Statuses |',
  "| --- | ---: | ---: | ---: | --- |",
  ...order.map((what) => {
    const of = answers.filter((a) => a.what === what);
    const statuses = [...new Set(of.map((a) => a.status))].join(", ");
    return `| ${what} | ${s(median(of.map((a) => a.at)))} / ${s(most(of.map((a) => a.at)))} | ${s(median(of.map((a) => a.ms)))} / ${s(most(of.map((a) => a.ms)))} | ${median(of.map((a) => a.coming))} / ${most(of.map((a) => a.coming))} | ${statuses} |`;
  }),
  "",
  "| Everyday answer meanwhile | Median | 95th | Most | Asks |",
  "| --- | ---: | ---: | ---: | ---: |",
  ...[...new Set(everyday.map((e) => e.what))].map((what) => {
    const ms = everyday
      .filter((e) => e.what === what)
      .map((e) => e.ms)
      .toSorted((a, b) => a - b);
    return `| ${what} | ${median(ms)} ms | ${ms[Math.floor(ms.length * 0.95)] ?? 0} ms | ${most(ms)} ms | ${ms.length} |`;
  }),
];
// The longest everyday answer while the members asked, and the serving thread's longest waits then.
const burst = everyday.filter((e) => e.at >= ready && e.at <= done);
const longest = burst.toSorted((a, b) => b.ms - a.ms)[0];
lines.push(
  "",
  `Longest everyday answer during the members' asking (${s(ready)} to ${s(done)}): ${longest === undefined ? "none" : `${longest.what}, ${longest.ms} ms at ${s(longest.at)}`}.`,
  `The serving thread late by 50 ms or more: ${lags.length} times; the longest ${lags
    .toSorted((a, b) => b.ms - a.ms)
    .slice(0, 6)
    .map((l) => `${l.ms} ms at ${s(l.at)}`)
    .join(", ")}.`,
);
// What Leaf says it made ahead, its natural lands and its maps, each with its town and times.
const startedAt = Date.now() - since();
const made = logged
  .filter((l) => ["country_warm", "country_natural_lands", "country_site_map"].includes(String(l.message)))
  .map(
    (l) =>
      `${s(Date.parse(String(Reflect.get(Object(l), "timestamp") ?? "")) - startedAt)} ${String(l.message)} ${JSON.stringify(l.annotations)}`,
  );
lines.push("", ...made);
console.log(lines.join("\n"));
const out = flag("out", "");
if (out !== "")
  writeFileSync(
    out,
    JSON.stringify(
      {
        members: MEMBERS,
        answers: answers.map(({ what, member, at, ms, coming, status }) => ({ what, member, at, ms, coming, status })),
        everyday,
      },
      null,
      1,
    ),
  );
if (flag("log", "") !== "") appendFileSync(flag("log", ""), `${lines.join("\n")}\n\n`);
await leaf.dispose();
process.exit(0);
