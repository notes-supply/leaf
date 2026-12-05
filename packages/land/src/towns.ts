/**
 * The towns of a region, placed by its seed where the land suits them: the metropolis near the
 * middle, as the first town was, and between 24 and 40 smaller towns on calm ground, at least
 * `SPACING` tiles apart and none within `SEA_CLEAR` tiles of the sea's edge unless it is a harbour,
 * meant to be on it. A town's square and the pictures round it stand on open ground already: it
 * clears nothing (`siteOpen`, counted tile by tile). Each records the kind of ground it chose (a
 * river crossing, a harbour, a wood's edge, the foot of the hills, open country); a later step makes
 * them look it. A town keeps ground of its own to grow on (`ground`), and its home parcels lie
 * within `home` of its square. Whether every town can be reached by road is the roads' to say
 * (`plan.ts` drops one that cannot).
 *
 * The land's parts owe nothing to the towns, so towns are placed by them before the land is told
 * where they stand (`Land.setTowns`).
 */
import { P } from "./cover.ts";
import { type Land, LAND_CHUNK } from "./land.ts";
import { apart, cosine, hash, sine } from "./noise.ts";
import { broad, MID, REGION } from "./relief.ts";
import { SMALL_TOWN, TOWN } from "./town.ts";
import { CELL, noRiver } from "./waters.ts";

/** The metropolis first. */
export const TOWN_KINDS = ["metropolis", "crossing", "harbour", "wood-edge", "hills", "open"] as const;
export type TownKind = (typeof TOWN_KINDS)[number];

/** The metropolis is 0; its square's middle is in tiles. */
export interface Town {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly kind: TownKind;
  /** No parcel lies within it. */
  readonly ground: number;
  /** At most. */
  readonly home: number;
  /** Tiles. */
  readonly square: readonly [number, number];
}

/** What each size of town keeps: its own ground, how far its home parcels reach, its square, and the box its square and pictures stand in (half sizes, tiles). */
export const TOWN_SIZES = {
  metropolis: { ground: 500, home: 2500, square: TOWN.square, site: [22, 16] },
  small: { ground: 250, home: 1500, square: SMALL_TOWN.square, site: [14, 11] },
} as const;

/** How far apart smaller towns stand at least, and how far from the metropolis (its home parcels and theirs never meet). */
export const SPACING = 4000;
const FROM_METROPOLIS = 4600;
/** Tiles; and how near it a harbour is. */
const SEA_CLEAR = 600;
const HARBOUR_SEA = 450;
/** How many smaller towns a region has at most, and at least. */
export const TOWNS_MOST = 40;
export const TOWNS_LEAST = 24;
/** Each set aside in its square. */
const LOOK_EVERY = 1400;
/** The most of a town's square and the ground its pictures stand on that may be wood: single trees in a meadow. */
const WOOD_MOST = 0.06;
/** How rough the ground round a town's square may be at most (`roughness`): under a level. */
const ROUGH_MOST = 0.02;
/** Tiles. */
const RIVER_CLEAR = 60;
/** How far from the region's edge no town stands. */
const EDGE_CLEAR = 2400;
/** Of the points looked at in a smaller town's country (`countryFit`), how many are land homes may lie on at least (open ground, wood or a bank), and how many open ground. */
const COUNTRY_LAND = 0.55;
const COUNTRY_OPEN = 0.2;

/** And how near the sea it is and how calm (less is calmer). */
interface Candidate {
  readonly x: number;
  readonly y: number;
  /** `seaNear`. */
  readonly sea: number;
  readonly rough: number;
}

/**
 * Whether a town's square and the pictures round it would stand on open ground, every tile of the
 * box `half` tiles either way from `x`, `y` counted: no water and no rock face, and wood (a single
 * tree in a meadow) on no more than `WOOD_MOST` of it.
 */
export function siteOpen(land: Land, x: number, y: number, half: readonly [number, number]): boolean {
  const [x0, y0, x1, y1] = [x - half[0], y - half[1], x + half[0], y + half[1]];
  const parts = new Uint8Array(LAND_CHUNK * LAND_CHUNK);
  let woods = 0;
  for (let cy = Math.floor(y0 / LAND_CHUNK); cy <= Math.floor(y1 / LAND_CHUNK); cy++)
    for (let cx = Math.floor(x0 / LAND_CHUNK); cx <= Math.floor(x1 / LAND_CHUNK); cx++) {
      land.partsOf(cx, cy, parts);
      for (let ty = Math.max(y0, cy * LAND_CHUNK); ty <= Math.min(y1, cy * LAND_CHUNK + LAND_CHUNK - 1); ty++)
        for (let tx = Math.max(x0, cx * LAND_CHUNK); tx <= Math.min(x1, cx * LAND_CHUNK + LAND_CHUNK - 1); tx++) {
          const part = parts[(ty - cy * LAND_CHUNK) * LAND_CHUNK + (tx - cx * LAND_CHUNK)];
          if (part === P.water || part === P.shallows || part === P.face) return false;
          if (part === P.wood) woods++;
        }
    }
  return woods <= WOOD_MOST * (x1 - x0 + 1) * (y1 - y0 + 1);
}

/**
 * How rough the ground round a place is, by its smooth height at 13 points out to `reach` tiles (the
 * highest less the lowest), or infinite where one of them is water or a rock face: where a town's
 * square may stand only if it is under a level.
 */
function roughness(land: Land, x: number, y: number, reach: number): number {
  const points = Array.from({ length: 13 }, (_, k) => {
    const r = k === 0 ? 0 : k <= 6 ? reach / 2 : reach;
    const a = (k * Math.PI * 2) / 6 + (k > 6 ? 0.5 : 0);
    return [Math.round(x + cosine(a) * r), Math.round(y + sine(a) * r)] as const;
  });
  const heights = points.map(([px, py]) => land.smooth(px, py));
  const rough = Math.max(...heights) - Math.min(...heights);
  // The parts are dearer to read: only where the ground is calm enough to look further.
  if (rough >= ROUGH_MOST) return rough;
  for (const [px, py] of points) {
    const part = land.partAlone(px, py);
    if (part === P.water || part === P.shallows || part === P.face) return Infinity;
  }
  return rough;
}

/** The metropolis: on the first calm place met going out from the middle, ring by ring, each ring from a turn of its own, whose square stands on open ground. */
function metropolis(land: Land): Town {
  const size = TOWN_SIZES.metropolis;
  for (let ring = 0; ring < 40; ring++) {
    const count = Math.max(1, ring * 6);
    const turn = hash(ring, 1, land.seed + 90) * Math.PI * 2;
    for (let k = 0; k < count; k++) {
      const a = turn + (k * Math.PI * 2) / count;
      const [x, y] = [Math.round(MID + cosine(a) * ring * 96), Math.round(MID + sine(a) * ring * 96)];
      if (!clearOfWater(land, x, y) || roughness(land, x, y, 80) >= ROUGH_MOST || !siteOpen(land, x, y, size.site))
        continue;
      return { id: 0, x, y, kind: "metropolis", ground: size.ground, home: size.home, square: size.square };
    }
  }
  return { id: 0, x: MID, y: MID, kind: "metropolis", ground: size.ground, home: size.home, square: size.square };
}

/** No lake's squares come to it and no river's channel within `RIVER_CLEAR` tiles. */
function clearOfWater(land: Land, x: number, y: number): boolean {
  const { waters } = land;
  if (waters.lakeNear(x - 1, y - 1, x + 2, y + 2)) return false;
  const river = noRiver();
  const list = waters.near(Math.floor(x / CELL), Math.floor(y / CELL));
  return list === undefined || !waters.nearest(x, y, list, river) || river.u > RIVER_CLEAR;
}

/**
 * How near the sea's edge a place is, in tiles, by the broad height on rings round it out to
 * `SEA_CLEAR` (a ring a hundred tiles further each time, 48 points on each): the first ring with a
 * point below the sea; infinite where none is.
 */
function seaNear(seed: number, x: number, y: number): number {
  for (let r = 100; r <= SEA_CLEAR; r += 100)
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      if (broad(x + cosine(a) * r, y + sine(a) * r, seed) < 0) return r;
    }
  return Infinity;
}

/**
 * The kind of ground a place would choose (`TOWN_KINDS`): a harbour by the sea, a crossing where a
 * river runs within 400 tiles, the foot of the hills where the broad height rises by over seven
 * levels within 1,500 tiles, a wood's edge where between a quarter and three quarters of the ground within
 * 400 tiles is wood, and open country else.
 */
function kindAt(land: Land, x: number, y: number, sea: number): TownKind {
  if (sea <= HARBOUR_SEA) return "harbour";
  const river = noRiver();
  const list = land.waters.near(Math.floor(x / CELL), Math.floor(y / CELL));
  if (list !== undefined && land.waters.nearest(x, y, list, river) && river.u < 400) return "crossing";
  const here = broad(x, y, land.seed);
  let [woods, looked, rise] = [0, 0, 0];
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    rise = Math.max(rise, broad(x + cosine(a) * 1500, y + sine(a) * 1500, land.seed) - here);
    for (const r of [200, 400]) {
      const part = land.partAlone(Math.round(x + cosine(a) * r), Math.round(y + sine(a) * r));
      if (part !== P.water && part !== P.shallows) [woods, looked] = [woods + (part === P.wood ? 1 : 0), looked + 1];
    }
  }
  if (rise > 0.15) return "hills";
  const share = looked > 0 ? woods / looked : 0;
  return share > 0.25 && share < 0.75 ? "wood-edge" : "open";
}

/** The first of three places in one square of the search (`LOOK_EVERY`) where a smaller town might stand (`candidateAt`), or null where none suits. */
function candidateIn(land: Land, metro: Town, i: number, j: number): Candidate | null {
  for (let k = 0; k < 3; k++) {
    const x = Math.round((i + 0.15 + 0.7 * hash(i * 3 + k, j, land.seed + 91)) * LOOK_EVERY);
    const y = Math.round((j + 0.15 + 0.7 * hash(i * 3 + k, j, land.seed + 92)) * LOOK_EVERY);
    const c = candidateAt(land, metro, x, y);
    if (c !== null) return c;
  }
  return null;
}

/** A smaller town at a place, if one might stand there: on calm land clear of the region's edge, the metropolis, water and (but as a harbour) the sea. */
function candidateAt(land: Land, metro: Town, x: number, y: number): Candidate | null {
  if (x < EDGE_CLEAR || y < EDGE_CLEAR || x > REGION - EDGE_CLEAR || y > REGION - EDGE_CLEAR) return null;
  if (apart(x - metro.x, y - metro.y) < FROM_METROPOLIS || broad(x, y, land.seed) < 0.03) return null;
  const sea = seaNear(land.seed, x, y);
  // By the sea only as a harbour, whose own square stands well back from the water.
  if (sea < SEA_CLEAR && (sea > HARBOUR_SEA || sea < 200)) return null;
  if (!clearOfWater(land, x, y)) return null;
  const rough = roughness(land, x, y, 60);
  if (rough >= ROUGH_MOST) return null;
  return { x, y, sea, rough: rough + hash(x, y, land.seed + 93) * 0.002 };
}

/**
 * Whether a smaller town's country is land its home parcels may lie on: of 72 points on three rings
 * between its own ground and the reach of its home parcels (each ring from a turn of its own), at
 * least `COUNTRY_LAND` open ground, wood or a bank, and `COUNTRY_OPEN` open ground; not bare rock
 * high up, nor mostly water.
 */
function countryFit(land: Land, x: number, y: number): boolean {
  const size = TOWN_SIZES.small;
  let [fit, open] = [0, 0];
  for (let ring = 0; ring < 3; ring++) {
    const r = size.ground + 150 + ((size.home - size.ground - 300) * ring) / 2;
    const turn = hash(x, y + ring, land.seed + 94) * Math.PI * 2;
    for (let k = 0; k < 24; k++) {
      const a = turn + (k / 24) * Math.PI * 2;
      const part = land.partAlone(Math.round(x + cosine(a) * r), Math.round(y + sine(a) * r));
      if (part === P.open) open++;
      if (part === P.open || part === P.wood || part === P.bank) fit++;
    }
  }
  return fit >= COUNTRY_LAND * 72 && open >= COUNTRY_OPEN * 72;
}

/**
 * The region's towns: the metropolis, then smaller towns chosen among the places that suit, the
 * calmest first, each at least `SPACING` from every other and `FROM_METROPOLIS` from the metropolis,
 * whose square stands on open ground and whose country homes may lie on (`countryFit`), up to
 * `TOWNS_MOST`. Given towns to `keep` (the metropolis first) and places to `avoid` (towns no road
 * reached), it adds to the kept ones the same way, nowhere near those. Numbered in the order they were chosen.
 */
export function placeTowns(
  land: Land,
  given: { readonly keep: readonly Town[]; readonly avoid: readonly Town[] } | null = null,
): Town[] {
  const metro = given?.keep[0] ?? metropolis(land);
  const found: Candidate[] = [];
  for (let j = 0; j * LOOK_EVERY < REGION; j++)
    for (let i = 0; i * LOOK_EVERY < REGION; i++) {
      const c = candidateIn(land, metro, i, j);
      if (c !== null) found.push(c);
    }
  const towns: Town[] = given === null ? [metro] : [...given.keep];
  const size = TOWN_SIZES.small;
  for (const c of found.toSorted((a, b) => a.rough - b.rough)) {
    if (towns.length > TOWNS_MOST) break;
    if (towns.some((t) => apart(t.x - c.x, t.y - c.y) < (t.id === 0 ? FROM_METROPOLIS : SPACING))) continue;
    if (given?.avoid.some((t) => apart(t.x - c.x, t.y - c.y) < SPACING)) continue;
    if (!siteOpen(land, c.x, c.y, size.site) || !countryFit(land, c.x, c.y)) continue;
    const kind = kindAt(land, c.x, c.y, c.sea);
    towns.push({ id: towns.length, x: c.x, y: c.y, kind, ground: size.ground, home: size.home, square: size.square });
  }
  return towns;
}
