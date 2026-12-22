import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { readGrey } from "../tools/png.ts";
import { firstRegion } from "./regions.ts";
import { roadsOf, surfaceRoads } from "./roads.ts";
import { grownStands, ringOf, SPRAWL } from "./sprawl.ts";
import { readWorld, SIZE, STAND, type Stand } from "./world.ts";

const DATA = join(import.meta.dir, "../data");
const text = readFileSync(join(DATA, "world.json"), "utf8");
const world = readWorld(text);
const ground = readGrey(readFileSync(join(DATA, "ground.png"))).bytes;
const sites = readGrey(readFileSync(join(DATA, "sites.png"))).bytes;
surfaceRoads(roadsOf(firstRegion(text)), ground, sites, SIZE);
const land = { ground, sites, side: SIZE, at: [0, 0] as const };
const grow = (seed: number): readonly Stand[] => {
  const steps = grownStands(world, () => land, seed);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
};
const capital = world.towns.find((t) => t.kind === "capital");
const tiles = (s: Stand, up = 0): [number, number][] =>
  Array.from({ length: (s.h + up) * s.w }, (_, i) => [s.x + (i % s.w), s.y - up + Math.floor(i / s.w)]);

describe("a town grown along its roads", () => {
  it("grows the capital out along its roads in every direction over many seeds, densest by its square", () => {
    if (!capital) throw new Error("no capital");
    const [cx, cy] = [capital.square.x + capital.square.w / 2, capital.square.y + capital.square.h / 2];
    const reach = SPRAWL.capital ?? 0;
    for (let seed = 0; seed < 40; seed++) {
      const fronts = grow(seed).filter((s) => s.kind === "front");
      const away = fronts.map((s) => Math.hypot(s.x + s.w / 2 - cx, s.y + s.h - cy));
      expect(fronts.length).toBeGreaterThan(70);
      expect(3 * away.filter((d) => d < reach / 2).length).toBeGreaterThan(away.filter((d) => d >= reach / 2).length);
      expect(Math.max(...away)).toBeGreaterThan(reach * 0.6);
      const quarters = new Set(fronts.map((s) => `${s.x + s.w / 2 < cx},${s.y + s.h < cy}`));
      expect(quarters.size).toBe(4);
    }
  });

  it("builds on no site, road, water or other stand, and leaves sites clear under its roofs", () => {
    for (let seed = 0; seed < 40; seed += 7) {
      const all = grow(seed);
      const grown = all.filter((s) => s.kind === "front" || s.kind === "tree");
      const taken = new Set<string>();
      for (const s of all) for (const [x, y] of tiles(s)) taken.add(`${x},${y}`);
      expect(taken.size).toBe(all.reduce((n, s) => n + s.w * s.h, 0));
      for (const s of grown) {
        for (const [x, y] of tiles(s)) expect([0, 2, 12]).toContain((ground[y * SIZE + x] ?? 4) & 15);
        for (const [x, y] of tiles(s, STAND[s.kind].h + STAND[s.kind].reach - s.h)) expect(sites[y * SIZE + x]).toBe(0);
      }
    }
  });

  it("leaves room for the front of each house behind another", () => {
    for (let seed = 0; seed < 40; seed += 7) {
      const fronts = grow(seed).filter((s) => s.kind === "front");
      for (const s of fronts)
        for (const o of fronts)
          if (o !== s && o.x < s.x + s.w && s.x < o.x + o.w && o.y < s.y) expect(s.y - o.y - o.h).toBeGreaterThan(3);
    }
  });

  it("keeps the hall, the tree, the board and the lamps, giving only the ring's houses up to its fronts", () => {
    const kept = new Set(grow(3));
    for (const s of world.stands) expect(kept.has(s)).toBe(!world.towns.some((t) => ringOf(t, s)));
    expect(world.stands.filter((s) => !kept.has(s)).every((s) => ["house", "shed", "crates"].includes(s.kind))).toBe(
      true,
    );
  });
});
