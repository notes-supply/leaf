/**
 * Builds the tour page (the page with its handles, `review/tour.ts`) into a play server's folder, by
 * the image's own steps (`packages/kit/tools/build-pages.ts`: `buildPage`, `buildGuard`):
 *
 *     bun apps/works/review/build-tour.ts <site>        # then /play/works-tour/tour.html
 *
 * So a page measured is built as a player's is: minified, in parts, the pages' guard's tag in its
 * head, and the land's workers (`land.worker.js`) and the others beside it. A page built otherwise is
 * refused by the rig (`as-players.ts`): one with no workers draws the far rungs' pictures on its own
 * thread, which no player's page does.
 */
import { rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { buildGuard, buildPage } from "../../../packages/kit/tools/build-pages.ts";

const [site = ""] = process.argv.slice(2);
if (site === "") throw new Error("Usage: bun apps/works/review/build-tour.ts <site>");
const app = resolve(import.meta.dir, "..");
const out = join(resolve(site), "works-tour");
// The tour's entry beside the page's own, its script the tour's: built, then let go.
const tour = join(app, "tour.html");
writeFileSync(tour, (await Bun.file(join(app, "index.html")).text()).replace("./src/main.ts", "./review/tour.ts"));
try {
  rmSync(out, { recursive: true, force: true });
  await buildPage(app, "tour.html", out, "works");
  await buildGuard(resolve(site));
} finally {
  rmSync(tour, { force: true });
}
console.log(`Built the tour page and its workers into ${out}, the pages' guard into ${resolve(site)}.`);
