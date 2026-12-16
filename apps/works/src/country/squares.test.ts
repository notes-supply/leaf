import { expect, test } from "bun:test";

import { along, edgeLength, readWorld, STAND, type Stand } from "@sequoia-leaf/world";

import { folkAt, folkOf } from "./life.ts";
import { hidesFolk, squaresOf, waysThrough } from "./squares.ts";

const text = await Bun.file(new URL("../../../../packages/world/data/world.json", import.meta.url)).text();
const world = readWorld(text);
/** A square's stands as a line of text, from its corner. */
const layout = (stands: readonly Stand[], at: { x: number; y: number }): string =>
  stands.map((s) => `${s.kind}@${s.x - at.x},${s.y - at.y}`).join(" ");
const cover = (s: Stand) => ({ x: s.x, y: s.y - STAND[s.kind].reach, w: s.w, h: s.h + STAND[s.kind].reach });

test("through every town the ways keep their whole-tile samples in order, even round bends", () => {
  const through = waysThrough(world);
  const ways = world.edges.flatMap((e) => Array.from({ length: Math.floor(edgeLength(e)) + 1 }, (_, s) => along(e, s)));
  for (const { square } of world.towns) {
    for (const margin of [2, 48]) {
      const x = square.x - margin,
        y = square.y - margin;
      const w = square.w + 2 * margin,
        h = square.h + 2 * margin;
      expect(through({ x, y, w, h })).toEqual(ways.filter((p) => p.x > x && p.x < x + w && p.y > y && p.y < y + h));
    }
  }
});

test("each town's square is laid out from its own number: the same every time, and no two towns alike", () => {
  const again = squaresOf(readWorld(text));
  const seen = new Set<string>();
  for (const [i, sq] of squaresOf(world).entries()) {
    const at = sq.town.square;
    expect(layout(sq.stands, at)).toBe(layout(again[i]?.stands ?? [], at));
    seen.add(layout(sq.stands, at));
    if (sq.front) {
      expect(sq.front.built.filter((s) => s.kind === "workplace")).toHaveLength(1);
      expect(sq.front.built.filter((s) => s.kind === "house")).toHaveLength(2);
      expect(sq.stands.some((s) => s.kind === "stall")).toBe(false);
    } else expect(sq.stands.some((s) => s.kind === "stall")).toBe(true);
  }
  expect(seen.size).toBe(world.towns.length);
});

test("what a square holds stands on it, off the tile grid, apart, and off the paths across its middle", () => {
  for (const sq of squaresOf(world)) {
    const q = sq.town.square;
    const [cx, cy] = [sq.cross.x, sq.cross.y];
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

test("townsfolk pass behind the whole redwood and come out in front of it", () => {
  const tree = world.stands.find((s) => s.kind === "redwood") ?? expect.unreachable("the capital's redwood");
  const hidden = hidesFolk([tree]);
  const x = tree.x + tree.w / 2;
  expect(hidden({ x, y: tree.y - 5 })).toBe(true);
  expect(hidden({ x, y: tree.y - STAND.redwood.reach - 1 })).toBe(false);
  expect(hidden({ x, y: tree.y + tree.h + 0.3 })).toBe(false);
});

test("in a full town every person resting has a visible seat to themselves", () => {
  const squares = squaresOf(world);
  for (const [i, f] of folkOf(world).entries()) {
    const seats = squares[i]?.seats ?? [];
    const used = new Set<string>();
    for (let t = 0; t < 180; t += 10) {
      const now = new Set<string>();
      for (let k = 0; k < f.roles.length; k++) {
        const p = folkAt(f, k, t);
        if (!p?.sat) continue;
        expect(f.hidden(p)).toBe(false);
        const key = `${p.x},${p.y}`;
        expect(now.has(key)).toBe(false);
        now.add(key);
        used.add(key);
      }
    }
    expect(used).toEqual(new Set(seats.map((s) => `${s.x},${s.y}`)));
  }
});
