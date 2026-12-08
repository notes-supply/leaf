/**
 * The pony trap's drives, as a rider has them (the owner's B1 to B3, 12-07): a batch of the random drives
 * (`test/drives.ts`, the seed that found the faults), from roads, lanes, open ground, home sites and river
 * banks to squares, gates and Home, on the real plan with every town's part laid. Twice: on a clock that
 * starves the searches (every slice spent before its turn: a step a frame), and with every search's answer
 * held half a second (landing mid-drive, the trap braking toward the end of the way it has). Both on the
 * batch's own clock (`randomDrives`), so both come out the same on any machine, however loaded. Seed 23's
 * are pinned beside it (`drives-23.pins.ts`), with presses mid-drive and parts held back.
 *
 * Every drive arrives, and what its rider sees is held (`held`, `test/drives-held.ts`): what they must never
 * see, never; and how far off its way's lanes and roads it goes and against them, how often it stands and
 * turns, how hard it brakes and stands at its end, and what the bar says, at what they are, each for its
 * reason (`MOST`), so a change that makes any of them worse fails here, not in a playthrough. Long: run by
 * name, `bun run pins`.
 */
import { describe, expect, test } from "bun:test";

import { COUNTRY_SEED, placeWay, STARTER, TOWNS } from "@sequoia-leaf/country";
import { keptRegion, keptTown } from "@sequoia-leaf/land/cache";

import { held, type Most } from "./drives-held.ts";
import { randomDrives } from "./drives.ts";

const REGION = keptRegion(STARTER, COUNTRY_SEED, undefined, true);
for (let t = 0; t < TOWNS; t++) keptTown(STARTER, REGION, t);

/**
 * The seed whose batch of forty found the faults, and its first twelve drives: about a minute a batch.
 * Five of them failed before the trap took the roads (a start refused, four stuck).
 */
const [SEED, DRIVES] = [11, 12];

/**
 * What a rider of these drives may see at most (pixels, frames, seconds, pixels a second each second), each for
 * its reason. Both batches see the same.
 * - Off its way's lanes and roads as the land lays them (`placeWay`): 48 px, a road's breadth. It comes onto
 *   them within that (`ON_WAY`), rounds corners inside their own point (a road's sharp corner by 20722,24348 by
 *   two tiles), and crosses squares from the road in to the road out, 46 px from where their lines meet.
 * - Against its way: 12 frames, all by town 7's square (25566,17711), on the way found round its well, where
 *   the road in and the road out meet in a line: a jog of 3.7 px it stands and turns at.
 * - Turns where it stands: 20.
 *   - 9 round where roads double back on themselves as the land lays them: road 47 out 22 tiles and back by
 *     25366,21851, road 47's V by 25546,22135, and road 9's comb at its river crossing by 21138,36419, 3 each.
 *   - 1 round at town 28's square (22025,35670), where two of its roads leave 22 degrees apart.
 *   - 10 at corners it cannot round, each on the way found round a square's well where the square's roads meet
 *     in a line: 3 by town 7's (25566,17710), 4 by town 17's (16559,24504), 3 by town 9's (26963,34478).
 *     Taking those jogs out is the next pull request's.
 * - Braking: 1,250, its brake (1,100) a step at a time, and a little more on the step onto a point it turns at,
 *   which is short of a step.
 * - Standing at its end: 1,300, its brake a step at a time and the last step, onto its end, short of one.
 * - The bar's count up once: drive 9, four tiles, "3 tiles left" and then "4 tiles left", the trap's own way a
 *   tile longer than the press's straight measure.
 */
const MOST: Most = {
  off: 48,
  offSquare: 48,
  against: 12,
  turns: 20,
  turnsBack: 10,
  brake: 1_250,
  stop: 1_300,
  barRises: 1,
  barWrong: 0,
  barWrongLongest: 0,
  toWay: 0,
};

describe("the pony trap's random drives", () => {
  test(`all ${DRIVES} of seed ${SEED} arrive as a rider would have them, on a clock that starves every search`, () => {
    held(randomDrives(REGION, { drives: DRIVES, seed: SEED, starve: 2 }), DRIVES, MOST);
  });

  test(`all ${DRIVES} arrive as a rider would have them, every answer landing half a second late`, () => {
    held(randomDrives(REGION, { drives: DRIVES, seed: SEED, delay: 0.5 }), DRIVES, MOST);
  });

  // The plan's own lines double back on themselves in places (a 24-tile spike), which the trap drives over (`withoutNeedles`,
  // `route.ts`): what is held here is that the ways meet and part where they really do, with no point twice running.
  test("the way by lanes and roads between sites never takes a point twice running", () => {
    const plan = REGION.layout;
    const capital = plan.towns.find((t) => t.kind === "metropolis") ?? plan.towns[0];
    if (capital === undefined) throw new Error("No towns");
    const sites = plan
      .sitesIn(capital.x - 900, capital.y - 900, capital.x + 900, capital.y + 900)
      .filter((s) => s.gate !== null);
    const faults: string[] = [];
    for (let k = 0; k + 1 < Math.min(sites.length, 40); k += 2) {
      const [a, b] = [sites[k], sites[k + 1]];
      if (a?.gate === null || a?.gate === undefined || b === undefined) continue;
      const way = placeWay(plan, a.gate, b.n);
      const points = way === null ? [] : [...way.out, ...way.roads.slice(1), ...(way.in ?? []).slice(1)];
      points.forEach((p, i) => {
        const was = points[i - 1];
        if (was !== undefined && was.x === p.x && was.y === p.y) faults.push(`${a.n}→${b.n}: ${p.x},${p.y} twice`);
      });
    }
    expect(faults).toEqual([]);
  });
});
