import { SEED } from "@sequoia-leaf/country/ground";
/**
 * The country's sites for Leaf's tests, in about a second and with no plan baked: seed 15 with its
 * towns placed, no roads, and four home sites of the capital laid by hand on open ground north of
 * its square, three of 104 by 84 tiles (each holds the guild land out to its second ring) and one of
 * 60 by 48 (the homestead and no more). The stretches round the capital are there, empty: the
 * capital has no second-kind sites. The sites' work runs on the thread that asks (`workHere`).
 */
import {
  groundsOf,
  openRegion,
  Outline,
  type Parcel,
  parcelId,
  placeTowns,
  type Region,
  type Road,
  STARTER,
  STRETCH,
  type Town,
} from "@sequoia-leaf/land";
import { Effect } from "effect";

import { SiteWork } from "../src/country/site-work.ts";
import { workHere } from "../src/country/sites.ts";

/** A home site of a town (the capital unless said) filling its box (`x`, `y`, `w` by `h` tiles), its gate in the middle of its top row. */
function site(x: number, y: number, w: number, h: number, town = 0): { parcel: Parcel; outline: Outline } {
  const mid = { x: x + Math.floor(w / 2), y: y + Math.floor(h / 2) };
  const outline = new Outline(w, h, Array.from({ length: h }, (_, row) => [row, 0, w]).flat());
  const parcel: Parcel = {
    kind: "home",
    town,
    n: parcelId("home", mid.x, mid.y),
    cut: mid,
    area: w * h,
    hash: 0,
    way: [],
    x,
    y,
    w,
    h,
    gate: { x: mid.x, y },
  };
  return { parcel, outline };
}

/** The capital's home sites that hold the second ring, by name. */
export const A = site(32200, 32600, 104, 84).parcel;
export const B = site(32350, 32600, 104, 84).parcel;
export const C = site(32500, 32600, 104, 84).parcel;
/** The capital's home site that holds the homestead alone. */
export const SMALL = site(32200, 32700, 60, 48).parcel;
export const SITES: readonly Parcel[] = [A, B, C, SMALL];

/** A second-kind site of the country's (no town, no gate) south of the capital's home sites, filling its box. */
function second(): { parcel: Parcel; outline: Outline } {
  const { x, y, w, h } = { x: 32200, y: 32900, w: 160, h: 120 };
  const mid = { x: x + Math.floor(w / 2), y: y + Math.floor(h / 2) };
  const outline = new Outline(w, h, Array.from({ length: h }, (_, row) => [row, 0, w]).flat());
  const parcel: Parcel = {
    kind: "second",
    town: -1,
    n: parcelId("second", mid.x, mid.y),
    cut: mid,
    area: w * h,
    hash: 0,
    way: [],
    x,
    y,
    w,
    h,
    gate: null,
  };
  return { parcel, outline };
}
export const SECOND = second().parcel;

/** The test country: opened once, the first time it is asked for. */
const opened: { region: Region | null; outposts: readonly Parcel[] } = { region: null, outposts: [] };
export function testRegion(): Region {
  if (opened.region !== null) return opened.region;
  const region = openRegion(STARTER, 15, { base: (land) => withRoad(placeTowns(land)), works: false });
  region.layout.addTown({ town: 0, lanes: [], cuts: SITES.map((p) => site(p.x, p.y, p.w, p.h)) });
  // One second-kind site, as the capital offers a yard too large for its home sites: no gate, no town.
  const [si, sj] = [Math.floor(SECOND.x / STRETCH), Math.floor(SECOND.y / STRETCH)];
  for (let j = 6; j <= 9; j++)
    for (let i = 6; i <= 9; i++) region.layout.addStretch({ i, j, cuts: i === si && j === sj ? [second()] : [] });
  opened.region = region;
  opened.outposts = outpostSites(region);
  return region;
}

/** The test country's towns, and one road: straight from the capital's square to the first other town's, for a cart route's length. */
function withRoad(towns: readonly Town[]): { towns: readonly Town[]; roads: Road[] } {
  const [capital, other] = [towns[0], towns.find((t) => t.id > 0)];
  if (capital === undefined || other === undefined) return { towns, roads: [] };
  const points = [
    { x: capital.x, y: capital.y },
    { x: other.x, y: other.y },
  ];
  return { towns, roads: [{ id: 0, from: capital.id, to: other.id, points, crossings: [] }] };
}

/** Ground no outline holds: water, shallows, a rock face, a road. */
const NOT_IN_OUTLINES = new Set([SEED.water, SEED.shallows, SEED.face, SEED.road]);
/**
 * Two home sites of the first town that takes outposts, 104 by 84 tiles near its square where none of
 * their ground is what no outline holds (an outline drawn by hand fills its box); laid in the town's part.
 */
function outpostSites(region: Region): Parcel[] {
  const town = region.layout.towns.find((t) => t.id > 0);
  if (town === undefined) throw new Error("The test country has one town");
  const cuts: ReturnType<typeof site>[] = [];
  for (const [dx, dy] of [150, -250, 350, -450].flatMap((a) => [150, -250, 350, -450].map((b) => [a, b] as const))) {
    const [x, y] = [town.x + dx, town.y + dy];
    if (cuts.length === 2 || !groundsOf(region.land, x, y, 104, 84).every((g) => !NOT_IN_OUTLINES.has(g))) continue;
    cuts.push(site(x, y, 104, 84, town.id));
  }
  if (cuts.length < 2) throw new Error(`No two dry sites near town ${town.id}`);
  region.layout.addTown({ town: town.id, lanes: [], cuts });
  return cuts.map((c) => c.parcel);
}
/** The test country's outpost site, the first of two (`outpostSites`). */
export function OUTPOST(): Parcel {
  testRegion();
  const [first] = opened.outposts;
  if (first === undefined) throw new Error("No outpost site");
  return first;
}
/** The test country's second outpost site, in the same town. */
export function OUTPOST2(): Parcel {
  testRegion();
  const [, other] = opened.outposts;
  if (other === undefined) throw new Error("No second outpost site");
  return other;
}

/** The sites' work on the test country, its second-kind sites offered where `sound` says so. */
export const testSitesSound = (sound: (site: number) => boolean) =>
  Effect.sync(() => workHere(new SiteWork({ open: testRegion, part: () => null }, sound)));
/** The sites' work on the test country, as a test Leaf's `sites` fake (`testLeaf`): its second-kind site offered. */
export const testSites = () => testSitesSound(() => true);
