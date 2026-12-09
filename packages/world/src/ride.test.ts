import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { CUT, edgesOf, go, PIVOT, type Ride, seconds, type Seen, seen, seenInto, stands, TURN } from "./ride.ts";
import { along, edgeLength, PACE, type Piece, pieceLength, readWorld } from "./world.ts";

const world = readWorld(readFileSync(join(import.meta.dir, "../data/world.json"), "utf8"));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** The most the file's pieces of a way miss meeting by (it rounds arc centres): what a frame may move beyond its pace, in tiles. */
const GAP = 0.01;
/** The same numbers every run. */
const random = (seed: number) => (n: number) =>
  Math.floor(((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * n);
const gates = world.sites.map((s) => s.node);
const pick = random(7);
const pairs = Array.from({ length: 300 }, () => [pick(world.nodes.length), pick(world.nodes.length)] as const);

/** The distance from a place to a piece of a way, exactly. */
function toPiece(p: Piece, x: number, y: number): number {
  if ("line" in p) {
    const [x0, y0, x1, y1] = p.line;
    const [dx, dy] = [x1 - x0, y1 - y0];
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x0 + dx * t - x, y0 + dy * t - y);
  }
  const [cx, cy, r, a0, a1] = p.arc;
  const lo = Math.min(a0, a1);
  const a = lo + ((((Math.atan2(y - cy, x - cx) - lo) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
  if (a <= Math.max(a0, a1)) return Math.abs(Math.hypot(x - cx, y - cy) - r);
  return Math.min(...[a0, a1].map((t) => Math.hypot(cx + r * Math.cos(t) - x, cy + r * Math.sin(t) - y)));
}

/** The distance from a place to the nearest point of the edges a ride drives. */
function wayOf(r: Ride): (x: number, y: number) => number {
  const cells = new Map<string, Set<Piece>>();
  for (const i of [r.from.edge, ...edgesOf(world, r)])
    for (const p of world.edges[i]?.pieces ?? [])
      for (let s = 0; s <= pieceLength(p) + 4; s += 4) {
        const q = along({ a: 0, b: 0, kind: "road", pieces: [p] }, s);
        const key = `${Math.floor(q.x / 16)},${Math.floor(q.y / 16)}`;
        cells.set(key, (cells.get(key) ?? new Set()).add(p));
      }
  return (x, y) => {
    let best = Infinity;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const p of cells.get(`${Math.floor(x / 16) + i},${Math.floor(y / 16) + j}`) ?? [])
          best = Math.min(best, toPiece(p, x, y));
    return best;
  };
}

/** What a rider watching at `hz` frames a second must never see, and how it ends; `was`, the ride it was sent on from (its corner, finished). */
function faults(r: Ride, was?: Ride, hz = 120): string[] {
  const [dt, ways, out] = [1 / hz, [r, ...(was ? [was] : [])].map(wayOf), [] as string[]];
  const near = (x: number, y: number): number => Math.min(...ways.map((f) => f(x, y)));
  const told = seconds(world, r);
  let q = seen(world, r, r.left);
  // Its heading as it last slowed to all but a stand (2 tiles a second) mid-ride: it does so only to turn.
  let slowed: number | null = null;
  for (let k = 1; k <= Math.ceil(told * hz) + hz; k++) {
    const p = seen(world, r, r.left + k * dt);
    if (p.speed < 2 && q.speed >= 2) slowed = q.heading;
    if (p.speed >= 2 && slowed !== null && Math.abs(wrap(p.heading - slowed)) < 0.1)
      out.push(`stood without turning at ${k * dt}s`);
    if (p.speed >= 2) slowed = null;
    if (Math.hypot(p.x - q.x, p.y - q.y) > PACE.road * dt + GAP) out.push(`a jump at ${k * dt}s`);
    if (Math.abs(wrap(p.heading - q.heading)) > Math.max(PIVOT, TURN) * dt + 1e-9) out.push(`a snap at ${k * dt}s`);
    const across = world.towns.some(
      ({ square: sq }) => p.x > sq.x && p.y > sq.y && p.x < sq.x + sq.w && p.y < sq.y + sq.h,
    );
    if (near(p.x, p.y) > CUT && !across) out.push(`${near(p.x, p.y).toFixed(2)} off its way at ${k * dt}s`);
    if (p.speed > PACE.road + 1e-9) out.push(`${p.speed} at ${k * dt}s`);
    q = p;
  }
  const [end, just] = [seen(world, r, r.left + told), seen(world, r, r.left + told - 1e-6)];
  const node = world.nodes[r.to];
  if (end.x !== node?.x || end.y !== node.y || !end.arrived || end.speed !== 0 || just.arrived)
    out.push(`ends at ${end.x},${end.y} (${end.arrived}), not at node ${r.to} at ${told}s`);
  return out.slice(0, 3);
}

describe("a ride", () => {
  it("takes a trap from every gate to every other without standing but at its ends, there at the second it told, by the graph", () => {
    const short: string[] = [];
    for (const a of gates)
      for (const b of gates) {
        if (a === b) continue;
        const r = go(world, a, b, 0);
        const end = seen(world, r, seconds(world, r));
        if (end.x !== world.nodes[b]?.x || end.y !== world.nodes[b]?.y || !end.arrived) short.push(`${a} to ${b}`);
        // Its length is the graph's less what its corners cut: a tile and a half each, more across a town's square.
        const edges = edgesOf(world, r)
          .map((i) => world.edges[i])
          .filter((e) => e !== undefined);
        const graph = edges.reduce((n, e) => n + edgeLength(e), 0);
        const squares = edges.filter((e) => world.towns.some((t) => t.node === e.b || t.node === e.a)).length;
        if (end.wheel > graph + 1e-6 || end.wheel < graph - 1.5 * edges.length - 60 * squares)
          short.push(`${a} to ${b}: ${end.wheel} of ${graph}`);
        // It never stands but at its ends: every junction and square is taken on a corner arc.
        if (stands(world, r) > 0) short.push(`${a} to ${b} stands ${stands(world, r)} times`);
      }
    expect(short.slice(0, 5)).toEqual([]);
  }, 120_000);

  it("never jumps, never snaps its heading, never leaves its way by more than a tile, never goes faster than a road", () => {
    const bad = pairs
      .filter(([a, b]) => a !== b)
      .flatMap(([a, b]) => faults(go(world, a, b, 100)).map((f) => `${a} to ${b}: ${f}`));
    expect(bad.slice(0, 5)).toEqual([]);
  }, 60_000);

  it("is the same ride at 60 and 144 frames a second", () => {
    for (const [a, b] of pairs.slice(0, 40)) {
      const r = go(world, a, b, 3.25);
      const at = (hz: number, k: number): ReturnType<typeof seen> => seen(world, r, r.left + (k * hz) / 12 / hz);
      for (let k = 0; k <= seconds(world, r) * 12 + 12; k++) expect(at(60, k)).toEqual(at(144, k));
    }
  });

  it("sent elsewhere mid-ride, leaves from where it is, as fast and heading as it was, and arrives as told", () => {
    const bad: string[] = [];
    for (const [a, b] of pairs) {
      if (a === b) continue;
      let r = go(world, a, b, 0);
      for (let k = 0; k < 3; k++) {
        const now = r.left + (pick(1000) / 1000) * seconds(world, r);
        const next = go(world, r, k === 1 ? a : pick(world.nodes.length), now);
        const [p, q] = [seen(world, r, now), seen(world, next, now)];
        const gap = Math.max(
          Math.hypot(p.x - q.x, p.y - q.y),
          Math.abs(wrap(p.heading - q.heading)),
          Math.abs(p.speed - q.speed),
        );
        if (gap > 1e-6) bad.push(`${a} to ${b}, sent on at ${now}: ${gap}`);
        bad.push(...faults(next, r).map((f) => `${a} to ${b}, sent on at ${now}: ${f}`));
        r = next;
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  }, 60_000);
});

describe("a ride seen into a kept place", () => {
  it("is where seen has it, at every moment, on rides from standing and from on the way", () => {
    const nodes = world.towns.map((t) => t.node).concat(world.sites.slice(0, 12).map((s) => s.node));
    const out: Seen = { x: 0, y: 0, heading: 0, speed: 0, wheel: 0, arrived: false };
    let looked = 0;
    for (const a of nodes)
      for (const b of nodes.slice(0, 8)) {
        if (a === b) continue;
        const first = go(world, a, b, 100);
        // And one turned mid-way, leaving from on its way at its pace.
        const again = go(world, first, nodes[(a + b) % nodes.length] ?? a, 100 + seconds(world, first) / 2);
        for (const ride of [first, again]) {
          const long = seconds(world, ride);
          for (let k = 0; k <= 40; k++) {
            const now = ride.left + (long * k) / 40 + (k === 40 ? 5 : 0);
            const want = seen(world, ride, now);
            seenInto(world, ride, now, out);
            expect(out.x).toBeCloseTo(want.x, 9);
            expect(out.y).toBeCloseTo(want.y, 9);
            expect(out.heading).toBeCloseTo(want.heading, 9);
            expect(out.speed).toBeCloseTo(want.speed, 9);
            expect(out.wheel).toBeCloseTo(want.wheel, 9);
            expect(out.arrived).toBe(want.arrived);
            looked++;
          }
        }
      }
    expect(looked).toBeGreaterThan(1000);
  });
});
