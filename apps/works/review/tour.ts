/**
 * The page with its handles (`handles.ts`) for working it from outside, as the screenshot tours do:
 * the page's own entry with this file in place of `src/main.ts`, built as
 *
 *     sed 's#./src/main.ts#./review/tour.ts#' index.html > tour.html
 *     bun build tour.html --outdir <site>/works-tour
 *
 * and opened at `/play/works-tour/tour.html` on the play server on this machine; a yard the play
 * server placed on a site stands there in the country (`site-said.ts`), but with `?alone` in the
 * address, where the same yard opens alone, to compare the two.
 */
import { page } from "../src/main.ts";
import { standsOn } from "../src/site.ts";
import { installFrames } from "./frames.ts";
import { installHandles } from "./handles.ts";
import { siteSaid } from "./site-said.ts";

// Said before the page could ask: it first waits for its fonts, and asks only once its yard is open.
standsOn(new URLSearchParams(location.search).has("alone") ? Promise.resolve(null) : siteSaid());
const p = await page;
if (p) {
  installHandles(p);
  installFrames();
}
