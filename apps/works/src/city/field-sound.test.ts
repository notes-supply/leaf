import { expect, test } from "bun:test";

import type { Creature } from "@sequoia-leaf/country/city/combat.ts";
import { Streets, Walk } from "@sequoia-leaf/country/city/walk.ts";
import { collectPiece, wearPiece } from "@sequoia-leaf/factory/field.ts";

import { foley } from "./field-sound.ts";

test("a missed swing, a moth and its hit are heard once on their own frames, even between packets", () => {
  const w = new Walk(new Streets([], { ground: () => 0, site: () => 0, stands: [] }));
  collectPiece(w.book, "mallet");
  let time = 1000;
  w.clock = () => time / 1000;
  const events: string[] = [];
  const frame = foley(w, (cue) => events.push(cue));
  const x = w.body.x,
    y = w.body.y;
  const moth: Creature = {
    x,
    y,
    id: 0,
    beast: "moth",
    angle: 0,
    life: 91,
    moving: false,
    tell: { shape: "pool", from: { x, y }, x, y, radius: 36, inner: 0, start: 1000, impact: 2060, end: 2060 },
  };
  const self = { life: 100, tag: 1 };
  w.field = { self, stamina: 100, step: 0, strike: 0, creatures: [moth] };
  w.field.self.motion = { kind: "swing", at: 1000, angle: 0, chain: 1 };
  const advance = (to: number) => {
    time = to;
    frame();
    frame();
    frame();
  };
  advance(1010);
  expect(events).toEqual(["warn-moth"]);
  advance(1100);
  advance(2015);
  expect(events).toEqual(["warn-moth", "mallet"]);
  advance(2061);
  w.field.self.hit = { at: 2061, loss: 21 };
  advance(2110);
  expect(events).toEqual(["warn-moth", "mallet", "rush-moth", "hurt"]);
  w.field.self.motion = { kind: "roll", at: 2350, angle: 1, dx: 0, dy: 45 };
  advance(2360);
  expect(events.at(-1)).toBe("roll");
  w.field.notice = { kind: "rank", text: "", at: 3000 };
  advance(3050);
  expect(events.at(-1)).toBe("rank");
  // A cancelled tell has no queued impact. A late packet never replays old audio.
  if (!moth.tell) throw Error("The moth never warned us");
  moth.tell = { ...moth.tell, start: 3200, impact: 4200, end: 4200 };
  advance(3250);
  delete moth.tell;
  advance(4250);
  w.field.self.hit = { at: 4000, loss: 21 };
  w.map = true;
  advance(4300);
  w.map = false;
  advance(4550);
  expect(events.slice(4)).toEqual(["roll", "rank", "warn-moth"]);
  w.field.self.evaded = 4750;
  advance(4750);
  collectPiece(w.book, "hook");
  expect(wearPiece(w.book, "hook")).toBe(true);
  w.field.self.motion = { kind: "swing", at: 4960, angle: 0, chain: 3 };
  advance(4990);
  expect(events.slice(7)).toEqual(["evade", "third"]);
});
test("a dry wind-up is quiet and a volley sounds once per release", () => {
  const w = new Walk(new Streets([], { ground: () => 0, site: () => 0, stands: [] }));
  collectPiece(w.book, "blunderbuss");
  let now = 1000;
  w.clock = () => now / 1000;
  const cues: string[] = [];
  const frame = foley(w, (c) => cues.push(c));
  w.field = {
    self: { life: 100, tag: 1, motion: { kind: "swing", at: 800, angle: 0, chain: 1 } },
    stamina: 85,
    step: 0,
    strike: 0,
    creatures: [],
  };
  frame();
  expect(cues).toEqual([]);
  const trace = { weapon: "blunderbuss", x: w.body.x, y: w.body.y, at: 1040, born: 1040, angle: 0 } as const;
  w.field.shots = [
    { ...trace, id: 1 },
    { ...trace, id: 2 },
  ];
  now = 1090;
  frame();
  frame();
  expect(cues).toEqual(["blunderbuss"]);
  for (let i = 0; i < 3; i++) {
    now += 86;
    w.field.shots.push({ ...trace, id: 3 + i, weapon: "prism", at: now, born: now });
    frame();
    frame();
  }
  expect(cues.slice(1)).toEqual(["prism", "prism", "prism"]);
});
