/**
 * A press on the map (the owner's call, 12-07): at the Town and Country rungs the page is a map, and a
 * press shows what is under it on a card (`ui/place-card.ts`: a town, a site, one of your places), never
 * moving you; walking or driving there is the card's first button, which says how far. At the Site rung
 * and nearer a press goes on as it does: a walk, or a drive.
 */
import type { Place } from "@sequoia-leaf/factory";

import { rungNow } from "./camera.ts";
import { countryside } from "./countryside.ts";
import { countryFar } from "./map/country.ts";
import { toCountry } from "./origin.ts";
import { showPlace } from "./ui/place-card.ts";

/** A press at a place of the page (`p`; on the screen at `pageX`, `pageY`): at the Town or Country rung, what is there on its card, or none for bare land; says whether it was the map's. */
export function pressedMap(p: Place, pageX: number, pageY: number): boolean {
  const r = rungNow();
  if (r !== "town" && r !== "country") return false;
  const [far, c] = [countryFar.now, countryside()];
  if (far === null || c === null) return true;
  const at = toCountry(p.x, p.y);
  showPlace(c.region.region, far.placeAt(at.x / 16, at.y / 16), pageX, pageY);
  return true;
}
