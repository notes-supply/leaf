/**
 * A country for the carts' tests (`src/carts/`), in about a second with no plan baked: seed 15 with
 * its towns placed, one road laid straight from the capital's square to the nearest other town's,
 * and a home site beside each square (`site` of `country.ts`), so a route between them has a way
 * (`routeWay`): out of the first site, along the road, and into the second. A third town's site is
 * known only once its part is added (`addFar`), as a page holds a far town's part only once it comes.
 */
import { type Cut, openRegion, placeTowns, type Region, STARTER, type Town } from "@sequoia-leaf/land";

import { site } from "./country.ts";

const SEED = 15;

/** A road's points: straight from one town's square to another's. */
const line = (a: Town, b: Town) => [
  { x: a.x, y: a.y },
  { x: b.x, y: b.y },
];

/** A home site of a town, beside its square (south of it), named as that town's. */
function homeBy(t: Town): Cut {
  const cut = site(t.x - 20, t.y + 40, 40, 28);
  return { ...cut, parcel: { ...cut.parcel, town: t.id } };
}

/** The country, its two joined towns' sites, and a third town's site not yet known. */
export interface RouteCountry {
  readonly region: Region;
  readonly home: number;
  readonly away: number;
  readonly far: number;
  /** The third town's part comes. */
  addFar(): void;
}

export function routeCountry(): RouteCountry {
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
          { id: 0, from: capital.id, to: other.id, points: line(capital, other), crossings: [] },
          { id: 1, from: capital.id, to: third.id, points: line(capital, third), crossings: [] },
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
  return {
    region,
    home: home.parcel.n,
    away: away.parcel.n,
    far: far.parcel.n,
    addFar: () => region.layout.addTown({ town: third.id, lanes: [], cuts: [far] }),
  };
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
