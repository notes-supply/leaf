/** The same rectangle is solid in a closed wall and continuous floor in an arch.
 * An opening can be the whole shared wall, a narrow gap, or a stair landing. */
import {
  across,
  type Building,
  gap,
  type Joint,
  openPath,
  type Rect,
  type Seal,
  stairs,
  wallLength,
} from "@sequoia-leaf/core/interiors.ts";
import { BARK, CREAM, GOLD, INK, SKY } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glow } from "../art/glow.ts";
import { CLAY, IRON } from "../art/pal.ts";
import { shelf } from "./loft.ts";
import { flooring } from "./materials.ts";

const bronze = BARK[4];
const brass = SKY[6];

export const pixels = (r: Rect): Rect => ({ x: r.x * TILE, y: r.y * TILE, w: r.w * TILE, h: r.h * TILE });

/** The cut end of a wall at a doorway: the post, its peg, and its shadow on the floor. */
function cap(g: Ctx, x: number, y: number) {
  R(g, x - 4, y - 4, 9, 10, INK);
  R(g, x - 3, y - 3, 7, 8, BARK[1]);
  R(g, x - 3, y - 3, 7, 1, BARK[3]);
  R(g, x - 3, y - 2, 1, 6, BARK[2]);
  R(g, x + 1, y, 1, 1, BARK[0]);
}

/** Boards carried through the wall in the way you walk, a threshold across them worn
 * hollow where most feet cross, and the cut posts at either side. */
function arch(g: Ctx, w: number, h: number, side: boolean) {
  const lip = side ? 5 : 0;
  R(g, -lip, 0, w + lip * 2, h, BARK[0]);
  if (side) {
    for (let y = 0; y < h; y += 8) {
      R(g, -lip, y, w + lip * 2, 7, (y / 8) % 3 === 1 ? BARK[3] : BARK[2]);
      R(g, -lip, y, w + lip * 2, 1, (y / 8) % 3 === 1 ? BARK[4] : BARK[3]);
      R(g, -lip + 3 + ((y * 7) % 5), y + 3, 6, 1, BARK[1]);
    }
    // The threshold lies flush, one board across the way, a shade paler where feet cross it.
    const sill = Math.floor(w / 2) - 2;
    R(g, sill, 0, 5, h, BARK[2]);
    R(g, sill, 0, 1, h, BARK[0]);
    R(g, sill + 4, 0, 1, h, BARK[0]);
    R(g, sill + 1, Math.floor(h * 0.3), 3, Math.floor(h * 0.4), BARK[3]);
    for (const y of [0, h - 3]) R(g, -lip, y, w + 2 * lip, 3, SKY[0] + "66");
    cap(g, sill + 2, -4);
    cap(g, sill + 2, h - 2);
  } else {
    for (let x = 0; x < w; x += 8) {
      R(g, x, 0, 7, h, (x / 8) % 3 === 2 ? BARK[3] : BARK[2]);
      R(g, x, 0, 1, h, (x / 8) % 3 === 2 ? BARK[4] : BARK[3]);
    }
    const sill = Math.floor(h / 2) - 2;
    R(g, 0, sill, w, 5, BARK[2]);
    R(g, 0, sill, w, 1, BARK[0]);
    R(g, 0, sill + 4, w, 1, BARK[0]);
    R(g, Math.floor(w * 0.3), sill + 1, Math.floor(w * 0.4), 3, BARK[3]);
    for (const x of [-5, w]) {
      R(g, x, 0, 6, h, INK);
      R(g, x + 1, 0, 4, h, BARK[1]);
      R(g, x + 1, 0, 1, h, BARK[2]);
      cap(g, x + 2, sill + 1);
    }
    for (const x of [0, w - 3]) R(g, x, 0, 3, h, SKY[0] + "66");
  }
}

/** A flight of steps in its well: the boards darken as they go down, worn pale on one side. */
function flight(g: Ctx, up: boolean) {
  R(g, -3, -5, 38, 38, SKY[0] + "88");
  R(g, 0, -1, 32, 33, INK);
  for (let j = 0; j < 7; j++) {
    const i = up ? j : 6 - j;
    const y = 2 + j * 4;
    R(g, 3, y, 26, 3, i < 3 ? BARK[2] : BARK[1]);
    R(g, 3, y, 26, 1, i < 3 ? BARK[4] : BARK[3]);
    R(g, 7 + (j % 2), y + 1, 9, 1, i < 3 ? BARK[3] : BARK[2]);
    R(g, 2, y, 28, 4, SKY[0] + ["00", "14", "28", "3c", "50", "64", "78"][i]);
  }
  for (const x of [1, 30]) {
    R(g, x - 1, -3, 3, 34, INK);
    R(g, x, -3, 1, 34, BARK[2]);
  }
  cap(g, 1, up ? 1 : 26);
  R(g, 29, up ? 26 : -2, 3, 3, BARK[3]);
  const y = up ? 7 : 22;
  glow(g, 16, y, 15, GOLD[1] + "60");
  for (let i = 0; i <= 4; i++) R(g, 16 - i, y + (up ? i : -i), 2 * i + 1, 1, CREAM + "cc");
  R(g, 15, up ? 12 : 15, 3, 4, CREAM + "cc");
}

/** A sneaking book, a boarded hatch, or a shutter. The copper latch picks
 * up the eye even at the scale of a whole floor. */
function closed(g: Ctx, w: number, h: number, seal: Seal | undefined) {
  R(g, 0, 0, w, h, INK);
  const long = w >= h;
  const span = long ? w : h,
    across = long ? h : w;
  if (seal === "hidden") {
    // A run of shelves across the gap, books like the rest; one red spine stands proud of its neighbours.
    R(g, 1, 1, w - 2, h - 2, BARK[0]);
    for (let y = 12, k = 0; y < h; y += 13, k++) shelf(g, 1, y, w - 2, 300 + k);
    const at = Math.floor(hash(w, h, 9) * Math.max(1, w - 8)) + 3,
      foot = 12 + 13 * Math.floor(hash(h, w, 9) * Math.max(1, Math.floor((h - 12) / 13)));
    R(g, at - 1, foot - 10, 5, 10, INK);
    R(g, at, foot - 9, 3, 9, CLAY[1]);
    R(g, at, foot - 8, 3, 1, GOLD[2]);
    return;
  }
  // Planks along the gap, each its own width.
  for (let u = 1, n = 0; u < across - 1; n++) {
    const plank = Math.min(across - 1 - u, 5 + Math.floor(hash(n, span, 7) * 4));
    const face = hash(n, across, 8) > 0.7 ? BARK[2] : BARK[1];
    if (long) {
      R(g, 1, u, w - 2, plank - 1, face);
      R(g, 1, u, w - 2, 1, BARK[3]);
    } else {
      R(g, u, 1, plank - 1, h - 2, face);
      R(g, u, 1, 1, h - 2, BARK[3]);
    }
    u += plank;
  }
  if (seal === "boarded") {
    // Two battens nailed across at the angles they happened to land, neither matching the other.
    for (const [k, lean] of [
      [0, 0.32],
      [1, -0.55],
    ] as const) {
      const from = Math.floor(span * (k ? 0.58 : 0.18));
      for (let i = 0; i < across + 6; i++) {
        const along = from + Math.round(i * lean * (span / across) * 0.4);
        const x = long ? along : i - 3,
          y = long ? i - 3 : along;
        R(g, x - 2, y - 2, 6, 6, INK);
        R(g, x - 1, y - 1, 4, 4, BARK[2]);
        R(g, x - 1, y - 1, 4, 1, BARK[4]);
      }
      R(g, long ? from + 1 : 2, long ? 2 : from + 1, 1, 1, IRON[4]);
    }
    return;
  }
  // A shut door: strap hinges at one end, a ring pull nearer the other.
  for (const v of [Math.floor(across * 0.25), Math.floor(across * 0.7)]) {
    if (long) {
      R(g, 2, v - 1, 12, 3, INK);
      R(g, 2, v, 11, 1, IRON[3]);
    } else {
      R(g, v - 1, 2, 3, 12, INK);
      R(g, v, 2, 1, 11, IRON[3]);
    }
  }
  const px = long ? w - 9 : Math.floor(w / 2),
    py = long ? Math.floor(h / 2) : h - 9;
  ell(g, px, py, 3, 3, INK);
  ell(g, px, py, 2, 2, GOLD[0]);
  R(g, px, py, 1, 1, INK);
}

/** An old pocket door runs into the wall along its long axis. */
export function slide(g: Ctx, r: Rect, seal: Seal | undefined, t: number) {
  const { x, y, w, h } = pixels(r);
  const u = t * t * (3 - 2 * t);
  g.save();
  g.translate(x, y);
  g.beginPath();
  g.rect(0, 0, w, h);
  g.clip();
  if (w >= h) g.translate(-Math.round(u * w), 0);
  else g.translate(0, -Math.round(u * h));
  closed(g, w, h, seal);
  g.restore();
}

export function passage(g: Ctx, plan: Building, edge: Joint, level: number) {
  const { x, y, w, h } = pixels(gap(edge));
  g.save();
  g.translate(x, y);
  if (!openPath(plan, edge)) closed(g, w, h, plan.rooms[edge.b]?.seal);
  else if (stairs(edge.door))
    flight(g, level < (plan.rooms[edge.a]?.plot.level ?? 0) || level < (plan.rooms[edge.b]?.plot.level ?? 0));
  else {
    const a = plan.rooms[edge.a],
      b = plan.rooms[edge.b];
    if (a && b && edge.entry.span === wallLength(a.plot, b.plot, edge.door)) {
      // Opening the entire side lets adjacent footprints read as one room.
      // Carry the boards across the opening, with no posts or lintel.
      const space = gap(edge);
      const lip = across(edge.door) ? 0 : 4;
      g.beginPath();
      g.rect(-lip, 0, w + lip * 2, h);
      g.clip();
      g.save();
      g.translate(-TILE, 0);
      flooring(g, a.floor, space.w + 2, space.h, { x: space.x - 1, y: space.y });
      g.restore();
      g.translate(-lip, 0);
      if (a.floor !== b.floor) {
        const horiz = across(edge.door);
        const first = horiz ? b.plot.y < a.plot.y : b.plot.x < a.plot.x;
        const u = horiz ? 0 : first ? 0 : w + lip * 2 - 2,
          v = !horiz ? 0 : first ? 0 : h - 2;
        R(g, u, v, horiz ? w : 2, horiz ? 2 : h, bronze);
        R(g, u, v, horiz ? w : 1, horiz ? 1 : h, brass);
      }
    } else arch(g, w, h, !across(edge.door));
  }
  g.restore();
}

/** Dust catches the light where a book doesn't quite fit. */
export function clue(g: Ctx, r: Rect, t: number) {
  const { x, y, w, h } = pixels(r);
  for (let i = 0; i < 4; i++) {
    const f = t * 0.58 + i * 0.25,
      age = f - Math.floor(f);
    const u = x + w / 2 + Math.floor(Math.sin(f * 13 + i * 3) * 7);
    const v = y + h / 2 + Math.floor(10 - 20 * age);
    const colour = age < 0.25 || age > 0.8 ? SKY[6] + "85" : CREAM;
    R(g, u - 1, v, 3, 1, colour);
    R(g, u, v - 1, 1, 3, colour);
  }
}
