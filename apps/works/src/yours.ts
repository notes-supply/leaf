import { deckAt, factoryName, yardAt, yardsOf } from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import { S } from "./state.ts";
import { siteKnown, worldKnown, yourSite } from "./world-known.ts";
/**
 * Where your home's land's corner lies on the page now, in its pixels: 0, 0 while you build in it; on an outpost, as far
 * from the outpost's corner as the two sites stand apart in the world (the page's pixels are the running yard's).
 */
export function homeAt(): Pt {
  const [home, here] = [yourSite(null), yourSite(S.world.site)];
  if (S.world === S.home || home === undefined || here === undefined) return { x: 0, y: 0 };
  return { x: (home.x - here.x) * TILE, y: (home.y - here.y) * TILE };
}

const ORDINALS = ["", "Second ", "Third ", "Fourth "];

function outpostName(before: number, town: string): string {
  const first = ORDINALS[before];
  return first === undefined
    ? `Outpost ${before + 1} in ${town}`
    : `${first}${before > 0 ? "outpost" : "Outpost"} in ${town}`;
}

/**
 * What an outpost of yours is called by the world's own sites: "Outpost in Stonehill", "Second outpost in Stonehill"
 * (`outpostName`), in the order taken among yours in its town; none before the world has come.
 */
function outpostNamed(site: number): string | null {
  const w = worldKnown.now;
  const s = siteKnown(site);
  if (w === null || s === undefined) return null;
  let before = 0;
  for (const o of S.home.outposts) {
    if (o.site === site) break;
    if (siteKnown(o.site)?.town === s.town) before++;
  }
  return outpostName(before, w.towns[s.town]?.name ?? "the country");
}

/**
 * What the yard you build in is called, while you hold more than one: "Home", or by its town ("Outpost in Stonehill",
 * `nameWords`). None with one yard, or in a visit.
 */
export function standingIn(): string | null {
  if (S.visiting !== null || yardsOf(S.home).length < 2) return null;
  return nameWords(S.world.site);
}

/** What a yard of yours is called before the world has said where it stands. */
const ANOTHER = "Another of your yards";

/** What a yard of yours is called: "Home", or by its town ("Outpost in Stonehill", "Second outpost in Stonehill"); before the world has come, "Another of your yards". */
export function nameWords(site: number | null): string {
  if (site === null) return "Home";
  if (site < 0) {
    const f = yardAt(S.home, site)?.inside;
    if (!f) return "Modular Machine";
    const name = factoryName(f);
    return name + " · " + (f.tile % f.yard.land.w) + ", " + Math.floor(f.tile / f.yard.land.w);
  }
  return deckAt(site)?.name ?? outpostNamed(site) ?? ANOTHER;
}
