/** The world's roads for the Guild Works (`roadsOf`) and ways counted shorter on faster roads (`townWays`, `wayLength`). */
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { type Edge, edgeLength, readWorld, roadsOf, route, townWays } from "./world.ts";

const world = readWorld(readFileSync(join(import.meta.dir, "../data/world.json"), "utf8"));

describe("the world's roads", () => {
  const roads = roadsOf(world);

  it("are runs of road edges between junctions and ends, every road edge in one, keyed by its lowest edge", () => {
    expect(roads.length).toBe(9);
    const all = roads.flatMap((r) => r.edges);
    expect(new Set(all).size).toBe(all.length);
    expect(all.toSorted((a, b) => a - b)).toEqual(
      world.edges.flatMap((e, i) => (e.kind === "road" ? [i] : [])).toSorted((a, b) => a - b),
    );
    for (const r of roads) {
      expect(r.key).toBe(Math.min(...r.edges));
      expect(r.length).toBeCloseTo(
        r.edges.flatMap((i) => world.edges[i] ?? []).reduce((s, e) => s + edgeLength(e), 0),
        6,
      );
    }
    expect(roads.map((r) => r.key)).toEqual(roads.map((r) => r.key).toSorted((a, b) => a - b));
  });

  it("each lead to a town, every town reached by at least one", () => {
    expect(roads.every((r) => r.town !== null)).toBe(true);
    expect(new Set(roads.map((r) => r.town)).size).toBe(world.towns.length);
  });

  it("breaks equal travel times by node number even when the higher road comes first", () => {
    const road = (a: number, b: number): Edge => ({ a, b, kind: "road", pieces: [{ line: [0, 0, 10, 0] }] });
    const fork = {
      ...world,
      nodes: world.nodes.slice(0, 5),
      edges: [road(0, 2), road(0, 1), road(2, 3), road(1, 3)],
    };
    expect(route(fork, 0, 3)).toEqual([1, 3]);
    expect(route(fork, 3, 0)).toEqual([3, 1]);
    expect(route(fork, 0, 4)).toBeNull();
  });

  it("count shorter for a cart where faster: a road twice as fast counts half its length on every way over it", () => {
    const site = world.sites.find((s) => s.kind === "home");
    if (site === undefined) throw new Error("no home site");
    const plain = townWays(world, site.node);
    const road = roads[0];
    if (road === undefined) throw new Error("no road");
    const faster = (e: number): number => (road.edges.includes(e) ? 2 : 1);
    const quick = townWays(world, site.node, faster);
    plain.forEach((n, t) => {
      expect(quick[t] ?? 0).toBeLessThanOrEqual(n ?? 0);
      if (n !== null) expect((n ?? 0) - (quick[t] ?? 0)).toBeLessThanOrEqual(road.length / 2 + 1e-6);
    });
    expect(quick.some((n, t) => (n ?? 0) < (plain[t] ?? 0))).toBe(true);
  });
});
