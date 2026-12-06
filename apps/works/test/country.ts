/**
 * The country's land for the page's tests, in about a second and with no plan baked: seed 15, its
 * towns placed (their squares laid) and, in place of the plan's roads and lanes, three roads laid by
 * hand (one over grass, one over the river east of the capital on a bridge, one through shallows
 * on a ford) and one home site beside the capital with its gate. So every ground the land has, and
 * every join the ground art draws, is on it somewhere (`GROUNDS` says where).
 */

import {
  type Cut,
  openRegion,
  Outline,
  type Parcel,
  parcelId,
  placeTowns,
  type Region,
  type Road,
  STARTER,
} from "@sequoia-leaf/land";

import { G } from "../src/art/country/looks.ts";

export const SEED = 15;

/** A road laid by hand along its points, its stretches from those in `bridges` on a bridge. */
const road = (id: number, points: readonly { x: number; y: number }[], bridges: readonly number[] = []): Road => ({
  id,
  from: 0,
  to: 0,
  points,
  crossings: bridges.map((from) => ({ kind: "bridge" as const, from })),
});

/** A home site of a roughly round outline in a box, its gate in the middle of its top row (the chooser's tests lay one too). */
export function site(x: number, y: number, w: number, h: number): Cut {
  const runs: number[] = [];
  for (let ly = 0; ly < h; ly++) {
    const half = (w / 2) * Math.sqrt(Math.max(0, 1 - ((ly + 0.5 - h / 2) / (h / 2)) ** 2));
    runs.push(ly, Math.round(w / 2 - half), Math.round(w / 2 + half));
  }
  const outline = new Outline(w, h, runs);
  const cut = { x: x + Math.floor(w / 2), y: y + Math.floor(h / 2) };
  const parcel: Parcel = {
    n: parcelId("home", cut.x, cut.y),
    kind: "home",
    town: 0,
    x,
    y,
    w,
    h,
    cut,
    gate: { x: x + Math.floor(w / 2), y },
    way: [],
    area: w * h,
    hash: 0,
  };
  return { parcel, outline };
}

/** The test country: opened once, the first time it is asked for. */
const opened: { region: Region | null } = { region: null };
export function testCountry(): Region {
  opened.region ??= openRegion(STARTER, SEED, {
    base: (land) => ({
      towns: placeTowns(land),
      roads: [
        road(0, [
          { x: 32600, y: 32900 },
          { x: 32662, y: 32900 },
        ]),
        road(
          1,
          [
            { x: 32740, y: 33052 },
            { x: 32780, y: 33052 },
            { x: 32880, y: 33052 },
          ],
          [1],
        ),
        road(2, [
          { x: 29880, y: 29215 },
          { x: 29880, y: 29255 },
        ]),
      ],
    }),
    works: false,
  });
  const region = opened.region;
  if (region.layout.townPartKnown(0) === undefined)
    region.layout.addTown({ town: 0, lanes: [], cuts: [site(32560, 32862, 40, 28)] });
  return region;
}

/**
 * Where each ground is most of a chunk of the page (128 by 96 pixels): its corner in the country's
 * pixels, and the ground. The tests that read them check that it still is.
 */
export const GROUNDS = {
  grass: { x: 32630 * 16, y: 32930 * 16, ground: G.grass },
  trees: { x: 33256 * 16, y: 33208 * 16, ground: G.trees },
  clay: { x: 32808 * 16, y: 32850 * 16, ground: G.clay },
  stone: { x: 32352 * 16, y: 33318 * 16, ground: G.stone },
  water: { x: 32808 * 16, y: 32870 * 16, ground: G.water },
  road: { x: 32620 * 16, y: 32897 * 16, ground: G.road },
  sand: { x: 36264 * 16, y: 27430 * 16, ground: G.sand },
  shallows: { x: 29880 * 16 - 64, y: 29234 * 16, ground: G.shallows },
  marsh: { x: 32816 * 16, y: 32824 * 16, ground: G.marsh },
  rock: { x: 26808 * 16, y: 27686 * 16, ground: G.rock },
  face: { x: 28840 * 16, y: 25382 * 16, ground: G.face },
} as const;

/** Where each join the art draws is in a chunk: a bridge, a ford, the capital's square, a lake's shore, and the test site's gate. */
export const JOINS = {
  bridge: { x: 32800 * 16, y: 33049 * 16 },
  ford: { x: 29876 * 16, y: 29228 * 16 },
  square: { x: 32692 * 16, y: 32828 * 16 },
  shore: { x: 38048 * 16, y: 32818 * 16 },
  gate: { x: 32576 * 16, y: 32858 * 16 },
} as const;
