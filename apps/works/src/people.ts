import { HOP, walkers } from "./actors.ts";
import type { Art } from "./art/index.ts";
import { city } from "./city/capital.ts";
import { countryShown, countryWorld, joined } from "./country-behind.ts";
import { type Glow, townLife } from "./country/life.ts";
import { drawOthers } from "./figure/others.ts";
import { drawYou, type Put } from "./figure/you.ts";
import { inPicture, walkerOrigin } from "./gate-walk.ts";
import { S, seenFrom } from "./state.ts";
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
  if (!city.walk) drawYou(put, cx, cy);
  drawOthers(put, cx, cy);
  const view = { x: cx, y: cy, w: S.view.w, h: S.view.h };
  // Chimneys, mill sails and the post.
  const world = countryWorld();
  if (world !== null && countryShown()) townLife(world, put, view, seenFrom, S.t, joined.posts, light);
}
