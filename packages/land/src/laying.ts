/**
 * What the region's plan lays over the natural land (`Laid`): its roads (over water a bridge, of even
 * width, where the road says it crosses on one, and else a ford over shallows), its lanes (narrower
 * worn tracks) and its towns' squares (trodden ground with rounded corners). Each is laid by the one
 * function the land makes every tile by, so a tile read alone is what its chunk holds.
 */
import type { Laid, Land } from "./land.ts";
import { type Lane, LANE_EDGE, LANE_HALF } from "./lanes.ts";
import { fromLine } from "./lines.ts";
import { apart, vnoise } from "./noise.ts";
import { type Pt, type Road, ROAD_EDGE, ROAD_HALF } from "./roads.ts";
import type { Town } from "./towns.ts";

/** What every stretch of one worn track is laid by: how far either side of its line it lies, how far its edges wander, the seed of that wandering, and the grounds it reads and lays. */
interface Worn {
  readonly half: number;
  readonly edge: number;
  readonly seed: number;
  readonly water: number;
  readonly shallows: number;
  readonly road: number;
}

/**
 * One stretch of a worn track, from a point of its line to the next, laid over the land. The land
 * holds one for every stretch of every road and lane it knows (some fifty thousand for a region's
 * lanes), so a stretch is its box, its two points (the line's own, not copies) and what the whole
 * track shares (`Worn`): no function and no names of its own.
 */
class Stretch implements Laid {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly bridge: boolean;
  readonly #a: Pt;
  readonly #b: Pt;
  readonly #worn: Worn;

  constructor(a: Pt, b: Pt, bridge: boolean, worn: Worn) {
    const reach = worn.half + worn.edge + 1;
    this.x0 = Math.floor(Math.min(a.x, b.x) - reach);
    this.y0 = Math.floor(Math.min(a.y, b.y) - reach);
    this.x1 = Math.ceil(Math.max(a.x, b.x) + reach + 1);
    this.y1 = Math.ceil(Math.max(a.y, b.y) + reach + 1);
    this.bridge = bridge;
    [this.#a, this.#b, this.#worn] = [a, b, worn];
  }

  over(x: number, y: number, was: number): number {
    const { half, edge, seed, water, shallows, road } = this.#worn;
    const exact = fromLine(x, y, this.#a.x, this.#a.y, this.#b.x, this.#b.y);
    if (was === water) return this.bridge && exact < half ? road : was;
    if (was === shallows) return exact < half ? road : was;
    return exact + (vnoise(x / 5, y / 5, seed) - 0.5) * 2 * edge < half ? road : was;
  }
}

/**
 * A run of points laid as a worn track `half` tiles either side of its line, its edges wandering by
 * up to `edge` either way on land; over water only where the stretch is a bridge (`bridges` says
 * which, by the point it starts from), of even width; over shallows of even width (a ford).
 */
function track(
  land: Land,
  points: readonly Pt[],
  half: number,
  edge: number,
  bridges: ReadonlySet<number>,
  seed: number,
): Laid[] {
  const { water, shallows, road } = land.parts;
  const worn: Worn = { half, edge, seed, water, shallows, road };
  return points.slice(1).map((b, k) => new Stretch(points[k] ?? b, b, bridges.has(k), worn));
}

/** A road laid over the land: its stretches, its bridges where it says so (`Road.crossings`). */
export function roadLaid(land: Land, road: Road): Laid[] {
  const bridges = new Set(road.crossings.filter((c) => c.kind === "bridge").map((c) => c.from));
  return track(land, road.points, ROAD_HALF, ROAD_EDGE, bridges, land.seed + 83);
}

/** A lane laid over the land: a narrower worn track. Lanes cross no water. */
export function laneLaid(land: Land, lane: Lane): Laid[] {
  return track(land, lane.points, LANE_HALF, LANE_EDGE, new Set(), land.seed + 84);
}

/** A town's square laid over the land: trodden ground with rounded corners, its edge a little ragged. */
export function squareLaid(land: Land, town: Town): Laid {
  const { x, y } = town;
  const [w, h] = town.square;
  const road = land.parts.road;
  const seed = land.seed + 82;
  return {
    x0: x - w - 3,
    y0: y - h - 3,
    x1: x + w + 3,
    y1: y + h + 3,
    over: (tx, ty, was) => {
      const d = apart(Math.abs(tx + 0.5 - x) / w, Math.abs(ty + 0.5 - y) / h) * 0.4;
      const box = Math.max(Math.abs(tx + 0.5 - x) / w, Math.abs(ty + 0.5 - y) / h) * 0.6;
      return d + box + (vnoise(tx / 4, ty / 4, seed) - 0.5) * 0.12 < 0.96 ? road : was;
    },
  };
}
