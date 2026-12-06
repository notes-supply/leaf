/**
 * The home sites of a town as the chooser tells of them (`docs/COUNTRY.md` 5 and 6): what the plan
 * says of each (`SiteFacts`: its number in the town, its box and size, how far it is from the square
 * by lane and road, how much water lies by it and wood in it, who is next door), and what the map
 * marks on each for this player (`Mark`): free, somebody's (with their name), unable to hold the
 * player's yard (and why, in a few words), or still being worked out.
 *
 * A site's number is its place among the town's home sites, the nearest the square by road first:
 * the plan is frozen at launch, so "site 37" is the same site for everybody, for good. Water and wood
 * are read from the town's far map (`packages/land`'s `map-town`, a texel for every 16 tiles), which
 * the chooser draws anyway: no tile of the land is worked out for them.
 */
import { CLEAR } from "@sequoia-leaf/country";
import { SEED } from "@sequoia-leaf/country/ground";
import { LAND } from "@sequoia-leaf/factory";
import { mapGrounds, type MapShape, type Outline, type Parcel, STARTER, TEXEL } from "@sequoia-leaf/land";

import type { Choice, Claimed } from "./routes.ts";

/** What the plan says of a home site. */
export interface SiteFacts {
  /** Its id in the plan, which Leaf's routes name it by. */
  readonly site: number;
  /** Its number in the town, from 1: the nearest the square by road first. */
  readonly number: number;
  /** Its name ("Heron Bank": `siteNames` in `packages/country`), or "Site 37" where the town's map has not come. */
  readonly name: string;
  /** Its box in tiles, from the country's corner. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** How many tiles its outline holds. */
  readonly area: number;
  /** Tiles from its gate to the town's square along lanes and roads. */
  readonly road: number;
  /** Texels of water and shallows on the town's map within `WATER_REACH` texels of its box. */
  readonly water: number;
  /** How much of its box is wood on the town's map, 0 to 1. */
  readonly wood: number;
  /** The sites next door, by id, the nearest first. */
  readonly next: readonly number[];
  /** Whether it is one of the larger sites further out (the plan's second kind), offered a yard few home sites hold. */
  readonly larger: boolean;
}

/** Texels round a site's box the water by it is counted in: 48 tiles. */
const WATER_REACH = 3;
/** Tiles apart two sites' outlines may be and still be next door: a lane between them. */
const NEXT_DOOR = 32;
/** At most, the sites next door that are told. */
const NEXT_MOST = 6;

/** The town map's parts, by the ground each is drawn as: which are water, and which wood. */
const GROUNDS = mapGrounds(STARTER.land.parts);
const isWater = (texel: number): boolean => {
  const g = GROUNDS[texel & TEXEL.parts];
  return g === SEED.water || g === SEED.shallows;
};
const isWood = (texel: number): boolean => GROUNDS[texel & TEXEL.parts] === SEED.trees;

/** The town's map as the facts read it: its texels and how it lies. */
export interface TownMap {
  readonly texels: Uint8Array;
  readonly shape: MapShape;
}

/** Counts the texels of a box of tiles (grown by `grow` texels) that `is` holds for, and how many it has. */
function countIn(map: TownMap, p: Parcel, grow: number, is: (t: number) => boolean): { n: number; of: number } {
  const { side, tiles, x0, y0 } = map.shape;
  const i0 = Math.max(0, Math.floor((p.x - x0) / tiles) - grow);
  const j0 = Math.max(0, Math.floor((p.y - y0) / tiles) - grow);
  const i1 = Math.min(side, Math.ceil((p.x + p.w - x0) / tiles) + grow);
  const j1 = Math.min(side, Math.ceil((p.y + p.h - y0) / tiles) + grow);
  let n = 0;
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (is(map.texels[j * side + i] ?? 0)) n++;
  return { n, of: Math.max(1, (i1 - i0) * (j1 - j0)) };
}

/** Each row's first and last tile across, of an outline, from the country's corner; empty rows none. */
function extentsOf(p: Parcel, o: Outline): Int32Array {
  const ext = new Int32Array(o.h * 2).fill(-1);
  o.walk((ly, x0, x1) => {
    const k = ly * 2;
    ext[k] = ext[k] === -1 ? p.x + x0 : Math.min(ext[k] ?? 0, p.x + x0);
    ext[k + 1] = Math.max(ext[k + 1] ?? 0, p.x + x1);
  });
  return ext;
}

/** Whether two sites' outlines come within `NEXT_DOOR` tiles of each other, row by row. */
function nextDoor(a: Parcel, ea: Int32Array, b: Parcel, eb: Int32Array): boolean {
  for (let ly = 0; ly < a.h; ly++) {
    const [ax0, ax1] = [ea[ly * 2] ?? -1, ea[ly * 2 + 1] ?? -1];
    if (ax0 < 0) continue;
    const y = a.y + ly;
    for (let yb = Math.max(b.y, y - NEXT_DOOR); yb <= Math.min(b.y + b.h - 1, y + NEXT_DOOR); yb++) {
      const k = (yb - b.y) * 2;
      const [bx0, bx1] = [eb[k] ?? -1, eb[k + 1] ?? -1];
      if (bx0 >= 0 && Math.max(bx0 - ax1, ax0 - bx1) <= NEXT_DOOR) return true;
    }
  }
  return false;
}

/** How far apart two boxes lie, in tiles: 0 where they touch or overlap. */
const boxGap = (a: Parcel, b: Parcel): number =>
  Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w), a.y - (b.y + b.h), b.y - (a.y + a.h));

const middleApart = (a: Parcel, b: Parcel): number =>
  Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2);

/** Tiles from a site's gate to its town's square, along its way; straight to the square where it has none. */
const roadOf = (p: Parcel, square: { readonly x: number; readonly y: number }): number =>
  p.way.length > 0
    ? Math.round(p.way.reduce((s, w) => s + w.length, 0))
    : Math.round(Math.hypot(p.x + p.w / 2 - square.x, p.y + p.h / 2 - square.y));

/**
 * What the plan says of each home site of a town: its parcels, each one's outline, the town's square,
 * its map (none while it has not come: no water or wood then) and the sites' names.
 */
export function townFacts(
  sites: readonly Parcel[],
  outline: (p: Parcel) => Outline,
  square: { readonly x: number; readonly y: number },
  map: TownMap | null,
  names: ReadonlyMap<number, string> = new Map(),
): SiteFacts[] {
  const ext = sites.map((p) => extentsOf(p, outline(p)));
  const order = sites
    .map((p, k) => ({ p, k, road: roadOf(p, square) }))
    .toSorted((a, b) => a.road - b.road || a.p.n - b.p.n);
  return order
    .map(({ p, k, road }, place): SiteFacts => {
      const next = sites
        .flatMap((q, j) =>
          j !== k && boxGap(p, q) <= NEXT_DOOR && nextDoor(p, ext[k] ?? new Int32Array(), q, ext[j] ?? new Int32Array())
            ? [q]
            : [],
        )
        .toSorted((a, b) => middleApart(p, a) - middleApart(p, b))
        .slice(0, NEXT_MOST)
        .map((q) => q.n);
      const wood = map === null ? { n: 0, of: 1 } : countIn(map, p, 0, isWood);
      return {
        site: p.n,
        number: place + 1,
        name: names.get(p.n) ?? `Site ${place + 1}`,
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
        area: p.area,
        road,
        water: map === null ? 0 : countIn(map, p, WATER_REACH, isWater).n,
        wood: wood.n / wood.of,
        next,
        larger: p.kind === "second",
      };
    })
    .toSorted((a, b) => a.number - b.number);
}

/** What the map marks on a site for this player. */
export type Mark =
  | { readonly is: "free" }
  | { readonly is: "taken"; readonly name: string | null }
  | { readonly is: "cannot"; readonly why: string }
  | { readonly is: "coming" }
  | { readonly is: "yours" };

/** The box the plots a yard has reached and its homestead make on the guild land, in tiles: what a site must hold, with `CLEAR` all round. */
export function reachBox(reached: readonly string[]): { readonly w: number; readonly h: number } {
  const held = LAND.plots.filter((p) => p.ring <= 1 || reached.includes(p.id));
  const x0 = Math.min(...held.map((p) => p.x));
  const y0 = Math.min(...held.map((p) => p.y));
  const x1 = Math.max(...held.map((p) => p.x + p.w));
  const y1 = Math.max(...held.map((p) => p.y + p.h));
  return { w: x1 - x0, h: y1 - y0 };
}

/** Why a site does not hold a yard whose plots make this box, in a few words: its width, its length, or its shape. */
export function whyNot(site: Pick<SiteFacts, "w" | "h">, box: { readonly w: number; readonly h: number }): string {
  if (site.w < box.w + 2 * CLEAR) return "Your yard is too wide for this site, east to west.";
  if (site.h < box.h + 2 * CLEAR) return "Your yard is too long for this site, north to south.";
  return "This site's shape leaves no room for your yard.";
}

/** Who holds each site Leaf says is held: a claim is a claim, its holder's name only what is written on it (null where Leaf does not say). */
export const heldBy = (claims: readonly Claimed[]): ReadonlyMap<number, string | null> =>
  new Map(claims.map((c) => [c.site, c.name]));

/**
 * The marks of a town's sites: from Leaf's word on which the player may take (`choices`; none while
 * it is being worked out, when every site not known to be somebody's is "coming") and the town's
 * claims with their owners' names. A site Leaf did not list is no home of the player's town (a
 * second-kind site is listed apart), and is marked as the claims say.
 */
export function marksOf(
  facts: readonly SiteFacts[],
  choices: readonly Choice[] | null,
  claims: readonly Claimed[],
  box: { readonly w: number; readonly h: number },
): Map<number, Mark> {
  const owners = heldBy(claims);
  const said = new Map((choices ?? []).map((c) => [c.site, c]));
  const marks = new Map<number, Mark>();
  for (const f of facts) {
    const c = said.get(f.site);
    const owner = owners.get(f.site);
    if (c?.yours === true) marks.set(f.site, { is: "yours" });
    else if (owner !== undefined || c?.free === false) marks.set(f.site, { is: "taken", name: owner ?? null });
    else if (choices === null) marks.set(f.site, { is: "coming" });
    else if (c === undefined) marks.set(f.site, { is: "cannot", why: "This site is not offered to you." });
    else if (!c.holds) marks.set(f.site, { is: "cannot", why: whyNot(f, box) });
    else marks.set(f.site, { is: "free" });
  }
  return marks;
}
