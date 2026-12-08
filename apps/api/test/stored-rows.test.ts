import { describe, expect, test } from "bun:test";

import { Pinned } from "@sequoia-leaf/core/review/pins.ts";
import { Schema } from "effect";

import { Own } from "../src/play/store.ts";

const GAMES = [
  ["works", new URL("../../../packages/factory/review/golden/", import.meta.url)],
  ["town", new URL("../../../packages/town/review/pins/", import.meta.url)],
  ["pulls", new URL("../../../packages/pulls/review/pins/", import.meta.url)],
] as const;

describe("every game's stored standing", () => {
  const rows = GAMES.flatMap(([game, dir]) =>
    new Pinned(dir).rows("standing").map((r) => [`${game}: ${r.path}`, r.row] as const),
  );
  test("is kept for each game", () => {
    expect(GAMES.map(([game]) => rows.some(([name]) => name.startsWith(`${game}:`)))).toEqual([true, true, true]);
  });
  test.each(rows)("%s reads as the board reads a standing", (_, row) => {
    const stood: { score: unknown; also: unknown } = JSON.parse(row.text);
    const read = Schema.decodeUnknownSync(Own)({ place: 1, score: stood.score, also: JSON.stringify(stood.also) });
    const { place, ...standing } = read;
    expect(place).toBe(1);
    expect(row.read).toEqual(standing);
  });
});
