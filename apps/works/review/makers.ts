/** Start with both makers running. Follow the links as far as the belt each one feeds. */
import * as F from "@sequoia-leaf/factory";
import { crate, fill, put, until } from "@sequoia-leaf/factory/test/launch.ts";
import { near, xy } from "@sequoia-leaf/factory/test/near.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";
import { itemRef } from "../src/ui/refs.ts";
import { card, link, type Near, open, pinned, placed } from "./line.ts";

/** Two lines from the first machines that combine several parts. Both feed the depot. */
export function makingThings(): F.Yard {
  const y = F.create({ tier: 5, seed: 3 });
  for (const [kind, item, dx, dir] of [
    ["bench", "tool", -3, 0],
    ["workshop", "lantern", 3, 2],
  ] as const) {
    const at = put(y, kind, xy(dx, 0), dir);
    must(y, { do: "recipe", item, ...near(dx, 0) });
    put(y, "belt", xy(Math.sign(dx) * 2, 0), dir);
    const parts = F.RECIPE[F.item(item)]?.from ?? [];
    const feed = [
      [dx, -1, 1],
      [dx, 1, 3],
      [dx + Math.sign(dx), 0, dir],
    ] as const;
    parts.forEach((part, i) => {
      const inlet = feed[i];
      if (!inlet) throw Error("No more sides");
      crate(y, xy(inlet[0], inlet[1]), inlet[2], part, 128);
      fill(y, at, part, F.BUFFER);
    });
  }
  until(y, y.tick + 5);
  y.history = [];
  y.seen = F.here(y);
  return y;
}

async function followRecipe(j: Journey, nearTile: Near, x: number, kind: F.Kind, out: F.Item): Promise<void> {
  const product = itemRef(out);
  const parts = F.RECIPE[out]?.from ?? [];
  const part = parts[0];
  if (part == null) throw Error("No ingredient to follow");
  await open(j, nearTile, x, 0, kind);
  const outlet = await j.read(`document.querySelector('${card} .recipe-run [data-ref^="tile:"]')?.dataset.ref`);
  if (typeof outlet !== "string") throw Error("No link to the belt");
  const targets = [...parts, out].map((n) => link(itemRef(n), ".k-info-glance"));
  const receiver = link(outlet, ".recipe-run");
  await j.until(
    "the full recipe, its belt and Make in reach",
    [...targets, receiver, `document.querySelector('${card} .k-info-setting select')`]
      .map((target) => centre(target))
      .join(" && "),
  );
  await j.picture(kind === F.BENCH ? "bench-tools" : "workshop-lanterns");
  await j.press("The first ingredient", link(itemRef(part), ".k-info-glance"));
  await j.until("its card", pinned(itemRef(part)));
  await j.press("Back", button("Back", card + " button"));
  await j.press("What it makes", link(product, ".k-info-glance"));
  await j.until("the product card", pinned(product));
  await j.press("Back", button("Back", card + " button"));
  await j.press("The next piece", receiver);
  await j.until("the belt at this outlet", `${pinned(outlet)} && ${placed(F.BELT)}`);
  await j.press("Close", button("Close", card + " button"));
}

export async function makers(j: Journey, nearTile: Near): Promise<void> {
  await j.rows([
    ["Follow the Bench from planks to tools to its belt", () => followRecipe(j, nearTile, -3, F.BENCH, F.item("tool"))],
    [
      "Follow the Workshop from glass to lanterns to its belt",
      () => followRecipe(j, nearTile, 3, F.WORKSHOP, F.item("lantern")),
    ],
  ]);
}
