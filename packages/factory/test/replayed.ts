/**
 * The tick gives the same yards it gave when the record was written (`replays.ts`): every replay's
 * digests, line for line. A line that differs says which hour (or which fifty commands) of which
 * replay went otherwise first. The replays are dealt in turn into `PARTS` parts, a file of tests
 * each (`replays-1.test.ts` and on), so that they run side by side: one after another they take
 * about a minute, the longest part about 18 seconds.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";

import { RECORD, replay, REPLAYS } from "./replays.ts";

/** How many parts the replays are dealt into, and so how many files of tests there are. */
const PARTS = 4;

const record: unknown = await Bun.file(RECORD).json();
/** The lines the record has for a replay: none for one it does not have. */
function kept(name: string): string[] {
  const lines: unknown = typeof record === "object" && record !== null ? Reflect.get(record, name) : undefined;
  return Array.isArray(lines) ? lines.filter((l) => typeof l === "string") : [];
}

/** The tests of part `n` of the replays, 1 to `PARTS`: every `PARTS`th replay from the `n`th. */
export function replays(n: number): void {
  describe(`the tick gives the yards the record has, part ${n} of ${PARTS}`, () => {
    if (n === 1)
      test("every part has its file, so every replay is run", () => {
        const files = readdirSync(import.meta.dir).filter((f) => /^replays-\d+\.test\.ts$/.test(f));
        expect(files.toSorted()).toEqual(Array.from({ length: PARTS }, (_, i) => `replays-${i + 1}.test.ts`));
      });
    for (const [name, run] of REPLAYS.filter((_, i) => i % PARTS === n - 1))
      test(
        name,
        () => {
          expect(replay(run)).toEqual(kept(name));
        },
        60_000,
      );
  });
}
