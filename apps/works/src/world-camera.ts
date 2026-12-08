/**
 * The page's camera in world tiles, for what stands on the renderer beside the yard (the country, its
 * marks, a card beside a place). The yard's camera (`camera.ts`) works in the running yard's pixels,
 * its land's corner at 0, 0; a world tile is 16 of them, and the land lies at `place` (`view/camera.ts`).
 */
import { TILE } from "./art/belts.ts";
import { inset, look, resize, setZoom, zoomSteps } from "./camera.ts";
import type { Box } from "./ground-source.ts";
import { S, toYard } from "./state.ts";
import { type Camera, place } from "./view/camera.ts";

/** The world point under a point of the page (CSS pixels, as a pointer has them). */
export function worldAt(pageX: number, pageY: number): { x: number; y: number } {
  const p = toYard(pageX, pageY);
  return { x: place.x + p.x / TILE, y: place.y + p.y / TILE };
}

/** The camera as the world has it: the world tile at the page's middle, and CSS pixels to a tile. */
export function worldCamera(): Camera {
  const m = worldAt(innerWidth / 2, innerHeight / 2);
  return { ...m, scale: (S.view.z / S.view.dpr) * TILE };
}

/** Puts a world point in the middle of what the interface leaves clear; eased unless `snap`. */
export function lookAt(x: number, y: number, snap = false): void {
  look((x - place.x) * TILE, (y - place.y) * TILE, snap);
}

/** The closest zoom step that shows the whole of `box` (world tiles) clear of the interface, or the furthest out, the view on its middle. */
export function zoomTo(box: Box, snap = false): void {
  const fits = (): boolean =>
    box.w * TILE * S.view.z <= (innerWidth - inset.left - inset.right) * S.view.dpr &&
    box.h * TILE * S.view.z <= (innerHeight - inset.top - inset.bottom) * S.view.dpr;
  // From well in, a step out at a time: the camera keeps each step within its ladder (`resize`).
  for (let n = zoomSteps() + 12; ;) {
    setZoom(n);
    resize();
    const at = zoomSteps();
    if (fits() || at > n) break;
    n = at - 1;
  }
  lookAt(box.x + box.w / 2, box.y + box.h / 2, snap);
}
