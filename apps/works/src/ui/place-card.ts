/**
 * A place on the map, on a card (the owner's call, 12-07): at the Town and Country rungs a press on the
 * map never moves you; it shows what is there (`map/country.ts`, `placeAt`) on a card of the page's own
 * kind. A town: its name, its kind and what an outpost there brings, and how far it is by road. A site:
 * its name, whether it is free, yours or whose, and where it may be taken, its offer through what
 * already makes it (a home's: the site's card where you stand with no yard here, `home/here.ts`, else
 * the chooser at it; an outpost's, `offerOutpost`). Each says how far it is (`wayWords`), and its first
 * button goes there as Your places does (`Out.home`: walked when near, the trap called and driven by the
 * roads when far), the distance in its own words. Bare land shows no card. At the Site rung and nearer,
 * a press goes on moving you.
 *
 * While the card is up its place is marked on the map (`map/pressed.ts`), and the card stands beside the
 * place and its name on the side with the most room, clear of the interface (`ui/covers.ts`); on a phone
 * a sheet along the foot, the map moved so the place shows above it (`map-press.ts`). The card goes when
 * the rung changes, or a press lands elsewhere; through a drive it started it stays, till you are there.
 */
import { type DepositName, townNames } from "@sequoia-leaf/country";
import { item, ITEM_INFO, outpostRefusal, yardsOf } from "@sequoia-leaf/factory";
import { type Action, close, type Description, pick, register, watch } from "@sequoia-leaf/kit/card.ts";
import type { Box } from "@sequoia-leaf/kit/place.ts";
import type { Parcel, Plan, Region } from "@sequoia-leaf/land";

import { HOME_WALK, type Out, out, outHooks } from "../figure/out.ts";
import { offering as homeOffer } from "../home/offer.ts";
import type { MapPlace } from "../map/country.ts";
import { markPlace } from "../map/pressed.ts";
import { fromCountry, toCountry } from "../origin.ts";
import { thingsOf } from "../outposts/card.ts";
import { offerOutpost } from "../outposts/offer.ts";
import { roadTilesTo, wayWords } from "../places.ts";
import { S } from "../state.ts";
import { wander } from "../wander.ts";
import { offering as hereOffer } from "./abroad.ts";
import { coverBoxes } from "./covers.ts";
import { rungHooks } from "./rungs.ts";

/** What the card reads of you out in the country (`Out`): the region, where you are, and whether you are out of your own fence. */
export type Going = Pick<Out, "region" | "outside"> & { readonly abroad: Pick<Out["abroad"], "place"> };

/** What the page does as a card's drive sets off: the view takes hold of you (`map-press.ts`, the camera's). */
export const placeHooks: { setOff: () => void } = { setOff: () => undefined };

/** The kind of card a place on the map is. */
const KIND = "place";

/** What each kind of town is called on its card: the capital, and the four kinds outposts stand in. */
const TOWN_KINDS: Readonly<Record<string, string>> = {
  metropolis: "The capital",
  hills: "A hills town",
  harbour: "A harbour town",
  "wood-edge": "A town at a wood's edge",
  crossing: "A town at a river crossing",
  open: "A town in open country",
};

/** The place the card shows and the region it is read from, whether a drive it started is under way, the towns' names, and whether the cards know the kind. */
const held: {
  place: MapPlace | null;
  region: Region | null;
  driving: boolean;
  names: ReadonlyMap<number, string> | null;
  told: boolean;
} = { place: null, region: null, driving: false, names: null, told: false };

/** A thing's name as the rules say it. */
const named = (d: DepositName): string => ITEM_INFO[item(d)]?.name ?? d;

/** What an outpost in a town brings, in a line; for the capital, that homes are taken there. */
export function bringsWords(plan: Plan, town: number): string {
  const things = thingsOf(plan, town);
  return things === null
    ? "Homes are taken round it."
    : `An outpost here brings ${named(things[0]).toLowerCase()} and ${named(things[1]).toLowerCase()}.`;
}

/** A town's name, from the plan's towns. */
function townName(plan: Plan, town: number): string {
  held.names ??= townNames(plan.towns);
  return held.names.get(town) ?? "the country";
}

/** Where a place is gone to, in the country's pixels: a town's square, a site's gate (or its middle, with none). */
function doorOf(plan: Plan, place: MapPlace): { x: number; y: number } | null {
  if (place.is === "town") {
    const t = plan.towns[place.town];
    return t === undefined ? null : { x: t.x * 16 + 8, y: t.y * 16 + 8 };
  }
  const at = place.site.gate ?? place.site.cut;
  return { x: at.x * 16 + 8, y: at.y * 16 + 8 };
}

/** The card's first button: go there (walked when near, driven when far, as Home), with how far it is; none where you are not out. */
function goThere(o: Going | null, place: MapPlace): Action | null {
  const door = o === null ? null : doorOf(o.region.layout, place);
  if (o === null || door === null) return null;
  const at = toCountry(o.abroad.place.x, o.abroad.place.y);
  const town = place.is === "town" ? place.town : place.site.town;
  const tiles = roadTilesTo(o.region, at, door, town);
  const walk = Math.hypot(door.x - at.x, door.y - at.y) / 16 <= HOME_WALK;
  // Inside your own fence nothing comes for you (`Out.home`): you walk out of your gate first.
  const inside = !o.outside;
  const how = walk ? "Walk there" : "Drive there";
  return {
    // The one number the card exists to give, in the button's own words.
    label: inside ? `${how} from your gate` : `${how}: ${wayWords(tiles)}`,
    look: "wood sm",
    ...(inside ? { off: true, about: "Walk out of your gate first: the trap does not come into your yard." } : {}),
    on: () => {
      // The card stays up through the drive it started, till you are there (`stepPlace`).
      held.driving = true;
      if (yours(place)) out()?.home(undefined, tiles);
      else out()?.home(fromCountry(door.x, door.y), tiles);
      // The view goes with you as you set off, wherever the card had moved it (`map-press.ts`).
      placeHooks.setOff();
    },
  };
}

/** Whether a place is your home's site. */
const yours = (place: MapPlace): boolean => place.is === "site" && place.look === "yours";

/** Whether a site is one of your outposts. */
const yourOutpost = (p: Parcel): boolean => yardsOf(S.home).some((y) => y.site === p.n);

/** Whether a free site is for you to take: a home site of the capital's (a move or a first home), or an outpost site while you may take another. */
function forYou(plan: Plan, p: Parcel): boolean {
  if (thingsOf(plan, p.town) === null) return true;
  const no = outpostRefusal(S.home, Number.POSITIVE_INFINITY);
  return no === null || (no.code !== "too_many" && no.code !== "not_yet");
}

/** What a site's card says of it under its name: yours, whose, free, or not for you yet. */
function siteTag(plan: Plan, place: Extract<MapPlace, { is: "site" }>): string {
  const p = place.site;
  if (place.look === "yours") return "Your home";
  if (yourOutpost(p)) return "Your outpost";
  if (place.holder !== null) return `${place.holder}'s`;
  return forYou(plan, p) ? "Free" : "Free, but not for you yet";
}

/** What a site is, in a line: a home site of its town, or an outpost site and what an outpost there brings. */
function siteGlance(plan: Plan, p: Parcel): string {
  const town = townName(plan, p.town);
  if (thingsOf(plan, p.town) === null) return `A home site of ${town}.`;
  const no = outpostRefusal(S.home, Number.POSITIVE_INFINITY);
  const yet = forYou(plan, p) || no === null ? "" : ` ${no.why}.`;
  return `An outpost site in ${town}. ${bringsWords(plan, p.town)}${yet}`;
}

/** A free site's offer, through what already makes it: an outpost's, or a home's (where you stand with no yard here, else the chooser at it). */
function offerOf(plan: Plan, place: Extract<MapPlace, { is: "site" }>): Action | null {
  const p = place.site;
  if (place.look !== "free" || place.holder !== null || !forYou(plan, p)) return null;
  const chooser = homeOffer.chooser;
  const open =
    thingsOf(plan, p.town) !== null
      ? (["Outpost offer", () => offerOutpost(p.n)] as const)
      : wander.yardless
        ? (["Start your yard here", () => hereOffer.show(p.n)] as const)
        : chooser === null
          ? null
          : (["Make it your home", () => chooser.showAt(p.n)] as const);
  if (open === null) return null;
  const [label, offer] = open;
  return {
    label,
    look: "gold sm",
    on: () => {
      close();
      offer();
    },
  };
}

/** What a place's card says, read from the plan: its name, what it is, and its buttons (going there with `o`, you out in the country). */
export function placeCard(plan: Plan, place: MapPlace, o: Going | null): Description {
  const go = goThere(o, place);
  if (place.is === "town") {
    const t = plan.towns[place.town];
    return {
      name: townName(plan, place.town),
      tag: TOWN_KINDS[t?.kind ?? ""] ?? "A town",
      glance: bringsWords(plan, place.town),
      actions: go === null ? [] : [go],
    };
  }
  const offer = offerOf(plan, place);
  const name = place.name ?? (yours(place) ? "Your home" : `A site in ${townName(plan, place.site.town)}`);
  return {
    name: yours(place) && place.name !== null ? `Your home: ${place.name}` : name,
    tag: siteTag(plan, place),
    glance: siteGlance(plan, place.site),
    actions: [...(go === null ? [] : [go]), ...(offer === null ? [] : [offer])],
  };
}

/** The reference a place's card is asked for by. */
const refOf = (place: MapPlace): string =>
  `${KIND}:${place.is === "town" ? `town-${place.town}` : `site-${place.site.n}`}`;

/** The card's place forgotten: nothing marked, no drive kept. */
function forget(): void {
  Object.assign(held, { place: null, driving: false });
  markPlace(null, null);
}

/** The card kind told the cards once, with what puts the card and its mark away: the card closed (a press elsewhere), the rung changed (not in its own drive). */
function tell(): void {
  if (held.told) return;
  held.told = true;
  register(KIND, (id) => {
    const [shown, on] = [held.place, held.region];
    return shown === null || on === null || refOf(shown) !== `${KIND}:${id}`
      ? null
      : placeCard(on.layout, shown, out());
  });
  watch((_pointed, pinned) => {
    if (held.place !== null && pinned !== refOf(held.place)) forget();
  });
  rungHooks.stepped = () => {
    if (held.place !== null && !held.driving) close();
  };
  // Through the drive it started, the card rides along with you (`Out.step` lets other cards go as you move).
  outHooks.rides = (ref) => held.driving && held.place !== null && ref === refOf(held.place);
}

/**
 * Shows a place pressed on the map on its card, its place and its name `box` on the screen (CSS pixels)
 * kept clear, and what `clear` gives (the interface over the map, you), and marks it; or puts the card
 * away for bare land. Gives whether a card is up.
 */
export function showPlace(
  region: Region,
  place: MapPlace | null,
  box: Box,
  clear: () => readonly Box[] = coverBoxes,
): boolean {
  if (place === null) {
    close();
    forget();
    return false;
  }
  tell();
  Object.assign(held, { place, region, driving: false });
  markPlace(region, place);
  // Beside the place on the side with most room, clear of the interface; on a phone a sheet at the foot (`Keep`).
  return pick(refOf(place), box.x, box.y, box.w, box.h, { clear, foot: true });
}

/** A frame: a drive the card started has ended (you are there, or it was called off): the card goes. */
export function stepPlace(): void {
  if (!held.driving) return;
  const left = out()?.trip.left ?? null;
  if (left === null || left < 1) close();
}
