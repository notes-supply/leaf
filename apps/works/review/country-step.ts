/**
 * The country's review page's frame, without its drawing: you move, the room hears you, and the view
 * goes with you through one rounding. The page steps it every frame (`country.ts`), and the movement
 * lab steps the same code with frames of its own (`lab-country.ts`), in the page or in Bun, so what the
 * lab measures is what the page does.
 *
 * The view's corner is put on the screen's grid once a frame (`onGrid`, from where you are drawn), and
 * the page draws everything that moves at `round(place × grid) / grid` from it: `grid` is the page's
 * pixels to an art pixel, the screen's own where the painter can enlarge (WebGL), else the art's.
 * While you are up in the trap the view steps out to the scale for driving (`drivingStep`) and back
 * to the zoom it was at once you are down.
 */
import type { Abroad } from "../src/figure/abroad.ts";
import type { Crowd } from "../src/figure/crowd.ts";
import { type Follow, onGrid } from "../src/figure/follow.ts";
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

/** What a frame moves: you, the people round you (none in the lab), the view going with you, the camera, and where the view's corner is on the grid. */
export interface Stage {
  readonly me: Abroad;
  readonly crowd: Crowd | null;
  readonly follow: Follow;
  readonly cam: Cam;
  /** The page's pixels to an art pixel: the screen's (`cam.z`) or the art's (1). */
  readonly fine: boolean;
  /** The view's corner, on the grid, in the page's pixels. */
  readonly corner: { x: number; y: number };
  /** The zoom you got up at, while you drive, and the seconds before the next step of zoom. */
  readonly drive: { from: number | null; wait: number };
}

/** Seconds between steps of zoom as you get up and down. */
const ZOOM_EVERY = 0.06;

/** A stage at the start: the view's corner where the camera puts it, no driving. */
export function stageOf(me: Abroad, crowd: Crowd | null, follow: Follow, cam: Cam, fine: boolean): Stage {
  return { me, crowd, follow, cam, fine, corner: { x: cam.x, y: cam.y }, drive: { from: null, wait: 0 } };
}

/** How many of the page's pixels to an art pixel. */
export const gridOf = (s: Stage): number => (s.fine ? s.cam.z : 1);

/** How many art pixels the screen shows across and down. */
const sizeOf = (cam: Cam, screen: Screen): { w: number; h: number } => ({
  w: Math.ceil(screen.w / cam.z),
  h: Math.ceil(screen.h / cam.z),
});

/** The view's box in the page's pixels: from the whole pixel at or before its corner, a pixel more each way for what the corner lies past it. */
export function viewOf(s: Stage, screen: Screen): Box {
  const { w, h } = sizeOf(s.cam, screen);
  return { x: Math.floor(s.corner.x), y: Math.floor(s.corner.y), w: w + 1, h: h + 1 };
}

/** A frame of `dt` seconds, the keys already told to you: you move, the room hears, the view goes with you and is put on the grid. `furthest` is the scale for driving. */
export function stepFrame(s: Stage, dt: number, screen: Screen, furthest: number): void {
  const { me, crowd, follow, cam } = s;
  me.step(dt);
  crowd?.step(dt, me.place);
  if (crowd?.room) me.tell(crowd.room, dt);
  driveZoom(s, dt, furthest);
  const { w, h } = sizeOf(cam, screen);
  const at = me.view({ w: w / 2, h: h / 2 });
  const mid = follow.track(at.x, at.y, dt, me.figure.moving || me.trap !== null, { w, h });
  if (mid) [cam.x, cam.y] = [mid.x, mid.y];
  const d = me.drawn;
  const grid = gridOf(s);
  s.corner.x = onGrid(d.x, cam.x - w / 2, grid);
  s.corner.y = onGrid(d.y, cam.y - h / 2, grid);
}

/** While you are up, the zoom steps out to `furthest` a step at a time; once you are down, back. */
function driveZoom(s: Stage, dt: number, furthest: number): void {
  const { drive, cam, me } = s;
  drive.wait -= dt;
  if (me.driving && drive.from === null) drive.from = cam.z;
  const want = me.driving ? Math.min(furthest, drive.from ?? cam.z) : drive.from;
  if (want === null || drive.wait > 0) return;
  if (cam.z === want) {
    if (!me.driving) drive.from = null;
    return;
  }
  cam.z += Math.sign(want - cam.z);
  drive.wait = ZOOM_EVERY;
}
