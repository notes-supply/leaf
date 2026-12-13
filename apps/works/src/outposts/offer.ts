/**
 * Taking an outpost (the owner's call 3: the offer is built once). A free home
 * site of a town open for outposts has a sign at its gate, "Outpost site" (`outpostSigns`, drawn with
 * the claimed sites' signs, `figure/out-draw.ts`); a press on it opens the site's offer, and the map's
 * builder opens the same offer from the Town rung (`offerOutpost`). The offer is the home offer's card
 * (`offerCard`, `home/here.ts`): whether the site is free, what its land would bring you in the rules'
 * own lines (`offerLines`: in your own numbers on the land Leaf made for it where the page holds it,
 * else when each of its town's two things is first wanted), what the next outpost costs, and where one
 * may not be taken now, Leaf's own words why.
 * Its gold button says the price and takes it: one Leaf call, asked again while Leaf makes the land;
 * taken, Leaf's yard is read again (`again`), and the outpost is yours where it stands. One take at a
 * time, and every answer belongs to the card that asked (`offering.ts`, its phases one table).
 *
 * Giving one up is on its house's card (`kinds/house.ts`, `giveUpHere`): the rules' own refusal first
 * where it may not be (anything but its house standing on it), else Leaf's call, its refusal in its words.
 */
import { townNames } from "@sequoia-leaf/country";
import { giveUpRefusal, type Place } from "@sequoia-leaf/factory";

import { gateSign, signSize } from "../art/gate-sign.ts";
import { countryside } from "../countryside.ts";
import { wordPixels } from "../map/plates.ts";
import { fromCountry } from "../origin.ts";
import { S } from "../state.ts";
import { freesShown } from "../stills/drawn.ts";
import { feed } from "../ui/notes.ts";
import { again } from "../yard.ts";
import { offerLines, thingsOf, UNASKED } from "./card.ts";
import { type Outposts, outpostsOn } from "./leaf.ts";
import { OutpostOffer } from "./offering.ts";

/** What a free outpost site's sign says. */
export const SIGN_WORDS = "Outpost site";
/** How far beside its gate a site's sign stands, in pixels, as a claimed site's does (`out-draw.ts`). */
const SIGN_BESIDE = 14;

/** The page's offer, made the first time a site is offered. */
const page: { offer: OutpostOffer | null; leaf: Outposts } = { offer: null, leaf: outpostsOn() };

/** How many outposts' offers have been opened on this page: one opened ends an arrival's tip (`arrive.ts`). */
export const offersOpened = { n: 0 };

/**
 * Opens the offer of an outpost site: from its sign, and from the map's Town rung (the map's builder's).
 * What is known of it now: its town, and what its land would bring you in the rules' own lines, on
 * its land where the page holds it (`freesShown`). `taken`: what follows its take done with its card up.
 */
export function offerOutpost(site: number, taken: (() => void) | null = null): void {
  offersOpened.n++;
  const layout = countryside()?.region.region.layout;
  const p = layout?.siteKnown(site);
  if (layout === undefined || p === undefined) return;
  const things = thingsOf(layout, p.town);
  const land = freesShown().find((d) => d.tag === `free-${site}`)?.land;
  const lines = things === null ? [] : offerLines(S.home, land, things);
  const town = townNames(layout.towns).get(p.town) ?? "the country";
  page.offer ??= new OutpostOffer(page.leaf);
  page.offer.open({ site, town, lines }, p.town, taken);
}

/** A free outpost site's sign: its site, the foot of its post, and its board, in the page's pixels. */
export interface OutpostSign {
  readonly site: number;
  readonly foot: Place;
  /** What a press on it takes: the board and the post down to just under its foot. */
  readonly board: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
}

/** A sign whose post stands at `foot`: its board as `gateSign` draws it. */
function signOf(site: number, foot: Place, k: number): OutpostSign {
  const s = gateSign(SIGN_WORDS);
  return { site, foot, board: { x: foot.x - s.ax * k, y: foot.y - s.ay * k, w: s.c.width * k, h: s.ay * k + 2 } };
}

/** The signs of the free outpost sites the page holds near the view (`freesShown`): home sites of towns that take outposts. */
export function outpostSigns(): readonly OutpostSign[] {
  const c = countryside();
  if (c === null || S.visiting !== null || S.alone) return [];
  const { layout } = c.region.region;
  // As big as it is drawn: so many times its own size as its words need (`figure/out-draw.ts`'s `drawSigns`).
  const k = signSize(wordPixels(S.view.dpr), S.view.z);
  return freesShown().flatMap((d): OutpostSign[] => {
    const n = Number(d.tag.slice("free-".length));
    const p = layout.siteKnown(n);
    if (p === undefined || p.gate === null || thingsOf(layout, p.town) === null) return [];
    return [signOf(n, fromCountry(p.gate.x * 16 + 8 + SIGN_BESIDE, p.gate.y * 16 + 8 + 4), k)];
  });
}

/** A press (`at`, the page's pixels) on a free outpost site's sign (of `signs`) opens its offer: gives whether it was on one. */
export function pressedOffer(at: Place, signs: readonly OutpostSign[] = outpostSigns()): boolean {
  const on = signs.find(({ board: b }) => at.x >= b.x && at.x < b.x + b.w && at.y >= b.y && at.y < b.y + b.h);
  if (on === undefined) return false;
  offerOutpost(on.site);
  return true;
}

/**
 * Gives up the outpost you stand in (its house's card, its second press): the rules' own refusal first,
 * said where it may not be given up (`giveUpRefusal`: anything but its house standing on it, or more
 * routes between your yards than the outposts left allow); else
 * Leaf's call, its refusal in its words; given up, Leaf's yard read again.
 */
export async function giveUpHere(say: (words: string) => void): Promise<void> {
  const site = S.world.site;
  if (site === null) return;
  const no = giveUpRefusal(S.home, site);
  if (no !== null) return say(`${no}.`);
  const answer = await page.leaf.giveUp(site);
  if (answer.is === "given") {
    feed("Your outpost is given up. Its land is free again.", "gold");
    // The next outpost's price moved down: an offer up asks again before offering it.
    page.offer?.anew();
    await again();
    return;
  }
  say(answer.is === "refused" ? `${answer.message}.` : answer.is === "shut" ? "The country is shut." : UNASKED);
}
