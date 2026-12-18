import { expect, test } from "bun:test";

import { Streets, Walk } from "@sequoia-leaf/country/city/walk.ts";
import { GROUNDS, roadOver } from "@sequoia-leaf/world";
import { PAVEMENT, SETTS } from "@sequoia-leaf/world/city";

import { footing, Footsteps } from "./footsteps.ts";

const walk = () => new Walk(new Streets([], { ground: () => 0, site: () => 0, stands: [] }));
const road = GROUNDS.indexOf("road");
const bridge = road | (roadOver(GROUNDS.indexOf("water")) << 4);

test("roads leave dust, wood and stone stay clean and looking at the map leaves no tracks", () => {
  expect(footing(bridge)).toBe("wood");
  expect(footing(GROUNDS.indexOf("marsh"))).toBe("reeds");
  expect(footing(SETTS)).toBe("stone");
  expect(footing(PAVEMENT)).toBe("stone");
  const w = walk();
  let ground = bridge;
  const feet = new Footsteps(() => ground);
  feet.step(w);
  ground = PAVEMENT;
  feet.step(w);
  ground = road;
  w.map = true;
  feet.step(w);
  expect(feet.dust.bits).toHaveLength(0);
  w.map = false;
  feet.step(w);
  expect(feet.dust.bits.length).toBeGreaterThan(0);
  expect(feet.dust.bits.every((b) => !b.lands)).toBe(true);
  feet.tick(w, 1);
  expect(feet.dust.bits).toHaveLength(0);
});

test("dodge sends up blades at takeoff once, even through repeated positions on the same beat", () => {
  const feet = new Footsteps(() => GROUNDS.indexOf("grass"));
  const w = walk();
  const motion = { kind: "roll", at: 900, angle: Math.PI / 2, dx: 0, dy: 24 } as const;
  w.field = { self: { life: 100, tag: 1, motion }, stamina: 90, strike: 0, step: 0, creatures: [] };
  w.clock = () => 0.94;
  feet.tick(w, 0.04);
  const count = feet.dust.bits.length;
  expect(count).toBeGreaterThan(0);
  expect(feet.dust.bits.every((b) => b.lands && b.row === w.body.y - motion.dy)).toBe(true);
  feet.tick(w, 0.01);
  expect(feet.dust.bits).toHaveLength(count);
  feet.tick(w, 1);
  expect(feet.dust.bits).toHaveLength(0);
  const late = new Footsteps(() => GROUNDS.indexOf("grass"));
  w.clock = () => 1.9;
  late.tick(w, 0.02);
  expect(late.dust.bits).toHaveLength(0);
});
