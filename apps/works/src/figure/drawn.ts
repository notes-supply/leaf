import { SHADE } from "@sequoia-leaf/country/figure/feel.ts";
/**
 * Somebody drawn among what stands (`Put`, as `you.ts` lists pictures): a figure on foot, with the
 * shade under it; and a pony trap, its two layers a row behind its driver and a row before them, the
 * driver sitting between, so its near side hides their legs and its far side is hidden by them. And
 * the light a trap's lantern gives, for the Works' lamp light (`lamplight.ts`). Every figure of
 * another person is drawn here, a yard's visitors (`others.ts`) and the country's (`crowd.ts`), and
 * your own trap (`abroad.ts`).
 */
import { type Body, type Dir, FOOT_X, FOOT_Y, POSE, posed } from "@sequoia-leaf/kit/skin.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { trapLook } from "../art/trap.ts";
import type { Light } from "../lamplight.ts";
import { notYou } from "./found.ts";
import { angleOf, type Face, sideOf } from "./trap-face.ts";
import { type Put, shadeOf } from "./you.ts";

/** Where a picture goes: its foot's place from the frame's corner, on the screen's grid, and how near it stands (the row of its feet). */
export interface At {
  readonly x: number;
  readonly foot: number;
  readonly z: number;
}

/** Somebody on foot: their shade (smaller while a hop has them `up`), and them, `lift` pixels off the ground. */
export function drawBody(put: Put, body: Body, at: At, way: Dir, pose: number, up: boolean, alpha = 1, lift = 0): void {
  put(shadeOf(up), at.x - 4, at.foot - 2, at.z - 3, alpha);
  const frame = posed(body, way, pose);
  if (frame) put(frame, at.x - FOOT_X, at.foot - lift - FOOT_Y, at.z, alpha);
}

/** A trap as it is drawn: the way it faces (of eight) and the moment of its going. */
export interface Drawn {
  readonly face: Face;
  readonly moment: number;
}

/** The shade under a trap, by the way it faces: long from the side, short end on. */
const shades = new Map<boolean, HTMLCanvasElement>();
export function trapShade(side: boolean): HTMLCanvasElement {
  let c = shades.get(side);
  if (c === undefined) {
    const [w, h] = side ? [34, 5] : [22, 5];
    const made = makeCanvas(w, h);
    made.g.fillStyle = SHADE;
    made.g.fillRect(2, 0, w - 4, h);
    made.g.fillRect(0, 1, w, h - 2);
    c = made.c;
    notYou.add(c);
    shades.set(side, c);
  }
  return c;
}

/** A trap at `at`, and its driver sitting in it (none while it comes and goes). */
export function drawTrap(put: Put, t: Drawn, at: At, alpha: number, driver: Body | null): void {
  const look = trapLook();
  const layers = look.frames[t.face]?.[t.moment];
  if (layers === undefined) return;
  const shade = trapShade(t.face !== 0 && t.face !== 3);
  put(shade, at.x - (shade.width >> 1), at.foot - 3, at.z - 3, alpha);
  put(layers.under.c, at.x - layers.under.ax, at.foot - layers.under.ay, at.z - 2, alpha);
  const seat = look.seats[t.face]?.[0];
  const frame = driver === null || seat === undefined ? undefined : posed(driver, sideOf(t.face), POSE.sit);
  if (frame && seat) put(frame, at.x + seat[0] - FOOT_X, at.foot - seat[1] - FOOT_Y, at.z, alpha);
  put(layers.over.c, at.x - layers.over.ax, at.foot - layers.over.ay, at.z + 2, alpha);
}

/** How far a trap's lantern lights, and how strongly; and the light it throws ahead of it, the way it faces. */
const LANTERN = { reach: 22, power: 0.9 } as const;
const THROWN = { ahead: 10, reach: 42, power: 0.75 } as const;

/** The lights of a trap whose spot is at `x`, `y`, as bright as it shows (`alpha`): its lantern, and the light thrown ahead. */
export function trapLights(t: Drawn, x: number, y: number, alpha: number): Light[] {
  const lamp = trapLook().lamp[t.face] ?? [0, 0];
  const [dx, dy] = [Math.cos(angleOf(t.face)), Math.sin(angleOf(t.face))];
  return [
    { x: x + lamp[0], y: y - lamp[1], r: LANTERN.reach, power: LANTERN.power * alpha, reach: false },
    {
      x: x + dx * THROWN.ahead,
      y: y + dy * THROWN.ahead - 4,
      r: THROWN.reach,
      power: THROWN.power * alpha,
      reach: false,
    },
  ];
}
