/**
 * Which yards are yours and where (`docs/COUNTRY.md` 10): the home and each outpost, the home first
 * and then the outposts in the order they were taken (`yardsOf`), each with where its site stands in
 * the country as Leaf says it of its land (`siteOf`, `site.ts`). The one answer for the country bar's
 * list of your places and for which of your yards you stand in (`yourPlaceAt`): both ask it, nothing
 * else works it out.
 *
 * Leaf is asked once for each land record: a land never moves (a home moved is on another land, with
 * another record). A yard whose land Leaf does not place (the guild land, a land on no claim) is no
 * place of yours in the country, and is left out.
 *
 * What each is called in the list (`placeName`): "Home", and an outpost by its town, "Outpost in
 * Stonehill" (a town's second, "Second outpost in Stonehill"): only the capital's sites have names,
 * from its far map, and an outpost stands in another town. Where it is gone to (`placeDoor`): just
 * outside its gate. And how far it is by road from where you stand (`roadTiles`): straight within
 * one town, else to your town's square, along the roads between the towns (`roadsWay`), and from its
 * town's square to its gate.
 */
import { along, roadsWay } from "@sequoia-leaf/country";
import { type Land, NONE, type Place, type Yard, yardsOf } from "@sequoia-leaf/factory";
import { whole } from "@sequoia-leaf/kit/say.ts";
import type { Region } from "@sequoia-leaf/land";

import { outsideGate } from "./figure/gate.ts";
import { type Site, siteOf } from "./site.ts";

/** One of your places: its yard, its site's number (null: the home), what it is, and where its site stands. */
export interface YourPlace {
  readonly yard: Yard;
  readonly site: number | null;
  readonly kind: "home" | "outpost";
  /** Its site's box, gate and town, in tiles of the country. */
  readonly where: Site;
}

/** How a land's site is asked for: Leaf (`siteOf`), or a test's stand-in. */
export type AskSite = (land: Land) => Promise<Site | null>;

/** Leaf's word on each land record asked, by its id. */
const asked = new Map<string, Promise<Site | null>>();

/** Where a land's site stands, asked of Leaf the first time only. */
function whereOf(land: Land, ask: AskSite): Promise<Site | null> {
  if (land.id === undefined) return Promise.resolve(null);
  const had = asked.get(land.id);
  if (had !== undefined) return had;
  const asking = ask(land);
  asked.set(land.id, asking);
  // A word that did not come is asked again next time, not kept.
  void asking.then((s) => (s === null ? asked.delete(land.id ?? "") : undefined));
  return asking;
}

/** Your places, the home first and then each outpost in the order taken, each where Leaf says it stands. */
export async function yourPlaces(home: Yard, ask: AskSite = siteOf): Promise<readonly YourPlace[]> {
  const yards = yardsOf(home);
  const sites = await Promise.all(yards.map((y) => whereOf(y.land, ask)));
  return yards.flatMap((yard, k): YourPlace[] => {
    const where = sites[k];
    if (where === null || where === undefined) return [];
    return [{ yard, site: yard.site, kind: yard.site === null ? "home" : "outpost", where }];
  });
}

/** Which of your places a tile of the country is on: one of its yard's plots, where its site stands; none for none. */
export function yourPlaceAt(places: readonly YourPlace[], tx: number, ty: number): YourPlace | null {
  for (const p of places) {
    const { box } = p.where;
    const [x, y] = [tx - box.x, ty - box.y];
    const { land } = p.yard;
    if (x < 0 || y < 0 || x >= land.w || y >= land.h) continue;
    if ((land.plot[y * land.w + x] ?? NONE) !== NONE) return p;
  }
  return null;
}

/** A town's second and third outposts, as their names begin. */
const ORDINALS = ["", "Second ", "Third ", "Fourth "];

/** What a place is called in the list of your places, its town named by `towns` (`townNames`). */
export function placeName(p: YourPlace, places: readonly YourPlace[], towns: ReadonlyMap<number, string>): string {
  if (p.kind === "home") return "Home";
  const before = places.filter((q) => q.kind === "outpost" && q.where.town === p.where.town).indexOf(p);
  const first = ORDINALS[before] ?? `Outpost ${before + 1} `;
  return `${first}${before > 0 ? "outpost" : "Outpost"} in ${towns.get(p.where.town) ?? "the country"}`;
}

/** Just outside a place's gate, in the country's pixels: where it is gone to. */
export function placeDoor(p: YourPlace): Place {
  const o = outsideGate(p.yard);
  return { x: p.where.box.x * 16 + o.x, y: p.where.box.y * 16 + o.y };
}

/** The roads between two towns, worked out once for each pair. */
const ROADS = new Map<string, number | null>();

/** How far a place is by road from a place of the country (`at`, its pixels), in tiles. */
export const roadTiles = (region: Region, at: Place, p: YourPlace): number =>
  roadTilesTo(region, at, placeDoor(p), p.where.town);

/** The town whose square is nearest a place of the country (its pixels). */
function nearestTown(region: Region, at: Place): Region["layout"]["towns"][number] | undefined {
  const towns = region.layout.towns;
  return towns.reduce<(typeof towns)[number] | undefined>(
    (best, t) =>
      best === undefined ||
      Math.hypot(t.x - at.x / 16, t.y - at.y / 16) < Math.hypot(best.x - at.x / 16, best.y - at.y / 16)
        ? t
        : best,
    undefined,
  );
}

/** How far a door is by road (both the country's pixels) from `at`, the door in town `town` (none: the town nearest it), in tiles. */
export function roadTilesTo(region: Region, at: Place, door: Place, town: number | null = null): number {
  const here = nearestTown(region, at);
  const there = town === null ? nearestTown(region, door) : region.layout.towns[town];
  const straight = Math.hypot(door.x - at.x, door.y - at.y) / 16;
  if (here === undefined || there === undefined || here.id === there.id) return straight;
  const key = `${here.id}>${there.id}`;
  if (!ROADS.has(key)) {
    const way = roadsWay(region.layout, here.id, there.id);
    ROADS.set(key, way === null ? null : along(way));
  }
  const roads = ROADS.get(key) ?? null;
  if (roads === null) return straight;
  return (
    Math.hypot(here.x - at.x / 16, here.y - at.y / 16) +
    roads +
    Math.hypot(door.x / 16 - there.x, door.y / 16 - there.y)
  );
}

/**
 * How far a way is, in words, wherever the page says it: a place's card on the map, Your places, Home's
 * tip, the bar while you drive. The one place it is said, so the time by trap joins the tiles here
 * alone once the road's pace is settled. Under a tile, "Here".
 */
export function wayWords(tiles: number): string {
  if (tiles < 1) return "Here";
  const n = Math.round(tiles);
  return n === 1 ? "1 tile" : `${whole(n)} tiles`;
}

/** Forgets Leaf's words on lands (a test's own page). */
export const forgetPlaces = (): void => asked.clear();
