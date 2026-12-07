import { outside } from "@sequoia-leaf/kit/net.ts";
/**
 * The page with no yard of yours becoming a yard on its site where you stand (`docs/COUNTRY.md` 11,
 * "Guild Town's gate"), once a home is taken there (`home/here.ts`), with nothing loading again. The
 * screen holds its last frame while the page changes under it (`settling`). The yard is read from Leaf
 * as a page opening on it reads it (`openYard`), but into no room of its own: Leaf holds one presence
 * connection a player, and the country's room, which the page stays in, watches the yard's. The
 * country takes it as the yard that runs (`Countryside.settle`): the page's places become its pixels,
 * and the camera, you, the floor and what floats over it go with them (`origin.ts`). Its art is painted.
 * The building interface comes back, and the button to move your home with it (`home/offer.ts`).
 * Anything that does not go so opens the page again, by the square, where it opens on your yard.
 */
import type { Trouble } from "@sequoia-leaf/kit/play.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { type Art, openArt } from "./art/index.ts";
import { leafNet } from "./country.ts";
import { countryside } from "./countryside.ts";
import { out } from "./figure/out.ts";
import type { Took } from "./home/chooser.ts";
import { cardOnPage, Here } from "./home/here.ts";
import { offerHome, tellTook } from "./home/offer.ts";
import { homesOn } from "./home/routes.ts";
import { firstGround } from "./opening.ts";
import { siteOf } from "./site.ts";
import { S } from "./state.ts";
import { inSteps } from "./steps.ts";
import { offering } from "./ui/abroad.ts";
import { wander } from "./wander.ts";
import { openYard } from "./yard.ts";

/** Whether the page is becoming a yard on its site: the screen holds its last frame meanwhile. */
export const settling = { on: false };

/** What becoming a yard on its site needs of the page: who you are, its art, its life, the card for trouble, and what it does once done. */
export interface Settling {
  readonly me: string;
  readonly art: Art;
  readonly held: Scope;
  readonly trouble: (why: Trouble) => void;
  /** The page is a yard on its site now: what it keeps of the yard begins again from this one. */
  readonly done: () => void;
}

/** With no yard here, the offer to take a home where you stand (`home/here.ts`), shown in the country's bar. */
export function offerWhereYouStand(s: Settling): void {
  const c = countryside();
  if (!wander.yardless || c === null) return;
  const card = cardOnPage();
  const here = new Here({
    homes: homesOn(),
    country: c.region,
    life: s.held,
    settled: (took, fresh) =>
      void (took === null ? outside.reload() : settle(s, took, fresh).catch(() => outside.reload())),
    card: card.draw,
    cardAt: card.at,
  });
  offering.at = (tx, ty) => here.offerAt(tx, ty);
  offering.show = (site) => here.show(site);
  offering.homes = () => here.homes();
  void here.open(leafNet(s.held));
}

/**
 * The page becomes a yard on the site just taken (`took`), the screen held meanwhile, and says so in the
 * chooser's card, whose button walks you to your yard; or opens again, by the square, where that does not go.
 */
async function settle(s: Settling, took: Took, fresh: boolean): Promise<void> {
  settling.on = true;
  offering.at = null;
  offering.homes = null;
  // The yard read with no room of its own: the page stays in the country's, which watches the yard's.
  const trouble = await openYard(s.me, s.trouble, { room: false });
  const site = trouble === null ? await siteOf(S.home.land) : null;
  const c = countryside();
  if (trouble !== null || site === null || c === null) {
    outside.reload();
    return;
  }
  c.settle(S.home.land, site);
  Object.assign(s.art, await openArt(S.home.land, s.held), { ground: c.ground });
  wander.yardless = false;
  const you = out();
  if (you !== null) you.yardless = false;
  document.body.classList.remove("yardless");
  offerHome();
  s.done();
  await inSteps(firstGround(s.art), s.held);
  settling.on = false;
  tellTook(took, () => void out()?.home(), fresh);
}
