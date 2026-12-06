/**
 * Guild Town's gate on the capital's square (`square.ts`), on the test country: the capital's hall, its
 * door where the town's table puts it, open ground in front of it to arrive on and walk into it from,
 * and the hall itself solid.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { TOWN } from "@sequoia-leaf/land";

import { testCountry } from "../../test/country.ts";
import { runAt } from "../origin.ts";
import { CountrySolid } from "./solid.ts";
import { atTownGate, inDoorway, townGate } from "./square.ts";

const region = testCountry();
afterEach(() => runAt({ x: 0, y: 0 }));

describe("Guild Town's gate on the square", () => {
  test("is the capital's hall: its door at the hall's foot, the hall the town's table puts on its square", () => {
    const capital = region.layout.towns.find((t) => t.id === 0);
    const hall = TOWN.props.find((p) => p.is === "hall");
    if (capital === undefined || hall === undefined) throw new Error("no capital or no hall");
    const gate = townGate(region);
    expect(gate?.door).toEqual({ x: (capital.x + hall.x) * 16, y: (capital.y + hall.y) * 16 });
    expect(
      region.layout.props.some((p) => p.is === "hall" && p.x * 16 === gate?.door.x && p.y * 16 === gate.door.y),
    ).toBe(true);
  });

  test("you arrive on open ground in front of the door, the doorway is open, and the hall is solid", () => {
    const solid = new CountrySolid(region);
    const gate = townGate(region);
    if (gate === null) throw new Error("no gate");
    const { door, stand } = gate;
    expect(solid.at(stand.x, stand.y)).toBeNull();
    expect(stand.y).toBeGreaterThan(door.y);
    for (let x = door.x - 8; x <= door.x + 8; x++) expect(solid.at(x, door.y)).toBeNull();
    expect(solid.at(door.x, door.y - 1)).not.toBeNull();
  });

  test("the doorway is a tile wide and a step deep in front of the door; at the gate is two tiles round it", () => {
    const gate = townGate(region);
    if (gate === null) throw new Error("no gate");
    const { door, stand } = gate;
    expect(inDoorway(gate, door)).toBe(true);
    expect(inDoorway(gate, { x: door.x + 8, y: door.y + 5 })).toBe(true);
    expect(inDoorway(gate, { x: door.x + 9, y: door.y })).toBe(false);
    expect(inDoorway(gate, { x: door.x, y: door.y + 6 })).toBe(false);
    expect(inDoorway(gate, stand)).toBe(false);
    expect(atTownGate(gate, stand)).toBe(true);
    expect(atTownGate(gate, { x: door.x, y: door.y + 41 })).toBe(false);
  });

  test("in the page's places: where the running yard's corner lies moves them", () => {
    const was = townGate(region);
    runAt({ x: 1600, y: -320 });
    const now = townGate(region);
    if (was === null || now === null) throw new Error("no gate");
    expect(now.door).toEqual({ x: was.door.x - 1600, y: was.door.y + 320 });
    expect(now.stand).toEqual({ x: was.stand.x - 1600, y: was.stand.y + 320 });
  });
});
