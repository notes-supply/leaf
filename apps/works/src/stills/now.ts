/**
 * Neighbours' yards as they are now (`docs/COUNTRY.md` 11). A still is a yard as Leaf last kept it,
 * at its owner's last command: for an owner away a while, long ago. Leaf brings it on only when they
 * come back, by its rules; the page has the same rules, so it brings each still it shows on to Leaf's
 * now itself (`bringOn`, the same calls), off the frame, and the yard stands as its still until then,
 * then runs from now. What it reaches is what Leaf reaches when its owner comes back, so their first
 * command changes nothing to be seen.
 *
 * - **Where:** in one worker beside the page (`now.worker.ts`), one yard at a time; where the browser
 *   starts none, on the page in slices of `BRING_MS` a frame.
 * - **Which first:** the yard you walked into (`first`), then the one nearest the view (`far`, asked
 *   as each job starts, so the order follows the view).
 * - **What a job costs:** a tick of a large real yard is 40 to 135 µs in a worker, so at the away
 *   limit (24 to 48 hours of ticks, 864,000 to 1,728,000) a minute or two on a desktop and a few on a
 *   phone; an owner away an hour, a few seconds. The worker holds one yard at a time, 6 to 8 MB.
 * - **Let go part way:** a still let go or replaced while its job waits or runs (`forget`) has its job
 *   dropped by its number; what comes back for a number no longer asked is let go.
 */
import { decode, encode, type Land, landsNamed, type Yard } from "@sequoia-leaf/factory";
import { outside } from "@sequoia-leaf/kit/net.ts";
import { leafClock } from "@sequoia-leaf/kit/realtime.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { type PageWorker, startWorker } from "@sequoia-leaf/kit/worker.ts";

import { bringOn, SLICE_MS } from "./bring-on.ts";

/** The most milliseconds a frame spends bringing a yard on where the page has no worker. */
export const BRING_MS = 2;

/** A yard asked for brought to now: its number, the still's yard, whether it comes first, how far from the view, and who hears it. */
interface Job {
  readonly id: number;
  readonly from: Yard;
  readonly first: boolean;
  readonly far: () => number;
  readonly done: (to: Yard | null) => void;
  /** On the page without a worker: the copy being brought on. */
  copy: Yard | null;
}

/** What bringing yards on asks of the page: Leaf's clock now (milliseconds), the land records a state names, its worker, and how long the worker rests after each slice (ms). */
export interface NowNet {
  leafNow(): number;
  rest(): number;
  lands(ids: readonly string[]): Map<string, Land>;
  worker(heard: (said: unknown) => void, failed: () => void): PageWorker | null;
}

/** The page's own: Leaf's clock as the page last heard it, its held land records, and `now.worker.js` beside it. */
export const pageNow = (s: Scope, held: ReadonlyMap<string, Land>): NowNet => ({
  leafNow: () => leafClock(outside.now()),
  lands: (ids) =>
    new Map(
      ids.flatMap((id): [string, Land][] => {
        const land = held.get(id);
        return land === undefined ? [] : [[id, land]];
      }),
    ),
  worker: (heard, failed) => startWorker("now", s, heard, failed),
  // A device of four cores or fewer (a phone) gives the worker half a core: it rests after each slice as long as the slice ran.
  rest: () => (typeof navigator !== "undefined" && (navigator.hardwareConcurrency || 2) <= 4 ? SLICE_MS : 0),
});

export class Bringing {
  readonly #net: NowNet;
  readonly #waiting: Job[] = [];
  #inHand: Job | null = null;
  /** The worker, once started; null where the browser starts none (or it failed): the page does the work. */
  #worker: PageWorker | null | undefined = undefined;
  #next = 1;
  /** Yards brought and asked for, for a review page. */
  readonly counts = { asked: 0, brought: 0, dropped: 0, ticks: 0, ms: 0 };

  constructor(net: NowNet) {
    this.#net = net;
  }

  /**
   * Asks for a still's yard brought to now: gives a yard of its own, brought on; or null where the
   * still is let go first (`forget`). `first`: the yard you walked into; `far`: how far from the view.
   */
  bring(from: Yard, first: boolean, far: () => number): Promise<Yard | null> {
    this.counts.asked++;
    // The yard you walked into is one at a time: a newer watch's still drops an older one's.
    if (first) for (const j of [...this.#waiting, this.#inHand]) if (j?.first === true) this.forget(j.from);
    return new Promise((done) => {
      this.#waiting.push({ id: this.#next++, from, first, far, done, copy: null });
    });
  }

  /** Leaf's clock now, milliseconds, as the page has it. */
  leafNow(): number {
    return this.#net.leafNow();
  }

  /** A still let go or replaced (`from`, its yard): its job dropped by its number, and nothing of it kept. */
  forget(from: Yard): void {
    const k = this.#waiting.findIndex((j) => j.from === from);
    if (k >= 0) this.#end(this.#waiting.splice(k, 1)[0], null);
    const j = this.#inHand;
    if (j?.from !== from) return;
    this.#worker?.send(["drop", j.id]);
    this.#inHand = null;
    this.#end(j, null);
  }

  /** A frame (`until`: the most of the page's own time it may spend here, without a worker): the next job begun, or the page's in hand brought on. */
  step(until: number): void {
    if (this.#inHand === null) this.#begin();
    const j = this.#inHand;
    if (j === null || j.copy === null) return;
    if (
      !bringOn(
        j.copy,
        () => this.#net.leafNow(),
        () => performance.now() < until,
      )
    )
      return;
    this.#inHand = null;
    this.#end(j, j.copy);
  }

  /** The next job, the yard you walked into first and then the nearest the view: to the worker, or brought on here. */
  #begin(): void {
    if (this.#waiting.length === 0) return;
    const order = this.#waiting.map((j) => ({ j, far: j.first ? Number.NEGATIVE_INFINITY : j.far() }));
    const next = order.reduce((a, b) => (b.far < a.far ? b : a)).j;
    this.#waiting.splice(this.#waiting.indexOf(next), 1);
    this.#inHand = next;
    const text = encode(next.from);
    const lands = this.#net.lands(landsNamed(text));
    const w = this.#workerOf();
    const ahead = this.#net.leafNow() - Date.now();
    if (w !== null) w.send(["bring", next.id, text, [...lands], ahead, this.#net.rest()]);
    else next.copy = decode(text, lands);
  }

  /** The worker, started at the first job; null once it has failed. */
  #workerOf(): PageWorker | null {
    this.#worker ??= this.#net.worker(
      (said) => this.#heard(said),
      () => this.#failed(),
    );
    return this.#worker;
  }

  /** The worker's answer: the yard brought on, for the number in hand; one for a number no longer asked is let go. */
  #heard(said: unknown): void {
    if (!Array.isArray(said) || said[0] !== "brought") return;
    const [, id, text, ticks, ms] = said;
    const j = this.#inHand;
    if (j === null || j.id !== id) return;
    this.#inHand = null;
    if (typeof ticks === "number" && typeof ms === "number")
      Object.assign(this.counts, { ticks: this.counts.ticks + ticks, ms: this.counts.ms + ms });
    const lands = typeof text === "string" ? this.#net.lands(landsNamed(text)) : null;
    this.#end(j, lands === null || typeof text !== "string" ? null : decode(text, lands));
  }

  /** The worker failed: the page brings the job in hand, and every one after, on itself. */
  #failed(): void {
    this.#worker = null;
    const j = this.#inHand;
    if (j === null || j.copy !== null) return;
    const text = encode(j.from);
    j.copy = decode(text, this.#net.lands(landsNamed(text)));
  }

  #end(j: Job | undefined, to: Yard | null): void {
    if (j === undefined) return;
    if (to === null) this.counts.dropped++;
    else this.counts.brought++;
    j.done(to);
  }
}
