import { describe, expect, test } from "bun:test";

import { type Ctx, isRefused } from "@sequoia-leaf/core";

import type { RaidCommand } from "./command.ts";
import type { EndlessWay } from "./content/endless.ts";
import type { FigureId } from "./content/figures.ts";
import { LEGACY_ERA } from "./content/releases.ts";
import { mostResolve } from "./content/rooms.ts";
import { RAID, type Table } from "./game.ts";
import { rackOf, rackSize, withAll } from "./racks.ts";
import { beginFight, choose, type Note, picksOf, type Run, startRun, stopItems, takeTakings } from "./run.ts";
import { wayOn } from "./way.ts";

const at = (seed: number): Ctx => ({
  now: 1_800_000_000_000,
  player: { id: "10000000-0000-0000-0000-0000000000e1", guest: false },
  seed,
  room: 1e9,
  awards: [],
  postcards: {},
});
function done(table: Table, c: RaidCommand, seed = 5): Table {
  const answer = RAID.apply(table, c, at(seed));
  if (isRefused(answer)) throw new Error(`${c.do} was refused: ${answer.refused}`);
  return answer.state;
}

const BEST: FigureId[] = ["greg", "whitefox", "hearthcat", "badger", "crab40", "fogowl", "heron", "apothecary"];
function endless(way: EndlessWay, seed = 11): Run {
  const run = startRun(seed, { era: LEGACY_ERA, way: wayOn({ id: way }) });
  choose(run, 0);
  run.board = run.board.map(() => null);
  BEST.forEach((kind, i) => {
    run.board[i < 5 ? i + 1 : 14 + i] = { id: 100 + i, kind, stars: 3, items: [], fed: 0, fights: 0 };
  });
  run.level = 8;
  return run;
}
// One room: every pick taken as its first option, the fight, the takings. Health is topped up so the run goes on.
function room(run: Run): { notes: Note[]; seed: number; foe: unknown } {
  const notes: Note[] = [];
  while (picksOf(run).length > 0) {
    const did = choose(run, 0);
    if (did.ok) notes.push(...did.notes);
  }
  run.resolve = mostResolve(false);
  const begun = beginFight(run);
  if (!begun.ok) throw new Error(begun.why);
  const taken = takeTakings(run);
  if (!taken.ok) throw new Error(taken.why);
  return { notes: [...notes, ...taken.notes], seed: begun.setup.seed, foe: begun.setup.sides[1] };
}
const offersItems = (run: Run): boolean => picksOf(run).some((c) => c.kind === "component");

describe("no more items, in an endless run", () => {
  for (const way of ["deep", "wilds"] as const) {
    // A boon picked still does what its card says: a charm is its emblem, so the rack holds only what boons gave.
    test(`${way}: 100 rooms with the switch on give no component, item or tool, and none is waited for`, () => {
      const run = endless(way);
      expect(run.noItems).toBe(false);
      expect(stopItems(run, true).ok).toBe(true);
      let fromBoons = rackOf([]);
      for (let i = 0; i < 100; i++) {
        const { notes } = room(run);
        expect(offersItems(run)).toBe(false);
        expect(notes.filter((n) => n.t === "component")).toEqual([]);
        for (const n of notes) if (n.t === "items") fromBoons = withAll(fromBoons, n.items);
      }
      expect(run.stage.phase).toBe("plan");
      expect(run.rack).toEqual(fromBoons);
    });

    test(`${way}: flipped off, the next room offers items again`, () => {
      const run = endless(way);
      stopItems(run, true);
      let offered = false;
      for (let i = 0; i < 30; i++) {
        room(run);
        expect(offersItems(run)).toBe(false);
      }
      stopItems(run, false);
      for (let i = 0; i < 5 && !offered; i++) {
        room(run);
        offered = offersItems(run);
      }
      expect(offered).toBe(true);
    });

    test(`${way}: with the same seed, every foe and every fight's seed are the same with the switch on or off`, () => {
      const on = endless(way);
      const off = endless(way);
      stopItems(on, true);
      for (let i = 0; i < 60; i++) {
        const a = room(on);
        const b = room(off);
        expect([i, a.seed, a.foe]).toEqual([i, b.seed, b.foe]);
      }
      expect(rackSize(off.rack)).toBeGreaterThan(0);
    });
  }

  test("flipped on while a component waits to be picked, the pick goes and the run does not wait for it", () => {
    const run = endless("deep");
    for (let i = 0; i < 20 && !offersItems(run); i++) room(run);
    expect(offersItems(run)).toBe(true);
    stopItems(run, true);
    expect(offersItems(run)).toBe(false);
    expect(beginFight(run).ok).toBe(true);
  });

  test("a kept table reads the switch back as it was, and an endless run kept before it reads with it off", () => {
    const opened = done(RAID.create(at(1)), { do: "start", course: "wilds" }, 2);
    expect(opened.held.endless?.noItems).toBe(false);
    for (const on of [true, false]) {
      const t = done(done(opened, { do: "noItems", on: true, slot: "endless" }), {
        do: "noItems",
        on,
        slot: "endless",
      });
      expect(RAID.decode(RAID.encode(t))?.held.endless?.noItems).toBe(on);
    }
    const kept = JSON.parse(RAID.encode(opened));
    delete kept.held.endless.noItems;
    expect(RAID.decode(JSON.stringify({ ...kept, v: 12 }))?.held.endless?.noItems).toBe(false);
  });

  test("a main run has no switch and refuses it", () => {
    const t = done(RAID.create(at(1)), { do: "start", trail: 0 }, 2);
    expect(t.held.main && "noItems" in t.held.main).toBe(false);
    expect(RAID.apply(t, { do: "noItems", on: true }, at(3))).toEqual({ refused: "not_endless" });
  });
});
