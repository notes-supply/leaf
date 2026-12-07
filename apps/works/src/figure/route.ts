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
import { ALL_LAND, drain, type LandAsk, landAt, type Search, settled } from "./asking.ts";
import { unspiked } from "./lines.ts";

/**
 * The most squares one search in the country looks at: a way round anything within about ten tiles
 * of the straight line, and any straight way at once. On the build machine, under a load of 58 on 32
 * threads, a search that looks at all of them took 2 to 5 ms (7 at worst) over the country's solid,
 * where a yard's 3,000 took 3 (11 at worst) over its own: a search reads a few thousand places of the
 * land, and the country's are dearer than a yard's tiles.
 */
export const COUNTRY_MOST = 2000;

/** Pixels of the art to a tile; the least stride between two stops of the way by road. */
const PX = 16;
const STRIDE = 3 * PX;

/** The tile a place of the page is on, in the country. */
const tileOf = (p: Place): { x: number; y: number } => {
  const c = toCountry(p.x, p.y);
  return { x: Math.floor(c.x / PX), y: Math.floor(c.y / PX) };
};

/** The stops of a way by lanes and roads, and whether they end short of the place: at the far town's square, its part not come. */
export interface RoadStops {
  readonly stops: Place[];
  readonly short: boolean;
}

/** The stops of the way by lanes and roads, found at once over a solid all there as it is read (`roadStopsTo`). */
export function roadStops(region: Region, solid: Solid, from: Place, to: Place): RoadStops | null {
  return drain(roadStopsTo(region, solid, ALL_LAND, from, to));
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
  const way = placeWay(region.layout, tileOf(from), tileOf(to));
  if (way === null) return null;
  const stops: Place[] = [];
  let last = from;
  // Over the plan's spikes, as its road lines are followed (`unspiked`): a line that doubles back on itself is
  // not driven out to its tip and back.
  for (const t of unspiked([...way.out, ...way.roads, ...(way.in ?? [])])) {
    const p = fromCountry(t.x * PX + PX / 2, t.y * PX + PX / 2);
    if (Math.hypot(p.x - last.x, p.y - last.y) < STRIDE) continue;
    stops.push(p);
    last = p;
  }
  if (way.in === null) return { stops, short: true };
  yield* landAt(land, to.x, to.y);
  stops.push(yield* settled(land, () => freed(solid, to.x, to.y)));
  return { stops, short: false };
}
