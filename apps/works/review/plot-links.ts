/** Follow a plot from the Land list to its deposits, machines and stream. */
import * as F from "@sequoia-leaf/factory";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef, machineRef } from "../src/ui/refs.ts";
import { card, link, pinned, reveal } from "./line.ts";
import { pressBook } from "./phone-work.ts";

export async function inspectPlot(j: Journey) {
  await pressBook(j, "The yard", 'document.querySelector("#books .bad:not([hidden])")');
  await j.press("Land", button("Land", ".views [role=tab]"));
  // A home site numbers its plots and stream tiles when it takes the yard.
  const row = `.land-sale:has([data-ref="${itemRef(F.item("sand"))}"])`;
  const listing = `document.querySelector('${row} [data-ref^="plot:"]')`;
  await j.until("a sandy plot with a stream", listing);
  const plot = await j.read(`${listing}.dataset.ref`);
  const water = await j.read(`document.querySelector('${row} [data-ref^="tile:"]')?.dataset.ref`);
  if (typeof plot !== "string" || typeof water !== "string") throw Error("No stream on this plot");
  await j.press("Stream Bend", listing);
  const buy = `document.querySelector('${card} .k-info-acts button')`;
  await j.until("the plot price in reach", `${pinned(plot)} && ${centre(buy)}`);
  await j.picture("stream-bend");

  const follow = async (label: string, ref: string, area: string) => {
    const target = link(ref, area);
    await reveal(j, target);
    await j.press(label, target);
    await j.until(label, pinned(ref));
    await j.press("Back", button("Back", card + " button"));
    await j.until("back at the same plot", pinned(plot));
  };

  await follow("Gatherers", machineRef(F.GATHERING), ".k-info-glance");
  await follow("Mill", machineRef(F.MILL), ".k-info-glance");
  await follow("Waterwheel", machineRef(F.WHEEL), ".k-info-blocks");
  await follow("The stream", water, ".k-info-blocks");
  await follow("Sand", itemRef(F.item("sand")), ".k-info-rows");
  await j.press("Close", button("Close", card + " button"));
  await j.input("key", "Escape");
}
