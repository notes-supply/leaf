/**
 * The country's plan as Leaf and the page both name it (`docs/COUNTRY.md`, sections 5 and 8): the
 * seed, the game its land is made under, which towns are open for homes, the name of every part of
 * the seed's plan, and where a page fetches a part from. Leaf works the parts out and keeps them
 * (`apps/api/src/country`); the page fetches them (`apps/works/src/country.ts`).
 */
import {
  KEPT_KEYS,
  MAP_KINDS,
  mapKey,
  type Parcel,
  partKey,
  type Plan,
  REGION,
  SECOND_REACH,
  STARTER,
  STRETCH,
} from "@sequoia-leaf/land";

export { STARTER };

/**
 * The country's seed, chosen by the survey of seeds 1 to 16 (`packages/land/tools/survey.ts`):
 * a river 89 tiles from the capital's square, and of the capital's 425 home sites 396 hold the
 * guild land out to its second ring and 143 out to its third, with 4 tiles clear of the outline.
 * Frozen at launch (section 3, decision 4).
 */
export const COUNTRY_SEED = 14;

/** The towns open for homes, by number: at launch the capital alone (section 5). */
export const OPEN_TOWNS: readonly number[] = [0];

/** The towns of the seed's plan: the capital is the first. `test/plan.pins.ts` holds it to the base. */
export const TOWNS = 41;

/**
 * Whether a town is open for outposts (`docs/COUNTRY.md` 10): every town but the capital. A page
 * reads this, as Leaf does, and Leaf's outposts' routes answer `town_not_open` for any other.
 */
export const outpostTown = (town: number): boolean => town > 0 && town < TOWNS;

/** Stretches along a side of the land: squares of `STRETCH` tiles, each a part of the plan. */
export const STRETCHES = REGION / STRETCH;

/** The rivers and lakes, which the page opens its land on without working them out. */
export const WATERS = "waters";

/** The towns and the roads between them, which every other part is worked out on. */
export const BASE = "base";

/** The far maps (`map-region`, `map-town`, `map-country`). */
export const MAPS: readonly string[] = MAP_KINDS.map(mapKey);

/** The country's far map at the town's grain: the furthest rungs' own picture. */
export const COUNTRY_MAP = mapKey("country");

/** A town's part (`town-3`): its lanes and home sites. */
export const townPart = (town: number): string => partKey({ town });

/** A stretch's part (`stretch-2-5`): the second and frontier sites of a square of `STRETCH` tiles. */
export const stretchPart = (i: number, j: number): string => partKey({ i, j });

/** Every part of the seed's plan: the waters, the base, the maps, the towns' parts, the land kept round the capital (`land-<k>`) and the stretches' parts, row by row. */
export const PARTS: readonly string[] = [
  WATERS,
  BASE,
  ...MAPS,
  ...Array.from({ length: TOWNS }, (_, town) => townPart(town)),
  ...KEPT_KEYS,
  ...Array.from({ length: STRETCHES * STRETCHES }, (_, k) => stretchPart(k % STRETCHES, Math.floor(k / STRETCHES))),
];

const NAMED = new Set(PARTS);

/** Whether a name is a part of the seed's plan. */
export const isPart = (name: string): boolean => NAMED.has(name);

/**
 * Where a page fetches a part from, beside Leaf's pages: under the plan's mark (`Game.planMark`) and
 * the seed, so that a browser may keep it for good through every release that leaves the plan as it is.
 */
export const partPath = (part: string, mark: number = STARTER.planMark, seed: number = COUNTRY_SEED): string =>
  `/plan/${mark}/${seed}/${part}`;

/** How far a place lies from a stretch along one side, in tiles: 0 within it. */
const apart = (lo: number, at: number): number => Math.max(lo - at, 0, at - (lo + STRETCH));

/**
 * The stretches a town's second-kind sites may lie in, as `[i, j]`: those within `SECOND_REACH` of its
 * square. Leaf lays them to offer the capital's larger sites, and a page fetches them to show them.
 */
export function secondStretches(town: { readonly x: number; readonly y: number }): [number, number][] {
  const out: [number, number][] = [];
  for (let j = 0; j < STRETCHES; j++)
    for (let i = 0; i < STRETCHES; i++)
      if (Math.hypot(apart(i * STRETCH, town.x), apart(j * STRETCH, town.y)) <= SECOND_REACH) out.push([i, j]);
  return out;
}

/**
 * A town's second-kind sites, its larger sites further out: those of the plan's stretches round it
 * (`secondStretches`, laid already) whose cut lies within `SECOND_REACH` of its square, by id.
 */
export function secondSites(layout: Plan, town: { readonly x: number; readonly y: number }): Parcel[] {
  const r = SECOND_REACH;
  return layout
    .sitesIn(town.x - r, town.y - r, town.x + r, town.y + r)
    .filter((p) => p.kind === "second" && Math.hypot(p.cut.x - town.x, p.cut.y - town.y) <= r)
    .toSorted((a, b) => a.n - b.n);
}
