import { type Fixture, floorAt, PLACES } from "@sequoia-leaf/core/places.ts";
/** All measurements are from the back left of the floor, in art pixels. Some shops have their stair
 * on the left. Reflect the whole plan, including the space to stand at each counter, only once. */
import type { Shop } from "@sequoia-leaf/world/city";
export type { Fixture, Fitting } from "@sequoia-leaf/core/places.ts";
export interface Plan {
  w: number;
  h: number;
  mirror: boolean;
  stairs: number;
  host: number;
  fittings: readonly Fixture[];
}
const plans = new WeakMap<Shop, Plan[]>();

export function plan(b: Shop, floor: number): Plan {
  const floors = plans.get(b) ?? [];
  const known = floors[floor];
  if (known) return known;
  const w = b.w * 16,
    h = b.h * 16;
  const mirror = PLACES[b.use].mirror ?? false;
  const spec = floorAt(b.use, floor);
  const host = spec.host ?? (floor ? w - 63 : Math.floor((w - 37) / 2));
  const fittings = spec.furniture.map(([kind, x, y, w, h]) => ({ kind, x, y, w, h }));
  const made = { w, h, mirror, stairs: w - 24, host, fittings };
  floors[floor] = made;
  plans.set(b, floors);
  return made;
}
export const along = (p: Plan, x: number) => (p.mirror ? p.w - x : x);

export function wall(p: Plan, u: number, v: number, upstairs: boolean): boolean {
  const x = along(p, u);
  if (x < 7 || x >= p.w - 7 || v < 18) return true;
  if (v >= p.h - 10) return upstairs || Math.abs(x - p.w / 2) > 12;
  if (v < 75 && x >= p.stairs - 17) return Math.abs(x - p.stairs) > 12;
  if (v < 39 || (v > 44 && v < 55 && Math.abs(x - p.host) < 6)) return true;
  for (const a of p.fittings) if (x >= a.x && x < a.x + a.w && v >= a.y && v < a.y + a.h) return true;
  return false;
}
