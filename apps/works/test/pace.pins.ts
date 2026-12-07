/**
 * The furthest town is under a quarter of an hour's drive (the owner, 12-07): from a home site's gate by
 * the capital to every town's square, by the way the pony trap drives it (`placeWay`: the lanes to the
 * roads, the roads between the towns, the other town's lanes), at the trap's paces as they are (core's
 * `PACES` by `driveSeconds`, which Leaf's allowance reads too), the longest is under 15 minutes. On the real plan,
 * every town's part laid, so a change to the roads or to the paces that breaks it is caught here, not by
 * a player. Long: run by name, `bun run pins`.
 */
import { describe, expect, test } from "bun:test";

import { driveSeconds } from "@sequoia-leaf/core";
import { COUNTRY_SEED, placeWay, STARTER, TOWNS } from "@sequoia-leaf/country";
import { keptRegion, keptTown } from "@sequoia-leaf/land/cache";

const REGION = keptRegion(STARTER, COUNTRY_SEED, undefined, true);
for (let t = 0; t < TOWNS; t++) keptTown(STARTER, REGION, t);
const PLAN = REGION.layout;

/** How long a line of points is, in tiles. */
const long = (points: readonly { readonly x: number; readonly y: number }[] | null): number =>
  (points ?? []).reduce((sum, p, k) => {
    const was = points?.[k - 1];
    return was === undefined ? sum : sum + Math.hypot(p.x - was.x, p.y - was.y);
  }, 0);

describe("a drive in the pony trap", () => {
  test("from a home by the capital to the furthest town's square is under 15 minutes at the trap's paces", () => {
    const capital = PLAN.towns.find((t) => t.kind === "metropolis");
    if (capital === undefined) throw new Error("The plan has no capital.");
    const homes = PLAN.sitesIn(capital.x - 700, capital.y - 700, capital.x + 700, capital.y + 700).filter(
      (s) => s.kind === "home" && s.gate !== null,
    );
    const gate = homes[Math.floor(homes.length / 2)]?.gate;
    if (gate === undefined || gate === null) throw new Error("No home site by the capital.");
    const drives = PLAN.towns
      .filter((t) => t.id !== capital.id)
      .map((t) => {
        const way = placeWay(PLAN, gate, { x: t.x, y: t.y });
        const minutes =
          way === null ? null : driveSeconds({ lanes: long(way.out) + long(way.in), roads: long(way.roads) }) / 60;
        return { town: t.id, minutes };
      });
    // Every town has a way, and the furthest by time is under a quarter of an hour.
    expect(drives.filter((d) => d.minutes === null)).toEqual([]);
    const furthest = drives.toSorted((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0))[0];
    expect(furthest?.minutes ?? Number.POSITIVE_INFINITY).toBeLessThan(15);
  });
});
