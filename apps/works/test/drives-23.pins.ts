/**
 * The pony trap's drives, as a rider has them, on a second seed (`drives.pins.ts` holds the first): seed 23's
 * first twelve random drives (`test/drives.ts`) on the real plan. Starved, as seed 11's are; and with every
 * answer half a second late, every other drive sent elsewhere once a third of its way is behind it (a press
 * of Home or a place of yours), and every town's part but those round a drive's start held back 20 seconds
 * after it is asked for (a slow page). Both on the batch's own clock, the same on any machine.
 *
 * Every drive arrives, and what its rider sees is held (`held`, `test/drives-held.ts`), each for its reason
 * (`MOST`, `PRESSED`). Long: run by name, `bun run pins`.
 */
import { describe, test } from "bun:test";

import { COUNTRY_SEED, STARTER, TOWNS } from "@sequoia-leaf/country";
import { keptRegion, keptTown } from "@sequoia-leaf/land/cache";

import { held, type Most } from "./drives-held.ts";
import { randomDrives } from "./drives.ts";

const REGION = keptRegion(STARTER, COUNTRY_SEED, undefined, true);
for (let t = 0; t < TOWNS; t++) keptTown(STARTER, REGION, t);
/** The same plan with no town's part laid but as a held-back drive lays it. */
const HELD = keptRegion(STARTER, COUNTRY_SEED, undefined, true);

const [SEED, DRIVES] = [23, 12];

/**
 * What a rider of the starved batch may see at most, each for its reason.
 * - Off its way's lanes and roads: 48 px, a road's breadth, as seed 11's (`drives.pins.ts`).
 * - Against its way: 12 frames, by town 7's square (25566,17711), as seed 11's.
 * - Turns where it stands: 29.
 *   - 11 round: road 47 out and back by 25366,21851 and its V by 25547,22136 (2 each); roads that double back as
 *     the land lays them, road 21 by 34219,34483, road 39 by 24751,54296, road 37 by 43883,16116 and 44580,17509;
 *     the squares of the capital (32732,32858) and town 9 (26958,34478), where roads leave close together; and a
 *     lane of the capital's that ends on another going back (33436,33484).
 *   - 18 at corners it cannot round: 5 at its end, where it leaves the lane for the gate at the gate's foot, a
 *     right angle a tile or two from the gate (24955,17125; 33230,32097; 32858,33620; 27039,38268; 22040,39730);
 *     on the way found round a square's well, 5 by town 9's (26963,34478), 2 by town 28's (22025,35667), 2 by town
 *     7's (25566,17710) and 1 by town 2's (17137,49448); 1 on road 37 past its turn round (44604,17508); and 2 at a
 *     jog of 9 pixels by town 37 (27064,38784). Rounding those, or taking them out, is the next pull request's.
 * - Braking: 1,250, and standing at its end: 1,300, as seed 11's.
 * - The bar's count up once: drive 1, "853 tiles left" from the press's straight measure, then "1,369 tiles
 *   left", the trap's own way. Its first frames are the next pull request's.
 */
const MOST: Most = {
  off: 48,
  offSquare: 48,
  against: 12,
  turns: 29,
  turnsBack: 11,
  brake: 1_250,
  stop: 1_300,
  barRises: 1,
  barWrong: 0,
  barWrongLongest: 0,
  toWay: 0,
};

/**
 * What a rider of the late, pressed and held-back batch may see at most, beyond the starved batch's.
 * - Turns where it stands: 44, 20 round. 3 round where a place pressed behind it is turned round for once, where
 *   it can stand (`Trap.redirect`: 27987,34859; 27089,38304; 29365,34544); on the new ways, round at the square
 *   by 29998,28212 (2) and where road 37 and another double back (43772,9339; 42823,8126), and the places the
 *   starved batch turns at that those ways pass (the jogs by squares' wells, roads 9, 21, 37, 39 and 47, the
 *   gates' feet); and one at a corner on drive 5's way out of its site (29656,55472).
 * - Against its way: 16 frames, at the jog by town 7's square.
 * - Coming onto its new way after a press: 2 s, braking from a road's pace and turning round.
 * - The bar's count up 13 times and wrong for 218 frames, 31 frames at a time at most: after a press it says "1
 *   tile left" or "about 1 minute left", then the true count; with parts held back it says so from the start too,
 *   for the half second its first answer is late. A true count from the first frame, or "finding the way" with
 *   no number, is the next pull request's.
 */
const PRESSED: Most = {
  ...MOST,
  against: 16,
  turns: 44,
  turnsBack: 20,
  barRises: 13,
  barWrong: 218,
  barWrongLongest: 31 / 60,
  toWay: 2,
};

describe("the pony trap's random drives, seed 23", () => {
  test(`all ${DRIVES} arrive as a rider would have them, on a clock that starves every search`, () => {
    held(randomDrives(REGION, { drives: DRIVES, seed: SEED, starve: 2 }), DRIVES, MOST);
  });

  test(`all ${DRIVES} arrive as a rider would have them, late, sent elsewhere mid-drive, their towns' parts held back`, () => {
    const hold = { region: HELD, lay: (town: number) => void keptTown(STARTER, HELD, town), seconds: 20 };
    held(randomDrives(REGION, { drives: DRIVES, seed: SEED, delay: 0.5, press: true, hold }), DRIVES, PRESSED);
  });
});
