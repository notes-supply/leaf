/**
 * A country for the carts' tests (`src/carts/`), in about a second with no plan baked: seed 15 with
 * its towns placed, one road laid straight from the capital's square to the nearest other town's,
 * and a home site beside each square (`site` of `country.ts`), so a route between them has a way
 * (`routeWay`): out of the first site, along the road, and into the second. A third town's site is
 * known only once its part is added (`addFar`), as a page holds a far town's part only once it comes.
 */
import {
  type Cut,
  openRegion,
  parcelId,
  placeTowns,
  type Region,
  SECOND_REACH,
  STARTER,
  STRETCH,
  type Town,
} from "@sequoia-leaf/land";

import { site } from "./country.ts";

const SEED = 15;

/** A road's points: straight from one town's square to another's; a point every `every` tiles between, where asked, as the plan's roads have. */
function line(a: Town, b: Town, every = Number.POSITIVE_INFINITY): { x: number; y: number }[] {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / every));
  return Array.from({ length: n + 1 }, (_, k) => ({
    x: Math.round(a.x + ((b.x - a.x) * k) / n),
    y: Math.round(a.y + ((b.y - a.y) * k) / n),
  }));
}

/** A home site of a town, beside its square (south of it), named as that town's. */
function homeBy(t: Town): Cut {
  const cut = site(t.x - 20, t.y + 40, 40, 28);
  return { ...cut, parcel: { ...cut.parcel, town: t.id } };
}

/** A second-kind site with its door (its middle) at a place: a home site's outline (`site`) with no gate and no town, as the capital offers a yard too large for its home sites. */
function secondAt(x: number, y: number): Cut {
  const cut = site(Math.round(x) - 80, Math.round(y) - 60, 160, 120);
  const n = parcelId("second", cut.parcel.cut.x, cut.parcel.cut.y);
  return { ...cut, parcel: { ...cut.parcel, kind: "second", town: -1, n, gate: null } };
}

/** Lays second-kind sites in their stretches, as Leaf lays the capital's: each stretch once, with every site of these in it. */
function laySeconds(region: Region, cuts: readonly Cut[]): void {
  const by = Map.groupBy(
    cuts,
    (c) => `${Math.floor(c.parcel.cut.x / STRETCH)},${Math.floor(c.parcel.cut.y / STRETCH)}`,
  );
  for (const [key, here] of by) {
    const [i = 0, j = 0] = key.split(",").map(Number);
    region.layout.addStretch({ i, j, cuts: here });
  }
}

/** The town nearest a place: the one a second-kind site there meets the lanes and roads of (`townOfSite`). */
const nearestTown = (towns: readonly Town[], x: number, y: number): Town | undefined =>
  towns.toSorted((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];

/** The country, its two joined towns' sites, and a third town's site not yet known. */
export interface RouteCountry {
  readonly region: Region;
  readonly home: number;
  readonly away: number;
  readonly far: number;
  /**
   * The capital's second-kind sites a home may stand on, one meeting each town (the town nearest it):
   * the capital, the other town and the third, each as far from its town's square as one may lie,
   * beyond its town's home sites' reach.
   */
  readonly seconds: { readonly capital: number; readonly away: number; readonly far: number };
  /** The third town's part comes. */
  addFar(): void;
}

/** The country; with `every`, its roads laid as points every so many tiles (`line`), as the plan's are. */
export function routeCountry(every = Number.POSITIVE_INFINITY): RouteCountry {
  const towns = { now: [] as readonly Town[] };
  const region = openRegion(STARTER, SEED, {
    base: (land) => {
      towns.now = placeTowns(land);
      const [capital, ...rest] = towns.now;
      if (capital === undefined) throw new Error("No towns");
      const near = rest.toSorted(
        (a, b) => Math.hypot(a.x - capital.x, a.y - capital.y) - Math.hypot(b.x - capital.x, b.y - capital.y),
      );
      const [other, third] = near;
      if (other === undefined || third === undefined) throw new Error("No two other towns");
      return {
        towns: towns.now,
        roads: [
          { id: 0, from: capital.id, to: other.id, points: line(capital, other, every), crossings: [] },
          { id: 1, from: capital.id, to: third.id, points: line(capital, third, every), crossings: [] },
        ],
      };
    },
    works: false,
  });
  const [capital, other, third] = region.layout.roads.flatMap((r, k) =>
    k === 0 ? [region.layout.towns[r.from], region.layout.towns[r.to]] : [region.layout.towns[r.to]],
  );
  if (capital === undefined || other === undefined || third === undefined) throw new Error("No towns on the roads");
  const [home, away, far] = [homeBy(capital), homeBy(other), homeBy(third)];
  region.layout.addTown({ town: capital.id, lanes: [], cuts: [home] });
  region.layout.addTown({ town: other.id, lanes: [], cuts: [away] });
  const seconds = [secondMeeting(region, capital), secondMeeting(region, other), secondMeeting(region, third)] as const;
  laySeconds(region, seconds);
  return {
    region,
    home: home.parcel.n,
    away: away.parcel.n,
    far: far.parcel.n,
    seconds: { capital: seconds[0].parcel.n, away: seconds[1].parcel.n, far: seconds[2].parcel.n },
    addFar: () => region.layout.addTown({ town: third.id, lanes: [], cuts: [far] }),
  };
}

/**
 * The capital's second-kind site that meets a town (`town`, the town nearest its door) as far out from
 * it as one may (of 72 ways out, the furthest along either axis: the hardest for a box round the town),
 * its door within `SECOND_REACH` of the capital's square, less a margin, as Leaf offers them.
 */
function secondMeeting(region: Region, town: Town): Cut {
  const [towns, capital] = [region.layout.towns, region.layout.towns[0] ?? town];
  let best = { x: town.x, y: town.y, far: -1 };
  for (let k = 0; k < 72; k++) {
    const [cos, sin] = [Math.cos((k * Math.PI) / 36), Math.sin((k * Math.PI) / 36)];
    for (let d = town.home; d <= SECOND_REACH; d += 50) {
      const [x, y] = [town.x + d * cos, town.y + d * sin];
      if (nearestTown(towns, x, y)?.id !== town.id) break;
      const far = Math.max(Math.abs(x - town.x), Math.abs(y - town.y));
      if (Math.hypot(x - capital.x, y - capital.y) <= SECOND_REACH - 200 && far > best.far) best = { x, y, far };
    }
  }
  if (best.far < 0) throw new Error(`No second-kind site of the capital's meets town ${town.id}`);
  return secondAt(best.x, best.y);
}

/** How far apart two towns' squares are, in tiles. */
const far = (p: Town, q: Town): number => Math.hypot(p.x - q.x, p.y - q.y);

/**
 * A country where two towns near each other are joined only through a third far off (roads from each
 * to it, none between them): a route between the two goes out of their towns' reach and back.
 */
export function detourCountry(): {
  readonly region: Region;
  readonly from: number;
  readonly to: number;
  readonly via: Town;
} {
  const picked = { a: null as Town | null, b: null as Town | null, via: null as Town | null };
  const region = openRegion(STARTER, SEED, {
    base: (land) => {
      const towns = placeTowns(land);
      // The nearest two towns, and the town furthest from both as the way between them.
      const pairs = towns.flatMap((p, i) => towns.slice(i + 1).map((q) => [p, q] as const));
      const [a, b] = pairs.toSorted(([p, q], [r, t]) => far(p, q) - far(r, t))[0] ?? [];
      if (a === undefined || b === undefined) throw new Error("No two towns");
      const via = towns.toSorted((p, q) => Math.min(far(q, a), far(q, b)) - Math.min(far(p, a), far(p, b)))[0];
      if (via === undefined) throw new Error("No third town");
      Object.assign(picked, { a, b, via });
      return {
        towns,
        roads: [
          { id: 0, from: a.id, to: via.id, points: line(a, via), crossings: [] },
          { id: 1, from: via.id, to: b.id, points: line(via, b), crossings: [] },
        ],
      };
    },
    works: false,
  });
  const { a, b, via } = picked;
  if (a === null || b === null || via === null) throw new Error("No towns picked");
  const [from, to] = [homeBy(a), homeBy(b)];
  region.layout.addTown({ town: a.id, lanes: [], cuts: [from] });
  region.layout.addTown({ town: b.id, lanes: [], cuts: [to] });
  return { region, from: from.parcel.n, to: to.parcel.n, via };
}
