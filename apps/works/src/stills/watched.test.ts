/**
 * Walking into a neighbour's yard (`watched.ts`): their running copy follows Leaf's word, as a visit
 * does, once Leaf watches their room. A stand-in Leaf keeps the owner's yard with the real rules and
 * does the owner's commands as the play service does (`FACTORY`), telling each batch as the watch
 * would. The copy builds what the owner builds, at its tick, and holds Leaf's check; a copy that is
 * not Leaf's yard asks for it afresh, and a new copy lets go of what it holds. The watch moves only
 * once nothing of your own yard is waiting, and comes back to your own room as you step out; until
 * Leaf says it watches theirs, a batch heard is your own yard's.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { playerId, visitRoom, yardRoom } from "@sequoia-leaf/core";
import { check, clockOf, decode, encode, FACTORY as WORKS, stepTo, type Yard } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";

import { ctx, kindOn } from "../../test/fake-leaf.ts";
import { watchEars } from "../figure/out.ts";
import { moveWatch, walkedIn, Watched } from "./watched.ts";

const NEIGHBOUR = "20000000-0000-0000-0000-0000000000a1";
const ME = "30000000-0000-0000-0000-0000000000b2";
const was = performance.now.bind(performance);
afterEach(() => {
  performance.now = was;
  walkedIn.now = null;
});

/** The owner's yard as Leaf keeps it, from `ctx()`'s moment, and a copy of it as a still gives it. */
function aNeighbour(): { leaf: Yard; copy: Yard } {
  const leaf = staged("mid");
  leaf.seen = { ...leaf.seen, tick: leaf.tick };
  leaf.at = ctx().now;
  const copy = decode(encode(leaf), leaf.land);
  if (!copy) throw new Error("the yard does not read back");
  return { leaf, copy };
}

/** Leaf doing the owner's commands `ms` on, as the play service does: the batch as the watch tells it (`rev`, each command, Leaf's answer after). */
function batch(leaf: Yard, rev: number, ms: number, commands: Record<string, unknown>[]) {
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
  return { rev, did, after: WORKS.answer?.(leaf, at) };
}

/** A free tile beside the depot, where a crate may stand. */
function freeTile(y: Yard): { x: number; y: number } {
  const [dx, dy] = y.land.depot;
  for (let r = 3; r < 30; r++)
    for (let k = -r; k <= r; k++) {
      const p = { x: dx + k, y: dy + r };
      const probe = decode(encode(y), y.land);
      if (
        probe &&
        !(
          "refused" in
          WORKS.apply(
            probe,
            WORKS.command({ do: "build", kind: "crate", dir: 0, ...p, tick: probe.tick }) ?? { do: "collect", tick: 0 },
            ctx(),
          )
        )
      )
        return p;
    }
  throw new Error("no free tile");
}

/** Frames of the page from `from` to `to` ms, every 100: the copy moved on by the watched source, the runner's clock `tick0` plus a tick each 100 ms. */
function frames(w: Watched, copy: Yard, tick0: number, from: number, to: number): void {
  for (let ms = from; ms <= to; ms += 100) {
    performance.now = () => ms;
    w.source(copy, tick0 + Math.floor(ms / 100), Number.POSITIVE_INFINITY);
  }
}

/** The copy is Leaf's yard: the same check at the copy's tick. */
function likeLeafs(copy: Yard, leaf: Yard): void {
  const there = decode(encode(leaf), leaf.land);
  if (!there) throw new Error("Leaf's yard does not read back");
  stepTo(there, copy.tick);
  expect(check(copy)).toBe(check(there));
}

describe("a neighbour's yard you walk into", () => {
  test("follows Leaf's word: what its owner builds is in the copy at its tick, and the copy holds Leaf's check", () => {
    const { leaf, copy } = aNeighbour();
    const lost = { n: 0 };
    const w = new Watched(1, "room", () => lost.n++);
    const tick0 = copy.tick;
    frames(w, copy, tick0, 0, 900);
    const spot = freeTile(leaf);
    const told = batch(leaf, 2, 1000, [{ do: "build", kind: "crate", dir: 0, ...spot }]);
    w.did(told.rev, told.did, told.after, 1000);
    expect(kindOn(copy, spot)).toBeUndefined();
    frames(w, copy, tick0, 1000, 3000);
    expect([kindOn(copy, spot), lost.n]).toEqual(["crate", 0]);
    likeLeafs(copy, leaf);
  });

  test("a copy that is not Leaf's yard asks for it afresh; a new copy lets go of the batches it holds, and follows on", () => {
    const { leaf, copy } = aNeighbour();
    const lost = { n: 0 };
    const w = new Watched(1, "room", () => lost.n++);
    const tick0 = copy.tick;
    const spot = freeTile(leaf);
    const told = batch(leaf, 2, 1000, [{ do: "build", kind: "crate", dir: 0, ...spot }]);
    // The copy ran on past the command's tick before it heard of it: too late, it is no longer Leaf's.
    frames(w, copy, tick0, 0, 4000);
    w.did(told.rev, told.did, told.after, 4000);
    frames(w, copy, tick0, 4100, 4500);
    expect(lost.n).toBe(1);
    // Leaf's yard read afresh, with the crate: the batch it holds is let go, and it follows on.
    const fresh = decode(encode(leaf), leaf.land);
    if (!fresh) throw new Error("Leaf's yard does not read back");
    frames(w, fresh, tick0, 4600, 6000);
    expect([kindOn(fresh, spot), lost.n]).toEqual(["crate", 1]);
  });

  test("the watch moves once nothing of your own yard is waiting, and back to your own room as you step out", () => {
    const watched: (string | null)[] = [];
    const room = { watch: (r: string | null) => void watched.push(r) };
    const again: number[] = [];
    const waiting = { now: true };
    const to = { site: 7, owner: NEIGHBOUR };
    moveWatch(
      to,
      room,
      ME,
      () => waiting.now,
      (n) => again.push(n),
    );
    expect([watched, walkedIn.now]).toEqual([[], null]);
    waiting.now = false;
    moveWatch(
      to,
      room,
      ME,
      () => waiting.now,
      (n) => again.push(n),
    );
    moveWatch(
      to,
      room,
      ME,
      () => waiting.now,
      (n) => again.push(n),
    );
    expect(watched).toEqual([yardRoom("works", playerId(NEIGHBOUR), null)]);
    walkedIn.now?.lost();
    expect(again).toEqual([7]);
    moveWatch(
      null,
      room,
      ME,
      () => false,
      () => {},
    );
    expect([watched.at(-1), walkedIn.now]).toEqual([visitRoom("works", playerId(ME)), null]);
  });

  test("until Leaf says it watches theirs, a batch heard is your own yard's; from then, theirs, and their yard is read afresh", () => {
    const { leaf, copy } = aNeighbour();
    const lost = { n: 0 };
    const w = new Watched(1, "their room", () => lost.n++);
    walkedIn.now = w;
    const ears = watchEars();
    const spot = freeTile(leaf);
    const first = batch(leaf, 2, 1000, [{ do: "build", kind: "crate", dir: 0, ...spot }]);
    // Before Leaf watches theirs: not theirs.
    ears.did?.(first.rev, first.did, first.after, undefined);
    frames(w, copy, copy.tick, 0, 3000);
    expect(kindOn(copy, spot)).toBeUndefined();
    // Leaf watches theirs: their yard is asked for afresh, and their batches move their copy.
    ears.watching?.("their room");
    expect([w.heard, lost.n]).toEqual([true, 1]);
    const fresh = decode(encode(leaf), leaf.land);
    if (!fresh) throw new Error("Leaf's yard does not read back");
    const spot2 = freeTile(leaf);
    const second = batch(leaf, 3, 4000, [{ do: "build", kind: "crate", dir: 0, ...spot2 }]);
    ears.did?.(second.rev, second.did, second.after, undefined);
    frames(w, fresh, copy.tick, 4000, 6500);
    expect([kindOn(fresh, spot), kindOn(fresh, spot2)]).toEqual(["crate", "crate"]);
  });
});
