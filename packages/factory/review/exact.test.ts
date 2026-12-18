/**
 * The check that a change to the rules changed nothing (`exact.ts`): a yard's line is the same each
 * time it is made, records the hour it ran, and any field that moves is named by yard and field.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as F from "../src/index.ts";
import { staged } from "../test/yards.ts";
import { compare, forgetting, gate, type Line, newerIn, readRecording, recording, TICKS, UNCHANGED } from "./exact.ts";
import { sitedLand } from "./sited.ts";

const text = F.FACTORY.encode(staged("small"));

const record = (item: Line) => recording(UNCHANGED, [item]);

describe("the unchanged check", () => {
  const line = UNCHANGED.line("small", text);

  test("a yard is woken and run an hour, and its line says so without its text", () => {
    expect(line.ran).toBe(TICKS);
    expect(Array.isArray(line.coins)).toBe(true);
    expect(JSON.stringify(line)).not.toContain(text.slice(0, 40));
    expect(UNCHANGED.line("small", text)).toEqual(line);
  });

  test("a recording read back is the lines it was written from", () => {
    const back = readRecording(recording(UNCHANGED, [line])).lines.get("small");
    expect(back).toEqual(line);
  });

  test("a private replay keeps each hour with its original yard in folder order, even with the biggest last", () => {
    const folder = mkdtempSync(join(tmpdir(), "replay-"));
    try {
      const mid = F.encode(staged("mid"));
      writeFileSync(join(folder, "01.json"), text);
      writeFileSync(join(folder, "02.json"), '{"v":1}');
      writeFileSync(join(folder, "03.json"), mid);
      const run = Bun.spawnSync([
        process.execPath,
        join(import.meta.dir, "exact.ts"),
        "record",
        folder,
        "--private",
        "--pair",
      ]);
      expect(run.exitCode).toBe(0);
      expect(run.stdout.toString()).toBe(
        recording(UNCHANGED, [{ ...line, yard: "01" }, { yard: "02", read: null }, UNCHANGED.line("03", mid)]),
      );
    } finally {
      rmSync(folder, { recursive: true });
    }
  });

  test("a recording against itself has no difference; a field moved, or a yard missing, is one", () => {
    const moved: Line = { ...line, till: 1 + Number(line.till) };
    const a = recording(UNCHANGED, [line]);
    expect(compare(a, a)).toEqual([]);
    expect(compare(a, recording(UNCHANGED, [moved])).map((d) => `${d.yard} ${d.field}`)).toEqual(["small till"]);
    expect(compare(a, recording(UNCHANGED, [])).map((d) => `${d.yard} ${d.field} ${d.b}`)).toEqual([
      "small (yard) missing",
    ]);
  });

  test("a private gate counts complete hours and reports changed fields without names or saved values", () => {
    const good = record(line);
    const empty = recording(UNCHANGED, []);
    expect(gate([], empty, empty).passed).toBe(false);
    expect(gate(["small"], good, good).passed).toBe(true);
    for (const skip of [{ newer: true }, { read: null }, { refused: "closed" }, { ...line, ran: 1 }]) {
      const bad = record({ ...skip, yard: "small" });
      expect(gate(["small"], bad, bad).passed).toBe(false);
    }
    expect(() => gate(["small"], good, empty)).toThrow();
    expect(() => gate(["small"], good, recording(UNCHANGED, [line, line]))).toThrow();
    expect(gate(["small"], good, record({ ...line, till: "private" }))).toEqual({
      yards: 1,
      compared: 1,
      newer: 0,
      unreadable: 0,
      differences: 1,
      changes: [{ ordinal: 1, field: "till" }],
      passed: false,
    });
  });

  test("Undo's history, which no other rules read, is let go before the yard is read", () => {
    expect(text).toContain('"stamp"');
    const kept = forgetting(text);
    expect(kept).not.toContain('"history"');
    expect(kept).not.toContain('"stamp"');
    expect(forgetting(kept)).toBe(kept);
    expect(UNCHANGED.line("small", kept)).toEqual(line);
  });

  test("a text the rules do not read has a line saying so", () => {
    expect(UNCHANGED.line("bad", '{"v":1}')).toEqual({ yard: "bad", read: null });
  });

  test("a player with an outpost is read on the lands it names, and its line has the outpost's place by its site", () => {
    const { land } = sitedLand({ w: 64, h: 48, ring: 1, at: [16, 12] });
    const y = staged("mid");
    F.addOutpost(y, land, 5);
    const kept = F.encode(y);
    const read = UNCHANGED.line("far", kept, new Map([[land.id ?? "", land]]));
    expect(read["outposts"]).toEqual([{ site: 5, land: expect.any(Array) }]);
    expect(UNCHANGED.line("far", kept)).toEqual({ yard: "far", read: null });
    // A player with none has no such field: the line is as the rules before outposts write it.
    expect("outposts" in line).toBe(false);
  });

  test("a yard kept by a version past these rules has a line saying so, and is no difference against one that reads it", () => {
    const newer = JSON.stringify({ ...JSON.parse(text), v: F.JOINED_MACHINES + 1 });
    expect(UNCHANGED.line("later", newer)).toEqual({ yard: "later", newer: true });
    const one = recording(UNCHANGED, [{ yard: "later", newer: true }]);
    const other = recording(UNCHANGED, [{ ...line, yard: "later" }]);
    expect([compare(one, other), newerIn(one, other)]).toEqual([[], ["later"]]);
  });
});
