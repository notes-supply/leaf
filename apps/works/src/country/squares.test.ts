import { expect, test } from "bun:test";

import { readWorld, STAND, type Stand } from "@sequoia-leaf/world";

import { squaresOf } from "./squares.ts";

const text = await Bun.file(new URL("../../../../packages/world/data/world.json", import.meta.url)).text();
const world = readWorld(text);
/** A square's stands as a line of text, from its corner. */
const layout = (stands: readonly Stand[], at: { x: number; y: number }): string =>
  stands.map((s) => `${s.kind}@${s.x - at.x},${s.y - at.y}`).join(" ");
const cover = (s: Stand) => ({ x: s.x, y: s.y - STAND[s.kind].reach, w: s.w, h: s.h + STAND[s.kind].reach });

test("each town's square is laid out from its own number: the same every time, and no two towns alike", () => {
  const again = squaresOf(readWorld(text));
  const seen = new Set<string>();
  for (const [i, sq] of squaresOf(world).entries()) {
    const at = sq.town.square;
    expect(layout(sq.stands, at)).toBe(layout(again[i]?.stands ?? [], at));
    seen.add(layout(sq.stands, at));
    expect(sq.stands.some((s) => s.kind === "stall")).toBe(true);
  }
  expect(seen.size).toBe(world.towns.length);
});

test("what a square holds stands on it, off the tile grid, apart, and off the paths across its middle", () => {
  for (const sq of squaresOf(world)) {
    const q = sq.town.square;
    const [cx, cy] = [q.x + q.w / 2, q.y + q.h / 2];
    const boxes = sq.stands.map(cover);
    for (const [i, b] of boxes.entries()) {
      expect(b.x >= q.x && b.x + b.w <= q.x + q.w && b.y >= q.y && b.y + b.h <= q.y + q.h).toBe(true);
      expect(b.x > cx || b.x + b.w < cx).toBe(true);
      expect(b.y > cy || b.y + b.h < cy).toBe(true);
      for (const o of boxes.slice(i + 1))
        expect(b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y).toBe(false);
    }
    // Not every stand on a whole tile: the market is set by art pixels.
    expect(sq.stands.some((s) => !Number.isInteger(s.x) || !Number.isInteger(s.y))).toBe(true);
  }
});
