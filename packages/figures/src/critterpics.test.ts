import { afterEach, expect, test } from "bun:test";

import { SPECIES } from "@sequoia-leaf/critters/species.ts";
import { blankCanvas, noCanvas, type Standin, standin } from "@sequoia-leaf/kit/standin.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { critterFrames, critterPortrait, drawCritter } from "./critterpics.ts";
import { critterArt } from "./critters.ts";
import { hoverOf } from "./sprites.ts";

let world: Standin | null = null;
afterEach(() => {
  noCanvas();
  world?.done();
  world = null;
});

test("the rig takes a critter: every form of every species is baked as a figure is, by day and moonlit, and drawn", () => {
  world = standin({}, { href: "https://leaf.example/play/critters/" });
  blankCanvas();
  const { g } = makeCanvas(64, 64);
  for (const s of SPECIES) {
    s.forms.forEach((_, i) => {
      const art = critterArt(s.id, i + 1);
      for (const moonlit of [false, true]) {
        const f = critterFrames(s.id, i + 1, moonlit);
        // Its standing picture is its rows under a one-pixel edge, its feet on the bottom row of the tallest of its pictures.
        const tallest = Math.max(f.tall, f.castTall);
        expect([s.id, f.tall, f.wide, f.h, f.ay]).toEqual([
          s.id,
          art.rows.length,
          art.rows[0]?.length ?? 0,
          tallest + 2,
          tallest + 1,
        ]);
        expect(f.idle[1]).not.toBe(f.idle[0]);
        for (const pose of ["idle", "cast", "fallen"] as const) drawCritter(g, s.id, i + 1, 32, 48, { pose, moonlit });
        expect(critterPortrait(s.id, i + 1, { moonlit }).height).toBe(f.tall + 2);
      }
      // One that flies bobs over its spot, one that stands does not.
      const hovers = [0, 0.2, 0.4, 0.6].map((t) => hoverOf(critterFrames(s.id, i + 1), t));
      expect([s.id, hovers.every((h) => (art.flies ? h >= 1 && h <= 3 : h === 0))]).toEqual([s.id, true]);
    });
  }
  // The same pictures are handed out again, and facing left is another set.
  expect(critterFrames("tump", 1)).toBe(critterFrames("tump", 1));
  expect(critterFrames("tump", 1, false, true)).not.toBe(critterFrames("tump", 1));
});
