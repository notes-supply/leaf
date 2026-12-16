/** A furnished start is just a set of pieces the builder can move. */
import { beside, checkPlan, entryAt, fits, freeFloor, joints } from "./floorplan.ts";
import {
  type Building,
  DAMAGE,
  type Damage,
  type Door,
  type Fitting,
  FITTINGS,
  type Fixture,
  footprint,
  item,
  type Mount,
  obstruction,
  occupant,
  type Opening,
  type OriginalRoom,
  type Plot,
  RAIL,
  type Room,
  type RoomKind,
  type Seal,
  SHELLS,
  type Size,
  type Tile,
  type Wing,
} from "./rooms.ts";

export function suite(
  kind: RoomKind,
  parent: number,
  door: Door,
  plot: Plot,
  entry: Opening,
  items: readonly Fitting[] = [],
): Room {
  const { floor, wall } = SHELLS[kind];
  return { kind, parent, door, plot, entry, items, shut: false, damage: [], floor, wall };
}

/** There is no prescribed west wing or floor plan. One movable desk is
 * enough to get started. The window can be moved or taken down too. */
export function headquarters(): Building {
  const { w, h } = SHELLS.hall;
  const x = Math.floor(w / 2);
  const office = suite("hall", -1, "south", { x: 0, y: 0, w, h, level: 0 }, { x, y: h, span: 1 }, [
    item("terminal", x - 1, 3),
  ]);
  return { rooms: [{ ...office, name: "Office", mounts: hang("hall", w) }] };
}

/** Guild Town's public hall. The middle of the back wall is reserved for the sign. */
export function townHall(): Room {
  const plot = { x: 0, y: 0, w: 18, h: 8, level: 0 };
  return {
    ...suite("hall", -1, "south", plot, { x: 9, y: plot.h, span: 1 }, [
      item("clock", 0, 0, true),
      item("bench", 2, 1),
      item("fern", 5, 0),
      item("runner", 8, 3),
      item("standard", 12, 0),
      item("desk", 14, 2, true),
      item("chair", 15, 3),
      item("bookcase", 16, 0),
      item("roses", 1, 6, true),
      item("tea", 15, 6, true),
    ]),
    name: "Town hall",
    wall: "plaster",
    floor: "oak",
    mounts: [
      { kind: "window", x: 1 },
      { kind: "window", x: 13 },
    ],
  };
}

/** Optional finds use the same shells and fittings as a new extension.
 * The owner chooses which wall to explore. Nothing appears on its own. */
interface OldWing {
  readonly title: string;
  readonly clue: string;
  readonly seal: Seal;
  readonly damage: readonly Damage[];
}
export const OLD_WINGS: Readonly<Partial<Record<Wing, OldWing>>> = {
  glasshouse: {
    title: "Overgrown glasshouse",
    clue: "Water drips behind the boards. Vines push through a crack.",
    seal: "boarded",
    damage: DAMAGE,
  },
  observatory: {
    title: "Behind the shelves",
    clue: "A draught turns the pages of a red book.",
    seal: "hidden",
    damage: [],
  },
};

/** These are optional starting arrangements. A room's name, work, artwork,
 * doors and furniture can all change independently after it is placed. */
interface Pattern {
  wall?: readonly Fixture[];
  floor?: (spot: Size & Tile) => Fitting[];
}
const patterns: Readonly<Record<RoomKind, Pattern>> = {
  hall: { wall: ["window"] },
  empty: {},
  study: {
    wall: ["window", "shelves"],
    floor: ({ x, y }) => [
      item("terminal", x - 1, y - 1),
      item("chair", x, y),
      item("lamp", x + 1, y - 1, true),
      item("bookcase", 1, 1),
    ],
  },
  archive: {
    wall: ["shelves", "pendant", "shelves"],
    floor: ({ x, y, w }) => [
      item("bookcase", 1, 1),
      item("bookcase", w - 3, 1),
      item("desk", x - 1, y, true),
      item("chair", x - 1, y + 1),
      item("lamp", x + 1, y, true),
    ],
  },
  bedroom: {
    wall: ["window"],
    floor: ({ w, h }) => [
      item("bed", 1, 1),
      item("lamp", 3, 1, true),
      item("locker", w - 3, 1),
      item("trunk", 1, h - 2),
    ],
  },
  quarters: {
    wall: ["pendant", "window", "pendant"],
    floor: ({ w, h }) => [
      item("bunks", 1, 1),
      item("bunks", w - 4, 1, true),
      item("bunks", 1, h - 2, true),
      item("bunks", w - 4, h - 2),
      item("locker", 5, 0),
    ],
  },
  kitchen: {
    wall: ["window", "pendant"],
    floor: ({ x, y, w }) => [
      item("table", x - 2, y - 1, true),
      item("stove", 1, 1, true),
      item("counter", 3, 1),
      item("counter", w - 3, 1),
      item("bench", x - 2, y + 1),
    ],
  },
  lab: {
    wall: ["shelves", "window"],
    floor: ({ x, y, w }) => [
      item("flasks", x - 2, y, true),
      item("scope", w - 4, 1, true),
      item("terminal", 1, 1),
      item("lamp", 3, 1, true),
    ],
  },
  armoury: {
    wall: ["pendant", "pendant"],
    floor: ({ w, h }) => [
      item("armour", 2, 2),
      item("armour", w - 3, 2),
      item("standard", 1, 1),
      item("standard", w - 2, 1),
      item("trunk", 1, h - 3),
    ],
  },
  corridor: { wall: ["pendant"], floor: ({ w }) => [item("fern", 1, 0), item("clock", w - 2, 0, true)] },
  observatory: {
    floor: ({ x, y, w }) => [item("orrery", x - 1, y - 1, true), item("scope", w - 4, 1, true), item("bookcase", 1, 1)],
  },
  studio: {
    wall: ["window", "window"],
    floor: ({ x, y, h }) => [item("easel", x - 1, y, true), item("desk", 1, h - 3), item("chair", x - 1, y + 1)],
  },
  lounge: {
    wall: ["hearth", "garland"],
    floor: ({ x, y, w }) => [
      item("sofa", x - 2, y - 1),
      item("tea", x - 1, y + 1, true),
      item("gramophone", w - 3, 2),
      item("cat", x + 2, y),
    ],
  },
  glasshouse: {
    wall: ["ivy", "basin", "ivy"],
    floor: ({ x, y, w, h }) => [
      item("roses", 1, h - 2, true),
      item("roses", w - 3, h - 2, true),
      item("citrus", w - 3, 1),
      item("bench", x - 1, y),
      item("fern", 1, 2),
    ],
  },
};

export function hang(kind: RoomKind, width: number): Mount[] {
  const fixtures = patterns[kind].wall ?? [];
  const space = width - fixtures.reduce((sum, key) => sum + RAIL[key].w, 0);
  if (space < 0) return [];
  let used = 0;
  return fixtures.map((key, i) => {
    const x = used + Math.floor(((i + 1) * space) / (fixtures.length + 1));
    used += RAIL[key].w;
    return { kind: key, x };
  });
}

/** A small footprint or moved opening leaves out pieces which no longer fit.
 * The preview is the very same arrangement that is saved. */
export function furnish(plan: Building, at: number): Room {
  const room = plan.rooms[at];
  if (!room) throw Error("Missing room");
  const { w, h } = room.plot;
  const items: Fitting[] = [];
  const dressed = { ...room, mounts: hang(room.kind, w), items };
  const paths = joints(plan);
  const pieces = patterns[room.kind].floor?.({ w, h, x: Math.floor(w / 2), y: Math.floor(h / 2) }) ?? [];
  for (const piece of pieces) {
    const size = footprint(piece);
    if (!fits({ ...piece, ...size }, { x: 0, y: 0, w, h })) continue;
    const flat = !!FITTINGS[piece.kind].flat;
    let taken = false;
    for (let i = 0; i < size.w; i++)
      for (let j = 0; j < size.h; j++) {
        const tile = { x: piece.x + i, y: piece.y + j };
        if (occupant(dressed, tile, flat) >= 0 || obstruction(dressed, tile)) taken = true;
      }
    if (taken) continue;
    items.push(room.seal === "hidden" ? { ...piece, on: false } : piece);
    if (!flat && !freeFloor(plan, at, dressed, paths)) items.pop();
  }
  return dressed;
}

/** Older companies kept the parent and one of three door names. Spread
 * their ten possible rooms around the hall without moving or losing an item.
 * An inside branch which used to point back at the hall turns south. */
export function survey(original: readonly OriginalRoom[]): Building {
  return unfold(original, false);
}

/** The old rules guaranteed a way to the middle of the last row, not
 * necessarily to a side wall. In that case add a landing and a clear aisle
 * along that row. A wing turning south also needs a strip down its east wall. */
function unfold(original: readonly OriginalRoom[], aisle: boolean): Building {
  const rooms: Room[] = [];
  for (const r of original) {
    const base = rooms[r.parent];
    const turn = !!base && ((base.door === "west" && r.door === "east") || (base.door === "east" && r.door === "west"));
    const w = SHELLS[r.kind].w + (aisle && turn ? 1 : 0),
      h = SHELLS[r.kind].h + (aisle ? 2 : 0);
    if (!base) {
      rooms.push({
        ...suite(r.kind, -1, "south", { x: 0, y: 0, w, h, level: 0 }, { x: Math.floor(w / 2), y: h, span: 1 }),
        ...r,
        mounts: hang(r.kind, w),
      });
      continue;
    }
    const door = turn ? "south" : r.door;
    const p = { ...beside(base.plot, door, { w, h }) };
    const east = base.plot.x + base.plot.w,
      south = base.plot.y + base.plot.h;
    if (turn) p.x = east - w;
    if (door === "east" || door === "west") p.y = south - h;
    const entry = aisle
      ? entryAt(base.plot, p, door, 1, { x: turn ? east - 1 : Math.floor(base.plot.w / 2), y: south - 2 })
      : entryAt(base.plot, p, door);
    const child = { ...suite(r.kind, r.parent, door, p, entry), ...r, door, mounts: hang(r.kind, w) };
    rooms.push(child);
    if (!aisle && checkPlan({ rooms })) {
      // Find the widest clear threshold along a previously furnished wall.
      outer: for (const span of [3, 2, 1])
        for (let n = 0; n < Math.max(w, h); n++) {
          const point = { x: p.x + n, y: p.y + n };
          rooms[rooms.length - 1] = { ...child, entry: entryAt(base.plot, p, door, span, point) };
          if (!checkPlan({ rooms })) break outer;
        }
      if (checkPlan({ rooms })) return unfold(original, true);
    }
  }
  return { rooms };
}
