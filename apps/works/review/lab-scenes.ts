/**
 * The movement lab's scenes on the country (`lab.ts`), found on the region's own plan: the capital's
 * square, the most winding road out of it, its longest lane that branches off a road, and a trunk
 * standing on open ground. Each scene holds keys, taps or calls at moments of its own clock; the
 * stretches its numbers are taken over are given beside it (`Judged`). Each scene held by keys is
 * played again by a finger (`byFinger`), whose numbers are the keys'.
 */
import { type Solid, unsound } from "@sequoia-leaf/factory";
import { type Region, withoutNeedles } from "@sequoia-leaf/land";

import { standingIn } from "../src/art/country/standing.ts";
import { FINGER } from "../src/figure/feel.ts";
import { type Lines, regionLines } from "../src/figure/lines.ts";
import { fromCountry } from "../src/origin.ts";
import type { Span } from "./lab-measures.ts";
import type { Act, Pt, Scene } from "./lab.ts";

/** A scene and the stretch of it its pace is judged over, and the turn or touch in it. */
export interface Judged {
  readonly scene: Scene;
  readonly pace: Span;
  /** The moment the keys turn, or the mover first meets what it touches, if the scene has one. */
  readonly at?: number;
  /** Where the scene sends the mover, for how near it came. */
  readonly to?: Pt;
}

/**
 * Ten homes of the capital and, for each, the home two sites away from it (the third nearest gate):
 * the trap stands at that home's gate and is sent to the first's by a tap, as it goes home by itself.
 */
function homeTrips(r: Region): { from: Pt; to: Pt }[] {
  const gates = r.layout
    .homes(0, 400)
    .flatMap((p) => (p.gate === null ? [] : [middle(p.gate)]))
    .filter((_, k) => k % 7 === 0);
  return gates.slice(0, 10).flatMap((to) => {
    const from = gates.toSorted((a, b) => Math.hypot(a.x - to.x, a.y - to.y) - Math.hypot(b.x - to.x, b.y - to.y))[2];
    return from === undefined ? [] : [{ from, to }];
  });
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

/** The capital's most winding road, from the capital out, in tiles, as it is driven along (`withoutNeedles`). */
function windingRoad(r: Region): readonly Pt[] {
  const out = r.layout.roads
    .filter((x) => x.from === 0 || x.to === 0)
    .map((x) => withoutNeedles(x.from === 0 ? x.points : x.points.toReversed()))
    .toSorted((a, b) => turning(b) - turning(a));
  return out[0] ?? [];
}

/** For each stretch of a line of tiles, whether a lane passes within three tiles of it. */
function lanesBeside(lines: Lines, pts: readonly Pt[]): boolean[] {
  return pts.map((p, k) => {
    const q = pts[k + 1] ?? p;
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 2));
    for (let i = 0; i <= n; i++) {
      const at = fromCountry(middle(p).x + ((q.x - p.x) * PX * i) / n, middle(p).y + ((q.y - p.y) * PX * i) / n);
      if (lines.near(at.x, at.y, 3 * PX).some((l) => l.line.kind === "lane")) return true;
    }
    return false;
  });
}

/**
 * Of the capital's roads (as driven along), the most winding stretch of `long` tiles with no lane
 * beside it, along which one key stays within 45 degrees of the road's way: its points, and the key.
 */
function windingStretch(r: Region, long: number): { points: readonly Pt[]; key: [number, number] } | null {
  let best: { points: readonly Pt[]; key: [number, number]; turn: number } | null = null;
  const lines = regionLines(r);
  for (const road of r.layout.roads.filter((x) => x.from === 0 || x.to === 0))
    for (const pts of [withoutNeedles(road.points), withoutNeedles(road.points.toReversed())]) {
      const lanes = lanesBeside(lines, pts);
      for (let a = 2; a < pts.length; a++) {
        let [far, b] = [0, a];
        for (; b + 1 < pts.length && far < long; b++)
          far += Math.hypot((pts[b + 1]?.x ?? 0) - (pts[b]?.x ?? 0), (pts[b + 1]?.y ?? 0) - (pts[b]?.y ?? 0));
        if (far < long) break;
        const run = pts.slice(a, b + 1);
        const [p, q] = [run[0], run.at(-1)];
        if (!p || !q || lanes.slice(a, b + 1).some((l) => l)) continue;
        const key = keyFor(q.x - p.x, q.y - p.y);
        const ka = Math.atan2(key[1], key[0]);
        const along = run.every((u, k) => {
          const v = run[k + 1];
          if (!v) return true;
          const d = Math.atan2(v.y - u.y, v.x - u.x) - ka;
          return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) <= Math.PI / 4;
        });
        const turn = turning(run);
        if (along && (best === null || turn > best.turn)) best = { points: run, key, turn };
      }
    }
  return best;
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

/** Seconds between two moves of a finger, as a phone tells them, and the moves a drag or a turn of the thumb takes. */
const [MOVE, MOVES] = [0.008, 12];

/**
 * A scene held by keys, played by a finger: each key held is the finger drawn a thumb's reach that way
 * over a tenth of a second, put down so that it is a drag (a tap's length out) at the key's moment; a
 * change of keys is the finger moved there over a tenth of a second about that moment; keys let go, it
 * is lifted.
 */
function byFinger(j: Judged): Judged {
  const acts: Act[] = [];
  const was: { at: Pt | null } = { at: null };
  // The moves it takes for the finger, drawn out evenly, to go a tap's length.
  const out = Math.ceil((FINGER.tap * MOVES) / FINGER.reach + 1e-9);
  for (const a of j.scene.acts) {
    const s = a.steer;
    if (s === undefined) acts.push(a);
    else if (s[0] === 0 && s[1] === 0) {
      acts.push({ at: a.at, finger: null });
      was.at = null;
    } else {
      const n = Math.hypot(s[0], s[1]);
      const [from, to] = [was.at ?? { x: 0, y: 0 }, { x: (s[0] / n) * FINGER.reach, y: (s[1] / n) * FINGER.reach }];
      const start = was.at === null ? a.at - out * MOVE : a.at - (MOVES / 2) * MOVE;
      if (was.at === null) acts.push({ at: start, finger: from });
      for (let k = 1; k <= MOVES; k++)
        acts.push({
          at: start + k * MOVE,
          finger: { x: from.x + ((to.x - from.x) * k) / MOVES, y: from.y + ((to.y - from.y) * k) / MOVES },
        });
      was.at = to;
    }
  }
  return { ...j, scene: { ...j.scene, name: `${j.scene.name}, by a finger`, acts } };
}

/** The scenes, on a region whose capital's part has come, and its solid: those held by keys again by a finger. */
export function scenesOf(r: Region, solid: Solid): Judged[] {
  const out = keyScenes(r, solid);
  return [...out, ...out.filter((j) => j.scene.acts.some((a) => a.steer !== undefined)).map(byFinger)];
}

/** The scenes as keys, taps and calls play them. */
function keyScenes(r: Region, solid: Solid): Judged[] {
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
  const stretch = windingStretch(r, 20 * 52);
  const first = stretch?.points[0];
  if (stretch && first)
    out.push({
      scene: {
        name: "trap: a winding road, one key",
        start: middle(first),
        trap: true,
        acts: [{ at: 0, steer: stretch.key }],
        seconds: 20,
      },
      pace: { from: 3, to: 20 },
    });
  const road = windingRoad(r);
  const a = road[8];
  if (a) {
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
  const [f0, f1] = [fork?.road[(fork?.at ?? 0) - 1], fork?.road[fork?.at ?? 0]];
  const [l0, l1] = [fork?.lane[0], fork?.lane[2]];
  if (f0 && f1 && l0 && l1) {
    // On the road two tiles short of where the lane leaves it, the lane's key held from standing.
    const d = Math.hypot(f1.x - f0.x, f1.y - f0.y);
    const at = { x: f1.x - ((f1.x - f0.x) / d) * 2, y: f1.y - ((f1.y - f0.y) / d) * 2 };
    out.push({
      scene: {
        name: "trap: a lane off the road, its key",
        start: middle(at),
        trap: true,
        acts: [{ at: 0, steer: keyFor(l1.x - l0.x, l1.y - l0.y) }],
        seconds: 5,
      },
      pace: { from: 1.5, to: 4 },
    });
  }
  const f8 = fork?.road[(fork?.at ?? 0) - 8];
  if (f8 && f1) {
    // On the road eight tiles short of where the lane leaves it, the road's key held on past the lane's mouth.
    out.push({
      scene: {
        name: "trap: past a lane's mouth, the road's key",
        start: middle(f8),
        trap: true,
        acts: [{ at: 0, steer: keyFor(f1.x - f8.x, f1.y - f8.y) }],
        seconds: 5,
      },
      pace: { from: 2, to: 5 },
    });
  }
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
  homeTrips(r).forEach((trip, k) =>
    out.push({
      scene: {
        name: `trap: home by itself ${k + 1}`,
        start: trip.from,
        trap: true,
        acts: [{ at: 0.2, tap: trip.to }],
        seconds: 60,
      },
      pace: { from: 1, to: 60 },
      to: trip.to,
    }),
  );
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
