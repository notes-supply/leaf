/** Flatten only the active floor. Negative coordinates are normal to the
 * left of the front steps. A passage is floor, including the space in the wall. */
import {
  across,
  type Building,
  contains,
  floorBounds,
  gap,
  type Joint,
  joints,
  landing,
  local,
  middle,
  mouth,
  obstacles,
  openPath,
  roomAt,
  stairs,
  type Tile,
  type Visit,
} from "@sequoia-leaf/core/interiors.ts";
import type { Solid } from "@sequoia-leaf/factory";

import { TILE } from "../art/belts.ts";

export function storey(plan: Building, level: number, rev: number) {
  const box = floorBounds(plan, level);
  const paths = joints(plan).filter(
    (e) => plan.rooms[e.a]?.plot.level === level || plan.rooms[e.b]?.plot.level === level,
  );
  const rooms = plan.rooms.flatMap((r, i) =>
    r.plot.level === level ? [{ room: r, at: i, open: landing(plan, i) === i }] : [],
  );
  const cells = new Uint8Array(box.w * box.h);
  cells.fill(2);
  const index = (x: number, y: number) => (y - box.y) * box.w + x - box.x;
  for (const { room, open } of rooms) {
    if (!open) continue;
    const { x, y, w, h } = room.plot;
    const mask = obstacles(room);
    for (let i = 0; i < h; i++) cells.set(mask.subarray(i * w, i * w + w), index(x, y + i));
  }
  for (const path of paths) {
    if (stairs(path.door) || !openPath(plan, path)) continue;
    const { x, y, w, h } = gap(path);
    for (let i = 0; i < h; i++) cells.fill(0, index(x, y + i), index(x, y + i) + w);
  }
  const solid: Solid = {
    version: () => rev,
    at(x, y) {
      const u = Math.floor(x / TILE),
        v = Math.floor(y / TILE);
      if (u < box.x || v < box.y || u >= box.x + box.w || v >= box.y + box.h) return "wall";
      const code = cells[index(u, v)];
      return code === 0 ? null : code === 1 ? "occupied" : "wall";
    },
  };
  function pathAt(p: Tile) {
    return paths.find((edge) => contains(gap(edge), p));
  }
  function otherEnd(edge: Joint) {
    return plan.rooms[edge.a]?.plot.level === level ? edge.b : edge.a;
  }
  /** Pressing a threshold means crossing it, keeping to the chosen lane. */
  function cross(p: Tile, from: number) {
    const edge = pathAt(p);
    if (!edge || stairs(edge.door) || !openPath(plan, edge)) return p;
    const dest = edge.b === from ? edge.a : edge.b;
    const r = mouth(plan, edge, dest);
    const step = across(edge.door) ? { x: p.x, y: r.y } : { x: r.x, y: p.y };
    const beyond = { x: step.x + Math.sign(step.x - p.x), y: step.y + Math.sign(step.y - p.y) };
    if (solid.at(beyond.x * TILE + 8, beyond.y * TILE + 10) !== null || pathAt(beyond)) return step;
    return beyond;
  }
  /** A visit uses the server's local room coordinates, even halfway across a sill. */
  function location(p: Tile, last: number): Visit {
    const at = roomAt(plan, level, p);
    const edge = at < 0 ? pathAt(p) : undefined;
    const room = at >= 0 ? at : edge && (edge.a === last || edge.b === last) ? last : (edge?.a ?? last);
    const r = plan.rooms[room];
    const feet = edge ? middle(mouth(plan, edge, room)) : p;
    return { room, ...(r ? local(r.plot, feet) : feet) };
  }
  return { box, rooms, level, plan, paths, solid, pathAt, cross, location, otherEnd };
}
export type Storey = ReturnType<typeof storey>;

/** Storing an end room closes up the indices. Follow the same footprint,
 * falling back to its parent if the player was standing in the stored room. */
export function afterEdit(before: Building, after: Building, at: number) {
  if (after.rooms.length >= before.rooms.length) return landing(after, at);
  let room = before.rooms[at];
  while (room) {
    const index = roomAt(after, room.plot.level, room.plot);
    if (index >= 0) return landing(after, index);
    room = before.rooms[room.parent];
  }
  return 0;
}

/** A visit can cross several floors and even come back down into a separate
 * wing. Only stairs need explicit stops. The walker finds its own way between. */
export function stairRoute(plan: Building, from: number, to: number) {
  const edges = joints(plan).filter((edge) => openPath(plan, edge));
  const seen = new Set([from]);
  const queue: { at: number; steps: { edge: Joint; to: number }[] }[] = [{ at: from, steps: [] }];
  for (const { at, steps } of queue) {
    if (at === to) return steps;
    for (const edge of edges) {
      const next = edge.a === at ? edge.b : edge.b === at ? edge.a : -1;
      if (next < 0 || seen.has(next)) continue;
      seen.add(next);
      queue.push({ at: next, steps: stairs(edge.door) ? [...steps, { edge, to: next }] : steps });
    }
  }
  return null;
}
