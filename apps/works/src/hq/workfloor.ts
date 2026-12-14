/** A furnished room rests on one static layer of boards, stone and windows. */
import {
  type Building,
  FITTINGS,
  gap,
  joints,
  type Mount,
  openPath,
  overlaps,
  type Plot,
  RAIL,
  stairs,
} from "@sequoia-leaf/core/interiors.ts";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glow } from "../art/glow.ts";
import { backdrop } from "../interiors/floor.ts";
import { centre, paint } from "./furniture.ts";
import { canopy } from "./glass.ts";
import { fixture, loft, rafter } from "./loft.ts";
import { flooring } from "./materials.ts";

function stair(g: Ctx, mid: number, h: number) {
  R(g, mid - 16, h - 2, 32, 3, "#df934d");
  R(g, mid - 16, h, 32, 24, INK);
  for (let i = 0; i < 5; i++) {
    R(g, mid - 14, h + i * 4, 28, 4, i < 2 ? GOLD[0] : "#864236");
    R(g, mid - 14, h + i * 4, 28, 1, i === 0 ? CREAM : GOLD[1]);
    R(g, mid - i, h + 9 - i, i * 2 + 1, 1, GOLD[2]);
  }
  glow(g, mid, h + 8, 36, "#ffbd4c8c");
}

/** Afternoon light through the same arches and crosspieces drawn in the wall. */
function sunshine(g: Ctx, mid: number) {
  for (let y = 16; y < 112; y++) {
    const x = mid + Math.round(0.32 * y);
    const v = Math.floor(y / 1.75);
    if ([19, 31, 48].some((k) => v === k || v === k + 1)) continue;
    const edge = Math.round(Math.sqrt(484 - Math.max(0, v - 42) ** 2));
    for (const a of [-28, -14, 0, 14]) {
      const left = Math.max(a + 1, -edge),
        right = Math.min(a + 13, edge);
      if (right > left) R(g, x + left, y, right - left, 1, "#ffd06530");
    }
  }
  glow(g, mid + 14, 38, 78, "#ffc0653b");
}

/** Upper rooms cut the wall down to the height between floors. */
export function wallHeight(building: Building, plot: Plot) {
  let rise = 88;
  for (const { plot: p } of building.rooms) {
    if (p.level !== plot.level || p.x + p.w <= plot.x || p.x >= plot.x + plot.w || p.y >= plot.y) continue;
    rise = Math.min(rise, (plot.y - p.y - p.h) * TILE - 8);
  }
  return Math.max(0, rise);
}

/** Passage cuts hide a fixture until the wall is put back. Its position
 * stays in the room so moving a corridor never deletes somebody's work. */
export function rim(plan: Building, at: number) {
  const room = plan.rooms[at];
  if (!room) throw new Error("Missing floor");
  const { plot } = room;
  const cuts = joints(plan).filter((e) => !stairs(e.door) && (e.a === at || e.b === at));
  const top = cuts.map(gap).filter((r) => r.y + r.h === plot.y);
  const open = cuts.filter((e) => openPath(plan, e)).map(gap);
  const rise = wallHeight(plan, plot);
  const visible = (m: Mount) =>
    !top.some((r) => overlaps(r, { x: plot.x + m.x, y: plot.y - 1, w: RAIL[m.kind].w, h: 1 }));
  const fixtures = (room.mounts ?? []).filter(visible);
  return { rise, visible, fixtures, open, key: JSON.stringify([rise, top, open]) };
}

export const railCentre = (m: Mount) => (m.x + RAIL[m.kind].w / 2) * TILE;

export function workfloor(building: Building, at: number, seed: number, frame = rim(building, at)) {
  const room = building.rooms[at];
  if (!room) throw new Error("Missing floor");
  const { plot, wall } = room;
  const { w, h } = plot;
  const { rise, fixtures, open } = frame;
  const outside = rise === 88 && plot.level >= 0;
  const width = w * TILE,
    height = h * TILE;
  const { c, g } = backdrop(w, h);
  R(g, -6, height, width + 12, 9, INK);
  R(g, 0, height, width, 6, "#683133");
  R(g, 0, height, width, 2, "#b0623a");
  flooring(g, room.floor, w, h, plot, room.mosaic);
  for (const piece of room.items)
    if (FITTINGS[piece.kind].flat) {
      const { x, y } = centre(piece);
      paint(g, piece, x, y, 0);
    }
  g.save();
  g.beginPath();
  g.rect(0, 0, width, height);
  g.clip();
  // Shade only real walls. An arch lets the light through.
  const sides = [
    { x: plot.x - 1, edge: 0 },
    { x: plot.x + w, edge: width },
  ];
  for (const { x, edge } of sides) {
    const shade = g.createLinearGradient(edge, 0, edge === 0 ? 28 : width - 28, 0);
    shade.addColorStop(0, "#21132370");
    shade.addColorStop(1, "#21132300");
    g.fillStyle = shade;
    for (let i = 0; i < h; i++) {
      if (open.some((r) => r.x === x && plot.y + i >= r.y && plot.y + i < r.y + r.h)) continue;
      g.fillRect(edge, i * TILE, edge === 0 ? 28 : -28, TILE);
    }
  }
  for (let i = 0; i < w; i++) {
    if (open.some((r) => r.y + r.h === plot.y && plot.x + i >= r.x && plot.x + i < r.x + r.w)) continue;
    R(g, i * TILE, 0, TILE, 4, "#22152749");
    R(g, i * TILE, 4, TILE, 8, "#2215271d");
  }
  for (const m of fixtures) {
    const mid = railCentre(m);
    if (m.kind === "window" && outside) sunshine(g, mid);
    if (m.kind === "hearth") glow(g, mid, -10, 86, "#ff7b3286");
    if (m.kind === "pendant") glow(g, mid, -13, 62, "#ffbf6f60");
  }
  g.restore();

  g.save();
  g.beginPath();
  g.rect(0, -rise, width, rise + height);
  g.clip();
  if (wall === "glass") canopy(g, width, height, room, seed, outside);
  else loft(g, width, wall, seed);
  for (const m of fixtures) {
    if (m.kind === "basin" && room.damage.includes("pump")) continue;
    fixture(g, m.kind, railCentre(m), seed + m.x, rise, outside);
  }
  g.restore();
  if (rise < 88) {
    R(g, 0, -rise, width, 5, INK);
    R(g, 0, -rise + 2, width, 2, "#9d573c");
  }
  for (const x of [-3, width + 4]) rafter(g, x, -rise, height + rise + 8);
  if (room.parent < 0 && at === 0) stair(g, Math.floor(w / 2) * TILE + TILE / 2, height);
  return c;
}
