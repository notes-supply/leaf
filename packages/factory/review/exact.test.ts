/**
 * The check that a change to the rules changed nothing (`exact.ts`): a yard's line is the same each
 * time it is made, records the hour it ran, and any field that moves is named by yard and field.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { staged } from "../test/yards.ts";
import { compare, forgetting, type Line, readRecording, recording, TICKS, UNCHANGED } from "./exact.ts";

const text = F.FACTORY.encode(staged("small"));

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

  test("a recording against itself has no difference; a field moved, or a yard missing, is one", () => {
    const moved: Line = { ...line, till: 1 + Number(line.till) };
    const a = recording(UNCHANGED, [line]);
    expect(compare(a, a)).toEqual([]);
    expect(compare(a, recording(UNCHANGED, [moved])).map((d) => `${d.yard} ${d.field}`)).toEqual(["small till"]);
    expect(compare(a, recording(UNCHANGED, [])).map((d) => `${d.yard} ${d.field} ${d.b}`)).toEqual([
      "small (yard) missing",
    ]);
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
});
