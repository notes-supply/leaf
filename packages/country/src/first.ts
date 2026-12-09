/**
 * A new yard's first land (LAND-2, 12-09): no guild plot is laid. Where the guild land's homestead would lie (`stampOn`
 * for its first ring), the yard plot is grown round the depot as an oval of the guild yard's area, lying along the
 * slope and bending with the ground; the guild yard's things are laid in it, each as far from the depot as on the guild
 * yard. The rest is natural plots (`site.ts`); of them, the first ring is given what the guild land's first ring holds:
 * its clay, sand and resin in their first places (`deposits.ts`), its redwoods, and a stream through a plot that opens
 * no later than the guild land's stream does.
 */
import { hash, vnoise } from "@sequoia-leaf/core/plane.ts";
import { item, LAND, REACH, squared, YARD_PLOT } from "@sequoia-leaf/factory";

import type { FirstRing, YardBed } from "./deposits.ts";
import type { SiteGround } from "./ground.ts";
import { besideOf } from "./grow.ts";
import { type DepositName, DEPOSITS } from "./rule.ts";

/** The guild land's first ring, by id: a new yard's land lies where these and the yard plot would. */
export const HOMESTEAD = LAND.plots.filter((p) => p.ring === 1).map((p) => p.id);

const GUILD_YARD = LAND.plots.find((p) => p.id === YARD_PLOT);
if (GUILD_YARD === undefined) throw new Error("The guild land has no yard plot.");
/** The guild yard plot's tiles: a new yard's grows as many. */
export const YARD_TILES = GUILD_YARD.w * GUILD_YARD.h;
/** The depot's middle from the yard plot's corner on the guild land, as the stamp lays it. */
export const DEPOT_FROM: readonly [number, number] = [LAND.depot[0] - LAND.origin[0], LAND.depot[1] - LAND.origin[1]];

/** Squared tiles from the guild depot to a tile of the guild land. */
const fromDepot = (i: number): number =>
  ((i % LAND.w) - LAND.depot[0]) ** 2 + (Math.floor(i / LAND.w) - LAND.depot[1]) ** 2;
/** The guild land's tiles of plots of a ring. */
const ringTiles = (ring: number): number[] =>
  Array.from(LAND.plot.keys()).filter((i) => LAND.plots[LAND.plot[i] ?? -1]?.ring === ring);

/** The depot's power reach, squared in whole tiles, as the factory reads it. */
const DEPOT_REACH = squared(REACH.depot);

/**
 * Each thing of the guild yard plot: how many tiles, no further from the depot than the furthest of them; and where all
 * of them lie past the depot's power (ore and stone, which the second lesson lights with a pylon), no nearer than the
 * nearest. The furthest out laid first.
 */
export const YARD_BEDS: readonly YardBed[] = DEPOSITS.flatMap((d): YardBed[] => {
  const ds = ringTiles(0)
    .filter((i) => LAND.deposit[i] === item(d))
    .map(fromDepot);
  const near = Math.min(...ds);
  return ds.length === 0 ? [] : [{ d, tiles: ds.length, near: near > DEPOT_REACH ? near : 0, far: Math.max(...ds) }];
}).toSorted((a, b) => b.near - a.near);

/** The guild first ring's things a new yard's first ring is given by construction: all its tiles of each, no further from the depot than its furthest. */
export const FIRST_BEDS: readonly { readonly d: DepositName; readonly tiles: number; readonly far: number }[] = (
  ["sand", "clay", "resin"] as const
).map((d) => {
  const ds = ringTiles(1)
    .filter((i) => LAND.deposit[i] === item(d))
    .map(fromDepot);
  return { d, tiles: ds.length, far: Math.max(...ds) };
});
/** The guild first ring's redwoods. */
export const FIRST_REDWOODS = LAND.trees.filter((t) => LAND.plots[LAND.plot[t[0] ?? -1] ?? -1]?.ring === 1).length;

/** The first step at which the guild land opens a plot with the stream on it: a new yard's stream runs through a plot that opens no later. */
export const STREAM_STEP = Math.min(
  ...LAND.plots
    .filter((p) => p.ring === 1 && ringTiles(1).some((i) => LAND.plot[i] === p.plot && LAND.water[i] === 1))
    .map((p) => p.step),
);
/** The nearest the guild stream runs to the depot, squared: a new yard's runs as near where it can, and never nearer. */
export const STREAM_NEAR = Math.min(
  ...ringTiles(1)
    .filter((i) => LAND.water[i] === 1)
    .map(fromDepot),
);

/**
 * The yard plot's oval: its long half-axis, along the slope's contour, and its short, two to one, its area the guild
 * yard's. Longer than the guild yard's 4 to 3, so its ends reach as far from the depot as the guild yard's corners,
 * where its ore and stone lie.
 */
const LONG = Math.sqrt((YARD_TILES * 2) / Math.PI);
const SHORT = LONG / 2;
/** Tiles each way the slope at the depot is read over. */
const SLOPE = 6;

/**
 * A new yard's yard plot: `YARD_TILES` tiles of the outline round the depot, the depot's nine first, then the tile of
 * least cost beside those taken: its place in an oval along the land's contour, shaken by a noise of the site's own by
 * no more than 15%. So it is one piece, its edge wanders instead of running straight, and its ends always reach past
 * the guild yard's furthest ore and stone (the homestead's box round it is all outline, `stampOn`), whatever the
 * ground: trees on it stay trees.
 */
export function yardPlotOn(g: SiteGround, depot: readonly [number, number], salt: number): number[] {
  const at = (x: number, y: number): number =>
    g.high[Math.max(0, Math.min(g.h - 1, y)) * g.w + Math.max(0, Math.min(g.w - 1, x))] ?? 0;
  const [x0, y0] = depot;
  const [gx, gy] = [at(x0 + SLOPE, y0) - at(x0 - SLOPE, y0), at(x0, y0 + SLOPE) - at(x0, y0 - SLOPE)];
  const turn = gx === 0 && gy === 0 ? hash(x0, y0, salt) * Math.PI : Math.atan2(gy, gx) + Math.PI / 2;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const cost = (i: number): number => {
    const [dx, dy] = [(i % g.w) - x0, Math.floor(i / g.w) - y0];
    const [u, v] = [dx * c + dy * s, dy * c - dx * s];
    const shaken = 0.85 + 0.3 * vnoise((i % g.w) / 4, Math.floor(i / g.w) / 4, salt);
    return ((u / LONG) ** 2 + (v / SHORT) ** 2) * shaken;
  };
  const taken = new Set<number>();
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) taken.add((y0 + dy) * g.w + x0 + dx);
  const edge = new Set<number>();
  const near = new Int32Array(4);
  const reach = (i: number): void => {
    for (const j of besideOf(i, g.w, g.h, near)) if (j >= 0 && g.inside[j] === 1 && !taken.has(j)) edge.add(j);
  };
  taken.forEach(reach);
  while (taken.size < YARD_TILES && edge.size > 0) {
    const next = [...edge].reduce((best, i) =>
      cost(i) < cost(best) || (cost(i) === cost(best) && i < best) ? i : best,
    );
    edge.delete(next);
    taken.add(next);
    reach(next);
  }
  return [...taken];
}

/** A natural plot as a new yard's first ring is chosen from: its ring, step, squared tiles of its middle from the depot, whether it touches the yard plot, and the plots it touches. */
export interface Near {
  readonly ring: number;
  readonly step: number;
  readonly far: number;
  readonly byYard: boolean;
  readonly touch: ReadonlySet<number>;
}

/**
 * Where a new yard's first ring's things go, so each goal of tiers 0 to 3 opens no more plots than on the guild land:
 * the stream, sand and clay on the nearest plot beside the yard plot that opens by the guild stream's step, as the
 * guild's Stream Bend holds its sand and the Clay Bank lies by it; resin on the nearest other plot opening by step 2
 * beside the yard plot or that one (the stream's plot where there is none); a redwood on the stream's plot and on the
 * nearest plot beside the yard plot opening at step 1, and the guild first ring's redwoods over the ring. Gives the
 * stream's plot, and what the ring is given (`FirstRing`).
 */
export function firstRingOn(plots: readonly Near[]): { stream: number; first: FirstRing } {
  const ring = plots
    .flatMap((p, k) => (p.ring === 1 ? [k] : []))
    .toSorted((a, b) => (plots[a]?.far ?? 0) - (plots[b]?.far ?? 0) || a - b);
  const of = (k: number): Near => plots[k] ?? { ring: 0, step: 9, far: 0, byYard: false, touch: new Set() };
  const stream =
    ring.find((k) => of(k).step <= STREAM_STEP && of(k).byYard) ?? ring.find((k) => of(k).step <= STREAM_STEP);
  if (stream === undefined) throw new Error("No plot of the first ring opens by the stream's step.");
  const opener = ring.find((k) => of(k).step <= 1 && of(k).byYard) ?? stream;
  const resin =
    ring.find((k) => k !== stream && of(k).step <= 2 && (of(k).byYard || of(k).touch.has(stream))) ?? stream;
  return {
    stream,
    first: {
      redwoods: [
        { plots: [stream], least: 1 },
        { plots: [opener], least: 1 },
        { plots: ring, least: FIRST_REDWOODS },
      ],
      beds: FIRST_BEDS.map(({ d, tiles, far }) => ({ d, tiles, far, plot: d === "resin" ? resin : stream })),
    },
  };
}
