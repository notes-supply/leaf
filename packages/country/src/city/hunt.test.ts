import { expect, test } from "bun:test";

import {
  arms,
  type Beast,
  beasts,
  collectPiece,
  fighting,
  hasLesson,
  pieces,
  quarry,
  wearPiece,
} from "@sequoia-leaf/factory/field.ts";

import { reaches } from "./combat.ts";
import { Field } from "./hunt.ts";
import type { Clearing } from "./range.ts";
import { Streets, Walk } from "./walk.ts";

const strike = { kind: "strike", x: 0, y: 0 } as const;
function fixture(beast: Beast = "burr", danger = false) {
  const land = new Streets([], { ground: (x) => (x === 70 ? 5 : 0), site: (x) => (x > 90 ? 1 : 0), stands: [] });
  const clearing: Clearing = {
    id: 0,
    x: 512,
    y: 512,
    radius: 180,
    beast,
    danger,
    name: "Arc",
    post: { x: 512, y: 750 },
  };
  land.mark([clearing]);
  const field = new Field(land.places);
  const a = field.join(new Walk(land, undefined, { x: 31, y: 32 }));
  const b = field.join(new Walk(land, undefined, { x: 33, y: 32 }));
  const c = field.join(new Walk(land, undefined, { x: 32, y: 34 }));
  for (const p of [a, b, c]) {
    for (const piece of ["mallet", "canvas", "work"] as const) collectPiece(p.book, piece);
    p.load(p.book);
  }
  field.advance(1000);
  const creature = () => field.view(a, []).creatures[0];
  return { a, b, c, field, creature, clearing };
}

test("a shared hunt awards each contributor once and a maker helps with research without awarding free gear", () => {
  const { a, b, c, field, creature, clearing } = fixture();
  for (const now of [1000, 1600]) {
    for (const p of [a, b]) {
      field.input(p, strike, now);
      field.input(p, strike, now);
    }
    const before = creature()?.life;
    field.advance(now + arms.mallet.wind - 1);
    expect(creature()?.life).toBe(before);
    field.advance(now + arms.mallet.wind);
  }
  expect(b.guard.life).toBe(100);
  expect(creature()?.life).toBe(0);
  expect(b.book.samples.burr).toBe(1);
  expect(a.book.samples.burr).toBe(1);
  expect(a.notice?.kind).toBe("rank");
  expect(c.book.samples.burr).toBe(0);
  field.advance(2200);
  const hook = pieces.indexOf("hook");
  function consult(at: number) {
    for (const label of ["Show samples", "Burr shell"]) {
      const index = a.walk.conversation?.choices.findIndex((c) => c.label === label) ?? -1;
      a.walk.input({ kind: "reply", index: Math.max(0, index) }, at / 1000);
    }
  }
  field.input(a, { kind: "wear", index: hook }, 2300);
  consult(2300);
  expect(a.book.outfit.weapon).toBe("mallet");
  a.at.put(clearing.post.x, clearing.post.y);
  field.advance(2350);
  a.walk.say({ above: { x: 0, y: 0 }, bench: "tailor" }, { who: "Ida", text: "" });
  consult(2400);
  expect(a.book.made).not.toContain("hook");
  expect(hasLesson(a.book.notes, "canvas")).toBe(true);
  expect(hasLesson(a.book.notes, "mallet")).toBe(false);
  a.walk.say({ above: { x: 0, y: 0 }, bench: "garage" }, { who: "Winnie", text: "" });
  consult(2500);
  consult(2600);
  expect(hasLesson(a.book.notes, "mallet")).toBe(true);
  expect(a.book.made).toHaveLength(3);
  field.input(a, { kind: "wear", index: hook }, 2700);
  expect(a.book.outfit.weapon).toBe("mallet");
  collectPiece(a.book, "hook");
  field.input(a, { kind: "wear", index: hook }, 2800);
  expect(a.book.outfit.weapon).toBe("hook");
  expect(a.book.made).toHaveLength(4);
  expect(a.book.samples.burr).toBe(1);
  field.advance(2200 + fighting.return);
  expect(creature()?.life).toBe(quarry.burr.life);
});

test("each kind gives fair warning and hits only its marked ground, even after its target dodges", () => {
  for (const beast of beasts) {
    const { a, b, c, field, creature } = fixture(beast);
    c.at.put(550, 650);
    b.at.put(a.at.x, a.at.y);
    field.advance(1700);
    const tell = creature()?.tell;
    if (!tell) throw Error(beast);
    expect(tell.impact - tell.start).toBeGreaterThanOrEqual(650);
    expect(reaches(tell, a.at)).toBeTrue();
    field.advance(tell.impact - 150);
    expect(a.guard.life).toBe(100);
    field.input(a, { kind: "dodge", x: 0, y: 1 }, tell.end - 130);
    expect(a.stamina).toBeLessThan(100);
    field.advance(tell.end);
    expect(a.guard.life).toBe(100);
    expect(a.stamina).toBe(100);
    expect(a.guard.evaded).toBe(tell.end);
    expect(c.guard.life).toBe(100);
    expect(b.guard.life).toBe(100 - quarry[beast].attacks[0].power);
    const next = quarry[beast].attacks[1];
    if (!next || next.shape !== "ring" || !next.inner) continue;
    field.advance(tell.end + 210);
    const second = creature()?.tell;
    if (!second) throw Error("No second chime");
    expect(second.inner).toBeGreaterThan(0);
    expect(reaches(second, b.at)).toBeFalse();
    c.at.put(512, 600);
    field.advance(second.end);
    expect(c.guard.life).toBe(100 - next.power);
  }
});

test("a hunting shot sweeps from the launch point once, body and resting shadow stay put", () => {
  for (const beast of beasts) {
    const attack = quarry[beast].attacks[0];
    if (attack.shape !== "shot") continue;
    const { a, b, c, field, creature } = fixture(beast);
    a.at.put(536, 512);
    b.at.put(588, 512);
    c.at.put(588, 550);
    field.advance(1700);
    const tell = creature()?.tell;
    if (!tell) throw Error(beast);
    expect(reaches(tell, a.at)).toBe(true);
    const beat = (n: number) => field.advance(tell.impact + Math.round((attack.travel * n) / (tell.x - tell.from.x)));
    beat(36);
    expect(a.guard.life).toEqual(100 - attack.power);
    expect(b.guard.life).toEqual(100);
    beat(76);
    expect(b.guard.life).toEqual(100 - attack.power);
    field.advance(tell.end);
    expect(a.guard.life).toEqual(100 - attack.power);
    expect(b.guard.life).toEqual(100 - attack.power);
    expect(c.guard.life).toEqual(100);
    expect(creature()).toMatchObject(tell.from);
  }
});
test("a tap rolls across a charge, the camera follows the feet and a held direction still wins", () => {
  const { a, b, c, field, creature } = fixture();
  b.at.put(a.at.x, a.at.y);
  c.at.put(550, 630);
  field.advance(1700);
  const tell = creature()?.tell;
  if (!tell) throw Error("No charge");
  field.advance(tell.impact);
  const takeoff = a.walk.focus(360, 540);
  const start = tell.impact + 20;
  field.input(a, { kind: "dodge", x: 0, y: 0 }, start);
  field.input(b, { kind: "dodge", x: -1, y: 0 }, start);
  expect(reaches(tell, a.at)).toBeFalse();
  expect(reaches(tell, b.at)).toBeTrue();
  a.walk.field = field.view(a, []);
  a.walk.clock = () => start / 1000;
  expect(a.walk.focus(360, 540)).toEqual(takeoff);
  a.walk.clock = () => (start + fighting.roll / 2) / 1000;
  const halfway = a.walk.focus(360, 540);
  a.walk.clock = () => (start + fighting.roll) / 1000;
  const landing = a.walk.focus(360, 540);
  expect(Math.abs(halfway.y - takeoff.y)).toBeCloseTo(Math.abs(landing.y - takeoff.y) * 0.75);
  expect(landing.y).not.toBe(takeoff.y);
  field.advance(tell.end);
  expect(a.stamina).toBe(100);
});

test("one well-timed dodge avoids two swings, but returns only its own stamina", () => {
  const { a, b, c, field } = fixture("moth", true);
  b.at.put(a.at.x + 20, a.at.y);
  c.at.put(a.at.x + 22, a.at.y);
  field.advance(3300);
  for (const other of [b, c]) field.input(other, { kind: "strike", x: -1, y: 0 }, 3320);
  a.stamina = 53;
  field.input(a, { kind: "dodge", x: 0, y: 1 }, 3370);
  field.advance(3510);
  expect(a.guard.life).toBe(100);
  expect(a.stamina).toBe(53);
  expect(a.guard.evaded).toBe(3510);
  field.advance(4500);
  field.input(a, { kind: "dodge", x: -1, y: 0 }, 4550);
  field.advance(4680);
  expect(a.guard.evaded).toBeUndefined();
  expect(a.stamina).toBeLessThan(53);
});

test("the bell hammer interrupts a windup, until the next tell", () => {
  const { a, field, creature } = fixture("bell");
  collectPiece(a.book, "hammer");
  expect(wearPiece(a.book, "hammer")).toBe(true);
  field.advance(1800);
  expect(creature()?.tell).toBeDefined();
  field.input(a, strike, 1810);
  field.advance(2300);
  expect(creature()?.tell).toBeUndefined();
  expect(creature()?.dazed).toBeGreaterThan(3100);
  field.advance(3500);
  expect(creature()?.tell).toBeDefined();
});

test("red flags admit a new arrival only after a grace period and release them at the edge", () => {
  const { a, b, field, clearing } = fixture("moth", true);
  for (const at of [1200, 3300]) {
    field.input(a, { kind: "strike", x: 1, y: 0 }, at);
    field.advance(at + 210);
    expect(b.guard.life).toBe(at === 1200 ? 100 : 82);
  }
  b.at.put(clearing.post.x, clearing.post.y);
  field.advance(3600);
  expect(a.permits(b, 3600)).toBeFalse();
  expect(b.guard.pvp).toBeUndefined();
  const kept = JSON.stringify(a.book);
  a.hurt(999, 3800, b);
  expect(a.at.x).toBe(clearing.post.x);
  expect(a.at.y).toBe(clearing.post.y);
  expect(JSON.stringify(a.book)).toBe(kept);
  expect(a.guard.pvp).toBeUndefined();
});

test("a challenge is personal, needs two presses, and cannot follow across a road, a yard or a disconnect", () => {
  const { a, b, c, field } = fixture();
  const invite = { kind: "challenge", index: b.guard.tag } as const;
  const accept = { kind: "challenge", index: a.guard.tag } as const;
  field.input(a, invite, 1400);
  expect(a.spar).toBeNull();
  a.at.put(940, 500);
  b.at.put(970, 500);
  c.at.put(965, 500);
  field.advance(1800);
  expect(field.view(a, [b.guard.tag]).challenge?.kind).toBe("ask");
  field.input(a, invite, 1850);
  field.input(a, invite, 1860);
  field.input(c, accept, 1870);
  field.input(a, strike, 1900);
  field.advance(2280);
  expect(b.guard.life).toBe(100);
  expect(field.view(b, []).challenge?.kind).toBe("answer");
  field.input(b, accept, 2300);
  field.advance(4100);
  field.input(a, strike, 4200);
  field.advance(4400);
  expect(b.guard.life).toBe(82);
  expect(c.guard.life).toBe(100);
  b.at.put(1120, 500);
  field.advance(4600);
  expect(a.spar).toBeNull();
  expect(b.guard.life).toBe(100);
  expect(field.view(a, [c.guard.tag]).challenge).toBeUndefined();
  a.at.put(1110, 500);
  field.advance(7100);
  field.input(a, invite, 7150);
  expect(a.spar).toBeNull();
  a.at.put(1480, 500);
  b.at.put(1510, 500);
  field.advance(7500);
  field.input(a, invite, 7550);
  expect(a.spar).toBeNull();
  a.at.put(940, 500);
  b.at.put(970, 500);
  field.advance(7900);
  field.input(a, invite, 7910);
  field.input(b, accept, 7920);
  expect(a.duelling).toBeTrue();
  field.leave(b);
  expect(a.spar).toBeNull();
  expect(a.guard.pvp).toBeUndefined();
});
