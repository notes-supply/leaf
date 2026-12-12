/**
 * The page with a yard of its own, for timing a frame of a yard larger than the guild's land holds
 * (`works.bench`): the rules' generator (`packages/factory/test/gen.ts`) builds it with commands, on a
 * land of 3 by 3 plots up to about 1,500 pieces and of 7 by 7 above, and it is run 3,000 ticks, as
 * the rules' own bench keeps one. Nothing is opened from Leaf (`S.alone`).
 *
 * It is the page's own entry with this file in place of `src/main.ts`, served by the play server
 * on this machine like the page (see the README's "How long a frame takes"):
 *
 *     sed 's#./src/main.ts#./review/bench.ts#' index.html > bench.html
 *     bun build bench.html --outdir <site>/works-bench
 *
 * and opened at `/play/works-bench/bench.html?pieces=5500`. Commands done there (`works.act`,
 * `works.after`) are done to that yard by the rules and sent nowhere; its member has Coins enough
 * for anything.
 *
 * With ?running=4836 (also 14508, 24180, 48360), a tiled yard that runs for the full offline hour.
 * window.bench.facts() gives the opening counts and bytes, whole() centres it as far out as the
 * page goes, cost() times the rules on fresh copies without drawing or moving the displayed yard.
 */
import { step, stepTo, TICK_MS } from "@sequoia-leaf/factory";
import { generate } from "@sequoia-leaf/factory/test/gen.ts";
import { makeLand } from "@sequoia-leaf/factory/test/land.ts";
import { cost, running } from "@sequoia-leaf/factory/test/running.ts";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";

import { TILE } from "../src/art/belts.ts";
import { inset, look, zoom } from "../src/camera.ts";
import { runOn } from "../src/catch-up.ts";
import { standsOn } from "../src/site.ts";
import { S } from "../src/state.ts";
import { ZOOM } from "../src/zoom.ts";
import { installHandles } from "./handles.ts";

function whole() {
  const { w, h } = S.world.land;
  zoom(-ZOOM.out - ZOOM.in, innerWidth / 2, innerHeight / 2);
  look((w * TILE) / 2, (h * TILE) / 2, true);
  const { z, dpr } = S.view;
  const fits =
    w * TILE * z <= (innerWidth - inset.left - inset.right) * dpr &&
    h * TILE * z <= (innerHeight - inset.top - inset.bottom) * dpr;
  return { z, fits };
}

declare global {
  interface Window {
    bench?: {
      facts: () => Awaited<ReturnType<typeof running>>["facts"];
      whole: typeof whole;
      cost: () => ReturnType<typeof cost>;
    };
  }
}

const params = new URLSearchParams(location.search);
const study = params.has("running") ? await running(Number(params.get("running"))) : null;
if (study) {
  standsOn(Promise.resolve(null));
  S.world = study.yard;
} else {
  const pieces = Number(params.get("pieces") ?? 1000);
  const plots = pieces > 1500 ? 7 : 3;
  const made = generate(makeLand(plots, plots, 7), pieces);
  for (let k = 0; k < 3000; k++) step(made.y);
  S.world = made.y;
}
S.alone = true;
fromLeaf({ coins: 1_000_000_000, leaf: 0, version: 0 });
const { page } = await import("../src/main.ts");
const opened = await page;
if (opened) installHandles(opened);
if (opened && study) {
  // The standalone page has no Leaf clock. Keep it running between measurements, respecting works.hold.
  setInterval(() => {
    if (!S.held) stepTo(S.world, S.world.tick + 1);
  }, TICK_MS);
  window.bench = {
    facts: () => study.facts,
    whole,
    cost: () => cost(study.copy, (y, ticks) => runOn(y, y.tick + ticks, Infinity)),
  };
}
