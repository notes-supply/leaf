/** Follow goods where a member actually finds them, in a stock row. */
import * as F from "@sequoia-leaf/factory";
import { crate } from "@sequoia-leaf/factory/test/launch.ts";
import { xy } from "@sequoia-leaf/factory/test/near.ts";
import { exact } from "@sequoia-leaf/kit/say.ts";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef, machineRef, recipeRef } from "../src/ui/refs.ts";
import { card, link, type Near, open, pinned, reveal } from "./line.ts";

export const boxes = {
  gear: [-3, 0],
  hull: [-3, -3],
  brass: [3, 0],
  pitch: [0, -3],
  deadfall20: [-3, 3],
  charged3: [3, 3],
} as const;

export function goodsYard(): F.Yard {
  const y = F.create({ tier: 9, seed: 3 });
  for (const [item, [x, z]] of Object.entries(boxes)) {
    const n = F.itemNamed(item);
    if (n === null) throw Error(item);
    crate(y, xy(x, z), 0, n, 1, true);
  }
  y.history = [];
  y.seen = F.here(y);
  return y;
}

export async function goods(j: Journey, near: Near) {
  async function read(name: keyof typeof boxes, target: string) {
    const good = itemRef(F.item(name));
    const [x, z] = boxes[name];
    await open(j, near, x, z, F.CRATE);
    const stock = link(good, ".k-info-rows");
    await reveal(j, stock);
    await j.press("The good in the crate", stock);
    await j.until("its use above the numbers", `${pinned(good)} && ${centre(link(target, ".k-info-glance"))}`);
    const worth = exact(F.ITEM_INFO[F.item(name)]?.worth ?? 0);
    if (
      !(await j.read(`(() => {
      const sheet = ${pinned(good)};
      const heading = sheet.querySelector(".k-info-main");
      const figures = sheet.querySelectorAll(".k-info-stat:not([data-ref]) b");
      return heading.textContent === heading.querySelector(".k-name").textContent &&
        figures.length === 1 && figures[0].textContent === ${JSON.stringify(worth)};
    })()`))
    )
      throw Error(`Expected just the name above ${name} and its worth ${worth} with the figures`);
    if (name === "hull" || name === "gear") {
      const sell = `document.querySelector('${card} .trade-quote .wide')`;
      const buyer = `document.querySelector('${card} .trade-town')`;
      await j.until("the offer and Send together", `${centre(buyer)} && ${centre(sell)}`);
    }
    await j.picture("goods-" + name);
  }

  async function follow(ref: string, area = ".k-info-glance") {
    const to = link(ref, area);
    await reveal(j, to);
    await j.press("Follow the name", to);
    await j.until("the right card", pinned(ref));
  }

  const close = () => j.press("Close", button("Close", card + " button"));
  const back = () => j.press("Back", button("Back", card + " button"));
  await j.rows([
    [
      "Find what takes gears, then how to make it",
      async () => {
        const engine = F.item("engine");
        await read("gear", itemRef(engine));
        await follow(itemRef(engine));
        await follow(recipeRef(engine), ".k-info-stats");
        await close();
      },
    ],
    [
      "See where to spend a Brass folio",
      async () => {
        const study = machineRef(F.STUDY);
        await read("brass", study);
        await follow(study);
        await close();
      },
    ],
    [
      "See who refuses pitch, then follow it to the fire",
      async () => {
        const power = machineRef(F.kind("powerhouse"));
        await read("pitch", power);
        await follow(machineRef(F.STOP), ".k-info-blocks");
        await back();
        await follow(power);
        await close();
      },
    ],
    [
      "Open a load and follow its contents",
      async () => {
        const opener = machineRef(F.UNPACKER);
        await read("deadfall20", opener);
        await follow(opener);
        await back();
        await follow(itemRef(F.item("deadfall")));
        await close();
      },
    ],
    [
      "See who wants hull sections, what a dock costs and how to send a cart",
      async () => {
        const pad = machineRef(F.kind("launchpad"));
        await read("hull", pad);
        await follow(pad);
        await back();
        await follow(machineRef(F.DEPOT), ".k-info-stats");
        await close();
      },
    ],
    [
      "Use a full cell for a launch",
      async () => {
        const pad = machineRef(F.kind("launchpad"));
        await read("charged3", pad);
        await follow(pad);
        await close();
      },
    ],
  ]);
}
