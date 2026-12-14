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
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { glow } from "../art/glow.ts";
import { flooring } from "./materials.ts";

const bronze = "#b56a3e";
const brass = "#edab57";

export const pixels = (r: Rect): Rect => ({ x: r.x * TILE, y: r.y * TILE, w: r.w * TILE, h: r.h * TILE });

function cap(g: Ctx, x: number, y: number) {
  R(g, x - 4, y - 5, 9, 13, INK);
  R(g, x - 3, y - 4, 7, 10, "#6b3235");
  R(g, x - 3, y, 7, 1, bronze);
  R(g, x - 3, y - 4, 7, 3, brass);
  R(g, x - 2, y - 4, 3, 2, GOLD[2]);
  R(g, x - 2, y + 2, 2, 2, "#b35b38");
}

/** A continuous sill with thin brass splines let into the grain. */
function arch(g: Ctx, w: number, h: number, side: boolean) {
  const lip = side ? 5 : 0;
  R(g, -lip, 0, w + lip * 2, h, "#633038");
  for (let y = 0; y < h; y += 8) {
    R(g, -lip, y, w + lip * 2, 7, y % 16 ? "#965039" : "#a2593c");
    R(g, -lip, y, w + lip * 2, 1, "#d9834a");
    R(g, 1, y + 3, Math.floor(w * 0.63), 1, "#74313386");
  }
  if (side) {
    for (const x of [-4, w + 2]) {
      R(g, x, 0, 2, h, "#733333");
      R(g, x + 1, 0, 1, h, brass);
    }
    for (const y of [0, h - 2]) {
      R(g, -lip, y, w + 2 * lip, 2, "#27122b6e");
      cap(g, w / 2, y === 0 ? -5 : h);
    }
  } else {
    for (const x of [-5, w]) {
      R(g, x, 0, 6, h, INK);
      R(g, x + 1, 1, 4, h - 1, "#893736");
      R(g, x + 1, 1, 1, h - 1, bronze);
      cap(g, x + 2, 2);
      cap(g, x + 2, h - 4);
      R(g, x + (x < 0 ? 5 : -5), 0, 6, h, "#24142d65");
    }
    const edge = Math.min(Math.floor(w / 4), 11);
    R(g, edge, 0, w - 2 * edge, h, "#753044");
    for (const x of [edge, w - edge - 2]) {
      R(g, x, 0, 2, h, "#d6834c");
      for (let y = 0; y < h; y += 4) R(g, x, y, 1, 2, "#fff9aa99");
    }
    for (let i = 0; i < 5; i++) {
      R(g, 0, i, w, 1, "#1b102222");
      R(g, 0, h - i, w, 1, "#1b102222");
    }
  }
}

function flight(g: Ctx, up: boolean) {
  R(g, -3, -5, 38, 38, "#1b102569");
  R(g, 0, -1, 32, 33, INK);
  for (let j = 0; j < 7; j++) {
    const i = up ? j : 6 - j;
    const y = 2 + j * 4;
    R(g, 3, y, 26, 3, up ? "#a1583d" : "#814538");
    R(g, 4, y, 24, 1, up ? "#ffbb62" : "#e69253");
    R(g, 9, y, 14, 3, "#a43d3c");
    for (const a of [9, 22]) R(g, a, y, 1, 3, brass);
    R(g, 2, y, 28, 4, `rgba(20,12,35,${0.11 * i})`);
  }
  for (const x of [1, 30]) {
    R(g, x - 1, -3, 3, 34, INK);
    R(g, x, -3, 1, 34, brass);
    cap(g, x, up ? 0 : 26);
    R(g, x - 1, up ? 26 : -2, 3, 3, brass);
  }
  const y = up ? 7 : 22;
  glow(g, 16, y, 15, "#ffb63182");
  for (let i = 0; i <= 4; i++) R(g, 16 - i, y + (up ? i : -i), 2 * i + 1, 1, CREAM);
  R(g, 15, up ? 12 : 15, 3, 4, CREAM);
}

/** A sneaking book, a boarded hatch, or a shutter. The copper latch picks
 * up the eye even at the scale of a whole floor. */
function closed(g: Ctx, w: number, h: number, seal: Seal | undefined) {
  R(g, 0, 0, w, h, INK);
  const midX = w / 2,
    midY = h / 2;
  for (let y = 1; y < h - 1; y += 8) {
    R(g, 1, y, w - 2, 7, "#502735");
    R(g, 1, y, w - 2, 1, "#9e563f");
    R(g, 1, y + 6, w - 2, 1, "#291727");
  }
  if (seal === "hidden") {
    const colours = ["#824442", "#6d3842", "#37555b", "#2d3653", "#8f5639", "#463251"];
    for (let y = 1; y < h - 12; y += 14) {
      R(g, 1, y, w - 2, 13, "#22152a");
      for (let x = 3; x < w - 3; x += 4) {
        const z = 8 + ((x * y) % 5);
        R(g, x, y + 13 - z, 3, z, colours[(x + y * 3) % 6] ?? INK);
        R(g, x, y + 15 - z, 3, 1, "#cd914e");
      }
    }
    R(g, midX - 2, midY - 5, 5, 12, INK);
    R(g, midX - 1, midY - 4, 3, 10, "#cc4e40");
    R(g, midX - 1, midY - 3, 3, 1, CREAM);
    R(g, midX - 1, midY + 4, 3, 1, GOLD[1]);
    return;
  }
  if (seal === "boarded") {
    for (const dir of [-1, 1])
      for (let i = 0; i < Math.max(w, h); i++) {
        const t = i / Math.max(w, h) - 0.5;
        const x = midX + Math.round(t * (w - 6)),
          y = midY + dir * Math.round(t * (h - 6));
        R(g, x - 3, y - 2, 7, 7, INK);
        R(g, x - 2, y - 2, 5, 5, bronze);
        R(g, x - 2, y - 2, 5, 1, brass);
        if (i < 3 || i >= Math.max(w, h) - 3) R(g, x, y, 2, 2, "#372037");
      }
    return;
  }
  for (const x of [1, w - 4]) {
    R(g, x, 0, 3, h, "#322437");
    for (let y = 3; y < h; y += 10) R(g, x, y, 2, 2, bronze);
  }
  ell(g, midX, midY - 3, 5, 6, INK);
  ell(g, midX, midY - 3, 4, 5, GOLD[1]);
  R(g, midX - 2, midY - 5, 5, 5, INK);
  R(g, midX - 6, midY - 2, 13, 11, INK);
  R(g, midX - 5, midY - 1, 11, 8, GOLD[1]);
  R(g, midX - 4, midY - 1, 9, 2, CREAM);
  R(g, midX - 1, midY + 2, 3, 2, INK);
  R(g, midX, midY + 4, 1, 2, INK);
  glow(g, midX, midY, 16, "#ffb63159");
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
    const colour = age < 0.25 || age > 0.8 ? "#ffc45485" : CREAM;
    R(g, u - 1, v, 3, 1, colour);
    R(g, u, v - 1, 1, 3, colour);
  }
}
