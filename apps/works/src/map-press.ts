/**
 * A press on the map (the owner's calls, 12-07 and 12-08): at the Town and Country rungs the page is a
 * map, and a press shows what is under it on a card (`ui/place-card.ts`: a town, a site, one of your
 * places), never moving you; walking or driving there is the card's first button, which says how far.
 * At the Site rung too a press on a site that is not the yard you stand in, or on a name, opens its card;
 * a press on bare land there, or on the yard you stand in, walks, as nearer in. So a member looking at
 * the map never loses themselves by pressing it. The card stands beside the place and its name
 * (`CountryFar.boxOf`); on a phone, a sheet along the foot, the map is moved so the place shows in what
 * is left above it. As the map moves the card follows its place, and goes once the place has left the
 * screen.
 */
import type { Place } from "@sequoia-leaf/factory";
import { close } from "@sequoia-leaf/kit/card.ts";
import type { Box } from "@sequoia-leaf/kit/place.ts";
import type { Region } from "@sequoia-leaf/land";

import { holdView, inset, look, rungNow } from "./camera.ts";
import { youAt } from "./figure/you.ts";
import { atMap, clearMiddle } from "./ladder.ts";
import { countryFar, type MapPlace } from "./map/country.ts";
import { markerReach } from "./map/marker-reach.ts";
import { wordPixels } from "./map/plates.ts";
import { fromCountry, toCountry } from "./origin.ts";
import { S, toPage } from "./state.ts";
import { coverBoxes } from "./ui/covers.ts";
import { placeFeed } from "./ui/feed-place.ts";
import { followPlace, keepClearOf, placeHooks, placeShown, showPlace, stepPlace } from "./ui/place-card.ts";

// As a card's drive sets off, the view takes hold of you again, wherever the card had moved it.
placeHooks.setOff = () => holdView(false);
placeHooks.now = (place) => countryFar.now?.placeNow(place) ?? place;

/** Room kept round you by a place's card, in CSS pixels. */
const ROOM = 8;

/**
 * You on the screen (CSS pixels), your marker's size round you far out (`px` screen pixels to a pixel
 * of its letters) and `ROOM` more: what a place's card keeps clear of as it is placed, and is placed
 * again for once you come inside it (`keepClearOf`), one box for both.
 */
function youBox(px = wordPixels(window.devicePixelRatio || 1)): Box[] {
  const c = youAt();
  if (c === null) return [];
  const at = toPage(c.x, c.y);
  const r = markerReach(px) / (window.devicePixelRatio || 1) + ROOM;
  return [{ x: at.x - r, y: at.y - r, w: 2 * r, h: 2 * r }];
}

/** Where a place pressed is gone to on the page (its pixels): a town's square, a site's middle. */
function middleOf(region: Region, place: MapPlace): Place | null {
  if (place.is === "site") return fromCountry(place.site.cut.x * 16 + 8, place.site.cut.y * 16 + 8);
  const t = region.layout.towns[place.town];
  return t === undefined ? null : fromCountry(t.x * 16 + 8, t.y * 16 + 8);
}

/** Whether a place is the yard you stand in: the site under you. */
function standsIn(region: Region, place: MapPlace): boolean {
  const c = youAt();
  if (c === null || place.is !== "site") return false;
  const at = toCountry(c.x, c.y);
  return region.layout.siteAt(Math.floor(at.x / 16), Math.floor(at.y / 16))?.n === place.site.n;
}

/**
 * A press at a place of the page (`p`; on the screen at `pageX`, `pageY`): at the Town or Country rung,
 * what is there on its card, or none for bare land; at the Site rung, a site you do not stand in or a
 * name on its card, else nothing of the map's (a walk). Says whether it was the map's.
 */
export function pressedMap(p: Place, pageX: number, pageY: number): boolean {
  const site = rungNow() === "site";
  if (!site && !atMap()) return false;
  const far = countryFar.now;
  if (far === null) return !site;
  const at = toCountry(p.x, p.y);
  // At the Site rung a town's square is ground to walk on: a town is pressed there by its name alone.
  const place = far.placeAt(at.x / 16, at.y / 16, !site);
  if (site && (place === null || standsIn(far.region, place))) return false;
  // The place and its name on the screen (CSS pixels), for the card to keep clear of; the press itself where there is none.
  const box = (place === null ? null : screenBox(far, place)) ?? { x: pageX, y: pageY, w: 1, h: 1 };
  if (!showPlace(far.region, place, box, () => [...coverBoxes(), ...youBox()]) || place === null) return true;
  // The feed clear of the card now up.
  placeFeed();
  // On a phone the card is a sheet along the foot: the place brought into what is left above it (read once, as it is placed).
  const sheet = document.querySelector(".k-info.sheet:not(.top)");
  const mid = middleOf(far.region, place);
  if (sheet !== null && mid !== null)
    showAt(mid, window.innerWidth / 2, (inset.top + sheet.getBoundingClientRect().top) / 2);
  return true;
}

/** Where a place and its name are on the screen (CSS pixels), as the far map's last frame drew them. */
function screenBox(far: NonNullable<typeof countryFar.now>, place: MapPlace): Box | null {
  const b = far.boxOf(place);
  const dpr = window.devicePixelRatio || 1;
  return b === null ? null : { x: b.x0 / dpr, y: b.y0 / dpr, w: (b.x1 - b.x0) / dpr, h: (b.y1 - b.y0) / dpr };
}

/**
 * A frame: the place's card (`ui/place-card.ts`) says what is true of its place now, as the map has it,
 * and stands beside it where the map has moved it, never over you; once the place has left the screen,
 * the card goes.
 */
export function stepMapCard(): void {
  const [far, was] = [countryFar.now, placeShown()];
  stepPlace(was === null || far === null ? null : far.placeNow(was));
  const box = was === null || far === null ? null : screenBox(far, was);
  if (box === null || far === null) return;
  const off = box.x + box.w < 0 || box.y + box.h < 0 || box.x > window.innerWidth || box.y > window.innerHeight;
  if (off) close();
  else followPlace(box);
  // Never under the card: where you are drawn, against where it stands.
  keepClearOf(youBox(far.px)[0] ?? null);
}

/** Eases the view so a point of the page (`p`) shows at a point of the screen (`sx`, `sy`, CSS pixels): what `look` puts at the clear middle is `p` moved by the difference. */
function showAt(p: Place, sx: number, sy: number): void {
  const k = S.view.dpr / S.view.z;
  const mid = clearMiddle();
  look(p.x + (mid.x - sx) * k, p.y + (mid.y - sy) * k);
}
