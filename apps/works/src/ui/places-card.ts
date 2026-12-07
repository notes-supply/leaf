/**
 * Your places (`docs/COUNTRY.md` 10): with an outpost, Home in the country's bar (`abroad.ts`) is a
 * short list, as a card pinned beside it: Home first, then each outpost by its town (`placeName`),
 * each with how far it is by road from where you stand (`roadTiles`). Choosing one takes you there
 * as Home does: walked when near, the trap called and driven there by the roads when far, and the
 * trap's button says how far is left. With one yard, or none here, Home goes straight home.
 */
import { CAPITAL_NAME, townNames } from "@sequoia-leaf/country";
import { yardsOf } from "@sequoia-leaf/factory";
import { close, type Description, pick, register } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";

import { out } from "../figure/out.ts";
import { fromCountry, toCountry } from "../origin.ts";
import { placeDoor, placeName, roadTiles, roadTilesTo, wayWords, type YourPlace, yourPlaces } from "../places.ts";
import { S } from "../state.ts";

/** The list's card's reference. */
export const PLACES_REF = "places:yours";

/** Your places as last found, the towns' names once worked out, and whether the cards know the list. */
const held: { places: readonly YourPlace[]; towns: ReadonlyMap<number, string> | null; told: boolean } = {
  places: [],
  towns: null,
  told: false,
};

/** Takes you to a place of yours: Home's own way for the home, else just outside its gate; how far it is by road is how far is left as you go. */
function goTo(p: YourPlace): void {
  close();
  const o = out();
  if (o === null) return;
  const tiles = roadTiles(o.region, toCountry(o.abroad.place.x, o.abroad.place.y), p);
  // Its name, as the list says it: the bar says where the trap is going.
  const name = placeName(p, held.places, held.towns ?? new Map());
  if (p.kind === "home") {
    o.home(undefined, tiles, name);
    return;
  }
  const door = placeDoor(p);
  o.home(fromCountry(door.x, door.y), tiles, name);
}

/** What the list says: each place, its name and how far by road, a button that takes you there. */
export function placesCard(): Description | null {
  const o = out();
  const places = held.places;
  if (o === null || places.length < 2) return null;
  held.towns ??= townNames(o.region.layout.towns);
  const towns = held.towns;
  const at = toCountry(o.abroad.place.x, o.abroad.place.y);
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
      label: placeName(p, places, towns),
      look: "wood sm",
      after: el("span", "k-label", { text: wayWords(roadTiles(o.region, at, p)) }),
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
  o.home(to, roadTilesTo(o.region, at, toCountry(to.x, to.y)), o.yardless ? CAPITAL_NAME : "Home");
}

/** The list beside Home, once Leaf has said where each of your yards stands; home where it places fewer than two. */
async function showPlaces(button: HTMLElement): Promise<void> {
  const places = await yourPlaces(S.world);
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
}
