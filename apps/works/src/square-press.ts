/**
 * A press on the capital's square (`figure/square.ts`'s `squareThingAt`), on foot, with nothing in hand,
 * at the yard's rungs (`press.ts`). The hall is drawn as the Works' building, and a press on it is the
 * Works, as its door in Guild Town is (the owner's call, 12-07): with no home of yours, the Works' page
 * with the chooser up (`home/offer.ts`); with one, your yard. Nobody is taken into the town by a press:
 * walking on into the hall's doorway still is (`figure/out.ts`), as Guild Town's way in. The signpost
 * beside it says where the homes are (`home/signpost.ts`). Anything else of the square is scenery.
 */
import type { Place } from "@sequoia-leaf/factory";
import { outside } from "@sequoia-leaf/kit/net.ts";

import { countryside } from "./countryside.ts";
import { out } from "./figure/out.ts";
import { squareThingAt } from "./figure/square.ts";
import { otherHomeTowns } from "./home/panel.ts";
import { homesWords, openSignpost, yourHomeWords } from "./home/signpost.ts";
import { offering } from "./ui/abroad.ts";
import { beyondYard } from "./ui/rungs.ts";
import { wander } from "./wander.ts";
import { keepScreen } from "./yard.ts";

/** The Works' page as its door opens it, from this page's address: your yard, or with no home (`choose`) the chooser up. */
export function worksPage(href: string, choose: boolean): string {
  const at = new URL(href, "http://page/");
  return `${at.pathname}${choose ? "?home=choose" : ""}`;
}

/** Into the Works, as its door in Guild Town goes: the page opens on your yard, with no home the chooser up. */
function intoTheWorks(): void {
  keepScreen();
  outside.go(worksPage(outside.href(), wander.yardless));
}

/** The signpost's card: with no home, the capital's homes and a way to choose one; with one, how far it is and Home. */
function signpost(): void {
  const c = countryside();
  if (wander.yardless) {
    const homes = offering.homes?.() ?? { facts: [], marks: null };
    const others = c === null ? [] : otherHomeTowns(c.region.region.layout.towns);
    openSignpost({
      title: "Homes",
      lines: homesWords(homes.facts, homes.marks, others),
      go: { words: "Choose your home", act: intoTheWorks },
    });
    return;
  }
  const you = out();
  openSignpost({
    title: "Your home",
    lines: yourHomeWords(you?.homeTiles() ?? 0),
    go: { words: "Home", act: () => you?.home() },
  });
}

/** A press on the square's Works or signpost (`at`, the page's places): acts on it, and gives whether it was on one. */
export function pressedSquare(at: Place): boolean {
  const c = countryside();
  if (c === null || beyondYard()) return false;
  const thing = squareThingAt(c.region.region, at);
  if (thing === "works") intoTheWorks();
  else if (thing === "signpost") signpost();
  return thing !== null;
}
