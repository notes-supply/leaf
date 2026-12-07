/**
 * The pony trap's drives, as a rider has them (the owner's B1 to B3, 12-07): a batch of the random drives
 * (`test/drives.ts`, the seed that found the faults), from roads, lanes, open ground, home sites and river
 * banks to squares, gates and Home, on the real plan with every town's part laid. Twice: on a clock that
 * starves the searches (every slice spent before its turn: a step a frame), and with every search's answer
 * held half a second (landing mid-drive, the trap braking toward the end of the way it has). Both come out
 * the same on any machine.
 *
 * Every drive arrives, and what its rider sees is held (`Rider`): it never stands mid-drive but for a search
 * it waits on, nor for longer than the time it asks for its way on ahead of needing it (`PLAN_AHEAD`, three
 * seconds); it keeps to its way (how far off it, frames against it); and how much faster than its bends
 * allow it goes, how hard it brakes on its way and to stand at its end, how often it turns round where it
 * stands and how often it knocks into something are held at what they are today, so a change that makes
 * any of them worse fails here, not in a playthrough. Long: run by name, `bun run pins`.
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
 * squared). Held at what they are on 12-08, where they are not nil:
 * - off its way: a corner rounded on its arc, 47 px;
 * - against its way: 2 frames, pulling out of a scrape;
 * - turns round where it stands: 6, where its way turns back on itself (a lane's end at a gate);
 * - over a bend's pace: 115, at one corner where it comes out of the last one off its line;
 * - braking on its way: 16,456, drive 2's start in a field, where it knocks on what stands about;
 * - coming to stand: 6,181, its last frame reaching its end part of the way through;
 * - knocks: 12, six of them drive 2's start.
 */
const MOST = { off: 48, against: 2, turns: 6, fast: 116, brake: 16_500, stop: 6_200, bumps: 12 };

/** What the riders of a batch saw, against what they may. */
function held(ended: readonly Drove[]): void {
  expect(ended.filter((d) => d.ended !== "arrived").map((d) => droveWords(d, true))).toEqual([]);
  expect(ended.length).toBe(DRIVES);
  const r = ridersSaw(ended);
  // Never standing mid-drive but for a search the bar says it waits on, and never longer than it asked for that way ahead.
  expect([r.stood, r.longest <= 3]).toEqual([0, true]);
  expect({
    off: r.off <= MOST.off,
    against: r.against <= MOST.against,
    turns: r.turns <= MOST.turns,
    fast: r.fast <= MOST.fast,
    brake: r.brake <= MOST.brake,
    stop: r.stop <= MOST.stop,
    bumps: r.bumps <= MOST.bumps,
  }).toEqual({ off: true, against: true, turns: true, fast: true, brake: true, stop: true, bumps: true });
}

describe("the pony trap's random drives", () => {
  test(`all ${DRIVES} of seed ${SEED} arrive as a rider would have them, on a clock that starves every search`, () => {
    held(randomDrives(REGION, { drives: DRIVES, seed: SEED, starve: 2 }));
  });

  test(`all ${DRIVES} arrive as a rider would have them, every answer landing half a second late`, () => {
    held(randomDrives(REGION, { drives: DRIVES, seed: SEED, delay: 0.5 }));
  });

  // The plan's own lines double back on themselves in places (a 24-tile spike), which the trap drives over (`unspiked`,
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
