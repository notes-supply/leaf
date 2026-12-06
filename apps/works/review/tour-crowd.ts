/**
 * With `?crowd=<n>` on the tour page, a yard on its site has `n` people of the country passing round
 * it: the country review page's stand-in for Live (`country-crowd.ts`), Leaf's side of the country's
 * room played on the page itself, so a crowd can be timed with no other pages. They walk and drive
 * loops round a point of the site, over the yard and the land round it.
 */
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { out } from "../src/figure/out.ts";
import type { Site } from "../src/site.ts";
import { standInCrowd } from "./country-crowd.ts";

/**
 * Once the site is known, the stand-in crowd round it, told each frame for as long as the page lasts;
 * nothing without `?crowd` or a site.
 */
export async function crowdRound(said: Promise<Site | null | undefined>): Promise<void> {
  const n = Number(new URLSearchParams(location.search).get("crowd") ?? 0);
  const site = n > 0 ? await said : null;
  if (site === null || site === undefined) return;
  // Round a point a little south-east of the site's middle, where a home's yard stands.
  const at = { x: (site.box.x + site.box.w * 0.8) * 16, y: (site.box.y + site.box.h * 0.55) * 16 };
  const tell = standInCrowd(n, at);
  const sc = scope();
  // Told only once you are out and the page is joining the country's room: the stand-in welcomes the
  // newest connection, and the yard's own room, which the page leaves, opened one before.
  const frame = (): void => {
    if (out()?.crowd.room) tell();
    sc.frame(frame);
  };
  sc.frame(frame);
}
