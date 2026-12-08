/**
 * Sent from further than any lane or road reaches (`ROAD_REACH`), the trap sets off straight for the
 * nearest point of the nearest of them (`route.ts`); where that run is stopped short of it for good, the
 * rider reads what is true and what to do (`NO_ROAD`), never "can get no nearer" or "stuck" alone. Home
 * sends the trap the same way (`Out.home`, `Abroad.tap`), so it says the same.
 */
import { describe, expect, test } from "bun:test";

import type { Place, Solid } from "@sequoia-leaf/factory";
import { IN_THE_WAY } from "@sequoia-leaf/land";

import { routeCountry } from "../../test/route-country.ts";
import { Abroad, NO_ROAD } from "./abroad.ts";

const px = (t: { x: number; y: number }): Place => ({ x: t.x * 16 + 8, y: t.y * 16 + 8 });

/** You up in the trap further than any road reaches, walled round 20 tiles off, sent to the capital's square; `again`, pressed for it again on the way. What it said. */
function sentFar(again: boolean): { why: string | null; said: string[] } {
  const rc = routeCountry(100);
  const plan = rc.region.layout;
  const capital = plan.towns[plan.roads[0]?.from ?? -1];
  if (capital === undefined) throw new Error("No capital");
  // A place further than any road reaches (more than 450 tiles from every road), walled round 20 tiles off.
  const fromRoads = (p: { x: number; y: number }): number =>
    Math.min(
      ...plan.roads.flatMap((r) =>
        r.points.slice(1).map((b, k) => {
          const a = r.points[k] ?? b;
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
          return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
        }),
      ),
    );
  const away = [0, 1, 2, 3, 4, 5, 6, 7]
    .map((k) => ({
      x: Math.round(capital.x + Math.cos(k * 0.785) * 700),
      y: Math.round(capital.y + Math.sin(k * 0.785) * 700),
    }))
    .find((p) => fromRoads(p) > 450);
  if (away === undefined) throw new Error("No place further than the roads reach");
  const start = px(away);
  const wall = (x: number, y: number): boolean => {
    const off = Math.max(Math.abs(x - start.x), Math.abs(y - start.y));
    return off > 320 && off < 336;
  };
  const solid: Solid = { version: () => 0, at: (x, y) => (wall(x, y) ? IN_THE_WAY : null) };
  const me = new Abroad(rc.region, solid, start);
  const said: string[] = [];
  me.said = (text) => void said.push(text);
  expect(me.call()).toBe(true);
  for (let k = 0; k < 60 * 20 && me.phase !== "riding"; k++) me.step(1 / 60);
  expect(me.tap(px(capital))).toBe(true);
  for (let k = 0; k < 60 * 60 && me.trap?.why === null; k++) {
    me.step(1 / 60);
    if (again && k === 60) expect(me.tap(px(capital))).toBe(true);
  }
  return { why: me.trap?.why ?? null, said };
}

describe("sent from further than any road reaches", () => {
  test("its run to the nearest road stopped short for good, it says it cannot get to a road from here and to drive it back the way it came", () => {
    expect(sentFar(false)).toEqual({ why: NO_ROAD, said: [NO_ROAD] });
  });

  test("pressed again for the same place on its way, nothing changes: stopped short, it says the same", () => {
    expect(sentFar(true)).toEqual({ why: NO_ROAD, said: [NO_ROAD] });
  });
});
