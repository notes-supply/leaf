/** A yard's place in the country and the view a member arrives in, whether at startup or through Build here. */
import type { Site } from "@sequoia-leaf/world";

import { TILE } from "../art/belts.ts";
import type { Art } from "../art/index.ts";
import { look, setYardZoom, track } from "../camera.ts";
import { tellGate } from "../figure/gate.ts";
import { arrive, leave } from "../figure/you.ts";
import { S } from "../state.ts";
import { place } from "../view/camera.ts";
import { openingZoom } from "../zoom.ts";
import { activeYard } from "./active.ts";

type YardSite = Pick<Site, "x" | "y" | "w" | "h" | "gate">;

export function bindYardPlace(where: () => YardSite | undefined): void {
  activeYard.use(() => {
    const site = where();
    if (site) locateYard(site);
  });
}

/** Claims can arrive after the yard. Tell its gate even if the origin didn't move. */
export function locateYard(site: YardSite): boolean {
  const { land } = S.world;
  if (land.id !== undefined && land.w === site.w && land.h === site.h)
    tellGate(land, site.gate.x - site.x, site.gate.y - site.y);
  if (place.x === site.x && place.y === site.y) return false;
  Object.assign(place, { x: site.x, y: site.y });
  return true;
}

export function bindYardView(
  me: { id: string; name: string },
  art: Pick<Art, "ground">,
  kept: () => number,
  fit: () => void,
  measure: () => void,
): void {
  const zAt = (n: number): number => {
    setYardZoom(n);
    fit();
    return S.view.z;
  };
  activeYard.use((life) => {
    const n = kept();
    if (openingZoom(n, zAt) !== n) zAt(0);
    measure();
    if (S.world.inside) {
      const { w, h } = S.world.land;
      look((w * TILE) / 2, (h * TILE) / 2 - 32, true);
    } else if (arrive(me, art.ground)) {
      life.hold(leave);
      track(0);
    } else {
      const [x, y] = S.world.land.depot;
      look(x * TILE + 8, y * TILE + 8, true);
    }
  });
}
