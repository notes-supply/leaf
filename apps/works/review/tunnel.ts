/** Trace both ends of a Tunnel, keeping the belt over it independent. */
import * as F from "@sequoia-leaf/factory";
import { put } from "@sequoia-leaf/factory/test/launch.ts";
import { near, xy } from "@sequoia-leaf/factory/test/near.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { card, type Near, open, pinned, placed, reveal } from "./line.ts";

export function layTunnel(y: F.Yard) {
  must(y, { do: "lay", legs: [{ kind: "tunnel", ...near(-5, -3), dir: 0, span: 2 }] });
  put(y, "belt", xy(-6, -3), 0);
  put(y, "belt", xy(-3, -3), 1);
  put(y, "belt", xy(-2, -4), 1);
  put(y, "belt", xy(-1, -3), 0);
  y.history = [];
  y.seen = F.here(y);
}

export async function inspectTunnel(j: Journey, reach: Near) {
  const links = `document.querySelectorAll('${card} .line-ends [data-ref^="tile:"]')`;
  const tunnel = placed(F.TUNNEL, 1, 2);
  const close = () => j.press("Close", button("Close", card + " button"));
  const follow = async (label: string, n: number, to: string) => {
    const target = `${links}[${n}]`;
    const ref = await j.read(target + "?.dataset.ref");
    if (typeof ref !== "string") throw Error("No link to " + label);
    await reveal(j, target);
    await j.press(label, target);
    await j.until(label, `${pinned(ref)} && ${to}`);
    await j.press("Back", button("Back", card + " button"));
    await j.until("the Tunnel again", tunnel);
  };
  const reverse = async (side: string, count: number) => {
    const target = `document.querySelector('${card} .ways button[aria-label^="${side}:"]')`;
    await reveal(j, target);
    const spot = await j.point(centre(target));
    await j.tap("Shut " + side, spot);
    await j.until("one fewer line", links + ".length === " + (count - 1));
    if (!(await j.read(`${target}?.contains(document.elementFromPoint(${spot.x},${spot.y}))`)))
      throw Error("The control moved after shutting " + side);
    await j.tap("Reopen " + side, spot);
    await j.until("the line is back", links + ".length === " + count);
  };
  await open(j, reach, -5, -3, F.TUNNEL, 1, 2);
  await j.picture("tunnel-in");
  await reverse("West", 2);
  await follow("Inlet belt", 0, placed(F.BELT));
  await follow("Far mouth", 1, tunnel);
  await close();

  await open(j, reach, -2, -3, F.TUNNEL, 1, 2);
  await j.picture("tunnel-out");
  await reverse("North", 3);
  await follow("Entrance", 0, tunnel);
  await follow("Side belt", 1, placed(F.BELT));
  await follow("Outlet belt", 2, placed(F.BELT));
  const redirect = async (side: string) => {
    const target = button("Send " + side, card + " .ways button");
    await reveal(j, target);
    await j.press("Send " + side, target);
    await j.until(
      "the new outlet",
      `document.querySelector('${card} .ways button[aria-label="${side[0]?.toUpperCase()}${side.slice(1)}: Out"]')`,
    );
  };
  await redirect("north");
  await redirect("east");
  await close();
}
