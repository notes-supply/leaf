/**
 * The watch of a neighbour's yard you walk into (`watched.ts`), driven by thousands of random orders
 * of what may come to it, against a stand-in Leaf that keeps the owner's yard (`test/owner.ts`) and
 * tells the page as Leaf's stream does: Leaf's word that it watches a room, each batch to the room it
 * watched as it was made, its word that their yard changed (by a command or with nothing to replay);
 * a still read by Leaf as it is asked, or again at a later moment before it is answered, and answered
 * or failed, in any order; a stream opened again (what was on its way lost, Leaf's word again); stepping
 * out and in again (a newer watch), so a watch's still may come after a newer watch began ("A then B
 * before A answers"); each answer of the watch in hand brought on to now by the page's own queue
 * (`now.ts`, first of all), its worker answering at a moment of its own; the owner building, and time
 * going by, a few seconds or a minute and more.
 *
 * Beside it your own yard runs as the page's does (a grower and a launch pad, counted by the page),
 * and after every event:
 *
 * 1. The copy at its revision is Leaf's state at that revision, run on to the copy's tick; a copy
 *    followed is never at a revision under one Leaf said their yard changed to; and a watch that is
 *    not following has its still asked: one on its way, or one due within the page's backoff.
 * 2. An idle owner's yard moves on with time: whatever yard of theirs is shown runs a tick a tick of
 *    the page's time, but for the half second to three it holds back for Leaf's word.
 * 3. Nothing of a let-go watch is ever shown: only the newest watch puts a still in the store; nothing
 *    of its answer is handed on to be brought on to now; the watch in hand's still is never dropped
 *    for another's; and a watch let go while its still is brought on frees the one worker at once.
 * 4. Your own yard is as if no neighbour existed: its state, its counts, its news (what the page
 *    sounds) and its launches and the page's sparks (its effects) are, after each event, what they are
 *    after the same events with no neighbour at all.
 */
import { afterEach, expect, test } from "bun:test";

import { playerId, visitRoom } from "@sequoia-leaf/core";
import { check, clockOf, drain, encode, FACTORY, item, stillAt, TICK_MS, type Yard } from "@sequoia-leaf/factory";
import { bareYard, fill, ONE, put, pylons, rocketPad, THREE, TWO } from "@sequoia-leaf/factory/test/launch.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";
import { STREAM_BACKOFF } from "@sequoia-leaf/kit/net.ts";

import { ctx } from "../../test/fake-leaf.ts";
import { aNeighbour, type Batch, freeTiles, readBack, runTo } from "../../test/owner.ts";
import { runOn } from "../catch-up.ts";
import { watchEars } from "../figure/out.ts";
import { VISIT_HOLD, VISIT_SLACK } from "../following.ts";
import { bits, floaters, rings, risenFor } from "../fx.ts";
import { countedAt } from "../grown.ts";
import { padCounted } from "../pads.ts";
import { ctxAt } from "./bring-on.ts";
import type { StillDrawn } from "./drawn.ts";
import { Bringing } from "./now.ts";
import { byTheRules, runNeighbours } from "./run.ts";
import { type Fetched, moveWatch, walkedIn, type Watched, type WatchNet } from "./watched.ts";

const NEIGHBOUR = "20000000-0000-0000-0000-0000000000a1";
const ME = "30000000-0000-0000-0000-0000000000b2";
const THEIRS = visitRoom("works", playerId(NEIGHBOUR));
const OWN = visitRoom("works", playerId(ME));
const TO = { site: 7, owner: NEIGHBOUR };
/** The page's view: their yard lies in it. */
const VIEW = { x: -1e9, y: -1e9, w: 2e9, h: 2e9 };
/** How many orders, and how many events each. */
const ORDERS = 8;
const EVENTS = 500;
/** The longest a watch not following may go with no still asked: the page's longest backoff, and a frame. */
const ASKED_WITHIN = STREAM_BACKOFF.most * (1 + STREAM_BACKOFF.jitter) + 2000;
/** The most a shown yard may fall behind the page's time: the most a copy holds back, and the slack. */
const BEHIND_MOST = VISIT_HOLD.most + VISIT_SLACK + 2;

const was = performance.now.bind(performance);
afterEach(() => {
  performance.now = was;
  walkedIn.now = null;
});

/**
 * What may come to the watch, and how often in a hundred, by the kind of Leaf an order has (one in
 * three each): a plain one; a flaky one, whose fetches fail far more often than not; and one that
 * changes yards with nothing to replay (an outpost taken, a route joined) while fetches wait.
 */
const EVENTS_BY = (kind: number): readonly (readonly [Event, number])[] =>
  kind === 2
    ? [
        ["frame", 24],
        ["away", 2],
        ["build", 4],
        ["untold", 9],
        ["deliver", 23],
        ["brought", 6],
        ["read", 3],
        ["still", 6],
        ["failure", 2],
        ["reconnect", 2],
        ["out", 3],
        ["in", 16],
      ]
    : [
        ["frame", 24],
        ["away", 2],
        ["build", 12],
        ["untold", 3],
        ["deliver", 21],
        ["brought", 6],
        ["read", 7],
        ["still", kind === 1 ? 3 : 9],
        ["failure", kind === 1 ? 11 : 5],
        ["reconnect", 2],
        ["out", 3],
        ["in", 6],
      ];
type Event =
  | "frame"
  | "away"
  | "build"
  | "untold"
  | "deliver"
  | "brought"
  | "read"
  | "still"
  | "failure"
  | "reconnect"
  | "out"
  | "in";

/** A seeded run of random numbers from 0 to 1 (mulberry32). */
function numbers(seed: number): () => number {
  const s = { n: seed >>> 0 };
  return () => {
    s.n = (s.n + 0x6d2b79f5) >>> 0;
    let t = s.n;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** An order of events, each with a number for its choices. */
function anOrder(seed: number): { readonly e: Event; readonly k: number }[] {
  const next = numbers(seed);
  const by = EVENTS_BY(seed % 3);
  return Array.from({ length: EVENTS }, () => {
    const roll = next() * 100;
    const sum = { n: 0 };
    const e =
      by.find(([, w]) => {
        sum.n += w;
        return sum.n > roll;
      })?.[0] ?? "frame";
    return { e, k: Math.floor(next() * 1e9) };
  });
}

/** A frame's milliseconds: a few seconds at most, or, away, a minute and more. */
const frameMs = (e: Event, k: number): number => (e === "away" ? 20_000 + (k % 70_000) : 50 + (k % 1950));

/** Your own yard: a grower fed and a pad launching test rockets, both counted by the page; their tiles, and its news so far. */
function ownYard() {
  const y = bareYard(32, 30, [27, 25]);
  const pad = rocketPad(y);
  for (const n of [ONE, TWO, THREE]) fill(y, pad, n, 400);
  must(y, { do: "recipe", x: 14, y: 14, item: "testrocket", was: "rocket" });
  const grower = put(y, "grower", [5, 6], 0);
  for (const n of [item("crystal"), item("feed")]) fill(y, grower, n, 400);
  pylons(y);
  return { y, pad, grower, from: y.tick, news: [] as string[] };
}
type Own = ReturnType<typeof ownYard>;

/** A frame of your own yard at `ms`, as the page runs it (`runOn`, which counts): its news kept. */
function ownFrame(o: Own, ms: number): void {
  runOn(o.y, o.from + Math.floor(ms / TICK_MS), Number.POSITIVE_INFINITY);
  for (const n of drain(o.y)) o.news.push(n.kind);
}

/** What is seen and heard of your own yard at `ms`: its state, counts, news, launch and the page's sparks. */
const ownSeen = (o: Own, ms: number): string =>
  JSON.stringify({
    tick: o.y.tick,
    check: check(o.y),
    grower: countedAt(o.y, o.grower),
    pad: padCounted(o.y, o.pad),
    news: o.news,
    rising: risenFor(o.y, o.pad, ms / 1000, 3),
    fx: [bits.length, floaters.length, rings.length],
  });

/** What Leaf's stream tells the page, in order. */
type Frame =
  | { readonly t: "watching"; readonly room: string }
  | { readonly t: "did"; readonly room: string; readonly batch: Batch }
  | { readonly t: "changed"; readonly room: string; readonly rev: number };

/** A fetch on its way: whose (the watch that asked), how it comes, and the still Leaf read for it. */
interface Asked {
  readonly by: { w: Watched | null; working: Yard | null };
  readonly done: (got: Fetched | null) => void;
  read: { yard: Yard; rev: number };
  /** Whether the watch that asked is still the one in hand, as it says when its answer comes (`WatchNet.fetch`). */
  readonly mine: () => boolean;
}

/** The page, Leaf and the owner in one: what each event does, and the checks after it. */
class World {
  ms = 0;
  inside = false;
  readonly n = aNeighbour({ rich: true });
  readonly tiles = freeTiles(this.n.leaf, 12);
  readonly built = new Set<number>();
  /** Leaf's side: the room it watches for this page, and the frames on their way. */
  leafWatches: string | null = OWN;
  stream: Frame[] = [];
  readonly asked: Asked[] = [];
  /** When each watch last had a fetch on its way or come. */
  readonly lastAsked = new Map<Watched, number>();
  readonly nets: { w: Watched | null; working: Yard | null }[] = [];
  /** Whose each job the page's queue was given is, by its number less one. */
  readonly jobs: (Watched | null)[] = [];
  readonly broken: string[] = [];
  /** The newest revision Leaf said each watch's yard changed to, while it watched. */
  readonly told = new Map<Watched, number>();
  /** Leaf's state at the copy's revision, run on as the copy runs (`copyIsLeafs`). */
  leafs: { rev: number; yard: Yard } | null = null;
  /**
   * The page's bringing on to now (`now.ts`), as `neighbours.ts` hands it a watch's still (first of
   * all), its worker stood in: what it is sent, how it answers, and the watches whose still it holds.
   */
  readonly sent: unknown[][] = [];
  readonly answered = new Set<number>();
  readonly worker = { heard: (_said: unknown): void => {} };
  readonly bringing = new Bringing({
    leafNow: () => ctx().now + this.ms,
    lands: () => new Map(),
    rest: () => 0,
    worker: (heard) => {
      this.worker.heard = heard;
      return { send: (m) => void (Array.isArray(m) && this.sent.push(m)) };
    },
  });
  readonly inBring = new Set<Watched>();
  readonly ears = watchEars(OWN, () => {});
  readonly room = {
    watch: (r: string | null): void => {
      this.leafWatches = r;
      if (r !== null) this.stream.push({ t: "watching", room: r });
    },
  };
  /** Their yard as the store holds it, who put it, and its tick and the page's time when it began to be counted. */
  shown: { yard: Yard; by: Watched | null; tick: number; at: number };
  drawn: StillDrawn;

  constructor() {
    const first = this.n.still().yard;
    this.shown = { yard: first, by: null, tick: first.tick, at: 0 };
    this.drawn = drawnOf(first);
  }

  /** What a watch asks of the page: a fetch on its way, a still put in the store as their yard. */
  readonly net = (): WatchNet => {
    const by: { w: Watched | null; working: Yard | null } = { w: null, working: null };
    this.nets.push(by);
    return {
      fetch: (mine) =>
        new Promise((done) => {
          // Leaf reads it as it is asked: what changes after is not in it, unless Leaf reads it again (`read`).
          this.asked.push({ by, done, read: this.n.still(), mine });
          if (by.w) this.lastAsked.set(by.w, this.ms);
        }),
      put: (still) => {
        if (by.w === null || by.w !== walkedIn.now) this.broken.push(`a still put by a watch let go, at ${this.ms} ms`);
        this.show(still.yard, by.w);
        return true;
      },
      drop: () => {},
      // As the page's: letting the watch go drops its still's job, waiting or in hand.
      letGo: () => {
        if (by.working !== null) this.bringing.forget(by.working);
        by.working = null;
      },
    };
  };

  show(yard: Yard, by: Watched | null): void {
    this.shown = { yard, by, tick: yard.tick, at: this.ms };
    this.drawn = drawnOf(yard);
  }

  /** The watch moved as you are inside or out (`stepWatch`); the watch made is the newest net's. */
  move(): void {
    const had = walkedIn.now;
    moveWatch(this.inside ? TO : null, this.room, ME, () => false, this.net, this.ms);
    const made = walkedIn.now;
    const net = this.nets.at(-1);
    if (made !== had && made !== null && net) {
      net.w = made;
      this.lastAsked.set(made, this.ms);
    }
  }

  /** A frame `dt` on: the watch moved, a fetch due made, their yard run on by its source. */
  frame(dt: number): void {
    const before = this.shown.yard.tick;
    this.ms += dt;
    performance.now = () => this.ms;
    this.move();
    walkedIn.now?.step(this.ms);
    const w = walkedIn.now;
    runNeighbours(
      [this.drawn],
      VIEW,
      this.ms,
      () => this.ms,
      () => (w?.heard ? w.source : byTheRules),
    );
    // A page put away (more than two seconds): any running yard goes on from where it stood.
    if (dt > 2000) Object.assign(this.shown, { tick: before, at: this.ms });
  }

  /** The owner builds a crate on a free tile, or takes one away: a batch, told if Leaf watches their room. */
  build(k: number): void {
    const t = k % this.tiles.length;
    const p = this.tiles[t] ?? { x: 0, y: 0 };
    const c = this.built.has(t) ? { do: "remove", ...p } : { do: "build", kind: "crate", dir: 0, ...p };
    if (this.built.has(t)) this.built.delete(t);
    else this.built.add(t);
    const batch = this.n.batch(this.ms, [c]);
    if (this.leafWatches === THEIRS) this.stream.push({ t: "did", room: THEIRS, batch });
  }

  /** Leaf changes their yard and tells no batch of it, only that it changed. */
  untold(k: number): void {
    const t = k % this.tiles.length;
    const p = this.tiles[t] ?? { x: 0, y: 0 };
    const c = this.built.has(t) ? { do: "remove", ...p } : { do: "build", kind: "crate", dir: 0, ...p };
    if (this.built.has(t)) this.built.delete(t);
    else this.built.add(t);
    const rev = this.n.untold(this.ms, c);
    if (this.leafWatches === THEIRS) this.stream.push({ t: "changed", room: THEIRS, rev });
  }

  /** The next frame of Leaf's stream reaches the page's ears. */
  deliver(): void {
    const f = this.stream.shift();
    if (!f || f.room === OWN) return;
    const w = walkedIn.now;
    if (f.t === "changed" && w?.heard && f.room === w.room) this.told.set(w, Math.max(this.told.get(w) ?? 0, f.rev));
    if (f.t === "watching") this.ears.watching?.(f.room);
    else if (f.t === "changed") this.ears.changed?.(f.rev, f.room);
    else this.ears.did?.(f.batch.rev, f.batch.did, f.batch.after, undefined, f.room);
  }

  /** Leaf reads the still for a fetch on its way again, later, as it keeps it now. */
  read(k: number): void {
    const a = this.asked[k % Math.max(1, this.asked.length)];
    if (a) a.read = this.n.still();
  }

  /** A fetch on its way comes: the still Leaf read for it, or none. */
  async answer(k: number, ok: boolean): Promise<void> {
    const [a] = this.asked.splice(k % Math.max(1, this.asked.length), 1);
    if (!a) return;
    const got = a.read;
    const fetched = { still: { tag: `t${got.rev}`, yard: got.yard, lands: [] }, rev: got.rev };
    if (a.by.w) this.lastAsked.set(a.by.w, this.ms);
    // As `neighbours.ts` hands it on: only the answer of the watch in hand is brought on to now, first of all.
    if (!ok || !a.mine()) a.done(ok ? fetched : null);
    else this.bringOn(a, fetched);
    await new Promise((done) => setTimeout(done, 0));
  }

  /** A watch's still handed on to be brought on to now; the watch in hand's never dropped for another's. */
  bringOn(a: Asked, fetched: Fetched): void {
    const w = a.by.w;
    if (w === null || w !== walkedIn.now)
      this.broken.push(`a still handed on for a watch not in hand, at ${this.ms} ms`);
    if (w !== null) this.inBring.add(w);
    a.by.working = fetched.still.yard;
    this.jobs.push(w);
    void this.bringing
      .bring(fetched.still.yard, true, () => Number.NEGATIVE_INFINITY)
      .then((to) => {
        if (w !== null) this.inBring.delete(w);
        if (to === null && w !== null && w === walkedIn.now && w.state !== "let go")
          this.broken.push(`the watch in hand's still was dropped for another's, at ${this.ms} ms`);
        a.done(
          to === null
            ? null
            : {
                still: { ...fetched.still, yard: to },
                rev: fetched.rev,
                lead: clockOf(to, ctx().now + this.ms) - to.tick,
              },
        );
        return to;
      });
    this.bringing.step(0);
  }

  /** The worker answers the job in hand: its still brought on to Leaf's clock now, by the rules' own calls. */
  async brought(): Promise<void> {
    this.bringing.step(0);
    const job = this.sent.findLast((m) => m[0] === "bring" && !this.answered.has(Number(m[1])));
    if (!job || this.sent.some((m) => m[0] === "drop" && m[1] === job[1])) return;
    const id = Number(job[1]);
    this.answered.add(id);
    const y = readBack(String(job[2]), this.n.lands);
    FACTORY.advance(y, ctxAt(ctx().now + this.ms));
    this.worker.heard(["brought", id, encode(y), 0, 0]);
    await new Promise((done) => setTimeout(done, 0));
    this.bringing.step(0);
  }

  /** The stream is opened again: what was on its way is lost, and Leaf says again which room it watches. */
  reconnect(): void {
    this.stream = this.leafWatches === null ? [] : [{ t: "watching", room: this.leafWatches }];
  }

  async on(e: Event, k: number): Promise<void> {
    if (e === "frame" || e === "away") this.frame(frameMs(e, k));
    else if (e === "build") this.build(k);
    else if (e === "untold") this.untold(k);
    else if (e === "deliver") this.deliver();
    else if (e === "read") this.read(k);
    else if (e === "brought") await this.brought();
    else if (e === "still" || e === "failure") await this.answer(k, e === "still");
    else if (e === "reconnect") this.reconnect();
    else {
      this.inside = e === "in";
      this.move();
    }
  }
}

/** A still as the scene draws it, at the country's corner. */
const drawnOf = (yard: Yard): StillDrawn => ({
  yard,
  at: { x: 0, y: 0 },
  t: 0,
  lead: 0,
  runs: false,
  art: null,
  tag: "",
});

/** 1: the copy at its revision is Leaf's state then, never under a change Leaf told, and a watch not following has its still asked. */
function copyIsLeafs(s: World): void {
  const w = walkedIn.now;
  const c = w?.copy;
  if (w?.state === "following" && c) expect(c.rev).toBeGreaterThanOrEqual(s.told.get(w) ?? 0);
  if (w?.state === "following" && c && c.yard === s.shown.yard) {
    const kept = s.n.kept.get(c.rev);
    if (kept === undefined) throw new Error(`no state kept at ${c.rev}`);
    if (s.leafs?.rev !== c.rev || s.leafs.yard.tick > c.yard.tick)
      s.leafs = { rev: c.rev, yard: readBack(kept, s.n.lands) };
    expect([c.rev, check(c.yard)]).toEqual([c.rev, check(runTo(s.leafs.yard, c.yard.tick))]);
  }
  if (w?.heard && w.state !== "following" && !s.asked.some((a) => a.by.w === w) && !s.inBring.has(w))
    expect(s.ms - (s.lastAsked.get(w) ?? 0)).toBeLessThanOrEqual(ASKED_WITHIN);
}

/** 3: the one worker is never held for a watch let go: the job in hand is a watch's in hand, or none. */
function workerFree(s: World): void {
  const inHand = s.sent.findLast((m) => m[0] === "bring" && !s.answered.has(Number(m[1])));
  if (!inHand || s.sent.some((m) => m[0] === "drop" && m[1] === inHand[1])) return;
  const w = s.jobs[Number(inHand[1]) - 1];
  if (w?.state === "let go") s.broken.push(`the worker held for a watch let go, at ${s.ms} ms`);
}

/** 2: their yard shown moves on with the page's time, short of where it stands still. */
function movesOn(s: World): void {
  const { yard, tick, at } = s.shown;
  if (yard.tick >= stillAt(yard)) return;
  expect(yard.tick).toBeGreaterThanOrEqual(tick + Math.floor((s.ms - at) / TICK_MS) - BEHIND_MOST);
}

/** One order, its events one at a time: after each, the four checks. */
async function drive(seed: number): Promise<void> {
  const order = anOrder(seed);
  // Your own yard alone, the same events and no neighbour: what is seen of it after each.
  const lone = ownYard();
  const clock = { ms: 0 };
  const alone = order.map(({ e, k }) => {
    if (e === "frame" || e === "away") {
      clock.ms += frameMs(e, k);
      ownFrame(lone, clock.ms);
    }
    return ownSeen(lone, clock.ms);
  });
  const s = new World();
  const own = ownYard();
  await order.reduce(async (before, { e, k }, i) => {
    await before;
    await s.on(e, k);
    if (e === "frame" || e === "away") ownFrame(own, s.ms);
    copyIsLeafs(s);
    movesOn(s);
    workerFree(s);
    expect(s.broken).toEqual([]);
    expect(ownSeen(own, s.ms)).toBe(alone[i] ?? "");
  }, Promise.resolve());
  walkedIn.now = null;
}

test(`a watch driven by ${ORDERS} random orders of ${EVENTS} events each: the copy is Leaf's, an idle yard moves on, nothing of a watch let go is shown, and your own yard is as if no neighbour existed`, async () => {
  await Array.from({ length: ORDERS }, (_, k) => k + 1).reduce(async (before, seed) => {
    await before;
    await drive(seed);
  }, Promise.resolve());
}, 300_000);
