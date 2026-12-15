import { describe, expect, it } from "bun:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";

import { go, seconds } from "./ride.ts";
import {
  along,
  bridged,
  cartRoads,
  edgeLength,
  groundOf,
  GROUNDS,
  HEIGHT_STEP,
  MIN_RADIUS,
  pieceLength,
  readWorld,
  type Rect,
  route,
  SIZE,
  STAND,
  townWays,
  WIDTH,
} from "./world.ts";

// Any country the tool made can be checked: WORLD_DATA=<folder> bun test.
const DATA = process.env.WORLD_DATA ?? join(import.meta.dir, "../data");
const world = readWorld(readFileSync(join(DATA, "world.json"), "utf8"));
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (r: Rect, x: number, y: number): boolean => x > r.x && y > r.y && x < r.x + r.w && y < r.y + r.h;
/** How far apart two rectangles are, edge to edge. */
const gap = (a: Rect, b: Rect): number =>
  Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
/** A PNG's width, from its header. */
const side = (f: string): number => readFileSync(f).readUInt32BE(16);
/** The grey bytes of a PNG as the tool writes them: one IDAT, every row filtered against the row above. */
function grey(f: string): Uint8Array {
  const file = readFileSync(f);
  const n = side(f);
  const raw = inflateSync(file.subarray(41, 41 + file.readUInt32BE(33)));
  const out = new Uint8Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      out[y * n + x] = ((raw[y * (n + 1) + 1 + x] ?? 0) + (y > 0 ? (out[(y - 1) * n + x] ?? 0) : 0)) & 255;
  return out;
}
/** Points a tile apart along every edge, with the way it heads at each. */
const samples = world.edges.map((e) => Array.from({ length: Math.floor(edgeLength(e)) + 1 }, (_, s) => along(e, s)));

describe("the world file", () => {
  it("brings every site's gate within a minute's ride of the capital's square, timed as a player is told", () => {
    const capital = world.towns.find((t) => t.kind === "capital");
    if (capital === undefined) throw new Error("no capital");
    for (const s of world.sites) {
      expect(world.nodes[s.node]).toEqual(s.gate);
      expect(seconds(world, go(world, capital.node, s.node, 0))).toBeLessThanOrEqual(60);
    }
  });

  it("has 140 home sites or more, four or more in every town, the capital the most and 30 or more, four outpost sites in every town, and towns apart", () => {
    const homes = (town: number): number => world.sites.filter((s) => s.town === town && s.kind === "home").length;
    expect(world.sites.filter((s) => s.kind === "home").length).toBeGreaterThanOrEqual(140);
    // No two towns' sites within 100 tiles of each other, edge to edge: their outlines, where their boxes come that near.
    const owners = grey(join(DATA, "sites.png"));
    const edgeOf = (k: number): [number, number][] => {
      const s = world.sites[k];
      const out: [number, number][] = [];
      if (s === undefined) return out;
      for (let y = s.y; y < s.y + s.h; y++)
        for (let x = s.x; x < s.x + s.w; x++)
          if (owners[y * SIZE + x] === k + 1 && [1, -1, SIZE, -SIZE].some((d) => owners[y * SIZE + x + d] !== k + 1))
            out.push([x, y]);
      return out;
    };
    const close = world.sites.flatMap((a, i) =>
      world.sites.flatMap((b, j) => {
        if (a.town >= b.town || gap(a, b) >= 100) return [];
        const [ea, eb] = [edgeOf(i), edgeOf(j)];
        const near = ea.some(([x, y]) => eb.some(([u, v]) => (x - u) ** 2 + (y - v) ** 2 < 100 * 100));
        return near ? [`${a.name} and ${b.name}`] : [];
      }),
    );
    expect(close).toEqual([]);
    const capital = world.towns.find((t) => t.kind === "capital")?.id ?? -1;
    expect(homes(capital)).toBeGreaterThanOrEqual(30);
    for (const t of world.towns) {
      expect(world.sites.filter((s) => s.town === t.id && s.kind === "outpost").length).toBe(4);
      expect(homes(t.id)).toBeGreaterThanOrEqual(4);
      if (t.id !== capital) expect(homes(t.id)).toBeLessThan(homes(capital));
    }
  });

  it("cuts every site from the land in one piece, inside its box, at its gate, clear of every square, feature and way", () => {
    const [owners, ground] = [grey(join(DATA, "sites.png")), grey(join(DATA, "ground.png"))];
    const wrong: string[] = [];
    const boxes = world.sites.map(() => ({ x0: SIZE, y0: SIZE, x1: -1, y1: -1, n: 0, start: -1 }));
    const shut = [...world.towns.map((t) => t.square), ...world.features];
    for (let t = 0; t < SIZE * SIZE; t++) {
      const o = owners[t] ?? 0;
      const b = boxes[o - 1];
      if (b === undefined) continue;
      const [x, y] = [t % SIZE, Math.floor(t / SIZE)];
      [b.x0, b.y0, b.x1, b.y1, b.n] = [
        Math.min(b.x0, x),
        Math.min(b.y0, y),
        Math.max(b.x1, x),
        Math.max(b.y1, y),
        b.n + 1,
      ];
      if (b.start < 0) b.start = t;
      if (groundOf(ground[t] ?? 0).ground === "road") wrong.push(`${world.sites[o - 1]?.name}: on a way at ${x},${y}`);
      if (shut.some((r) => inside(r, x + 0.5, y + 0.5)))
        wrong.push(`${world.sites[o - 1]?.name}: on a square or feature`);
    }
    world.sites.forEach((s, i) => {
      const b = boxes[i];
      if (b === undefined || b.n === 0) return void wrong.push(`${s.name}: no tiles`);
      if (b.x0 !== s.x || b.y0 !== s.y || b.x1 + 1 !== s.x + s.w || b.y1 + 1 !== s.y + s.h)
        wrong.push(`${s.name}: its box`);
      // One piece: every tile of it reached from one, side to side.
      const seen = new Set([b.start]);
      for (const stack = [b.start]; stack.length > 0;) {
        const t = stack.pop() ?? 0;
        for (const n of [t - 1, t + 1, t - SIZE, t + SIZE])
          if (owners[n] === i + 1 && !seen.has(n)) {
            seen.add(n);
            stack.push(n);
          }
      }
      if (seen.size !== b.n) wrong.push(`${s.name}: ${b.n - seen.size} tiles apart from the rest`);
      // At its gate: a tile of it within three of the gate, whose spur runs to its lane.
      let near = false;
      for (let dy = -3; dy <= 3 && !near; dy++)
        for (let dx = -3; dx <= 3; dx++)
          if (owners[(Math.floor(s.gate.y) + dy) * SIZE + Math.floor(s.gate.x) + dx] === i + 1) near = true;
      if (!near) wrong.push(`${s.name}: not at its gate`);
    });
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it("draws no outline straight for more than 24 tiles, but where it follows a lane, a stream, the shore, a field or a wood's edge", () => {
    const [owners, ground] = [grey(join(DATA, "sites.png")), grey(join(DATA, "ground.png"))];
    const follows = new Set(["road", "water", "shallows", "sand", "field", "marsh", "trees"]);
    // A smooth curve drawn in tiles lies flat along a row for a while: past 24 tiles, a straight run is a ruler's.
    const LONGEST = 24;
    const wrong = new Map<number, number>();
    // Each side of each tile on an outline, along rows (north and south sides) and columns (west and east).
    for (const [dx, dy] of [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ] as const) {
      for (let a = 0; a < SIZE; a++) {
        let [run, kept, site] = [0, 0, 0];
        for (let b = 0; b <= SIZE; b++) {
          const [x, y] = dy === 0 ? [a, b] : [b, a];
          const o = b < SIZE ? (owners[y * SIZE + x] ?? 0) : 0;
          const outside = owners[(y + dy) * SIZE + x + dx] ?? 0;
          const edge = o > 0 && outside !== o && x + dx >= 0 && y + dy >= 0 && x + dx < SIZE && y + dy < SIZE;
          if (edge && o === site) run++;
          if (!edge || o !== site) {
            if (run > LONGEST && kept * 4 < run * 3) wrong.set(site, Math.max(run, wrong.get(site) ?? 0));
            [run, kept, site] = [edge ? 1 : 0, 0, edge ? o : 0];
          }
          // What it runs along: a lane, water, the shore, a field or a wood within 2 tiles out, for most of the run.
          if (edge)
            for (let d = 1; d <= 2; d++)
              if (follows.has(groundOf(ground[(y + dy * d) * SIZE + x + dx * d] ?? 0).ground)) {
                kept++;
                break;
              }
        }
      }
    }
    expect([...wrong].map(([o, n]) => `${world.sites[o - 1]?.name}: ${n} tiles straight`).slice(0, 12)).toEqual([]);
  });

  it("lays every site's yard wholly on its own land, and faces each gate to the side its lane leaves by", () => {
    const owners = grey(join(DATA, "sites.png"));
    const wrong: string[] = [];
    const out: Record<string, [number, number]> = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
    world.sites.forEach((s, i) => {
      const { x, y, w, h } = s.yard;
      for (let ty = y; ty < y + h; ty++)
        for (let tx = x; tx < x + w; tx++)
          if (owners[ty * SIZE + tx] !== i + 1) return void wrong.push(`${s.name}: its yard off its land`);
      // Its lane, 6 tiles out from the gate, lies on the side it faces (it may come in aslant, along that side).
      const lane = world.edges.find((e) => e.a === s.node || e.b === s.node);
      if (lane === undefined) return void wrong.push(`${s.name}: no lane at its gate`);
      const p = along(lane, lane.a === s.node ? 6 : edgeLength(lane) - 6);
      const [dx, dy] = out[s.faces] ?? [0, 0];
      if ((p.x - s.gate.x) * dx + (p.y - s.gate.y) * dy < 0)
        wrong.push(`${s.name}: faces ${s.faces}, its lane does not`);
    });
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it("makes most sites anything but a box: their land under 0.8 of their box for 80% of them or more", () => {
    const owners = grey(join(DATA, "sites.png"));
    const area = new Float64Array(world.sites.length);
    for (let t = 0; t < SIZE * SIZE; t++) {
      const k = (owners[t] ?? 0) - 1;
      if (k >= 0) area[k] = (area[k] ?? 0) + 1;
    }
    const loose = world.sites.filter((s, i) => (area[i] ?? 0) < 0.8 * s.w * s.h).length;
    expect(loose).toBeGreaterThanOrEqual(0.8 * world.sites.length);
  });

  it("grows no home site as a box: its land under 0.8 of its bounds, touching under a quarter of their edge", () => {
    // A rectangle fills its bounds and runs along all their edge. Measured 2026-12-10 on the 160 homes the world opened
    // with: they filled 0.39 to 0.78 of their bounds (half under 0.62) and touched 1% to 16% of their edge.
    const owners = grey(join(DATA, "sites.png"));
    const boxy = world.sites.flatMap((s, i) => {
      if (s.kind !== "home") return [];
      let [area, edge] = [0, 0];
      for (let y = s.y; y < s.y + s.h; y++)
        for (let x = s.x; x < s.x + s.w; x++) {
          if (owners[y * SIZE + x] !== i + 1) continue;
          area++;
          if (x === s.x || y === s.y || x === s.x + s.w - 1 || y === s.y + s.h - 1) edge++;
        }
      const fill = area / (s.w * s.h);
      const touches = edge / (2 * (s.w + s.h) - 4);
      return fill < 0.8 && touches < 0.25 ? [] : [`${s.name}: fills ${fill.toFixed(2)}, touches ${touches.toFixed(2)}`];
    });
    expect(boxy).toEqual([]);
  });

  it("draws every outline smooth: no part of a site narrower than 8 tiles, and no fringe of tile-wide teeth", () => {
    const owners = grey(join(DATA, "sites.png"));
    const of = (x: number, y: number): number => owners[y * SIZE + x] ?? 0;
    // An opening of radius 4: what no disc of it wholly the site's covers is narrower than about 8 tiles.
    const R = 4;
    const disc: [number, number][] = [];
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) if (dx * dx + dy * dy <= R * R + 1) disc.push([dx, dy]);
    const core = new Uint8Array(SIZE * SIZE);
    for (let y = R; y < SIZE - R; y++)
      for (let x = R; x < SIZE - R; x++) {
        const o = of(x, y);
        if (o > 0 && disc.every(([dx, dy]) => of(x + dx, y + dy) === o)) core[y * SIZE + x] = 1;
      }
    const narrow = new Map<number, number>();
    const [teeth, edge] = [new Float64Array(world.sites.length), new Float64Array(world.sites.length)];
    for (let y = R; y < SIZE - R; y++)
      for (let x = R; x < SIZE - R; x++) {
        const o = of(x, y);
        if (o === 0) continue;
        const ring =
          [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => of(x + dx, y + dy) === o)).filter(Boolean).length - 1;
        if (ring < 8) edge[o - 1] = (edge[o - 1] ?? 0) + 1;
        // A tooth: a tile of the site with no more than 2 of its 8 neighbours its own.
        if (ring <= 2) teeth[o - 1] = (teeth[o - 1] ?? 0) + 1;
        // Narrow: under no core disc of the site (its yard and gate keep theirs).
        const s = world.sites[o - 1];
        if (s === undefined) continue;
        const nearYard =
          x >= s.yard.x - 6 && y >= s.yard.y - 6 && x < s.yard.x + s.yard.w + 6 && y < s.yard.y + s.yard.h + 6;
        if (nearYard || core[y * SIZE + x] === 1) continue;
        const covered = disc.some(([dx, dy]) => core[(y + dy) * SIZE + x + dx] === 1 && of(x + dx, y + dy) === o);
        if (!covered) narrow.set(o, (narrow.get(o) ?? 0) + 1);
      }
    expect([...narrow].map(([o, n]) => `${world.sites[o - 1]?.name}: ${n} tiles narrower than 8`).slice(0, 10)).toEqual(
      [],
    );
    const fringed = world.sites.filter((_, i) => (teeth[i] ?? 0) > 0.02 * (edge[i] ?? 0)).map((s) => s.name);
    expect(fringed.slice(0, 10)).toEqual([]);
  });

  it("puts every site on dry ground, level across it", () => {
    const [owners, ground, height] = ["sites.png", "ground.png", "height.png"].map((f) => grey(join(DATA, f)));
    const wet = new Set(["water", "shallows", "marsh", "face"]);
    const q = SIZE / HEIGHT_STEP;
    const wrong = new Set<string>();
    for (let t = 0; t < SIZE * SIZE; t++) {
      const o = owners?.[t] ?? 0;
      if (o > 0 && wet.has(groundOf(ground?.[t] ?? 0).ground)) wrong.add(`${world.sites[o - 1]?.name}: wet`);
    }
    const levels = world.sites.map(() => new Set<number>());
    for (let j = 0; j < q; j++)
      for (let i = 0; i < q; i++)
        levels[(owners?.[(j * HEIGHT_STEP + 2) * SIZE + i * HEIGHT_STEP + 2] ?? 0) - 1]?.add(height?.[j * q + i] ?? 0);
    levels.forEach((l, i) => l.size > 1 && wrong.add(`${world.sites[i]?.name}: ${l.size} levels`));
    expect([...wrong]).toEqual([]);
    expect(GROUNDS.length).toBeLessThanOrEqual(16);
  });

  it("gives every home room for the homestead, and enough sites room for each larger stamp, 4 tiles clear", () => {
    const owners = grey(join(DATA, "sites.png"));
    // The private yards reaching each larger ring (counted 2026-12-09 of 45): twice as many sites hold it (the quota the generator lays first).
    const reaching = [45, 9, 5];
    const stamps: [number, number][] = [
      [48 + 8, 36 + 8],
      [80 + 8, 60 + 8],
      [112 + 8, 84 + 8],
    ];
    const holds = (k: number, w: number, h: number): boolean => {
      const s = world.sites[k];
      if (s === undefined || s.w < w || s.h < h) return false;
      const sum = new Int32Array((s.w + 1) * (s.h + 1));
      for (let y = 0; y < s.h; y++) {
        let row = 0;
        for (let x = 0; x < s.w; x++) {
          row += owners[(s.y + y) * SIZE + s.x + x] === k + 1 ? 1 : 0;
          sum[(y + 1) * (s.w + 1) + x + 1] = row + (sum[y * (s.w + 1) + x + 1] ?? 0);
        }
      }
      const at = (x: number, y: number): number => sum[y * (s.w + 1) + x] ?? 0;
      for (let y = 0; y + h <= s.h; y++)
        for (let x = 0; x + w <= s.w; x++)
          if (at(x + w, y + h) - at(x, y + h) - at(x + w, y) + at(x, y) === w * h) return true;
      return false;
    };
    const [w0, h0] = stamps[0] ?? [0, 0];
    expect(world.sites.filter((s, k) => s.kind === "home" && !holds(k, w0, h0)).map((s) => s.name)).toEqual([]);
    stamps
      .slice(1)
      .forEach(([w, h], r) =>
        expect(world.sites.filter((_, k) => holds(k, w, h)).length).toBeGreaterThanOrEqual(2 * (reaching[r + 1] ?? 0)),
      );
  });

  it("lays every way from its node to its node without a kink, a turn tighter than the least radius, or a pass by itself", () => {
    world.edges.forEach((e, i) => {
      const points = samples[i] ?? [];
      const [a, b] = [world.nodes[e.a], world.nodes[e.b]];
      expect(Math.hypot((points[0]?.x ?? 0) - (a?.x ?? 0), (points[0]?.y ?? 0) - (a?.y ?? 0))).toBeLessThan(0.05);
      const end = along(e, edgeLength(e));
      expect(Math.hypot(end.x - (b?.x ?? 0), end.y - (b?.y ?? 0))).toBeLessThan(0.05);
      for (const p of e.pieces) if ("arc" in p) expect(p.arc[2]).toBeGreaterThanOrEqual(MIN_RADIUS);
      // Each piece starts exactly where the one before ends.
      const gaps = e.pieces.slice(1).map((q, k) => {
        const p = e.pieces[k];
        const ends = p === undefined ? { x: 0, y: 0 } : along({ ...e, pieces: [p] }, pieceLength(p));
        const starts = along({ ...e, pieces: [q] }, 0);
        return Math.hypot(ends.x - starts.x, ends.y - starts.y);
      });
      expect(gaps.filter((d) => d > 1e-9)).toEqual([]);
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

  it("paints every way on its centre line, one width all along: each point on road ground that says what it was laid over, `WIDTH` tiles across", () => {
    const ground = grey(join(DATA, "ground.png"));
    const road = (x: number, y: number): boolean =>
      groundOf(ground[Math.floor(y) * SIZE + Math.floor(x)] ?? 0).ground === "road";
    const off: string[] = [];
    let measured = 0;
    for (const e of world.edges) {
      const [wide, length] = [WIDTH[e.kind], edgeLength(e)];
      // A square's way paints nothing: the paving is the square's.
      if (wide === 0) continue;
      for (let s = 0.5; s < length; s++) {
        const p = along(e, s);
        if (!road(p.x, p.y)) off.push(`${e.a}-${e.b} at ${s}: off the road`);
        else if (groundOf(ground[Math.floor(p.y) * SIZE + Math.floor(p.x)] ?? 0).detail === 0)
          off.push(`${e.a}-${e.b} at ${s}: says nothing of the ground under it`);
        // Near its ends a way meets others, and its paint runs into theirs.
        if (s < 2 * wide + 1 || s > length - 2 * wide - 1) continue;
        // The column under the point (the row, where the way runs nearer north and south): its run of road tiles.
        const [tx, ty] = [Math.cos(p.heading), Math.sin(p.heading)];
        // Within 3° of the diagonal it is painted by columns and rows both, so a bend crossing it has no seam.
        if (Math.abs(Math.abs(tx) - Math.abs(ty)) < Math.SQRT2 * Math.sin((3 * Math.PI) / 180)) continue;
        const flat = Math.abs(tx) >= Math.abs(ty);
        const c = Math.floor(flat ? p.x : p.y);
        // Where the line crosses the middle of that column.
        const mid = flat ? p.y + ((c + 0.5 - p.x) * ty) / tx : p.x + ((c + 0.5 - p.y) * tx) / ty;
        const at = (r: number): boolean => (flat ? road(c, r) : road(r, c));
        let [lo, hi] = [Math.floor(mid), Math.floor(mid)];
        while (at(lo - 1) && mid - lo < wide + 2) lo--;
        while (at(hi + 1) && hi - mid < wide + 2) hi++;
        // Another way's paint beside this one: its width is not this way's.
        if (mid - lo >= wide + 2 || hi - mid >= wide + 2) continue;
        measured++;
        if (hi - lo + 1 !== wide) off.push(`${e.a}-${e.b} at ${s}: ${hi - lo + 1} wide`);
        // Half a tile, and a little for the line followed along its tangent from the point on a bend.
        if (Math.abs((lo + hi + 1) / 2 - mid) > 0.55) off.push(`${e.a}-${e.b} at ${s}: off its middle`);
      }
    }
    expect(measured).toBeGreaterThan(world.edges.reduce((n, e) => n + edgeLength(e), 0) / 2);
    expect(off).toEqual([]);
  });

  it("stands nothing on a way, a site, a feature or another thing, and no picture over a way", () => {
    const owners = grey(join(DATA, "sites.png"));
    const clash: string[] = [];
    const points = world.edges.flatMap((e) =>
      Array.from({ length: Math.ceil(edgeLength(e) * 2) + 1 }, (_, k) => ({
        ...along(e, Math.min(k / 2, edgeLength(e))),
        r: Math.max(WIDTH[e.kind], WIDTH.lane) / 2,
      })),
    );
    world.stands.forEach((a, i) => {
      expect([a.w, a.h]).toEqual([STAND[a.kind].w, STAND[a.kind].h]);
      // Its picture: its foot and as far north as the picture rises.
      const pic = { x: a.x, y: a.y - STAND[a.kind].reach, w: a.w, h: a.h + STAND[a.kind].reach };
      if (
        points.some(
          (p) => p.x > pic.x - p.r && p.x < pic.x + pic.w + p.r && p.y > pic.y - p.r && p.y < pic.y + pic.h + p.r,
        )
      )
        clash.push(`${a.kind} at ${a.x},${a.y}: a way`);
      let onSite = false;
      for (let y = a.y; y < a.y + a.h; y++)
        for (let x = a.x; x < a.x + a.w; x++) onSite ||= (owners[y * SIZE + x] ?? 0) > 0;
      if (onSite || world.features.some((f) => overlap(a, f)))
        clash.push(`${a.kind} at ${a.x},${a.y}: a site or feature`);
      if (world.stands.slice(i + 1).some((b) => overlap(a, b))) clash.push(`${a.kind} at ${a.x},${a.y}: another`);
    });
    expect(clash).toEqual([]);
    // Every town has its centre piece, and the capital its hall.
    expect(world.stands.filter((s) => s.kind === "redwood" || s.kind === "well").length).toBe(world.towns.length);
    expect(world.stands.filter((s) => s.kind === "hall").length).toBe(1);
  });

  it("reaches every square square-on at its sides, and paints no road on its paving", () => {
    const ground = grey(join(DATA, "ground.png"));
    for (const t of world.towns) {
      const q = t.square;
      // Each way that ends on the square's edge (not the square's own, inside it) meets that edge square to it.
      for (const e of world.edges) {
        if (e.kind === "square") continue;
        for (const [n, s] of [
          [e.a, 0.5],
          [e.b, edgeLength(e) - 0.5],
        ] as const) {
          const p = world.nodes[n];
          if (p === undefined) continue;
          const onSide =
            (p.x === q.x || p.x === q.x + q.w) && p.y > q.y && p.y < q.y + q.h
              ? "x"
              : (p.y === q.y || p.y === q.y + q.h) && p.x > q.x && p.x < q.x + q.w
                ? "y"
                : null;
          if (onSide === null) continue;
          const h = along(e, s).heading;
          expect(Math.abs(onSide === "x" ? Math.sin(h) : Math.cos(h))).toBeLessThan(1e-6);
        }
      }
      let paved = 0;
      for (let y = q.y; y < q.y + q.h; y++)
        for (let x = q.x; x < q.x + q.w; x++) paved += groundOf(ground[y * SIZE + x] ?? 0).ground === "road" ? 1 : 0;
      expect(paved).toBe(0);
    }
  });

  it("lays no way within 8 tiles of another for more than 40 tiles, but where they join", () => {
    const [near, few, cell] = [8, 40, 64];
    const ways = world.edges.filter((e) => e.kind !== "spur" && e.kind !== "square");
    const grid = new Map<string, { e: number; x: number; y: number; h: number }[]>();
    const sampled = ways.map((e, i) =>
      Array.from({ length: Math.floor(edgeLength(e) / 2) + 1 }, (_, k) => {
        const p = along(e, Math.min(k * 2, edgeLength(e)));
        const at = `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)}`;
        grid.set(at, [...(grid.get(at) ?? []), { e: i, x: p.x, y: p.y, h: p.heading }]);
        return p;
      }),
    );
    // A town's ring street: its sides face each other across its square, which is no way beside another.
    const ringOf = (i: number): number =>
      world.towns.findIndex(({ square: q }) =>
        (sampled[i] ?? []).every(
          (p) => p.x > q.x - 12 && p.y > q.y - 12 && p.x < q.x + q.w + 12 && p.y < q.y + q.h + 12,
        ),
      );
    const rings = ways.map((_, i) => ringOf(i));
    const beside: string[] = [];
    ways.forEach((a, i) => {
      const run = new Map<number, number>();
      for (const p of sampled[i] ?? []) {
        const seen = new Set<number>();
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++)
            for (const q of grid.get(`${Math.floor(p.x / cell) + dx},${Math.floor(p.y / cell) + dy}`) ?? []) {
              const b = ways[q.e];
              if (q.e === i || seen.has(q.e) || b === undefined || [b.a, b.b].some((n) => n === a.a || n === a.b))
                continue;
              if ((rings[i] ?? -1) >= 0 && rings[i] === rings[q.e]) continue;
              const [ox, oy] = [q.x - p.x, q.y - p.y];
              const d = Math.hypot(ox, oy);
              // Beside it, not ahead: parallel, and the way across from it square to its heading; not the same line.
              const across = Math.abs(ox * -Math.sin(p.heading) + oy * Math.cos(p.heading));
              if (d > near || across < 1 || Math.abs(Math.sin(q.h - p.heading)) > 0.26 || across < 0.95 * d) continue;
              seen.add(q.e);
            }
        for (const e2 of run.keys()) if (!seen.has(e2)) run.delete(e2);
        for (const e2 of seen) {
          run.set(e2, (run.get(e2) ?? 0) + 2);
          if ((run.get(e2) ?? 0) === few + 2)
            beside.push(`${a.a}-${a.b} beside ${ways[e2]?.a}-${ways[e2]?.b} at ${Math.round(p.x)},${Math.round(p.y)}`);
        }
      }
    });
    expect(beside).toEqual([]);
  });

  it("builds each harbour's quay from the shore: of timber, touching land, near its square, and over no deep water", () => {
    const ground = grey(join(DATA, "ground.png"));
    const at = (x: number, y: number): { ground: string; detail: number } => groundOf(ground[y * SIZE + x] ?? 0);
    // Deep water is the sea's (a river's water is marked 8) two depth steps out and more.
    const deep = (x: number, y: number): boolean => {
      const g = at(x, y);
      return g.ground === "water" && (g.detail & 8) === 0 && g.detail >= 2;
    };
    const quays = world.features.filter((f) => f.kind === "quay");
    const harbours = world.towns.filter((t) => t.kind === "harbour");
    expect(quays.length).toBe(harbours.length);
    const wrong: string[] = [];
    for (const q of quays) {
      const town = harbours.toSorted((a, b) => gap(a.square, q) - gap(b.square, q))[0];
      if (town === undefined) continue;
      const far = Math.max(
        ...[
          [q.x, q.y],
          [q.x + q.w, q.y],
          [q.x, q.y + q.h],
          [q.x + q.w, q.y + q.h],
        ].map(([x, y]) => gap(town.square, { x: x ?? 0, y: y ?? 0, w: 0, h: 0 })),
      );
      if (far > 40) wrong.push(`${town.name}: its quay reaches ${far.toFixed(0)} tiles from the square`);
      let [land, timber, deeps] = [false, true, 0];
      for (let y = q.y - 1; y <= q.y + q.h; y++)
        for (let x = q.x - 1; x <= q.x + q.w; x++) {
          const g = at(x, y);
          const on = x >= q.x && y >= q.y && x < q.x + q.w && y < q.y + q.h;
          if (on && !(g.ground === "road" && g.detail === 2)) timber = false;
          if (!on && g.ground !== "water" && g.ground !== "shallows" && !(g.ground === "road" && bridged(g.detail)))
            land = true;
          if (deep(x, y)) deeps++;
        }
      if (!land) wrong.push(`${town.name}: its quay touches no land`);
      if (!timber) wrong.push(`${town.name}: its quay is not all timber`);
      if (deeps > 0) wrong.push(`${town.name}: its quay is beside ${deeps} tiles of deep water`);
    }
    expect(wrong).toEqual([]);
  });

  it("keeps the sea flat: under the sea, its bay and shallows the height is the sea's level", () => {
    const [ground, height] = [grey(join(DATA, "ground.png")), grey(join(DATA, "height.png"))];
    const q = SIZE / HEIGHT_STEP;
    const levels = new Set<number>();
    for (let j = 0; j < q; j++)
      for (let i = 0; i < q; i++) {
        const [x, y] = [i * HEIGHT_STEP + 2, j * HEIGHT_STEP + 2];
        const g = groundOf(ground[y * SIZE + x] ?? 0);
        const sea = (g.ground === "water" || g.ground === "shallows") && (g.detail & 8) === 0;
        if (sea && !world.features.some((f) => f.kind === "pond" && overlap(f, { x, y, w: 1, h: 1 })))
          levels.add(height[j * q + i] ?? -1);
      }
    expect([...levels]).toEqual([26]);
  });

  it("gives every square a market of stalls' worth inside it, and a notice board", () => {
    const wrong: string[] = [];
    for (const t of world.towns) {
      const q = t.square;
      const stalls = world.stands.filter((s) => (s.kind === "shed" || s.kind === "crates") && overlap(s, q)).length;
      if (stalls < 2) wrong.push(`${t.name}: ${stalls} stalls on its square`);
      if (!world.stands.some((s) => s.kind === "board" && gap(s, q) < 4)) wrong.push(`${t.name}: no board`);
    }
    expect(wrong).toEqual([]);
  });

  it("is under a few megabytes, its pictures the map's size", () => {
    const files = ["world.json", "ground.png", "height.png"].map((f) => join(DATA, f));
    expect(files.reduce((n, f) => n + statSync(f).size, 0)).toBeLessThan(4_000_000);
    expect([side(files[1] ?? ""), side(files[2] ?? "")]).toEqual([SIZE, SIZE / HEIGHT_STEP]);
  });
});

describe("the roads to the towns", () => {
  it("draws the same road to each town and another gate when carts share searches", () => {
    const road = cartRoads(world);
    for (const [k, site] of world.sites.entries()) {
      if (k % 4 !== 0) continue;
      const far = world.sites[(k + 17) % world.sites.length];
      for (const to of [...world.towns, far]) {
        if (to) expect(road(site.node, to.node)).toEqual(route(world, site.node, to.node));
      }
    }
  });

  it("reach every town from home sites' gates, each as long as the quickest way's edges", () => {
    for (const site of world.sites.filter((s, k) => s.kind === "home" && k % 12 === 0)) {
      const ways = townWays(world, site.node);
      expect(ways.length).toBe(world.towns.length);
      world.towns.forEach((t, k) => {
        const edges = route(world, site.node, t.node) ?? [];
        const length = edges.reduce(
          (n, e) => n + edgeLength(world.edges[e] ?? { a: 0, b: 0, kind: "road", pieces: [] }),
          0,
        );
        expect(ways[k]).toBeCloseTo(length, 6);
      });
    }
  });
});
