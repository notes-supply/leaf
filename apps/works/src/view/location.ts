import { deckAt, NONE, TILE_PX } from "@sequoia-leaf/factory";

import { city } from "../city/state.ts";
import { S } from "../state.ts";
import { framing } from "./camera.ts";

export const offSite = () => !!city.walk || framing.away;
export function pastFence(): boolean {
  if (city.walk) return false;
  if (!framing.map || S.visiting || S.inInterior || S.world.inside || deckAt(S.site) || S.hand.is !== "idle")
    return false;
  const { x, y } = S.cam;
  const { w, h, plot } = S.world.land;
  const left = Math.max(0, Math.floor(x / TILE_PX));
  const top = Math.max(0, Math.floor(y / TILE_PX));
  const right = Math.min(w, Math.ceil((x + S.view.w) / TILE_PX));
  const bottom = Math.min(h, Math.ceil((y + S.view.h) / TILE_PX));
  if (left >= right || top >= bottom) return true;
  for (let row = top; row < bottom; row++) {
    const end = row * w + right;
    for (let i = row * w + left; i < end; i++) if (plot[i] !== NONE) return false;
  }
  return true;
}
