/** Build here and Home prepare only the destination. Each part of the page joins the
 * active yard when it opens, so a change goes through that very same setup (active.ts).
 * Commands already sent keep the site they named. The whole estate keeps running. */
import { yardAt } from "@sequoia-leaf/factory";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { type Art, yardArt } from "../art/index.ts";
import { S } from "../state.ts";
import { inSteps } from "../steps.ts";
import { artOf, keepLandArt } from "../stills/land-art.ts";
import { member } from "../yard.ts";
import { activeYard } from "./active.ts";
import { keepBuildsOn } from "./builds-on.ts";

/** The shared pictures stay. Each land keeps its own trees, never another land's ground. */
export function bindArt(art: Pick<Art, "ground" | "sited" | "trunks" | "under">): void {
  keepLandArt(S.world.land, { trunks: art.trunks, under: art.under });
  activeYard.use(() => {
    const { land } = S.world;
    if (art.ground.land === land) return;
    Object.assign(art, yardArt(land, must(artOf(land, 0), "prepared yard art")));
  });
}

function* prepare(land: Parameters<typeof artOf>[0]): Generator<void> {
  while (artOf(land, performance.now() + 3) === null) yield;
}

export async function buildOn(site: number | null): Promise<void> {
  if (S.visiting !== null || activeYard.leaving) return;
  const current = activeYard.request();

  const yard = yardAt(S.home, site);
  if (!yard || (S.alone && !yard.inside && !S.world.inside)) return;
  const life = scope();
  try {
    await inSteps(prepare(yard.land), life);
    if (!current() || yardAt(S.home, site)?.land !== yard.land) return;
    activeYard.enter(site);
    if (!S.alone) keepBuildsOn(member(), site);
  } finally {
    life.close();
  }
}
