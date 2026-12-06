/**
 * Walking into a neighbour's yard (`watched.ts`): their running copy follows Leaf's word, joined to
 * its still by revision. A stand-in Leaf keeps the owner's whole state with the real rules and does
 * the owner's commands as the play service does (`FACTORY`), each batch at the next revision.
 *
 * - The still is fetched only once Leaf says it watches their room, and fresh.
 * - Every batch above the still's revision is done, one at the still's own tick too; one left out asks
 *   for the still again.
 * - A batch is given only to the room it names: one for a room no longer watched reaches nobody, and
 *   your own yard hears only its own room.
 * - The room is their visit's, so a build at their outpost keeps the copy Leaf's.
 * - A plot their owner buys lays their ground again (its tag changes).
 */
import { afterEach, describe, expect, test } from "bun:test";

import { playerId, visitRoom } from "@sequoia-leaf/core";
import {
  addOutpost,
  check,
  clockOf,
  decode,
  encode,
  FACTORY as WORKS,
  type Land,
  plotState,
  stepTo,
  type Yard,
} from "@sequoia-leaf/factory";
import { sitedLand } from "@sequoia-leaf/factory/review/sited.ts";
import { bought, staged, walked } from "@sequoia-leaf/factory/test/yards.ts";
import { pretend } from "@sequoia-leaf/kit/net.ts";

import { ctx, kindOn } from "../../test/fake-leaf.ts";
import { watchEars } from "../figure/out.ts";
import { Stills } from "./held.ts";
import { fetchFresh, groundTagOf } from "./neighbours.ts";
import { moveWatch, walkedIn, Watched } from "./watched.ts";

const NEIGHBOUR = "20000000-0000-0000-0000-0000000000a1";
const ME = "30000000-0000-0000-0000-0000000000b2";
const OUTPOST = 53_001;
const was = performance.now.bind(performance);
const undo = { now: (): void => {} };
afterEach(() => {
  performance.now = was;
  walkedIn.now = null;
  undo.now();
});

/** A fetch of a still that never comes. */
const none = () => () => Promise.resolve(null);

/** Lets the fetches on their way come. */
const settled = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/**
 * The owner's whole state as a stand-in Leaf keeps it, from `ctx()`'s moment, at revision 1; `batch`
 * does the owner's commands `ms` on as the play service does, at the next revision, and gives the
 * batch as the watch tells it; `still` is their still as Leaf gives it now, with its revision.
 */
function aNeighbour(outpost = false) {
  const leaf = staged("mid");
  leaf.seen = { ...leaf.seen, tick: leaf.tick };
  leaf.at = ctx().now;
  if (outpost) addOutpost(leaf, sitedLand({ w: 64, h: 48, ring: 1, at: [20, 20], seed: 9 }).land, OUTPOST);
  const rev = { now: 1 };
  const still = (): { yard: Yard; rev: number } => {
    const yard = decode(encode(leaf), landsOf(leaf));
    if (!yard) throw new Error("the state does not read back");
    return { yard, rev: rev.now };
  };
  const batch = (ms: number, commands: Record<string, unknown>[]) => {
    const at = { ...ctx(), now: ctx().now + ms };
    WORKS.tend?.(leaf, at, () => true);
    WORKS.advance(leaf, at);
    const did: unknown[] = [];
    for (const raw of commands) {
      const c = WORKS.command({ ...raw, tick: clockOf(leaf, at.now) });
      if (!c) throw new Error(`${JSON.stringify(raw)} does not read`);
      WORKS.tend?.(leaf, at, () => true, c);
      if (!("refused" in WORKS.apply(leaf, c, at))) did.push(WORKS.echo?.(leaf, c));
    }
    expect(did).toHaveLength(commands.length);
    rev.now++;
    return { rev: rev.now, did, after: WORKS.answer?.(leaf, at) };
  };
  return { leaf, still, batch };
}

/** A free tile of a yard's (`site`: an outpost's) own plots near its depot, where a crate may stand: tried on one copy, which a refusal leaves as it was. */
function freeTile(state: Yard, site: number | null = null): { x: number; y: number } {
  const probe = decode(encode(state), landsOf(state));
  const yard = probe && (site === null ? probe : (probe.outposts.find((o) => o.site === site) ?? null));
  if (!probe || !yard) throw new Error("the state does not read back");
  const [dx, dy] = yard.land.depot;
  for (let r = 2; r < 30; r++)
    for (let k = -r; k <= r; k++)
      for (const p of [
        { x: dx + k, y: dy + r },
        { x: dx + r, y: dy + k },
      ]) {
        const c = WORKS.command({
          do: "build",
          kind: "crate",
          dir: 0,
          ...p,
          tick: probe.tick,
          ...(site === null ? {} : { site }),
        });
        if (c && !("refused" in WORKS.apply(probe, c, ctx()))) return p;
      }
  throw new Error("no free tile");
}

/** The land records a state names (an outpost's), by id; the guild's land needs none. */
const landsOf = (y: Yard): Map<string, Land> =>
  new Map(y.outposts.flatMap((o) => (o.land.id === undefined ? [] : [[o.land.id, o.land] as const])));

/** Frames of the page from `from` to `to` ms, every 100: each yard moved on by the watched source. */
function frames(w: Watched, copy: Yard, from: number, to: number): void {
  const tick0 = copy.tick;
  for (let ms = from; ms <= to; ms += 100) {
    performance.now = () => ms;
    w.source(copy, tick0 + Math.floor((ms - from) / 100), Number.POSITIVE_INFINITY);
  }
}

/** The copy is Leaf's state: the same check at the copy's tick. */
function likeLeafs(copy: Yard, leaf: Yard): void {
  const there = decode(encode(leaf), landsOf(leaf));
  if (!there) throw new Error("Leaf's state does not read back");
  stepTo(there, copy.tick);
  expect(check(copy)).toBe(check(there));
}

/** A watched neighbour whose fresh still is `taken` each time it is fetched; how many times it was. */
function watching(taken: () => { yard: Yard; rev: number }) {
  const fetched = { n: 0, last: null as Yard | null };
  const w = new Watched(1, visitRoom("works", playerId(NEIGHBOUR)), () => {
    fetched.n++;
    const got = taken();
    fetched.last = got.yard;
    return Promise.resolve(got);
  });
  return { w, fetched };
}

describe("a neighbour's yard you walk into", () => {
  test("is fetched only once Leaf watches their room; a command at its still's own tick, heard after, is done: told by revision", async () => {
    const n = aNeighbour();
    const { w, fetched } = watching(n.still);
    expect(fetched.n).toBe(0);
    w.begun();
    await settled();
    const copy = fetched.last;
    if (!copy) throw new Error("no still");
    // At the still's own tick, after it was taken.
    const spot = freeTile(n.leaf);
    const told = n.batch(0, [{ do: "build", kind: "crate", dir: 0, ...spot }]);
    w.did(told.rev, told.did, told.after, 0);
    frames(w, copy, 0, 2000);
    expect([fetched.n, kindOn(copy, spot)]).toEqual([1, "crate"]);
    likeLeafs(copy, n.leaf);
  });

  test("a batch left out asks for the still again, and the one fetched lets go of the batches it holds by revision", async () => {
    const n = aNeighbour();
    const { w, fetched } = watching(n.still);
    w.begun();
    await settled();
    const first = n.batch(500, [{ do: "build", kind: "crate", dir: 0, ...freeTile(n.leaf) }]);
    const second = n.batch(900, [{ do: "build", kind: "crate", dir: 0, ...freeTile(n.leaf) }]);
    // The first never came: the second is one past it.
    w.did(second.rev, second.did, second.after, 900);
    await settled();
    expect(fetched.n).toBe(2);
    const copy = fetched.last;
    if (!copy) throw new Error("no still");
    // The still fetched again holds both: the second, heard before it, is let go, and nothing is done twice.
    w.did(first.rev, first.did, first.after, 1000);
    frames(w, copy, 1000, 3000);
    likeLeafs(copy, n.leaf);
    expect(fetched.n).toBe(2);
  });

  test("follows a build at their outpost too, as the room watched is their visit's and the copy their whole state", async () => {
    const n = aNeighbour(true);
    const { w, fetched } = watching(n.still);
    w.begun();
    await settled();
    const copy = fetched.last;
    if (!copy) throw new Error("no still");
    const told = n.batch(500, [{ do: "build", kind: "crate", dir: 0, ...freeTile(n.leaf, OUTPOST), site: OUTPOST }]);
    w.did(told.rev, told.did, told.after, 500);
    frames(w, copy, 500, 2500);
    expect(fetched.n).toBe(1);
    likeLeafs(copy, n.leaf);
    // Watched by their visit's room.
    const watched: (string | null)[] = [];
    moveWatch(
      { site: 1, owner: NEIGHBOUR },
      { watch: (r) => void watched.push(r) },
      ME,
      () => false,
      () => () => Promise.resolve(null),
    );
    expect(watched).toEqual([visitRoom("works", playerId(NEIGHBOUR))]);
  });

  test("the watch moves once nothing of your own yard is waiting, and back to your own room as you step out", () => {
    const watched: (string | null)[] = [];
    const room = { watch: (r: string | null) => void watched.push(r) };
    const waiting = { now: true };
    const to = { site: 7, owner: NEIGHBOUR };
    moveWatch(to, room, ME, () => waiting.now, none);
    expect([watched, walkedIn.now]).toEqual([[], null]);
    waiting.now = false;
    moveWatch(to, room, ME, () => waiting.now, none);
    moveWatch(to, room, ME, () => waiting.now, none);
    expect(watched).toEqual([visitRoom("works", playerId(NEIGHBOUR))]);
    moveWatch(null, room, ME, () => false, none);
    expect([watched.at(-1), walkedIn.now]).toEqual([visitRoom("works", playerId(ME)), null]);
  });

  test("a batch is given to the room it names alone: one for a room no longer watched reaches nobody, your own yard only its own", async () => {
    const own = visitRoom("works", playerId(ME));
    const theirs = visitRoom("works", playerId(NEIGHBOUR));
    const ownHeard: number[] = [];
    const ears = watchEars(own, (rev) => void ownHeard.push(rev));
    const n = aNeighbour();
    const { w, fetched } = watching(n.still);
    walkedIn.now = w;
    // Before Leaf watches theirs, a batch of theirs is nobody's; your own room's is your own yard's.
    ears.did?.(5, [], {}, undefined, theirs);
    ears.did?.(6, [], {}, undefined, own);
    ears.watching?.(theirs);
    await settled();
    expect([w.heard, fetched.n, ownHeard]).toEqual([true, 1, [6]]);
    // Stepped out: their batches still on their way reach nobody, never your own yard.
    walkedIn.now = null;
    ears.did?.(7, [], {}, undefined, theirs);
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
    const stills = new Stills({
      ask: () => Promise.resolve({ status: 0, body: null }),
      read: () => Promise.resolve(null),
      drop: () => {},
      keeps: () => false,
    });
    expect(await fetchFresh(stills, 42)()).toBeNull();
    expect(asked).toEqual([{ path: "/v1/game/country/stills/42", cache: "no-store", fresh: "no-cache" }]);
  });
});
