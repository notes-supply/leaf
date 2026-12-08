import { describe, expect, it } from "bun:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { along, edgeLength, HEIGHT_STEP, MIN_RADIUS, reach, readWorld, type Rect, SIZE, WIDTH } from "./world.ts";

const DATA = join(import.meta.dir, "../data");
const world = readWorld(readFileSync(join(DATA, "world.json"), "utf8"));
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (r: Rect, x: number, y: number): boolean => x > r.x && y > r.y && x < r.x + r.w && y < r.y + r.h;
/** A PNG's width, from its header. */
const side = (f: string): number => readFileSync(f).readUInt32BE(16);
/** Points a tile apart along every edge, with the way it heads at each. */
const samples = world.edges.map((e) => Array.from({ length: Math.floor(edgeLength(e)) + 1 }, (_, s) => along(e, s)));

describe("the world file", () => {
  it("brings every site's gate to the capital's square by the graph within a minute, so no drive is over two", () => {
    const capital = world.towns.find((t) => t.kind === "capital");
    if (capital === undefined) throw new Error("no capital");
    const { seconds } = reach(world, capital.node);
    for (const s of world.sites) {
      expect(world.nodes[s.node]).toEqual(s.gate);
      expect(seconds[s.node]).toBeLessThanOrEqual(60);
    }
    expect(world.sites.filter((s) => s.kind === "home").length).toBeGreaterThanOrEqual(280);
  });

  it("keeps sites apart, whole on the map, and clear of every square and way", () => {
    for (const [i, a] of world.sites.entries()) {
      expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= SIZE && a.y + a.h <= SIZE).toBe(true);
      expect(world.sites.slice(i + 1).filter((b) => overlap(a, b))).toEqual([]);
      expect(world.towns.filter((t) => overlap(a, t.square))).toEqual([]);
    }
    const crossing = samples.flat().filter((p) => world.sites.some((s) => inside(s, p.x, p.y)));
    expect(crossing).toEqual([]);
  });

  it("lays every way from its node to its node without a kink, a turn tighter than the least radius, or a pass by itself", () => {
    world.edges.forEach((e, i) => {
      const points = samples[i] ?? [];
      const [a, b] = [world.nodes[e.a], world.nodes[e.b]];
      expect(Math.hypot((points[0]?.x ?? 0) - (a?.x ?? 0), (points[0]?.y ?? 0) - (a?.y ?? 0))).toBeLessThan(0.05);
      const end = along(e, edgeLength(e));
      expect(Math.hypot(end.x - (b?.x ?? 0), end.y - (b?.y ?? 0))).toBeLessThan(0.05);
      for (const p of e.pieces) if ("arc" in p) expect(p.arc[2]).toBeGreaterThanOrEqual(MIN_RADIUS);
      const kinks: number[] = [];
      for (let k = 1; k < points.length; k++) {
        const [p, q] = [points[k - 1], points[k]];
        if (p === undefined || q === undefined) continue;
        const turn = Math.abs(Math.atan2(Math.sin(q.heading - p.heading), Math.cos(q.heading - p.heading)));
        if (turn > 1 / MIN_RADIUS + 1e-3 || Math.hypot(q.x - p.x, q.y - p.y) > 1.01) kinks.push(k);
      }
      expect(kinks).toEqual([]);
      const width = WIDTH[e.kind];
      const passes: number[] = [];
      for (let j = 0; j < points.length; j++)
        for (let k = j + 2 * width; k < points.length; k++)
          if (Math.hypot((points[j]?.x ?? 0) - (points[k]?.x ?? 0), (points[j]?.y ?? 0) - (points[k]?.y ?? 0)) < width)
            passes.push(j);
      expect(passes).toEqual([]);
    });
  });

  it("is under a few megabytes, its pictures the map's size", () => {
    const files = ["world.json", "ground.png", "height.png"].map((f) => join(DATA, f));
    expect(files.reduce((n, f) => n + statSync(f).size, 0)).toBeLessThan(4_000_000);
    expect([side(files[1] ?? ""), side(files[2] ?? "")]).toEqual([SIZE, SIZE / HEIGHT_STEP]);
  });
});
