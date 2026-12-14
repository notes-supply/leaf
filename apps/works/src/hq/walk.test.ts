import { describe, expect, it } from "bun:test";

import {
  arrange,
  type Building,
  canStand,
  type Change,
  type Fitting,
  FITTINGS,
  footprint,
  gap,
  type Room,
  SHELLS,
} from "@sequoia-leaf/core/interiors.ts";
import { exampleOffice as newHQ } from "@sequoia-leaf/core/review/office.ts";
import { unsound } from "@sequoia-leaf/factory";

import { findWay } from "../figure/way.ts";
import { stroke } from "./brush.ts";
import { canContinue, opening, sketch, snap } from "./layout.ts";
import { building } from "./server.ts";
import { afterEdit, stairRoute, storey } from "./storey.ts";
import { drop, footing, hit } from "./targets.ts";

const hall = (): Room => {
  const room = newHQ().rooms[0];
  if (!room) throw Error("No hall");
  return room;
};
const lamp: Fitting = { kind: "lamp", x: 4, y: 3, turned: false, on: true };

function applyEdit(plan: Building, edit: Change) {
  const next = arrange(plan, edit);
  if (typeof next === "string") throw Error(next);
  return next;
}

describe("A walk through headquarters", () => {
  it("keeps a visitor in their bedroom when an earlier room is packed away", () => {
    const plan = newHQ();
    const after = applyEdit(plan, { action: "store", room: 2 });
    expect(afterEdit(plan, after, 2)).toBe(0);
    expect(afterEdit(plan, after, 5)).toBe(4);
    expect(after.rooms[4]?.parent).toBe(3);
    expect(stairRoute(after, 4, 0)?.map((s) => s.to)).toEqual([0]);
  });
  it("walks through the cutaway without crossing a shut or solid wall", () => {
    const plan = newHQ();
    const floor = storey(plan, 0, 1);
    expect(floor.pathAt({ x: -1, y: 4 })?.b).toBe(1);
    expect(floor.solid.at(-8, 72)).toBe("wall");
    expect(floor.solid.at(18 * 16 + 8, 72)).toBeNull();
    expect(floor.cross({ x: 18, y: 4 }, 0)).toEqual({ x: 20, y: 4 });
    expect(floor.cross({ x: 18, y: 4 }, 2)).toEqual({ x: 16, y: 4 });
    expect(floor.cross({ x: -1, y: 4 }, 0)).toEqual({ x: -1, y: 4 });
    expect(floor.solid.at(18 * 16 + 8, 12)).toBe("wall");
    const opened = applyEdit(plan, { action: "door", room: 1, shut: false });
    const ground = storey(opened, 0, 2);
    expect(ground.solid.at(-8, 72)).toBeNull();
    expect(ground.solid.at(-8, 120)).toBe("wall");
    const path = findWay(ground.solid, { x: 152, y: 186 }, { x: -32, y: 80 });
    expect(path.whole).toBeTrue();
    for (const i of [0, 1]) {
      const spot = ground.location({ x: -1, y: 4 }, i);
      expect(spot.room).toBe(i);
      expect(canStand(opened, spot)).toBeTrue();
    }
  });
  it("takes the stairs only where an open route needs them", () => {
    const plan = newHQ();
    expect(stairRoute(plan, 0, 3)).toBeNull();
    expect(stairRoute(plan, 0, 2)).toEqual([]);
    const steps = stairRoute(plan, 2, 5);
    expect(steps?.map((s) => s.to)).toEqual([4]);
    expect(stairRoute(plan, 5, 0)?.map((s) => s.to)).toEqual([0]);
    const edge = steps?.[0]?.edge;
    if (!edge) throw Error("Missing staircase");
    const p = gap(edge);
    for (const level of [0, 1]) {
      const floor = storey(plan, level, 1);
      expect(floor.otherEnd(edge)).toBe(level === 0 ? 4 : 0);
      expect(floor.solid.at(p.x * 16 + 8, p.y * 16 + 10)).toBeNull();
    }
  });
  it("snaps a live kit to a wall and lets its opening and footprint move independently", () => {
    const plan = newHQ(),
      home = hall().plot;
    const start = sketch(plan, 0, "kitchen");
    expect(start.door).toBe("north");
    const moved = snap(home, start, { w: 13, h: 7 }, "north", { x: 10, y: 20 }, false);
    const widened = opening(home, moved, 5, { x: 7, y: 0 });
    expect(widened.entry.span).toBe(5);
    expect(widened.plot).toEqual(moved.plot);
    const room = applyEdit(plan, widened).rooms.at(-1);
    expect(room?.plot).toEqual({ x: 4, y: -11, w: 13, h: 7, level: 0 });
    expect(room?.items.some((p) => p.kind === "stove")).toBeTrue();
  });

  it("keeps a draft while a colleague works elsewhere and drops conflicting changes", () => {
    const plan = newHQ();
    const proposal = sketch(plan, 0, "lab");
    const decorating = { action: "finish", room: 0, wall: "atlas", floor: "slate", name: "Starry hall" } as const;
    const cat = hall().items.findIndex((i) => i.kind === "cat");
    const pet = { action: "use", room: 0, index: cat } as const;
    const purring = applyEdit(plan, pet);
    expect(canContinue(plan, purring, proposal)).toBeTrue();
    expect(canContinue(plan, purring, decorating)).toBeTrue();
    expect(canContinue(plan, purring, pet)).toBeFalse();
    const standing = applyEdit(purring, proposal);
    expect(standing.rooms[0]?.items[cat]?.on).toBeTrue();
    const finished = applyEdit(plan, decorating);
    expect(canContinue(plan, finished, decorating)).toBeFalse();
    expect(canContinue(plan, finished, proposal)).toBeTrue();
    const elsewhere = applyEdit(plan, { action: "finish", room: 2, wall: "sage", floor: "slate" });
    expect(canContinue(plan, elsewhere, decorating)).toBeTrue();
    const copy = sketch(plan, 4, "bedroom", { from: "copy", index: 5 });
    const shut = applyEdit(plan, { action: "door", room: 4, shut: true });
    expect(canContinue(plan, shut, copy)).toBeFalse();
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

describe("Painting a floor", () => {
  const plot = { x: -12, y: 4, w: 9, h: 5, level: 1 };
  it("fills in a fast drag and mirrors the same stroke across an odd room", () => {
    const line = stroke(plot, { x: -11, y: 5 }, false, true);
    line.to({ x: -8, y: 5 });
    expect(line.tiles.size).toBe(14);
    const patch = line.apply([], "terracotta");
    expect(patch[1]).toEqual([null, ...Array(7).fill("terracotta")]);
    expect(patch[1]).toEqual(patch[3]);
    expect(line.apply(patch, null)).toEqual([]);
  });
  it("previews only the final box and clips it at a negative room boundary", () => {
    const box = stroke(plot, { x: -11, y: 5 }, true, false);
    box.to({ x: 0, y: 12 });
    box.to({ x: -15, y: 3 });
    expect(box.apply([], "oak")).toEqual([
      ["oak", "oak"],
      ["oak", "oak"],
    ]);
  });
});
