/**
 * Where a tap in the country sends you. A place near by is gone to as in a yard, by a way found
 * round whatever is solid (`way.ts`), but within a bounded search (`COUNTRY_MOST` squares), never
 * every square of a country 65,536 tiles across, so no tap stalls a frame. Where that search does
 * not reach the place (it is over a river, or round a wood), the way goes by lanes and roads
 * (`roadStops`, from the land's `networkWay`): from the lanes nearest you, along them toward the
 * town's square as far as the way to the place leaves them, out along that to the lanes nearest the
 * place, and the last stretch off them; each stretch is found as it is reached. Where neither finds
 * the place (no lanes within 400 tiles of both, or the town's part has not come), it goes as near as
 * the bounded search came and looks again from there, as a walker in a yard does; where there is
 * nowhere at all to go, a tap does nothing.
 */
import { freed, type Place, type Solid } from "@sequoia-leaf/factory";
import { networkWay, type Region, type Town } from "@sequoia-leaf/land";

import { fromCountry, toCountry } from "../origin.ts";
import { ALL_LAND, drain, type LandAsk, landAt, type Search, settled } from "./asking.ts";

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

/** The town whose square is nearest a tile. */
function nearestTown(region: Region, at: { x: number; y: number }): Town | undefined {
  let [best, far]: [Town | undefined, number] = [undefined, Number.POSITIVE_INFINITY];
  for (const t of region.layout.towns) {
    const d = Math.hypot(t.x - at.x, t.y - at.y);
    if (d < far) [best, far] = [t, d];
  }
  return best;
}

/** The tile a place of the page is on, in the country. */
const tileOf = (p: Place): { x: number; y: number } => {
  const c = toCountry(p.x, p.y);
  return { x: Math.floor(c.x / PX), y: Math.floor(c.y / PX) };
};

/** The stops of the way by lanes and roads, found at once over a solid all there as it is read (`roadStopsTo`). */
export function roadStops(region: Region, solid: Solid, from: Place, to: Place): Place[] | null {
  return drain(roadStopsTo(region, solid, ALL_LAND, from, to));
}

/**
 * The stops of the way by lanes and roads from one place of the page to another, the place itself
 * last (or the clear ground nearest it), each at least a few tiles from the one before; null where
 * there is none (above). Made off the frame (`asking.ts`): the clear ground at the end waits for its land.
 */
export function* roadStopsTo(
  region: Region,
  solid: Solid,
  land: LandAsk,
  from: Place,
  to: Place,
): Search<Place[] | null> {
  const [a, b] = [tileOf(from), tileOf(to)];
  const town = nearestTown(region, b);
  if (town === undefined) return null;
  const back = networkWay(region.layout, town, a);
  const out = networkWay(region.layout, town, b);
  if (back === null || out === null) return null;
  // Back toward the square as far as the last tile the two ways share, then out.
  let same = 0;
  while (same < back.length && same < out.length && back[same]?.x === out[same]?.x && back[same]?.y === out[same]?.y)
    same++;
  const tiles = [...back.slice(same).toReversed(), ...(same === 0 ? out : out.slice(same - 1))];
  const stops: Place[] = [];
  let last = from;
  for (const t of tiles) {
    const p = fromCountry(t.x * PX + PX / 2, t.y * PX + PX / 2);
    if (Math.hypot(p.x - last.x, p.y - last.y) < STRIDE) continue;
    stops.push(p);
    last = p;
  }
  yield* landAt(land, to.x, to.y);
  stops.push(yield* settled(land, () => freed(solid, to.x, to.y)));
  return stops;
}
