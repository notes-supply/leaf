/** Trace the wires drawn in the yard. One line of three posts and one out of reach. */
import * as F from "@sequoia-leaf/factory";
import { crate, fill, put, until } from "@sequoia-leaf/factory/test/launch.ts";
import { xy } from "@sequoia-leaf/factory/test/near.ts";
import { bought } from "@sequoia-leaf/factory/test/yards.ts";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef, machineRef } from "../src/ui/refs.ts";
import { card, link, type Near, next, open, pinned, placed } from "./line.ts";

export function powerYard(): F.Yard {
  const y = F.create({ tier: 7, seed: 3 });
  bought(y, "stream");
  put(y, "pylon", xy(-3, 0), 0);
  put(y, "pylon", xy(-6, 0), 0);
  put(y, "pylon", xy(-6, 3), 0);
  put(y, "pylon", xy(17, 4), 0);
  put(y, "pylon", xy(6, -3), 0);
  put(y, "wheel", xy(11, -5), 0);
  put(y, "wheel", xy(12, 2), 0);
  put(y, "boiler", xy(-3, 3), 0);
  put(y, "belt", xy(-4, 3), 0);
  const fire = put(y, "boiler", xy(4, 1), 0);
  const coal = F.item("coal");
  crate(y, xy(5, 1), 2, coal, 64);
  fill(y, fire, coal, 4);
  put(y, "powerhouse", xy(-5, -3), 0);
  put(y, "belt", xy(-6, -3), 0);
  const stack = put(y, "powerhouse", xy(3, -3), 0);
  const pitch = F.item("pitch");
  crate(y, xy(2, -3), 0, pitch, 64);
  fill(y, stack, pitch, 4);
  until(y, 8);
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
  await open(j, near, 17, 4, F.PYLON);
  await j.picture("pylon-dark");
  await j.press("How to connect another pylon", link(machineRef(F.PYLON)));
  await j.until("the pylon in the book", pinned(machineRef(F.PYLON)));
  await j.press("Close", close);
}

async function wheels(j: Journey, near: Near) {
  const plot = `document.querySelector('${card} .k-info-glance [data-ref^="plot:"]')`;
  const close = button("Close", card + " button");
  await open(j, near, 11, -5, F.WHEEL);
  await j.picture("wheel");
  await j.until(
    "the plot, the post and the first action",
    [plot, next, button("Another", card + " button")].map(centre).join(" && "),
  );
  const via = await j.read(`${next}.dataset.ref`);
  if (typeof via !== "string") throw Error("No wire to follow");
  await j.press("The post in reach", next);
  await j.until("the post by the stream", pinned(via) + " && " + placed(F.PYLON));
  await j.press("Back", button("Back", card + " button"));
  await j.press("The plot by the stream", plot);
  await j.until("the wheel's plot", `document.querySelector('${card}[data-kit-card^="plot:"]')`);
  await j.press("Close", close);
  await open(j, near, 12, 2, F.WHEEL);
  await j.picture("wheel-dark");
  await j.until("a wheel outside the network", `!${next} && ${centre(link(machineRef(F.PYLON)))}`);
  await j.press("How to power it", link(machineRef(F.PYLON)));
  await j.until("the pylon in the book", pinned(machineRef(F.PYLON)));
  await j.press("Close", close);
}

/** Trace an empty inlet and a full one. Names can change as a stock burns, so
 * keep following the actual tile links. */
async function fires(
  j: Journey,
  near: Near,
  k: F.Kind,
  at: readonly [number, number],
  lit: readonly [number, number],
  name: string,
  good: F.Item,
) {
  const close = button("Close", card + " button");
  const back = button("Back", card + " button");
  const via = `document.querySelector('${card} .k-info-stat[data-ref^="tile:"]')`;
  const fuel = link(itemRef(good), ".k-info-glance");
  const available = F.BURNS[k]?.fuels ?? [];
  if (!available.length) throw Error("No fuels");
  const rates = available.map((f) => link(itemRef(f.fuel), ".k-info-rows"));
  const coldLinks = available.map((f) => link(itemRef(f.fuel), ".k-info-glance"));
  await open(j, near, ...at, k);
  await j.picture(name + "-cold");
  await j.until(
    "the possible fuels, the inlet and the first action",
    [...coldLinks, ...rates, next, via, button("Clock 100%", card + " button")].map(centre).join(" && "),
  );
  const source = await j.read(`${via}.dataset.ref`);
  if (typeof source !== "string") throw Error("No wire to follow");
  await j.press("The power connection", via);
  await j.until("the connected post or depot", pinned(source));
  await j.press("Back", back);
  await j.press("The empty inlet", next);
  await j.until("the belt going into the burner", placed(F.BELT));
  await j.press("Close", close);
  await open(j, near, ...lit, k);
  await j.picture(name + "-lit");
  await j.until(
    "the fire, its current fuel and its feeder",
    [next, link(itemRef(good)), fuel, ...rates, button("Clock 100%", card + " button")].map(centre).join(" && "),
  );
  await j.press("What it burns", fuel);
  await j.until("the fuel", pinned(itemRef(good)));
  await j.press("Back", back);
  await j.press("The fuel supply", next);
  await j.until("the crate by the burner", placed(F.CRATE));
  await j.press("Close", close);
}

export async function powerVisit(j: Journey, near: Near) {
  await j.rows([
    ["Follow the wires to a branch and back to the depot, then inspect an unconnected post", () => wires(j, near)],
    ["Open a waterwheel, follow its post and plot, then check one beyond reach", () => wheels(j, near)],
    [
      "Check a Boiler short of fuel and another burning coal",
      () => fires(j, near, F.BOILER, [-3, 3], [4, 1], "boiler", F.item("coal")),
    ],
    [
      "Check a Powerhouse short of fuel and another burning pitch",
      () => fires(j, near, F.kind("powerhouse"), [-5, -3], [3, -3], "powerhouse", F.item("pitch")),
    ],
  ]);
}
