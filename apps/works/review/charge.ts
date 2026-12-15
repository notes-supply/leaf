/** Trace an empty Charger, a backed-up outlet and a running pair of crates. */
import * as F from "@sequoia-leaf/factory";
import { crate, fill, put, until } from "@sequoia-leaf/factory/test/launch.ts";
import { xy } from "@sequoia-leaf/factory/test/near.ts";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef } from "../src/ui/refs.ts";
import { card, link, type Near, next, open, pinned, placed, reveal } from "./line.ts";

export function chargeYard(): F.Yard {
  const y = F.create({ tier: 9, seed: 3 });
  const held = put(y, "charger", xy(3, -3), 0);
  put(y, "belt", xy(5, -3), 0);
  fill(y, held, F.CHARGED.plain, 3);
  put(y, "charger", xy(2, 3), 0);
  crate(y, xy(1, 3), 0, F.CHARGED.plain, 200);
  crate(y, xy(4, 3), 0, F.CHARGED.gives, 0, true);
  put(y, "charger", xy(-4, 0), 0);
  put(y, "belt", xy(-5, 0), 0);
  put(y, "belt", xy(-2, 0), 0);
  until(y, 100);
  y.seen = F.here(y);
  y.history = [];
  return y;
}

const back = button("Back", card + " button");
const close = button("Close", card + " button");
const turn = button("Rotate", card + " button");
const outlet = `document.querySelector('${card} .k-info-stat[data-ref^="tile:"]')`;

async function supply(j: Journey, near: Near) {
  await open(j, near, -4, 0, F.CHARGED.by);
  await j.picture("charger-empty");
  const cells = link(itemRef(F.CHARGED.plain), ".k-info-glance");
  const full = link(itemRef(F.CHARGED.gives), ".k-info-glance");
  await j.until("the cell, charge, both belts and Rotate", [cells, full, next, outlet, turn].map(centre).join(" && "));
  const from = await j.read(next + ".dataset.ref");
  const to = await j.read(outlet + ".dataset.ref");
  if (typeof from !== "string" || typeof to !== "string" || from === to) throw Error("No separate belts");
  const at = await j.point(centre(turn));
  const turnTo = async (side: number) => {
    await j.tap("Rotate", at);
    await j.until("the new side", button(`Close ${F.direction(side)} inputs`, card + " button"));
    const after = await j.point(centre(turn));
    if (at.x !== after.x || at.y !== after.y)
      j.fail(`Rotate moved from ${at.x},${at.y} to ${after.x},${after.y} on turn ${side}`);
  };
  await turnTo(1);
  await turnTo(2);
  await turnTo(3);
  await turnTo(4);
  const closeInputs = button(`Close ${F.direction(0)} inputs`, card + " button");
  const every = button("Take from every side", card + " button");
  const first = await j.point(centre(closeInputs));
  await j.tap("Close front inputs", first);
  await j.until("the other three sides only", every);
  const reverse = await j.point(centre(every));
  if (first.x !== reverse.x || first.y !== reverse.y)
    j.fail(`Input switch moved from ${first.x},${first.y} to ${reverse.x},${reverse.y}`);
  await j.tap("Reopen front inputs", first);
  await j.until("the same input switch", closeInputs);
  await j.press("The inlet belt", next);
  await j.until("the same inlet", pinned(from));
  await j.press("Back", back);
  await reveal(j, full);
  await j.press("A fully charged cell", full);
  await j.until("the charged cell", pinned(itemRef(F.CHARGED.gives)));
  await j.press("Close", close);
}

async function follow(j: Journey, near: Near) {
  await open(j, near, 3, -3, F.CHARGED.by);
  await j.picture("charger-held");
  const held = `document.querySelector('${card} .said [data-ref^="item:"]')`;
  await j.until("the held cell, belt and Rotate", [held, next, turn].map(centre).join(" && "));
  const to = await j.read(next + ".dataset.ref");
  const good = await j.read(held + ".dataset.ref");
  if (typeof to !== "string" || typeof good !== "string") throw Error("No receiver or cell");
  await j.press("The held cell", held);
  await j.until("the charge on the held cell", pinned(good));
  await j.press("Back", back);
  await reveal(j, next);
  await j.press("The belt without room", next);
  await j.until("the backed-up belt", `${pinned(to)} && ${placed(F.BELT)}`);
  await j.press("Close", close);
  await open(j, near, 2, 3, F.CHARGED.by);
  await j.picture("charger-working");
  await j.until("the supply, receiver and Rotate", [next, outlet, turn].map(centre).join(" && "));
  const source = await j.read(next + ".dataset.ref");
  const sink = await j.read(outlet + ".dataset.ref");
  if (typeof source !== "string" || typeof sink !== "string" || source === sink) throw Error("No separate crates");
  await j.press("The crate with plain cells", next);
  await j.until("the supply", `${pinned(source)} && ${placed(F.CRATE)}`);
  await j.press("Back", back);
  await reveal(j, outlet);
  await j.press("The crate taking charged cells", outlet);
  await j.until("the receiver", `${pinned(sink)} && ${placed(F.CRATE)}`);
  await j.press("Close", close);
}

export async function chargeVisit(j: Journey, near: Near) {
  await j.rows([
    ["Turn an empty Charger and find its supply", () => supply(j, near)],
    ["Follow a held cell and both crates on a working Charger", () => follow(j, near)],
  ]);
}
