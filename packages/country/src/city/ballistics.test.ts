import { expect, test } from "bun:test";

import { arms, collectPiece, fighting, type Piece, quarry } from "@sequoia-leaf/factory/field.ts";

import { Field } from "./hunt.ts";
import type { Clearing } from "./range.ts";
import { Streets, Walk } from "./walk.ts";

const east = { kind: "strike", x: 1, y: 0 } as const;
function range(piece: Piece, danger = false) {
  const land = new Streets([], { ground: () => 0, site: () => 0, stands: [] });
  const place: Clearing = {
    id: 0,
    x: 512,
    y: 512,
    radius: 204,
    beast: "bell",
    danger,
    name: "Clearing",
    post: { x: 512, y: 790 },
  };
  land.mark([place]);
  const field = new Field(land.places);
  const join = (x: number, y: number) => {
    const p = field.join(new Walk(land, undefined, { x: x / 16, y: y / 16 }));
    collectPiece(p.book, "canvas");
    p.load(p.book);
    return p;
  };
  const a = join(400, 512);
  collectPiece(a.book, piece);
  const view = () => field.view(a, []);
  const shots = () => view().shots ?? [];
  const lost = () => quarry.bell.life - (view().creatures[0]?.life ?? 0);
  const fire = (time = 1000) => {
    field.input(a, east, time);
    const born = time + a.weapon.wind;
    field.advance(born);
    return born;
  };
  return { a, join, field, shots, lost, fire, view };
}
test("a stone takes time to fly, continues while the player moves and cannot hit twice", () => {
  const { a, field, fire, shots, lost } = range("sling");
  field.advance(1000);
  const born = fire();
  expect(shots()[0]?.x).toBe(400);
  field.advance(born + 200);
  expect(shots()[0]?.x).toBeCloseTo(450.4);
  expect(lost()).toBe(0);
  a.at.put(380, 535);
  field.advance(born + 420);
  expect(shots()[0]?.end).toBe("hit");
  expect(lost()).toBe(arms.sling.power);
  field.advance(born + 1200);
  expect(lost()).toBe(arms.sling.power);
  expect(shots()).toHaveLength(0);
});
test("even a rail hitting in a single clock step stops at a thin wall", () => {
  for (const wall of [true, false]) {
    const { a, field, fire, shots, lost } = range("rail");
    if (wall) a.walk.solid.at = (x) => (x > 448 && x < 451 ? "wall" : null);
    field.advance(1000);
    const born = fire();
    field.advance(born + 195);
    expect(lost()).toBe(wall ? 0 : arms.rail.power);
    if (wall) expect(shots()[0]?.end).toBe("wall");
  }
});
test("a target that crosses the shot between ticks can be hit even when both endpoints miss", () => {
  const { field, join, fire } = range("rail", true);
  const b = join(460, 498);
  field.advance(1000);
  const born = fire(3400);
  b.at.put(460, 526);
  field.advance(born + 143);
  expect(b.guard.life).toBe(100 - arms.rail.power);
});
test("the twin bore spreads, the repeater staggers and a step cancels the last round", () => {
  const fan = range("blunderbuss");
  fan.field.advance(1000);
  fan.fire();
  const angles = fan.shots().map((s) => s.angle);
  expect(angles).toHaveLength(5);
  expect(angles[0]).toBeLessThan(0);
  expect(angles[2]).toBe(0);
  expect(angles[4]).toBeGreaterThan(0);
  const salvo = range("prism");
  salvo.field.advance(1000);
  const t = salvo.fire();
  expect(salvo.shots()).toHaveLength(1);
  salvo.field.advance(t + 90);
  expect(salvo.shots()).toHaveLength(2);
  salvo.field.input(salvo.a, { kind: "dodge", x: 0, y: -1 }, t + 120);
  salvo.field.advance(t + 180);
  expect(salvo.shots()).toHaveLength(2);
});
test("paired stars turn in flight, a phase blade sends a wave only on the third cut", () => {
  const stars = range("nova");
  stars.field.advance(1000);
  const born = stars.fire();
  const a = stars.shots()[1]?.angle ?? 0;
  stars.field.advance(born + 130);
  expect(stars.shots()[1]?.angle).toBeLessThan(a);
  stars.field.advance(born + 515);
  expect(stars.lost()).toBe(arms.nova.power * 2);

  const blade = range("sabre");
  blade.a.at.put(480, 512);
  for (const time of [1000, 1500, 2000]) {
    blade.field.advance(time);
    blade.fire(time);
    expect(blade.shots()).toHaveLength(time === 2000 ? 1 : 0);
  }
  blade.field.advance(2300);
  expect(blade.lost()).toBe(3 * arms.sabre.power);
});
test("other hunters are safe and a flag's grace is tested at the trigger, not at impact", () => {
  for (const danger of [true, false]) {
    const { a, field, join, fire, lost } = range("pistol", danger);
    const b = join(461, 512);
    field.advance(1000);
    const first = 1000 + fighting.grace - 1;
    const at = fire(first);
    field.advance(at + 290);
    expect(b.guard.life).toBe(100);
    expect(lost()).toBe(arms.pistol.power);
    field.advance(fire(first + 500) + 290);
    expect(b.guard.life).toBe(danger ? 100 - arms.pistol.power : 100);
    expect(a.guard.life).toBe(100);
  }
});
test("piercing shots, jumps and splash have different paths, never two hits on one target", () => {
  for (const piece of ["rail", "arc", "pitchgun", "plasma"] as const) {
    const { a, field, join, fire, lost } = range(piece, true);
    const b = join(472, 512),
      c = join(474, 542);
    field.advance(1000);
    const start = fire(3600);
    field.advance(start + 1000);
    const power = arms[piece].power;
    expect(b.guard.life).toBe(100 - power);
    if (piece === "rail") {
      expect(lost()).toBe(power);
      expect(c.guard.life).toBe(100);
    } else if (piece === "arc") {
      expect(c.guard.life).toBe(100 - power);
      expect(lost()).toBe(0);
    } else if (piece === "pitchgun") {
      expect(c.guard.life).toBe(100 - Math.round(power * 0.65));
    } else expect(lost()).toBe(power);
    expect(a.guard.life).toBe(100);
  }
});
test("rolling across a shot, leaving the clearing and closing the game each protect against hits in flight", () => {
  for (const action of ["roll", "leave", "disconnect", "miss"]) {
    const { a, field, join, fire } = range("bow", true);
    const b = join(470, 512);
    field.advance(1000);
    const start = fire(3400);
    field.advance(start + 80);
    if (action === "roll") field.input(b, { kind: "dodge", x: 0, y: 1 }, start + 120);
    if (action === "leave") a.at.put(512, 790);
    if (action === "disconnect") field.leave(a);
    if (action === "miss") b.at.put(470, 554);
    field.advance(start + 250);
    expect(b.guard.life).toBe(100);
    if (action === "roll") expect(b.guard.evaded).toBe(start + 250);
  }
});
test("a duel shot ignores spectators and vanishes on surrender", () => {
  const { a, field, join, fire, shots } = range("sling");
  a.at.put(940, 500);
  const b = join(1020, 500),
    spectator = join(980, 500);
  field.advance(1000);
  field.input(a, { kind: "challenge", index: b.guard.tag }, 1100);
  field.input(b, { kind: "challenge", index: a.guard.tag }, 1200);
  const born = fire(3300);
  field.advance(born + 170);
  expect(shots()).toHaveLength(1);
  expect(spectator.guard.life).toBe(100);
  field.input(b, { kind: "challenge", index: 0 }, born + 185);
  field.advance(born + 400);
  expect(shots()).toHaveLength(0);
  expect(b.guard.life).toBe(100);
});
