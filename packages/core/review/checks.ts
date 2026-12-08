import { expect, test } from "bun:test";

import { talliedFrom } from "../src/tally.ts";
import { type Pinned, pinsNow, type Seen, type Versions } from "./pins.ts";

export function pinTests(at: Pinned, seen: () => Seen, versions: Versions, logs: string): void {
  test("are written with the keys pinned beside each version the game writes now, and every row first seen is kept", () => {
    expect(pinsNow(at, seen(), versions)).toEqual({ refused: [], undeclared: [], unpinned: [], unkept: [], lost: [] });
  });
  test.each(at.rows("standing").map((r) => [r.path, r.row] as const))("%s reads as it was written", (_, row) => {
    expect(JSON.parse(row.text)).toEqual(row.read);
  });
  // Every log row kept, by the inventory: a kind the game no longer writes is still read as it was.
  const kinds = [...new Set(at.inventory().map((l) => l.shape))].filter((s) => s.startsWith(logs));
  test.each(kinds.flatMap((kind) => at.rows(kind).map((r) => [r.path, kind, r.row] as const)))(
    "%s reads as the tally reads what is logged",
    (_, kind, row) => {
      const data: Record<string, unknown> = JSON.parse(row.text);
      expect(row.read).toEqual({ data, tallied: talliedFrom([{ kind, data }]) });
    },
  );
}
