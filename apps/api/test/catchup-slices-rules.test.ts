import { describe, expect, it } from "bun:test";

import { staged, STAGES } from "@sequoia-leaf/factory/test/yards.ts";

import { GAMES } from "../src/play/games.ts";
import { type SliceAsked, slicer } from "../src/play/tending.ts";
import { alice, kept, oneRun, T0 } from "./slice-yard.ts";
import { HOUR } from "./support.ts";

const askedOf = (id: number, text: string, at: number, ms: number): SliceAsked => ({
  id,
  game: "works",
  player: alice,
  guest: false,
  text,
  postcard: null,
  due: true,
  at,
  awards: [],
  room: 0,
  ms,
});

describe("a catch-up in slices", () => {
  it("ends every staged yard exactly where one run ends, cut by the rules alone, held between slices or read again", () => {
    for (const name of STAGES) {
      const text = kept(staged(name));
      const at = T0 + 8 * HOUR;
      const [held, fresh] = [slicer(() => GAMES.works), slicer(() => GAMES.works)];
      let [now, slices] = [text, 0];
      for (let further = true; further; slices++) {
        const sliced = (slices % 3 === 2 ? fresh : held)(askedOf(1, now, at, 5));
        if (sliced.status !== "kept") throw new Error(`${name}: a slice came to ${sliced.status}`);
        [now, further] = [sliced.text, sliced.further];
      }
      expect({ name, same: now === oneRun(text, at) }).toEqual({ name, same: true });
      if (name === "large") expect(slices).toBeGreaterThan(10);
    }
  }, 120_000);

  it("ends every staged yard where one run to its last target ends, its target moved three times on the way, by the rules alone", () => {
    for (const name of ["large", "mid", "small", "gate", "hall"] as const) {
      const text = kept(staged(name));
      const targets = [T0 + 2 * HOUR, T0 + 3 * HOUR + 1234, T0 + 5 * HOUR + 77, T0 + 7 * HOUR + 4321];
      const [held, fresh] = [slicer(() => GAMES.works), slicer(() => GAMES.works)];
      let [now, slices, further] = [text, 0, true];
      for (const [k, at] of targets.entries()) {
        for (let s = 0; further && (k === targets.length - 1 || s < 4); s++, slices++) {
          const sliced = (slices % 3 === 2 ? fresh : held)(askedOf(1, now, at, 2));
          if (sliced.status !== "kept") throw new Error(`${name}: a slice came to ${sliced.status}`);
          [now, further] = [sliced.text, sliced.further];
        }
        further = true;
      }
      expect({ name, same: now === oneRun(text, targets.at(-1) ?? 0) }).toEqual({ name, same: true });
    }
  }, 120_000);
});
