/** All measurements are from the back left of the floor, in art pixels. Some shops have their stair
 * on the left. Reflect the whole plan, including the space to stand at each counter, only once. */
import type { Shop } from "@sequoia-leaf/world/city";

export type Fitting =
  | "desk"
  | "bed"
  | "organ"
  | "clock"
  | "loom"
  | "rack"
  | "stove"
  | "table"
  | "books"
  | "chart"
  | "tree"
  | "seedlings"
  | "flour"
  | "bread"
  | "gears"
  | "bells"
  | "roost"
  | "telescope"
  | "stool"
  | "pot"
  | "parcels";
export interface Fixture {
  kind: Fitting;
  x: number;
  y: number;
  w: number;
  h: number;
}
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
  const mirror = b.use === "kitchen" || b.use === "books" || b.use === "garden";
  const fittings: Fixture[] = [];
  const place = (kind: Fitting, x: number, y: number, width: number, depth: number) => {
    fittings.push({ kind, x, y, w: width, h: depth });
  };
  const host = floor ? w - 63 : Math.floor((w - 37) / 2);
  // Keep the passage between door and staircase and the landing in front of it completely clear.
  switch (b.use) {
    case "inn":
      if (floor === 0) {
        place("desk", 29, 60, 67, 16);
        place("stool", 12, 88, 23, 17);
      } else if (floor === 1) {
        place("bed", 12, 42, 45, 43);
        place("pot", 14, 95, 16, 12);
      } else place("organ", 13, 52, 47, 19);
      break;
    case "tailor":
      if (floor === 0) {
        place("desk", 18, 60, 57, 15);
        place("rack", 11, 90, 22, 17);
      } else place("loom", 10, 48, 36, 32);
      break;
    case "kitchen":
      if (!floor) {
        place("stove", 11, 60, 63, 16);
        place("table", 10, 89, 29, 18);
      } else place("table", 12, 47, 35, 55);
      break;
    case "books":
      if (!floor) {
        place("desk", 34, 60, 64, 15);
        place("books", 10, 49, 17, 56);
      } else place("chart", 14, 50, 53, 35);
      break;
    case "garden":
      if (!floor) {
        place("tree", 13, 52, 22, 22);
        place("seedlings", 48, 60, 47, 15);
      } else {
        place("seedlings", 11, 47, 46, 16);
        place("seedlings", 11, 81, 39, 16);
      }
      break;
    case "bakery":
      if (!floor) {
        place("bread", 12, 60, 64, 16);
        place("flour", 12, 96, 23, 12);
      } else place("flour", 12, 55, 33, 30);
      break;
    case "clock":
      if (!floor) {
        place("desk", 16, 60, 57, 15);
        place("clock", 10, 88, 18, 18);
      } else if (floor === 1) place("gears", 10, 48, 35, 30);
      else place("bells", 11, 49, 32, 28);
      break;
    case "loft":
      if (!floor) {
        place("desk", 38, 60, 57, 15);
        place("parcels", 12, 61, 23, 37);
      } else if (floor === 1) place("roost", 13, 51, 50, 35);
      else place("telescope", 18, 59, 39, 26);
      break;
  }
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
