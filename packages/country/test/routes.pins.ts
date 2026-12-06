/**
 * The route's way and length on the real plan, every town's part laid (`src/routes.ts`): the length
 * the states keep (`routeLength`) the same as it was worked out before the way was (`before`, below,
 * the old code as it stood), and the way (`routeWay`) the walk it is measured along. Long: run by name,
 * `bun run pins`.
 *
 * Which pairs: every pair of sites of one town; and every site against one site of each other town.
 * A length between two towns is three parts, each worked out alone (one site's way, the roads between
 * the towns, the other site's way), so every site's way and every pair of towns met here is every
 * pair's length met. The plan's 5,674 home sites make 32 million pairs; these are a million.
 */
import { describe, expect, test } from "bun:test";

import type { Parcel, Plan } from "@sequoia-leaf/land";
import { keptRegion, keptTown } from "@sequoia-leaf/land/cache";

import {
  along,
  COUNTRY_SEED,
  endWay,
  legsOf,
  meeting,
  pointAlong,
  roadsWay,
  routeLength,
  routeWay,
  STARTER,
  townOfSite,
  TOWNS,
} from "../src/index.ts";

type At = { readonly x: number; readonly y: number };
/** The length as it was worked out before the way was (the old `routes.ts`, but each road measured once, which sums the same). */
function before(plan: Plan, from: number, to: number): number | null {
  const [a, b] = [meeting(plan, from), meeting(plan, to)];
  if (a === null || b === null || from === to) return null;
  if (a.town === b.town) {
    let same = 0;
    while (
      same < a.way.length &&
      same < b.way.length &&
      a.way[same]?.x === b.way[same]?.x &&
      a.way[same]?.y === b.way[same]?.y
    )
      same++;
    const at = Math.max(0, same - 1);
    return Math.ceil(along(a.way.slice(at)) + along(b.way.slice(at)));
  }
  const lengths = plan.roads.map((r) => along(r.points));
  const far = new Map<number, number>([[a.town, 0]]);
  const done = new Set<number>();
  const nearest = (): number => {
    let at = -1;
    for (const [t, d] of far) if (!done.has(t) && (at < 0 || d < (far.get(at) ?? Infinity))) at = t;
    return at;
  };
  for (let at = a.town; at >= 0 && at !== b.town; at = nearest()) {
    done.add(at);
    for (const [k, road] of plan.roads.entries()) {
      const next = road.from === at ? road.to : road.to === at ? road.from : -1;
      const d = (far.get(at) ?? 0) + (lengths[k] ?? 0);
      if (next >= 0 && !done.has(next) && d < (far.get(next) ?? Infinity)) far.set(next, d);
    }
  }
  const roads = far.get(b.town);
  return roads === undefined ? null : Math.ceil(along(a.way) + roads + along(b.way));
}

/** Where a site's claim stands, as the way ends: a home site's gate, any other's middle. */
const doorOf = (p: Parcel): At => p.gate ?? { x: p.x + Math.floor(p.w / 2), y: p.y + Math.floor(p.h / 2) };

const REGION = keptRegion(STARTER, COUNTRY_SEED, undefined, true);
const BY_TOWN: number[][] = Array.from({ length: TOWNS }, (_, t) =>
  keptTown(STARTER, REGION, t).cuts.map((c) => c.parcel.n),
);
const PLAN = REGION.layout;

describe("a route on the real plan", () => {
  test("joins its legs end to end: every road ends on its towns' squares", () => {
    const off = PLAN.roads.flatMap((r) => {
      const [a, b, p, q] = [PLAN.towns[r.from], PLAN.towns[r.to], r.points[0], r.points.at(-1)];
      return a && b && p && q && p.x === a.x && p.y === a.y && q.x === b.x && q.y === b.y ? [] : [r.id];
    });
    expect(off).toEqual([]);
    // Every site's way starts at its town's square, where its town's roads end.
    const sites = BY_TOWN.flat();
    expect(
      sites.filter((n) => {
        const m = meeting(PLAN, n);
        const town = PLAN.towns[townOfSite(PLAN, n)];
        return m === null || town === undefined || m.way[0]?.x !== town.x || m.way[0]?.y !== town.y;
      }),
    ).toEqual([]);
  });

  test("is as long as it was worked out before, and its three legs add up to it: every pair of one town's sites, and every site against each other town", () => {
    const differ: string[] = [];
    let pairs = 0;
    /** One pair: its length as before, and its legs whole tiles adding up to it, between its sites' towns. */
    const check = (a: number, b: number): void => {
      pairs++;
      const length = routeLength(PLAN, a, b);
      if (length !== before(PLAN, a, b)) differ.push(`${a} to ${b}: ${length}`);
      const legged = legsOf(PLAN, a, b);
      const [out, roads, into] = legged?.legs ?? [-1, -1, -1];
      const whole = [out, roads, into].every((n) => Number.isInteger(n) && n >= 0) && out + roads + into === length;
      const towns = legged?.towns[0] === townOfSite(PLAN, a) && legged.towns[1] === townOfSite(PLAN, b);
      if ((legged === null) !== (length === null) || (legged !== null && (!whole || !towns)))
        differ.push(`${a} to ${b}: legs ${JSON.stringify(legged)} for ${length}`);
    };
    for (const sites of BY_TOWN) for (const a of sites) for (const b of sites) check(a, b);
    const firsts = BY_TOWN.map((s) => s[0] ?? -1);
    for (const sites of BY_TOWN)
      for (const a of sites) for (const b of firsts) if (!BY_TOWN[townOfSite(PLAN, b)]?.includes(a)) check(a, b);
    console.log(`${pairs} pairs, ${differ.length} whose length or legs are not as they should be`);
    expect(differ.slice(0, 10)).toEqual([]);
  }, 1_200_000);

  test("has its roads between two towns from the plan's base alone, the same as with every part: every two towns", () => {
    const base = keptRegion(STARTER, COUNTRY_SEED, undefined, false).layout;
    const differ: string[] = [];
    for (let a = 0; a < TOWNS; a++)
      for (let b = 0; b < TOWNS; b++)
        if (JSON.stringify(roadsWay(base, a, b)) !== JSON.stringify(roadsWay(PLAN, a, b))) differ.push(`${a} to ${b}`);
    expect(differ).toEqual([]);
    // An end leg wants its town's part: none from the base alone.
    expect(endWay(base, BY_TOWN[3]?.[0] ?? -1)).toBeNull();
  });

  test("has a way from one door to the other whose length rounds up to the route's, and a point at every part of it", () => {
    const firsts = BY_TOWN.map((s) => s[0] ?? -1);
    const faults: string[] = [];
    let longest = { a: -1, b: -1, length: 0 };
    for (const a of BY_TOWN[0] ?? [])
      for (const b of firsts) {
        const [length, way] = [routeLength(PLAN, a, b), routeWay(PLAN, a, b)];
        if (length === null || way === null) {
          if (length !== null || way !== null) faults.push(`${a} to ${b}: a length or a way alone`);
          continue;
        }
        const [pa, pb] = [PLAN.siteKnown(a), PLAN.siteKnown(b)];
        const [from, to] = [pa && doorOf(pa), pb && doorOf(pb)];
        const ends =
          way[0]?.x === from?.x && way[0]?.y === from?.y && way.at(-1)?.x === to?.x && way.at(-1)?.y === to?.y;
        const long = along(way);
        if (!ends || long > length + 1e-6 || long <= length - 1) faults.push(`${a} to ${b}: ${long} for ${length}`);
        const half = pointAlong(way, 0.5);
        if (!Number.isFinite(half.x) || !Number.isFinite(half.y)) faults.push(`${a} to ${b}: no point half way`);
        if (length > longest.length) longest = { a, b, length };
      }
    expect(faults.slice(0, 10)).toEqual([]);
    const way = routeWay(PLAN, longest.a, longest.b) ?? [];
    const began = performance.now();
    for (let k = 0; k < 20; k++) routeWay(PLAN, longest.a, longest.b);
    const ms = (performance.now() - began) / 20;
    const deltas = JSON.stringify(way.map((p, k) => [p.x - (way[k - 1]?.x ?? 0), p.y - (way[k - 1]?.y ?? 0)]));
    const gz = Bun.gzipSync(new TextEncoder().encode(deltas)).length;
    console.log(
      `the longest from the capital: ${longest.length} tiles, ${way.length} points, worked out in ${ms.toFixed(2)} ms; as deltas ${deltas.length} B, ${gz} B gzipped`,
    );
  }, 600_000);
});
