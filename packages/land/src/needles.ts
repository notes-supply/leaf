/**
 * The needles of a way's line (`withoutNeedles`): a road's points laid out along it and back, which a way
 * that follows the points drives out to the tip and back again. Read only: it has no say in the plan.
 */
import { ROAD_COVER } from "./crossings.ts";

/** How near the line it went out on a line comes back to be coming back along it, in the line's units (tiles): a tile and a half. */
const ALONG = 1.5;
/** A turn sharper than this (radians) at a point of a line turns back: a spike's tip, or a sharp bend. */
const TURNS_BACK = (2 * Math.PI) / 3;

/** Whether a place lies back along a stretch of a line from its end, within `ALONG` of it. */
function backAlong(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = dx * dx + dy * dy;
  if (long < 1e-9) return false;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / long;
  return t <= 1 && Math.hypot(p.x - (a.x + dx * Math.max(0, t)), p.y - (a.y + dy * Math.max(0, t))) <= ALONG;
}

/** How far a place is from a stretch of a line. */
function fromStretch(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = dx * dx + dy * dy;
  const t = long < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / long));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/**
 * Whether the straight line across a tip (`a` to `c`, over `b`) lies on the ground laid over the two
 * stretches it cuts off (within `ROAD_COVER` of them, as a road's ground is laid: `laying.ts`), looked at
 * every half tile: the line out and back laid as one patch of road, not two strips with ground between.
 */
function oneRoad(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(c.x - a.x, c.y - a.y) * 2));
  for (let k = 0; k <= n; k++) {
    const p = { x: a.x + ((c.x - a.x) * k) / n, y: a.y + ((c.y - a.y) * k) / n };
    if (Math.min(fromStretch(p, a, b), fromStretch(p, b, c)) > ROAD_COVER) return false;
  }
  return true;
}

/**
 * A way's points without its needles: where the way goes out along a road and comes back along the line it
 * went out on (within `ALONG`), or turns back over ground laid as one road with it (within the road's
 * breadth, `ROAD_COVER`: `oneRoad`), the needle's tip is dropped, and the way goes on from where it came
 * back. A bend, however sharp, whose two arms part over other ground is kept, to be driven round. One rule
 * for every reader of a way's line: the pony trap's way (`apps/works`) and the carts' routes.
 */
export function withoutNeedles<P extends { readonly x: number; readonly y: number }>(points: readonly P[]): P[] {
  const out: P[] = [];
  const tip = (p: P, a: P, b: P): boolean => {
    const t = Math.atan2(p.y - b.y, p.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
    const back = Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > TURNS_BACK;
    return backAlong(p, a, b) || (back && oneRoad(a, b, p));
  };
  for (const p of points) {
    for (let a = out.at(-2), b = out.at(-1); a !== undefined && b !== undefined && tip(p, a, b);) {
      out.pop();
      [a, b] = [out.at(-2), out.at(-1)];
    }
    out.push(p);
  }
  return out;
}
