import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { readGrey } from "../tools/png.ts";
import { door, layTown, paveTown, replacedStand, shop, townLots } from "./city.ts";
import { edgesBeside, growNext, type GrownRegion, madeEdges, placesNext, type RegionData, roadChecks } from "./grow.ts";
import { bends, regradeRoads } from "./lanes.ts";
import { chance, coastAt, frameOf, inlandOf, noiseOf, portOf, wildLand } from "./make.ts";
import { cellsOf, endOf, firstRegion, joinCountry, joinRegions, REGION } from "./regions.ts";
import {
  along,
  edgeLength,
  ESTATE_YARD,
  GREAT,
  groundOf,
  HEIGHT_STEP,
  reach,
  readWorld,
  roadLengths,
} from "./world.ts";

// The first region as data/ holds it, and two regions grown from it as Leaf grows them.
const DATA = join(import.meta.dir, "../data");
const text = readFileSync(join(DATA, "world.json"), "utf8");
const picture = (f: string): Uint8Array => readGrey(readFileSync(join(DATA, f))).bytes;
const first: RegionData = {
  file: firstRegion(text),
  ground: picture("ground.png"),
  sites: picture("sites.png"),
  height: picture("height.png"),
};
const grown: GrownRegion[] = [];
for (let k = 0; k < 2; k++) grown.push(growNext(3, [first, ...grown]));
const made: RegionData[] = [first, ...grown];
const world = joinRegions(made.map((m) => m.file));

/** The greatest step between two texels side by side, but on bare rock. */
const steepest = (r: RegionData): number => {
  const q = r.file.size / HEIGHT_STEP;
  let most = 0;
  for (let j = 0; j < q - 1; j++)
    for (let i = 0; i < q - 1; i++) {
      const g = groundOf(r.ground[(j * HEIGHT_STEP + 2) * r.file.size + i * HEIGHT_STEP + 2] ?? 0).ground;
      if (g === "rock" || g === "face") continue;
      const h = r.height[j * q + i] ?? 0;
      most = Math.max(
        most,
        Math.abs(h - (r.height[j * q + i + 1] ?? h)),
        Math.abs(h - (r.height[(j + 1) * q + i] ?? h)),
      );
    }
  return most;
};

describe("the world grown past the first region", () => {
  it("carries traffic across each town without a ring and keeps freight quotes unchanged from every gate", () => {
    const current = joinCountry(made.map((m) => m.file));
    const roads = current.highStreets ?? [];
    expect(roads).toHaveLength(world.towns.length);
    for (const { town, lanes } of roads) {
      const points = new Set(lanes.flatMap((e) => [e.a, e.b]));
      expect(points.has(town.node)).toBe(true);
      expect(lanes.length).toBe(points.size - 1);
      const near = new Set([town.node]);
      for (let i = 0; i < lanes.length; i++)
        for (const e of lanes) {
          if (near.has(e.a)) near.add(e.b);
          if (near.has(e.b)) near.add(e.a);
        }
      expect(near).toEqual(points);
      for (const e of lanes) {
        const d = edgeLength(e);
        expect(d).toBeGreaterThan(0);
        for (const [p, n] of [
          [along(e, 0), e.a],
          [along(e, d), e.b],
        ] as const) {
          expect(p.x).toBeCloseTo(current.nodes[n]?.x ?? NaN, 4);
          expect(p.y).toBeCloseTo(current.nodes[n]?.y ?? NaN, 4);
        }
      }
    }
    for (const s of world.sites) {
      const after = roadLengths(current, s.node),
        before = roadLengths(world, s.node);
      for (const town of current.towns) expect(after(town.node)).toBe(before(town.node));
    }
  });
  it("curves the country lanes without moving a junction or changing the ground inside any estate", () => {
    for (const { file, ground, sites } of made) {
      const changes = bends(file);
      expect(changes.length).toBeGreaterThan(0);
      for (const { before, after } of changes) {
        expect([after.a, after.b]).toEqual([before.a, before.b]);
        for (const end of [0, 1]) {
          const p = along(before, end * edgeLength(before));
          const q = along(after, end * edgeLength(after));
          expect(q.x).toBeCloseTo(p.x, 5);
          expect(q.y).toBeCloseTo(p.y, 5);
        }
      }
      const land = ground.slice();
      regradeRoads(changes, land, sites, file.size, ...file.at);
      let changed = 0;
      for (let i = 0; i < land.length; i++)
        if (land[i] !== ground[i]) {
          if (sites[i]) throw Error("Road disturbed a plot");
          changed++;
        }
      expect(changed).toBeGreaterThan(0);
    }
  });
  it("raises homes along the roads of each outer town without obstructing the new routes or entering any site", () => {
    for (const { file, ground, sites } of grown) {
      const initial = Bun.hash(ground);
      for (const settlement of file.towns) {
        const address = (x: number, y: number) => (y - file.at[1]) * file.size + x - file.at[0];
        const centre = settlement.square;
        const district = layTown(settlement, file, ground, sites);
        const town = { ...settlement, district };
        const lots = townLots(town);
        expect(lots.length).toBeGreaterThan(45);
        expect(lots.filter((l) => l.stage === 0).length).toBeGreaterThan(30);
        expect(lots.some((l) => Math.hypot(l.x - centre.x, l.y - centre.y) > 50)).toBe(true);
        const claimed = new Set<number>();
        const paths = new Map<number, number>();
        paveTown(town, (x, y, kind) => paths.set(address(x, y), kind));
        for (const [at] of paths) {
          if (sites[at] || [4, 7, 8, 10].includes((ground[at] ?? 4) & 15))
            throw Error("Path crosses a site, water or cliff");
        }
        const held = file.stands.filter((s) => !replacedStand(town, s));
        expect(lots.filter(shop).length).toBeGreaterThanOrEqual(2);
        for (const lot of lots) {
          expect(
            held.some((h) => lot.x < h.x + h.w && h.x < lot.x + lot.w && lot.y < h.y + h.h && h.y < lot.y + lot.h),
          ).toBe(false);
          expect(lot.town).toBe(town.id);
          const step = door(lot);
          expect(paths.has(address(Math.floor(step.x), step.y))).toBe(true);
          for (let y = lot.y; y < lot.y + lot.h; y++)
            for (let x = lot.x; x < lot.x + lot.w; x++) {
              const at = address(x, y);
              if (
                sites[at] ||
                [4, 7, 8, 10].includes((ground[at] ?? 4) & 15) ||
                ((paths.get(at) ?? ground[at] ?? 4) & 15) === 5 ||
                claimed.has(at)
              )
                throw Error("House occupies blocked ground");
              claimed.add(at);
            }
        }
      }
      expect(Bun.hash(ground)).toBe(initial);
    }
  });
  it("is the first region, as data/ holds it, then the regions grown after it, numbered on from it", () => {
    const old = readWorld(text);
    expect(world.nodes.slice(0, old.nodes.length)).toEqual([...old.nodes]);
    expect(world.edges.slice(0, old.edges.length)).toEqual([...old.edges]);
    expect(world.sites.slice(0, old.sites.length)).toEqual([...old.sites]);
    expect(world.towns.slice(0, old.towns.length)).toEqual([...old.towns]);
    grown.forEach((m, k) => {
      expect(m.file.region).toBe(k + 1);
      expect(m.file.from).toEqual(endOf(made[k]?.file ?? first.file));
      m.file.sites.forEach((s, i) => expect(s.id).toBe(m.file.from.sites + i));
      m.file.towns.forEach((t, i) => expect(t.id).toBe(m.file.from.towns + i));
      // Its own nodes are numbered on; an edge may reach back only to a node made before it (a road laid in to it).
      for (const e of m.file.edges) expect(Math.max(e.a, e.b)).toBeGreaterThanOrEqual(m.file.from.nodes);
      expect(m.file.nodes.length).toBeGreaterThan(0);
    });
  });

  it("grows the same next region from the same world, byte for byte", () => {
    const again = growNext(3, [first]);
    expect(again.made.text).toBe(grown[0]?.made.text ?? "");
    expect(again.ground).toEqual(grown[0]?.ground ?? new Uint8Array());
    expect(again.sites).toEqual(grown[0]?.sites ?? new Uint8Array());
    expect(again.height).toEqual(grown[0]?.height ?? new Uint8Array());
    // A region made again: some 15 seconds of a core, past the suite's 20 when other workspaces' tests run beside it.
  }, 60_000);

  it("grows beside the regions made, nearest Guild Town first, never over the sea", () => {
    const held = made.flatMap((m) => cellsOf(m.file).map(([i, j]) => `${i},${j}`));
    expect(new Set(held).size).toBe(held.length);
    expect(made[1]?.file.cell).toEqual(placesNext(3, joinRegions([first.file]))[0] ?? [0, 0]);
    // The sea lies along the first region's south: the squares past its coast are never offered.
    expect(placesNext(3, world).every(([, j]) => j < 2)).toBe(true);
  });

  it("joins each grown region to the world's roads: every site reached from Guild Town's square", () => {
    const capital = world.towns[0]?.node ?? -1;
    const { seconds } = reach(world, capital);
    const lost = world.sites.filter((s) => !Number.isFinite(seconds[s.node] ?? Infinity));
    expect(lost.map((s) => s.name)).toEqual([]);
  });

  it("lays a road in over the first region's land only on its open ground, clear of its sites, square on to the edge", () => {
    for (const m of grown) {
      const [ax, ay] = m.file.at;
      const inside = (x: number, y: number): boolean => x >= ax && y >= ay && x <= ax + REGION && y <= ay + REGION;
      // Its edges over another region's land: the stretches of a road laid in from the first region.
      const over = m.file.edges.filter((e) => {
        const mid = along(e, edgeLength(e) / 2);
        return !inside(mid.x, mid.y);
      });
      for (const e of over) {
        const last = e.pieces.at(-1);
        const end = along(e, edgeLength(e));
        // The stretch ending on this region's edge ends on a whole tile of it, heading into it square on.
        if (inside(end.x, end.y) && last !== undefined && "line" in last) {
          const [x, y] = [last.line[2], last.line[3]];
          expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
          expect(x === ax || x === ax + REGION || y === ay || y === ay + REGION).toBe(true);
          expect(Math.abs(Math.sin(end.heading * 2))).toBeLessThan(1e-6);
        }
        for (let s = 0; s < edgeLength(e) - 1; s += 1) {
          const p = along(e, s);
          const old = made.find(
            (r) =>
              r !== m &&
              p.x >= r.file.at[0] &&
              p.y >= r.file.at[1] &&
              p.x < r.file.at[0] + r.file.size &&
              p.y < r.file.at[1] + r.file.size,
          );
          if (old === undefined) throw new Error(`a road in off any made region at ${p.x}, ${p.y}`);
          const t = (Math.floor(p.y) - old.file.at[1]) * old.file.size + Math.floor(p.x) - old.file.at[0];
          expect(old.sites[t]).toBe(0);
          expect(["grass", "clay", "sand", "stone", "lying", "field", "road"]).toContain(
            groundOf(old.ground[t] ?? 0).ground,
          );
        }
      }
    }
    // The first grown region has one: it has only the first beside it, which has no ports.
    expect(grown[0]?.file.edges.some((e) => e.a < (grown[0]?.file.from.nodes ?? 0))).toBe(true);
  });

  it("begins a grown region's road at the port of a grown region beside it, which lays one to each open side", () => {
    const second = grown[1]?.file;
    if (second === undefined) throw new Error("no second region");
    expect(grown[0]?.file.ports.length).toBeGreaterThan(0);
    // Each port lies on its region's edge, at one of its nodes.
    for (const m of grown)
      for (const q of m.file.ports) {
        const [ax, ay] = m.file.at;
        expect(q.x === ax || q.x === ax + REGION || q.y === ay || q.y === ay + REGION).toBe(true);
        expect(world.nodes[q.node]).toEqual({ x: q.x, y: q.y });
      }
    const used = (grown[0]?.file.ports ?? []).filter((q) => second.edges.some((e) => e.a === q.node || e.b === q.node));
    const beside =
      Math.abs(second.cell[0] - (grown[0]?.file.cell[0] ?? 0)) +
      Math.abs(second.cell[1] - (grown[0]?.file.cell[1] ?? 0));
    expect(used.length).toBe(beside === 1 ? 1 : 0);
  });

  it("meets the heights of each region beside it along their edge", () => {
    const q = REGION / HEIGHT_STEP;
    for (const m of grown)
      for (const r of made) {
        if (r === m) continue;
        const rq = r.file.size / HEIGHT_STEP;
        const [ax, ay] = m.file.at;
        const [ox, oy] = [(ax - r.file.at[0]) / HEIGHT_STEP, (ay - r.file.at[1]) / HEIGHT_STEP];
        const pairs: [number, number][] = [];
        for (let k = 0; k < q; k++) {
          // Theirs beside ours: the row above our first, below our last, or the column left or right.
          if (ay === r.file.at[1] + r.file.size && ox + k >= 0 && ox + k < rq)
            pairs.push([m.height[k] ?? 0, r.height[(rq - 1) * rq + ox + k] ?? 0]);
          if (ay + REGION === r.file.at[1] && ox + k >= 0 && ox + k < rq)
            pairs.push([m.height[(q - 1) * q + k] ?? 0, r.height[ox + k] ?? 0]);
          if (ax === r.file.at[0] + r.file.size && oy + k >= 0 && oy + k < rq)
            pairs.push([m.height[k * q] ?? 0, r.height[(oy + k) * rq + rq - 1] ?? 0]);
          if (ax + REGION === r.file.at[0] && oy + k >= 0 && oy + k < rq)
            pairs.push([m.height[k * q + q - 1] ?? 0, r.height[(oy + k) * rq] ?? 0]);
        }
        // Equal but where a site's level or a river's water set one after (a step of a few 255ths at most).
        const off = pairs.filter(([a, b]) => Math.abs(a - b) > 1);
        expect(off.length).toBeLessThanOrEqual(pairs.length / 50);
      }
  });

  it("builds every grown region's sites inside it, clear of its edges, and holds the homestead on each home", () => {
    for (const m of grown) {
      const [ax, ay] = m.file.at;
      expect(m.file.sites.filter((s) => s.kind === "home").length).toBeGreaterThanOrEqual(14);
      for (const s of m.file.sites) {
        expect(Math.min(s.x - ax, s.y - ay, ax + REGION - s.x - s.w, ay + REGION - s.y - s.h)).toBeGreaterThanOrEqual(
          56,
        );
        if (s.kind === "home") expect(s.yard.w >= 56 && s.yard.h >= 44).toBe(true);
      }
      // Each site's place in its region's sites names its land in its sites.png.
      const counts = new Map<number, number>();
      for (const b of m.sites) if (b > 0) counts.set(b, (counts.get(b) ?? 0) + 1);
      expect([...counts.keys()].toSorted((a, b) => a - b)).toEqual(m.file.sites.map((_, i) => i + 1));
    }
  });

  it("adds a grown region's great estates last: the largest yard box, five times its area of land, the sites before them as laid", () => {
    for (const m of grown) {
      const great = m.file.sites.flatMap((s, place) =>
        s.kind === "home" && s.yard.w >= ESTATE_YARD.w && s.yard.h >= ESTATE_YARD.h ? [{ s, place }] : [],
      );
      expect(great.length).toBe(GREAT.count);
      for (const { s, place } of great) {
        // At the end of the region's sites, after every site the region's farmsteads and outposts took.
        expect(place).toBeGreaterThanOrEqual(m.file.sites.length - GREAT.count);
        expect([s.yard.w, s.yard.h]).toEqual([ESTATE_YARD.w, ESTATE_YARD.h]);
        const land = m.sites.reduce((n, b) => n + (b === place + 1 ? 1 : 0), 0);
        expect(land).toBeGreaterThan(0.9 * GREAT.land * ESTATE_YARD.w * ESTATE_YARD.h);
      }
    }
  });

  it("names no town or site as another is named", () => {
    const names = [...world.towns.map((t) => t.name), ...world.sites.map((s) => s.name)];
    expect(new Set(names).size).toBe(names.length);
  });

  it("makes no cliff in a grown region steeper than the first region's own terraces, but on bare rock", () => {
    // A site levelled on a slope steps down at its edge (the first region's steepest is such a step); a river cut
    // into a plateau would step two or three times as far.
    const first2 = steepest(first);
    for (const m of grown) expect(steepest(m)).toBeLessThanOrEqual(first2 * 1.25);
  });

  it("runs every grown region's rivers below the land beside them, the water never above its bank", () => {
    for (const m of grown) {
      const q = REGION / HEIGHT_STEP;
      const wet = (i: number, j: number): boolean => {
        const { ground, detail } = groundOf(m.ground[(j * HEIGHT_STEP + 2) * REGION + i * HEIGHT_STEP + 2] ?? 0);
        return (ground === "water" || ground === "shallows") && (detail & 8) !== 0;
      };
      for (let j = 1; j < q - 1; j++)
        for (let i = 1; i < q - 1; i++) {
          if (!wet(i, j)) continue;
          const h = m.height[j * q + i] ?? 0;
          for (const [di, dj] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const)
            if (!wet(i + di, j + dj)) expect(h).toBeLessThanOrEqual((m.height[(j + dj) * q + i + di] ?? 0) + 1);
        }
    }
  });

  it("lays wild land beside a region made, its heights meeting the region's on their edge", () => {
    const beside = grown[0]?.file.cell ?? [0, 0];
    const cell = [beside[0], beside[1] - 1] as const;
    const { sides } = edgesBeside(cell, made);
    const wild = wildLand(3, cell, HEIGHT_STEP, madeEdges(made));
    // On the edge (the wild's first texel beside it, half a texel out) its heights are the made region's own, within a
    // tenth of a step of the heights.
    for (let k = 0; k < wild.n; k++) expect(wild.height[(wild.n - 1) * wild.n + k]).toBeCloseTo(sides.s?.[k] ?? -1, 3);
    // Wild land holds every ground a region's land does before anything is built on it, and nothing built.
    const grounds = new Set([...wild.ground].map((b) => groundOf(b).ground));
    for (const g of ["road", "field", "green"] as const) expect(grounds.has(g)).toBe(false);
  });

  it("lays wild squares side by side to meet each other, by a made region's corner as anywhere", () => {
    // The first region alone made: the squares west of it and north-west of it meet along y = 0, by its corner.
    const edges = madeEdges([first]);
    const [west, northWest] = [wildLand(3, [-1, 0], HEIGHT_STEP, edges), wildLand(3, [-1, -1], HEIGHT_STEP, edges)];
    const n = west.n;
    let most = 0;
    for (let i = 0; i < n; i++)
      most = Math.max(most, Math.abs((west.height[i] ?? 0) - (northWest.height[(n - 1) * n + i] ?? 0)));
    // Texels side by side across the line, as on any slope: never a step.
    expect(most * 255).toBeLessThan(3);
  });

  it("runs the coast past the first region straight nowhere: no 256 tiles of it within 3 tiles of a line", () => {
    const frame = frameOf(chance(3));
    const noises = noiseOf(3);
    const straight: number[] = [];
    for (const [from, to] of [
      [-16384, -2048],
      [6144, 20480],
    ] as const)
      for (let u0 = from; u0 + 256 <= to; u0 += 64) {
        const [a, b] = [coastAt(frame, noises, u0), coastAt(frame, noises, u0 + 256)];
        let off = 0;
        for (let u = u0; u <= u0 + 256; u += 4)
          off = Math.max(off, Math.abs(coastAt(frame, noises, u) - (a + ((b - a) * (u - u0)) / 256)));
        if (off < 3) straight.push(u0);
      }
    expect(straight).toEqual([]);
  });

  it("lays the grown regions' roads bending with the land: none straight past 150 tiles, none along a region's edge", () => {
    const checks = roadChecks(world, grown[0]?.file.from.edges ?? 0);
    expect(checks.straight).toBeLessThanOrEqual(150);
    expect(checks.alongEdge).toBeLessThanOrEqual(60);
  });

  it("puts a port on an edge from the seed and the edge alone: the same for both squares, anywhere along it, not on every edge", () => {
    const { hash } = noiseOf(3);
    const inland = inlandOf(3);
    const places: number[] = [];
    let none = 0;
    for (let i = -6; i < 6; i++)
      for (let j = -6; j < 1; j++) {
        const [below, above] = [portOf(hash, inland, [i, j], "n"), portOf(hash, inland, [i, j - 1], "s")];
        expect(below?.at).toEqual(above?.at);
        if (below === null || above === null) {
          none++;
          continue;
        }
        // The road through it runs on in one line: into one square as out of the other.
        expect(Math.abs(Math.sin(below.heading - above.heading - Math.PI))).toBeLessThan(1e-9);
        places.push(below.at[0] - i * REGION);
      }
    expect(none).toBeGreaterThan(0);
    // Spread along the edge, not at its middle.
    expect(Math.max(...places) - Math.min(...places)).toBeGreaterThan(REGION / 2);
  });

  it("gives the coast past the first region bays and headlands up to some 400 tiles deep, a big one in every four regions", () => {
    const frame = frameOf(chance(3));
    const noises = noiseOf(3);
    for (const [from, to] of [
      [-24576, -2048],
      [6144, 28672],
    ] as const)
      for (let u0 = from; u0 + 4 * REGION <= to; u0 += 4 * REGION) {
        const shore = Array.from({ length: (4 * REGION) / 8 }, (_, k) => coastAt(frame, noises, u0 + k * 8));
        expect(Math.max(...shore) - Math.min(...shore)).toBeGreaterThan(300);
        // And never flat along the world's edge.
        expect(Math.min(...shore)).toBeGreaterThan(60);
      }
  });
});
