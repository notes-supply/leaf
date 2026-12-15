/** The same cargo on the short and long Arms, held a tick at a time for
 * native frames (review/shots.ts). Everything here is a local review yard. */
import * as F from "@sequoia-leaf/factory";
import { near, tileNear } from "@sequoia-leaf/factory/test/near.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";
import { shown } from "@sequoia-leaf/kit/card.ts";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";

import { noteTick } from "../src/counters.ts";
import { S } from "../src/state.ts";
import { itemRef, tileRef } from "../src/ui/refs.ts";
import { armFrames } from "./arm-frames.ts";
import { installHandles } from "./handles.ts";

const short = location.search.includes("short");
const beside = location.search.includes("beside");
const pickup = location.search.includes("four") ? 4 : location.search.includes("both") ? 3 : 1;
const from = -3 - pickup;
const yard = F.create({ tier: 7, seed: 3 });
const base = near(-3, -3);
const gear = F.item("gear");
function piece(kind: F.KindName, x: number, y: number, dir = 0): void {
  must(yard, { do: "build", kind, dir, ...near(x, y) });
}

if (pickup === 4) piece("pylon", from, -5);
piece("crate", from - 1, -3);
piece("belt", from, -3, 1);
piece("leapfrog", -3, -3);
const landing = beside ? -2 : short ? -1 : 1;
piece("belt", landing, -3);
piece("crate", landing + 1, -3);
F.setOpen(yard, base.x + landing + 4, base.y, false);
for (let x = from + 1; x < landing; x++) {
  if (x === -3) continue;
  const north = x >= -1;
  for (let z = north ? -5 : -6; z <= -2; z++) piece("belt", x, z, north ? 3 : 1);
  const end = north ? -6 : -1;
  piece("crate", x, end);
  const crate = near(x, end);
  F.setOpen(yard, crate.x, crate.y, false);
  must(yard, { do: "paint", ...near(x, -3), tint: x === -6 ? 3 : x + 6 });
  for (const z of [-5, -2]) yard.item[tileNear(x, z)] = F.item(x === -1 ? "ingot" : x === -2 ? "plank" : "brick");
}
if (!short) must(yard, { do: "hop", ...base, reach: beside ? 0 : 3, pickup, item: "gear" });
yard.item[tileNear(from, -3)] = gear;
yard.prog[tileNear(from, -3)] = F.ACROSS / 2;
// Two banks facing each other. Every Arm reaches across five live
// belts, with ten sharing the same feed and receiving line.
const packed = near(22.5, -9.5);
const arms: number[] = [];
if (pickup === 3) {
  piece("belt", -3, -4);
  yard.item[tileNear(-3, -4)] = F.item("ingot");
  yard.prog[tileNear(-3, -4)] = F.ACROSS / 2;
  yard.plots = yard.land.plots.map((p) => p.plot);
  const stock = ["gear", "brick", "plank", null, "wire", "ingot", "stone", null] as const;
  for (const west of [false, true]) {
    for (const [col, what] of stock.entries()) {
      const x = west ? 30 - col : 15 + col;
      const down = (col % 2 === 0) !== west;
      const dir = down ? 1 : 3;
      for (let z = -14; z <= -5; z++) {
        const i = tileNear(x, z);
        if (col === 3) {
          const p = near(x, z);
          const did = F.build(yard, F.LEAPFROG, p.x, p.y, west ? 2 : 0, Infinity, { pickup, reach: 3, item: gear });
          if (!did.ok) throw Error(did.why);
          arms.push(F.holderOf(yard, i));
        } else F.place(yard, i, F.BELT, dir, col === 0 || col === 7 ? 5 : 3);
      }
      if (col === 3) continue;
      const exit = near(x, down ? -4 : -15);
      F.place(yard, F.at(yard, exit.x, exit.y), F.CRATE, dir);
      F.setOpen(yard, exit.x, exit.y, false);
      if (!what) continue;
      const inlet = tileNear(x, down ? -15 : -4);
      F.place(yard, inlet, F.CRATE, dir);
      const r = F.holderOf(yard, inlet);
      for (let j = 0; j < 200; j++) F.put(yard.holders, r, F.item(what));
    }
  }
  piece("pylon", 8, -6);
  piece("pylon", 14, -10);
  piece("pylon", 31, -10);
  for (const x of [18, 27]) {
    piece("pylon", x, -15);
    piece("pylon", x, -4);
  }
  F.rewire(yard);
}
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
    frames: armFrames,
    look() {
      window.works?.close();
      window.works?.pick(null);
      window.works?.zoom(8);
      window.works?.look(base.x + (pickup === 4 || beside ? 0 : short || pickup === 3 ? 1 : 2), base.y - 1);
      opened.refresh();
    },
    scale(step: number, banks = false) {
      window.works?.zoom(step - (S.view.z >= 1 ? S.view.z : 0));
      if (banks) window.works?.look(packed.x, packed.y);
      else window.works?.look(base.x + 1, base.y - 1);
      opened.refresh();
      return String(S.view.z * 16);
    },
    // The boom sweeps over this brick belt. A pointer there must
    // still find its load and its card.
    joint() {
      const p = window.works?.page(base.x - 1, base.y - 1);
      return p && { x: p.x, y: p.y + 6 * S.view.z };
    },
    underJoint() {
      const up = shown();
      if (up?.ref === itemRef(F.item("brick")) && !up.pinned) return "brick";
      if (up?.ref === tileRef(tileNear(-4, -4)) && up.pinned) return "belt";
      return up?.ref ?? "none";
    },
    busy() {
      return String(arms.filter((r) => yard.holders.also[r] === gear || yard.holders.out[r] === gear).length);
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
