// bun apps/api/test/rehearse-open.ts <yards folder> [--seed 1] [--new 4] [--moves 4] [--away 30] [--watch 45]
// Opening day replayed: the world opens on a Leaf set as production runs it (one catch-up worker, yards kept live, the sweep
// every 10 s), in a process of its own, with a folder of real yards (read, never copied; named by 8 characters; only counts
// and times said), each a member's, last seen up to `--away` minutes ago. One member after another, in a seeded order, as
// the page does it: opens the Works, takes the home the page suggests (the free one nearest the capital, the next after a
// refusal), and opens their yard: its read, every land record it names, the yard read with them. `--new` members with no
// yard take their first land the same way; `--moves` members move once to the next suggested home. Then every member's
// page stays open for `--watch` seconds, and every neighbour's still is read. Says each member's site, refusals, ms to
// take and to open; the totals; the server's CPU and memory; the keeps, the sweep, writes and catch-up waits.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { CATCHING_UP, landPath, type PlayerId, playerId } from "@sequoia-leaf/core";
import { fits, suggestedHome, yardNeeds } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import { forgetting, landsBeside, yardsIn, yardText } from "@sequoia-leaf/factory/review/exact.ts";
import { readWorld } from "@sequoia-leaf/world";
import { Effect } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

import { GAMES } from "../src/play/games.ts";
import { type JobTimes, Play } from "../src/play/service.ts";
import { KeptLive, TEND_AFTER } from "../src/play/tending.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";
import { slicesWatched } from "./warm-workers.ts";

const [folder = "", ...flags] = process.argv.slice(2);
const flag = (name: string, or: number): number => {
  const at = flags.indexOf(`--${name}`);
  const n = at < 0 ? or : Number(flags[at + 1]);
  return Number.isFinite(n) ? n : or;
};
const [SEED, NEW, MOVES, AWAY, WATCH] = [
  flag("seed", 1),
  flag("new", 4),
  flag("moves", 4),
  flag("away", 30),
  flag("watch", 45),
];
const MINUTE = 60_000;
const ORIGIN = "https://leaf.seqwawa.com";
const token = (p: PlayerId) => `t-${p}`;
/** A field of an answer's body. */
const field = (v: unknown, k: string): unknown => (typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined);

/** Seeded uniform numbers in [0, 1) (mulberry32): the same order and the same times away every run of a seed. */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface Member {
  readonly name: string;
  readonly player: PlayerId;
  readonly text: string | null;
  /** When it was last written: due `TEND_AFTER` later, as production's rows are. */
  readonly at: number;
  /** The box its yard needs on a site (`yardNeeds`): the page suggests only sites that fit it. */
  readonly need: { readonly w: number; readonly h: number };
}

/** The yards of the folder as members (last seen up to `AWAY` minutes before `now`), then `NEW` members with none. */
function membersAt(now: number): Member[] {
  const roll = dice(SEED);
  const yards = yardsIn(folder).flatMap(({ yard, file }) => {
    const y = F.decode(forgetting(yardText(file)), landsBeside(file));
    if (y === null) return [];
    y.at = now - Math.floor(roll() * AWAY * MINUTE);
    y.seen = F.here(y);
    return [{ name: yard.slice(0, 8), text: F.encode(y), at: y.at, need: yardNeeds(y) }];
  });
  const fresh = Array.from({ length: NEW }, (_, k) => ({
    name: `new${k + 1}`,
    text: null,
    at: now,
    need: yardNeeds(null),
  }));
  return [...yards, ...fresh].map((m, k) => ({
    name: m.name,
    text: m.text,
    at: m.at,
    need: m.need,
    player: playerId(`40000000-0000-4000-8000-${(k + 1).toString(16).padStart(12, "0")}`),
  }));
}

// The server: a Leaf as production runs it, the members' yards kept, answering on `--serve <port>` till it is stopped.
if (flags.includes("--serve")) {
  const now = Date.now();
  const members = membersAt(now);
  const { fetcher } = fakeBackend(
    Object.fromEntries(
      members.map((m) => [token(m.player), () => Response.json(sessionOf(m.player, m.name, "CAPTAIN"))]),
    ),
  );
  const said = {
    writes: 0,
    slices: 0,
    jobs: new Map<string, { n: number; simulated: number; most: number; waited: number }>(),
  };
  const meter = (t: JobTimes) => {
    const k = said.jobs.get(t.kind) ?? { n: 0, simulated: 0, most: 0, waited: 0 };
    said.jobs.set(t.kind, {
      n: k.n + 1,
      simulated: k.simulated + t.simulated,
      most: Math.max(k.most, t.simulated),
      waited: Math.max(k.waited, t.waited),
    });
  };
  const kept = KeptLive.defaultValue();
  const leaf = testLeaf(
    {
      get now() {
        return Date.now();
      },
    },
    fetcher,
    { worldOpen: true, playWorkers: 1 },
    {
      meter,
      ...(kept === null ? {} : { keptLive: kept }),
      play: (real) => ({
        ...real,
        write: (...args) =>
          Effect.andThen(
            Effect.sync(() => void said.writes++),
            real.write(...args),
          ),
      }),
      catchup: (real) =>
        real &&
        slicesWatched(real, (_ask, slice) =>
          Effect.andThen(
            Effect.sync(() => void said.slices++),
            slice,
          ),
        ),
    },
  );
  for (const m of members)
    if (m.text !== null)
      // oxlint-disable-next-line no-await-in-loop -- one row after another
      await leaf.query(
        (sql) => sql`
          INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at)
          VALUES (${m.player}, 'works', 1, ${m.text}, ${m.at}, ${m.at + TEND_AFTER})
        `,
      );
  const stats = HttpRouter.add(
    "GET",
    "/test/rehearse/stats",
    Effect.sync(() =>
      HttpServerResponse.jsonUnsafe({
        writes: said.writes,
        slices: said.slices,
        jobs: Object.fromEntries(said.jobs),
        kept,
      }),
    ),
  );
  const served = await leaf.serve(Number(flags[flags.indexOf("--serve") + 1]), stats);
  // The sweep at production's cadence (`TEND_EVERY`), as `jobs.ts` runs it.
  const sweep = setInterval(() => void leaf.run(Play.use((play) => Effect.flatten(play.tend([GAMES.works])))), 10_000);
  process.on("SIGTERM", () => {
    clearInterval(sweep);
    void served.close().finally(() => process.exit(0));
  });
  console.log("ready");
} else {
  const world = readWorld(
    readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
  );
  // Which town a site is in, by name: a member placed outside the capital once its homes filled.
  const capital = (world.towns.find((t) => t.kind === "capital") ?? world.towns[0])?.name ?? null;
  const townOf = (site: number | null): string | null => {
    const town = world.sites.find((s) => s.id === site)?.town;
    return world.towns.find((t) => t.id === town)?.name ?? null;
  };
  // A yard no home site fits, free or taken, can never be housed: said and failed before anything runs (12-10: three
  // yards grown since the 5 December folder needed 152 by 116, more than any site had, and the rehearsal never knew).
  const misfits = membersAt(Date.now()).filter((m) => !world.sites.some((s) => s.kind === "home" && fits(s, m.need)));
  if (misfits.length > 0) {
    console.log(JSON.stringify({ fitsNoSite: misfits.map((m) => ({ member: m.name, need: m.need })) }));
    process.exit(1);
  }
  const probe = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data: () => undefined } });
  const port = probe.port;
  probe.stop(true);
  const base = `http://127.0.0.1:${port}`;
  const server = Bun.spawn(["bun", import.meta.path, folder, ...flags, "--serve", String(port)], {
    stdout: "pipe",
    stderr: "inherit",
  });
  // The server's CPU (ms, from /proc) and resident memory (MB), every quarter second.
  const samples: { t: number; cpu: number; rss: number }[] = [];
  const sample = () => {
    try {
      const stat = readFileSync(`/proc/${server.pid}/stat`, "utf8").split(") ")[1]?.split(" ") ?? [];
      const rss = /VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${server.pid}/status`, "utf8"))?.[1];
      samples.push({ t: performance.now(), cpu: (Number(stat[11]) + Number(stat[12])) * 10, rss: Number(rss) / 1024 });
    } catch {
      // Gone: nothing more to sample.
    }
  };
  const sampling = setInterval(sample, 250);
  let unhoused = 0;
  try {
    const lines = server.stdout.getReader();
    for (let text = ""; !text.includes("ready");) {
      // oxlint-disable-next-line no-await-in-loop -- the server says when it answers
      const { value, done } = await lines.read();
      if (done) throw new Error("the server stopped before it answered");
      text += new TextDecoder().decode(value);
    }
    // What else it says is read and let go, so its pipe never fills.
    void (async () => {
      // oxlint-disable-next-line no-await-in-loop -- read till it ends
      while (!(await lines.read()).done);
    })();
    const members = membersAt(Date.now());
    const roll = dice(SEED + 1);
    const order = members
      .map((m) => ({ m, r: roll() }))
      .toSorted((a, b) => a.r - b.r)
      .map((o) => o.m);
    const call = async (m: Member, method: string, path: string, body?: unknown) => {
      const res = await fetch(base + path, {
        method,
        headers: {
          Cookie: `seq_session=${token(m.player)}`,
          Origin: ORIGIN,
          "Content-Type": "application/json",
          [CATCHING_UP.header]: CATCHING_UP.value,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const json: unknown = await res.json().catch(() => null);
      return { status: res.status, body: json };
    };
    let waits = 0;
    /** The yard read as the page reads it: asked again a second after each `catching_up`, then each land it names, then read with them. */
    const read = async (m: Member, path: string, yardOf: (body: unknown) => unknown) => {
      const t0 = performance.now();
      let got = await call(m, "GET", path);
      for (let n = 0; got.status === 202 && n < 120; n++) {
        waits++;
        // oxlint-disable-next-line no-await-in-loop -- the page asks again after a moment
        await Bun.sleep(1000);
        // oxlint-disable-next-line no-await-in-loop -- the page asks again after a moment
        got = await call(m, "GET", path);
      }
      const yard = yardOf(got.body);
      const ids = typeof yard === "string" ? F.landsNamed(yard) : [];
      const bodies = await Promise.all(
        ids.map((id) => fetch(base + landPath(id)).then((r) => (r.ok ? r.text() : null))),
      );
      const ms = performance.now() - t0;
      const lands: F.Lands = new Map(
        ids.flatMap((id, k) => F.landFromRecord(bodies[k] ?? "", id) ?? []).map((l) => [l.id ?? "", l]),
      );
      const ok = typeof yard === "string" && F.decode(yard, lands) !== null;
      return { status: got.status, ok, ms, code: field(got.body, "code") };
    };
    const opened = (m: Member) => read(m, "/v1/game/play/works", (b) => field(field(b, "state"), "yard"));
    /** The page's suggested home taken, the next suggested after each refusal: the site, the refusals, the ms of the take that held. */
    const take = async (m: Member) => {
      const claims = field((await call(m, "GET", "/v1/game/world")).body, "claims");
      const held = new Set((Array.isArray(claims) ? claims : []).map((c) => Number(field(c, "site"))));
      const refused: string[] = [];
      const began = performance.now();
      // As the page: the next suggested after each refusal, till none is free; told to slow down, the same one again 3 s on.
      for (const skip = new Set<number>(); ;) {
        const site = suggestedHome(world, m.need, (s) => held.has(s.id) || skip.has(s.id));
        if (site === undefined) return { site: null, refused, ms: 0, tried: performance.now() - began };
        const t0 = performance.now();
        // oxlint-disable-next-line no-await-in-loop -- the page takes one after another
        const got = await call(m, "POST", "/v1/game/world/claim", { site: site.id });
        const ms = performance.now() - t0;
        if (got.status === 200) return { site: site.id, refused, ms, tried: performance.now() - began };
        const code = field(got.body, "code");
        refused.push(typeof code === "string" ? code : String(got.status));
        if (code === "slow_down") {
          // oxlint-disable-next-line no-await-in-loop -- the member waits as told
          await Bun.sleep(3000);
          continue;
        }
        skip.add(site.id);
      }
    };
    const rows: {
      readonly member: string;
      readonly first: boolean;
      readonly firstOpenMs: number;
      readonly site: number | null;
      readonly town: string | null;
      readonly refused: readonly string[];
      readonly takeMs: number;
      readonly triedMs: number;
      readonly openMs: number;
      readonly opened: boolean;
    }[] = [];
    for (const m of order) {
      // oxlint-disable-next-line no-await-in-loop -- one member after another
      const before = await opened(m);
      // oxlint-disable-next-line no-await-in-loop -- one member after another
      const took = await take(m);
      // oxlint-disable-next-line no-await-in-loop -- one member after another
      const after = await opened(m);
      const row = {
        member: m.name,
        first: before.code === "no_yard",
        firstOpenMs: Math.round(before.ms),
        site: took.site,
        town: townOf(took.site),
        refused: took.refused,
        takeMs: Math.round(took.ms),
        triedMs: Math.round(took.tried),
        openMs: Math.round(after.ms),
        opened: after.status === 200 && after.ok,
      };
      rows.push(row);
      console.log(JSON.stringify(row));
    }
    // A few move once before anyone has settled, to the next suggested home.
    const moves: {
      readonly moved: number | null;
      readonly town: string | null;
      readonly refused: readonly string[];
    }[] = [];
    for (const m of order.filter((o) => o.text !== null).slice(0, MOVES)) {
      // oxlint-disable-next-line no-await-in-loop -- one member after another
      const took = await take(m);
      // oxlint-disable-next-line no-await-in-loop -- one member after another
      const after = await opened(m);
      const row = {
        member: m.name,
        moved: took.site,
        town: townOf(took.site),
        refused: took.refused,
        takeMs: Math.round(took.ms),
        openMs: Math.round(after.ms),
        opened: after.ok,
      };
      moves.push(row);
      console.log(JSON.stringify(row));
    }
    // Every member's page open a while, reading its yard as it keeps in step: their yards kept live, the sweep writing them.
    const ends = performance.now() + WATCH * 1000;
    const watchRoll = dice(SEED + 2);
    await Promise.all(
      order.map(async (m) => {
        for (;;) {
          // oxlint-disable-next-line no-await-in-loop -- a page between its reads
          await Bun.sleep(5000 + watchRoll() * 10_000);
          if (performance.now() >= ends) return;
          // oxlint-disable-next-line no-await-in-loop -- a page between its reads
          await opened(m);
        }
      }),
    );
    // Every neighbour's still, read as a neighbour's page reads it.
    const anyone = order[0];
    if (anyone === undefined) throw new Error("no members");
    const claims = field((await call(anyone, "GET", "/v1/game/world")).body, "claims");
    const sites = (Array.isArray(claims) ? claims : []).map((c) => Number(field(c, "site")));
    const stills = await Promise.all(
      sites.map((s) => read(anyone, `/v1/game/world/yard/${s}`, (b) => field(field(b, "still"), "yard"))),
    );
    const leafSaid: unknown = await (await fetch(`${base}/test/rehearse/stats`)).json();
    sample();
    const took = rows.filter((r) => r.site !== null);
    const times = (k: "firstOpenMs" | "takeMs" | "triedMs" | "openMs") => {
      const all = took.map((r) => r[k]);
      return { mean: Math.round(all.reduce((a, b) => a + b, 0) / Math.max(1, all.length)), worst: Math.max(0, ...all) };
    };
    const first = samples[0];
    const last = samples.at(-1);
    let busiest = 0;
    for (const s of samples) {
      const back = samples.find((o) => o.t >= s.t - 1000);
      if (back !== undefined && s.t > back.t) busiest = Math.max(busiest, (s.cpu - back.cpu) / (s.t - back.t));
    }
    console.log(
      JSON.stringify({
        members: members.length,
        placed: took.length,
        opened: rows.filter((r) => r.opened).length,
        refusals: Object.fromEntries(
          Object.entries(
            Object.groupBy(
              [...rows, ...moves].flatMap((r) => r.refused),
              (c) => c,
            ),
          ).map(([c, all]) => [c, all?.length ?? 0]),
        ),
        unplaced: rows.filter((r) => r.site === null).map((r) => r.member),
        mostRefused: Math.max(0, ...rows.map((r) => r.refused.length)),
        tried: times("triedMs"),
        moved: moves.filter((r) => r.moved !== null).length,
        outsideCapital: rows.filter((r) => r.town !== null && r.town !== capital).length,
        firstOpen: times("firstOpenMs"),
        take: times("takeMs"),
        open: times("openMs"),
        catchingUpWaits: waits,
        stills: { read: stills.filter((s) => s.ok).length, of: sites.length },
        cpu:
          first && last
            ? {
                meanCores: +((last.cpu - first.cpu) / (last.t - first.t)).toFixed(3),
                busiestSecond: +busiest.toFixed(3),
              }
            : null,
        rssMb: {
          start: Math.round(first?.rss ?? 0),
          most: Math.round(Math.max(0, ...samples.map((s) => s.rss))),
          end: Math.round(last?.rss ?? 0),
        },
        seconds: first && last ? Math.round((last.t - first.t) / 1000) : 0,
        server: leafSaid,
      }),
    );
    // Every member housed, or the rehearsal fails.
    unhoused = rows.filter((r) => r.site === null).length;
  } finally {
    clearInterval(sampling);
    server.kill("SIGTERM");
    await server.exited;
  }
  process.exit(unhoused === 0 ? 0 : 1);
}
