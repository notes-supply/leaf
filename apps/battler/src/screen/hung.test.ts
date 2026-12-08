import { describe, expect, test } from "bun:test";

import type { FightSetup } from "@sequoia-leaf/raid";
import { LEGACY_ERA } from "@sequoia-leaf/raid";
import { at, partyOfFigures } from "@sequoia-leaf/raid/testkit.ts";

import { APART, bathOf, fateOf, hangs, type Hung, stillCaught } from "./hung.ts";
import { leadOf } from "./looks.ts";
import { advance, openPlayback } from "./playback.ts";

const SETUP: FightSetup = {
  seed: 3,
  era: LEGACY_ERA,
  sides: [
    partyOfFigures([at("banner-1", 3, 3, 2), at("crab40", 3, 0, 2), at("glorp", 2, 0, 2), at("greg", 4, 0, 2)]),
    partyOfFigures([at("rock", 3, 0, 2), at("crab40", 2, 0, 2), at("badger", 4, 0, 2), at("kettle", 3, 2, 2)]),
  ],
};

describe("an ability that lands later", () => {
  test("lands in the frame its damage is shown, at 4x with frames longer than a step", () => {
    const pb = openPlayback(SETUP, leadOf);
    const hung: { h: Hung; by: number; to: number }[] = [];
    const fell = new Map<number, number>();
    let landed = 0;
    let shownLate = 0;
    for (let frame = 0; frame < 100_000 && !pb.fight.over; frame++) {
      const { happened } = advance(pb, 1 / 30, 4);
      for (const cue of happened) {
        if (cue.ev.t === "fall") fell.set(cue.ev.id, cue.at);
        if (cue.ev.t !== "cast" || cue.ev.kind !== "banner-1") continue;
        hung.push({ h: hangs(cue.at, cue.ev.ticks), by: cue.ev.id, to: cue.ev.targets[0] ?? -1 });
        if (Math.floor(pb.clock) > cue.at) shownLate++;
      }
      for (const one of hung.splice(0)) {
        const fate = fateOf(one.h, pb.clock, pb.fight);
        if (fate === "hangs") hung.push(one);
        if (fate !== "lands") continue;
        landed++;
        const blast = happened.filter(
          (cue) => cue.ev.t === "hit" && cue.ev.source === "ability" && cue.ev.by === one.by && cue.at === one.h.lands,
        );
        expect(blast.length).toBeGreaterThan(0);
        const struck = blast.some((cue) => cue.ev.t === "hit" && cue.ev.id === one.to);
        expect(stillCaught(one.h, fell.get(one.to) ?? Infinity, pb.clock)).toBe(struck);
      }
    }
    expect(landed).toBeGreaterThan(1);
    expect(shownLate).toBeGreaterThan(0);
  });

  test("still lands when whoever it is for falls first, and only they are out from under it", () => {
    const h = hangs(40, 20);
    const fight = { over: false, tick: 0 };
    expect(stillCaught(h, Infinity, 44)).toBe(true);
    expect(stillCaught(h, 45, 44.9)).toBe(true);
    expect(stillCaught(h, 45, 45)).toBe(false);
    expect(fateOf(h, 45, fight)).toBe("hangs");
    expect(fateOf(h, 59.9, fight)).toBe("hangs");
    expect(fateOf(h, 60, fight)).toBe("lands");
    expect(stillCaught(h, 45, 61.3)).toBe(false);
    expect(stillCaught(h, 60, 61.3)).toBe(true);
  });

  test("never lands when the fight ended before its step, and does when it ended on it", () => {
    const h = hangs(40, 20);
    expect(fateOf(h, 58, { over: true, tick: 57 })).toBe("never");
    expect(fateOf(h, 61, { over: true, tick: 60 })).toBe("lands");
  });
});

describe("a bath of Yule's", () => {
  test("each friend stands as itself until its own bubble closes, one after another, then in it until the bath lands", () => {
    const h = hangs(100, 40);
    expect([0, 1, 2].map((i) => bathOf(h, i, 100))).toEqual(["bubble", "itself", "itself"]);
    expect([0, 1, 2].map((i) => bathOf(h, i, 100 + APART))).toEqual(["bubble", "bubble", "itself"]);
    expect([0, 1, 2].map((i) => bathOf(h, i, 100 + 2 * APART))).toEqual(["bubble", "bubble", "bubble"]);
    expect([0, 1, 2].map((i) => bathOf(h, i, 140))).toEqual(["itself", "itself", "itself"]);
  });
});
