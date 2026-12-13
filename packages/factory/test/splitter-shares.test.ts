/**
 * A splitter's shares (`src/shares.ts`, the command `shares`): whole numbers for its ways out, dealt in
 * one fixed order a round at a time, exact at every round's end however long it runs; a way whose turn
 * it is that cannot take its thing holds the splitter, no other way getting more than its share,
 * unless it is told to spill; kept and read back mid-round, copied, undone; and a way shut, turned in
 * or put first takes its share away.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { give, must } from "./yards.ts";

const PLANK = F.item("plank");
/** A bare land as a record keeps it, so a yard on it reads back onto it by its id. */
const land = ((): F.Land => {
  const [w, h] = [34, 20];
  const text = F.landText({
    w,
    h,
    deposit: new Uint8Array(w * h).fill(F.NONE),
    water: new Uint8Array(w * h),
    trunk: new Uint8Array(w * h),
    plot: new Uint8Array(w * h),
    plots: [{ id: "yard", name: "The Yard", why: "", price: 0, ring: 0, step: 0 }],
    depot: [26, 10],
  });
  const made = F.landFromRecord(text, new Bun.CryptoHasher("sha256").update(text).digest("hex"));
  if (!made) throw new Error("the land does not read back");
  return made;
})();
const lands: F.Lands = new Map([[land.id ?? "", land]]);

/** Ahead, left and right of a splitter at (9, 10) facing east: the tiles its ways hand to, and the crates beyond. */
const WAYS = [
  { belt: [10, 10, 0], crate: [11, 10, 0] },
  { belt: [9, 9, 3], crate: [9, 8, 3] },
  { belt: [9, 11, 1], crate: [9, 12, 1] },
] as const;

/**
 * A yard with every goal done, a crate of `n` planks at (8, 10) handing into a splitter at (9, 10)
 * facing east, and for each of `ways` (0 ahead, 1 left, 2 right) a belt out of it into a crate.
 */
function splitter(n: number, ways: readonly number[] = [0, 1, 2]): { y: F.Yard; at: number } {
  const y = F.create({ land, tier: F.TIERS.length, seed: 1 });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  must(y, { do: "build", kind: "crate", x: 8, y: 10, dir: 0 });
  const source = F.holderOf(y, F.at(y, 8, 10));
  for (let k = 0; k < n; k++) F.put(y.holders, source, PLANK);
  must(y, { do: "build", kind: "splitter", x: 9, y: 10, dir: 0 });
  for (const w of ways) {
    const { belt, crate } = WAYS[w] ?? WAYS[0];
    must(y, { do: "build", kind: "belt", x: belt[0], y: belt[1], dir: belt[2] });
    must(y, { do: "build", kind: "crate", x: crate[0], y: crate[1], dir: crate[2] });
  }
  return { y, at: F.at(y, 9, 10) };
}

/** The planks gone each way: on its belt and in its crate. */
const gone = (y: F.Yard): number[] =>
  WAYS.map(({ belt, crate }) => {
    const b = F.at(y, belt[0], belt[1]);
    const r = F.holderOf(y, F.at(y, crate[0], crate[1]));
    const onBelt = y.kind[b] === F.BELT && y.item[b] === PLANK ? 1 : 0;
    return (
      onBelt +
      (r < 0 ? 0 : F.held(y.holders, r, PLANK) + (y.holders.out[r] === PLANK ? 1 + (y.holders.more[r] ?? 0) : 0))
    );
  });

const share = (y: F.Yard, each: readonly [number, number, number] | null, spill = false): string => {
  const did = give(y, { do: "shares", x: 9, y: 10, each, spill });
  return "refused" in did ? `${did.refused}: ${did.why}` : "done";
};

describe("a splitter's shares", () => {
  test("go on the wire as they are read, whole numbers to 12, at least one above 0", () => {
    const c = F.readCommand({ tick: 0, do: "shares", x: 9, y: 10, each: [1, 5, 0], spill: true });
    expect(c).toMatchObject({ do: "shares", x: 9, y: 10, each: [1, 5, 0], spill: true });
    expect(F.readCommand({ tick: 0, do: "shares", x: 9, y: 10, each: null, spill: false })).toMatchObject({
      each: null,
    });
    for (const each of [
      [1, 13, 0],
      [1, -1, 0],
      [1, 2],
      [1, 1.5, 0],
    ])
      expect(F.readCommand({ tick: 0, do: "shares", x: 9, y: 10, each, spill: false })).toBeNull();
    const { y } = splitter(0);
    expect(share(y, [0, 0, 0])).toBe("cannot_set_shares: Shares are whole numbers, at least one above 0");
    expect(F.dealOrder(F.packShares([1, 5, 0], false))).toEqual(Uint8Array.from([1, 1, 0, 1, 1, 1]));
    expect(F.dealOrder(F.packShares([2, 1, 1], false))).toEqual(Uint8Array.from([0, 1, 2, 0]));
  });

  test.each([
    [[1, 5, 0], 6],
    [[2, 1, 1], 4],
    [[3, 0, 7], 10],
  ] as const)("%p: at the end of every round, exactly its share each way, however long it runs", (each, round) => {
    const { y } = splitter(round * 6);
    expect(share(y, each)).toBe("done");
    let rounds = 0;
    for (let t = 0; t < 4000 && rounds < 6; t++) {
      F.step(y);
      const g = gone(y);
      const sent = g.reduce((a, b) => a + b, 0);
      if (sent > 0 && sent % round === 0 && sent / round > rounds) {
        rounds = sent / round;
        expect(g).toEqual(each.map((s) => s * rounds));
      }
    }
    expect(rounds).toBe(6);
  });

  test("a way that cannot take its thing holds the splitter, the others getting no more than their share; told to spill, the next way takes it", () => {
    for (const spill of [false, true]) {
      // No belt to the left: its turn comes and nothing takes its thing.
      const { y } = splitter(40, [0, 2]);
      expect(share(y, [1, 1, 1], spill)).toBe("done");
      for (let t = 0; t < 2000; t++) F.step(y);
      // Held: ahead's one, and the left's turn waits for ever. Spilling: the left's third goes right, after it.
      expect(gone(y)).toEqual(spill ? [14, 0, 26] : [1, 0, 0]);
    }
  });

  test("kept and read back mid-round, it deals on from where it was, as the one kept", () => {
    const { y } = splitter(60);
    expect(share(y, [1, 5, 0], true)).toBe("done");
    for (let t = 0; t < 60 && (y.shares.get(F.at(y, 9, 10))?.dealt ?? 0) === 0; t++) F.step(y);
    expect(y.shares.get(F.at(y, 9, 10))?.dealt ?? 0).toBeGreaterThan(0);
    const copy = F.decode(F.encode(y), lands);
    if (!copy) throw new Error("not read back");
    expect(copy.shares.get(F.at(copy, 9, 10))).toEqual(y.shares.get(F.at(y, 9, 10)));
    for (let t = 0; t < 600; t++) {
      F.step(y);
      F.step(copy);
      if (F.check(y) !== F.check(copy)) throw new Error(`parted ${t} ticks after the read-back`);
    }
    expect(F.encode(copy)).toBe(F.encode(y));
  });

  test("set, they forget Undo as a recipe does; a copy keeps them; none sends in turn again; a way shut, turned in or put first takes its share", () => {
    const { y, at } = splitter(0);
    must(y, { id: "c-0", do: "copy", tiles: [at], turns: 0, x: 15, y: 17 });
    must(y, { id: "s-1", do: "shares", x: 9, y: 10, each: [1, 2, 3], spill: false });
    expect([F.sharesAt(y, at), y.history.length]).toEqual([F.packShares([1, 2, 3], false), 0]);
    must(y, { id: "c-1", do: "copy", tiles: [at], turns: 0, x: 15, y: 15 });
    expect(F.sharesAt(y, F.at(y, 15, 15))).toBe(F.packShares([1, 2, 3], false));
    must(y, { id: "u-1", do: "undo", entry: "c-1" });
    expect(F.sharesAt(y, F.at(y, 15, 15))).toBe(0);
    expect(share(y, null)).toBe("done");
    expect(F.sharesAt(y, at)).toBe(0);
    expect(share(y, [1, 2, 3])).toBe("done");
    must(y, { do: "way", x: 9, y: 10, way: 1, open: false });
    expect(F.sharesAt(y, at)).toBe(F.packShares([1, 0, 3], false));
    expect(share(y, [1, 2, 3])).toBe("cannot_set_shares: That way is shut");
    must(y, { do: "first", x: 9, y: 10, way: 0 });
    expect(F.sharesAt(y, at)).toBe(0);
  });
});
