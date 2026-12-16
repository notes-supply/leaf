/** The same clerestory, steelwork and light as the original hall, behind the yard
 * renderer. A change of building layout never uploads another floor texture. */
import { type Land, litAt, TICK_MS, type Yard } from "@sequoia-leaf/factory";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { factoryHall, type Hall } from "../era.ts";
import { SIDE, TOP } from "../interiors/floor.ts";
import { TILE } from "./belts.ts";
import { factoryFloor } from "./factory-floor.ts";
import { sill } from "./fittings.ts";
import { strut } from "./skyline.ts";

export const BEYOND_WALL = "#120e1c";
export const millBounds = (land: Land) => ({ x: -24, y: -86, w: land.w * TILE + 48, h: land.h * TILE + 104 });

const floors = new WeakMap<Land, Map<Hall, ReturnType<typeof factoryFloor>>>();
const cats = new WeakMap<Land, ReturnType<typeof sill>>();
const hands = new Map<number, HTMLCanvasElement>();

function hand(t: number) {
  const step = Math.floor(t * 2) % 60;
  const known = hands.get(step);
  if (known) return known;
  const { c, g } = makeCanvas(17, 17);
  const a = (step * Math.PI) / 30;
  strut(g, 8, 8, Math.round(7 * Math.sin(a)), -Math.round(7 * Math.cos(a)), 1, "#8d342b");
  hands.set(step, c);
  return c;
}

export function paintMill(g: Painter, w: Yard, cx: number, cy: number, now: number): void {
  const { land, inside } = w;
  if (!inside) return;
  const mid = (land.w * TILE) / 2;
  const hall = factoryHall(w.open.tier);
  let looks = floors.get(land);
  if (!looks) floors.set(land, (looks = new Map()));
  let made = looks.get(hall);
  if (!made) {
    made = factoryFloor(land.w, land.h, hall, 43, inside.walls ? "walls" : "socket");
    looks.set(hall, made);
  }
  g.pic(made.floor, -SIDE - cx, -TOP - cy);
  g.pic(made.sunlight, -cx, -cy);
  if (litAt(inside.yard, inside.tile)) {
    if (made.power) g.pic(made.power, -cx, -cy);
    g.pic(made.lights, -cx, -85 - cy);
  }
  const still = lessMotion();
  g.pic(hand(still ? 0 : (w.tick * TICK_MS) / 1000), mid - 8 - cx, -59 - cy);
  let cat = cats.get(land);
  if (!cat) cats.set(land, (cat = sill(mid)));
  cat.draw(
    {
      rect: (x, y, width, height, colour) =>
        g.rect(x - cx, y - cy, width, height, colour.slice(0, 7), parseInt(colour.slice(7), 16) / 255),
      pic: (sprite, x, y) => g.pic(sprite, x - cx, y - cy),
    },
    now,
    still,
  );
}

export function petAt(land: Land, x: number, y: number, t: number): boolean {
  const cat = cats.get(land);
  if (!cat?.at(x, y)) return false;
  cat.pet(t);
  return true;
}
