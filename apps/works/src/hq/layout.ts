/** Editing coordinates are still plan tiles. At a wall one axis is fixed.
 * Drag the room to slide it and drag the highlighted threshold separately. */
import {
  across,
  arrange,
  beside,
  type Build,
  type Building,
  type Change,
  type Door,
  entryAt,
  gap,
  landing,
  LIMITS,
  middle,
  type Opening,
  type Plot,
  type Rect,
  type Reshape,
  ROOM_TIERS,
  type RoomSource,
  seam,
  SHELLS,
  type Size,
  sourceRoom,
  stairs,
  type Tile,
  wallLength,
  type Wing,
} from "@sequoia-leaf/core/interiors.ts";
import { clamp } from "@sequoia-leaf/kit/util.ts";

export function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

export const DIRECTION: Record<Door, string> = {
  north: "North",
  east: "East",
  west: "West",
  south: "South",
  up: "Up",
  down: "Down",
};
export const floorLabel = (n: number) => (n === -1 ? "Cellar" : n === 0 ? "Ground floor" : "Floor " + (n + 1));

export type Sketch = (Build | Reshape) & { plot: Plot; entry: Opening };
export function reach(parent: Plot, s: Sketch) {
  return wallLength(parent, s.plot, s.door);
}

export function opening(parent: Plot, s: Sketch, span: number, point?: Tile): Sketch {
  const p = point ?? middle(gap(s));
  return { ...s, entry: entryAt(parent, s.plot, s.door, span, p) };
}

export function snap(parent: Plot, s: Sketch, size: Size, door: Door, aim: Tile, keepOpening: boolean): Sketch {
  const w = clamp(size.w, LIMITS.min, LIMITS.max),
    h = clamp(size.h, LIMITS.min, LIMITS.max);
  if (s.action === "reshape" && s.room === 0)
    return { ...s, plot: { ...s.plot, w, h }, entry: { x: Math.floor(w / 2), y: h, span: 1 } };
  const n = stairs(door) ? 2 : 1;
  const x = clamp(aim.x, parent.x - Math.ceil(w / 2) + n, parent.x + parent.w - n + Math.floor(w / 2));
  const y = clamp(aim.y, parent.y - Math.ceil(h / 2) + n, parent.y + parent.h - n + Math.floor(h / 2));
  const plot = beside(parent, door, { w, h }, { x, y });
  const span = stairs(s.door) && !stairs(door) ? 3 : s.entry.span;
  const entry = entryAt(parent, plot, door, span, keepOpening ? middle(gap(s)) : undefined);
  return { ...s, plot, door, entry };
}

/** Pick a working opening near the middle. Landing against an existing cabinet
 * shouldn't make an entire wall look unusable. */
export function suggest(plan: Building, parent: Plot, s: Sketch, door: Door) {
  const first = snap(parent, s, s.plot, door, middle(parent), false);
  const check = (tryThis: Sketch) =>
    arrange(plan, tryThis.action === "build" && !tryThis.source ? { ...tryThis, furnished: false } : tryThis);
  const problem = check(first);
  if (problem !== "blocked" && problem !== "crossed" && problem !== "exit") return first;
  const r = seam(parent, first.plot, door);
  const points: Tile[] = [];
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) {
      if (!stairs(door) && (across(door) ? y !== r.y : x !== r.x)) continue;
      points.push({ x, y });
    }
  const m = middle(r);
  const dist = (a: Tile) => Math.abs(a.x - m.x) + Math.abs(a.y - m.y);
  points.sort((a, b) => dist(a) - dist(b));
  for (let span = first.entry.span; span >= 1; span--) {
    for (const point of points) {
      const choice = opening(parent, first, span, point);
      if (typeof check(choice) !== "string") return choice;
    }
    if (stairs(door)) break;
  }
  return first;
}

export function sketch(plan: Building, at: number, kind?: Wing, origin?: RoomSource, tier = Infinity): Sketch {
  const room = plan.rooms[at];
  if (!room) throw Error("Missing room");
  if (!kind) return { action: "reshape", room: at, plot: room.plot, entry: room.entry, door: room.door };
  const source = sourceRoom(plan, origin);
  const plot = beside(room.plot, "north", source?.plot ?? SHELLS[kind]);
  const first: Sketch = {
    action: "build",
    kind,
    room: at,
    plot,
    door: "north",
    entry: entryAt(room.plot, plot, "north"),
    furnished: !!source || kind !== "empty",
    ...(origin ? { source: origin } : {}),
  };
  for (const d of ["north", "east", "west", "south", "up", "down"] as const) {
    if (stairs(d) && tier < ROOM_TIERS.floors) continue;
    const s = suggest(plan, room.plot, first, d);
    if (typeof arrange(plan, s) !== "string") return s;
  }
  return first;
}

/** A colleague in the next room can keep working while a draft is open.
 * Keep the local controls only if their targets still mean the same thing.
 * The preview and submission will both be checked against the new plan. */
export function canContinue(before: Building, after: Building, d: Change) {
  function samePlot(i: number) {
    const a = before.rooms[i],
      b = after.rooms[i];
    return (
      !!a && !!b && landing(after, i) === i && a.kind === b.kind && JSON.stringify(a.plot) === JSON.stringify(b.plot)
    );
  }
  const a = before.rooms[d.room],
    b = after.rooms[d.room];
  if (!a || !b || !samePlot(d.room)) return false;
  switch (d.action) {
    case "build":
      return (
        !d.source ||
        d.source.from === "old" ||
        ((d.source.from === "stored" || samePlot(d.source.index)) &&
          JSON.stringify(sourceRoom(before, d.source)) === JSON.stringify(sourceRoom(after, d.source)))
      );
    case "reshape":
      return (
        (a.parent < 0 || samePlot(a.parent)) && a.door === b.door && JSON.stringify(a.entry) === JSON.stringify(b.entry)
      );
    case "finish":
      return (
        a.name === b.name &&
        a.floor === b.floor &&
        a.wall === b.wall &&
        JSON.stringify(a.mosaic) === JSON.stringify(b.mosaic) &&
        JSON.stringify(a.mounts) === JSON.stringify(b.mounts)
      );
    case "connect":
      return samePlot(d.to) && JSON.stringify(before.links) === JSON.stringify(after.links);
    case "move":
    case "remove":
    case "use":
      return JSON.stringify(a.items) === JSON.stringify(b.items);
    case "place":
      return true;
    case "door":
    case "store":
    case "discover":
    case "conceal":
    case "repair":
    case "wall":
      return false;
  }
}
