import { deckAt, TILE_PX } from "@sequoia-leaf/factory";

import { city } from "../city/state.ts";
import { S } from "../state.ts";
import { framing } from "./camera.ts";

export const offSite = () => !!city.walk || framing.away;
export function pastFence(): boolean {
  if (city.walk) return false;
  if (!framing.map || S.visiting || S.inInterior || S.world.inside || deckAt(S.site) || S.hand.is !== "idle")
    return false;
  const { x, y } = S.cam;
  const { w, h } = S.world.land;
  return x >= w * TILE_PX || y >= h * TILE_PX || x + S.view.w <= 0 || y + S.view.h <= 0;
}
