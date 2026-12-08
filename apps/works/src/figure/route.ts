import { placeWay } from "@sequoia-leaf/country";
/**
 * Where a tap in the country sends you. A place near by is gone to as in a yard, by a way found
 * round whatever is solid (`way.ts`), but within a bounded search (`COUNTRY_MOST` squares), never
 * every square of a country 65,536 tiles across, so no tap stalls a frame. Where that search does
 * not reach the place (it is over a river, or round a wood), the way goes by lanes and roads: the way
 * a card counts and a cart's route is drawn by (`placeWay`, `@sequoia-leaf/country`): from the point
 * of the lanes and roads nearest you, the roads between the towns, and the far town's lanes to the
 * point nearest the place, and the last stretch off them; each stretch is found as it is reached.
 * Where the far town's part has not come, the stops end at its square (`short`), and the way on is
 * looked for from there. Where you are further than any lane or road reaches (`ROAD_REACH`), there is
 * none here: the trap first finds the nearest it can reach (`abroad.ts`).
 */
import { freed, type Place, type Solid } from "@sequoia-leaf/factory";
import type { Region } from "@sequoia-leaf/land";

import { fromCountry, toCountry } from "../origin.ts";
import { ALL_LAND, drain, type LandAsk, landAt, type Search, settled, spent } from "./asking.ts";
import { unspiked } from "./lines.ts";

/**
 * The most squares one search in the country looks at: a way round anything within about ten tiles
 * of the straight line, and any straight way at once. On the build machine, under a load of 58 on 32
 * threads, a search that looks at all of them took 2 to 5 ms (7 at worst) over the country's solid,
 * where a yard's 3,000 took 3 (11 at worst) over its own: a search reads a few thousand places of the
 * land, and the country's are dearer than a yard's tiles.
 */
export const COUNTRY_MOST = 2000;

/**
 * Pixels of the art to a tile; the least stride between two stops of the way by road, and the most along
 * its line: a road's own points lie up to 50 tiles apart, and a way found round something between two
 * stops (a square's well, by the point a road ends on) is pulled straight over whatever is not solid,
 * grass too; between stops a few tiles apart it leaves the line only round what is on it.
 */
const PX = 16;
const STRIDE = 3 * PX;
const STOP_MOST = 4 * PX;

/** The tile a place of the page is on, in the country. */
const tileOf = (p: Place): { x: number; y: number } => {
  const c = toCountry(p.x, p.y);
  return { x: Math.floor(c.x / PX), y: Math.floor(c.y / PX) };
};

/**
 * The stops of a way by lanes and roads; whether they end short of the place, at the far town's square
 * (`town`, whose part has not come; null where they do not); and whether you are further than any lane or
 * road reaches (`ROAD_REACH`: the first stop the nearest point of the nearest, however far).
 */
export interface RoadStops {
  readonly stops: Place[];
  readonly short: boolean;
  readonly town: number | null;
  readonly far: boolean;
}

/** The stops of the way by lanes and roads, found at once over a solid all there as it is read (`roadStopsTo`). */
export function roadStops(region: Region, solid: Solid, from: Place, to: Place): RoadStops | null {
  return drain(roadStopsTo(region, solid, ALL_LAND, from, to));
}

/**
 * The nearest point of the nearest lane or road the plan knows to a place (tiles), however far: a
 * nearest-line question over every road and every known town's lanes, no search of the ground. Looked
 * through a slice at a time (`asking.ts`). None where the plan knows no lane or road.
 */
function* nearestLine(region: Region, at: { x: number; y: number }): Search<{ x: number; y: number } | null> {
  const plan = region.layout;
  const best: { far: number; p: { x: number; y: number } | null } = { far: Number.POSITIVE_INFINITY, p: null };
  const look = (points: readonly { readonly x: number; readonly y: number }[]): void => {
    for (let i = 0; i + 1 < points.length; i++) {
      const [a, b] = [points[i], points[i + 1]];
      if (a === undefined || b === undefined) continue;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const long = dx * dx + dy * dy;
      const t = long < 1e-9 ? 0 : Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / long));
      const p = { x: Math.round(a.x + dx * t), y: Math.round(a.y + dy * t) };
      const far = Math.hypot(p.x - at.x, p.y - at.y);
      if (far < best.far) [best.far, best.p] = [far, p];
    }
  };
  for (const road of plan.roads) look(road.points);
  for (const town of plan.towns) {
    if (spent()) yield "slice";
    for (const lane of plan.townPartKnown(town.id)?.lanes ?? []) look(lane.points);
  }
  return best.p;
}

/**
 * A way's line (points) from the foot of a place on it: the nearest point of the line to the place, and the
 * line on from there. A way joins the lanes and roads where you are on them, not at a point of the plan's
 * own (they lie some tiles apart, as often behind you as ahead), so it never begins by going back unless
 * the place it goes to is behind you.
 */
export function fromFoot(line: readonly Place[], at: Place): Place[] {
  let [best, from, foot] = [Number.POSITIVE_INFINITY, 0, line[0] ?? at];
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    if (a === undefined || b === undefined) continue;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const long = dx * dx + dy * dy;
    const t = long < 1e-9 ? 0 : Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / long));
    const p = { x: a.x + dx * t, y: a.y + dy * t };
    const d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d < best) [best, from, foot] = [d, i + 1, p];
  }
  return [foot, ...line.slice(from)];
}

/**
 * The stops of the way by lanes and roads from one place of the page to another (`placeWay`), the place
 * itself last (or the clear ground nearest it), each at least a few tiles from the one before; ending
 * at the far town's square where its part has not come (`short`); null where you meet no lanes or roads
 * within reach, or no roads join the towns. Made off the frame (`asking.ts`): the clear ground at the
 * end waits for its land.
 */
export function* roadStopsTo(
  region: Region,
  solid: Solid,
  land: LandAsk,
  from: Place,
  to: Place,
): Search<RoadStops | null> {
  // Further than the lanes and roads reach (`ROAD_REACH`), out in the country: from the nearest point of the
  // nearest of them, wherever it is, straight there first (`fromFoot` joins it there).
  const at = tileOf(from);
  const near = placeWay(region.layout, at, tileOf(to));
  const meet = near === null ? yield* nearestLine(region, at) : null;
  const way = near ?? (meet === null ? null : placeWay(region.layout, meet, tileOf(to)));
  if (way === null) return null;
  const stops: Place[] = [];
  let last = from;
  // Over the plan's spikes, as its road lines are followed (`unspiked`): a line that doubles back on itself is
  // not driven out to its tip and back. Joined at the foot of where you are on the way's line, and on from there.
  const line = unspiked([...way.out, ...way.roads, ...(way.in ?? [])]).map((t) =>
    fromCountry(t.x * PX + PX / 2, t.y * PX + PX / 2),
  );
  for (const p of fromFoot(line, from)) {
    const d = Math.hypot(p.x - last.x, p.y - last.y);
    if (d < STRIDE) continue;
    // From its first stop on, along the way's line: a stop every `STOP_MOST` at most. Not from you to it.
    const n = stops.length === 0 ? 1 : Math.ceil(d / STOP_MOST);
    for (let i = 1; i < n; i++)
      stops.push({ x: last.x + ((p.x - last.x) * i) / n, y: last.y + ((p.y - last.y) * i) / n });
    stops.push(p);
    last = p;
  }
  const far = near === null;
  if (way.in === null) return { stops, short: true, town: way.towns[1], far };
  yield* landAt(land, to.x, to.y);
  stops.push(yield* settled(land, () => freed(solid, to.x, to.y)));
  return { stops, short: false, town: null, far };
}
