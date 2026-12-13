/**
 * Build here and Home (the calls of 12-13): the map's card on an outpost of yours builds on it, and Home builds on your
 * home again, in the page, with nothing loaded. What you build on changes whole and at once, once its land's art is
 * made (a few milliseconds a frame, `artOf`; none to make for a yard already drawn beside): the site each command
 * names (`S.site`), the land's art and its two grounds, the yard's place on the map and its gate (`buildingHooks.placed`,
 * `wired.ts`), the camera on it, you at its depot's door, what was in hand, the card and the yard's walkers let go, and
 * the land the page's art is for (`yard.ts`).
 * The art of the yard left is kept, so it is drawn beside as it was. Your state is never changed: it runs whole whichever
 * yard you build on; commands sent before name the yard they were made in. The choice is kept on this device
 * (`builds-on.ts`), so a page opened again builds on the same yard.
 */
import { yardAt } from "@sequoia-leaf/factory";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { makeGround } from "../art/ground.ts";
import type { Art } from "../art/index.ts";
import { forget } from "../events.ts";
import { backToDoor } from "../figure/you.ts";
import { IDLE } from "../hand.ts";
import { S } from "../state.ts";
import { inSteps } from "../steps.ts";
import type { LandArt } from "../stills/drawn.ts";
import { artOf, keepLandArt } from "../stills/land-art.ts";
import { closeCard } from "../ui/card.ts";
import { builtOn, member } from "../yard.ts";
import { keepBuildsOn } from "./builds-on.ts";

/** What a change of yard asks of the rest of the page: the art it draws with (`main.ts`), and the map told (`wired.ts`). */
export const buildingHooks: { art: () => Art | null; placed: () => void } = {
  art: () => null,
  placed: () => undefined,
};

/** How long a frame may spend on the land's art of the yard come to, in milliseconds. */
const ART_MS = 3;

/** A land's own art, a frame's share at a time. */
function* landArtOf(land: Parameters<typeof artOf>[0]): Generator<void, LandArt> {
  for (;;) {
    const made = artOf(land, performance.now() + ART_MS);
    if (made !== null) return made;
    yield;
  }
}

/** The change being made, if any: one at a time. */
const changing: { to: number | null | undefined } = { to: undefined };

/** Builds on the outpost of yours on `site` (none: your home), in the page, once its land's art is made. */
export async function buildOn(site: number | null): Promise<void> {
  if (S.visiting !== null || S.alone || site === S.site || changing.to !== undefined) return;
  const yard = site === null ? S.home : yardAt(S.home, site);
  const art = buildingHooks.art();
  if (yard === null || art === null) return;
  changing.to = site;
  try {
    const left = S.world.land;
    const made = await inSteps(landArtOf(yard.land), scope());
    // Another change of the state meanwhile (the outpost given up): nothing changes.
    if (yardAt(S.home, site) === null) return;
    keepLandArt(left, { trunks: art.trunks, under: art.under });
    S.site = site;
    Object.assign(art, made, { ground: makeGround(yard.land), sited: makeGround(yard.land, true) });
    S.hand = IDLE;
    S.clearing.clear();
    closeCard();
    forget();
    builtOn(yard.land);
    keepBuildsOn(member(), site);
    buildingHooks.placed();
    backToDoor();
  } finally {
    changing.to = undefined;
  }
}
