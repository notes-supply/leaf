import { describe, expect, it } from "bun:test";

import {
  arrange,
  type Building,
  type Change,
  type Decor,
  doorsOf,
  headquarters,
  landing,
  obstruction,
  occupant,
  REPAIRS,
  through,
} from "./interiors.ts";

function edit(plan: Building, change: Change) {
  const after = arrange(plan, change);
  if (typeof after === "string") throw new Error(after);
  return after;
}
function place(kind: Decor, x: number, y: number, room = 0, turned = false): Change {
  return { action: "place", kind, x, y, turned, room };
}
const first = headquarters();

describe("A building and its rooms", () => {
  it("can close a whole wing without losing its rooms or trapping a colleague there", () => {
    const study = through(first, 0, "west");
    const build = { action: "build", room: study, door: "east", kind: "studio" } as const;
    expect(arrange(first, build)).toBe("shut");
    const open = edit(first, { action: "door", room: study, shut: false });
    const bigger = edit(open, build);
    const loft = through(bigger, study, "east");
    expect(arrange(bigger, build)).toBe("built");
    expect(doorsOf(bigger, loft)).toEqual([]);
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
    const plan = edit(first, { action: "door", room: 1, shut: false });
    for (const [room, r] of plan.rooms.entries()) {
      for (const [index, piece] of r.items.entries()) {
        const { x, y, turned } = piece;
        expect(arrange(plan, { action: "move", room, index, x, y, turned })).toEqual(plan);
      }
    }
  });

  it("fits turned pieces under the windows and furniture on rugs, but keeps solid pieces apart", () => {
    const room = 3;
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
    expect(arrange(first, place("lamp", 9, 0))).toBe("blocked");
    expect(arrange(first, place("chair", 2, 0))).toBe("blocked");
    const row = edit(first, place("bookcase", 10, 3, 2));
    const top = edit(row, place("bookcase", 12, 3, 2));
    const left = edit(top, place("bookcase", 10, 4, 2, true));
    const right = edit(left, place("bookcase", 13, 4, 2, true));
    expect(arrange(right, place("bookcase", 11, 6, 2))).toBe("blocked");
  });
});
