/**
 * The capital as the chooser opens it, once for the page's life: the country's region from the plan's
 * parts Leaf keeps (`country.ts`: the waters and the base, then the capital's part, taken in a few
 * steps a frame), the capital's far map (`map-town`), the map's drawing of its home sites, and what
 * the plan says of each site (`sites.ts`). Nothing of the plan is worked out here that Leaf has.
 */
import { COUNTRY_SEED, secondSites, secondStretches, siteNames } from "@sequoia-leaf/country";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { mapShape, type Parcel, readMap } from "@sequoia-leaf/land";

import { type CountryRegion, fetchPart, leafNet, openCountry } from "../country.ts";
import { linesOf } from "../map/lines.ts";
import { landWorkers } from "../map/pool.ts";
import { standsIn } from "../map/stands.ts";
import { TownDrawing } from "./drawing.ts";
import { CAPITAL, type Choice } from "./routes.ts";
import { type SiteFacts, townFacts, type TownMap } from "./sites.ts";

/** Milliseconds a frame spends taking in the capital's part. */
const WORK_MS = 4;
/** Tiles round the capital's home reach whose land its part may change. */
const MARGIN = 200;

/** The capital once its parts came: the region, its far map, the map's drawing and the sites shown, with their facts by id too. */
export interface Town {
  readonly country: CountryRegion;
  readonly map: TownMap | null;
  readonly drawing: TownDrawing;
  readonly sites: ReadonlyMap<number, Parcel>;
  readonly facts: readonly SiteFacts[];
  readonly byId: ReadonlyMap<number, SiteFacts>;
}

/**
 * The sites the chooser shows: the town's home sites, and the larger sites further out that Leaf
 * offers too (a yard few home sites hold, `kind: "second"`), each as the plan knows it (`known`).
 */
export function shownSites(
  homes: readonly Parcel[],
  choices: readonly Choice[] | null,
  known: (site: number) => Parcel | undefined,
): Parcel[] {
  const larger = (choices ?? []).flatMap((c) => (c.kind === "second" ? (known(c.site) ?? []) : []));
  return [...homes, ...larger];
}

/** The square of the capital, as the map and the facts read it. */
function squareOf(country: CountryRegion): { x: number; y: number; w: number; h: number } {
  const capital = country.region.layout.towns[CAPITAL] ?? { x: 0, y: 0, square: [0, 0] as const };
  return { x: capital.x, y: capital.y, w: capital.square[0], h: capital.square[1] };
}

/**
 * The names of the capital's sites (`siteNames`): its home sites as one group and, once shown, the
 * larger sites round it as another, each named whole so a name never changes with what is shown.
 */
function namesOf(country: CountryRegion, map: TownMap | null, larger: boolean): Map<number, string> {
  const { layout } = country.region;
  const square = squareOf(country);
  if (map === null) return new Map();
  const homes = siteNames(layout.homes(CAPITAL), square, map);
  return larger ? new Map([...homes, ...siteNames(secondSites(layout, square), square, map)]) : homes;
}

/** What the plan says of some sites of the capital, and them by id: the chooser's, and the offer where you stand (`here.ts`). */
export function factsOf(country: CountryRegion, map: TownMap | null, sites: readonly Parcel[]) {
  const { layout } = country.region;
  const names = namesOf(
    country,
    map,
    sites.some((p) => p.kind !== "home"),
  );
  const facts = townFacts(sites, (p) => layout.outline(p), squareOf(country), map, names);
  return { sites: new Map(sites.map((p) => [p.n, p])), facts, byId: new Map(facts.map((f) => [f.site, f])) };
}

/** The capital's drawing and facts, on a region that holds its part, with its far map if it came. */
function townOf(country: CountryRegion, map: TownMap | null): Town {
  const { layout } = country.region;
  const sites = layout.homes(CAPITAL);
  const lanes = linesOf(layout.roads, layout.townPart(CAPITAL)?.lanes ?? []);
  const drawing = new TownDrawing({
    sites,
    outline: (p) => layout.outline(p),
    lanes,
    square: squareOf(country),
    map,
    land: country.region.land,
    props: layout.props,
    stands: (x, y, w, h) => standsIn(country.region.land, layout, x, y, w, h),
    country: { land: country.region.land, base: layout },
    makers: landWorkers(country),
  });
  return { country, map, drawing, ...factsOf(country, map, sites) };
}

/**
 * The town with the larger sites Leaf offers in `choices` taken in: the stretches round the capital
 * they lie in fetched the first time (`secondStretches`, about 2 MB), then drawn and told of as the
 * home sites are. The same town where Leaf offers none, or all are in already.
 */
export async function withLarger(town: Town, choices: readonly Choice[]): Promise<Town> {
  const wanted = choices.filter((c) => c.kind === "second" && !town.sites.has(c.site));
  if (wanted.length === 0) return town;
  const { country } = town;
  const capital = country.region.layout.towns[CAPITAL];
  if (capital === undefined) return town;
  while (!country.wantStretches(secondStretches(capital)) || country.taking) {
    country.work(WORK_MS);
    // oxlint-disable-next-line no-await-in-loop -- the stretches are taken in a few steps a frame
    await new Promise<void>((go) => scope().frame(() => go()));
  }
  const { layout } = country.region;
  const sites = shownSites(layout.homes(CAPITAL), choices, (n) => layout.siteKnown(n));
  town.drawing.add(sites);
  return { ...town, ...factsOf(country, town.map, sites) };
}

/** Opens the capital from what Leaf keeps of the plan; null where Leaf has none of it (the country shut). */
export async function openTown(): Promise<Town | null> {
  const net = leafNet(scope());
  const [country, mapBytes] = await Promise.all([openCountry(net), fetchPart(net, "map-town")]);
  const capital = country?.region.layout.towns[CAPITAL];
  if (country === null || capital === undefined) return null;
  const reach = capital.home + MARGIN;
  country.want({ x0: capital.x - reach, y0: capital.y - reach, x1: capital.x + reach, y1: capital.y + reach });
  while (country.region.layout.townPartKnown(CAPITAL) === undefined) {
    country.work(WORK_MS);
    // oxlint-disable-next-line no-await-in-loop -- the capital's part is taken in a few steps a frame
    await new Promise<void>((go) => scope().frame(() => go()));
  }
  return townOf(country, townMapOf(capital, mapBytes));
}

/** The capital's far map (`map-town`) as the sites' facts read it; null where it did not come. */
export function townMapOf(
  capital: { readonly x: number; readonly y: number },
  bytes: Uint8Array | null,
): TownMap | null {
  const texels = bytes === null ? null : readMap(bytes, COUNTRY_SEED, "town", capital);
  return texels === null ? null : { texels, shape: mapShape("town", capital) };
}
