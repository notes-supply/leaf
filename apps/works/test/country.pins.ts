import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { COUNTRY_SEED, partPath, STARTER, stretchPart, townPart, WATERS } from "@sequoia-leaf/country";
import { Held, LAND_CHUNK, type Region, STRETCH } from "@sequoia-leaf/land";
import { inRepo, keptName, keptRegion, keptStretch, keptTown, keptWaters } from "@sequoia-leaf/land/cache";

import { openCountry, type PartsNet } from "../src/country.ts";

/**
 * The country's region on the page, opened from parts fetched as Leaf keeps them, against the same
 * region worked out whole in Bun: the same ground and the same sites over a town and a stretch it
 * stands in. The parts are kept in the repository's `.cache/plans` (worked out where they are not
 * yet: the seed's base about a minute, the town some seconds), as `bun run pins` keeps them.
 */
const TOWN = 1;

/** The town's box, and the stretch its square stands in. */
function where(region: Region): { box: { x0: number; y0: number; x1: number; y1: number }; i: number; j: number } {
  const t = region.layout.towns[TOWN];
  if (t === undefined) throw new Error(`The seed has no town ${TOWN}.`);
  const r = t.home + 200;
  return {
    box: { x0: t.x - r, y0: t.y - r, x1: t.x + r, y1: t.y + r },
    i: Math.floor(t.x / STRETCH),
    j: Math.floor(t.y / STRETCH),
  };
}

/** What a region's land and plan say over a box: its sites with their outlines, and the ground of every fourth chunk each way. */
function seen(region: Region, box: { x0: number; y0: number; x1: number; y1: number }): string[] {
  const { land, layout } = region;
  const sites = layout
    .sitesIn(box.x0, box.y0, box.x1, box.y1)
    .toSorted((a, b) => a.n - b.n)
    .map((p) => `${JSON.stringify(p)} ${Bun.hash(layout.outline(p).box())}`);
  const chunks: string[] = [];
  for (let cy = Math.floor(box.y0 / LAND_CHUNK); cy < box.y1 / LAND_CHUNK; cy += 4)
    for (let cx = Math.floor(box.x0 / LAND_CHUNK); cx < box.x1 / LAND_CHUNK; cx += 4)
      chunks.push(`${cx},${cy} ${Bun.hash(land.chunk(cx, cy))} ${Bun.hash(land.more(cx, cy))}`);
  return [...sites, ...chunks];
}

describe("the country's region on the page", () => {
  test("opened from parts fetched from Leaf, has the same ground and sites as one worked out whole", async () => {
    const keeping = inRepo();
    // The parts as Leaf keeps them: the base and a stretch each on the land as the base alone leaves it.
    const plain = keptRegion(STARTER, COUNTRY_SEED, keeping, false);
    const { box, i, j } = where(plain);
    keptWaters(STARTER, COUNTRY_SEED, keeping);
    keptStretch(STARTER, plain, { i, j }, new Held(plain.land), keeping);
    keptTown(STARTER, keptRegion(STARTER, COUNTRY_SEED, keeping, true), TOWN, keeping);
    const served = new Map(
      [WATERS, "base", townPart(TOWN), stretchPart(i, j)].map((part) => [
        partPath(part),
        join(keeping.dir, keptName(STARTER, COUNTRY_SEED, part, keeping.code)),
      ]),
    );
    const net: PartsNet = {
      get: async (path) => {
        const file = served.get(path);
        return file === undefined ? new Response(null, { status: 404 }) : new Response(readFileSync(file));
      },
      after: (_ms, fn) => queueMicrotask(fn),
    };

    const country = await openCountry(net);
    if (country === null) throw new Error("The country did not open.");
    country.want(box);
    country.want({ x0: i * STRETCH, y0: j * STRETCH, x1: (i + 1) * STRETCH, y1: (j + 1) * STRETCH });
    for (let k = 0; k < 2000 && (country.taking || country.region.layout.townPartKnown(TOWN) === undefined); k++) {
      // oxlint-disable-next-line no-await-in-loop -- a frame at a time, as the page takes parts in.
      await Bun.sleep(0);
      country.work(50);
    }

    const whole = keptRegion(STARTER, COUNTRY_SEED, keeping, true);
    whole.layout.stretchPart(i, j);
    whole.layout.townPart(TOWN);
    const fetched = seen(country.region, box);
    expect(fetched.length).toBeGreaterThan(100);
    expect(fetched.filter((line) => line.startsWith("{")).length).toBeGreaterThan(50);
    expect(fetched).toEqual(seen(whole, box));
  });
});
