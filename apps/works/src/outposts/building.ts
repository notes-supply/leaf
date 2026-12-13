/**
 * Build here and Home (the calls of 12-13): the map's card on an outpost of yours builds on it, and Home builds on your
 * home again. What you build on changes whole: the page opens again onto it (`builds-on.ts`, read as the yard opens),
 * so its art, its place on the map, the camera, the tools and the site each command names all come from that one open,
 * as a home moved does (`yard.ts`'s take). Your state is never changed: it runs whole whichever yard you build on.
 * Every command sent is answered first, so none is lost across the open; one still on its way says so and changes
 * nothing.
 */
import { yardAt } from "@sequoia-leaf/factory";
import { outside } from "@sequoia-leaf/kit/net.ts";

import { S } from "../state.ts";
import { feed } from "../ui/notes.ts";
import { member, saveForHome } from "../yard.ts";
import { keepBuildsOn } from "./builds-on.ts";

/** How long the yard's commands are waited on before a change of yard gives up, in milliseconds. */
const SAVE_MS = 8_000;

/** Builds on the outpost of yours on `site` (none: your home): the page opened again onto it, once every command sent is answered. */
export async function buildOn(site: number | null): Promise<void> {
  if (S.visiting !== null || S.alone || site === S.site) return;
  if (site !== null && yardAt(S.home, site) === null) return;
  const { saved, letGo } = await saveForHome(SAVE_MS);
  if (!saved) {
    letGo();
    feed("Your last changes are still on their way to Leaf. Try again in a moment.", "coral");
    return;
  }
  keepBuildsOn(member(), site);
  outside.reload();
}
