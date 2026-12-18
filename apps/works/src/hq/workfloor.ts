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
import { BARK, CREAM, GOLD, INK, SKY } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glow } from "../art/glow.ts";
import { backdrop, SIDE, TOP } from "../interiors/floor.ts";
import { centre, paint } from "./furniture.ts";
import { canopy } from "./glass.ts";
import { fixture, loft, rafter } from "./loft.ts";
import { flooring } from "./materials.ts";

/** The doorstep: a cut through the front wall, worn steps down to the yard,
 * and a lantern on the post to one side of the door. */
function stair(g: Ctx, mid: number, h: number) {
  R(g, mid - 17, h - 1, 34, 25, INK);
  for (let i = 0; i < 4; i++) {
    const y = h + i * 5;
    R(g, mid - 15, y, 30, 5, i < 2 ? BARK[2] : BARK[1]);
    R(g, mid - 15, y, 30, 1, i === 0 ? BARK[4] : BARK[3]);
    // Feet have worn each tread hollow a little left of centre.
    R(g, mid - 9 + i, y + 1, 11 - i, 1, i < 2 ? BARK[3] : BARK[2]);
    R(g, mid - 15, y + 4, 30, 1, BARK[0]);
  }
  R(g, mid - 15, h + 10, 30, 10, SKY[0] + "66");
  for (let i = 0; i < 4; i++) R(g, mid - 3 + i, h + 2 + i, 7 - i * 2, 1, CREAM + "cc");
  R(g, mid + 17, h - 16, 4, 22, INK);
  R(g, mid + 18, h - 16, 2, 22, BARK[2]);
  R(g, mid + 21, h - 14, 5, 7, INK);
  R(g, mid + 22, h - 13, 3, 5, GOLD[1]);
  R(g, mid + 22, h - 13, 3, 1, GOLD[2]);
  glow(g, mid + 23, h - 10, 30, GOLD[1] + "6a");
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
      if (right > left) R(g, x + left, y, right - left, 1, GOLD[1] + "24");
    }
  }
  glow(g, mid + 14, 38, 78, GOLD[1] + "2a");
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

/** The front wall, cut away to show the room: the same timber as the walls at the sides. */
function sill(g: Ctx, width: number, height: number, seed: number) {
  R(g, -6, height, width + 12, 8, INK);
  R(g, -5, height + 1, width + 10, 6, BARK[1]);
  R(g, -5, height + 1, width + 10, 1, BARK[2]);
  R(g, -5, height + 5, width + 10, 2, BARK[0]);
  for (let x = 20 + Math.floor(hash(seed, 1, 63) * 40); x < width - 12; x += 60 + Math.floor(hash(x, 2, seed) * 70)) {
    R(g, x, height + 1, 1, 6, INK);
    R(g, x + 1, height + 1, 1, 6, BARK[2]);
  }
}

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
  // The masonry round the rooms is drawn once for the whole storey, so the room's own canvas stays clear outside it.
  g.clearRect(-SIDE, -TOP, c.width, c.height);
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
  // Dusk inside as out: the floor darkens under the back wall and toward the cut front edge.
  const dusk = g.createLinearGradient(0, 0, 0, height);
  dusk.addColorStop(0, SKY[0] + "88");
  dusk.addColorStop(Math.min(0.4, 40 / height), SKY[1] + "2a");
  dusk.addColorStop(0.7, SKY[1] + "22");
  dusk.addColorStop(1, SKY[0] + "70");
  g.fillStyle = dusk;
  g.fillRect(0, 0, width, height);
  // Shade only real walls. An arch lets the light through.
  const sides = [
    { x: plot.x - 1, edge: 0 },
    { x: plot.x + w, edge: width },
  ];
  for (const { x, edge } of sides) {
    const shade = g.createLinearGradient(edge, 0, edge === 0 ? 28 : width - 28, 0);
    shade.addColorStop(0, SKY[0] + "90");
    shade.addColorStop(1, SKY[0] + "00");
    g.fillStyle = shade;
    for (let i = 0; i < h; i++) {
      if (open.some((r) => r.x === x && plot.y + i >= r.y && plot.y + i < r.y + r.h)) continue;
      g.fillRect(edge, i * TILE, edge === 0 ? 28 : -28, TILE);
    }
  }
  for (let i = 0; i < w; i++) {
    if (open.some((r) => r.y + r.h === plot.y && plot.x + i >= r.x && plot.x + i < r.x + r.w)) continue;
    R(g, i * TILE, 0, TILE, 3, SKY[0] + "aa");
    R(g, i * TILE, 3, TILE, 5, SKY[0] + "44");
  }
  for (const m of fixtures) {
    const mid = railCentre(m);
    if (m.kind === "window" && outside) sunshine(g, mid);
    if (m.kind === "hearth") glow(g, mid, -10, 86, GOLD[0] + "86");
    if (m.kind === "pendant") glow(g, mid, 10, 72, GOLD[1] + "5c");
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
    R(g, 0, -rise + 1, width, 3, BARK[1]);
    R(g, 0, -rise + 1, width, 1, BARK[2]);
  }
  sill(g, width, height, seed);
  for (const x of [-3, width + 4]) rafter(g, x, -rise, height + rise + 8);
  if (room.parent < 0 && at === 0) stair(g, Math.floor(w / 2) * TILE + TILE / 2, height);
  return c;
}
