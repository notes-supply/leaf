/**
 * Whoever stands in the yard, drawn among what stands, each by the row of their feet: the gnomes who
 * come to the gate and the yard's own (`actors.ts`), the member in their own yard (`figure/you.ts`),
 * its visitors (`figure/others.ts`), and on a yard on its site the people of the country round it
 * (`figure/out.ts`).
 */
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { HOP, walkers } from "./actors.ts";
import type { Art } from "./art/index.ts";
import { countryShown, countryWorld, joined } from "./country-behind.ts";
import { type Glow, townLife } from "./country/life.ts";
import { drawOthers, otherNameplates as visitorsPlates } from "./figure/others.ts";
import { crowdNameplates, drawCrowd, drawSigns } from "./figure/out-draw.ts";
import { drawYou, type Put } from "./figure/you.ts";
import { inPicture, walkerOrigin } from "./gate-walk.ts";
import { wordPixels } from "./map/plates.ts";
import { S, seenFrom } from "./state.ts";
import { drawAwaited } from "./stills/awaited.ts";

/** Queues the name plates over the visitors in view and the country's people near you, giving back what they show, for the words' key. */
export function otherNameplates(
  ctx: Ctx,
  cx: number,
  cy: number,
  z: number,
  px: number,
  wide: number,
  todo: (() => void)[],
): string {
  const visitors = visitorsPlates(ctx, cx, cy, z, px, wide, todo);
  // Zoomed out to the plan, nobody of the country is drawn.
  if (z < 1) return visitors;
  return visitors + crowdNameplates(ctx, { x: cx, y: cy, w: S.view.w, h: S.view.h }, z, px, null, todo);
}

/** Lists everybody in the yard to be drawn (`put`), the picture's corner at `cx`, `cy` in the yard. */
export function eachPerson(art: Art, cx: number, cy: number, put: Put, light: Glow): void {
  // The gnomes who come to the gate, and the yard's own: waddling, or standing; arms up under a crate.
  const m = art.m;
  const o = walkers.length ? walkerOrigin() : null;
  if (o)
    for (const a of walkers) {
      if (!inPicture(a, o) || a.hidden?.(a)) continue;
      const hat = a.carrying ? 1 : 0;
      const frame = a.moving
        ? m.waddle[a.hat]?.[hat]?.[Math.floor(a.walked / 4) % 2]
        : m.gnome[a.hat]?.[a.carrying ? 3 : 0];
      if (!frame) continue;
      const up = a.hop > 0 ? Math.abs(Math.sin((1 - a.hop / HOP) * Math.PI)) * 5 : 0;
      const x = Math.round(o.x + a.x) - cx;
      const y = Math.round(o.y + a.y - up) - cy;
      put(frame.c, x - frame.ax, y - frame.ay, o.y + a.y);
      if (a.carrying) put(art.parcel.c, x - art.parcel.ax, y - 14 - art.parcel.ay, o.y + a.y + 0.1);
    }
  drawYou(put, cx, cy);
  drawOthers(put, cx, cy);
  const view = { x: cx, y: cy, w: S.view.w, h: S.view.h };
  drawCrowd(put, view, seenFrom);
  // The towns round you lived in: their townsfolk, their chimneys (`country/life.ts`).
  const world = countryWorld();
  if (world !== null && countryShown())
    townLife(world, art.m, put, view, seenFrom, S.t, joined.heldIn, joined.posts, light);
  // The sign at each claimed site's gate in view, whose yard it is, its words as big as the page's; and a held site's fence, its yard not drawn.
  drawSigns(put, view, () => wordPixels(S.view.dpr), S.view.z);
  drawAwaited(put, view);
}
