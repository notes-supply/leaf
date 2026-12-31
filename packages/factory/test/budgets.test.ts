/**
 * The budgets, each held by a test that counts what it names: on a working yard of about 6,000
 * pieces on 112 by 84 tiles made by the scale study's generator (`big-yard.ts`), and on the most a
 * yard can hold. What is measured and not promised is printed beside them. What takes time, the
 * median tick, is held by the pins (`time.pins.ts`), which run on a machine of their own.
 */
import { beforeAll, describe, expect, test } from "bun:test";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

import * as F from "../src/index.ts";
import { gen, land, MAKING_MS, pieces, remade, running, saveBlueprints } from "./big-yard.ts";
import { busyYard } from "./busy-yard.ts";
import { loopIn, makes, reached } from "./calls.ts";
import { widened } from "./land.ts";
import { countReads } from "./reads.ts";
import { delivering, staged } from "./yards.ts";

const kb = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KB`;
/** The bytes text takes as the store keeps it. */
const utf8 = (s: string): number => Buffer.byteLength(s, "utf8");

beforeAll(() => void gen(), MAKING_MS);

describe("the generated yard", () => {
  test("is about 6,000 pieces", () => {
    expect(pieces(gen().y)).toBeGreaterThan(5500);
  });
});

/** What a function makes, as the allocation guard names it: the function and the kind, without the text it was found in. */
const kindOf = (m: string): string => m.split(": ").slice(0, 2).join(": ");

/**
 * What a yard of about 6,000 pieces may hold: every array it reaches but its land, as the page and
 * Leaf hold it after building it (its side tables grown as they were built, not as read back).
 * 440 KB since tier 5: each holder's row keeps a count of each of 40 things, not 30 (28 KB at this
 * yard's 1,395 rows), and two parts of its own, a mix's place and work past a half-tick (3 KB). 460 KB
 * since tier 6: 47 things, not 40 (14 bytes more a row: 20 KB at 1,395 rows). 480 KB since tier 7: 52
 * things, not 47 (10 bytes more a row: 13.6 KB at 1,395 rows), and a tunnel's row under the ground is
 * 32 tiles long, not 20 (24 bytes more a row: 11.1 KB at its 473 rows). 500 KB since tier 8: 61
 * things, not 52 (18 bytes more a row: 24.5 KB at 1,395 rows), and the yard's 15 launch numbers (60 bytes).
 * 520 KB since a yard may stand on a land past 255 tiles a side: a blueprint's pieces are 16-bit
 * numbers, 10 bytes more a piece (10.7 KB at this yard's 1,072).
 * 560 KB since tier 9: 69 things, not 61 (16 bytes more a row: 22.3 KB at 1,395 rows), measured at
 * 530.3 KB, against 507.9 KB before it. It holds the yard to what tier 9's things cost, with room for
 * about ten more things (2.8 KB each), so tier 10's handful fits without raising it again. Tier 10's
 * one thing, the steel hull, measured 533.1 KB, against 530.3 KB before it: the pin stands.
 * 650 KB since seams: 99 things, not 69, the loads (`SEAMS`), each a count on every holder's row,
 * measured at 632.1 KB, against 548.1 KB before them.
 */
const HELD_MOST = 650 * 1024;

describe("memory", () => {
  test("a yard of about 6,000 pieces, as built, holds under 650 KB: every array it reaches but its land", () => {
    const y = remade(land.w, land.h);
    saveBlueprints(y);
    expect(F.bytesHeld(y)).toBeLessThan(HELD_MOST);
    console.log(
      `held, at ${pieces(y)} pieces, as built: ${kb(F.bytesHeld(y))}; read back: ${kb(F.bytesHeld(running()))}`,
    );
    // The letter's tally of what came in while its owner was away is held too, when there is one.
    const held = F.bytesHeld(y);
    y.away = { seconds: 600, coins: 0, made: F.counts() };
    expect(F.bytesHeld(y)).toBe(held + F.ITEM_COUNT * 8);
    y.away = null;
  }, 60_000);

  // 1.5 MB since tier 5: every holder keeps a count of each of 40 things, not 30, on the land of seven plots by seven.
  // 1.75 MB since tier 8: 61 things, not 52 (18 bytes more a row: 186 KB at the 10,598 rows its 8,546 crates have grown to).
  // 2.65 MB since the fourth ring: nine plots by nine hold 14,393 crates, not 8,546 (2,572 KB, from 1,693). It is the
  // most one yard can hold, in the page and in Leaf. The page holds one yard. Leaf holds a copy for each yard it has a
  // job for, and keeps the copies past them by stored text (`HELD_TEXT_BYTES`, 4 MiB in all). This yard is 40 KB of
  // text and 4.5 MB of heap decoded, as many times its text as 8,546 crates were (24 KB and 2.7 MB), so that bound
  // holds no more of them than before: about 460 MB at worst. Its text is far under what a SQLite row may be, and a
  // yard is never sent to Leaf, whose requests stop at 1 MiB.
  // 3 MB since tier 9: 69 things, not 61 (16 bytes more a row: 249 KB at the rows its 14,393 crates have grown to),
  // measured at 2,821 KB, against 2,572 KB before it, with room for tier 10's handful of things (about 31 KB each).
  // Its text is the same 39.4 KB; a copy of it decoded is 5.06 MB of heap, against 4.62 MB, so Leaf's copies kept by
  // stored text (103 of it in 4 MiB) are about 521 MB at worst, against 476 MB.
  // Tier 10's one thing, the steel hull: 2,853 KB, against 2,821 KB, under the same pin; its text the same 39.4 KB,
  // a copy decoded 5.06 MB against 5.01 MB measured beside it on main, so Leaf's 103 copies about 521 MB at worst.
  test("at worst, a yard of nothing but crates, as many as the guild's land holds with every plot of it owned, holds under 4 MB", () => {
    const y = F.create({ tier: 4, seed: 1 });
    const guild = y.land;
    for (const p of guild.plots) if (!y.plots.includes(p.plot)) y.plots.push(p.plot);
    let room = 0;
    for (let z = 0; z < guild.h; z++)
      for (let x = 0; x < guild.w; x++) {
        if (F.refusal(y, F.CRATE, x, z, Infinity) !== null) continue;
        room++;
        F.build(y, F.CRATE, x, z, 0, Infinity);
      }
    F.rewire(y);
    expect(y.kind.filter((k) => k === F.CRATE).length).toBe(room);
    expect(room).toBeGreaterThan(14_000);
    // 4 MB since seams: 30 more things a row, measured 3.86 MB against 2.95 MB before them.
    expect(F.bytesHeld(y)).toBeLessThan(4 * 1024 * 1024);
    console.log(`held, ${room} crates: ${kb(F.bytesHeld(y))}`);
  }, 60_000);
});

describe("kept", () => {
  test("packed, under 40 KB; as the store keeps it, UTF-8 text with its pieces and blueprints in base64, under 56 KB", () => {
    const text = F.encode(running());
    const rec: unknown = JSON.parse(text);
    if (typeof rec !== "object" || rec === null || !("cells" in rec)) throw new Error("the kept yard is not a record");
    const cells = typeof rec.cells === "string" ? F.fromBase64(rec.cells) : null;
    const kept = "blueprints" in rec && Array.isArray(rec.blueprints) ? rec.blueprints : [];
    const prints = kept.map((b: unknown) => (typeof b === "string" ? F.fromBase64(b) : null));
    if (!cells) throw new Error("the kept yard has no pieces' bytes");
    expect(cells.length).toBeGreaterThan(10_000);
    expect(prints.filter((b) => b !== null && b.length >= F.PIECE_PARTS * 100).length).toBe(3);
    const rest = utf8(JSON.stringify({ ...rec, cells: "", blueprints: prints.map(() => "") }));
    const packed = rest + cells.length + prints.reduce((n, b) => n + (b?.length ?? 0), 0);
    expect(packed).toBeLessThan(40 * 1024);
    expect(utf8(text)).toBeLessThan(56 * 1024);
    console.log(`kept: packed ${kb(packed)}, as text ${kb(utf8(text))} (pieces ${kb(cells.length)})`);
  }, 60_000);
});

interface Window {
  /** What each collection in it says was allocated since the last, in KB: the first is the one that opens it. */
  readonly kb: readonly number[];
  readonly filled: number;
  readonly came: number;
}
/** Runs `alloc.ts` on a yard's text in a Bun of its own, and reads its windows off the collector's log. */
function windows(text: string, on: "generated" | "guild"): Map<string, Window> {
  const file = `${tmpdir()}/factory-alloc-${process.pid}-${on}.txt`;
  writeFileSync(file, text);
  const child = Bun.spawnSync([process.execPath, `${import.meta.dir}/alloc.ts`, file, on], {
    // The compiler on the main thread, so it compiles at the same ticks every run, never in a window by chance.
    env: {
      ...process.env,
      BUN_JSC_logGC: "1",
      BUN_JSC_useConcurrentJIT: "0",
      // Only this scheduler logs the ca= byte counter between the two forced collections.
      BUN_JSC_useStochasticMutatorScheduler: "1",
    },
  });
  rmSync(file);
  const log = child.stderr.toString();
  if (child.exitCode !== 0) throw new Error(log.slice(-2000));
  return new Map(
    [...log.matchAll(/BEGIN (\w+)\n([\s\S]*?)END \1 (\d+) (\d+)/g)].map((m): [string, Window] => [
      m[1] ?? "",
      {
        kb: [...(m[2] ?? "").matchAll(/=> \w+Collection, ca=([\d.]+)kb/g)].map((c) => Number(c[1])),
        filled: Number(m[3]),
        came: Number(m[4]),
      },
    ]),
  );
}
/** What a window allocated after the collection that opened it. */
const since = (w: Window | undefined): string => kb((w?.kb.slice(1) ?? []).reduce((a, b) => a + b, 0) * 1024);

describe("allocation", () => {
  test("a tick of a yard whose plumbing is worked out, in which no order is filled, allocates nothing: in a thousand ticks no collection, young or full, but the two that open and close the window, and not a byte between them", () => {
    const generated = windows(F.encode(running()), "generated");
    const reference = windows(F.encode(delivering()), "guild");
    expect([...generated.keys()]).toEqual(["steady", "changed", "repowered"]);
    expect([...reference.keys()]).toEqual(["steady", "changed", "repowered", "filled"]);
    // The generated yard's lines end in crates; the delivering yard's at the depot, so its thousand
    // ticks take in things, and go through the orders, without filling one.
    expect(generated.get("steady")).toEqual({ kb: [expect.any(Number), 0], filled: 0, came: 0 });
    expect(reference.get("steady")).toEqual({ kb: [expect.any(Number), 0], filled: 0, came: expect.any(Number) });
    expect(reference.get("steady")?.came).toBeGreaterThan(0);
    expect(reference.get("filled")?.filled).toBe(1);
    console.log(
      `allocated: a thousand ticks ${since(generated.get("steady"))}, and ${since(reference.get("steady"))} taking in ${reference.get("steady")?.came} things; the first tick after a change ${since(generated.get("changed"))}, after power may have moved ${since(generated.get("repowered"))} (at ${pieces(running())} pieces); a tick that fills an order ${since(reference.get("filled"))}`,
    );
  }, 60_000);

  test("the check, which the page takes with every command, makes nothing for a tile or a piece: only what it makes once a call", () => {
    const check = reached("check.ts", "check", new Set());
    // Each tile's and piece's part of it, which runs for every piece, makes nothing at all.
    for (const f of [
      "check.ts:pieceWord",
      "check.ts:settingsWord",
      "pieces.ts:waysOn",
      "yard.ts:holderOf",
      "yard.ts:tunnelOf",
    ])
      expect(check.reached).toContain(f);
    // And the loop over the tiles, read on its own: nothing in it makes anything, for any tile.
    const tiles = loopIn("check.ts", "mixPieces", "kind.length");
    expect([tiles.includes("pieceWord"), makes(tiles)]).toEqual([true, []]);
    // What the rest makes, once a call: its hash's closures, its loops over the goals, the orders, the
    // blueprints and history entries. Anything more, a per-tile array among it, is new here.
    expect(check.makes.map(kindOf)).toEqual([
      "check.ts:check: a closure",
      "check.ts:mixGoals: a closure",
      "check.ts:mixGoals: an iterator",
      "check.ts:mixGoals: a copy",
      "check.ts:mixEntries: an iterator",
      "check.ts:mixBoard: an iterator",
    ]);
    // How long it takes here, as a number to read: a shared machine's clock is no limit.
    const y = staged("large");
    const times: number[] = [];
    for (let k = 0; k < 2001; k++) {
      const t = Bun.nanoseconds();
      F.check(y);
      times.push((Bun.nanoseconds() - t) / 1e3);
    }
    console.log(`the check of ${pieces(y)} pieces: ${(times.toSorted((p, q) => p - q)[1000] ?? 0).toFixed(1)} µs`);
  });

  test("nothing the tick calls, in any file, makes an array, object, closure, string or iterator, but where the plumbing is worked out again or an order is filled", () => {
    const excused = new Set([
      // Worked out once after a change, by the first tick after it.
      "rewire",
      // A goal finished, a standing order filled, and a plot's clearing given all it wants.
      "finish",
      // A stage finished or its last special load fitted, once per cargo requirement.
      "finishFreight",
      "filledOrder",
      "filledClearing",
      // A queued clearing given all it wants, handed over, and the next lined up begun (`clearing.ts`): once a clearing.
      "queueHandsOver",
      // A design's measure landing (`designs.ts`): once a measure, at the tick it lands.
      "landedNow",
    ]);
    const tick = reached("tick.ts", "step", excused);
    for (const f of ["orders.ts:deliver", "orders.ts:offer", "land.ts:toward", "yard.ts:put", "wire.ts:nextOf"])
      expect(tick.reached).toContain(f);
    // Each kind's step, which the tick finds by the kind's number: the guard reads them all.
    for (const f of [
      "kinds/line.ts:carryOn",
      "kinds/splitter.ts:hands",
      "kinds/sorter.ts:hands",
      "kinds/under.ts:passUnder",
      "kinds/crate.ts:hands",
      "kinds/maker.ts:work",
      "kinds/gatherer.ts:work",
      "kinds/study.ts:work",
      "kinds/burner.ts:room",
      "kinds/maker.ts:room",
      "kinds/joiner.ts:room",
    ])
      expect(tick.reached).toContain(f);
    expect(tick.makes).toEqual([]);
    // And the guard sees what it looks for: with nothing excused, it finds the plumbing and the orders.
    const all = reached("tick.ts", "step", new Set());
    expect(all.makes.some((m) => m.startsWith("wire.ts:wireSteps: an iterator"))).toBe(true);
    expect(all.makes.some((m) => m.startsWith("wire.ts:wireSteps: new"))).toBe(true);
    expect(all.makes.some((m) => m.startsWith("orders.ts:filledOrder: an object"))).toBe(true);
  });
});

/** The numbers a bare yard on a map of `w` by `h` reads in a tick. */
function bare(w: number, h: number): number {
  const y = F.create({ land: widened(land, w, h), tier: 4 });
  F.rewire(y);
  const reads = countReads(y);
  F.step(y);
  return reads();
}

describe("work in step with what stands", () => {
  test("a floor of backed-up and flowing fast merges reads under 23,000 numbers per tick", () => {
    const y = busyYard();
    for (let j = 0; j < 125; j++) F.step(y);
    expect([...y.factories.values()].filter((f) => f.running)).toHaveLength(15);
    const floor = y.factories.get(F.at(y, 6, 4))?.floor;
    if (!floor) throw new Error("Missing floor");
    Object.assign(floor, { land: { ...floor.land } });
    const before = floor.item.slice();
    const reads = countReads(floor);
    F.step(y);
    const work = reads();
    expect(floor.item.some((n, p) => n !== before[p])).toBe(true);
    expect(floor.wire?.waiting.includes(1)).toBe(true);
    expect(work).toBeLessThan(23_000);
    console.log(`fast merges on a busy floor: ${work} reads`);
  });

  test("a tick reads as many numbers for the same pieces on maps of two sizes", () => {
    // Both maps larger than the generator's, so every piece meets the same ground at every edge.
    const small = remade(land.w + 16, land.h + 12);
    const large = remade(land.w * 2, land.h * 2);
    expect(pieces(large)).toBe(pieces(small));
    expect(Array.from(large.depot)).toEqual(Array.from(small.depot));
    const a = countReads(small);
    const b = countReads(large);
    F.step(small);
    F.step(large);
    expect(a()).toBe(b());
    expect(a()).toBeGreaterThan(pieces(small));
    // A bare yard reads next to nothing, on either map.
    expect(bare(land.w * 2, land.h * 2)).toBe(bare(land.w + 16, land.h + 12));
    console.log(
      `reads in a tick: ${a()} for ${pieces(small)} pieces on ${small.land.w} by ${small.land.h} and on ${large.land.w} by ${large.land.h}; a bare yard ${bare(land.w, land.h)}`,
    );
  }, 60_000);
});

describe("Undo of the whole yard's clocks", () => {
  test("puts every clock back in one count of the slots, however many pieces: timed on the generated yard", () => {
    const y = F.decode(F.encode(running()), land);
    if (!y) throw new Error("does not read");
    y.open = { ...y.open, underclock: true, overclock: true, slots: 1e6 };
    const every = Array.from({ length: y.kind.length }, (_, i) => i);
    // Every piece with a clock to 150%, then to 1/3 in one command; Undo puts each back at 150%.
    const play = (c: Record<string, unknown>): void => {
      const read = F.readCommand({ tick: y.tick, ...c });
      if (!read || "refused" in F.play(y, read)) throw new Error(`${JSON.stringify(c).slice(0, 80)} was refused`);
    };
    play({ id: "c1", do: "clock", tiles: every, n: 3, d: 2 });
    const clocked = F.slotsUsed(y);
    play({ id: "c2", do: "clock", tiles: every, n: 1, d: 3 });
    const t = Bun.nanoseconds();
    play({ id: "u1", do: "undo", entry: "c2" });
    const ms = (Bun.nanoseconds() - t) / 1e6;
    expect(F.slotsUsed(y)).toBe(clocked);
    const set = Array.from(y.holders.den.subarray(0, y.holders.size)).filter((d) => d !== 0).length;
    console.log(`Undo of ${set} pieces' clocks on ${pieces(y)} pieces: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(500);
  });
});
