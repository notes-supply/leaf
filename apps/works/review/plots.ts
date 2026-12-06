/**
 * The page with a yard of its own on a land whose plots are not rectangles (`test/lands.ts`): the
 * grown land of a yard and twenty or so plots (the default), or the small land of an L, a plot round a
 * hole and a plot met only at a corner (`?land=ell`). For looking at what is drawn by a plot's tiles
 * (`src/shapes.ts`): borders, fences and the gate, signs on shared borders, smog on plots of any shape,
 * a plot's undergrowth coming down, and prices on the map. Nothing is opened from Leaf (`S.alone`).
 *
 * `own` names the plots the yard owns, by id with commas (by default the yard and all but one of the
 * plots round it); every step of the land is open, so the plots that touch them are for sale. `smog`
 * gives plots a level, `id:level` with commas (by default the first two owned past the yard, at 1,500
 * and 2,500). `clearing` names an owned plot whose undergrowth is coming down from its point furthest
 * in, and `hold` holds the screen still with it `hold` seconds on its way. Borders are on; `borders=0` puts them away. Built as
 * `bench.ts` is, with this file in place of `src/main.ts`, and opened at
 * `plots.html?land=ell&own=yard,ell&smog=ell:2500&clearing=ell&hold=0.4`.
 */
import { create, type Land, MILLI, type Plot, plotNamed, setLevel } from "@sequoia-leaf/factory";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";

import { makeGround } from "../src/art/ground.ts";
import { comeIn } from "../src/figure/you.ts";
import type { Page } from "../src/main.ts";
import { clearingFrom } from "../src/plots.ts";
import { S } from "../src/state.ts";
import { ELL, GROWN } from "../test/lands.ts";
import { installHandles } from "./handles.ts";

const params = new URLSearchParams(location.search);
const land: Land = params.get("land") === "ell" ? ELL : GROWN;
/** The plots of the land a list of ids names, in its order, leaving out any it has none of. */
const named = (ids: string): Plot[] =>
  ids.split(",").flatMap((id) => {
    const p = plotNamed(land, id);
    return p === null ? [] : [p];
  });
/** By default: the yard, and every plot one ring out but the last. */
const round = land.plots.filter((p) => p.ring === 1).map((p) => p.id);
const own = named(params.get("own") ?? ["yard", ...round.slice(0, -1)].join());
const yard = create({ land, tier: 6, seed: 7 });
yard.plots = own;
yard.till = 1_000_000_000 * MILLI;
yard.open = { ...yard.open, land: Math.max(...land.plots.map((p) => p.step)) };
const levels =
  params.get("smog") ??
  own
    .slice(1, 3)
    .map((p, k) => `${land.plots[p]?.id}:${k === 0 ? 1500 : 2500}`)
    .join();
for (const pair of levels.split(",")) {
  const [id = "", level = "0"] = pair.split(":");
  const p = plotNamed(land, id);
  if (p !== null) setLevel(yard, p, Number(level));
}
S.world = yard;
S.alone = true;
S.borders = params.get("borders") !== "0";
fromLeaf({ coins: 1_000_000_000, leaf: 0, version: 0 });

const { page } = await import("../src/main.ts");
/** The page, once open: for a picture tool. */
export const opened: Page | null = await page;
if (opened) {
  installHandles(opened);
  comeIn("Tamsin", makeGround(land));
  const clearing = named(params.get("clearing") ?? "")[0];
  const hold = Number(params.get("hold") ?? Number.NaN);
  if (!Number.isNaN(hold)) opened.hold(true, 0, 10);
  // Coming down from the point furthest in, as a plot bought with no signpost in view does.
  if (clearing !== undefined)
    S.clearing.set(clearing, { at: S.t - (Number.isNaN(hold) ? 0 : hold), ...clearingFrom(land, clearing, null) });
}
