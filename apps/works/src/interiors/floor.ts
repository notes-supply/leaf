/** Coordinates in a room are in art pixels, relative to the walkable floor.
 * There is space for the back wall, cutaway sides and the stairs out. */
import { CORAL, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { bake, FOOT_X, FOOT_Y, lookFor, paintSkin, posed } from "@sequoia-leaf/kit/skin.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import type { Character } from "../figure/character.ts";
import { out } from "../figure/out.ts";
import { shadeOf, yourLook } from "../figure/you.ts";

export const SIDE = 112;
export const TOP = 92;
export const FOOT = 48;

export function backdrop(w: number, h: number) {
  const { c, g } = makeCanvas(w * TILE + SIDE * 2, h * TILE + TOP + FOOT);
  R(g, 0, 0, c.width, c.height, "#120e1c");
  g.translate(SIDE, TOP);
  return { c, g };
}

/** A single layer for the room and everything in it. Props can draw behind
 * the figure, in front of it, or in both passes as it walks through a doorway. */
export function surface(floor: HTMLCanvasElement) {
  const { c, g } = makeCanvas(floor.width, floor.height, true);
  g.translate(SIDE, TOP);
  const brush = figures(g);
  return { c, ...brush, start: () => brush.put(floor, -SIDE, -TOP) };
}

export function figures(g: Ctx) {
  const body = out()?.abroad.body ?? yourLook() ?? bake(paintSkin(lookFor("Pipwick")));
  const put = (pic: HTMLCanvasElement, x: number, y: number) => g.drawImage(pic, Math.round(x), Math.round(y));
  return {
    g,
    put,
    figure: (person: Character, look = body) => {
      const pose = posed(look, person.way, person.pose);
      put(shadeOf(false), person.drawX - 4, person.drawY - 2);
      if (pose) put(pose, person.drawX - FOOT_X, person.drawY - FOOT_Y - person.lift);
    },
  };
}

export function grid(w: number, h: number, rim = 0) {
  const { c, g } = makeCanvas(w * TILE, h * TILE);
  for (let x = TILE; x < c.width; x += TILE) {
    for (let y = TILE; y < c.height; y += TILE) {
      R(g, x - 1, y, 3, 1, "#ffe9a692");
      R(g, x, y - 1, 1, 3, "#ffe9a692");
    }
  }
  g.strokeStyle = "#ffcf7e94";
  const pad = rim * TILE;
  g.strokeRect(pad + 0.5, pad + 0.5, c.width - 2 * pad - 1, c.height - 2 * pad - 1);
  return c;
}

export function corners(g: Ctx, x: number, y: number, blocked = false) {
  const colour = blocked ? CORAL : GOLD[2];
  R(g, x, y, TILE, TILE, colour + "56");
  for (const a of [0, 15])
    for (const b of [0, 15]) {
      R(g, x + a, y + b, a ? -4 : 4, 1, colour);
      R(g, x + a, y + b, 1, b ? -4 : 4, colour);
    }
}
