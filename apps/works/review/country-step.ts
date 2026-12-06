/**
 * The country's review page's frame, without its drawing: you move, the room hears you, and the view
 * goes with you. The page steps it every frame (`country.ts`), and the movement lab steps the same
 * code with frames of its own (`lab-country.ts`), in the page or in Bun, so what the lab measures is
 * what the page does.
 */
import type { Abroad } from "../src/figure/abroad.ts";
import type { Crowd } from "../src/figure/crowd.ts";
import type { Follow } from "../src/figure/follow.ts";
import type { Box } from "../src/ground-source.ts";

/** The camera: its middle in the page's pixels, and screen pixels to an art pixel. */
export interface Cam {
  x: number;
  y: number;
  z: number;
}

/** The screen, in its own pixels. */
export interface Screen {
  readonly w: number;
  readonly h: number;
}

/** What a frame moves: you, the people round you (none in the lab), the view going with you, and the camera. */
export interface Stage {
  readonly me: Abroad;
  readonly crowd: Crowd | null;
  readonly follow: Follow;
  readonly cam: Cam;
}

/** The view's box in the page's pixels, for the camera on a screen. */
export function viewOf(cam: Cam, screen: Screen): Box {
  const w = Math.ceil(screen.w / cam.z);
  const h = Math.ceil(screen.h / cam.z);
  return { x: Math.round(cam.x - w / 2), y: Math.round(cam.y - h / 2), w, h };
}

/** A frame of `dt` seconds, the keys already told to you: you move, the room hears, and the view goes with you. */
export function stepFrame(s: Stage, dt: number, screen: Screen): void {
  const { me, crowd, follow, cam } = s;
  me.step(dt);
  crowd?.step(dt, me.place);
  if (crowd?.room) me.tell(crowd.room, dt);
  const half = viewOf(cam, screen);
  const at = me.view(dt, { w: half.w / 2, h: half.h / 2 });
  const mid = follow.track(at.x, at.y, dt, me.figure.moving || me.trap !== null, { w: half.w, h: half.h });
  if (mid) [cam.x, cam.y] = [mid.x, mid.y];
}
