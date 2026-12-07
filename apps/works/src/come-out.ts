/**
 * What a yard drawn before its country (`coming.ts`) does as the country comes or cannot be had, and
 * the camera over the picture meanwhile:
 * - **Coming out**, once the land outside is in and the view at a step the country's ladder stands at
 *   (`countryKeeps`): the country is the page's (`arrive`), the page goes into the country's room, the
 *   camera onto the country's ladder at the same scale and place (`intoCountry`), and you are the figure
 *   out of your gate where you stood (`goOut`), the view keeping its hold of you (`sameHold`): no
 *   handover moves the view. Then, where the member had kept a step the waiting view could not stand
 *   at (a far rung), the view eases there (`toKept`).
 * - **No country**: the page a yard alone, as with the country shut (the camera on the yard alone's
 *   ground, its plan steps back), said once in the feed and told to Leaf.
 */
import { el } from "@sequoia-leaf/kit/dom.ts";
import { countryOpen } from "@sequoia-leaf/kit/live.ts";
import { report } from "@sequoia-leaf/kit/report.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { warmWorker } from "@sequoia-leaf/kit/worker.ts";
import { REGION } from "@sequoia-leaf/land";

import { TILE } from "./art/belts.ts";
import type { Art } from "./art/index.ts";
import { countryKeeps, intoCountry, resize, sameHold, setCamera, toKept } from "./camera.ts";
import { awaitCountry, COMING, type CountryIn, drawsYardFirst, waiting, type Ways, ZOOM_IN } from "./coming.ts";
import { leafNet } from "./country.ts";
import { type Countryside, openCountryside, type Sited, siteYard } from "./countryside.ts";
import { goOut, leftOut, out } from "./figure/out.ts";
import { youAt } from "./figure/you.ts";
import type { Box, YardGround } from "./ground-source.ts";
import { fromCountry } from "./origin.ts";
import { picture } from "./picture.ts";
import { S } from "./state.ts";
import { feed } from "./ui/notes.ts";
import { wander } from "./wander.ts";
import { leaveRoom } from "./yard.ts";

/** What the feed says once where the country cannot be had. */
export const NO_COUNTRY = "The country could not be reached. Your yard is here; the country will be tried again.";
/** No box: a camera in the country works its box out itself. */
const NO_BOX: Box = { x: 0, y: 0, w: 0, h: 0 };

/** The whole country, in the page's pixels: where the camera may go while the country is coming, as it may once it is in. */
function wholeCountry(): Box {
  const at = fromCountry(0, 0);
  return { x: at.x, y: at.y, w: REGION * TILE, h: REGION * TILE };
}

/**
 * The camera over the picture (and again whenever the picture is opened again): while a yard drawn on
 * its site waits for its country, its near steps over the whole country; otherwise `bounds` (a yard
 * alone's ground, `alone` where the country could not be had), in the country where the page is.
 */
export function cameraOver(c: HTMLCanvasElement, bounds: Box | null, inCountry: boolean, alone: Box | null): void {
  if (waiting()) setCamera(c, wholeCountry(), false, true);
  else setCamera(c, (inCountry ? bounds : (bounds ?? alone)) ?? NO_BOX, inCountry);
}

/**
 * The ways a yard drawn on its site (`sited`) comes to its country: Leaf's country opened round it, you
 * out into it (`me`), the yard alone (`alone`, its ground's box) where it cannot be had, and the page's
 * waits (`held`).
 */
export function waysOut(
  sited: Sited,
  me: { readonly id: string; readonly name: string },
  art: Art,
  held: Scope,
  alone: YardGround,
): Ways {
  return {
    open: () => openCountryside(S.world.land, leafNet(held), false, sited),
    out: (c) => comeOut(c, me, art),
    fell: () => {
      feed(NO_COUNTRY, "coral");
      report("error", "Works country could not be opened round a yard on its site");
      // The yard alone exactly, as with the country shut: its own ground (its forest round it) under the floor, its camera.
      art.ground = alone;
      setCamera(picture.canvas, alone.bounds ?? NO_BOX, false);
      resize();
    },
    after: (ms, fn) => void held.after(ms, fn),
    keeps: countryKeeps,
    held: () => feed(ZOOM_IN),
  };
}

/**
 * Where the page opens, as it opens: at home (or in a visit) the yard on its site, drawn first, its
 * country asked for and laid in as it comes (`coming.ts`); anywhere else (by Guild Town's gate, left
 * out in the country, with no yard here) the country, waited for, the page saying so meanwhile (never a
 * blank page). And the yard alone's ground's box, where the camera keeps if the country cannot be had.
 */
export async function openPlace(
  art: Art,
  me: { readonly id: string; readonly name: string },
  held: Scope,
): Promise<{ alone: Box | null; sited: Sited | null; country: Countryside | null }> {
  // The yard alone's ground, as the art was made: the page's if its country cannot be had.
  const aloneGround = art.ground;
  const alone = aloneGround.bounds;
  const atHome = drawsYardFirst({ visiting: S.visiting !== null, ...wander, leftOut: leftOut() });
  const sited = atHome ? await siteYard(S.world.land, leafNet(held)) : null;
  // A yard on its site has everything its first frame needs from the line: the land workers' script asked for now,
  // beside it (a page opened in the country waits on the waters for its first frame: nothing is asked ahead of them).
  if (sited) warmWorker("land");
  if (sited) awaitCountry(sited, waysOut(sited, me, art, held, aloneGround));
  const plaque =
    atHome || !countryOpen() ? null : document.body.appendChild(el("p", "k-plaque", { id: "coming", text: COMING }));
  const country = atHome ? null : await openCountryside(S.world.land, leafNet(held), wander.yardless);
  plaque?.remove();
  return { alone, sited, country };
}

/** The land outside is in: the country the page's, the page into its room, the camera onto its ladder, and you out where you stood. */
function comeOut(c: CountryIn, me: { readonly id: string; readonly name: string }, art: Art): void {
  const was = youAt(false);
  // The yard on its site's own ground, the country in it (again, where it fell back to the yard alone's meanwhile).
  art.ground = c.ground;
  c.arrive();
  if (!S.visiting && !S.alone) leaveRoom();
  intoCountry(picture.canvas);
  if (goOut(me, art.ground, wander)) {
    if (was !== null) out()?.put(was);
    sameHold();
  }
  toKept();
}
