import { describe, expect, test } from "bun:test";

import { promptCentre } from "./position.ts";

describe("reading a street sign", () => {
  const room = { x: 8, y: 116, w: 318, h: 533 };
  const size = { w: 138, h: 44 };
  const feet = { x: 158, y: 397, w: 24, h: 48 };
  test("leaves a person at the threshold visible and a finger clear of the door", () => {
    const p = promptCentre(room, { x: 170, y: 433 }, size, feet, 4);
    expect(p.y - size.h / 2).toBeGreaterThanOrEqual(feet.y + feet.h + 4);
    expect(p.x).toBe(170);
    const fromSide = promptCentre(room, { x: 245, y: 392 }, size, feet, 4);
    expect(fromSide.y + size.h / 2).toBeLessThanOrEqual(feet.y - 4);
  });
  test("keeps a board in its place until it needs room", () => {
    const high = { x: 170, y: 365 };
    expect(promptCentre(room, high, size, feet, 4)).toEqual(high);
    for (const x of [8, 170, 325]) {
      for (const y of [116, 150, room.y + room.h - 1]) {
        const player = { ...feet, x: x - 10, y: y - 12 };
        const p = promptCentre(room, { x, y }, size, player, 4);
        expect(p.x - size.w / 2).toBeGreaterThanOrEqual(room.x);
        expect(p.x + size.w / 2).toBeLessThanOrEqual(room.x + room.w);
        expect(p.y - size.h / 2).toBeGreaterThanOrEqual(room.y);
        expect(p.y + size.h / 2).toBeLessThanOrEqual(room.y + room.h);
        expect(p.y + size.h / 2 <= player.y - 4 || p.y - size.h / 2 >= player.y + player.h + 4).toBe(true);
      }
    }
  });
});
