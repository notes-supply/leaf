/** The same cargo on the short and long Arms, held a tick at a time for
 * native frames (review/shots.ts). Everything here is a local review yard. */
import * as F from "@sequoia-leaf/factory";
import { near, tileNear } from "@sequoia-leaf/factory/test/near.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";

import { noteTick } from "../src/counters.ts";
import { S } from "../src/state.ts";
import { installHandles } from "./handles.ts";

const short = location.search.includes("short");
const pickup = location.search.includes("both") ? 3 : 1;
const from = -3 - pickup;
const yard = F.create({ tier: 7, seed: 3 });
const base = near(-3, -3);
const gear = F.item("gear");
function piece(kind: F.KindName, x: number, y: number, dir = 0): void {
  must(yard, { do: "build", kind, dir, ...near(x, y) });
}

piece("crate", from - 1, -3);
piece("belt", from, -3, 1);
piece("leapfrog", -3, -3);
const landing = short ? -1 : 1;
piece("belt", landing, -3);
piece("crate", landing + 1, -3);
F.setOpen(yard, base.x + (short ? 3 : 5), base.y, false);
for (let x = from + 1; x < landing; x++) {
  if (x === -3) continue;
  const north = x >= -1;
  for (let z = north ? -5 : -6; z <= -2; z++) piece("belt", x, z, north ? 3 : 1);
  const end = north ? -6 : -1;
  piece("crate", x, end);
  const crate = near(x, end);
  F.setOpen(yard, crate.x, crate.y, false);
  must(yard, { do: "paint", ...near(x, -3), tint: x + 6 });
  for (const z of [-5, -2]) yard.item[tileNear(x, z)] = F.item(x === -1 ? "ingot" : x === -2 ? "plank" : "brick");
}
if (!short) must(yard, { do: "hop", ...base, reach: 3, pickup, item: "gear" });
yard.item[tileNear(from, -3)] = gear;
yard.prog[tileNear(from, -3)] = F.ACROSS / 2;
yard.history = [];
S.world = yard;
S.alone = true;
fromLeaf({ coins: 1_000_000, leaf: 0, version: 0 });
const { page } = await import("../src/main.ts");
const opened = await page;
if (!opened) throw Error("The Works did not open");
installHandles(opened);
opened.hold(true, 0, 360);
Object.assign(window, {
  arms: {
    look() {
      window.works?.close();
      window.works?.pick(null);
      window.works?.zoom(8);
      window.works?.look(base.x + (short || pickup === 3 ? 1 : 2), base.y - 1);
      opened.refresh();
    },
    tick(to: number) {
      while (yard.tick < Math.floor(to)) {
        F.step(yard);
        noteTick(yard);
      }
      opened.hold(true, to % 1, 360 + to / 10);
      opened.refresh();
      if (yard.item[tileNear(from, -3)] === gear) return "belt";
      if (yard.holders.also[F.holderOf(yard, tileNear(-3, -3))] === gear) return "arm";
      if (yard.item[tileNear(landing, -3)] === gear) return "landed";
      return F.held(yard.holders, F.holderOf(yard, tileNear(landing + 1, -3)), gear) === 1 ? "crate" : "missing";
    },
  },
});
