/**
 * Which yards are yours and where: the home and each outpost, the home first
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
 * town's square to its gate: the page's own length, said with "about".
 *
 * Leaf measures each drive from your home's gate (`Drive`: its lanes and its roads, #516): to each of
 * your places (`askPlaceDrives`), and to each site of a town's outposts. That is a cart's way, through
 * both towns' squares, and the trap's own is never longer (the movement builder, 12-07: over 386 pairs
 * of sites the median 1.1% shorter, the worst 19.6%). So a drive is told in time, with "about" (it
 * errs long, the right way to be wrong); tiles are told only where they are the way's own: on foot, and
 * a drive under a minute, by the page's own short way (`wayWords`).
 */
import { driveSeconds } from "@sequoia-leaf/core";
import { along, roadsWay } from "@sequoia-leaf/country";
import { type Land, NONE, type Place, type Yard, yardsOf } from "@sequoia-leaf/factory";
import { type Answer, ask as askLeaf, isRecord } from "@sequoia-leaf/kit/net.ts";
import { tilesText, whole } from "@sequoia-leaf/kit/say.ts";
import type { Region } from "@sequoia-leaf/land";

import { outsideGate, tellGate } from "./figure/gate.ts";
import { type Asking, comingOf, num, shut } from "./home/routes.ts";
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
    // Its site's gate, where its lane begins and the trap waits (`figure/gate.ts`).
    tellGate(yard.land, where.gate.x - where.box.x, where.gate.y - where.box.y);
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

/** What each kind of town is called (a town's card, the bar on its square): the capital, and the kinds outposts stand in. */
const TOWN_KINDS: Readonly<Record<string, string>> = {
  metropolis: "The capital",
  hills: "A hills town",
  harbour: "A harbour town",
  "wood-edge": "A town at a wood's edge",
  crossing: "A town at a river crossing",
  open: "A town in open country",
};

/** What kind of town a town is, in words: "A hills town". */
export const townKindWords = (kind: string | undefined): string => TOWN_KINDS[kind ?? ""] ?? "A town";

/** A town's second and third outposts, as their names begin. */
const ORDINALS = ["", "Second ", "Third ", "Fourth "];

/** What an outpost of yours is called, the `before`th of yours in its town (0: the first) by the order taken: "Outpost in Stonehill", "Second outpost in Stonehill". */
export function outpostName(before: number, town: string): string {
  const first = ORDINALS[before];
  return first === undefined
    ? `Outpost ${before + 1} in ${town}`
    : `${first}${before > 0 ? "outpost" : "Outpost"} in ${town}`;
}

/** What a place is called in the list of your places, its town named by `towns` (`townNames`). */
export function placeName(p: YourPlace, places: readonly YourPlace[], towns: ReadonlyMap<number, string>): string {
  if (p.kind === "home") return "Home";
  const before = places.filter((q) => q.kind === "outpost" && q.where.town === p.where.town).indexOf(p);
  return outpostName(before, towns.get(p.where.town) ?? "the country");
}

/** Just outside a place's gate, in the country's pixels: where it is gone to. */
export function placeDoor(p: YourPlace): Place {
  const o = outsideGate(p.yard);
  return { x: p.where.box.x * 16 + o.x, y: p.where.box.y * 16 + o.y };
}

/** The roads between two towns, worked out once for each pair. */
const ROADS = new Map<string, number | null>();

/** How far a place is by road from a place of the country (`at`, its pixels), in tiles, as its two parts (`roadWayTo`). */
export const roadWay = (region: Region, at: Place, p: YourPlace): Drive =>
  roadWayTo(region, at, placeDoor(p), p.where.town);

/** How far a place is by road from a place of the country (`at`, its pixels), in tiles. */
export const roadTiles = (region: Region, at: Place, p: YourPlace): number => tilesOf(roadWay(region, at, p));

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

/**
 * How far a door is by the page's own way (both the country's pixels) from `at`, the door in town
 * `town` (none: the town nearest it), in tiles, as a drive's two parts, each gone at its own pace: the
 * ends (from where you stand to your town's square, and from its square to the door: lanes) and the
 * roads between the two squares. Within one town, or where no roads join them, all of it straight, as
 * the ends.
 */
export function roadWayTo(region: Region, at: Place, door: Place, town: number | null = null): Drive {
  const here = nearestTown(region, at);
  const there = town === null ? nearestTown(region, door) : region.layout.towns[town];
  const straight = { lanes: Math.hypot(door.x - at.x, door.y - at.y) / 16, roads: 0 };
  if (here === undefined || there === undefined || here.id === there.id) return straight;
  const key = `${here.id}>${there.id}`;
  if (!ROADS.has(key)) {
    const way = roadsWay(region.layout, here.id, there.id);
    ROADS.set(key, way === null ? null : along(way));
  }
  const roads = ROADS.get(key) ?? null;
  if (roads === null) return straight;
  const ends =
    Math.hypot(here.x - at.x / 16, here.y - at.y / 16) + Math.hypot(door.x / 16 - there.x, door.y / 16 - there.y);
  return { lanes: ends, roads };
}

/** How far a door is by road (`roadWayTo`), in tiles. */
export const roadTilesTo = (region: Region, at: Place, door: Place, town: number | null = null): number =>
  tilesOf(roadWayTo(region, at, door, town));

/** A drive's tiles, its lanes and its roads. */
export const tilesOf = (d: Drive): number => d.lanes + d.roads;

/** A drive as Leaf measures it, from your home's gate (#516), in tiles: through towns' lanes at each end, and along the roads between towns. */
export interface Drive {
  readonly lanes: number;
  readonly roads: number;
}

/** Whether a value is a number of tiles: whole, none below 0. */
const isTiles = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

/** A drive in Leaf's answer: null for none, else two whole numbers, none below 0; undefined for anything else. */
export function driveOf(v: unknown): Drive | null | undefined {
  if (v === null) return null;
  if (!isRecord(v)) return undefined;
  return isTiles(v.lanes) && isTiles(v.roads) ? { lanes: v.lanes, roads: v.roads } : undefined;
}

/**
 * A way to a place as the page says it: its length by the page's own way from where you stand, in its
 * two parts (`parts`: `roadWayTo`), whether it is walked, and the drive Leaf measured to it from your
 * home's gate where that is where you set off (`drive`).
 */
export interface Way {
  readonly parts: Drive;
  readonly walk?: boolean;
  readonly drive?: Drive | null;
}

/**
 * How long a drive takes, in seconds (`driveSeconds`, each part at its own pace): Leaf's lanes and
 * roads where it measured them; else the page's own, its ends at the lane pace and its roads at the
 * road pace, so it errs the way Leaf's does.
 */
export const waySeconds = (way: Way): number => driveSeconds(way.drive ?? way.parts);

/** A drive's whole minutes, the nearest, a minute or more; none under a minute. */
const minutesOf = (seconds: number): number | null => (seconds < 60 ? null : Math.round(seconds / 60));

/** So many minutes, in words: "1 minute", "10 minutes". */
const minutesText = (m: number): string => (m === 1 ? "1 minute" : `${whole(m)} minutes`);

/**
 * How far a way is, in words, wherever the page says it: a place's card on the map, Your places, Home's
 * tip. On foot, and a drive under a minute, its tiles by the page's own way ("40 tiles", "Here" under
 * one); a longer drive, its time with "about" ("about 10 minutes"), never a bare count of tiles.
 */
export function wayWords(way: Way): string {
  const m = way.walk === true ? null : minutesOf(waySeconds(way));
  if (m !== null) return `about ${minutesText(m)}`;
  const tiles = tilesOf(way.parts);
  return tiles < 1 ? "Here" : tilesText(tiles);
}

/** A trip drives are told by (`figure/trip.ts`, `Trip`): which of its drives is under way, or was last. */
interface Leg {
  readonly leg: number;
  readonly share?: number | null;
  readonly total?: number | null;
}

/**
 * The way each trip's last drive set off on, as the page said it at the press, and which of the trip's
 * drives that was (`Trip.leg`): how much is left of it is told from it (`leftWords`). Kept by the trip,
 * as each counts its drives from 1: another trip's drive is never told in it.
 */
const setOff = new WeakMap<Leg, { readonly leg: number; readonly way: Way }>();

/** A drive set off on the trip, on the way the page said it (a place's card, Your places, Home). */
export function drivingOn(trip: Leg, way: Way): void {
  setOff.set(trip, { leg: trip.leg, way: { ...way, walk: false } });
}

/**
 * How much is left of the trip's drive, `left` tiles of it (`Trip.left`, at least 1), in the same words
 * as where it set off (`wayWords`): the way it set off on (Leaf's drive or the page's own two parts) cut
 * by the share of the drive left (`Trip.share`: of the trap's own way, which is what `left` counts, not of
 * the way as said at the press), so a drive of a minute or more says about how long; under a minute, the
 * tiles of its own way left. A drive the page noted nothing of (`drivingOn`) is all road: the road distance
 * it set off with (`Trip.total`), cut so.
 */
export function leftWords(trip: Leg, left: number): string {
  const noted = setOff.get(trip);
  const way = noted?.leg === trip.leg ? noted.way : null;
  const [share, total] = [trip.share ?? null, trip.total ?? null];
  const own: Way = { parts: { lanes: 0, roads: left } };
  // Noted nothing of: the road distance it set off with, all road.
  const said: Way | null =
    way !== null ? way : share === null || total === null ? null : { parts: { lanes: 0, roads: total } };
  if (said === null) return wayWords(own);
  const k = share ?? Math.min(1, left / Math.max(1, tilesOf(said.parts)));
  const cut = (d: Drive): Drive => ({ lanes: d.lanes * k, roads: d.roads * k });
  const rest: Way = {
    parts: cut(said.parts),
    drive: said.drive === null || said.drive === undefined ? null : cut(said.drive),
  };
  // Under a minute, the tiles of its own way left; a minute or more, the press's words cut to what is left.
  return minutesOf(waySeconds(rest)) === null ? wayWords(own) : wayWords(rest);
}

/**
 * How far a place is from where a drive would set off, in a line: from your home (an outpost's offer, a
 * card pressed inside your home's fence), or from here (`from`: a card pressed inside an outpost's).
 * "About 10 minutes' drive from your home."; a drive under a minute says so; a walk, its tiles. Leaf's
 * drive where it measured one (`Drive`), else the way as the page says it (`Way`).
 */
export function fromHomeWords(way: Drive | Way, from = "your home"): string {
  const w: Way = "parts" in way ? way : { parts: way, drive: way };
  if (w.walk === true) return `${tilesText(tilesOf(w.parts))} from ${from}.`;
  const m = minutesOf(waySeconds(w));
  if (m === null) return `Under a minute's drive from ${from}.`;
  return `About ${m === 1 ? "1 minute's" : `${whole(m)} minutes'`} drive from ${from}.`;
}

/**
 * How far a place is, as the page says it where you stand (`parts`, the page's own way; `walk`, walked
 * there): Leaf measures from your home's gate, so at home (`atHome`: within Home's walk of that gate)
 * with Leaf's drive where it gave one.
 */
export const wayFrom = (atHome: boolean, drive: Drive | null | undefined, parts: Drive, walk = false): Way => ({
  parts,
  walk,
  drive: atHome ? (drive ?? null) : null,
});

/** Leaf's drives to your places from your home's gate (`GET /v1/game/country/places`): the home's, and each outpost's by its site; or coming, shut, failed. */
export type PlaceDrives =
  | { readonly is: "drives"; readonly home: Drive | null; readonly outposts: ReadonlyMap<number, Drive> }
  | { readonly is: "coming"; readonly seconds: number }
  | { readonly is: "shut" }
  | { readonly is: "failed" };

/** `GET /v1/game/country/places`, read: each place a site, a kind and a drive (null where no way joins them); anything else, `failed`. */
export function readPlaceDrives(a: Answer): PlaceDrives {
  if (shut(a)) return { is: "shut" };
  if (!isRecord(a.body)) return { is: "failed" };
  if (a.status === 202 && a.body.code === "coming") return comingOf(a.body);
  if (a.status !== 200 || !Array.isArray(a.body.places)) return { is: "failed" };
  const read = a.body.places.map((p: unknown) => {
    const [site, drive] = isRecord(p) ? [num(p.site), driveOf(p.drive)] : [null, undefined];
    const kind = isRecord(p) && (p.kind === "home" || p.kind === "outpost") ? p.kind : null;
    return site === null || drive === undefined || kind === null ? null : { site, kind, drive };
  });
  if (read.some((p) => p === null)) return { is: "failed" };
  const places = read.filter((p) => p !== null);
  const outposts = new Map(
    places.flatMap((p) => (p.kind === "outpost" && p.drive !== null ? [[p.site, p.drive]] : [])),
  );
  return { is: "drives", home: places.find((p) => p.kind === "home")?.drive ?? null, outposts };
}

/** Asks Leaf for the drives to your places. */
export const askPlaceDrives = async (asking: Asking = askLeaf): Promise<PlaceDrives> =>
  readPlaceDrives(await asking("/v1/game/country/places"));

/** Leaf's drive to one of your places, from your home's gate; none where Leaf gave none. */
export const placeDrive = (drives: PlaceDrives, p: YourPlace): Drive | null =>
  drives.is !== "drives" ? null : p.kind === "home" ? drives.home : (drives.outposts.get(p.site ?? -1) ?? null);

/** Forgets Leaf's words on lands (a test's own page). */
export const forgetPlaces = (): void => asked.clear();
