/**
 * Walking into a neighbour's yard (`watched.ts`): their running copy follows Leaf's word, joined to
 * its still by revision. A stand-in Leaf keeps the owner's whole state with the real rules and does
 * the owner's commands as the play service does (`test/owner.ts`), each batch at the next revision.
 * `watch-orders.test.ts` drives the watch with thousands of random orders of what may come to it.
 *
 * - The still is fetched only once Leaf says it watches their room, and fresh.
 * - Every batch above the still's revision is done, one at the still's own tick too; one left out asks
 *   for the still again.
 * - An idle owner's yard runs on by its own clock from the moment its still is taken.
 * - A fetch that fails is asked again after backing off, and at most `TRIES` times.
 * - Only the newest watch's still is taken: one that comes for a watch let go is let go too.
 * - A batch is given only to the room it names: one for a room no longer watched reaches nobody, and
 *   your own yard hears only its own room.
 * - The room is their visit's, so a build at their outpost keeps the copy Leaf's.
 * - A plot their owner buys lays their ground again (its tag changes).
 */
import { afterEach, describe, expect, test } from "bun:test";

import { playerId, visitRoom } from "@sequoia-leaf/core";
import { check, encode, plotState, TICK_MS, type Yard } from "@sequoia-leaf/factory";
import { bought, walked } from "@sequoia-leaf/factory/test/yards.ts";
import { backoff, pretend, STREAM_BACKOFF } from "@sequoia-leaf/kit/net.ts";

import { kindOn } from "../../test/fake-leaf.ts";
import { aNeighbour, freeTile, freeTiles, keptAt, OUTPOST } from "../../test/owner.ts";
import { watchEars } from "../figure/out.ts";
import { VISIT_HOLD } from "../following.ts";
import { Stills } from "./held.ts";
import { bringingCounts, fetchFresh, groundTagOf, watchNet } from "./neighbours.ts";
import { type Fetched, moveWatch, TRIES, walkedIn, Watched, type WatchNet } from "./watched.ts";

const NEIGHBOUR = "20000000-0000-0000-0000-0000000000a1";
const ME = "30000000-0000-0000-0000-0000000000b2";
const THEIRS = visitRoom("works", playerId(NEIGHBOUR));
const was = performance.now.bind(performance);
const undo = { now: (): void => {} };
afterEach(() => {
  performance.now = was;
  walkedIn.now = null;
  undo.now();
});

/** What a watch asks of a page whose fetches never come. */
const none = (): WatchNet => ({ fetch: () => Promise.resolve(null), put: () => true, drop: () => {}, letGo: () => {} });

/** A still as Leaf answers a fetch of it, with its revision. */
const answered = (got: { yard: Yard; rev: number }): Fetched => ({
  still: { tag: `t${got.rev}`, yard: got.yard, lands: [] },
  rev: got.rev,
});

/** Lets the fetches on their way come. */
const settled = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/** The page's clock at `ms`. */
const at = (ms: number): number => {
  performance.now = () => ms;
  return ms;
};

/** Frames of the page from `from` to `to` ms, every 100: the copy moved on by the watched source. */
function frames(w: Watched, copy: Yard, from: number, to: number): void {
  for (let ms = from; ms <= to; ms += 100) w.source(copy, 0, Number.POSITIVE_INFINITY, at(ms), () => ms);
}

/** The copy is Leaf's state: the same check as Leaf's at the copy's revision, run on to the copy's tick. */
function likeLeafs(w: Watched, n: ReturnType<typeof aNeighbour>): void {
  const c = w.copy;
  const kept = c === null ? undefined : n.kept.get(c.rev);
  if (!c || kept === undefined) throw new Error("no copy");
  expect(check(c.yard)).toBe(check(keptAt(kept, n.lands, c.yard.tick)));
}

/**
 * A watched neighbour whose fresh still is `taken` each time it is fetched, null for one that fails:
 * how many times it was, and what was put in the store and let go.
 */
function watching(taken: () => { yard: Yard; rev: number } | null) {
  const fetched = { n: 0, put: [] as Yard[], dropped: [] as Yard[] };
  const net: WatchNet = {
    fetch: () => {
      fetched.n++;
      const got = taken();
      return Promise.resolve(got && { still: { tag: "t", yard: got.yard, lands: [] }, rev: got.rev });
    },
    put: (still) => fetched.put.push(still.yard) > 0,
    drop: (still) => void fetched.dropped.push(still.yard),
    letGo: () => {},
  };
  return { w: new Watched(1, THEIRS, net), fetched };
}

describe("a neighbour's yard you walk into", () => {
  test("is fetched only once Leaf watches their room; a command at its still's own tick, heard after, is done: told by revision", async () => {
    const n = aNeighbour();
    const { w, fetched } = watching(n.still);
    expect(fetched.n).toBe(0);
    w.word(at(0));
    await settled();
    const copy = fetched.put[0];
    if (!copy) throw new Error("no still");
    // At the still's own tick, after it was taken.
    const spot = freeTile(n.leaf);
    const told = n.batch(0, [{ do: "build", kind: "crate", dir: 0, ...spot }]);
    w.did(told.rev, told.did, told.after, 0);
    frames(w, copy, 0, 2000);
    expect([fetched.n, w.state, kindOn(copy, spot)]).toEqual([1, "following", "crate"]);
    likeLeafs(w, n);
  });

  test("a batch left out asks for the still again, and the one fetched lets go of the batches it holds by revision", async () => {
    const n = aNeighbour();
    const { w, fetched } = watching(n.still);
    w.word(at(0));
    await settled();
    const first = n.batch(500, [{ do: "build", kind: "crate", dir: 0, ...freeTile(n.leaf) }]);
    const second = n.batch(900, [{ do: "build", kind: "crate", dir: 0, ...freeTile(n.leaf) }]);
    // The first never came: the second is one past it.
    w.did(second.rev, second.did, second.after, at(900));
    await settled();
    expect(fetched.n).toBe(2);
    const copy = fetched.put[1];
    if (!copy) throw new Error("no still");
    // The still fetched again holds both: the second, heard before it, is let go, and nothing is done twice.
    w.did(first.rev, first.did, first.after, at(1000));
    frames(w, copy, 1000, 3000);
    likeLeafs(w, n);
    expect(fetched.n).toBe(2);
  });

  test("an idle owner's yard runs on by its own clock from the moment its still is taken", async () => {
    const n = aNeighbour({ stage: "small" });
    const { w, fetched } = watching(n.still);
    w.word(at(0));
    await settled();
    const copy = fetched.put[0];
    if (!copy) throw new Error("no still");
    const from = copy.tick;
    // Ten seconds with no word from Leaf: it ran on all of them, but for the half second it holds back.
    frames(w, copy, 0, 10_000);
    expect(copy.tick - from).toBe(10_000 / TICK_MS - 5);
    likeLeafs(w, n);
  });

  test("a still brought on to now, Leaf's clock its lead ahead of it, is followed from Leaf's clock: its owner's next batch moves nothing at once", async () => {
    const n = aNeighbour({ rich: true });
    // Leaf's clock thirty ticks (its lead) ahead of the still's tick, as a still brought on to now stands (`now.ts`).
    const kept = n.still();
    const fetched = { put: [] as Yard[] };
    // Each still as Leaf keeps it now; the first as a still brought on to now comes, Leaf's lead short of its clock.
    const fetches = { n: 0 };
    const net: WatchNet = {
      fetch: () => {
        const got = fetches.n++ === 0 ? kept : n.still();
        return Promise.resolve({
          still: { tag: "t", yard: got.yard, lands: [] },
          rev: got.rev,
          lead: fetches.n === 1 ? 30 : 0,
        });
      },
      put: (still) => fetched.put.push(still.yard) > 0,
      drop: () => {},
      letGo: () => {},
    };
    const w = new Watched(1, THEIRS, net);
    w.word(at(0));
    await settled();
    const copy = fetched.put[0];
    if (!copy) throw new Error("no still");
    const steps: number[] = [];
    const frame = (ms: number): void => {
      const before = copy.tick;
      w.source(copy, 0, Number.POSITIVE_INFINITY, at(ms), () => ms);
      steps.push(copy.tick - before);
    };
    for (let ms = 0; ms <= 2000; ms += 100) frame(ms);
    // The owner builds: Leaf's clock as the batch tells it is the copy's already.
    const told = n.batch(2000 + 3000, [{ do: "build", kind: "crate", dir: 0, ...freeTile(n.leaf) }]);
    w.did(told.rev, told.did, told.after, at(2050));
    for (let ms = 2100; ms <= 6000; ms += 100) frame(ms);
    // A tick a frame, and one more as it makes up Leaf's lead down to its hold: never a jump.
    expect(Math.max(...steps)).toBeLessThanOrEqual(2);
    likeLeafs(w, n);
    // Leaf changes their yard and tells no batch of it (as an owner's page opening), then the owner builds:
    // a revision left out, so their still is fetched afresh, at Leaf's clock. Taken, it moves the copy no more than its hold.
    n.untold(6000 + 3000, { do: "build", kind: "crate", dir: 0, ...freeTiles(n.leaf, 2)[1] });
    const next = n.batch(6100 + 3000, [{ do: "build", kind: "crate", dir: 0, ...freeTiles(n.leaf, 3)[2] }]);
    w.did(next.rev, next.did, next.after, at(6100));
    await settled();
    const again = fetched.put.at(-1);
    if (!again || again === copy) throw new Error("not fetched afresh");
    const from = copy.tick;
    expect(Math.abs(again.tick - from)).toBeLessThanOrEqual(VISIT_HOLD.first + 2);
  });

  test("a fetch that fails is asked again after backing off as the page does, and at the fifth in vain the watch gives up till Leaf's word", async () => {
    const n = aNeighbour({ stage: "small" });
    const fails = { now: true };
    const { w, fetched } = watching(() => (fails.now ? null : n.still()));
    w.word(at(0));
    await settled();
    expect([fetched.n, w.state]).toEqual([1, "stale"]);
    // Not before the backoff's least wait; by its most.
    w.step(at(backoff(STREAM_BACKOFF, 1, 0) - 1));
    expect(fetched.n).toBe(1);
    const late = { ms: 0 };
    // Each try after the last has come, one at a time.
    await Array.from({ length: TRIES - 1 }, (_, k) => k + 1).reduce(async (before, k) => {
      await before;
      late.ms += backoff(STREAM_BACKOFF, k, 1);
      w.step(at(late.ms));
      await settled();
    }, Promise.resolve());
    expect([fetched.n, w.state, w.heard]).toEqual([TRIES, "failed", false]);
    w.step(at(late.ms + 600_000));
    expect(fetched.n).toBe(TRIES);
    // Leaf's word again (a new welcome) asks once more.
    fails.now = false;
    w.word(at(late.ms + 600_000));
    await settled();
    expect([fetched.n, w.state]).toEqual([TRIES + 1, "following"]);
  });

  test("only the newest watch's still is taken: one that comes for a watch let go is let go too, wherever it lands", async () => {
    const n = aNeighbour({ stage: "small" });
    const waits: ((got: Fetched | null) => void)[] = [];
    const put: number[] = [];
    const dropped: number[] = [];
    const net = (): WatchNet => ({
      fetch: () => new Promise((done) => void waits.push(done)),
      put: (still) => put.push(still.yard.tick) > 0,
      drop: (still) => void dropped.push(still.yard.tick),
      letGo: () => {},
    });
    const room = { watch: () => {} };
    const to = { site: 1, owner: NEIGHBOUR };
    moveWatch(to, room, ME, () => false, net, at(0));
    walkedIn.now?.word(0);
    // Out and in again: a newer watch, whose word and fetch come before the old one's still.
    moveWatch(null, room, ME, () => false, net, at(100));
    moveWatch(to, room, ME, () => false, net, at(200));
    walkedIn.now?.word(200);
    const still = (tick: number): Fetched => {
      const got = n.still();
      got.yard.tick = tick;
      return { still: { tag: "t", yard: got.yard, lands: [] }, rev: got.rev };
    };
    waits[1]?.(still(2));
    await settled();
    waits[0]?.(still(1));
    await settled();
    expect([put, dropped, walkedIn.now?.copy?.yard.tick]).toEqual([[2], [1], 2]);
  });

  test("a second change Leaf tells while a fresh still is on its way is reached: a still read before it is not followed, and is asked again", async () => {
    const n = aNeighbour({ rich: true });
    const [a, b] = freeTiles(n.leaf, 2);
    const waits: ((got: Fetched | null) => void)[] = [];
    const taken: number[] = [];
    const net: WatchNet = {
      fetch: () => new Promise((done) => void waits.push(done)),
      put: () => true,
      drop: () => {},
      letGo: () => {},
    };
    const w = new Watched(1, THEIRS, net);
    walkedIn.now = w;
    const ears = watchEars(visitRoom("works", playerId(ME)), () => {});
    ears.watching?.(THEIRS);
    waits[0]?.(answered(n.still()));
    await settled();
    taken.push(w.copy?.rev ?? -1);
    // Leaf changes their yard with nothing to replay (as an outpost taken), and says so: their still is asked again.
    ears.changed?.(n.untold(100, { do: "build", kind: "crate", dir: 0, ...a }), THEIRS);
    // Leaf reads that still, and then changes their yard again, and says so, before the still comes.
    const read = n.still();
    ears.changed?.(n.untold(200, { do: "build", kind: "crate", dir: 0, ...b }), THEIRS);
    waits[1]?.(answered(read));
    await settled();
    // The still read before the second change is not their yard as Leaf told it: it is asked again.
    expect([w.state === "following", waits.length]).toEqual([false, 3]);
    waits[2]?.(answered(n.still()));
    await settled();
    taken.push(w.copy?.rev ?? -1);
    expect([taken, w.state, n.rev.now]).toEqual([[1, 3], "following", 3]);
  });

  test("follows a build at their outpost too, as the room watched is their visit's and the copy their whole state", async () => {
    const n = aNeighbour({ outpost: true });
    const { w, fetched } = watching(n.still);
    w.word(at(0));
    await settled();
    const copy = fetched.put[0];
    if (!copy) throw new Error("no still");
    const told = n.batch(500, [{ do: "build", kind: "crate", dir: 0, ...freeTile(n.leaf, OUTPOST), site: OUTPOST }]);
    w.did(told.rev, told.did, told.after, at(500));
    frames(w, copy, 500, 2500);
    expect(fetched.n).toBe(1);
    likeLeafs(w, n);
    // Watched by their visit's room.
    const watched: (string | null)[] = [];
    moveWatch({ site: 1, owner: NEIGHBOUR }, { watch: (r) => void watched.push(r) }, ME, () => false, none, 0);
    expect(watched).toEqual([THEIRS]);
  });

  test("the watch moves once nothing of your own yard is waiting, and back to your own room as you step out", () => {
    const watched: (string | null)[] = [];
    const room = { watch: (r: string | null) => void watched.push(r) };
    const waiting = { now: true };
    const to = { site: 7, owner: NEIGHBOUR };
    moveWatch(to, room, ME, () => waiting.now, none, 0);
    expect([watched, walkedIn.now]).toEqual([[], null]);
    waiting.now = false;
    moveWatch(to, room, ME, () => waiting.now, none, 0);
    const first = walkedIn.now;
    moveWatch(to, room, ME, () => waiting.now, none, 0);
    expect(watched).toEqual([THEIRS]);
    moveWatch(null, room, ME, () => false, none, 0);
    expect([watched.at(-1), walkedIn.now, first?.state]).toEqual([visitRoom("works", playerId(ME)), null, "let go"]);
  });

  test("a batch is given to the room it names alone: one for a room no longer watched reaches nobody, your own yard only its own", async () => {
    const own = visitRoom("works", playerId(ME));
    const ownHeard: number[] = [];
    const ears = watchEars(own, (rev) => void ownHeard.push(rev));
    const n = aNeighbour();
    const { w, fetched } = watching(n.still);
    walkedIn.now = w;
    // Before Leaf watches theirs, a batch of theirs is nobody's; your own room's is your own yard's.
    ears.did?.(5, [], {}, undefined, THEIRS);
    ears.did?.(6, [], {}, undefined, own);
    ears.watching?.(THEIRS);
    await settled();
    expect([w.heard, fetched.n, ownHeard]).toEqual([true, 1, [6]]);
    // Stepped out: their batches still on their way reach nobody, never your own yard.
    walkedIn.now = null;
    ears.did?.(7, [], {}, undefined, THEIRS);
    ears.did?.(8, [], {}, undefined);
    expect(ownHeard).toEqual([6]);
  });

  test("its ground is laid again as its owner buys a plot: what it owns is in its ground's tag", () => {
    const n = aNeighbour();
    const y = n.still().yard;
    const before = groundTagOf({ tag: "t", yard: y });
    // The first plot of the walk a player may buy, cleared first where it asks it.
    y.till = 1e15;
    const plot = walked(y.land).find((p) => !y.plots.includes(p.plot) && plotState(y, p.plot).state !== "not yet");
    if (!plot) throw new Error("no plot to buy");
    bought(y, plot.id);
    expect(groundTagOf({ tag: "t", yard: y })).not.toBe(before);
  });

  test("its still is asked fresh, and kept by no browser", async () => {
    const asked: { path: string; cache: RequestCache | undefined; fresh: string | null }[] = [];
    undo.now = pretend({
      fetch: (path, init) => {
        asked.push({ path, cache: init?.cache, fresh: new Headers(init?.headers).get("cache-control") });
        return Promise.resolve(new Response(null, { status: 404 }));
      },
    });
    expect(await fetchFresh(42)()).toBeNull();
    expect(asked).toEqual([{ path: "/v1/game/country/stills/42", cache: "no-store", fresh: "no-cache" }]);
  });

  test("an answer for a watch no longer in hand is handed on to nothing: A's late still never takes B's turn to be brought on", async () => {
    const n = aNeighbour({ stage: "small" });
    const still = n.still();
    const body = JSON.stringify({
      rev: still.rev,
      tag: "t",
      state: { yard: encode(still.yard), clock: still.yard.tick },
    });
    const answers: (() => void)[] = [];
    undo.now = pretend({
      fetch: () =>
        new Promise<Response>((done) => {
          answers.push(() =>
            done(new Response(body, { status: 200, headers: { "content-type": "application/json" } })),
          );
        }),
    });
    const stills = new Stills({
      ask: () => Promise.resolve({ status: 0, body: null }),
      read: () => Promise.resolve(null),
      drop: () => {},
      keeps: () => false,
    });
    // You step into A, then into B before A's still is back: A is no longer the watch in hand.
    const mine = { a: true };
    const a = watchNet(stills, 1).fetch(() => mine.a);
    const b = watchNet(stills, 2).fetch(() => true);
    mine.a = false;
    // B's still comes first, and is being brought on to now (first of all); then A's comes late.
    answers[1]?.();
    await settled();
    answers[0]?.();
    await settled();
    await settled();
    // B's is still being brought on, never dropped for A's; A's is handed back as it came, to be let go.
    const bNow = await Promise.race([b.then(() => "came"), settled().then(() => "being brought on")]);
    expect(bNow).toBe("being brought on");
    expect((await a)?.lead).toBeUndefined();
  });

  test("a watch let go while its still is being brought on to now ends that work: the one worker is free at once", async () => {
    const n = aNeighbour({ stage: "small" });
    const still = n.still();
    const body = JSON.stringify({
      rev: still.rev,
      tag: "t",
      state: { yard: encode(still.yard), clock: still.yard.tick },
    });
    undo.now = pretend({
      fetch: () =>
        Promise.resolve(new Response(body, { status: 200, headers: { "content-type": "application/json" } })),
    });
    const stills = new Stills({
      ask: () => Promise.resolve({ status: 0, body: null }),
      read: () => Promise.resolve(null),
      drop: () => {},
      keeps: () => false,
    });
    const w = new Watched(1, THEIRS, watchNet(stills, 1));
    // Leaf's word: their still is fetched, comes, and is handed on to be brought on to now, first of all.
    w.word(at(0));
    await settled();
    await settled();
    const dropped = bringingCounts()?.dropped ?? 0;
    // You step out before it is done: its job is dropped, waiting or in hand.
    w.out(at(100));
    await settled();
    expect([w.state, (bringingCounts()?.dropped ?? 0) - dropped]).toEqual(["let go", 1]);
  });
});
