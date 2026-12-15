/** Trace the current folio, its supplier and the research on a working Study. */
import * as F from "@sequoia-leaf/factory";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef, nodeRef } from "../src/ui/refs.ts";
import { card, link, type Near, open, pinned, placed, reveal } from "./line.ts";

export async function inspectStudy(j: Journey, reach: Near) {
  const purpose = ".k-info-glance";
  const folio = itemRef(F.item("timber"));
  const research = nodeRef(F.goal("workshop"));
  const back = async () => {
    await j.press("Back", button("Back", card + " button"));
    await j.until("the working Study", placed(F.STUDY));
  };
  await open(j, reach, -10, 0, F.STUDY);
  await j.picture("study-line");
  await j.press("Workshop research", link(research, purpose));
  await j.until("the research in hand", pinned(research));
  await back();
  await j.press("Timber folios", link(folio, purpose));
  await j.until("the folio", pinned(folio));
  await back();
  await j.press("Bench", `document.querySelector('${card} ${purpose} [data-ref^="tile:"]')`);
  await j.until("the Bench below it", placed(F.BENCH));
  await back();
  const take = button("Takes goods", card + " button");
  const only = button("Folios only", card + " button");
  await reveal(j, take);
  await j.picture("study-switch");
  const at = await j.point(centre(take));
  await j.tap("Takes goods", at);
  await j.until(
    "taking goods for the same research",
    `${only} && ${link(research, purpose)} && !${link(folio, purpose)}`,
  );
  await j.picture("study-any");
  await j.tap("Folios only", at);
  await j.until("back to folios", `${take} && ${link(folio, purpose)}`);
  await j.picture("study-back");
  await j.press("Close", button("Close", card + " button"));
}
