/**
 * The country's review page's frame, without its drawing: you move, the room hears you, and the view
 * goes with you through one rounding. The page steps it every frame (`country.ts`), and the movement
 * lab steps the same code with frames of its own (`lab-country.ts`), in the page or in Bun, so what the
 * lab measures is what the page does.
 *
 * The view's corner is put on the screen's grid once a frame (`onGrid`, from where you are drawn), and
 * the page draws everything that moves at `round(place × grid) / grid` from it: `grid` is the page's
 * pixels to an art pixel, the screen's own where the painter can enlarge (WebGL), else the art's.
 * While you are up in the trap the view is driven at its ground's step (`DriveZoom`, `drivingStep`), and
 * goes back to the zoom it was at once you are down.
 */
import type { Abroad } from "../src/figure/abroad.ts";
import type { Crowd } from "../src/figure/crowd.ts";
import { DriveZoom } from "../src/figure/drive-zoom.ts";
import { type Follow, onGrid } from "../src/figure/follow.ts";
import type { Box } from "../src/ground-source.ts";
import { countryFar, countryStep, drivingStep, furthestNear, natural, tilePx } from "../src/zoom.ts";

/** The camera: its middle in the page's pixels, and screen pixels to an art pixel. */
export interface Cam {
  x: number;
  y: number;
  z: number;
}

/** The screen, in its own pixels, and so many of them to a CSS pixel. */
export interface Screen {
  readonly w: number;
  readonly h: number;
  readonly dpr: number;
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
  /** The zoom while you drive, and the floor's window it may not outgrow. */
  readonly drive: DriveZoom;
  readonly win: { readonly w: number; readonly h: number };
  /**
   * The step of the zoom's ladder the view stands at (`cam.z` is its scale), and the step a road is
   * driven at: null on the review page, which draws no far step; the lab may stand at the driving rung.
   */
  step: number;
  readonly road: number | null;
}

/** A stage at the start: the view's corner where the camera puts it, no driving. */
export function stageOf(
  me: Abroad,
  crowd: Crowd | null,
  follow: Follow,
  cam: Cam,
  fine: boolean,
  win: { readonly w: number; readonly h: number },
  road: number | null = null,
): Stage {
  const corner = { x: cam.x, y: cam.y };
  return { me, crowd, follow, cam, fine, corner, drive: new DriveZoom(), win, step: cam.z, road };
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

/** A frame of `dt` seconds, the keys already told to you: you move, the room hears, the zoom is driven, the view goes with you and is put on the grid. */
export function stepFrame(s: Stage, dt: number, screen: Screen): void {
  const { me, crowd, follow, cam } = s;
  me.step(dt);
  crowd?.step(dt, me.place);
  if (crowd?.room) me.tell(crowd.room, dt);
  driveZoom(s, dt, screen);
  const { w, h } = sizeOf(cam, screen);
  const at = me.view({ w: w / 2, h: h / 2 });
  const mid = follow.track(
    at.x,
    at.y,
    dt,
    me.figure.moving || me.trap !== null,
    { w, h },
    me.ground === null ? undefined : me.drawn,
  );
  if (mid) [cam.x, cam.y] = [mid.x, mid.y];
  const d = me.drawn;
  const grid = gridOf(s);
  s.corner.x = onGrid(d.x, cam.x - w / 2, grid);
  s.corner.y = onGrid(d.y, cam.y - h / 2, grid);
}

/**
 * While you are up, the zoom for the trap's ground, a step at a time; once you are down, back
 * (`DriveZoom`). Near steps the floor's window cannot hold are passed over, as the page's camera does
 * (`countryStep`); with a road step (the lab), out to the driving rung, a tile `drivingPx` screen pixels.
 */
function driveZoom(s: Stage, dt: number, screen: Screen): void {
  const ground = s.me.ground;
  if (ground === null && !s.drive.on) return;
  const nearest = furthestNear(screen.w, screen.h, s.win);
  const rungs = countryFar(screen.w, screen.h);
  const to = s.drive.next(dt, ground, s.step, {
    least: s.road === null ? nearest : 1 - rungs.length,
    most: natural(screen.w, screen.h),
    of: (g) => drivingStep(g, screen, s.win, s.road),
  });
  s.step = countryStep(to, s.step, s.road === null ? 0 : rungs.length, nearest);
  s.cam.z = tilePx(s.step, rungs) / 16;
  s.drive.stood(s.step);
}
