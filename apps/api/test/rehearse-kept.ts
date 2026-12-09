// bun apps/api/test/rehearse-kept.ts <yards folder> [--seconds 150] [--exact] [--copies N --dearest K]
// A folder of real yards (read, never copied; named by 8 characters; only counts and times said), each a member's
// state on a Leaf as production runs it, on the real clock: the sweep at this Leaf's cadence, every member's page
// open and sending a batch every 5 to 30 seconds, one in five times away for a minute or two first and opening again. Says each job kind's simulation and queue times, and the dearest
// yard's. `--exact`: whether each yard run on in steps of a second, as a kept-live state is, ends where one run ends.
// `--copies N --dearest K`: N members instead, each holding one of the K dearest yards in turn, to overload the keeping.
import { playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { forgetting, landsBeside, yardsIn, yardText } from "@sequoia-leaf/factory/review/exact.ts";
import { Effect } from "effect";

import { ctxOf, GAMES, NOTHING_GIVEN } from "../src/play/games.ts";
import { type JobTimes, Play } from "../src/play/service.ts";
import * as tending from "../src/play/tending.ts";
import { fakeBackend, testLeaf } from "./support.ts";
import { slicesWatched } from "./warm-workers.ts";

const [folder = "", ...flags] = process.argv.slice(2);
const seconds = Number(flags[flags.indexOf("--seconds") + 1] ?? 150) || 150;
const now = Date.now();
const yards = yardsIn(folder).flatMap(({ yard, file }) => {
  const y = F.decode(forgetting(yardText(file)), landsBeside(file));
  if (y === null) return [];
  y.at = now;
  y.seen = F.here(y);
  const pieces = y.kind.filter((k) => k !== F.NONE && F.FIXED[k] !== 1).length;
  return [{ yard: yard.slice(0, 8), text: F.encode(y), pieces }];
});
const flagged = (name: string) => (flags.includes(name) ? Number(flags[flags.indexOf(name) + 1]) : 0);
const [copiesOf, dearestOf] = [flagged("--copies"), flagged("--dearest")];
const dearestYards = yards.toSorted((a, b) => b.pieces - a.pieces).slice(0, Math.max(1, dearestOf));
const holding =
  copiesOf > 0 ? Array.from({ length: copiesOf }, (_, k) => dearestYards[k % dearestYards.length] ?? yards[0]) : yards;
const members = holding.flatMap((y, k) =>
  y === undefined
    ? []
    : [{ ...y, player: playerId(`00000000-0000-4000-8000-${(k + 1).toString(16).padStart(12, "0")}`) }],
);
const dearest = members.toSorted((a, b) => b.pieces - a.pieces)[0]?.player;
const hash = (text: string) => new Bun.CryptoHasher("sha256").update(text).digest("hex").slice(0, 16);

if (flags.includes("--exact")) {
  let apart = 0;
  for (const { yard, text, player } of members) {
    const ran = (steps: number) => {
      const held = GAMES.works.read(text, null);
      if (held === null) return "unreadable";
      let ctx = ctxOf({ playerId: player, guest: false }, now, 0, 0, NOTHING_GIVEN);
      for (let s = 1; s <= steps; s++) {
        ctx = ctxOf({ playerId: player, guest: false }, now + (600_000 * s) / steps, 0, 0, NOTHING_GIVEN);
        while (held.run(ctx, () => true));
      }
      return hash(held.open(ctx).text());
    };
    const [one, kept] = [ran(1), ran(600)];
    if (one !== kept) apart++;
    console.log(JSON.stringify({ yard, same: one === kept }));
  }
  console.log(`${members.length} yards run 10 minutes at once and in 600 steps of a second: ${apart} apart`);
  process.exit(0);
}

const jobs: (JobTimes & { readonly t: number })[] = [];
// Production's own keeping, and what was written and asked of the catch-up workers, each with its moment.
const KEPT = tending.KeptLive.defaultValue();
const writes: number[] = [];
const workerJobs: number[] = [];
const clock = {
  get now() {
    return Date.now();
  },
};
const leaf = testLeaf(
  clock,
  fakeBackend().fetcher,
  { playWorkers: 1 },
  {
    meter: (times) => void jobs.push({ ...times, t: Date.now() }),
    ...(KEPT === null ? {} : { keptLive: KEPT }),
    play: (real) => ({
      ...real,
      write: (...args) =>
        Effect.andThen(
          Effect.sync(() => void writes.push(Date.now())),
          real.write(...args),
        ),
    }),
    catchup: (real) =>
      real &&
      slicesWatched(real, (_ask, slice) =>
        Effect.andThen(
          Effect.sync(() => void workerJobs.push(Date.now())),
          slice,
        ),
      ),
  },
);
for (const { text, player } of members)
  // oxlint-disable-next-line no-await-in-loop -- one row after another
  await leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at)
      VALUES (${player}, 'works', 1, ${text}, ${now}, ${now + tending.TEND_AFTER})
    `,
  );
const sweepEvery = "TEND_EVERY" in tending ? 10_000 : 60_000;
const run = <A>(effect: Effect.Effect<A, never, Play>) => leaf.run(effect);
const ends = now + seconds * 1000;
const sweeping = (async () => {
  for (let at = now + sweepEvery; at < ends; at += sweepEvery) {
    // oxlint-disable-next-line no-await-in-loop -- a sweep at each mark
    await Bun.sleep(at - Date.now());
    void run(Play.use((play) => Effect.flatten(play.tend([GAMES.works]))));
  }
})();
const member = async ({ player }: { readonly player: (typeof members)[number]["player"] }) => {
  const as = { playerId: player, guest: false };
  await Bun.sleep(Math.random() * 10_000);
  await run(Play.use((play) => play.open(as, GAMES.works)));
  while (Date.now() < ends - 30_000) {
    // oxlint-disable-next-line no-await-in-loop -- a member's page waits between batches
    await Bun.sleep(5000 + Math.random() * 25_000);
    // One in five times the member goes away for a minute or two, then opens the Works again.
    const away = Math.random() < 0.2;
    // oxlint-disable-next-line no-await-in-loop -- away, then back
    if (away) await Bun.sleep(Math.min(60_000 + Math.random() * 60_000, ends - Date.now()));
    if (Date.now() >= ends - 5000) break;
    // oxlint-disable-next-line no-await-in-loop -- one call at a time, as a page makes them
    if (away) await run(Play.use((play) => play.open(as, GAMES.works)));
    // oxlint-disable-next-line no-await-in-loop -- one call at a time, as a page makes them
    else await run(Play.use((play) => play.send(as, GAMES.works, [])));
  }
};
await Promise.all([sweeping, ...members.map(member)]);
await Bun.sleep(Math.max(0, ends - Date.now()));

const after = jobs.filter((job) => job.t > now + 60_000);
const said = (kind: string, only?: string) => {
  const of = after.filter((job) => job.kind === kind && (only === undefined || job.player === only));
  if (of.length === 0) return `${kind}${only ? " (dearest)" : ""}: none`;
  const mean = (f: (j: JobTimes) => number) => (of.reduce((n, j) => n + f(j), 0) / of.length / 1000).toFixed(4);
  const over = (f: (j: JobTimes) => number) =>
    `${((100 * of.filter((j) => f(j) > 100).length) / of.length).toFixed(0)}%`;
  return `${kind}${only ? " (dearest)" : ""}: ${of.length} jobs, simulation mean ${mean((j) => j.simulated)} s (over 0.1 s ${over((j) => j.simulated)}), queue mean ${mean((j) => j.waited)} s (over 0.1 s ${over((j) => j.waited)}), behind mean ${mean((j) => j.behind)} s`;
};
console.log(`${members.length} yards, ${seconds} s, sweep every ${sweepEvery / 1000} s, jobs after the first minute:`);
for (const line of [said("batch"), said("open"), said("tend"), said("keep"), said("batch", dearest)]) console.log(line);
// The serving thread's simulation for keeping: every keep's, and each tend's but what the catch-up workers did for it.
const here = after
  .filter((job) => job.kind === "keep" || job.kind === "tend")
  .reduce((n, job) => n + job.simulated - job.byWorkers, 0);
const keptLately = new Set(jobs.filter((job) => job.kind === "keep" && job.t > ends - 10_000).map((job) => job.player));
console.log(
  `keeping and tends here: ${(here / ((ends - now - 60_000) / 1000)).toFixed(1)} ms of simulation a second; ${keptLately.size} of ${members.length} yards kept in the last 10 s`,
);
const window = (ends - now - 60_000) / 1000;
const rate = (at: readonly number[]) => (at.filter((t) => t > now + 60_000).length / window).toFixed(2);
console.log(`writes a second ${rate(writes)}, catch-up worker slices a second ${rate(workerJobs)}`);
await leaf.dispose();
process.exit(0);
