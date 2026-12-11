import { describe, expect, test } from "bun:test";

import {
  allReached,
  boxOf,
  type Camp,
  canPlace,
  CGH,
  CGW,
  COSY,
  COURT,
  CROSS,
  ENTRY,
  freeSpot,
  KIND,
  MEADOW,
  newCamp,
  petsOf,
  STEPS,
  taken,
  TRAIL,
  trayList,
  turned,
  walkable,
  WHY_NOT,
  YARD,
} from "./camp.ts";
import { isThing, thingOf, THINGS, turnsOf } from "./things.ts";

const fresh = (): Camp => newCamp();
const at = (camp: Camp, id: string) => camp.placed.find((p) => p.id === id);
const add = (camp: Camp, id: string, x: number, y: number): number => {
  const n = camp.placed.length + 100;
  camp.placed.push({ n, id, x, y, t: 0, s: 0 });
  return n;
};

describe("setting things down", () => {
  test("a placing refused for blocking the way says what the way must stay open to, by name", () => {
    expect(WHY_NOT.shut).toBe("That would block the way to the cabin, mailbox or signpost.");
    for (const t of THINGS.filter((x) => x.rooted)) expect(WHY_NOT.shut).toContain(t.name.toLowerCase());
  });

  test("nothing goes on top of another thing, in the trees, or on the trail", () => {
    const camp = fresh();
    const fire = at(camp, "fire-ring");
    if (!fire) throw new Error("no fire");
    expect(canPlace(camp.placed, "stump", fire.x, fire.y, 0)).toBe("taken");
    expect(canPlace(camp.placed, "stump", 1, 1, 0)).toBe("off");
    expect(canPlace(camp.placed, "stump", 45, 26, 0)).toBe("trail");
    // A rug may lie under a seat, but not under another rug.
    expect(canPlace(camp.placed, "rug-moss", fire.x + 5, fire.y, 0)).toBe("ok");
  });

  test("nothing may shut the cabin, the mailbox or the signpost in", () => {
    const camp = fresh();
    const box = at(camp, "mailbox");
    const cabin = at(camp, "cabin");
    if (!box || !cabin) throw new Error("no mailbox");
    add(camp, "stump", box.x - 1, box.y);
    add(camp, "stump", box.x + 1, box.y);
    add(camp, "stump", box.x, box.y - 1);
    expect(allReached(camp.placed)).toBe(true);
    expect(canPlace(camp.placed, "stump", box.x, box.y + 1, 0)).toBe("shut");
    // The cabin wants the square before its door.
    expect(canPlace(camp.placed, "stump", cabin.x + 6, cabin.y + 3, 0)).toBe("shut");
  });

  test("an arch and a string of lights stop a walker only at their ends", () => {
    const on = taken([{ id: "arch", x: 20, y: 30, t: 0 }]);
    expect([20, 21, 22].map((x) => on.solid[30 * CGW + x])).toEqual([1, 0, 1]);
    expect([20, 21, 22].map((x) => on.stand[30 * CGW + x])).toEqual([0, 0, 0]);
    expect(taken([]).solid.length).toBe(CGW * CGH);
  });

  test("turning lays a fence the other way about its middle, and leaves a mailbox alone", () => {
    const camp = fresh();
    const n = add(camp, "picket", 30, 31);
    const fence = turned(camp.placed, n);
    const thing = thingOf("picket");
    expect(fence?.t).toBe(1);
    expect(fence && thing && boxOf({ id: "picket", ...fence }, thing)).toEqual({ x0: 30, y0: 30, x1: 30, y1: 31 });
    expect(turned(camp.placed, at(camp, "mailbox")?.n ?? -1)).toBeNull();
    expect(turned(camp.placed, 999)).toBeNull();
  });

  test("every thing in the catalogue can stand somewhere in an empty yard, every way round", () => {
    for (const t of THINGS)
      for (let turn = 0; turn < turnsOf(t); turn++) expect(freeSpot([], t.id, { x: 24, y: 24 }, turn)).not.toBeNull();
    expect(isThing("cabin")).toBe(true);
  });

  test("the tray is listed in the catalogue's order", () => {
    expect(trayList({ tray: { stump: 1, "log-seat": 2 } })).toEqual([
      { id: "log-seat", n: 2 },
      { id: "stump", n: 1 },
    ]);
  });
});

describe("the camp as it grew", () => {
  // The camp before it grew: fifty-two squares by forty, one yard, and the trail in at its east side.
  const WAS = { w: 52, h: 40, yard: { x0: 4, y0: 13, x1: 47, y1: 36 }, trail: { x0: 43, y0: 25, x1: 51, y1: 28 } };
  const inBox = (b: typeof WAS.yard, x: number, y: number): boolean => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;

  test("the yard a camp began as is where it was: a thing may stand on each square it could, and on none it could not", () => {
    expect(YARD).toEqual(WAS.yard);
    for (let y = 0; y < WAS.h; y++)
      for (let x = 0; x < WAS.w; x++) {
        if (!inBox(WAS.yard, x, y)) continue;
        expect([x, y, canPlace([], "stump", x, y, 0)]).toEqual([x, y, inBox(WAS.trail, x, y) ? "trail" : "ok"]);
      }
  });

  test("a yard fenced along every edge it had is still walked into from the gate, by the way in it always had", () => {
    const camp = fresh();
    const fence = (x: number, y: number): void => {
      if (canPlace(camp.placed, "stump", x, y, 0) === "ok") add(camp, "stump", x, y);
    };
    for (let x = YARD.x0; x <= YARD.x1; x++) fence(x, YARD.y1);
    for (let y = YARD.y0; y <= YARD.y1; y++) fence(YARD.x1, y);
    expect(camp.placed.length).toBeGreaterThan(60);
    expect(allReached(camp.placed)).toBe(true);
    // The old way in: the squares between it and the gate can be walked and never built on.
    for (let x = WAS.trail.x0; x <= ENTRY.x; x++) {
      expect(walkable(x, ENTRY.y)).toBe(true);
      expect(canPlace([], "stump", x, ENTRY.y, 0)).not.toBe("ok");
    }
  });

  test("the court and the meadow can be built on, but for the trail, the path across the court and the steps", () => {
    expect(canPlace([], "stump", COURT.x0, COURT.y0, 0)).toBe("ok");
    expect(canPlace([], "stump", MEADOW.x1, MEADOW.y1, 0)).toBe("ok");
    expect(canPlace([], "stump", TRAIL.x1 - 6, TRAIL.y0, 0)).toBe("trail");
    expect(canPlace([], "stump", CROSS.x0, CROSS.y0, 0)).toBe("trail");
    for (const s of STEPS) {
      expect(walkable(s.x0, s.y0)).toBe(true);
      expect(walkable(s.x0, s.y0 - 1) && walkable(s.x0, s.y1 + 1)).toBe(true);
      expect(canPlace([], "stump", s.x0, s.y0, 0)).toBe("off");
    }
    // The bank between the steps is nobody's ground.
    expect(walkable(30, MEADOW.y0 - 1)).toBe(false);
  });

  test("the meadow is walked to from the gate whatever stands in the yard: down the court's own steps", () => {
    const camp = fresh();
    for (let x = YARD.x0; x <= YARD.x1; x++)
      if (canPlace(camp.placed, "stump", x, YARD.y1, 0) === "ok") add(camp, "stump", x, YARD.y1);
    const sign = at(camp, "signpost");
    if (!sign) throw new Error("no signpost");
    sign.x = 30;
    sign.y = MEADOW.y0 + 4;
    expect(allReached(camp.placed)).toBe(true);
  });

  test("every thing in the catalogue can stand in the court and on the meadow", () => {
    for (const t of THINGS.filter((x) => x.w <= COURT.x1 - CROSS.x1)) {
      expect(freeSpot([], t.id, { x: COURT.x1 - 1, y: COURT.y1 - 3 })).not.toBeNull();
      expect(freeSpot([], t.id, { x: 30, y: MEADOW.y0 + 8 })?.y).toBeGreaterThanOrEqual(MEADOW.y0);
    }
  });
});

describe("who lives in a camp", () => {
  test("the first pet is the one chosen, and nobody before", () => {
    const camp = fresh();
    expect(petsOf(camp)).toEqual([]);
    camp.first = "cat";
    expect(petsOf(camp)).toEqual(["cat"]);
  });

  test("a cosy camp brings a second, and greeting three of the town's callers a third", () => {
    const camp = fresh();
    camp.first = "fox";
    while (camp.placed.length < COSY) {
      const spot = freeSpot(camp.placed, "stump", { x: 30, y: 32 });
      if (!spot) throw new Error("no room");
      add(camp, "stump", spot.x, spot.y);
    }
    expect(petsOf(camp)).toEqual(["fox", "glorp"]);
    camp.greeted = KIND;
    expect(petsOf(camp)).toEqual(["fox", "glorp", "cat"]);
  });

  test("greeting brings the next in line even before the camp is cosy", () => {
    const camp = fresh();
    camp.first = "cat";
    camp.greeted = KIND;
    expect(petsOf(camp)).toEqual(["cat", "glorp"]);
  });
});
