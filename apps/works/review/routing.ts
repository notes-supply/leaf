/** Trace the pieces touching a junction, including separate belts of the same kind. */
import * as F from "@sequoia-leaf/factory";
import { put } from "@sequoia-leaf/factory/test/launch.ts";
import { xy } from "@sequoia-leaf/factory/test/near.ts";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { card, type Near, open, pinned, placed } from "./line.ts";

export function routesYard(): F.Yard {
  const y = F.create({ tier: 7, seed: 3 });
  put(y, "splitter", xy(-3, 0), 0);
  put(y, "belt", xy(-4, 0), 0);
  put(y, "belt", xy(-2, 0), 0);
  put(y, "crate", xy(-3, -1), 3);
  put(y, "belt", xy(-3, 1), 1);
  const why = F.setFirst(y, ...xy(-3, 0), 0);
  if (why) throw Error(why);
  y.history = [];
  y.seen = F.here(y);
  return y;
}

const toggle = (side: string) => `document.querySelector('${card} .ways button[aria-label^="${side}:"]')`;
const outlets = ["North", "East", "South"].map((side) => centre(toggle(side))).join(" && ");
const neighbour = (name: string) => `document.querySelector('${card} .ways [aria-label="${name}"]')`;

async function splitter(j: Journey, near: Near) {
  await open(j, near, -3, 0, F.SPLITTER);
  const links = ["West belt", "North crate", "East belt", "South belt"]
    .map((name) => centre(neighbour(name)))
    .join(" && ");
  await j.picture("splitter-lines");
  await j.until("three outlets and their neighbours in reach", outlets + " && " + links);
  // On Back the sheet can be shorter than the diagram to keep off the
  // last press. Only then scroll to the next neighbour.
  const reach = async (target: string) => {
    const mid = `document.querySelector('${card} .k-info-mid')`;
    const delta = await j.read(`(() => {
      if (${centre(target)}) return 0;
      const m = ${mid}, r = ${target}.getBoundingClientRect();
      if (!m.querySelector(".k-info-acts")) return 0;
      return Math.round(r.y + r.height / 2 - m.getBoundingClientRect().y - m.clientHeight / 2);
    })()`);
    if (typeof delta !== "number" || !delta) return;
    const at = await j.point(centre(mid));
    await j.input("wheel", at.x, at.y, delta);
  };
  const followed = new Set<string>();
  const follow = async (name: string, kind: F.Kind) => {
    const target = neighbour(name);
    const ref = await j.read(`${target}?.dataset.ref`);
    if (typeof ref !== "string" || !ref.startsWith("tile:") || followed.has(ref))
      throw Error(`No separate link for ${name}`);
    followed.add(ref);
    await reach(target);
    await j.press(name, target);
    await j.until(name, `${pinned(ref)} && ${placed(kind)}`);
    await j.press("Back", button("Back", card + " button"));
    await j.until(
      "same outlets, same priority",
      `${toggle("North")} && ${toggle("South")} && ${toggle("East")}?.getAttribute("aria-label")==="East: First"`,
    );
  };
  await follow("West belt", F.BELT);
  await follow("North crate", F.CRATE);
  await follow("East belt", F.BELT);
  await follow("South belt", F.BELT);
  await reach(toggle("North"));
  await j.press("Put the crate first", toggle("North"));
  await j.until("the crate gets the first item", `${toggle("North")}?.getAttribute("aria-label")==="North: First"`);
  const here = await j.point(centre(toggle("North")));
  const tapAgain = async (state: string) => {
    await j.tap("North outlet", here);
    await j.until("the same north outlet", `${toggle("North")}?.getAttribute("aria-label")==="North: ${state}"`);
  };
  await tapAgain("Shut");
  await tapAgain("In");
  await tapAgain("Open");
  await j.press("Close", button("Close", card + " button"));
}

export async function routing(j: Journey, near: Near): Promise<void> {
  await j.rows([["Follow the incoming belt and all three exits, then put the crate first", () => splitter(j, near)]]);
}
