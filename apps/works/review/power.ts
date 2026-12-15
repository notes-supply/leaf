/** Trace the wires drawn in the yard. One line of three posts and one out of reach. */
import * as F from "@sequoia-leaf/factory";
import { put } from "@sequoia-leaf/factory/test/launch.ts";
import { xy } from "@sequoia-leaf/factory/test/near.ts";
import { bought } from "@sequoia-leaf/factory/test/yards.ts";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { machineRef } from "../src/ui/refs.ts";
import { card, link, type Near, next, open, pinned, placed } from "./line.ts";

export function powerYard(): F.Yard {
  const y = F.create({ tier: 7, seed: 3 });
  bought(y, "stream");
  put(y, "pylon", xy(-3, 0), 0);
  put(y, "pylon", xy(-6, 0), 0);
  put(y, "pylon", xy(-6, 3), 0);
  put(y, "pylon", xy(15, 4), 0);
  y.seen = F.here(y);
  y.history = [];
  return y;
}

async function wires(j: Journey, near: Near) {
  const branch = `document.querySelector('${card} .k-thing[data-ref^="tile:"]')`;
  const back = button("Back", card + " button");
  const close = button("Close", card + " button");
  await open(j, near, -6, 0, F.PYLON);
  await j.picture("pylon");
  const first = await j.read(`${next}?.dataset.ref`);
  const last = await j.read(`${branch}?.dataset.ref`);
  if (typeof first !== "string" || typeof last !== "string" || first === last) throw Error("No separate wires");
  await j.until(
    "the wire in and the next post",
    [next, branch, button("Another", card + " button")].map(centre).join(" && "),
  );
  await j.press("The next post", branch);
  await j.until("the end of the line", pinned(last));
  await j.press("Back", back);
  await j.press("Up the wire", link(first));
  await j.until("the first post", pinned(first));
  await j.press("The depot", next);
  await j.until("the depot at the head of the line", placed(F.DEPOT));
  await j.press("Close", close);
  await open(j, near, 15, 4, F.PYLON);
  await j.picture("pylon-dark");
  await j.press("How to connect another pylon", link(machineRef(F.PYLON)));
  await j.until("the pylon in the book", pinned(machineRef(F.PYLON)));
  await j.press("Close", close);
}

export async function powerVisit(j: Journey, near: Near) {
  await j.rows([
    ["Follow the wires to a branch and back to the depot, then inspect an unconnected post", () => wires(j, near)],
  ]);
}
