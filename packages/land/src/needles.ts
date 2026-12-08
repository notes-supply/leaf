/**
 * The needles of a way's line (`withoutNeedles`): a road's points laid out along it and back, which a way
 * that follows the points drives out to the tip and back again. Read only: it has no say in the plan. Its
 * maths is exact on every engine (no `Math.hypot`, no angles): a cart's route is the same everywhere.
 */
import { ROAD_COVER } from "./crossings.ts";

/** How near the line it went out on a line comes back to be coming back along it, in the line's units (tiles): a tile and a half. */
const ALONG = 1.5;
/** A turn sharper than a third of a turn (120 degrees) at a point of a line turns back: its two stretches' cosine under this. */
const TURNS_BACK = -0.5;

/** How long a stretch is: its squares' sum's root, the same on every engine. */
const length = (dx: number, dy: number): number => Math.sqrt(dx * dx + dy * dy);

/** Whether a place lies back along a stretch of a line from its end, within `ALONG` of it. */
function backAlong(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = dx * dx + dy * dy;
  if (long < 1e-9) return false;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / long;
  return t <= 1 && length(p.x - (a.x + dx * Math.max(0, t)), p.y - (a.y + dy * Math.max(0, t))) <= ALONG;
}

/** How far a place is from a stretch of a line. */
function fromStretch(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = dx * dx + dy * dy;
  const t = long < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / long));
  return length(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/**
 * Whether the straight line across a tip (`a` to `c`, over `b`) lies on the ground laid over the two
 * stretches it cuts off (within `ROAD_COVER` of them, as a road's ground is laid: `laying.ts`), looked at
 * every half tile: the line out and back laid as one patch of road, not two strips with ground between.
 */
function oneRoad(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): boolean {
  const n = Math.max(1, Math.ceil(length(c.x - a.x, c.y - a.y) * 2));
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
 * back. A bend, however sharp, whose two arms part over other ground is kept, to be driven round. The pony
 * trap's way reads it (`apps/works`, `route.ts`); it is here, in the land, for every reader of a way's line.
 */
export function withoutNeedles<P extends { readonly x: number; readonly y: number }>(points: readonly P[]): P[] {
  const out: P[] = [];
  const tip = (p: P, a: P, b: P): boolean => {
    // The way out (`a` to `b`) and on (`b` to `p`): turning back by more than 120 degrees, the cosine between them under -1/2.
    const [ux, uy, wx, wy] = [b.x - a.x, b.y - a.y, p.x - b.x, p.y - b.y];
    const back = ux * wx + uy * wy < TURNS_BACK * length(ux, uy) * length(wx, wy);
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
