/**
 * The town's art laid out with names: the page's own entry with this file in place of `src/open.ts`, built into the
 * folder the play server serves (`review/build.sh`) as
 *
 *     sed 's#./src/open.ts#./review/sheet-page.ts#' index.html > sheet.html
 *     bun build sheet.html --outdir <public-dir>/town-sheet
 *
 * and opened signed in, as a tour is, at `/play/town-sheet/sheet.html` with `?sheet` (sprites, skins and folk),
 * `?sheet=ground`, `sky`, `camp` or `map` (the town with every square, the blocked ones in red, each piece's id, the
 * seats, the places and the spots).
 *
 * The town's modules read the open town and the guild's news as they load, so the sheets open Leaf first, exactly as the
 * page does (`src/open.ts`), and only then load what draws them.
 */
import { openLeaf } from "@sequoia-leaf/kit/call.ts";

import { openTown, town, troubleCard } from "../src/leaf.ts";
import { prepare } from "../src/live.ts";

const where = await openLeaf("town");
if (where?.mode !== "live") throw new Error("the sheets need Leaf: open them on the play server, signed in");
if ((await openTown(where.me.id, troubleCard)) !== null || !(await prepare(town().cursor)))
  throw new Error("the town did not open");
const { showSheets } = await import("./sheets.ts");
await showSheets();
