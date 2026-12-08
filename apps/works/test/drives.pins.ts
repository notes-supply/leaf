/**
 * The pony trap's drives, as a rider has them (the owner's B1 to B3, 12-07): a batch of the random drives
 * (`test/drives.ts`, the seed that found the faults), from roads, lanes, open ground, home sites and river
 * banks to squares, gates and Home, on the real plan with every town's part laid. Twice: on a clock that
 * starves the searches (every slice spent before its turn: a step a frame), and with every search's answer
 * held half a second (landing mid-drive, the trap braking toward the end of the way it has). Both on the
 * batch's own clock (`randomDrives`), so both come out the same on any machine, however loaded.
 *
 * Every drive arrives, and what its rider sees is held (`Rider`): it never stands mid-drive but for a search
 * it waits on, nor for longer than the time it asks for its way on ahead of needing it (`PLAN_AHEAD`, three
 * seconds); once on its way's lanes and roads it never leaves them for more than a quarter of a second but
 * for its last leg to its place; it keeps to its way (how far off it, frames against it), never knocks into
 * anything, and its count of the way left never goes up with no way joined on; and how much faster than its
 * bends allow it goes, how hard it brakes on its way and to stand at its end, and how often it turns round
 * where it stands are held at what they are, each for its reason (`MOST`), so a change that makes any of
 * them worse fails here, not in a playthrough. Long: run by name, `bun run pins`.
 */
import { describe, expect, test } from "bun:test";

import { COUNTRY_SEED, placeWay, STARTER, TOWNS } from "@sequoia-leaf/country";
import { keptRegion, keptTown } from "@sequoia-leaf/land/cache";

import { type Drove, droveWords, randomDrives, ridersSaw } from "./drives.ts";

const REGION = keptRegion(STARTER, COUNTRY_SEED, undefined, true);
for (let t = 0; t < TOWNS; t++) keptTown(STARTER, REGION, t);

/**
 * The seed whose batch of forty found the faults, and its first twelve drives: about a minute a batch.
 * Five of them failed before the trap took the roads (a start refused, four stuck).
 */
const [SEED, DRIVES] = [11, 12];

/**
 * What a rider of these drives may see at most (pixels, frames, seconds, pixels a second, and a second
 * squared), each for its reason:
 * - off its course's own line: 12 px, a corner rounded on an arc within that of its point (`CUT`);
 * - off its way's lanes and roads once on them: a quarter of a second at a stretch, but for its last leg;
 * - against its way, over a bend's pace, knocks, rises of the way left: none;
 * - turns round where it stands: 13, where its way turns back on itself and it stands and turns there, never
 *   looping: 9 at roads that double back on themselves, which the land lays so (road 47 out 22 tiles and back
 *   by 25367,21852, road 47's V by 25547,22136, road 9's comb at its river crossing by 21139,36420); 1 where
 *   two roads leave town 28's square 22 degrees apart; 2 at the middles of towns 20's and 1's squares, gone to
 *   and come back from; and 1 at a corner it stood a hair short of and a way planned afresh behind it;
 * - braking on its way: 1,250, its brake (`DRIVE.brake`, 1,100) as its pace settles;
 * - coming to stand at its end: none, as `Rider.stop` counts it: a slowing from over 90 px/s to a crawl in a
 *   frame, so not a stop from slower than that (the next pull request counts every stop).
 */
const MOST = { off: 12, offLongest: 0.25, turns: 13, brake: 1_250 };

/** What the riders of a batch saw, against what they may. */
function held(ended: readonly Drove[]): void {
  expect(ended.filter((d) => d.ended !== "arrived").map((d) => droveWords(d, true))).toEqual([]);
  expect(ended.length).toBe(DRIVES);
  const r = ridersSaw(ended);
  // Never standing mid-drive but for a search the bar says it waits on, and never longer than it asked for that way ahead.
  expect([r.stood, r.longest <= 3]).toEqual([0, true]);
  expect({ against: r.against, fast: r.fast, bumps: r.bumps, rises: r.rises, stop: r.stop }).toEqual({
    against: 0,
    fast: 0,
    bumps: 0,
    rises: 0,
    stop: 0,
  });
  expect({
    off: r.off <= MOST.off,
    offLongest: r.offLongest <= MOST.offLongest,
    turns: r.turns <= MOST.turns,
    brake: r.brake <= MOST.brake,
  }).toEqual({ off: true, offLongest: true, turns: true, brake: true });
}

describe("the pony trap's random drives", () => {
  test(`all ${DRIVES} of seed ${SEED} arrive as a rider would have them, on a clock that starves every search`, () => {
    held(randomDrives(REGION, { drives: DRIVES, seed: SEED, starve: 2 }));
  });

  test(`all ${DRIVES} arrive as a rider would have them, every answer landing half a second late`, () => {
    held(randomDrives(REGION, { drives: DRIVES, seed: SEED, delay: 0.5 }));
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
