import { expect, test } from "bun:test";

import { edgeLength, pieceLength, readWorld } from "@sequoia-leaf/world";
import file from "@sequoia-leaf/world/data/world.json";

import { atOnce } from "../steps.ts";
import { layRoads } from "./roads.ts";

const world = readWorld(JSON.stringify(file));

test("every way but a square's is drawn whole from its pieces, its arcs in short ones, the rounds first and roads last", () => {
  const { pieces, boxes } = atOnce(layRoads(world));
  expect(boxes.length).toBe(pieces.length / 2);
  const n = pieces.length / 8;
  const at = (i: number, k: number): number => pieces[i * 8 + k] ?? Number.NaN;
  let [drawn, rounds, last] = [0, 0, -1];
  for (let i = 0; i < n; i++) {
    const [type, style] = [at(i, 4), at(i, 5)];
    if (type === 2) {
      // A round is where two ways or more meet, before every way.
      expect(drawn).toBe(0);
      rounds++;
      continue;
    }
    // Narrowest first: a road crosses over the end of a lane.
    expect(style).toBeGreaterThanOrEqual(last);
    last = style;
    const length =
      type === 0
        ? pieceLength({ line: [at(i, 0), at(i, 1), at(i, 2), at(i, 3)] })
        : pieceLength({ arc: [at(i, 0), at(i, 1), at(i, 2), at(i, 6), at(i, 7)] });
    if (type === 1) expect(length).toBeLessThanOrEqual(8 + 1e-3);
    drawn += length;
  }
  const ways = world.edges.filter((e) => e.kind !== "square");
  expect(drawn).toBeCloseTo(
    ways.reduce((s, e) => s + edgeLength(e), 0),
    -1,
  );
  const meets = new Map<number, number>();
  for (const e of ways) for (const v of [e.a, e.b]) meets.set(v, (meets.get(v) ?? 0) + 1);
  expect(rounds).toBe([...meets.values()].filter((c) => c > 1).length);
});
