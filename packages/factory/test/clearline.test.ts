/**
 * Clearing a line (`clearline.ts`): which carriers are one line, worked out from the plumbing and
 * not from what stands beside what; and the command, which empties every carrier of the line, under
 * the ground too, and changes nothing else: no Coins, the till, the depot, an order or what a
 * machine holds.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { near } from "./near.ts";
import { countReads } from "./reads.ts";
import { delivering, give, must } from "./yards.ts";

const POT = F.item("pot");
const PLANK = F.item("plank");

/** A bare yard with tier 4 done (splitters, joiners, sorters and tunnels, no wide mouths), on a land of its own. */
function bare(w = 24, h = 16): F.Yard {
  const y = F.create({ land: bareLand(w, h, [], [w - 3, h - 3]), tier: 5, seed: 1 });
  y.spare.fill(0);
  return y;
}

/** Belts, each `[x, y, dir]`, built in order. */
function belts(y: F.Yard, ...at: readonly (readonly [number, number, F.Dir])[]): void {
  for (const [x, z, dir] of at) must(y, { do: "build", kind: "belt", x, y: z, dir });
}

/** Puts a thing on each of some tiles, part way across. */
function ride(y: F.Yard, ...at: readonly (readonly [number, number])[]): void {
  for (const [x, z] of at) {
    const i = F.at(y, x, z);
    y.item[i] = POT;
    y.prog[i] = 4;
    y.via[i] = 3;
  }
}

/** The line through a place, as places, sorted. */
function lineAt(y: F.Yard, x: number, z: number): string[] {
  return F.beltLine(y, F.at(y, x, z))
    .map((i) => `${i % y.land.w},${Math.floor(i / y.land.w)}`)
    .toSorted();
}
const places = (...at: readonly (readonly [number, number])[]): string[] => at.map(([x, z]) => `${x},${z}`).toSorted();

/** What rides on a place: the thing, or none. */
const on = (y: F.Yard, x: number, z: number): number => y.item[F.at(y, x, z)] ?? F.NONE;

/** A belt winding over every tile of `w` by `h`, a thing on every third: one line of them all. */
function winding(w: number, h: number): F.Yard {
  const y = bare(w, h + 5);
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      const east = z % 2 === 0;
      const dir = (east ? x === w - 1 : x === 0) ? 1 : east ? 0 : 2;
      expect(F.build(y, F.BELT, x, z, dir, Infinity).ok).toBe(true);
      if ((x + z) % 3 === 0) ride(y, [x, z]);
    }
  return y;
}
/** The line through a winding belt's last tile, and the numbers read to work it out (`reads.ts`). */
function worked(y: F.Yard, w: number, h: number) {
  const reads = countReads(y);
  const line = F.beltLine(y, F.at(y, w - 1, h - 1));
  return { line, reads: reads() };
}

describe("the line through a tile", () => {
  test("is a straight run, and not the run beside it that hands it nothing", () => {
    const y = bare();
    belts(y, [1, 1, 0], [2, 1, 0], [3, 1, 0], [4, 1, 0], [5, 1, 0]);
    belts(y, [1, 2, 0], [2, 2, 0], [3, 2, 0], [4, 2, 0], [5, 2, 0]);
    expect(lineAt(y, 3, 1)).toEqual(places([1, 1], [2, 1], [3, 1], [4, 1], [5, 1]));
    ride(y, [2, 1], [4, 1], [1, 2], [3, 2]);
    const did = give(y, { do: "clearLine", x: 3, y: 1 });
    expect("notes" in did ? did.notes : did).toEqual([{ kind: "cleared", items: 2, carriers: 5 }]);
    expect([on(y, 2, 1), on(y, 4, 1), on(y, 1, 2), on(y, 3, 2)]).toEqual([F.NONE, F.NONE, POT, POT]);
    // Nothing of what was on it is left part way across, nor where it came in from.
    const i = F.at(y, 2, 1);
    expect([y.prog[i], y.via[i]]).toEqual([0, 0]);
  });

  test("goes round a bend, and round a loop, which ends", () => {
    const y = bare();
    belts(y, [1, 4, 0], [2, 4, 0], [3, 4, 1], [3, 5, 1], [3, 6, 2], [2, 6, 2]);
    belts(y, [8, 4, 0], [9, 4, 1], [9, 5, 2], [8, 5, 3]);
    expect(lineAt(y, 2, 6)).toEqual(places([1, 4], [2, 4], [3, 4], [3, 5], [3, 6], [2, 6]));
    expect(lineAt(y, 9, 5)).toEqual(places([8, 4], [9, 4], [9, 5], [8, 5]));
    ride(y, [8, 4], [9, 5]);
    must(y, { do: "clearLine", x: 8, y: 5 });
    expect([on(y, 8, 4), on(y, 9, 5)]).toEqual([F.NONE, F.NONE]);
  });

  test("takes in both of a splitter's ways out, from either, but not a way it has shut", () => {
    const y = bare();
    belts(y, [1, 3, 0]);
    must(y, { do: "build", kind: "splitter", x: 2, y: 3, dir: 0 });
    belts(y, [3, 3, 0], [4, 3, 0], [2, 2, 3], [2, 1, 3], [2, 4, 1], [2, 5, 1]);
    const all = places([1, 3], [2, 3], [3, 3], [4, 3], [2, 2], [2, 1], [2, 4], [2, 5]);
    // From a stray on the new belt off its side: the whole line, upstream and down.
    expect(lineAt(y, 2, 1)).toEqual(all);
    expect(lineAt(y, 4, 3)).toEqual(all);
    must(y, { do: "way", x: 2, y: 3, way: 2, open: false });
    expect(lineAt(y, 1, 3)).toEqual(places([1, 3], [2, 3], [3, 3], [4, 3], [2, 2], [2, 1]));
    expect(lineAt(y, 2, 5)).toEqual(places([2, 4], [2, 5]));
  });

  test("takes in both of a joiner's ways in", () => {
    const y = bare();
    belts(y, [1, 3, 0]);
    must(y, { do: "build", kind: "joiner", x: 2, y: 3, dir: 0 });
    belts(y, [3, 3, 0], [2, 1, 1], [2, 2, 1], [2, 5, 3], [2, 4, 3]);
    expect(lineAt(y, 3, 3)).toEqual(places([1, 3], [2, 3], [3, 3], [2, 1], [2, 2], [2, 5], [2, 4]));
    ride(y, [2, 1], [2, 5], [3, 3]);
    must(y, { do: "clearLine", x: 3, y: 3 });
    expect([on(y, 2, 1), on(y, 2, 5), on(y, 3, 3)]).toEqual([F.NONE, F.NONE, F.NONE]);
  });

  test("takes in a sorter's way ahead and the side it sends to, not its other side", () => {
    const y = bare();
    belts(y, [1, 3, 0]);
    must(y, { do: "build", kind: "sorter", x: 2, y: 3, dir: 0 });
    must(y, { do: "sort", x: 2, y: 3, item: "plank" });
    // Ahead, to its left (north), and a belt south of it that would take from it, on the side it does not send to.
    belts(y, [3, 3, 0], [2, 2, 3], [2, 4, 1]);
    expect(lineAt(y, 1, 3)).toEqual(places([1, 3], [2, 3], [3, 3], [2, 2]));
    // Flipped, it sends to its right: the other side.
    must(y, { do: "side", x: 2, y: 3, right: true });
    expect(lineAt(y, 1, 3)).toEqual(places([1, 3], [2, 3], [3, 3], [2, 4]));
  });

  test("takes in a tunnel by both its mouths and what is under the ground, and not a belt that crosses over it", () => {
    const y = bare();
    belts(y, [1, 3, 0]);
    must(y, { do: "stand", pieces: [{ kind: "tunnel", x: 2, y: 3, dir: 0, span: 2, grade: 1 }] });
    belts(y, [6, 3, 0], [3, 2, 1], [3, 3, 1], [3, 4, 1]);
    expect(lineAt(y, 6, 3)).toEqual(places([1, 3], [2, 3], [5, 3], [6, 3]));
    const mouth = F.at(y, 2, 3);
    const t = F.tunnelOf(y, mouth);
    ride(y, [2, 3], [5, 3], [6, 3], [3, 3]);
    y.tunnels.under[t * F.SPAN_MOST] = PLANK;
    y.tunnels.along[t * F.SPAN_MOST] = 5;
    y.tunnels.under[t * F.SPAN_MOST + 1] = PLANK;
    // A tunnel is one carrier; what is under the ground counts.
    expect(F.loadOf(y, F.beltLine(y, mouth))).toEqual({ items: 5, carriers: 3 });
    must(y, { do: "clearLine", x: 6, y: 3 });
    expect([on(y, 2, 3), on(y, 5, 3), on(y, 6, 3), on(y, 3, 3)]).toEqual([F.NONE, F.NONE, F.NONE, POT]);
    expect([
      y.tunnels.under[t * F.SPAN_MOST],
      y.tunnels.along[t * F.SPAN_MOST],
      y.tunnels.under[t * F.SPAN_MOST + 1],
    ]).toEqual([F.NONE, 0, F.NONE]);
  });

  test.each([0, 1, 2, 3])("clearing a reach %i landing finds the spring but misses every crossed line", (reach) => {
    const y = bare();
    const to = 3 + reach;
    belts(y, [1, 3, 1], [to, 3, 0]);
    must(y, { do: "build", kind: "leapfrog", x: 2, y: 3, dir: 0, reach, item: "plank" });
    for (let x = 3; x < to; x++) {
      belts(y, [x, 3, 1]);
      ride(y, [x, 3]);
    }
    const r = F.holderOf(y, F.at(y, 2, 3));
    y.holders.also[r] = PLANK;
    y.holders.work[r] = 11;
    const line = places([1, 3], [2, 3], [to, 3]);
    for (const x of [1, 2, to]) expect(lineAt(y, x, 3)).toEqual(line);
    must(y, { do: "clearLine", x: to, y: 3 });
    expect([y.holders.out[r], y.holders.also[r], y.holders.work[r]]).toEqual([F.NONE, F.NONE, 0]);
    for (let x = 3; x < to; x++) expect(on(y, x, 3)).toBe(POT);
    expect([F.hopReach(y, F.at(y, 2, 3)), y.set[F.at(y, 2, 3)]]).toEqual([reach, PLANK]);
  });

  test.each(["out", "also"] as const)(
    "one clear at the landing empties a Leapfrog's %s slot and leaves the crossing belt alone",
    (slot) => {
      const y = bare();
      belts(y, [1, 3, 0], [3, 3, 1], [3, 4, 1], [4, 3, 0]);
      must(y, { do: "build", kind: "leapfrog", x: 2, y: 3, dir: 0 });
      const r = F.holderOf(y, F.at(y, 2, 3));
      y.holders[slot][r] = PLANK;
      y.holders.work[r] = 5;
      ride(y, [1, 3], [3, 3], [4, 3]);
      const line = places([1, 3], [2, 3], [4, 3]);
      for (const x of [1, 2, 4]) expect(lineAt(y, x, 3)).toEqual(line);
      expect(F.loadOf(y, F.beltLine(y, F.at(y, 4, 3)))).toEqual({ items: 3, carriers: 3 });
      const did = give(y, { do: "clearLine", x: 4, y: 3 });
      expect("notes" in did ? did.notes : did).toEqual([{ kind: "cleared", items: 3, carriers: 3 }]);
      expect([y.holders.out[r], y.holders.also[r], y.holders.work[r]]).toEqual([F.NONE, F.NONE, 0]);
      expect([on(y, 1, 3), on(y, 3, 3), on(y, 4, 3)]).toEqual([F.NONE, POT, F.NONE]);
      for (let n = 0; n < 40; n++) F.step(y);
      expect(on(y, 4, 3)).toBe(F.NONE);
    },
  );

  test("reaches the spring from a passing pickup belt, but stops at a landing facing back into it", () => {
    const y = bare();
    belts(y, [3, 1, 0], [3, 4, 3]);
    must(y, { do: "build", kind: "leapfrog", x: 3, y: 2, dir: 1 });
    expect(lineAt(y, 3, 1)).toEqual(places([3, 1], [3, 2]));
    expect(lineAt(y, 3, 4)).toEqual(places([3, 4]));
    const r = F.holderOf(y, F.at(y, 3, 2));
    y.holders.out[r] = PLANK;
    must(y, { do: "clearLine", x: 3, y: 2 });
    expect(y.holders.out[r]).toBe(F.NONE);
  });

  test("ends at a machine and a crate, and leaves what they hold as it was", () => {
    const y = bare();
    belts(y, [1, 3, 0], [2, 3, 0]);
    must(y, { do: "build", kind: "crate", x: 3, y: 3, dir: 0 });
    belts(y, [4, 3, 0], [5, 3, 0]);
    belts(y, [1, 6, 0], [2, 6, 0]);
    must(y, { do: "build", kind: "mill", x: 3, y: 6, dir: 0 });
    belts(y, [4, 6, 0], [5, 6, 0]);
    const crate = F.holderOf(y, F.at(y, 3, 3));
    for (let k = 0; k < 5; k++) F.put(y.holders, crate, PLANK);
    const mill = F.holderOf(y, F.at(y, 3, 6));
    F.put(y.holders, mill, F.DEADFALL);
    y.holders.out[mill] = PLANK;
    y.holders.work[mill] = 7;
    ride(y, [1, 3], [2, 3], [4, 3], [5, 3], [2, 6], [4, 6]);
    const held = (): unknown => [
      Array.from(y.holders.stock),
      Array.from(y.holders.out),
      Array.from(y.holders.work),
      Array.from(y.holders.count),
    ];
    const before = held();
    expect(lineAt(y, 1, 3)).toEqual(places([1, 3], [2, 3]));
    must(y, { do: "clearLine", x: 1, y: 3 });
    must(y, { do: "clearLine", x: 2, y: 6 });
    expect([on(y, 1, 3), on(y, 2, 3), on(y, 4, 3), on(y, 5, 3), on(y, 2, 6), on(y, 4, 6)]).toEqual([
      F.NONE,
      F.NONE,
      POT,
      POT,
      F.NONE,
      POT,
    ]);
    expect(held()).toEqual(before);
  });

  test("as large as the yard is worked out without a stack as deep as the line, in work in step with its length, and cleared whole", () => {
    // One line of 30,000, and one of a quarter of that: a quarter of the work, not a sixteenth.
    const [w, h] = [200, 150];
    const y = winding(w, h);
    const { line, reads } = worked(y, w, h);
    expect(line.length).toBe(w * h);
    const quarter = worked(winding(w / 2, h / 2), w / 2, h / 2);
    expect(quarter.line.length).toBe((w * h) / 4);
    expect(reads).toBeLessThan(quarter.reads * 4.2);
    expect(F.loadOf(y, line)).toEqual({ items: (w * h) / 3, carriers: w * h });
    must(y, { do: "clearLine", x: 0, y: 0 });
    expect(y.item.every((n) => n === F.NONE)).toBe(true);
  });
});

describe("clearing a line", () => {
  test("empties a running line and changes nothing else: no Coins, the till, the depot, the orders, what the machines hold, or Undo", () => {
    const y = delivering(5);
    must(y, { do: "build", kind: "belt", ...near(-2, 5), dir: 0, id: "laid" });
    // The gatherer's line north-west of the depot, running.
    const start = F.at(y, near(-4, -3).x, near(-4, -3).y);
    const line = F.beltLine(y, start);
    expect(F.loadOf(y, line).items).toBeGreaterThan(0);
    const kept = (): unknown => ({
      till: y.till,
      bank: y.bank,
      depot: Array.from(y.depot),
      sold: y.sold,
      paid: y.paid,
      board: y.board.map((o) => [o.id, Array.from(o.filled)]),
      done: [...y.done],
      holders: [Array.from(y.holders.stock), Array.from(y.holders.out), Array.from(y.holders.work)],
      history: y.history.map((e) => e.id),
      pieces: [Array.from(y.kind), Array.from(y.dir), Array.from(y.grade), Array.from(y.tint)],
      elsewhere: Array.from(y.item).filter((_, i) => !line.includes(i)),
    });
    const before = kept();
    const did = give(y, { do: "clearLine", ...near(-4, -3) });
    if ("refused" in did) throw new Error(did.why);
    expect(did.coins).toEqual([]);
    expect(did.log).toEqual([]);
    expect(kept()).toEqual(before);
    expect(line.every((i) => y.item[i] === F.NONE)).toBe(true);
    // Undo still undoes what was done before it: the belt laid.
    must(y, { do: "undo", entry: "laid" });
    expect(F.kindAt(y, near(-2, 5).x, near(-2, 5).y)).toBe(F.NONE);
  });

  test("is refused where no belt stands, and on a line with nothing on it, changing nothing", () => {
    const y = delivering(5);
    const refusal = (c: Record<string, unknown>): unknown => {
      const text = F.encode(y);
      const did = give(y, c);
      expect(F.encode(y)).toBe(text);
      return "refused" in did ? [did.refused, did.why] : did;
    };
    const none = ["nothing_to_clear", "There is no belt here"];
    // The depot, a gatherer, bare ground, and off the map.
    expect(refusal({ do: "clearLine", ...near(0, 0) })).toEqual(none);
    expect(refusal({ do: "clearLine", ...near(-5, -3) })).toEqual(none);
    expect(refusal({ do: "clearLine", ...near(0, 9) })).toEqual(none);
    expect(refusal({ do: "clearLine", x: 255, y: 255 })).toEqual(none);
    must(y, { do: "clearLine", ...near(-4, -3) });
    expect(refusal({ do: "clearLine", ...near(-4, -3) })).toEqual([
      "nothing_to_clear",
      "There is nothing on this line",
    ]);
    // A tile off the wire does not read.
    expect(F.readCommand({ do: "clearLine", x: -1, y: 2, tick: 0 })).toBeNull();
  });
});
