import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";

import { type Ctx, isRefused } from "@sequoia-leaf/core";
import type { Habit } from "@sequoia-leaf/raid/bot.ts";
import { catalogAt } from "@sequoia-leaf/raid/content/catalog.ts";
import { ENDLESS } from "@sequoia-leaf/raid/content/endless.ts";
import { LEGACY_ERA } from "@sequoia-leaf/raid/content/releases.ts";
import { resolveFight } from "@sequoia-leaf/raid/fight/engine.ts";
import { boardMet, keptEra } from "@sequoia-leaf/raid/foe.ts";
import { fightRecord, readFight, replayOf } from "@sequoia-leaf/raid/fought.ts";
import { RAID, type Table } from "@sequoia-leaf/raid/game.ts";
import { picksOf, startRun } from "@sequoia-leaf/raid/run.ts";
import { advance } from "@sequoia-leaf/raid/sitting/clock.ts";
import { decodeSitting, encodeSitting } from "@sequoia-leaf/raid/sitting/keep.ts";
import { CAT } from "@sequoia-leaf/raid/testkit.ts";

import {
  differences,
  ERA_GOLDENS,
  eraFightLines,
  eraSetup,
  fightLine,
  fightLines,
  goldenSetup,
  HABITS,
  keysNow,
  type Line,
  pinned,
  type Pins,
  readPins,
  rowName,
  runLine,
  RUNS_A_HABIT,
  Seen,
  SHAPES,
  sittingGoldens,
  STORED,
  VERSIONS,
  written,
  writtenEra,
  writtenEraPool,
  writtenPins,
  writtenPool,
} from "./golden.ts";

/**
 * The goldens (`golden.ts`) against what the rules do now. A golden that differs fails with a line
 * for each difference: regenerate with `bun review/golden.ts --write`, and say why in the PR.
 */
const seen = new Seen();
const pool = writtenPool();
const played = new Map<string, Line>();
/** A habit's runs from `from` up to `to` (all of them by default), each played once in this file, in order. */
const runsOf = (habit: Habit, from = 0, to = RUNS_A_HABIT): Line[] =>
  Array.from({ length: to - from }, (_, k) => {
    const key = `${habit.name} ${from + k}`;
    const line = played.get(key) ?? runLine(habit, from + k, seen);
    played.set(key, line);
    return line;
  });
const sittings: Line[] = [];
const sittingsNow = (): Line[] => {
  if (sittings.length === 0) sittings.push(...sittingGoldens(seen));
  return sittings;
};

describe("the golden fights", () => {
  test("each plays as written, its setup and every event", () => {
    expect(differences(written("fights"), fightLines(pool))).toEqual([]);
  });
  test("each kept as a fight's row, as Leaf writes and stores one, plays again from it to every event", () => {
    const run = startRun(1, { era: CAT.era });
    const replayed = Array.from({ length: 500 }, (_, n) => {
      const setup = goldenSetup(pool, n);
      const row: unknown = JSON.parse(JSON.stringify(fightRecord(1, run, { setup, outcome: resolveFight(setup) })));
      const kept = replayOf(row);
      if (!kept) throw new Error(`golden fight ${n} kept as a row does not play again`);
      return fightLine(pool, n, kept);
    });
    expect(differences(written("fights"), replayed)).toEqual([]);
  });
  test("between them field every figure, trouble, item and fight boon of the pool", () => {
    const setups = Array.from({ length: 500 }, (_, n) => goldenSetup(pool, n));
    const figures = setups.flatMap((s) => s.sides.flatMap((p) => p.figures));
    const fielded = new Set<string>([...figures.map((p) => p.kind), ...figures.flatMap((p) => p.items)]);
    const brought = new Set<string>(setups.flatMap((s) => s.sides.flatMap((p) => p.boons)));
    const items = [...pool.components, ...pool.finished, ...Object.keys(pool.emblems)];
    expect([...pool.figures, ...pool.troubles, ...items].filter((id) => !fielded.has(id))).toEqual([]);
    expect(pool.boons.filter((id) => !brought.has(id))).toEqual([]);
    expect(figures.some((p) => (p.level ?? 0) > 0) && figures.some((p) => p.fed > 0)).toBe(true);
  });
});

describe("the golden fights at the latest eras", () => {
  test.each([...ERA_GOLDENS])("at %s, each plays as written, its setup and every event", (release) => {
    expect(writtenEra(release)).toHaveLength(100);
    expect(differences(writtenEra(release), eraFightLines(writtenEraPool(release), release))).toEqual([]);
  });
  test.each([...ERA_GOLDENS])("at %s, each kept as a fight's row plays again from it to every event", (release) => {
    const at = writtenEraPool(release);
    const run = startRun(1, { era: CAT.era });
    const replayed = Array.from({ length: 100 }, (_, n) => {
      const setup = eraSetup(at, release, n);
      const row: unknown = JSON.parse(JSON.stringify(fightRecord(1, run, { setup, outcome: resolveFight(setup) })));
      const kept = replayOf(row);
      if (!kept) throw new Error(`fight ${n} at ${release} kept as a row does not play again`);
      return fightLine(at, n, kept);
    });
    expect(differences(writtenEra(release), replayed)).toEqual([]);
  });
});

describe("the golden runs", () => {
  // A tenth of a habit's runs to a test: a test's work, not the machine's load, keeps it inside its
  // time. A quarter of the sensible bot's took 23 s of a test's 20 beside 32 busy processors.
  const TENTH = RUNS_A_HABIT / 10;
  const tenths = HABITS.flatMap((h) =>
    Array.from({ length: 10 }, (_, q): [string, number, number, Habit] => [h.name, q * TENTH, (q + 1) * TENTH - 1, h]),
  );
  test.each(tenths)("the %s bot's runs %d to %d play as written", (name, first, last, habit) => {
    const was = written("runs").filter((l) => {
      const [run, who, n] = l.id.split(" ");
      return run === "run" && who === name && Number(n) >= first && Number(n) <= last;
    });
    expect(differences(was, runsOf(habit, first, last + 1))).toEqual([]);
  });
  test("are of every habit the bot has, and no other, a hundred runs each", () => {
    const names = new Set(written("runs").map((l) => l.id.split(" ")[1]));
    expect([...names]).toEqual(HABITS.map((h) => h.name));
    expect(written("runs")).toHaveLength(HABITS.length * RUNS_A_HABIT);
  });
});

describe("the golden sittings", () => {
  test("eight regulars, and two members beside six regulars, go as written to the end", () => {
    expect(differences(written("sittings"), sittingsNow())).toEqual([]);
  });
});

describe("the keys each stored shape is written with", () => {
  test("are pinned beside its version, and are the keys pinned there", () => {
    for (const habit of HABITS) runsOf(habit);
    sittingsNow();
    const pins = writtenPins();
    expect(SHAPES.filter((shape) => !pins.get(shape)?.has(VERSIONS[shape]))).toEqual([]);
    expect(pinned(pins, keysNow(seen)).refused).toEqual([]);
  });
  test("moved under the same version are refused; under a new one they are pinned beside the old", () => {
    const keys = new Map(SHAPES.map((shape) => [shape, ["a", "b"]]));
    const was: Pins = new Map(SHAPES.map((shape) => [shape, new Map([[VERSIONS[shape], ["a", "b"]]])]));
    expect(pinned(was, keys).refused).toEqual([]);
    const gained = pinned(was, new Map([...keys, ["table", ["a", "b", "c"]]]));
    expect(gained.refused).toEqual([
      `table is written with other keys at version ${VERSIONS.table} (+c): a stored shape that changes takes a new version`,
    ]);
    const older: Pins = new Map([...was, ["table", new Map([[VERSIONS.table - 1, ["a"]]])]]);
    const next = pinned(older, new Map([...keys, ["table", ["a", "b", "c"]]]));
    expect(next.refused).toEqual([]);
    expect([...(next.pins.get("table") ?? [])]).toEqual([
      [VERSIONS.table - 1, ["a"]],
      [VERSIONS.table, ["a", "b", "c"]],
    ]);
    expect(readPins("table 3\n  a\n  b\nsitting 1\n  c\n")).toEqual(
      new Map([
        ["table", new Map([[3, ["a", "b"]]])],
        ["sitting", new Map([[1, ["c"]]])],
      ]),
    );
  });
});

const rows = (shape: string): [string, string][] =>
  readdirSync(STORED)
    .filter((name) => name.startsWith(`${shape}-v`))
    .map((name): [string, string] => [name, readFileSync(new URL(name, STORED), "utf8")]);
const ctx = (seed = 7): Ctx => ({
  now: Date.UTC(2026, 10, 28),
  player: { id: "00000000-0000-4000-8000-00000000601d", guest: false },
  seed,
  room: 1e9,
  awards: [],
  postcards: {},
});
const read = (text: string): Table => {
  const table = RAID.decode(text);
  if (!table) throw new Error("does not read");
  return table;
};
const met = (data: unknown) => ({
  player: "00000000-0000-4000-8000-0000000060d2",
  name: "Another member",
  data,
  of: 1,
});

describe("every row the goldens keep", () => {
  test("is there for every case at every version the goldens see", () => {
    for (const habit of HABITS) runsOf(habit);
    sittingsNow();
    expect([...seen.rows.keys()].filter((name) => !existsSync(new URL(name, STORED)))).toEqual([]);
    expect(rowName("sitting", "open")).toBe(`sitting-v${VERSIONS.sitting}-open.json`);
  });
  test.each(rows("table"))("%s reads, reads the same once stored again, and plays on", (_, text) => {
    const table = read(text);
    expect(read(RAID.encode(table))).toEqual(table);
    const view = RAID.view(table, ctx());
    const run = view.held.main ?? view.held.endless;
    if (!run) throw new Error("a table row with no run");
    const aim = view.held.main ? {} : { endless: true };
    const next = run.stage.phase === "fight" ? "take" : picksOf(run).length > 0 ? "choose" : "fight";
    const c = RAID.command({ do: next, option: 0, ...aim });
    if (!c) throw new Error("no command");
    const done = RAID.apply(table, c, ctx());
    expect(isRefused(done) ? done.refused : "done").toBe("done");
  });
  test.each(rows("sitting"))(
    "%s reads, reads the same once stored again, and goes on to its next deadline",
    (name, text) => {
      const t = decodeSitting(text);
      if (!t) throw new Error("does not read");
      expect(decodeSitting(encodeSitting(t))).toEqual(t);
      if (name.includes("past-room-15")) expect(t.room).toBeGreaterThanOrEqual(15);
      const next = advance(t, t.stage.at === "over" ? t.stage.ended : t.stage.until);
      expect(decodeSitting(encodeSitting(next))).toEqual(next);
    },
  );
  test.each(rows("fight"))(
    "%s reads as Leaf reads a fight, and the same; one kept before records said their course, pool and era, with those its way said; one kept before they kept their setup, with none",
    (_, text) => {
      const row: Record<string, unknown> = JSON.parse(text);
      const said = { main: ["trail", "fair"], own: ["trail", "own"], wilds: ["wilds", "fair"], deep: ["deep", "fair"] };
      const [course, whose] = Object.entries(said).find(([way]) => way === row.way)?.[1] ?? [];
      const older = {
        ...(row.course === undefined && { course, pool: whose, era: CAT.era }),
        ...(row.setup === undefined && { setup: null }),
      };
      const kept: unknown = readFight(row);
      expect(kept).toEqual({ ...row, ...older });
    },
  );
  test.each(rows("board"))("%s is met as a board, with levels only on a lane that keeps them", (name, text) => {
    const data: unknown = JSON.parse(text);
    // Met by a run of the era it was kept in: one kept before boards said, by the tests' own.
    const cat = catalogAt(keptEra(data) ?? LEGACY_ERA);
    if (name.includes("-own")) {
      expect(boardMet(cat, met(data), true)?.figures.some((p) => (p.level ?? 0) > 0)).toBe(true);
    } else {
      const board = boardMet(cat, met(data), false, name.includes("-held") ? ENDLESS.chairs : 0);
      expect(board?.figures.length).toBeGreaterThan(0);
      expect(board?.figures.some((p) => p.level !== undefined)).toBe(false);
    }
  });
  test.each(rows("depth"))("%s is a room, counting from 1", (_, text) => {
    const { room }: { room: unknown } = JSON.parse(text);
    expect(Number.isInteger(room) && typeof room === "number" && room >= 1).toBe(true);
  });
});

describe("how goldens differ", () => {
  test("a line a golden: changed in words, changed in a hash only, new, gone", () => {
    const was: Line[] = [
      { id: "a", says: "won", hashes: "setup 1 fight 2" },
      { id: "b", says: "lost", hashes: "setup 1 fight 2" },
      { id: "c", says: "lost", hashes: "setup 1 fight 2" },
    ];
    const now: Line[] = [
      { id: "a", says: "lost", hashes: "setup 1 fight 3" },
      { id: "b", says: "lost", hashes: "setup 1 fight 3" },
      { id: "d", says: "won", hashes: "setup 4 fight 5" },
    ];
    expect(differences(was, now)).toEqual([
      "  a: won -> lost",
      "  b: lost (fight differs)",
      "+ d | won | setup 4 fight 5",
      "- c | lost | setup 1 fight 2",
    ]);
  });
});
