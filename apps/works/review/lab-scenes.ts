/**
 * The movement lab's scenes on the country (`lab.ts`), found on the region's own plan: the capital's
 * square, the most winding road out of it, its longest lane that branches off a road, and a trunk
 * standing on open ground. Each scene holds keys, taps or calls at moments of its own clock; the
 * stretches its numbers are taken over are given beside it (`Judged`).
 */
import { type Solid, unsound } from "@sequoia-leaf/factory";
import type { Region } from "@sequoia-leaf/land";

import { standingIn } from "../src/art/country/standing.ts";
import { fromCountry } from "../src/origin.ts";
import type { Span } from "./lab-measures.ts";
import type { Pt, Scene } from "./lab.ts";

/** A scene and the stretch of it its pace is judged over, and the turn or touch in it. */
export interface Judged {
  readonly scene: Scene;
  readonly pace: Span;
  /** The moment the keys turn, or the mover first meets what it touches, if the scene has one. */
  readonly at?: number;
}

const PX = 16;
/** A tile's middle, in the country's pixels. */
const middle = (t: Pt): Pt => ({ x: t.x * PX + PX / 2, y: t.y * PX + PX / 2 });

/** The key (of eight) nearest a way. */
export function keyFor(dx: number, dy: number): [number, number] {
  const k = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  const a = (k * Math.PI) / 4;
  return [Math.round(Math.cos(a)), Math.round(Math.sin(a))];
}

/** The total turning of a run of points, in radians. */
function turning(points: readonly Pt[]): number {
  let out = 0;
  for (let k = 1; k + 1 < points.length; k++) {
    const [a, b, c] = [points[k - 1], points[k], points[k + 1]];
    if (!a || !b || !c) continue;
    const d = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
    out += Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
  }
  return out;
}

/** The capital's most winding road, from the capital out, in tiles. */
function windingRoad(r: Region): readonly Pt[] {
  const out = r.layout.roads
    .filter((x) => x.from === 0 || x.to === 0)
    .map((x) => (x.from === 0 ? x.points : x.points.toReversed()))
    .toSorted((a, b) => turning(b) - turning(a));
  return out[0] ?? [];
}

/** A trunk on open ground, met head on from the west a tile and a half off its middle: where the trap starts, and the trunk's foot. */
function trunkOnOpenGround(r: Region, solid: Solid): { from: Pt; foot: Pt } | null {
  const c = r.layout.town;
  for (let ring = 20; ring < 400; ring += 20) {
    const box = { x: (c.x - ring) * PX, y: (c.y - ring) * PX, w: ring * 2 * PX, h: ring * 2 * PX };
    for (const s of standingIn(r, box).things) {
      if (!["broad", "pines", "birches"].includes(s.list)) continue;
      const y = s.y - 1;
      let clear = true;
      for (let x = s.x - 160; x <= s.x - 8 && clear; x += 2) {
        const p = fromCountry(x, y);
        clear =
          unsound(solid, p.x, p.y) === null &&
          unsound(solid, p.x, p.y + 12) === null &&
          unsound(solid, p.x, p.y - 12) === null;
      }
      if (clear) return { from: { x: s.x - 160, y: y + 1.5 }, foot: { x: s.x, y } };
    }
  }
  return null;
}

/** Whether a band two tiles either side of a straight line (the country's pixels) is clear for a figure's feet. */
function clearBand(solid: Solid, a: Pt, b: Pt): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4);
  for (let k = 0; k <= n; k++)
    for (const off of [-32, -16, 0, 16, 32]) {
      const p = fromCountry(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n + off);
      if (unsound(solid, p.x, p.y) !== null) return false;
    }
  return true;
}

/** The nearest open ground to the capital where the trap may go 60 tiles east and then 30 south-east: its start. */
function openGround(r: Region, solid: Solid): Pt | null {
  const c = r.layout.town;
  for (let ring = 30; ring < 600; ring += 6)
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const at = { x: Math.round(c.x + Math.cos(a) * ring) * PX + 8, y: Math.round(c.y + Math.sin(a) * ring) * PX + 8 };
      const east = { x: at.x + 60 * PX, y: at.y };
      if (clearBand(solid, at, east) && clearBand(solid, east, { x: east.x + 30 * PX, y: east.y + 30 * PX })) return at;
    }
  return null;
}

/** The capital's longest lane that leaves a road, its points from the road outward, in tiles, and the road's way at the join. */
function forkOf(r: Region): { lane: readonly Pt[]; road: readonly Pt[]; at: number } | null {
  const lanes = r.layout.townPart(0)?.lanes ?? [];
  const off = lanes.filter((l) => l.toRoad >= 0 && l.length > 30).toSorted((a, b) => b.length - a.length)[0];
  const road = off === undefined ? undefined : r.layout.roads[off.toRoad];
  if (off === undefined || road === undefined) return null;
  return { lane: off.points.toReversed(), road: road.points, at: off.at };
}

/** The scenes, on a region whose capital's part has come, and its solid. */
export function scenesOf(r: Region, solid: Solid): Judged[] {
  const sq = middle(r.layout.towns[0] ?? r.layout.town);
  const out: Judged[] = [];
  const walk = (name: string, acts: Scene["acts"], seconds: number, pace: Span): void =>
    void out.push({ scene: { name, start: sq, trap: false, acts, seconds }, pace });
  walk(
    "walk east",
    [
      { at: 0.5, steer: [1, 0] },
      { at: 2.5, steer: [0, 0] },
    ],
    3.5,
    { from: 0.5, to: 2.5 },
  );
  walk(
    "walk a square",
    [
      { at: 0.25, steer: [1, 0] },
      { at: 1.25, steer: [0, 1] },
      { at: 2.25, steer: [-1, 0] },
      { at: 3.25, steer: [0, -1] },
      { at: 4.25, steer: [0, 0] },
    ],
    5,
    { from: 0.25, to: 4.25 },
  );
  walk(
    "walk a diagonal",
    [
      { at: 0.25, steer: [1, 1] },
      { at: 2.25, steer: [0, 0] },
    ],
    3,
    { from: 0.25, to: 2.25 },
  );
  walk(
    "walk a long way",
    [
      { at: 0.25, steer: [1, 0] },
      { at: 4.25, steer: [0, 0] },
    ],
    5,
    { from: 0.25, to: 4.25 },
  );
  const road = windingRoad(r);
  const [a, b] = [road[8], road[14]];
  if (a && b) {
    const key = keyFor(b.x - a.x, b.y - a.y);
    out.push({
      scene: {
        name: "trap: a winding road, one key",
        start: middle(a),
        trap: true,
        acts: [{ at: 0, steer: key }],
        seconds: 20,
      },
      pace: { from: 3, to: 20 },
    });
    out.push({
      scene: {
        name: "trap: a winding road, driven along it",
        start: middle(a),
        trap: true,
        acts: [{ at: 0, along: road.slice(9, 40).map(middle) }],
        seconds: 20,
      },
      pace: { from: 3, to: 20 },
    });
  }
  const fork = forkOf(r);
  const [f0, f1] = [fork?.road[(fork?.at ?? 0) - 3], fork?.road[fork?.at ?? 0]];
  const [l0, l1] = [fork?.lane[0], fork?.lane[2]];
  if (f0 && f1 && l0 && l1)
    out.push({
      scene: {
        name: "trap: a lane off the road, its key",
        start: middle(f0),
        trap: true,
        acts: [
          { at: 0, steer: keyFor(f1.x - f0.x, f1.y - f0.y) },
          { at: 0.8, steer: keyFor(l1.x - l0.x, l1.y - l0.y) },
        ],
        seconds: 8,
      },
      pace: { from: 2, to: 8 },
    });
  const lane = fork?.lane;
  if (lane && lane.length > 3)
    out.push({
      scene: {
        name: "trap: a lane, driven along it",
        start: middle(lane[0] ?? { x: 0, y: 0 }),
        trap: true,
        acts: [{ at: 0, along: lane.slice(1).map(middle) }],
        seconds: 6,
      },
      pace: { from: 1.5, to: 4 },
    });
  const trunk = trunkOnOpenGround(r, solid);
  if (trunk)
    out.push({
      scene: {
        name: "trap: into a trunk",
        start: trunk.from,
        trap: true,
        acts: [{ at: 0, steer: [1, 0] }],
        seconds: 4,
      },
      pace: { from: 0, to: 4 },
    });
  const open = openGround(r, solid);
  if (open) {
    out.push({
      scene: {
        name: "trap: a turn of 45 degrees",
        start: open,
        trap: true,
        acts: [
          { at: 0, steer: [1, 0] },
          { at: 2.5, steer: [1, 1] },
        ],
        seconds: 4,
      },
      pace: { from: 1.5, to: 2.5 },
      at: 2.5,
    });
    out.push({
      scene: {
        name: "trap: back the way it came",
        start: open,
        trap: true,
        acts: [
          { at: 0, steer: [1, 0] },
          { at: 2.5, steer: [-1, 0] },
        ],
        seconds: 5,
      },
      pace: { from: 1.5, to: 2.5 },
      at: 2.5,
    });
  }
  return out;
}
