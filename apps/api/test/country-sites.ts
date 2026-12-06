/**
 * The country's sites for Leaf's tests, in about a second and with no plan baked: seed 15 with its
 * towns placed, no roads, and four home sites of the capital laid by hand on open ground north of
 * its square, three of 104 by 84 tiles (each holds the guild land out to its second ring) and one of
 * 60 by 48 (the homestead and no more). The stretches round the capital are there, empty: the
 * capital has no second-kind sites. The sites' work runs on the thread that asks (`workHere`).
 */
import { openRegion, Outline, type Parcel, parcelId, placeTowns, type Region, STARTER } from "@sequoia-leaf/land";
import { Effect } from "effect";

import { SiteWork } from "../src/country/site-work.ts";
import { workHere } from "../src/country/sites.ts";

/** A home site of the capital filling its box (`x`, `y`, `w` by `h` tiles), its gate in the middle of its top row. */
function site(x: number, y: number, w: number, h: number): { parcel: Parcel; outline: Outline } {
  const mid = { x: x + Math.floor(w / 2), y: y + Math.floor(h / 2) };
  const outline = new Outline(w, h, Array.from({ length: h }, (_, row) => [row, 0, w]).flat());
  const parcel: Parcel = {
    kind: "home",
    town: 0,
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

/** The test country: opened once, the first time it is asked for. */
const opened: { region: Region | null } = { region: null };
export function testRegion(): Region {
  if (opened.region !== null) return opened.region;
  const region = openRegion(STARTER, 15, { base: (land) => ({ towns: placeTowns(land), roads: [] }), works: false });
  region.layout.addTown({ town: 0, lanes: [], cuts: SITES.map((p) => site(p.x, p.y, p.w, p.h)) });
  for (let j = 6; j <= 9; j++) for (let i = 6; i <= 9; i++) region.layout.addStretch({ i, j, cuts: [] });
  opened.region = region;
  return region;
}

/** The sites' work on the test country, as a test Leaf's `sites` fake (`testLeaf`). */
export const testSites = () => Effect.sync(() => workHere(new SiteWork({ open: testRegion, part: () => null })));
