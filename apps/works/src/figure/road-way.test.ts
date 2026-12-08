/**
 * The way by lanes and roads between two places of the country (`@sequoia-leaf/country`, `placeWay`):
 * what the pony trap drives, and what a card that offers a drive counts. One way for its three readers:
 * between two sites it is a cart's route (`routeLegs`) from where the trap meets the lanes on; between
 * towns it takes the roads between them, not only the far town's own; beside a road it goes on along
 * it rather than back to a square; and where the far town's part has not come, it ends at its square.
 */
import { describe, expect, test } from "bun:test";

import { meeting, type PlaceWay, placeWay, routeLegs } from "@sequoia-leaf/country";
import type { Solid } from "@sequoia-leaf/factory";

import { routeCountry } from "../../test/route-country.ts";
import { roadStops } from "./route.ts";

/** Nothing in the way; and the middle of a tile, in the page's pixels. */
const OPEN: Solid = { version: () => 0, at: () => null };
const px = (t: { x: number; y: number }): { x: number; y: number } => ({ x: t.x * 16 + 8, y: t.y * 16 + 8 });

/** Whether two points are the same one. */
const same = (p: { x: number; y: number } | undefined, q: { x: number; y: number } | undefined): boolean =>
  p !== undefined && q !== undefined && p.x === q.x && p.y === q.y;

/** Whether each leg begins where the one before it ends. */
function joined(w: PlaceWay): boolean {
  return same(w.out.at(-1), w.roads[0]) && (w.in === null || same(w.roads.at(-1), w.in[0]));
}

describe("the way by lanes and roads between two places", () => {
  test("between a site and a site, it is a cart's route from where the trap meets the lanes on", () => {
    const rc = routeCountry(100);
    const plan = rc.region.layout;
    const door = plan.siteKnown(rc.home)?.gate;
    if (door === undefined || door === null) throw new Error("No gate");
    const way = placeWay(plan, door, rc.away);
    const route = routeLegs(plan, rc.home, rc.away);
    expect(way).not.toBeNull();
    expect(route).not.toBeNull();
    if (way === null || route === null) return;
    expect(joined(way)).toBe(true);
    expect(way.roads).toEqual(route.roads);
    expect(way.in).toEqual(route.in);
  });

  test("between towns joined only through a third, it takes the roads between them, into the far town to the site", () => {
    const rc = routeCountry(100);
    rc.addFar();
    const plan = rc.region.layout;
    const [capital, other, third] = [plan.roads[0]?.from, plan.roads[0]?.to, plan.roads[1]?.to].map(
      (n) => plan.towns[n ?? -1],
    );
    if (capital === undefined || other === undefined || third === undefined) throw new Error("No towns");
    const way = placeWay(plan, { x: other.x + 30, y: other.y }, rc.far);
    expect(way).not.toBeNull();
    if (way === null) return;
    expect(joined(way)).toBe(true);
    expect(way.towns).toEqual([other.id, third.id]);
    // By the capital's square, the one town both roads meet.
    expect(way.roads.some((p) => p.x === capital.x && p.y === capital.y)).toBe(true);
    expect(way.in).toEqual(meeting(plan, rc.far)?.way ?? null);
  });

  test("where the far town's part has not come, it ends at that town's square, to be looked on from there", () => {
    const rc = routeCountry(100);
    const plan = rc.region.layout;
    const third = plan.towns[plan.roads[1]?.to ?? -1];
    if (third === undefined) throw new Error("No third town");
    const way = placeWay(
      plan,
      { x: (plan.towns[0]?.x ?? 0) + 10, y: plan.towns[0]?.y ?? 0 },
      { x: third.x + 40, y: third.y },
    );
    expect(way?.in).toBeNull();
    expect(way?.roads.at(-1)).toEqual({ x: third.x, y: third.y });
  });

  test("through a town, the trap's stops cross its square from the road in to the road out: its middle, by its well, is no stop", () => {
    const rc = routeCountry(100);
    const plan = rc.region.layout;
    const [capital, other, third] = [plan.roads[0]?.from, plan.roads[0]?.to, plan.roads[1]?.to].map(
      (n) => plan.towns[n ?? -1],
    );
    if (capital === undefined || other === undefined || third === undefined) throw new Error("No towns");
    rc.addFar();
    // From beside the other town to beside the third, by the capital's square.
    const way = roadStops(rc.region, OPEN, px({ x: other.x + 30, y: other.y }), px({ x: third.x + 40, y: third.y }));
    const middle = px(capital);
    const near = (way?.stops ?? []).map((p) => Math.hypot(p.x - middle.x, p.y - middle.y));
    // It passes the square, within four tiles of its middle; the middle itself, where the roads end, is not one of its stops.
    expect(Math.min(...near)).toBeLessThan(4 * 16);
    expect(Math.min(...near)).toBeGreaterThan(4);
  });

  test("from beside a road between two towns, it goes on along that road, never back to a square and out again", () => {
    const rc = routeCountry(100);
    const plan = rc.region.layout;
    const road = plan.roads[0];
    const [a, b] = [road?.points[0], road?.points.at(-1)];
    if (road === undefined || a === undefined || b === undefined) throw new Error("No road");
    const mid = { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) + 20 };
    const way = placeWay(plan, mid, rc.away);
    expect(way).not.toBeNull();
    if (way === null) return;
    expect(joined(way)).toBe(true);
    // Not by the capital's square, which lies behind it.
    expect(way.out.concat(way.roads).some((p) => p.x === a.x && p.y === a.y)).toBe(false);
    // And back the other way, to the capital's own site: not by the other town's square.
    const home = placeWay(plan, mid, rc.home);
    expect(home?.out.concat(home.roads).some((p) => p.x === b.x && p.y === b.y)).toBe(false);
  });

  test("to a place beside a road, it leaves the road where it comes nearest the place, never passing it to come back", () => {
    const rc = routeCountry(100);
    const plan = rc.region.layout;
    const road = plan.roads[0];
    const [a, b] = [road?.points[0], road?.points.at(-1)];
    if (road === undefined || a === undefined || b === undefined) throw new Error("No road");
    // Three tiles beside the road, a third of the way along it from the capital; from the capital's square.
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const long = Math.hypot(dx, dy);
    const beside = { x: Math.round(a.x + dx / 3 - (dy / long) * 3), y: Math.round(a.y + dy / 3 + (dx / long) * 3) };
    const [from, to] = [px({ x: a.x + Math.round(dx / long) * 4, y: a.y + Math.round(dy / long) * 4 }), px(beside)];
    const stops = roadStops(rc.region, OPEN, from, to)?.stops ?? [];
    // How far along the road each stop is, against how far along it the place is: none past it by more than a tile.
    const along = (p: { x: number; y: number }): number => ((p.x - from.x) * dx + (p.y - from.y) * dy) / long;
    expect(stops.length).toBeGreaterThan(1);
    expect(Math.max(...stops.map(along))).toBeLessThan(along(to) + 16);
  });

  test("from further than any lane or road reaches, there is none: a start off them finds them first", () => {
    const rc = routeCountry(100);
    const plan = rc.region.layout;
    const capital = plan.towns[0];
    if (capital === undefined) throw new Error("No capital");
    // Every road leaves the capital's square; a place far behind it, away from both, meets none within 400 tiles.
    const [a, b] = [plan.roads[0]?.points.at(-1), plan.roads[1]?.points.at(-1)];
    const away = {
      x: capital.x * 2 - ((a?.x ?? 0) + (b?.x ?? 0)) / 2,
      y: capital.y * 2 - ((a?.y ?? 0) + (b?.y ?? 0)) / 2,
    };
    const far = { x: capital.x + (away.x - capital.x) * 0.5, y: capital.y + (away.y - capital.y) * 0.5 };
    expect(Math.hypot(far.x - capital.x, far.y - capital.y)).toBeGreaterThan(400);
    expect(placeWay(plan, far, rc.away)).toBeNull();
  });
});
