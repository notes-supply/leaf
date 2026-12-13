import { describe, expect, it } from "bun:test";

import {
  arrange,
  type Change,
  type Fitting,
  FITTINGS,
  footprint,
  headquarters as newHQ,
  type Room,
  SHELLS,
  threshold,
} from "@sequoia-leaf/core/interiors.ts";
import { unsound } from "@sequoia-leaf/factory";

import { doorAt } from "./doors.ts";
import { building } from "./server.ts";
import { drop, footing, hit } from "./targets.ts";

const hall = (): Room => {
  const room = newHQ().rooms[0];
  if (!room) throw Error("No hall");
  return room;
};
const lamp: Fitting = { kind: "lamp", x: 4, y: 3, turned: false, on: true };

describe("A walk through headquarters", () => {
  it("finds all three doors in the wall and the stair out, even when the room next door is shut", () => {
    const plan = newHQ();
    for (const door of ["west", "north", "east", "out"] as const) {
      const p = threshold("hall", door);
      expect(doorAt(plan, 0, p)).toBe(door);
      expect(doorAt(plan, 0, { ...p, y: p.y + (door === "out" ? 1 : -2) })).toBe(door);
    }
    expect(doorAt(plan, 1, { x: 8, y: -1 })).toBeUndefined();
    expect(doorAt(plan, 0, { x: 2, y: 1 })).toBeUndefined();
  });

  it("offers a lamp by its shade or its stand, and lets a person walk on the rug under it once it moves", () => {
    const rug: Fitting = { ...lamp, kind: "rug", on: false };
    const room = { ...hall(), items: [rug, lamp] };
    expect(hit(room, { x: 4, y: 2 }, { x: 72, y: 45 })).toBe(1);
    expect(hit(room, lamp, { x: 72, y: 57 })).toBe(1);
    expect(unsound(footing(room, 1), 72, 57)).not.toBeNull();
    const move = drop(0, { kind: "lamp", index: 1, turned: false }, { x: 10, y: 2 });
    const next = arrange({ rooms: [room] }, move);
    const changed = typeof next !== "string" ? next.rooms[0] : null;
    if (!changed) throw Error("Lamp didn't move");
    expect(changed.items[1]?.on).toBeTrue();
    expect(unsound(footing(changed, 2), 72, 57)).toBeNull();
    expect(hit(changed, lamp, { x: 72, y: 57 })).toBe(0);
  });

  it("lets a repair open exactly the tiles it clears to both footsteps and new furniture", () => {
    const plan = newHQ();
    const old = plan.rooms[2];
    const change: Change = { action: "repair", room: 2, fault: "roots" };
    const fixed = arrange(plan, change);
    const room = typeof fixed === "string" ? undefined : fixed.rooms[2];
    if (!old || !room) throw Error("No glasshouse");
    const before = footing(old, 4),
      after = footing(room, 5);
    const { w, h } = SHELLS[room.kind];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const u = x * 16 + 8,
          v = y * 16 + 10;
        expect(before.at(u, v) !== after.at(u, v)).toBe(x >= 7 && x <= 8 && y >= 6 && y <= 7);
      }
    const add = drop(2, { kind: "lamp", turned: false, index: -1 }, { x: 8, y: 7 });
    expect(arrange(plan, add)).toBe("occupied");
    expect(typeof arrange({ ...plan, rooms: [...plan.rooms.slice(0, 2), room] }, add)).toBe("object");
  });

  it("keeps turning and placing consistent with the walks around the furniture", () => {
    const empty = { ...hall(), items: [] };
    for (const p of hall().items) {
      const add = drop(0, { kind: p.kind, turned: true, index: -1 }, { x: 2, y: 3 });
      const placed = arrange({ rooms: [empty] }, add);
      const room = typeof placed !== "string" ? placed.rooms[0] : null;
      const item = room?.items[0];
      if (!room || !item) throw Error("No piece");
      const size = footprint(item),
        solid = footing(room, 1);
      expect(size.h).toBe(FITTINGS[p.kind].w);
      expect(solid.at((2 + size.w) * 16 + 8, (3 + size.h) * 16 - 7)).toBeNull();
      expect(!!solid.at((2 + size.w) * 16 - 8, (3 + size.h) * 16 - 7)).toBe(!FITTINGS[item.kind].flat);
    }
  });

  it("will not enter a room whose back door leads to itself", () => {
    const data = { id: 1, rev: 3, founder: "founder", roster: [], building: newHQ() };
    expect(building(data)).toBeTrue();
    expect(building({ ...data, building: { rooms: [hall(), { ...hall(), parent: 1 }] } })).toBeFalse();
    expect(
      building({ ...data, building: { rooms: [{ ...hall(), items: [{ ...lamp, kind: "crane" }] }] } }),
    ).toBeFalse();
  });
});
