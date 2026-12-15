/**
 * Your places: with an outpost, Home in the country's bar (`abroad.ts`) is a
 * short list, as a card pinned beside it: Home first, then each outpost by its town (`placeName`),
 * each with how far it is in its button's words (`wayWords`): on foot, tiles; a drive, about how long,
 * by Leaf's drive from your home's gate at home (`placeDrive`, asked as the list opens), else by the
 * page's own way from where you stand (`roadWay`). Choosing one takes you there as Home does: walked when near, the trap called
 * and driven there by the roads when far, and the trap's button says how far is left. With one yard,
 * or none here, Home goes straight home.
 */
import { CAPITAL_NAME, townNames } from "@sequoia-leaf/country";
import { yardsOf } from "@sequoia-leaf/factory";
import { close, type Description, pick, refresh, register, shown } from "@sequoia-leaf/kit/card.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { HOME_WALK, type Out, out } from "../figure/out.ts";
import { fromCountry, toCountry } from "../origin.ts";
import {
  askPlaceDrives,
  drivingOn,
  placeDoor,
  placeDrive,
  type PlaceDrives,
  placeName,
  roadWay,
  roadWayTo,
  tilesOf,
  type Way,
  wayFrom,
  wayWords,
  type YourPlace,
  yourPlaces,
} from "../places.ts";
import { S } from "../state.ts";

/** The list's card's reference. */
export const PLACES_REF = "places:yours";

/** Your places as last found, Leaf's drives to them, the towns' names once worked out, and whether the cards know the list. */
const held: {
  places: readonly YourPlace[];
  drives: PlaceDrives;
  towns: ReadonlyMap<number, string> | null;
  told: boolean;
} = { places: [], drives: { is: "failed" }, towns: null, told: false };

/** How far a place of yours is: the page's own length from where you stand, walked when near; at home (within Home's walk of its gate) with Leaf's drive from there where it gave one. */
function wayTo(o: Out, p: YourPlace): Way {
  const parts = roadWay(o.region, toCountry(o.abroad.place.x, o.abroad.place.y), p);
  return wayFrom(o.homeTiles() <= HOME_WALK, placeDrive(held.drives, p), parts, tilesOf(parts) <= HOME_WALK);
}

/** Words kept on one line (spaces that do not break): a row that wraps breaks before its way, never inside it. */
const together = (words: string): string => words.replaceAll(" ", "\u00a0");

/** Takes you to a place of yours: Home's own way for the home, else just outside its gate; how far it is is how far is left as you go. */
function goTo(p: YourPlace): void {
  close();
  const o = out();
  if (o === null) return;
  const way = wayTo(o, p);
  const tiles = tilesOf(way.parts);
  // Its name, as the list says it: the bar says where the trap is going, and how much is left in the list's words.
  const name = placeName(p, held.places, held.towns ?? new Map());
  const door = placeDoor(p);
  const went = p.kind === "home" ? o.home(undefined, tiles, name) : o.home(fromCountry(door.x, door.y), tiles, name);
  if (went !== null) drivingOn(o.trip, way);
}

/** What the list says: each place, its name and how far by road, a button that takes you there. */
export function placesCard(): Description | null {
  const o = out();
  const places = held.places;
  if (o === null || places.length < 2) return null;
  held.towns ??= townNames(o.region.layout.towns);
  const towns = held.towns;
  // Inside a fence, where a trap may not come, the trap that takes you waits at that yard's gate.
  const [waits, by] = [o.trapWaitsAt, o.gateName()];
  return {
    name: "Your places",
    tag:
      waits !== null
        ? `The trap waits at ${waits}: walk to it and it drives you there.`
        : by === null
          ? "Home and your outposts"
          : `The trap waits at ${by}, and you walk out to it.`,
    actions: places.map((p) => ({
      // How far it is in the button's own words: "Outpost in Broadfield: about 3 minutes", "Home: 2 tiles".
      label: `${placeName(p, places, towns)}: ${together(wayWords(wayTo(o, p)))}`,
      // Onto a second line where it does not fit (`index.html`).
      look: "wood sm wraps",
      on: () => goTo(p),
    })),
  };
}

/** Whether Home lists your places (more than one yard of yours here) rather than going home: what its press does, and so what its tip says (`homeWords`). */
export const listsPlaces = (o: { readonly yardless: boolean }): boolean => !o.yardless && yardsOf(S.world).length >= 2;

/** Home pressed in the country's bar (`button`): with more than one yard of yours, the list beside it; else home. */
export function pressHome(button: HTMLElement): void {
  const o = out();
  if (o === null) return;
  if (listsPlaces(o)) void showPlaces(button);
  else homeByRoad(o);
}

/** Home, as Home goes: how far it is by road (`roadTilesTo`, its town the nearest its gate) is how far is left as you go. */
function homeByRoad(o: NonNullable<ReturnType<typeof out>>): void {
  const [at, to] = [toCountry(o.abroad.place.x, o.abroad.place.y), o.homeAt()];
  const parts = roadWayTo(o.region, at, toCountry(to.x, to.y));
  if (o.home(to, tilesOf(parts), o.yardless ? CAPITAL_NAME : "Home") !== null) drivingOn(o.trip, { parts });
}

/** The list beside Home, once Leaf has said where each of your yards stands; home where it places fewer than two. */
async function showPlaces(button: HTMLElement): Promise<void> {
  // Leaf's drives asked as the list opens; while it is working them out, the page's own lengths.
  const [places, drives] = await Promise.all([yourPlaces(S.world), askPlaceDrives()]);
  held.drives = drives;
  const o = out();
  if (o === null) return;
  if (places.length < 2) {
    homeByRoad(o);
    return;
  }
  held.places = places;
  if (!held.told) register("places", () => placesCard());
  held.told = true;
  const r = button.getBoundingClientRect();
  pick(PLACES_REF, r.x, r.y, r.width, r.height);
  if (drives.is === "coming") askAgain(drives.seconds);
}

/** Leaf still working the drives out: asked again when it says, the list says them if it is still up. */
function askAgain(seconds: number): void {
  scope().after(
    seconds * 1000,
    () => {
      if (shown()?.ref !== PLACES_REF) return;
      void askPlaceDrives().then((drives) => {
        held.drives = drives;
        refresh();
        if (drives.is === "coming") askAgain(drives.seconds);
        return drives;
      });
    },
    "places",
  );
}
