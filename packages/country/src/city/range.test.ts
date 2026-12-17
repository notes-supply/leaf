import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { type Point, readWorld, SIZE } from "@sequoia-leaf/world";
import { buildCity, unpackCity } from "@sequoia-leaf/world/city";
import { readGrey } from "@sequoia-leaf/world/png";

import { findWay } from "../figure/way.ts";
import { approach, edge, near, openLand, ranges } from "./range.ts";
import { townStands } from "./squares.ts";
import { stopsFor, wearAtStops } from "./stops.ts";
import { safeWay } from "./trails.ts";
import { Streets, Walk } from "./walk.ts";

const data = (name: string) => readFileSync(import.meta.resolve("@sequoia-leaf/world/data/" + name).slice(7));
const world = readWorld(data("world.json").toString());
const ground = readGrey(data("ground.png")).bytes,
  sites = readGrey(data("sites.png")).bytes;
function survey(seed?: number) {
  const tiles = ground.slice();
  const lots = unpackCity(buildCity(tiles, sites, seed));
  wearAtStops(tiles, sites, stopsFor(world.towns));
  const s = new Streets(lots, {
    ground: (x, y) => tiles[y * SIZE + x],
    site: (x, y) => sites[y * SIZE + x],
    stands: townStands(world),
    towns: world.towns,
    world,
  });
  s.mark(ranges(s));
  return s;
}

test("all dens fit on dry public land, with a way round the flags in every city", () => {
  for (const seed of [3, 19, 77, 215, 873, 2481, 5429, 10007]) {
    const s = survey(seed);
    expect(openLand(s, new Walk(s).body)).toBeFalse();
    expect(s.places).toHaveLength(6 + world.towns.length - 1);
    expect(new Set(s.places.filter((p) => !p.danger).map((p) => p.beast)).size).toBe(4);
    for (const p of s.places) {
      expect(near(s.places, p.post, 35)).toBeUndefined();
      expect(near(s.places, p)).toEqual(p);
      const n = Math.ceil((p.radius * 1.16) / 16) + 2;
      for (let j = -n; j <= n; j++)
        for (let i = -n; i <= n; i++) {
          const at = { x: p.x + i * 16, y: p.y + j * 16 };
          if (edge(p, at) <= 0 && !s.meadow(Math.floor(at.x / 16), Math.floor(at.y / 16)))
            throw Error("Fighting on crops, trees or a garden at " + p.name + " in " + seed);
          if (edge(p, at) <= 24 && !s.wild(Math.floor(at.x / 16), Math.floor(at.y / 16)))
            throw Error("Lost public verge at " + p.name + " in " + seed);
        }
    }
  }
});

test("walk both ways between the city and every gate and sign without crossing the flags", () => {
  const s = survey(),
    walk = new Walk(s);
  const gates = world.sites.map((site) => {
    const gate = approach(s, site);
    if (!gate) throw Error(site.name);
    expect(openLand(s, gate)).toBeFalse();
    return gate;
  });
  const tried = new Set<string>();
  const check = (name: string, from: Point, to: Point) => {
    const path = safeWay(walk.solid, s.places, from, to);
    let at = { x: from.x, y: from.y };
    for (const stop of s.trails?.way(at, to) ?? []) {
      // Roads share most of their legs. Search each directed stretch once.
      const key = [at.x, at.y, stop.x, stop.y].join(",");
      if (!tried.has(key)) {
        tried.add(key);
        const way = findWay(path, at, stop, 12000);
        if (!way.whole) throw Error("Walk for " + name + " stopped before " + JSON.stringify(stop));
        if (way.points.some((p) => near(s.places, p))) throw Error("Entered a hunt walking to or from " + name);
      }
      at = stop;
    }
    expect([at.x, at.y]).toEqual([to.x, to.y]);
  };
  for (const p of [...gates, ...s.places.map(({ name, post }) => ({ name, x: post.x, y: post.y }))]) {
    check(p.name, walk.body, p);
    check(p.name, p, walk.body);
  }
}, 15000);
