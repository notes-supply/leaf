/**
 * A press on the capital's square (`figure/square.ts`'s `squareThingAt`), on foot, with nothing in hand,
 * at the yard's rungs (`press.ts`). The hall is drawn as the Works' building, and a press on it is the
 * Works, as its door in Guild Town is (the owner's call, 12-07): with no home of yours, the Works' page
 * with the chooser up (`home/offer.ts`); with one, your yard. Nobody is taken into the town by a press:
 * walking on into the hall's doorway still is (`figure/out.ts`), as Guild Town's way in. The signpost
 * beside it says where the homes are (`home/signpost.ts`), its card clear of the post and of you where you
 * stand by it. Anything else of the square is scenery.
 */
import type { Place } from "@sequoia-leaf/factory";
import { outside } from "@sequoia-leaf/kit/net.ts";

import { countryside } from "./countryside.ts";
import { out } from "./figure/out.ts";
import { type Box, squareThingAt, squareThingBox } from "./figure/square.ts";
import { otherHomeTowns } from "./home/panel.ts";
import { homesWords, showSignpost, type Signpost, yourHomeWords } from "./home/signpost.ts";
import { S, toPage } from "./state.ts";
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

/** How near the signpost you stand for its card to keep clear of you too, in pixels: a figure's room round the post. */
const BESIDE = 64;
/** Your figure round its feet, in pixels: as wide as a figure, as tall as one standing. */
const FIGURE = { half: 8, up: 26 } as const;

/** The signpost's box (`b`, the page's places), and yours where you stand by it, on the screen: what its card stands clear of. */
function clearOf(b: Box): { x: number; y: number; w: number; h: number } {
  const feet = out()?.abroad.place ?? null;
  const near = feet !== null && Math.hypot(feet.x - (b.x + b.w / 2), feet.y - (b.y + b.h)) <= BESIDE;
  const x0 = near ? Math.min(b.x, feet.x - FIGURE.half) : b.x;
  const y0 = near ? Math.min(b.y, feet.y - FIGURE.up) : b.y;
  const x1 = near ? Math.max(b.x + b.w, feet.x + FIGURE.half) : b.x + b.w;
  const y1 = near ? Math.max(b.y + b.h, feet.y) : b.y + b.h;
  const a = toPage(x0, y0);
  const k = S.view.z / S.view.dpr;
  return { x: a.x, y: a.y, w: (x1 - x0) * k, h: (y1 - y0) * k };
}

/** What the signpost says now: with no home, the capital's homes and a way to choose one; with one, how far it is and Home. */
function signpostSays(): Signpost {
  if (wander.yardless) {
    const c = countryside();
    const homes = offering.homes?.() ?? { facts: [], marks: null };
    const others = c === null ? [] : otherHomeTowns(c.region.region.layout.towns);
    return {
      title: "Homes",
      lines: homesWords(homes.facts, homes.marks, others),
      go: { words: "Choose your home", act: intoTheWorks },
    };
  }
  const you = out();
  return {
    title: "Your home",
    lines: yourHomeWords(you?.homeTiles() ?? 0),
    go: { words: "Home", act: () => you?.home() },
  };
}

/** A press on the square's Works or signpost (`at`, the page's places): acts on it, and gives whether it was on one. */
export function pressedSquare(at: Place): boolean {
  const c = countryside();
  if (c === null || beyondYard()) return false;
  const region = c.region.region;
  const thing = squareThingAt(region, at);
  const post = thing === "signpost" ? squareThingBox(region, thing) : null;
  if (thing === "works") intoTheWorks();
  else if (post !== null) showSignpost(signpostSays, clearOf(post));
  return thing !== null;
}
