/**
 * The page with its handles (`handles.ts`) for working it from outside, as the screenshot tours do:
 * the page's own entry with this file in place of `src/main.ts`, built as
 *
 *     sed 's#./src/main.ts#./review/tour.ts#' index.html > tour.html
 *     bun build tour.html --outdir <site>/works-tour
 *
 * and opened at `/play/works-tour/tour.html` on the play server on this machine; a yard the play
 * server placed on a site stands there in the country (`site-said.ts`), but with `?alone` in the
 * address, where the same yard opens alone, to compare the two; with `?crowd=<n>`, `n` stand-in
 * people of the country pass round it (`tour-crowd.ts`); with `?workers=<n>`, the land is given `n`
 * workers at most (a phone's few, or none), from before any starts (`map/pool.ts`).
 */
import { page } from "../src/main.ts";
import { landWorkersMost } from "../src/map/pool.ts";
import { standsOn } from "../src/site.ts";
import { installFrames } from "./frames.ts";
import { installHandles } from "./handles.ts";
import { installHomeHandles } from "./home-handles.ts";
import { installOut } from "./out-handles.ts";
import { siteSaid } from "./site-said.ts";
import { crowdRound } from "./tour-crowd.ts";

const asked = new URLSearchParams(location.search);
const most = Number(asked.get("workers") ?? Number.NaN);
if (Number.isInteger(most) && most >= 0) landWorkersMost.now = most;
// Said before the page could ask: it first waits for its fonts, and asks only once its yard is open.
const said = asked.has("alone") ? Promise.resolve(null) : siteSaid();
standsOn(said);
void crowdRound(said);
const p = await page;
if (p) {
  installHandles(p);
  installFrames();
  installOut();
}
installHomeHandles();
