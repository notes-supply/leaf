/**
 * The page's worker for neighbours' yards (`now.ts`), built beside the page as `now.worker.js`:
 * brings a still on to Leaf's now (`bringOn`), one at a time, off the page's thread. It works in
 * slices of `SLICE_MS`, and between them hears the page, so a job the page drops (its still let go or
 * replaced) stops at the next slice, and the next job starts.
 *
 * Asked: `["bring", id, text, lands, ahead, rest]` (the still's state, the land records it names as
 * `[id, land]` pairs, how far Leaf's clock is ahead of this one, and how long to rest after each
 * slice, milliseconds: on a small device, half its time); `["drop", id]`.
 * Answers: `["brought", id, text | null, ticks, ms]`, the state brought on (null where it did not
 * read), the ticks it ran and the milliseconds it took.
 */
import { decode, encode, type Land, type Yard } from "@sequoia-leaf/factory";
import { Scope } from "@sequoia-leaf/kit/scope.ts";
import { workerSide } from "@sequoia-leaf/kit/worker.ts";

import { bringOn, SLICE_MS } from "./bring-on.ts";

/** A job asked for: its number, the state, its land records and Leaf's clock's lead. */
interface Job {
  readonly id: number;
  readonly text: string;
  readonly lands: Map<string, Land>;
  readonly ahead: number;
  readonly rest: number;
}

/** The jobs waiting, oldest first; the numbers dropped; whether one is in hand. */
const jobs: Job[] = [];
const dropped = new Set<number>();
const working = { now: false };

/** Whether a message's lands are `[id, land]` pairs. */
const isLands = (v: unknown): v is [string, Land][] =>
  Array.isArray(v) && v.every((p) => Array.isArray(p) && typeof p[0] === "string");

const answer = workerSide((said) => {
  if (!Array.isArray(said)) return;
  const [what, id, text, lands, ahead, rest] = said;
  if (what === "drop" && typeof id === "number") dropped.add(id);
  if (what !== "bring" || typeof id !== "number" || typeof text !== "string" || typeof ahead !== "number") return;
  if (!isLands(lands)) return;
  jobs.push({ id, text, lands: new Map(lands), ahead, rest: typeof rest === "number" ? rest : 0 });
  if (!working.now) void work();
});

/** The worker's own timers. */
const turns = new Scope();

/** A turn of the worker, resting `ms`: the page's messages are heard between slices. */
const aTurn = (ms: number): Promise<void> => new Promise((done) => void turns.after(ms, done));

/** Brings on each job waiting in turn, a slice at a time. */
async function work(): Promise<void> {
  const job = jobs.shift();
  working.now = job !== undefined;
  if (job === undefined) return;
  await bring(job);
  return work();
}

async function bring(job: Job): Promise<void> {
  const began = performance.now();
  const y = decode(job.text, job.lands);
  if (y === null) {
    answer(["brought", job.id, null, 0, 0]);
    return;
  }
  const from = y.tick;
  if (await slices(job, y, (): number => Date.now() + job.ahead))
    answer(["brought", job.id, encode(y), y.tick - from, performance.now() - began]);
}

/** Slices of a job until it is brought (true) or dropped (false), the page heard between each. */
async function slices(job: Job, y: Yard, now: () => number): Promise<boolean> {
  if (dropped.delete(job.id)) return false;
  const until = performance.now() + SLICE_MS;
  if (bringOn(y, now, () => performance.now() < until)) return true;
  await aTurn(job.rest);
  return slices(job, y, now);
}
