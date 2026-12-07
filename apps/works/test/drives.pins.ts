/**
 * The pony trap's drives arrive (the owner's B1 to B3, 12-07): a batch of the random drives
 * (`test/drives.ts`, the seed that found the faults), from roads, lanes, open ground, home sites and
 * river banks to squares, gates and Home, on the real plan with every town's part laid, on a clock that
 * starves the searches (every slice spent before its turn: a step a frame), so the batch comes out the
 * same on any machine. Every one arrives: a change to the lanes, the roads or the trap that strands a
 * drive, or leaves one waiting, fails here, not in a playthrough. Long: run by name, `bun run pins`.
 */
import { describe, expect, test } from "bun:test";

import { COUNTRY_SEED, STARTER, TOWNS } from "@sequoia-leaf/country";
import { keptRegion, keptTown } from "@sequoia-leaf/land/cache";

import { droveWords, randomDrives } from "./drives.ts";

const REGION = keptRegion(STARTER, COUNTRY_SEED, undefined, true);
for (let t = 0; t < TOWNS; t++) keptTown(STARTER, REGION, t);

/**
 * The seed whose batch of forty found the faults, and its first twelve drives: about two and a half
 * minutes. Five of them failed before the trap took the roads (a start refused, four stuck).
 */
const [SEED, DRIVES] = [11, 12];

describe("the pony trap's random drives", () => {
  test(`all ${DRIVES} of seed ${SEED} arrive, on a clock that starves every search`, () => {
    const ended = randomDrives(REGION, { drives: DRIVES, seed: SEED, starve: 2 });
    expect(ended.filter((d) => d.ended !== "arrived").map((d) => droveWords(d, true))).toEqual([]);
    expect(ended.length).toBe(DRIVES);
  });
});
