/** Trace the fuel, heat and spent rods through neighbouring pieces. */
import * as F from "@sequoia-leaf/factory";
import { crate, fill, put, until } from "@sequoia-leaf/factory/test/launch.ts";
import { xy } from "@sequoia-leaf/factory/test/near.ts";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef } from "../src/ui/refs.ts";
import { card, link, type Near, next, open, pinned, placed, reveal } from "./line.ts";

export function heatYard(): F.Yard {
  const y = F.create({ tier: 7, seed: 3 });
  y.done = [...y.done, F.goal("reactor")];
  F.reopen(y);
  const blocked = put(y, "reactor", xy(0, -5), 0);
  put(y, "generator", xy(0, -3), 0);
  const shut = crate(y, xy(2, -5), 0, F.SPENT, 0, true);
  fill(y, shut, F.SPENT, F.crateHolds(y, shut));
  fill(y, blocked, F.ROD, F.REACTOR_INFO.rods);
  until(y, F.REACTOR_INFO.rodTicks * F.REACTOR_INFO.spentMost + 10);
  const edge = put(y, "reactor", xy(-4, -4), 0);
  put(y, "generator", xy(-7, -4), 0);
  fill(y, edge, F.ROD, 1);
  until(y, y.tick + F.REACTOR_INFO.holds);
  put(y, "reactor", xy(-4, 0), 0);
  put(y, "belt", xy(-6, 0), 0);
  put(y, "belt", xy(-2, 0), 0);
  put(y, "generator", xy(-4, 2), 0);
  const lit = put(y, "reactor", xy(4, 0), 0);
  put(y, "belt", xy(6, 0), 0);
  put(y, "generator", xy(4, 2), 0);
  crate(y, xy(2, 0), 0, F.ROD, 10);
  fill(y, lit, F.ROD, F.REACTOR_INFO.rods);
  until(y, y.tick + 10);
  y.seen = F.here(y);
  y.history = [];
  return y;
}

const back = button("Back", card + " button");
const close = button("Close", card + " button");
const beside = `document.querySelector('${card} .k-info-glance [data-ref^="tile:"]')`;
const outlet = `document.querySelector('${card} .k-info-stat[data-ref^="tile:"]')`;

async function rods(j: Journey, near: Near) {
  const turn = button("Rotate", card + " button");
  await open(j, near, -4, 0, F.REACTOR);
  await j.picture("reactor-cold");
  const feed = await j.read(`${next}?.dataset.ref`);
  const out = await j.read(`${outlet}?.dataset.ref`);
  if (typeof feed !== "string" || typeof out !== "string" || feed === out)
    throw Error("The inlet and outlet need separate links");
  await j.until("the generator, the two belts and Rotate", [beside, next, outlet, turn].map(centre).join(" && "));
  const at = await j.point(centre(turn));
  const turnTo = async (d: number) => {
    await j.tap("Rotate", at);
    await j.until("the inputs follow the outlet", button(`Close ${F.direction(d)} inputs`, card + " button"));
    const after = await j.point(centre(turn));
    if (after.x !== at.x || after.y !== at.y)
      j.fail(`Rotate moved from ${at.x},${at.y} to ${after.x},${after.y} on turn ${d}`);
  };
  await turnTo(1);
  await turnTo(2);
  await turnTo(3);
  await turnTo(4);
  await j.until(
    "both belts after a full turn",
    `${next}?.dataset.ref==="${feed}" && ${outlet}?.dataset.ref==="${out}"`,
  );
  await j.press("The empty inlet", next);
  await j.until("the belt feeding this reactor", pinned(feed));
  await j.press("Back", back);
  await reveal(j, outlet);
  await j.press("The spent rod outlet", outlet);
  await j.until("the belt taking spent rods", pinned(out));
  await j.press("Close", close);
  await open(j, near, 4, 0, F.REACTOR);
  await j.picture("reactor-lit");
  const rod = link(itemRef(F.ROD), ".k-info-glance");
  await j.until("the rod, heat, fuel supply and Rotate", [rod, beside, next, turn].map(centre).join(" && "));
  await j.press("The generator taking heat", beside);
  await j.until("the neighbouring generator", placed(F.GENERATOR));
  await j.press("Back", back);
  await reveal(j, rod);
  await j.press("The fuel rod", rod);
  await j.until("what supplies a rod", pinned(itemRef(F.ROD)));
  await j.press("Back", back);
  await reveal(j, next);
  await j.press("The fuel supply", next);
  await j.until("the crate holding rods", placed(F.CRATE));
  await j.press("Close", close);
  await open(j, near, 0, -5, F.REACTOR);
  await j.picture("reactor-blocked");
  await j.until(
    "the blocked outlet, spent rods and Rotate",
    [next, link(itemRef(F.SPENT)), turn].map(centre).join(" && "),
  );
  await j.press("The blocked outlet", next);
  await j.until("the full crate", placed(F.CRATE));
  await j.press("Close", close);
  await open(j, near, -4, -4, F.REACTOR);
  await j.picture("reactor-edge");
  await j.until("the generator without power", centre(next));
  await j.press("The generator without power", next);
  await j.until("the unpowered generator", placed(F.GENERATOR));
  await j.press("Close", close);
}

export async function heatVisit(j: Journey, near: Near) {
  await j.rows([["Follow a reactor’s inlet, generator and blocked outlet", () => rods(j, near)]]);
}
