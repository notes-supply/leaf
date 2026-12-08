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
 * a sheet along the foot, the map moved so the place shows above it (`map-press.ts`).
 *
 * The card is the map's, not the walk's (the owner's call): nothing you do moving lets it go. It goes on
 * a press elsewhere (that place's card) or on bare land, as the rung changes, on Escape, and as its own
 * way there is taken: the drive setting off. It follows its place as the map moves, and goes once its
 * place has left the screen. The place stays marked through the drive to it for as long as the bar says
 * how far is left of that drive (`tilesLeftSaid`). What it says is made again when that changes: the
 * claims the map hears, how far it is, what its button would do.
 */
import { type DepositName, townNames } from "@sequoia-leaf/country";
import { item, ITEM_INFO, outpostRefusal, yardsOf } from "@sequoia-leaf/factory";
import {
  type Action,
  canvasCard,
  close,
  type Description,
  moveCard,
  pick,
  refresh,
  register,
  watch,
} from "@sequoia-leaf/kit/card.ts";
import { type Box, type Keep, overlaps } from "@sequoia-leaf/kit/place.ts";
import type { Parcel, Plan, Region } from "@sequoia-leaf/land";

import { HOME_WALK, type HomeWay, type Out, out, outHooks } from "../figure/out.ts";
import { offering as homeOffer } from "../home/offer.ts";
import type { MapPlace } from "../map/country.ts";
import { markPlaces } from "../map/pressed.ts";
import { fromCountry, toCountry } from "../origin.ts";
import { thingsOf } from "../outposts/card.ts";
import { heardDrives, outpostsOn } from "../outposts/leaf.ts";
import { mayTakeOutpost } from "../outposts/may.ts";
import { offerOutpost } from "../outposts/offer.ts";
import {
  type Drive,
  drivingOn,
  fromHomeWords,
  outpostName,
  roadWayTo,
  tilesOf,
  townKindWords,
  type Way,
  wayFrom,
  wayWords,
} from "../places.ts";
import { S } from "../state.ts";
import { wander } from "../wander.ts";
import { offering as hereOffer, tilesLeftSaid } from "./abroad.ts";
import { coverBoxes } from "./covers.ts";
import { rungHooks } from "./rungs.ts";

/** What the card reads of you out in the country (`Out`): the region, where you are, where Home is, and what going somewhere would do (`wayTo`). */
export type Going = Pick<Out, "region" | "wayTo" | "homeAt" | "homeTiles"> & {
  readonly abroad: Pick<Out["abroad"], "place">;
};

/**
 * What the page does as a card's drive sets off: the view takes hold of you (`map-press.ts`, the camera's);
 * and a place as the map has it now (`now`, the far map's `placeNow`): taken a moment ago, yours.
 */
export const placeHooks: { setOff: () => void; now: (place: MapPlace) => MapPlace } = {
  setOff: () => undefined,
  now: (place) => place,
};

/** The kind of card a place on the map is. */
const KIND = "place";

/**
 * The place the card shows, as the map has it now, and the region it is read from; where it stood on the
 * screen when the card was last placed beside it, where the card itself stands (`Keep.placed`), how the
 * card is placed (`Keep`), and what it says (`print`). The drive its button set off (its place, the trip, and which of its drives), marked while the bar says how
 * far is left of it; the places marked now. The towns' names, and whether the cards know the kind.
 */
const held: {
  place: MapPlace | null;
  region: Region | null;
  at: Box | null;
  card: { readonly at: Box; readonly sheet: boolean } | null;
  keep: Keep;
  print: string;
  state: string;
  drive: { readonly place: MapPlace; readonly trip: { readonly leg: number }; readonly leg: number } | null;
  marked: string;
  names: ReadonlyMap<number, string> | null;
  told: boolean;
  /** How many places' cards have been shown: one shown since a card's own follow-up was made outranks it. */
  shows: number;
  /** The towns ringed by Show the towns (`markTowns`), and whether the map has been seen with them since. */
  towns: { readonly places: readonly MapPlace[]; seen: boolean };
} = {
  place: null,
  region: null,
  at: null,
  card: null,
  keep: {},
  print: "",
  state: "",
  drive: null,
  marked: "",
  names: null,
  told: false,
  shows: 0,
  towns: { places: [], seen: false },
};

/** A thing's name as the rules say it. */
const named = (d: DepositName): string => ITEM_INFO[item(d)]?.name ?? d;

/** What an outpost in a town brings, in a line (`lead`: what brings it, "An outpost here"); for the capital, that homes are taken there. */
export function bringsWords(plan: Plan, town: number, lead = "An outpost here"): string {
  const things = thingsOf(plan, town);
  return things === null
    ? "Homes are taken round it."
    : `${lead} brings ${named(things[0]).toLowerCase()} and ${named(things[1]).toLowerCase()}.`;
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

/** Why a way there is off where you are, in words: what `home` would not do now (`HomeWay`). */
const OFF: Readonly<Record<Exclude<HomeWay, "walk" | "drive">, string>> = {
  inside: "Walk out of your gate first: the trap does not come into your yard.",
  coming: "The trap is coming: wait till you are up in it.",
  up: "You are getting up into the trap.",
  down: "You are getting down from the trap.",
  fenced: "The trap cannot come into this yard: walk out of it first.",
};

/** Whether you are at home: within Home's walk of your home's gate, where Leaf measures its drives from (#516). */
const atHome = (o: Pick<Out, "homeTiles">): boolean => o.homeTiles() <= HOME_WALK;

/** How far a place is, as the card says it (`wayFrom`): the page's own way from where you stand (`parts`), walked or driven, and at home Leaf's drive to its site where Leaf gave one (`heardDrives`). */
const wayOf = (o: Going, place: MapPlace, parts: Drive, walk: boolean): Way =>
  wayFrom(atHome(o), place.is === "site" ? heardDrives.get(place.site.n) : undefined, parts, walk);

/** At home, Leaf is asked for its drives to an outpost town's sites, as the site's offer asks (`outposts/leaf.ts`): the card says it once it comes. */
function askDrive(plan: Plan, place: MapPlace): void {
  const o = out();
  if (place.is !== "site" || o === null || !atHome(o) || heardDrives.has(place.site.n)) return;
  if (thingsOf(plan, place.site.town) !== null) void outpostsOn().choices(place.site.town);
}

/** Where going to a place sends you, in the page's pixels: your home's gate as Home has it, else the place's door. */
const sentTo = (o: Pick<Out, "homeAt">, place: MapPlace, door: { x: number; y: number }) =>
  yours(place) ? o.homeAt() : fromCountry(door.x, door.y);

/** The way to a place from where you stand: its door, its length in tiles, what a press would do (`Out.wayTo`), whether it is walked, and the way as the card says it. */
interface WayThere {
  readonly door: { x: number; y: number };
  readonly tiles: number;
  readonly way: HomeWay;
  readonly walks: boolean;
  readonly far: Way;
}

/** The way to a place from where you stand (`o`); none where you are not out, or it has no door. */
function goingTo(o: Going | null, place: MapPlace): WayThere | null {
  const door = o === null ? null : doorOf(o.region.layout, place);
  if (o === null || door === null) return null;
  const at = toCountry(o.abroad.place.x, o.abroad.place.y);
  const parts = roadWayTo(o.region, at, door, place.is === "town" ? place.town : place.site.town);
  const way = o.wayTo(sentTo(o, place, door));
  // Off, it says what it would be once it can: driven while the trap comes for you, else as near or far.
  const near = Math.hypot(door.x - at.x, door.y - at.y) / 16 <= HOME_WALK;
  const walks = way === "walk" || (near && way !== "drive" && way !== "coming" && way !== "up");
  return { door, tiles: tilesOf(parts), way, walks, far: wayOf(o, place, parts, walks) };
}

/**
 * The card's first button: go there as Home does (`Out.home`), with how far it is; none where you are
 * not out. Its words say what the press does now (`Out.wayTo`): walked, driven, or off, and why.
 */
function goThere(o: Going | null, place: MapPlace, g: WayThere | null): Action | null {
  if (o === null || g === null) return null;
  const { door, tiles, way, far } = g;
  const how = g.walks ? "Walk there" : "Drive there";
  if (way !== "walk" && way !== "drive") {
    const label = way === "inside" ? `${how} from your gate` : `${how}: ${wayWords(far)}`;
    return { label, look: "wood sm wraps", off: true, about: OFF[way], on: () => undefined };
  }
  return {
    // The one number the card exists to give, in the button's own words.
    label: `${how}: ${wayWords(far)}`,
    // Its words can be long on a phone: onto a second line where they do not fit (`index.html`).
    look: "wood sm wraps",
    on: () => {
      const go = out();
      if (
        go === null ||
        go.home(yours(place) ? undefined : sentTo(go, place, door), tiles, nameOf(o.region.layout, place)) === null
      )
        return;
      // The bar says how much is left in the card's words (`leftWords`).
      drivingOn(go.trip, far);
      // The drive setting off closes the card; its place stays marked while the bar says how far is left of it.
      held.drive = { place, trip: go.trip, leg: go.trip.leg };
      close();
      // The view goes with you as you set off, wherever the card had moved it (`map-press.ts`).
      placeHooks.setOff();
    },
  };
}

/** Inside your own fence the button cannot say how far (it is off till you walk out of your gate): the card says it in a line of its own, from your home or from here. */
function fromHomeLine(g: WayThere | null, place: MapPlace): string {
  if (g === null || g.way !== "inside" || standingIn(place)) return "";
  // The way is measured from where you stand: inside your home that is your home; inside an outpost of yours, here.
  return ` ${fromHomeWords(g.far, S.world.home === null ? "your home" : "here")}`;
}

/** Whether a place is the yard you stand in (your home's site from inside your home, an outpost's from inside it): no line of how far. */
const standingIn = (place: MapPlace): boolean =>
  place.is === "site" && (place.site.n === S.world.site || (yours(place) && S.world.home === null));

/** What the bar calls a place a drive goes to (`Trip.to`): a town by its name; your home, Home; your outpost as Your places names it; a site by its name, else by its town's. */
function nameOf(plan: Plan, place: MapPlace): string {
  if (place.is === "town") return townName(plan, place.town);
  if (yours(place)) return "Home";
  return outpostNamed(plan, place.site) ?? place.name ?? townName(plan, place.site.town);
}

/** Whether a site is one of your outposts. */
const yourOutpost = (p: Parcel): boolean => yardsOf(S.home).some((y) => y.site === p.n);

/** Whether a place is your home's site: marked yours on the map and none of your outposts, which the map marks yours too. */
const yours = (place: MapPlace): boolean => place.is === "site" && place.look === "yours" && !yourOutpost(place.site);

/** An outpost of yours as Your places names it (`outpostName`: by its town, in the order taken); none for a site not yours. */
function outpostNamed(plan: Plan, p: Parcel): string | null {
  if (!yourOutpost(p)) return null;
  const inTown = yardsOf(S.home).flatMap((y) =>
    y.site !== null && plan.siteKnown(y.site)?.town === p.town ? [y.site] : [],
  );
  return outpostName(Math.max(0, inTown.indexOf(p.n)), townName(plan, p.town));
}

/** Whether a free site is for you to take: a home site of the capital's (a move or a first home), or an outpost site while you may take another. */
function forYou(plan: Plan, p: Parcel): boolean {
  return thingsOf(plan, p.town) === null || mayTakeOutpost(S.home);
}

/** What a site's card says of it under its name: yours, whose, free, or not for you yet. */
function siteTag(plan: Plan, place: Extract<MapPlace, { is: "site" }>): string {
  const p = place.site;
  if (yours(place)) return "Your home";
  if (yourOutpost(p)) return "Your outpost";
  if (place.holder !== null) return `${place.holder}'s`;
  return forYou(plan, p) ? "Free" : "Free, but not for you yet";
}

/**
 * What a site is, in a line: a home site of its town; an outpost of yours and what it brings; or an
 * outpost site, what an outpost there brings, and, where you may take none now, why (a free site's
 * word alone).
 */
function siteGlance(plan: Plan, p: Parcel): string {
  const town = townName(plan, p.town);
  if (thingsOf(plan, p.town) === null) return `A home site of ${town}.`;
  if (yourOutpost(p)) return bringsWords(plan, p.town, "It");
  const no = outpostRefusal(S.home, Number.POSITIVE_INFINITY);
  const yet = forYou(plan, p) || no === null ? "" : ` ${no.why}.`;
  return `An outpost site in ${town}. ${bringsWords(plan, p.town)}${yet}`;
}

/** A free site's offer, through what already makes it: an outpost's, or a home's (where you stand with no yard here, else the chooser at it). */
function offerOf(plan: Plan, place: Extract<MapPlace, { is: "site" }>): Action | null {
  const p = place.site;
  if (place.look !== "free" || place.holder !== null || !forYou(plan, p)) return null;
  const chooser = homeOffer.chooser;
  // What it opens, told what brings this card back once an outpost is taken from it (`backAsYours`).
  const open: readonly [string, (back: (() => void) | null) => void] | null =
    thingsOf(plan, p.town) !== null
      ? ["Outpost offer", (back) => offerOutpost(p.n, back)]
      : wander.yardless
        ? ["Start your yard here", () => hereOffer.show(p.n)]
        : chooser === null
          ? null
          : ["Make it your home", () => chooser.showAt(p.n)];
  if (open === null) return null;
  const [label, offer] = open;
  return {
    label,
    look: "gold sm",
    on: () => {
      // Where the card stands is read before it is put away, which forgets it.
      const back = backAsYours(place);
      close();
      offer(back);
    },
  };
}

/**
 * What follows an outpost taken from this card's offer, its card up as it was taken: this card back on
 * the site, where it stood and clear of what it kept clear of, saying what is true of it now ("Your
 * outpost", with its way there), as a purchase is answered where it was made. None where the card had
 * no place on the screen.
 */
function backAsYours(place: MapPlace): (() => void) | null {
  const [region, at, clear, shown] = [held.region, held.at, held.keep.clear ?? coverBoxes, held.shows];
  if (region === null || at === null) return null;
  // Another place's card opened since (while Leaf's yard was read again): that one stays.
  return () => void (held.shows === shown && showPlace(region, placeHooks.now(place), at, clear));
}

/** What a place's card says, read from the plan: its name, what it is, and its buttons (going there with `o`, you out in the country). */
export function placeCard(plan: Plan, place: MapPlace, o: Going | null): Description {
  const g = goingTo(o, place);
  const go = goThere(o, place, g);
  if (place.is === "town") {
    const t = plan.towns[place.town];
    return {
      name: townName(plan, place.town),
      tag: townKindWords(t?.kind),
      glance: `${bringsWords(plan, place.town)}${fromHomeLine(g, place)}`,
      actions: go === null ? [] : [go],
    };
  }
  const offer = offerOf(plan, place);
  const name = place.name ?? (yours(place) ? "Your home" : `A site in ${townName(plan, place.site.town)}`);
  return {
    name: yours(place) && place.name !== null ? `Your home: ${place.name}` : (outpostNamed(plan, place.site) ?? name),
    tag: siteTag(plan, place),
    glance: `${siteGlance(plan, place.site)}${fromHomeLine(g, place)}`,
    actions: [...(go === null ? [] : [go]), ...(offer === null ? [] : [offer])],
  };
}

/** The reference a place's card is asked for by. */
const refOf = (place: MapPlace): string =>
  `${KIND}:${place.is === "town" ? `town-${place.town}` : `site-${place.site.n}`}`;

/** The card's place forgotten: its mark goes, but for a drive its button set off (`remark`). */
function forget(): void {
  Object.assign(held, { place: null, at: null, card: null, print: "" });
  remark(out());
}

/** The card kind told the cards once, with what puts the card away: closed (a press elsewhere, Escape), the rung changed. */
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
    if (held.place !== null) close();
  };
  // The map's card, not the walk's: nothing you do moving lets it go (`Out.step`, crossing the fence).
  outHooks.mapCard = (ref) => ref.startsWith(`${KIND}:`);
}

/** The places marked on the map (`markPlaces`, worked out again only when they change). */
function mark(places: readonly MapPlace[]): void {
  const refs = places.map(refOf).join(" ");
  if (refs === held.marked) return;
  held.marked = refs;
  markPlaces(held.region, places);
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
  // A press on the map is the member's answer to the towns ringed: they go.
  held.towns = { places: [], seen: false };
  if (place === null) {
    close();
    forget();
    return false;
  }
  tell();
  held.shows++;
  const keep: Keep = { clear, foot: true, placed: (at, sheet) => void (held.card = { at, sheet }) };
  Object.assign(held, {
    place,
    region,
    at: box,
    keep,
    print: printOf(region.layout, place),
    state: stateOf(place, out()),
  });
  remark(out());
  askDrive(region.layout, place);
  // Beside the place on the side with most room, clear of the interface; on a phone a sheet at the foot (`Keep`).
  return pick(refOf(place), box.x, box.y, box.w, box.h, keep);
}

/** What a place's card has done, counted (a test's): descriptions built to compare, and cards drawn again. */
export const placeWork = { built: 0, drawn: 0 };

/** What the card says, in a line: drawn again when this changes. */
function printOf(plan: Plan, place: MapPlace): string {
  placeWork.built++;
  return JSON.stringify(placeCard(plan, place, out()));
}

/**
 * What can change what the card says from one frame to the next, in a line: who holds the site as the
 * map hears it, and how you go (what its button would do: the trap's phase, inside your fence or out).
 * How far it is is looked at on the page's slow tick (`placeTick`).
 */
function stateOf(place: MapPlace, o: Out | null): string {
  const site = place.is === "site" ? `${place.look}|${place.holder ?? ""}|${place.name ?? ""}` : "";
  return o === null ? site : `${site}|${o.abroad.phase}|${String(o.abroad.drawingUp)}|${String(o.outside)}`;
}

/** The card's words looked at again: built to compare, drawn again only where they changed. */
function reprint(): void {
  const [place, region] = [held.place, held.region];
  if (place === null || region === null) return;
  const print = printOf(region.layout, place);
  if (print === held.print) return;
  held.print = print;
  placeWork.drawn++;
  refresh();
}

/** The page's slow tick (four times a second, as the bar's words): the card's words looked at again, how far it is among them. */
export const placeTick = (): void => reprint();

/** The place whose card is up, if any. */
export const placeShown = (): MapPlace | null => held.place;

/**
 * A frame, with the card's place as the map has it now (`now`; none with no card up): the card's words
 * looked at again only where something they say can have changed this frame (`stateOf`), and the marks:
 * the card's place, and the place a drive its button set off goes to while the bar says how far is left.
 */
export function stepPlace(now: MapPlace | null): void {
  const o = out();
  const d = held.drive;
  if (d !== null && (o?.trip !== d.trip || o.trip.leg !== d.leg || o.trip.left === null)) held.drive = null;
  if (held.place !== null && now !== null) {
    held.place = now;
    const state = stateOf(now, o);
    if (state !== held.state) {
      held.state = state;
      reprint();
    }
  }
  remark(o);
}

/**
 * The places marked: the card's, the place a drive its button set off goes to while the bar says how far
 * is left of that drive, and the towns Show the towns rang, until the map is pressed or left.
 */
function remark(o: Out | null): void {
  const driven = held.drive !== null && o !== null && tilesLeftSaid(o) !== null ? held.drive.place : null;
  const card = held.place;
  const map = rungHooks.now() === "town" || rungHooks.now() === "country";
  if (map) held.towns.seen = true;
  else if (held.towns.seen) held.towns = { places: [], seen: false };
  mark([
    ...(card === null ? [] : [card]),
    ...(driven === null || (card !== null && refOf(card) === refOf(driven)) ? [] : [driven]),
    ...held.towns.places,
  ]);
}

/** Rings the towns given (Show the towns, `outposts/open.ts`), till the map is pressed or left. */
export function markTowns(region: Region, towns: readonly MapPlace[]): void {
  held.region ??= region;
  held.towns = { places: towns, seen: false };
  remark(out());
}

/** The card's place stands at `box` on the screen now (CSS pixels): the card is carried with it, only where it has moved, on the side it took (`Keep`). */
export function followPlace(box: Box): void {
  const a = held.at;
  // A sheet along the foot does not move with its place.
  if (held.place === null || held.card?.sheet === true) return;
  if (a !== null && a.x === box.x && a.y === box.y && a.w === box.w && a.h === box.h) return;
  held.at = box;
  moveCard(canvasCard, { ...box, keep: held.keep });
}

/**
 * A frame, you at `you` on the screen (CSS pixels, where you are drawn, with room round you): you are
 * never under the card you did not put there (the owner's call). Under it, it is placed again clear of
 * you, as at the press (`you` is among what it keeps clear of); a sheet along the foot stays, and the
 * view takes hold of you, so you show above it. Worked out from where the card was last placed
 * (`Keep.placed`): nothing asked of the page.
 */
export function keepClearOf(you: Box | null): void {
  const [c, at] = [held.card, held.at];
  if (c === null || at === null || you === null || held.place === null || !overlaps(c.at, you)) return;
  if (c.sheet) placeHooks.setOff();
  else moveCard(canvasCard, { ...at, keep: held.keep });
}
