/** Shared tile geometry for the rule that accepts a plan, walking, and the cutaway.
 * The strip between rooms is real floor where an opening cuts through the wall. */
import {
  type Building,
  contains,
  type Door,
  fitsMosaic,
  fitsWall,
  FITTINGS,
  footprint,
  type Joint,
  LIMITS,
  type Link,
  local,
  type Opening,
  type Plot,
  REPAIRS,
  type Room,
  type Side,
  type Size,
  type Tile,
} from "./rooms.ts";

export const WALL = { x: 1, y: 4 } as const;
export type Rect = Size & Tile;
export const stairs = (door: Door) => door === "up" || door === "down";
export const across = (door: Door) => door === "north" || door === "south";
export const middle = (r: Rect): Tile => ({ x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) });
export function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
export function fits(inner: Rect, outer: Rect) {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

export function sharedWall(a: Plot, b: Plot): Side | undefined {
  if (a.level !== b.level) return;
  if (Math.max(a.y, b.y) < Math.min(a.y + a.h, b.y + b.h)) {
    if (b.x + b.w + WALL.x === a.x) return "west";
    if (a.x + a.w + WALL.x === b.x) return "east";
  }
  if (Math.max(a.x, b.x) < Math.min(a.x + a.w, b.x + b.w)) {
    if (b.y + b.h + WALL.y === a.y) return "north";
    if (a.y + a.h + WALL.y === b.y) return "south";
  }
  return undefined;
}

/** All possible positions of an opening between two floors or walls. */
export function seam(a: Plot, b: Plot, door: Door): Rect {
  const x = Math.max(a.x, b.x),
    y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x,
    h = Math.min(a.y + a.h, b.y + b.h) - y;
  if (stairs(door)) return { x, y, w, h };
  return across(door) ? { x, y: y - WALL.y, w, h: WALL.y } : { x: x - WALL.x, y, w: WALL.x, h };
}

export function gap({ door, entry }: Pick<Joint, "door" | "entry">): Rect {
  const { x, y, span } = entry;
  if (stairs(door)) return { x, y, w: 2, h: 2 };
  return across(door) ? { x, y, w: span, h: WALL.y } : { x, y, w: WALL.x, h: span };
}

const offset = (v: number | undefined, start: number, length: number, n: number) =>
  start +
  Math.max(0, Math.min(length - n, v === undefined ? Math.floor((length - n) / 2) : v - start - Math.floor(n / 2)));

export function wallLength(a: Plot, b: Plot, door: Door) {
  const r = seam(a, b, door);
  return stairs(door) ? 2 : across(door) ? r.w : r.h;
}

export function entryAt(a: Plot, b: Plot, door: Door, span = 3, p?: Tile): Opening {
  const s = seam(a, b, door);
  if (stairs(door)) return { x: offset(p?.x, s.x, s.w, 2), y: offset(p?.y, s.y, s.h, 2), span: 2 };
  const horizontal = across(door);
  const n = Math.max(1, Math.min(span, horizontal ? s.w : s.h));
  return { x: horizontal ? offset(p?.x, s.x, s.w, n) : s.x, y: horizontal ? s.y : offset(p?.y, s.y, s.h, n), span: n };
}

/** Snap to the outside of a chosen wall. The other axis still belongs to the builder. */
export function beside(parent: Plot, door: Door, { w, h }: Size, point?: Tile): Plot {
  const p = point ?? middle(parent);
  const x = p.x - Math.floor(w / 2),
    y = p.y - Math.floor(h / 2);
  if (stairs(door)) return { x, y, w, h, level: parent.level + (door === "up" ? 1 : -1) };
  const level = parent.level;
  if (across(door))
    return { x, y: door === "north" ? parent.y - h - WALL.y : parent.y + parent.h + WALL.y, w, h, level };
  return { x: door === "west" ? parent.x - w - WALL.x : parent.x + parent.w + WALL.x, y, w, h, level };
}

export function joints(plan: Building): Joint[] {
  const out: Joint[] = [];
  for (const [b, r] of plan.rooms.entries())
    if (r.parent >= 0 && r.parent < b) out.push({ a: r.parent, b, entry: r.entry, door: r.door, extra: false });
  for (const path of plan.links ?? []) {
    const a = plan.rooms[path.a],
      b = plan.rooms[path.b];
    if (!a || !b) continue;
    const door = sharedWall(a.plot, b.plot);
    if (door) out.push({ ...path, door, extra: true });
  }
  return out;
}

/** The clear strip of floor inside either end, in building coordinates. */
export function mouth(plan: Building, edge: Joint, at: number): Rect {
  const r = gap(edge);
  const room = plan.rooms[at];
  if (!room || stairs(edge.door)) return r;
  const { x, y, w, h } = room.plot;
  return across(edge.door) ? { ...r, y: r.y < y ? y : y + h - 1, h: 1 } : { ...r, x: r.x < x ? x : x + w - 1, w: 1 };
}

export function entrance(room: Room): Tile {
  if (room.parent < 0) return { x: room.plot.x + Math.floor(room.plot.w / 2), y: room.plot.y + room.plot.h - 1 };
  const r = gap(room);
  const { x, y, w, h } = room.plot;
  const p = middle(r);
  return { x: Math.min(Math.max(p.x, x), x + w - 1), y: Math.min(Math.max(p.y, y), y + h - 1) };
}

/** Closing an entire wing closes its shortcuts as well. */
export function landing(plan: Building, at: number): number {
  let room = plan.rooms[at];
  if (!room) return 0;
  let open = at;
  while (room.parent >= 0) {
    if (room.parent >= at) return 0;
    at = room.parent;
    if (room.shut || room.seal) open = room.parent;
    room = plan.rooms[room.parent];
    if (!room) return 0;
  }
  return open;
}
export function openPath(plan: Building, edge: Link) {
  return landing(plan, edge.a) === edge.a && landing(plan, edge.b) === edge.b;
}

export function floorBounds(plan: Building, level: number): Rect {
  let x = Infinity,
    y = Infinity,
    east = -Infinity,
    south = -Infinity;
  for (const { plot: p } of plan.rooms) {
    if (p.level !== level) continue;
    x = Math.min(x, p.x);
    y = Math.min(y, p.y);
    east = Math.max(east, p.x + p.w);
    south = Math.max(south, p.y + p.h);
  }
  return { x, y, w: east - x, h: south - y };
}

export function roomAt(plan: Building, level: number, p: Tile) {
  return plan.rooms.findIndex((r) => r.plot.level === level && contains(r.plot, p));
}

export function validSize({ w, h }: Size) {
  return [w, h].every((n) => Number.isSafeInteger(n) && n >= LIMITS.min && n <= LIMITS.max);
}

function validJoint(plan: Building, edge: Joint) {
  const a = plan.rooms[edge.a]?.plot,
    b = plan.rooms[edge.b]?.plot;
  if (!a || !b) return false;
  const { door, entry } = edge;
  if (![entry.x, entry.y, entry.span].every(Number.isSafeInteger) || entry.span < 1) return false;
  if (stairs(door)) {
    if (entry.span !== 2 || b.level !== a.level + (door === "up" ? 1 : -1)) return false;
  } else if (sharedWall(a, b) !== door) return false;
  return fits(gap(edge), seam(a, b, door));
}

/** The same blocked tiles are used when placing a piece and for a walk. */
export function obstacles(room: Room) {
  const { w, h } = room.plot;
  const tiles = new Uint8Array(w * h);
  for (const piece of room.items) {
    if (FITTINGS[piece.kind].flat) continue;
    const size = footprint(piece);
    for (let y = piece.y; y < piece.y + size.h; y++) tiles.fill(1, y * w + piece.x, y * w + piece.x + size.w);
  }
  for (const damage of room.damage) {
    const { x, y } = REPAIRS[damage];
    for (const i of [y - 1, y]) tiles.fill(1, i * w + x - 1, i * w + x + 1);
  }
  return tiles;
}

export function freeFloor(plan: Building, at: number, room: Room, paths = joints(plan)) {
  const { w, h } = room.plot;
  const tiles = obstacles(room);
  const queue: number[] = [];
  function visit(i: number) {
    if (tiles[i] !== 0) return;
    tiles[i] = 2;
    queue.push(i);
  }
  const start = local(room.plot, entrance(room));
  visit(start.y * w + start.x);
  if (!queue.length) return false;
  for (const i of queue) {
    if (i % w !== 0) visit(i - 1);
    if (i % w !== w - 1) visit(i + 1);
    visit(i - w);
    visit(i + w);
  }
  for (const edge of paths) {
    if (edge.a !== at && edge.b !== at) continue;
    const r = mouth(plan, edge, at),
      p = local(room.plot, r);
    for (let y = p.y; y < p.y + r.h; y++)
      for (let x = p.x; x < p.x + r.w; x++) if (tiles[y * w + x] !== 2) return false;
  }
  const near = (u: number, v: number) => u >= 0 && u < w && v >= 0 && v < h && tiles[v * w + u] === 2;
  return room.damage.every((d) => {
    const { x, y } = REPAIRS[d];

    return (
      [x - 1, x].some((u) => near(u, y - 2) || near(u, y + 1)) ||
      [y - 1, y].some((v) => near(x - 2, v) || near(x + 1, v))
    );
  });
}

export function checkPlan(plan: Building) {
  const paths = joints(plan);
  if (
    paths.length !== plan.rooms.length - 1 + (plan.links?.length ?? 0) ||
    paths.some((edge) => !validJoint(plan, edge))
  )
    return "no_door";
  const levels = new Set<number>();
  const hall = plan.rooms[0];
  if (!hall) return "no_room";
  const exit = entrance(hall);
  for (const [i, room] of plan.rooms.entries()) {
    const p = room.plot;
    if (
      !validSize(p) ||
      ![p.x, p.y, p.level].every(Number.isSafeInteger) ||
      p.level < LIMITS.basement ||
      p.level >= LIMITS.storeys
    )
      return "size";
    levels.add(p.level);
    for (const other of plan.rooms.slice(0, i)) {
      const q = other.plot;
      if (
        p.level === q.level &&
        p.x < q.x + q.w + WALL.x &&
        q.x < p.x + p.w + WALL.x &&
        p.y < q.y + q.h + WALL.y &&
        q.y < p.y + p.h + WALL.y
      )
        return "overlap";
    }
    if (room.mosaic && !fitsMosaic(room.mosaic, p)) return "mosaic_edge";
    if (room.mounts && !fitsWall(room.mounts, p.w)) return "wall_space";
    const floor = { x: 0, y: 0, w: p.w, h: p.h };
    if (
      room.items.some((item) => !fits({ ...item, ...footprint(item) }, floor)) ||
      room.damage.some((d) => !contains(floor, REPAIRS[d]))
    )
      return "outside";
    const edges = paths.filter((edge) => edge.a === i || edge.b === i);
    for (const [n, edge] of edges.entries()) {
      const r = mouth(plan, edge, i);
      if (i === 0 && contains(r, exit)) return "exit";
      if (
        edges
          .slice(0, n)
          .some(
            (e) =>
              (stairs(edge.door) || stairs(e.door) || across(edge.door) === across(e.door)) &&
              overlaps(r, mouth(plan, e, i)),
          )
      )
        return "crossed";
    }
    if (!freeFloor(plan, i, room, edges)) return "blocked";
  }
  for (const level of levels) {
    const bounds = floorBounds(plan, level);
    if (Math.max(bounds.w, bounds.h) > LIMITS.across) return "extent";
  }
  return null;
}

/** A revision can move a whole wing. Children on the far edge follow a
 * resize. A shortcut which would be severed must be closed first. */
export function reshape(plan: Building, change: { room: number; plot: Plot; door: Door; entry: Opening }): Building {
  const { room, plot, door, entry } = change;
  const rooms: Room[] = [];
  const moved = new Set([room]);
  for (const [at, r] of plan.rooms.entries()) {
    if (at === room) {
      rooms.push(
        at === 0
          ? { ...r, plot, entry: { x: Math.floor(plot.w / 2), y: plot.h, span: 1 } }
          : { ...r, plot, entry, door },
      );
      continue;
    }
    const before = plan.rooms[r.parent]?.plot,
      after = rooms[r.parent]?.plot;
    if (!moved.has(r.parent) || !before || !after) {
      rooms.push(r);
      continue;
    }
    moved.add(at);
    const dx = after.x - before.x + (r.door === "east" ? after.w - before.w : 0);
    const dy = after.y - before.y + (r.door === "south" ? after.h - before.h : 0);
    rooms.push({
      ...r,
      plot: { ...r.plot, x: r.plot.x + dx, y: r.plot.y + dy, level: r.plot.level + after.level - before.level },
      entry: { ...r.entry, x: r.entry.x + dx, y: r.entry.y + dy },
    });
  }
  if (!plan.links) return { ...plan, rooms };
  const links = plan.links.map((l) => {
    const a = plan.rooms[l.a]?.plot,
      b = rooms[l.a]?.plot;
    if (!a || !b) return l;
    return { ...l, entry: { ...l.entry, x: l.entry.x + b.x - a.x, y: l.entry.y + b.y - a.y } };
  });
  return { ...plan, rooms, links };
}
