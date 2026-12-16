import { describe, expect, it } from "bun:test";

import { exampleOffice } from "../review/office.ts";
import {
  arrange,
  type Building,
  canStand,
  type Change,
  checkPlan,
  type Decor,
  entryAt,
  furnish,
  headquarters,
  item,
  landing,
  obstruction,
  occupant,
  REPAIRS,
  SHELLS,
  suite,
  survey,
  through,
  townHall,
  WINGS,
} from "./interiors.ts";

function edit(plan: Building, change: Change) {
  const after = arrange(plan, change);
  if (typeof after === "string") throw new Error(after);
  return after;
}
function place(kind: Decor, x: number, y: number, room = 0, turned = false): Change {
  return { action: "place", kind, x, y, turned, room };
}
const first = exampleOffice();

const one = (parent: number, door: "west" | "east" | "north") => ({
  parent,
  door,
  kind: "studio" as const,
  shut: false,
  items: [],
  damage: [],
});

it("keeps the aisle from the town hall steps to the sign clear", () => {
  const hall = townHall();
  const plan = { rooms: [hall] };
  expect(checkPlan(plan)).toBeNull();
  for (let y = 0; y < hall.plot.h; y++) expect(canStand(plan, { room: 0, x: hall.entry.x, y })).toBeTrue();
});

describe("The office on a player's plot", () => {
  const office = headquarters();
  it("starts with one wall fixture and a movable desk, with no prescribed wings", () => {
    expect(office.rooms).toHaveLength(1);
    expect(office.rooms[0]?.items.map((f) => f.kind)).toEqual(["terminal"]);
    expect(office.rooms[0]?.mounts).toEqual([{ kind: "window", x: 7 }]);
    expect(checkPlan(office)).toBeNull();
    expect(typeof arrange(office, { action: "move", room: 0, index: 0, x: 2, y: 1, turned: true }, 0)).toBe("object");
  });
  it("packs a room and brings back all its work on a different wall before free building", () => {
    const study = { action: "build", room: 0, door: "east", kind: "study", furnished: true } as const;
    const working = edit(edit(office, study), {
      action: "finish",
      room: 1,
      name: "My study",
      wall: "paper",
      floor: "birch",
      mosaic: [["slate"]],
      mounts: [{ kind: "window", x: 1 }],
    });
    const packed = edit(working, { action: "store", room: 1 });
    expect(packed.rooms).toEqual(office.rooms);
    const restore = { ...study, source: { from: "stored", index: 0 }, door: "west", furnished: false } as const;
    const moved = arrange(packed, restore, 3);
    if (typeof moved === "string") throw Error(moved);
    expect(moved.rooms[1]).toMatchObject({
      items: working.rooms[1]?.items,
      mounts: working.rooms[1]?.mounts,
      mosaic: working.rooms[1]?.mosaic,
      name: "My study",
      door: "west",
    });
    expect(moved.stored).toEqual([]);
    expect(arrange(moved, restore, 3)).toBe("no_room");
    expect(arrange(working, { action: "store", room: 0 })).toBe("exit");
    expect(arrange(first, { action: "store", room: 4 })).toBe("attached");
    expect(arrange(first, { action: "store", room: 1 })).toBe("shut");
    const packedGlass = edit(first, { action: "store", room: 2 });
    expect(checkPlan(packedGlass)).toBeNull();
    expect(arrange(packedGlass, restore, 3)).toBe("plan_tier");
    expect(edit(packedGlass, { ...restore, door: "east" }).rooms.at(-1)?.damage).toEqual(first.rooms[2]?.damage);
  });
  it("opens plans and tools gradually without restricting what a finished room can hold", () => {
    const study = { action: "build", kind: "study", door: "east", room: 0, furnished: true } as const;
    expect(arrange(office, study, 2)).toBe("plan_tier");
    expect(typeof arrange(office, study, 3)).toBe("object");
    expect(arrange(office, { ...study, kind: "quarters" }, 4)).toBe("plan_tier");
    expect(typeof arrange(office, { ...study, kind: "quarters" }, 5)).toBe("object");
    const loft = {
      ...study,
      door: "up",
      plot: { x: 1, y: 0, w: 10, h: 8, level: 1 },
      entry: { x: 2, y: 2, span: 2 },
    } as const;
    expect(arrange(office, loft, 6)).toBe("floor_tier");
    expect(typeof arrange(office, loft, 7)).toBe("object");
    const free = { ...loft, plot: { ...loft.plot, h: 12 } };
    expect(arrange(office, free, 8)).toBe("shape_tier");
    expect(arrange(office, { ...loft, source: { from: "copy", index: 0 } }, 8)).toBe("shape_tier");
    expect(typeof arrange(office, free, 9)).toBe("object");
    expect(typeof arrange(office, place("flasks", 0, 3), 0)).toBe("object");
  });
  it("can uncover a ruined room or a secret without doing either to a new extension", () => {
    const wing = { action: "build", kind: "glasshouse", door: "east", room: 0, furnished: true } as const;
    const old = { ...wing, source: { from: "old" } } as const;
    expect(arrange(office, old, 4)).toBe("plan_tier");
    const fresh = edit(office, wing);
    expect(fresh.rooms[1]?.damage).toEqual([]);
    expect(landing(fresh, 1)).toBe(1);
    const blocked = edit(office, old);
    expect(landing(blocked, 1)).toBe(0);
    expect(arrange(blocked, { action: "door", shut: false, room: 1 })).toBe("sealed");
    const ruined = edit(blocked, { action: "discover", room: 1 });
    const glass = ruined.rooms[1];
    if (!glass) throw Error("missing room");
    expect(glass.damage).toHaveLength(3);
    for (const tile of Object.values(REPAIRS)) expect(occupant(glass, tile)).toBe(-1);
    const fixed = glass.damage.reduce((p, fault) => edit(p, { action: "repair", room: 1, fault }), ruined);
    expect(checkPlan(fixed)).toBeNull();
    expect(fixed.rooms[1]?.damage).toEqual([]);
    const secret = edit(office, { ...old, kind: "observatory" });
    const behind = edit(secret, { action: "discover", room: 1 });
    expect(behind.rooms[1]?.seal).toBe("boarded");
    const open = edit(behind, { action: "discover", room: 1 });
    expect(open.rooms[1]?.items.find((i) => i.kind === "orrery")?.on).toBeFalse();
    expect(landing(open, 1)).toBe(1);
    expect(arrange(office, { ...old, kind: "kitchen" })).toBe("no_room");
  });
  it("can finish a room one tile at a time and move its actual light sources", () => {
    const look = {
      action: "finish",
      room: 0,
      floor: "birch",
      wall: "brick",
      mounts: [{ kind: "pendant", x: 12 }],
      mosaic: [[], [null, "slate", null], []],
    } as const;
    const painted = edit(office, look);
    expect(painted.rooms[0]?.mosaic).toEqual([[], [null, "slate"]]);
    const bare = edit(painted, { ...look, mounts: [], mosaic: [] });
    expect(bare.rooms[0]?.mounts).toBeUndefined();
    expect(bare.rooms[0]?.mosaic).toBeUndefined();
    expect(arrange(office, { ...look, mounts: [{ kind: "window", x: 15 }] })).toBe("wall_space");
    expect(arrange(office, { ...look, mounts: [...look.mounts, { kind: "hearth", x: 11 }] })).toBe("wall_space");
    expect(arrange(office, { ...look, mosaic: [Array(19).fill("slate")] })).toBe("mosaic_edge");
    const shrink = {
      action: "reshape",
      room: 0,
      door: "south",
      plot: { x: 0, y: 0, w: 12, h: 10, level: 0 },
      entry: { x: 6, y: 10, span: 1 },
    } as const;
    expect(arrange(painted, shrink)).toBe("wall_space");
    const copy = edit(painted, {
      action: "build",
      room: 0,
      door: "east",
      kind: "empty",
      source: { from: "copy", index: 0 },
    });
    expect(copy.rooms[1]?.mosaic).toEqual(painted.rooms[0]?.mosaic);
    expect(copy.rooms[1]?.mounts).toEqual(painted.rooms[0]?.mounts);
  });
});

describe("A building and its rooms", () => {
  it("can close a whole wing without losing its rooms or trapping a colleague there", () => {
    const study = through(first, 0, "west");
    const build = { action: "build", room: study, door: "west", kind: "studio" } as const;
    expect(arrange(first, build)).toBe("shut");
    const open = edit(first, { action: "door", room: study, shut: false });
    const bigger = edit(open, build);
    const loft = through(bigger, study, "west");
    expect(arrange(bigger, build)).toBe("built");
    expect(typeof arrange(bigger, { action: "build", room: loft, door: "west", kind: "lab" })).toBe("object");
    const done = edit(bigger, place("easel", 4, 5, loft));
    const closed = edit(done, { action: "door", room: study, shut: true });
    expect(landing(closed, loft)).toBe(0);
    expect(arrange(closed, { action: "remove", room: loft, index: 0 })).toBe("shut");
    expect(arrange(closed, { action: "door", room: loft, shut: false })).toBe("shut");
    expect(edit(closed, { action: "door", room: study, shut: false })).toEqual(done);
    expect(arrange(closed, { action: "door", room: 0, shut: true })).toBe("no_door");
    expect(first.rooms[study]?.shut).toBe(true);
  });

  it("lets a team clear one broken section, then furnish that floor", () => {
    const room = through(first, 0, "east");
    const { x, y } = REPAIRS.glass;
    const fitting = place("citrus", x, y, room);
    expect(arrange(first, fitting)).toBe("occupied");
    const fix = { action: "repair", room, fault: "glass" } as const;
    const repaired = edit(first, fix);
    expect(arrange(repaired, fix)).toBe("repaired");
    const planted = edit(repaired, fitting);
    expect(planted.rooms[room]?.damage).toEqual(["roots", "pump"]);
    const plantedRoom = planted.rooms[room];
    if (!plantedRoom) throw new Error("Missing glasshouse");
    expect(obstruction(plantedRoom, REPAIRS.roots)).toBe("roots");
    expect(occupant(plantedRoom, { x, y })).toBeGreaterThanOrEqual(0);
  });

  it("starts with furniture that can be put back exactly as it stands", () => {
    const open = edit(first, { action: "door", room: 1, shut: false });
    const plan = edit(edit(open, { action: "discover", room: 3 }), { action: "discover", room: 3 });
    for (const [room, r] of plan.rooms.entries()) {
      for (const [index, piece] of r.items.entries()) {
        const { x, y, turned } = piece;
        expect(arrange(plan, { action: "move", room, index, x, y, turned })).toEqual(plan);
      }
    }
  });

  it("fits turned pieces under the windows and furniture on rugs, but keeps solid pieces apart", () => {
    const room = first.rooms.length;
    const empty = edit(first, { action: "build", room: 0, door: "north", kind: "lounge" });
    const rug = edit(empty, place("rug", 3, 2, room));
    const sofa = edit(rug, place("sofa", 4, 2, room, true));
    expect(arrange(sofa, place("runner", 5, 3, room))).toBe("occupied");
    expect(arrange(sofa, place("chair", 4, 4, room))).toBe("occupied");
    expect(arrange(sofa, place("sofa", 1, 9, room, true))).toBe("outside");
    expect(edit(sofa, { action: "remove", room, index: 1 })).toEqual(rug);
    expect(arrange(sofa, { action: "use", room, index: 1 })).toBe("fixed");
    const lamp = edit(sofa, place("lamp", 5, 3, room));
    const lit = edit(lamp, { action: "use", room, index: 2 });
    const moved = edit(lit, { action: "move", room, index: 2, x: 14, y: 6, turned: false });
    expect(moved.rooms[room]?.items[2]?.on).toBe(true);
    expect(lamp.rooms[room]?.items[2]?.on).toBe(false);
  });

  it("leaves a path to the exit, each future door and a half-mended pump", () => {
    const withShelf = edit(first, place("bookcase", 7, 11));
    const back = edit(withShelf, place("chair", 10, 11));
    expect(arrange(back, place("chair", 9, 10))).toBe("blocked");
    expect(arrange(first, place("lamp", 17, 5))).toBe("blocked");
    expect(arrange(first, place("chair", 0, 3))).toBe("blocked");
    expect(arrange(first, place("chair", 12, 0))).toBe("blocked");
    const row = edit(first, place("bookcase", 10, 3, 2));
    const top = edit(row, place("bookcase", 12, 3, 2));
    const left = edit(top, place("bookcase", 10, 4, 2, true));
    const right = edit(left, place("bookcase", 13, 4, 2, true));
    expect(arrange(right, place("bookcase", 11, 6, 2))).toBe("blocked");
  });
});

describe("A shared floor plan", () => {
  const base: Building = {
    rooms: [suite("hall", -1, "south", { x: 0, y: 0, w: 12, h: 10, level: 0 }, { x: 6, y: 10, span: 1 })],
  };
  const east: Change = {
    action: "build",
    kind: "kitchen",
    door: "east",
    room: 0,
    plot: { x: 13, y: 0, w: 10, h: 10, level: 0 },
    entry: { x: 12, y: 4, span: 4 },
  };
  const passage: Change = {
    action: "build",
    kind: "corridor",
    room: 0,
    door: "north",
    plot: { x: 0, y: -7, w: 23, h: 3, level: 0 },
    entry: { x: 2, y: -4, span: 3 },
  };
  it("cuts a second path between two wings and can brick it up again", () => {
    const loop = edit(edit(base, east), passage);
    const path: Change = { action: "connect", room: 1, to: 2, entry: { x: 16, y: -4, span: 4 } };
    const opened = edit(loop, path);
    expect(opened.links).toHaveLength(1);
    expect(arrange(opened, place("chair", 3, 0, 1))).toBe("blocked");
    expect(arrange(opened, place("chair", 19, 2, 2))).toBe("blocked");
    expect(arrange(loop, { ...path, entry: { x: 21, y: -4, span: 4 } })).toBe("no_door");
    expect(arrange(loop, { ...path, to: 0 })).toBe("no_door");
    const shut = edit(opened, { action: "door", room: 1, shut: true });
    expect(canStand(shut, { room: 1, x: 4, y: 3 })).toBeFalse();
    expect(arrange(shut, { ...path })).toBe("shut");
    const closed = edit(opened, { action: "wall", room: 2, to: 1 });
    expect(closed.links).toEqual([]);
    expect(typeof arrange(closed, place("chair", 19, 2, 2))).toBe("object");
  });
  it("allows open sides to meet around a corner while keeping the hall exit clear", () => {
    if (east.action !== "build" || passage.action !== "build") throw Error("Missing walls");
    const open = edit(edit(base, { ...east, entry: { x: 12, y: 0, span: 10 } }), {
      ...passage,
      entry: { x: 0, y: -4, span: 12 },
    });
    const loop = edit(open, { action: "connect", room: 1, to: 2, entry: { x: 13, y: -4, span: 10 } });
    expect(checkPlan(loop)).toBeNull();
    expect(
      arrange(loop, {
        action: "build",
        kind: "empty",
        room: 0,
        door: "south",
        plot: { x: 0, y: 14, w: 12, h: 4, level: 0 },
        entry: { x: 0, y: 10, span: 12 },
      }),
    ).toBe("exit");
  });
  it("supports two rooms on one wall and an independent staircase, protecting both landings", () => {
    const a = edit(base, {
      action: "build",
      room: 0,
      kind: "empty",
      door: "north",
      plot: { x: 0, y: -10, w: 5, h: 6, level: 0 },
    });
    const b = edit(a, {
      action: "build",
      room: 0,
      kind: "empty",
      door: "north",
      plot: { x: 6, y: -11, w: 6, h: 7, level: 0 },
    });
    const c = edit(b, {
      action: "build",
      room: 0,
      kind: "quarters",
      door: "up",
      plot: { x: -2, y: 0, w: 15, h: 10, level: 1 },
      entry: { x: 6, y: 4, span: 2 },
      furnished: true,
    });
    expect(checkPlan(c)).toBeNull();
    expect(arrange(c, place("chair", 6, 4))).toBe("blocked");
    expect(arrange(c, place("chair", 9, 5, 3))).toBe("blocked");
    expect(arrange(c, { ...east, plot: { x: 13, y: 0, w: 10, h: 10, level: 1 } })).toBe("no_door");
  });
  it("lets a builder slide or widen a threshold without erasing someone’s furniture", () => {
    const kitchen = edit(edit(base, east), place("table", 2, 3, 1));
    const r = kitchen.rooms[1];
    if (!r) throw Error("Missing kitchen");
    const resize: Change = {
      action: "reshape",
      room: 1,
      plot: { ...r.plot, w: 16 },
      door: "east",
      entry: { x: 12, y: 1, span: 7 },
    };
    const bigger = edit(kitchen, resize);
    expect(bigger.rooms[1]?.items).toEqual(r.items);
    expect(arrange(bigger, { ...resize, plot: { ...r.plot, w: 3 } })).toBe("outside");
    expect(arrange(bigger, { ...resize, plot: { ...r.plot, w: 99 } })).toBe("size");
    expect(arrange(bigger, { ...east, entry: { x: 12, y: 8, span: 2 } })).toBe("overlap");
    expect(arrange(bigger, { ...resize, entry: { x: 12, y: 1, span: 0 } })).toBe("no_door");
    const hidden = edit(bigger, { action: "conceal", room: 1 });
    expect(arrange(hidden, { action: "door", room: 1, shut: false })).toBe("sealed");
    expect(landing(hidden, 1)).toBe(0);
    const revealed = edit(hidden, { action: "discover", room: 1 });
    expect(revealed.rooms[1]?.seal).toBe("boarded");
    expect(edit(revealed, { action: "discover", room: 1 })).toEqual(bigger);
  });
  it("fits each furnished pattern between occupied walls at its smallest, typical and largest size", () => {
    for (const kind of WINGS)
      for (const { w, h } of [{ w: 3, h: 3 }, SHELLS[kind], { w: 26, h: 26 }]) {
        const hall = base.rooms[0];
        if (!hall) throw Error("Missing hall");
        const plot = { x: 13, y: 0, w, h, level: 0 };
        const next = edit(base, {
          action: "build",
          kind,
          room: 0,
          door: "east",
          plot,
          entry: entryAt(hall.plot, plot, "east"),
          furnished: true,
        });
        const bare = edit(base, { action: "build", kind, room: 0, door: "east", plot });
        expect(next.rooms[1]).toEqual(furnish(bare, 1));
        expect(checkPlan(next)).toBeNull();
        for (const [index, piece] of next.rooms[1]?.items.entries() ?? []) {
          const { x, y, turned } = piece;
          expect(edit(next, { action: "move", room: 1, index, x, y, turned })).toEqual(next);
        }
      }
  });
  it("spreads the original ten-room tree into non-overlapping rooms and keeps the original decorations", () => {
    const old = [
      ...first.rooms
        .slice(0, 3)
        .map(({ kind, items, damage, parent, door, shut }) => ({ kind, items, damage, parent, door, shut })),
      one(0, "north"),
      one(1, "west"),
      one(1, "east"),
      one(2, "east"),
      one(2, "west"),
      one(3, "west"),
      one(3, "east"),
    ];
    const plan = survey(old);
    expect(checkPlan(plan)).toBeNull();
    expect(plan.rooms.map((r) => r.items)).toEqual(old.map((r) => r.items));
    expect(plan.rooms.map((r) => r.shut)).toEqual(old.map((r) => r.shut));
    expect(plan.rooms.map((r) => r.damage)).toEqual(old.map((r) => r.damage));
  });
  it("reuses another room's finishes and working furniture without linking later edits", () => {
    const source = edit(edit(base, east), {
      action: "finish",
      room: 1,
      floor: "slate",
      wall: "atlas",
      name: "West cabin",
    });
    const lit = edit(edit(source, place("lamp", 2, 3, 1)), { action: "use", room: 1, index: 0 });
    const build = {
      action: "build",
      kind: "kitchen",
      door: "north",
      room: 0,
      source: { from: "copy", index: 1 },
    } as const;
    const copied = edit(lit, build);
    expect(copied.rooms[2]?.plot.w).toBe(10);
    expect(copied.rooms[2]?.wall).toBe("atlas");
    expect(copied.rooms[2]?.name).toBe("West cabin");
    expect(copied.rooms[2]?.items[0]?.on).toBeTrue();
    const dim = edit(copied, { action: "use", room: 2, index: 0 });
    expect(dim.rooms[1]?.items[0]?.on).toBeTrue();
    expect(dim.rooms[2]?.items[0]?.on).toBeFalse();
    expect(edit(lit, { ...build, furnished: false }).rooms[2]?.items).toEqual([]);
    expect(arrange(first, { ...build, source: { from: "copy", index: 1 } })).toBe("shut");
    expect(arrange(first, { ...build, source: { from: "copy", index: 2 } })).toBe("damaged");
    expect(arrange(lit, { ...build, plot: { x: 4, y: -7, w: 3, h: 3, level: 0 } })).toBe("outside");
  });
  it("can open a legacy room even if every square at both sides is occupied", () => {
    const full = Array.from({ length: 12 }, (_, y) => [item("chair", 0, y), item("chair", 17, y)]).flat();
    const old = [
      { ...one(-1, "north"), kind: "hall" as const, items: full },
      { ...one(0, "west"), kind: "archive" as const },
      { ...one(0, "east"), kind: "glasshouse" as const, damage: ["glass" as const, "roots" as const, "pump" as const] },
      one(0, "north"),
      one(1, "west"),
      one(1, "east"),
      one(2, "east"),
      one(2, "west"),
      one(3, "west"),
      one(3, "east"),
    ];
    const plan = survey(old);
    expect(checkPlan(plan)).toBeNull();
    expect(plan.rooms.map((r) => r.items)).toEqual(old.map((r) => r.items));
    expect(plan.rooms.map((r) => r.damage)).toEqual(old.map((r) => r.damage));
  });
  it("keeps a custom name and a piece's state when a company remodels", () => {
    const named = edit(edit(base, east), {
      action: "finish",
      room: 1,
      floor: "slate",
      wall: "paper",
      name: "  Ada’s   Pantry ",
    });
    expect(named.rooms[1]?.name).toBe("Ada’s Pantry");
    expect(arrange(named, { action: "finish", room: 1, floor: "oak", wall: "tile", name: "Not\na room" })).toBe(
      "room_name",
    );
    const lamp = edit(edit(named, place("lantern", 1, 1)), { action: "use", room: 0, index: 0 });
    const move = { action: "move" as const, room: 0, index: 0, to: 1, x: 4, y: 3, turned: false };
    expect(arrange(lamp, { ...move, x: 10 })).toBe("outside");
    expect(lamp.rooms[0]?.items[0]?.on).toBeTrue();
    const moved = edit(lamp, move);
    expect(moved.rooms[0]?.items).toEqual([]);
    expect(moved.rooms[1]?.items[0]).toEqual(item("lantern", 4, 3, true));
    const bigger = edit(moved, {
      action: "reshape",
      room: 0,
      door: "south",
      entry: { x: 7, y: 10, span: 1 },
      plot: { x: 0, y: 0, w: 14, h: 10, level: 0 },
    });
    expect(bigger.rooms[1]?.plot.x).toBe(15);
    expect(bigger.rooms[1]?.name).toBe("Ada’s Pantry");
    expect(bigger.rooms[1]?.items).toEqual(moved.rooms[1]?.items);
  });
});
