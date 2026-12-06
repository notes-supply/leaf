/**
 * Where the member is looking. The picture is always a whole number of screen pixels to each of
 * the yard's, so zooming goes in steps; the camera may travel as far as the forest that rings the
 * clearing, and a little further where the interface covers the edge of the screen.
 *
 * In their own yard the view goes with the member's figure (`figure/follow.ts`): dragging it, or
 * sending it to a place, lets go; walking by the keys, or asking for it back, takes hold again. At the
 * plan's steps, where the yard is read as a plan, it does not go with the figure.
 */

import { clamp, type Pt } from "@sequoia-leaf/kit/util.ts";
import { REGION } from "@sequoia-leaf/land";

import { DriveZoom } from "./figure/drive-zoom.ts";
import { Follow, onGrid } from "./figure/follow.ts";
import { drivingGround, seenOf, you, youAt } from "./figure/you.ts";
import { windowSize } from "./floor.ts";
import { Glide, GLIDE_MS } from "./glide.ts";
import type { Box } from "./ground-source.ts";
import { fromCountry } from "./origin.ts";
import { stage } from "./picture.ts";
import { resolution } from "./resolution.ts";
import { corner, sizeBuffers } from "./scene.ts";
import { eyeX, eyeY, S, toPage } from "./state.ts";
import { rungHooks, tellRung } from "./ui/rungs.ts";
import {
  countryFar,
  countryStep,
  drivingStep,
  FAR,
  farSteps,
  furthestNear,
  markSize,
  natural,
  type Rung,
  rungOf,
  tilePx,
  ZOOM,
  zoomFor,
} from "./zoom.ts";

/** The view going with the member's figure. */
const follow = new Follow();
/** The middle of what the interface left clear at the last frame (whole pixels from the view's corner), the view's size then, and the figure it went with. */
const edges: { at: Pt | null; w: number; h: number; z: number; figure: object | null } = {
  at: null,
  w: 0,
  h: 0,
  z: 0,
  figure: null,
};

/** How much of the screen the interface covers at each edge, in CSS pixels. */
export const inset = { top: 0, bottom: 0, left: 0, right: 0 };
/**
 * How far past the forest's edge lamplight can fall, in the yard's pixels. Zoomed out past the
 * forest there is nothing further out than this but dusk, which the page's own background is, so
 * the picture is never made wider.
 */
const SPILL = 96;

/** What the camera reads of the yard's picture and the ground it lies on: their sizes, and where the page puts the picture. */
type Picture = Pick<HTMLCanvasElement, "width" | "height"> & { readonly style: Pick<CSSStyleDeclaration, "transform"> };

let ground: Box | null = null;
/** Steps of zoom the member has asked for, over or under the size that suits the screen. */
let steps = 0;
let canvas: Picture | null = null;
/** Where the camera is easing to, if it has been sent somewhere. */
let goal: Pt | null = null;

const transform = { x: NaN, y: NaN, scale: NaN, before: "" };

const raster = { marks: 1, lower: false };

/**
 * In the country (a yard on its site), the nearest step the view may zoom out to: one whose view fits
 * half the floor's window each way (`furthestNear`), so the ground ahead is painted in time. Further
 * out it goes on to the plan's steps, which show the yard's own land. And the step last taken, to say
 * which way a step into the steps it skips was going.
 */
const country: { on: boolean; last: number; near: number | null } = { on: false, last: 0, near: null };

/** The ladder the camera stands on: the country's far rungs on a yard on its site, else the plan's steps a yard alone has. */
const rungs = (): readonly number[] => (country.on ? countryFar(...screenPx()) : FAR);

/**
 * The box the camera may travel: near, the ground (a yard alone's, or its site and the country round
 * it); at the country's far rungs, the whole country, so zooming out and moving the pointer is how
 * the map is travelled.
 */
function box(): Box | null {
  if (!ground) return null;
  if (!country.on || S.view.z >= 1) return ground;
  // With half a view of the sea round it, so the picture fills the screen and the country's edge can come to its middle.
  const at = fromCountry(0, 0);
  const [w, h] = [S.view.w / 2, S.view.h / 2];
  return { x: at.x - w, y: at.y - h, w: REGION * 16 + 2 * w, h: REGION * 16 + 2 * h };
}

/** Whether the view is a yard on its site's, whose ladder goes on out to the country. */
export const inCountry = (): boolean => country.on;

/** Which rung the view stands on, for the mark that says where you are; null for a yard alone. */
export const rungNow = (): Rung | null => (country.on ? rungOf(S.view.z * 16) : null);
/** The rung the bar was last told (`ui/rungs.ts`). */
const rungWas: { now: Rung | null } = { now: null };

/**
 * Goes to a rung in the country, about you (or the middle of the screen): the yard at the near step
 * left for the far rungs, the site at the plan's first, the town at half a pixel a tile, the country
 * at the furthest the screen goes to.
 */
export function zoomToRung(r: Rung): void {
  if (!country.on) return;
  const [cw, ch] = screenPx();
  const base = natural(cw, ch);
  const far = countryFar(cw, ch);
  // The site at the driving rung, the town at half a pixel a tile, the country at the furthest.
  const step =
    r === "yard" ? (country.near ?? base) : r === "site" ? 0 : r === "town" ? -far.indexOf(1 / 2) : 1 - far.length;
  const c = youAt();
  const about = c ? toPage(c.x, c.y) : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  glideBy(step - (base + steps + going.in), about, false);
}

/** The camera over a picture, which may travel over `g`: a yard alone's ground, or (`sited`) its site and the country round it. */
export function setCamera(c: Picture, g: Box, sited = false): void {
  transform.scale = NaN;
  canvas = c;
  ground = g;
  country.on = sited;
  if (resolution.zoom) refit(false);
}

/** A step of zoom as the camera may stand at it: in the country, within what the floor's window holds (`countryStep`). */
function stepFor(step: number, far: number, cw: number, ch: number, last = country.last): number {
  if (!country.on) return step;
  return countryStep(step, last, far, furthestNear(cw, ch, windowSize(stage.on?.p.most ?? 2048)));
}

// Keep the unrounded centre for successive zoom steps, including steps against the limit.
const remainder = { x: 0, y: 0 };
function bound(still = false): void {
  const room = box();
  if (!room) return;
  const k = S.view.dpr / S.view.z;
  const x0 = room.x - inset.left * k;
  const x1 = room.x + room.w + inset.right * k - S.view.w;
  const y0 = room.y - inset.top * k;
  const y1 = room.y + room.h + inset.bottom * k - S.view.h;
  S.cam.x = x1 < x0 ? (x0 + x1) / 2 : clamp(S.cam.x, x0, x1);
  S.cam.y = y1 < y0 ? (y0 + y1) / 2 : clamp(S.cam.y, y0, y1);
  remainder.x = remainder.y = 0;
  if (still && S.view.z >= 1) {
    remainder.x = S.cam.x - Math.round(S.cam.x);
    remainder.y = S.cam.y - Math.round(S.cam.y);
    S.cam.x -= remainder.x;
    S.cam.y -= remainder.y;
  }
  placePicture();
}

function placePicture(): void {
  const room = box();
  if (!canvas || !room) return;
  const k = S.view.dpr / S.view.z;
  // A step of the plan is drawn a screen pixel to each of the picture's, so the picture is that much smaller than the view.
  const z = Math.min(1, S.view.z);
  // The picture lies over the part of the view that can have anything in it: its corner on a whole pixel of the screen.
  const scale = resolution.scale;
  corner.x = clamp(
    room.x - SPILL - Math.floor(eyeX()),
    0,
    Math.max(0, Math.floor(S.view.w * z - canvas.width / scale)) / z,
  );
  corner.y = clamp(
    room.y - SPILL - Math.floor(eyeY()),
    0,
    Math.max(0, Math.floor(S.view.h * z - canvas.height / scale)) / z,
  );
  // Enlarged by the page, each of its pixels to a whole number of the screen's, on a screen of any pixel ratio.
  const x = (corner.x + (S.view.z >= 1 ? Math.floor(eyeX()) + resolution.offset(eyeX()) - eyeX() : 0)) / k;
  const y = (corner.y + (S.view.z >= 1 ? Math.floor(eyeY()) + resolution.offset(eyeY()) - eyeY() : 0)) / k;
  const css = 1 / (k * z * scale);
  // In the country, moving between two rungs (`glide.ts`).
  const before = glide.css(performance.now());
  if (transform.x === x && transform.y === y && transform.scale === css && transform.before === before) return;
  Object.assign(transform, { x, y, scale: css, before });
  canvas.style.transform = `${before}translate(${x}px, ${y}px) scale(${css})`;
}

/** How many tiles across and down the plots the yard owns reach, end to end. */
function owned(): { w: number; h: number } {
  const y = S.world;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = 0;
  let y1 = 0;
  for (const plot of y.land.plots) {
    if (!y.plots.includes(plot.plot)) continue;
    x0 = Math.min(x0, plot.x);
    y0 = Math.min(y0, plot.y);
    x1 = Math.max(x1, plot.x + plot.w);
    y1 = Math.max(y1, plot.y + plot.h);
  }
  return { w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** The window's size in device pixels. */
const screenPx = (): [number, number] => {
  const dpr = window.devicePixelRatio || 1;
  return [Math.max(1, Math.round(window.innerWidth * dpr)), Math.max(1, Math.round(window.innerHeight * dpr))];
};

/** Fits the picture to the window, keeping the middle of the view where it was. */
export function resize(): void {
  if (!canvas || !ground) return;
  const dpr = window.devicePixelRatio || 1;
  const cw = Math.max(1, Math.round(window.innerWidth * dpr));
  const ch = Math.max(1, Math.round(window.innerHeight * dpr));
  const mx = S.cam.x + S.view.w / 2;
  const my = S.cam.y + S.view.h / 2;
  const base = natural(cw, ch);
  // The plan's steps are there only for a yard the window does not show whole, clear of the interface.
  const yard = owned();
  const clear = ch - (inset.top + inset.bottom) * dpr;
  // In the country the ladder goes on past the plan to the town and the country, for any yard.
  const far = country.on ? countryFar(cw, ch).length : farSteps(yard.w, yard.h, cw, clear);
  const step = stepFor(zoomFor(base, steps, far, rungs()), far, cw, ch);
  steps = step - base;
  // The near step left for the far rungs, which the view comes back to (`holdView`).
  if (country.on && step < 1 && country.last >= 1) country.near = country.last;
  country.last = step;
  const z = tilePx(step, rungs()) / 16;
  S.view = { w: Math.ceil(cw / z), h: Math.ceil(ch / z), z, dpr };
  resolution.origin.x = resolution.origin.y = resolution.from.x = resolution.from.y = 0;
  raster.marks = Math.min(markSize(base, z), markSize(base, 1 / 4));
  fitPicture(box() ?? ground);
  S.cam.x = mx - S.view.w / 2;
  S.cam.y = my - S.view.h / 2;
  bound();
  if (rungNow() === rungWas.now) return;
  rungWas.now = rungNow();
  tellRung(rungWas.now);
}

function fitPicture(land: Box, carry = false): void {
  const z = S.view.z;
  const small = Math.min(1, z);
  const spare = z > 1 && (resolution.fine || carry) ? 1 : 0;
  const w = Math.ceil(Math.min(S.view.w + spare, land.w + SPILL * 2) * small);
  const h = Math.ceil(Math.min(S.view.h + spare, land.h + SPILL * 2) * small);
  resolution.fit(z, w * h);
  sizeBuffers(w, h, raster.marks, resolution.scale);
}

/** The paced callback changes resolution and draws the new buffer together. */
export function lowerResolution(): void {
  raster.lower = true;
}

export function restPicture(resting: boolean): void {
  if (resting === resolution.resting && !raster.lower) return;
  resolution.resting = resting;
  refit(raster.lower && !resting);
  raster.lower = false;
}

function refit(lower: boolean): void {
  const x = eyeX();
  const y = eyeY();
  if (lower) resolution.lower();
  if (!canvas || !ground || S.view.z <= 1) return;
  const old = resolution.scale;
  fitPicture(ground, !Number.isInteger(x) || !Number.isInteger(y));
  if (old === resolution.scale) return;
  resolution.origin.x = x;
  resolution.origin.y = y;
  resolution.from.x = S.cam.x;
  resolution.from.y = S.cam.y;
  placePicture();
}

/** Moves the view by so many CSS pixels. */
export function pan(dx: number, dy: number): void {
  const k = S.view.dpr / S.view.z;
  S.cam.x -= dx * k;
  S.cam.y -= dy * k;
  goal = null;
  follow.letGo();
  bound();
}

/** Zooms a step in or out, keeping the point of the page under the pointer where it is (going with the figure, nothing in hand, the figure). */
export function zoom(by: number, pageX: number, pageY: number): boolean {
  // Going with the member's figure and nothing in hand, it zooms about the figure instead, in this one
  // step: the view goes on with the figure from where that leaves it, and nothing moves at the next
  // frame. With a tool in hand it zooms about the pointer, as it always has, and lets go of the figure,
  // as a drag does, so that what is aimed stays under the pointer.
  const c = following() && S.tool === null ? youAt() : null;
  if (!c) follow.letGo();
  const about = c ? toPage(c.x, c.y) : { x: pageX, y: pageY };
  return country.on ? glideBy(by, about, c !== null) : zoomAbout(by, about, c !== null);
}

/** Steps `by` at once about a point of the screen (CSS pixels), which stays where it is; `withYou`, the view goes on with the figure from there. */
function zoomAbout(by: number, about: Pt, withYou: boolean): boolean {
  const before = S.view.z;
  const k0 = S.view.dpr / before;
  // From the camera as it is drawn, as the pointer and `toPage` read it: after a change of scale it may differ from `S.cam`.
  const wx = eyeX() + remainder.x + about.x * k0;
  const wy = eyeY() + remainder.y + about.y * k0;
  steps += by;
  resize();
  const k1 = S.view.dpr / S.view.z;
  S.cam.x = wx - about.x * k1;
  S.cam.y = wy - about.y * k1;
  goal = null;
  bound(true);
  if (withYou) follow.rebase(middleAt());
  return S.view.z !== before;
}

/** The move between rungs in the country (`glide.ts`), and the rungs a zoom in has still to take once it ends, about where. */
const glide = new Glide();
const going: { in: number; about: Pt; withYou: boolean } = { in: 0, about: { x: 0, y: 0 }, withYou: false };

/**
 * Steps `by` rungs in the country, moving there (`glide.ts`): out, the rung gone to is drawn at once,
 * shown as large as the one left and eased to its own size; in, the rung left is eased up to the size
 * of the one gone to, which is drawn once the move ends (`glideFrame`). Says whether the zoom changed.
 */
function glideBy(by: number, about: Pt, withYou: boolean, ms = GLIDE_MS): boolean {
  const now = performance.now();
  const shown = glide.size(now);
  const [cw, ch] = screenPx();
  const base = natural(cw, ch);
  const ladder = countryFar(cw, ch);
  const far = ladder.length;
  const was = base + steps + going.in;
  const to = stepFor(zoomFor(base, was - base + by, far, ladder), far, cw, ch, was);
  if (to === was) return false;
  const from = base + steps;
  Object.assign(going, { about, withYou, in: Math.max(0, to - from) });
  if (to < from) {
    zoomAbout(to - from, about, withYou);
    glide.start(now, (shown * tilePx(from, ladder)) / tilePx(to, ladder), 1, about, ms);
  } else glide.start(now, shown, tilePx(to, ladder) / tilePx(from, ladder), about, ms);
  placePicture();
  return true;
}

/** The step of the country's ladder a trap is driven on: its first far rung (`drivingPx`), which the movement's `drivingStep` names. */
export const DRIVING_STEP = 0;

/**
 * In the country, eases the view to a step of the ladder (`DRIVING_STEP`, or "near": the near step
 * left for the far rungs) about a point of the screen, the mover, in CSS pixels, over `ms`: as the
 * movement's `drivingStep` asks, out to the driving rung on a road between towns and back in after.
 */
export function easeTo(step: number | "near", about: Pt, ms: number): void {
  if (!country.on) return;
  const base = natural(...screenPx());
  const to = step === "near" ? (country.near ?? base) : step;
  glideBy(to - (base + steps + going.in), about, false, ms);
}

/** Each frame in the country: the move between rungs goes on, and a zoom in steps once it has ended. */
function glideFrame(): void {
  if (!country.on) return;
  const now = performance.now();
  if (going.in !== 0 && !glide.moving(now)) {
    const by = going.in;
    going.in = 0;
    glide.stop();
    const c = going.withYou ? youAt() : null;
    zoomAbout(by, c ? toPage(c.x, c.y) : going.about, c !== null);
  }
  placePicture();
}

/** How far the middle of what the interface leaves clear is from the view's corner, in the yard's pixels. */
function middle(): Pt {
  const k = S.view.dpr / S.view.z;
  return {
    x: S.view.w / 2 + ((inset.left - inset.right) * k) / 2,
    y: S.view.h / 2 + ((inset.top - inset.bottom) * k) / 2,
  };
}

/** Puts a point of the yard in the middle of what the interface leaves clear; eased unless `snap`. The view lets go of the member's figure. */
export function look(x: number, y: number, snap = false): void {
  const m = middle();
  const to = { x: x - m.x, y: y - m.y };
  follow.letGo();
  if (snap) {
    S.cam.x = to.x;
    S.cam.y = to.y;
    goal = null;
    bound(true);
  } else goal = to;
}

/** Whether a point of the yard is on screen and clear of the interface, with `pad` of its pixels to spare. */
export function inView(x: number, y: number, pad = 24): boolean {
  const k = S.view.dpr / S.view.z;
  return (
    x > S.cam.x + inset.left * k + pad &&
    x < S.cam.x + S.view.w - inset.right * k - pad &&
    y > S.cam.y + inset.top * k + pad * 2 &&
    y < S.cam.y + S.view.h - inset.bottom * k - pad
  );
}

/**
 * Each frame, once the member's figure has moved: the view goes with it while it has hold of it, a
 * whole number of physical pixels from it. At the plan's steps it lets go, once it has put the
 * figure in view: a page opened at the plan's steps opens on the figure.
 */
export function track(dt: number): void {
  // In the country, the move between rungs goes on, and a zoom in steps once it has ended (`glide.ts`).
  glideFrame();
  const figure = you();
  if (!figure) return;
  // Another figure is taken hold of afresh, never as a move of the one before.
  if (figure !== edges.figure) {
    follow.forget();
    edges.figure = figure;
  }
  // The step the view is driven at first: everything below is worked out at the one scale of this frame.
  driveZoom(dt);
  // The interface's edges moved the middle of what it leaves clear: the yard stays where it is on the
  // screen, so nothing moves under a finger between two taps.
  const m = middle();
  const r = { x: Math.round(m.x), y: Math.round(m.y) };
  const was = edges.at;
  if (was && edges.w === S.view.w && edges.h === S.view.h && edges.z === S.view.z)
    follow.shift(r.x - was.x, r.y - was.y);
  Object.assign(edges, { at: r, w: S.view.w, h: S.view.h, z: S.view.z });
  const k = S.view.dpr / S.view.z;
  const clear = { w: S.view.w - (inset.left + inset.right) * k, h: S.view.h - (inset.top + inset.bottom) * k };
  const c = seenOf({ w: clear.w / 2, h: clear.h / 2 });
  if (!c) return;
  const mid = follow.track(c.x, c.y, dt, c.moving, clear);
  if (S.view.z < 1) follow.letGo();
  if (!mid) return;
  const grid = resolution.grid(S.view.z);
  // The new model is drawn through one rounding (`onGrid`); a yard alone on today's walk as it always was.
  const origin = c.fresh
    ? { x: onGrid(c.drawn.x, mid.x - r.x, grid), y: onGrid(c.drawn.y, mid.y - r.y, grid) }
    : follow.origin(c.x, c.y, mid, r, grid, c.steered);
  S.cam.x = origin.x;
  S.cam.y = origin.y;
  goal = null;
  bound();
}

/** While you drive, the step for the trap's ground (`DriveZoom`), and back to the step you stood at once you are down: a step at a time, about you. */
const drive = new DriveZoom();
function driveZoom(dt: number): void {
  const on = drivingGround();
  if (on === null && !drive.on) return;
  const dpr = window.devicePixelRatio || 1;
  const screen = { w: Math.round(window.innerWidth * dpr), h: Math.round(window.innerHeight * dpr), dpr };
  const base = natural(screen.w, screen.h);
  const win = windowSize(stage.on?.p.most ?? 2048);
  // The step the view is going to: in the country a zoom in is taken once its move ends (`glideBy`).
  const at = base + steps + going.in;
  const to = drive.next(dt, on, at, {
    least: 1 - FAR.length,
    most: base + ZOOM.in,
    of: (g) => drivingStep(g, screen, win),
  });
  if (to === at) return;
  zoom(Math.sign(to - at), window.innerWidth / 2, window.innerHeight / 2);
  drive.stood(base + steps + going.in);
}

/**
 * The view takes hold of the member's figure again from where it is: walking by the keys does, and
 * with `home` (Space) it closes on the figure all the way. At the plan's steps, `home` only puts the
 * figure in the middle of the view.
 */
export function holdView(home: boolean): void {
  const c = youAt(false);
  if (!c || (follow.following && !home)) return;
  if (S.view.z < 1 && home && country.on && country.near !== null) {
    // Far out in the country: one press back to you, at the near step you left for the far rungs.
    going.in = 0;
    glide.stop();
    steps = country.near - natural(...screenPx());
    resize();
    look(c.x, c.y, true);
    follow.home(middleAt());
    return;
  }
  if (S.view.z < 1) {
    if (home) look(c.x, c.y, true);
    return;
  }
  if (home) follow.home(middleAt());
  else follow.hold(middleAt());
}

/** The point of the yard in the middle of what the interface leaves clear. */
function middleAt(): Pt {
  const m = middle();
  return { x: S.cam.x + Math.round(m.x), y: S.cam.y + Math.round(m.y) };
}

/** Whether the view goes with the member's figure now. */
export const following = (): boolean => you() !== null && follow.following && S.view.z >= 1;

/** Each frame: ease towards wherever the camera was sent. */
export function ease(dt: number): void {
  if (!goal) return;
  const k = Math.min(1, dt * 7);
  S.cam.x += (goal.x - S.cam.x) * k;
  S.cam.y += (goal.y - S.cam.y) * k;
  if (Math.abs(goal.x - S.cam.x) + Math.abs(goal.y - S.cam.y) < 0.6) goal = null;
  bound();
}

/** How the zoom stands, for keeping between visits. */
export const zoomSteps = (): number => steps;
export function setZoom(n: number): void {
  steps = Math.round(n);
}

// The bar that says where the view is on the ladder presses through the camera.
Object.assign(rungHooks, { to: zoomToRung, back: () => holdView(true), now: rungNow });
