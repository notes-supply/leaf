/** Trace a Grower that has feed but is still waiting for its first star crystal. */
import * as F from "@sequoia-leaf/factory";
import { learn } from "@sequoia-leaf/factory/test/goals.ts";
import { crate, fill, put } from "@sequoia-leaf/factory/test/launch.ts";
import { xy } from "@sequoia-leaf/factory/test/near.ts";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef } from "../src/ui/refs.ts";
import { card, link, type Near, open, pinned, placed, reveal } from "./line.ts";

const GROWER = F.kind("grower");

export function growerLine(y: F.Yard) {
  learn(y, F.goal("grower"));
  const i = put(y, "grower", xy(3, -2), 0);
  put(y, "belt", xy(1, -2), 0);
  crate(y, xy(3, -4), 1, F.item("feed"), 60);
  put(y, "splitter", xy(5, -2), 0);
  fill(y, i, F.item("feed"), 4);
  y.history = [];
  y.seen = F.here(y);
}

export async function inspectGrower(j: Journey, near: Near) {
  await open(j, near, 3, -2, GROWER);
  await j.picture("grower-line");
  const close = button("Close east inputs", card + " button");
  const openAll = button("Take from every side", card + " button");
  await reveal(j, close);
  const position = await j.point(centre(close));
  await j.tap("Close east inputs", position);
  await j.until("east inputs closed", openAll);
  await j.picture("grower-closed");
  await j.tap("Take from every side", position);
  await j.until("the same input switch", close);
  const follow = async (label: string, target: string, expected?: string) => {
    const ref = await j.read(target + "?.dataset.ref");
    if (typeof ref !== "string") throw Error("Missing Grower link to " + label);
    await reveal(j, target);
    await j.press(label, target);
    await j.until(label, expected ? `${pinned(ref)} && ${expected}` : pinned(ref));
    await j.press("Back", button("Back", card + " button"));
    await j.until("the Grower again", placed(GROWER));
  };
  const end = (i: number) => `document.querySelectorAll('${card} .line-ends [data-ref^="tile:"]')[${i}]`;
  await follow("Star crystals", link(itemRef(F.item("crystal")), ".k-info-glance"));
  await follow("Crystal feed", link(itemRef(F.item("feed")), ".k-info-glance"));
  await follow("Crate", end(0), placed(F.CRATE));
  await follow("Belt", end(1), placed(F.BELT));
  await follow("Splitter", end(2), placed(F.SPLITTER));
  await j.press("Close", button("Close", card + " button"));
}
