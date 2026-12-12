import { describe, expect, test } from "bun:test";

import { readWorld } from "@sequoia-leaf/world";
import { go, seen } from "@sequoia-leaf/world/ride";

import { standingTrap } from "./standing-trap.ts";

const worldJson = await Bun.file(new URL("../../../../packages/world/data/world.json", import.meta.url)).text();
const world = readWorld(worldJson);
const capital = world.towns.find((t) => t.kind === "capital")?.node ?? 0;
const harbour = world.towns.find((t) => t.kind === "harbour")?.node ?? 0;

describe("standing trap pose cache", () => {
  test("reuses the exact standing pose for the same world and node, and invalidates on node or world change", () => {
    const first = standingTrap(world, capital);
    expect(first).toEqual(seen(world, go(world, capital, capital, 0), 0));
    expect(standingTrap(world, capital)).toBe(first);

    const moved = standingTrap(world, harbour);
    expect(moved).toEqual(seen(world, go(world, harbour, harbour, 0), 0));
    expect(moved).not.toBe(first);
    expect(standingTrap(world, harbour)).toBe(moved);

    // Replacing the world (even at the same node) recomputes for the new world.
    const nextWorld = readWorld(worldJson);
    const shifted = {
      ...nextWorld,
      nodes: nextWorld.nodes.map((n, i) => (i === harbour ? { x: n.x + 12, y: n.y + 7 } : n)),
    };
    const replaced = standingTrap(shifted, harbour);
    expect(replaced).toEqual(seen(shifted, go(shifted, harbour, harbour, 0), 0));
    expect(replaced.x).toBe(moved.x + 12);
    expect(replaced.y).toBe(moved.y + 7);
    expect(standingTrap(shifted, harbour)).toBe(replaced);
  });
});
