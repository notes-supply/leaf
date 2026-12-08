/**
 * Where the member is looking. The picture is always a whole number of screen pixels to each of
 * the yard's, so zooming goes in steps; the camera may travel as far as the forest that rings the
 * clearing, and a little further where the interface covers the edge of the screen.
 *
 * In their own yard the view goes with the member's figure (`figure/follow.ts`): dragging it, or
 * sending it to a place, lets go; walking by the keys, or asking for it back, takes hold again. At the
 * far steps, where the yard is read as a plan or the country as a map, it does not go with a figure on
 * foot; it goes with the trap you drive, its corner on the screen's grid there as near (`onGrid`).
 */

import { report } from "@sequoia-leaf/kit/report.ts";
import { clamp, type Pt } from "@sequoia-leaf/kit/util.ts";
import { REGION } from "@sequoia-leaf/land";

import { countryside } from "./countryside.ts";
import { DriveZoom } from "./figure/drive-zoom.ts";
import { Follow, onGrid } from "./figure/follow.ts";
import { byNewWalk, drivingGround, seenOf, you, youAt } from "./figure/you.ts";
import { backIn, BackInWait } from "./floor-help.ts";
import { floorLacking, openWindow, windowSize } from "./floor.ts";
import { Glide, GLIDE_MS } from "./glide.ts";
import type { Box } from "./ground-source.ts";
import { fromCountry, onMove } from "./origin.ts";
import { stage } from "./picture.ts";
import { resolution } from "./resolution.ts";
import { corner, sizeBuffers } from "./scene.ts";
import { eyeX, eyeY, S, toPage, toYard } from "./state.ts";
import { tellRung } from "./ui/rungs.ts";
import { drawUnder, hideUnder, rungWaits } from "./under.ts";
import { driveSetOff, stretchBegan, viewGround } from "./view-ground.ts";
import {
  countryFar,
  countryStep,
  drivenRoad,
  drivingStep,
  FAR,
  farSteps,
  furthestNear,
  markSize,
  natural,
  ownedSpan,
  type Rung,
  rungOf,
  tilePx,
  ZOOM,
  zoomFor,
} from "./zoom.ts";

/** The view going with the member's figure. */
const follow = new Follow();
/** The middle of what the interface left clear at the last frame (whole pixels from the view's corner), the view's size then, the figure it went with, and where that was drawn. */
const edges: { at: Pt | null; w: number; h: number; z: number; figure: object | null; drawn: Pt | null } = {
  at: null,
  w: 0,
  h: 0,
  z: 0,
  figure: null,
  drawn: null,
};
/** Whether this frame the trap's move came back in from a far rung: shown as waited on, the view goes after you from the next (`track`). */
const cameIn = { now: false };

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
/**
 * The steps the member kept (`setZoom`) where a yard waiting for its country could not stand at them
 * (it has the near steps alone): what is kept again in their place (`zoomSteps`), and gone to once the
 * country is in (`toKept`). None once the member zooms.
 */
const kept: { steps: number | null } = { steps: null };
let canvas: Picture | null = null;
/** Where the camera is easing to, if it has been sent somewhere. */
let goal: Pt | null = null;

const transform = { x: NaN, y: NaN, scale: NaN, before: "" };
/** The zoom's move as the picture last had it (`placePicture`): how much larger it was shown, and about which point of the screen. */
const placedMove: { k: number; about: Pt } = { k: 1, about: { x: 0, y: 0 } };

const raster = { marks: 1, lower: false };

/**
 * In the country (a yard on its site), the nearest step the view may zoom out to: one whose view fits
 * half the floor's window each way (`furthestNear`), so the ground ahead is painted in time. Further
 * out it goes on to the plan's steps, which show the yard's own land. And the step last taken, to say
 * which way a step into the steps it skips was going.
 */
const country: { on: boolean; last: number; near: number | null; waiting: boolean } = {
  on: false,
  last: 0,
  near: null,
  waiting: false,
};

/** The ladder the camera stands on: the country's far rungs on a yard on its site, else the plan's steps a yard alone has. */
const rungs = (): readonly number[] => (country.on ? countryFar(...screenPx()) : FAR);

/**
 * The box the camera may travel: a yard alone's ground; in the country, the whole country (and far out
 * the sea round it), worked out from where the running yard's corner lies each time it is asked, so
 * nothing kept goes stale as the page's places move (`origin.ts`).
 */
function box(): Box | null {
  if (!ground) return null;
  if (!country.on) return ground;
  const at = fromCountry(0, 0);
  // Far out, with half a view of the sea round it, so the picture fills the screen and the country's edge can come to its middle.
  const [w, h] = S.view.z >= 1 ? [0, 0] : [S.view.w / 2, S.view.h / 2];
  return { x: at.x - w, y: at.y - h, w: REGION * 16 + 2 * w, h: REGION * 16 + 2 * h };
}

/** Whether the view is a yard on its site's, whose ladder goes on out to the country. */
export const inCountry = (): boolean => country.on;
/** Which rung the view stands on, for the mark that says where you are; null for a yard alone. */
export const rungNow = (): Rung | null => (country.on ? rungOf(S.view.z * 16) : null);
/** The rung the bar was last told (`ui/rungs.ts`). */
const rungWas: { now: Rung | null } = { now: null };

/** In the country, goes to a step (`ladder.ts`; `"near"`, the near step left for the far rungs) about a point (CSS pixels; else you), in `ms`. */
export function stepTo(step: number | "near", about: Pt | null, ms = GLIDE_MS): void {
  if (!country.on) return;
  const base = natural(...screenPx());
  const to = step === "near" ? (country.near ?? base) : step;
  const c = youAt();
  const at = about ?? (c ? toPage(c.x, c.y) : { x: window.innerWidth / 2, y: window.innerHeight / 2 });
  glideBy(to - (base + steps + going.in), at, false, ms);
}

/** The camera over a picture, which may travel over `g`: a yard alone's ground; or (`sited`) the whole country round its site, worked out as it is asked (`box`), `g` not kept. */
export function setCamera(c: Picture, g: Box, sited = false, waiting = false): void {
  transform.scale = NaN;
  // A picture of its own: no move between rungs goes on into it.
  glide.stop();
  going.in = 0;
  canvas = c;
  ground = g;
  country.on = sited;
  country.waiting = waiting;
  moving.stop ??= onMove(moved);
  if (resolution.zoom) refit(false);
}

/** How the camera stops following the page's places as they move (`origin.ts`): following once it has a picture. */
const moving: { stop: (() => void) | null } = { stop: null };

/**
 * The page's places moved by (`dx`, `dy`): another yard runs (a home taken where you stand). The view
 * stays over the same place of the country and goes on with you as it was, nothing moving on the screen:
 * the picture is placed again in the frame you are drawn in after the move, not before.
 */
function moved(dx: number, dy: number): void {
  S.cam.x += dx;
  S.cam.y += dy;
  const shift = (p: Pt): Pt => ({ x: p.x + dx, y: p.y + dy });
  if (goal) goal = shift(goal);
  if (edges.drawn) edges.drawn = shift(edges.drawn);
  if (ground) ground = { ...ground, ...shift(ground) };
  follow.moved(dx, dy);
  // The picture is placed at the next frame, once you have moved too (`Out.moved` hears this after the camera does):
  // placed now, a glide that goes with you would aim at where you were on the page.
}

/** A step of zoom as the camera may stand at it: in the country (and a yard waiting for it), within what the floor's window holds (`countryStep`). */
function stepFor(step: number, far: number, cw: number, ch: number, last = country.last): number {
  // A yard waiting for its country has the country's near steps (no far ones yet), so coming out keeps its step.
  if (!country.on && !country.waiting) return step;
  return countryStep(step, last, far, furthestNear(cw, ch, windowNow()));
}

/**
 * The floor's window in the country (`openWindow`): its painter's for ground that goes on every way,
 * whatever ground the floor paints now (a yard alone's, after its country could not be had, is its
 * whole ground, which may be larger), so a yard comes out only at a step the country stands at.
 */
const windowNow = (): { w: number; h: number } => (stage.on ? openWindow(stage.on.p) : windowSize(2048));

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
  // In the country, moving between two rungs (`glide.ts`): about you as you go, while the view goes with
  // you, so you stay where you are drawn through the move and land where the step puts you.
  const now = performance.now();
  // Between the near steps and the rungs, about where you were as it began: what you do since shows shrunk with the near view.
  const c = going.withYou && glide.moving(now) && glide.under(now) === 0 ? youAt() : null;
  if (c) glide.aim(toPage(c.x, c.y));
  const before = glide.css(now);
  Object.assign(placedMove, { k: glide.size(now), about: glide.about });
  const under = glide.under(now);
  if (under > 0) drawUnder(under, glide.about);
  else hideUnder();
  if (transform.x === x && transform.y === y && transform.scale === css && transform.before === before) return;
  Object.assign(transform, { x, y, scale: css, before });
  canvas.style.transform = `${before}translate(${x}px, ${y}px) scale(${css})`;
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
  const yard = ownedSpan(S.world);
  const clear = ch - (inset.top + inset.bottom) * dpr;
  // In the country the ladder goes on past the plan to the town and the country, for any yard.
  // While a yard on its site waits for its country (`waiting`), the near steps alone: the two ladders share them, so coming out changes no scale.
  const far = country.on ? countryFar(cw, ch).length : country.waiting ? 0 : farSteps(yard.w, yard.h, cw, clear);
  const step = stepFor(zoomFor(base, steps, far, rungs()), far, cw, ch);
  // Held to a near step only while the country comes: the step the member kept is theirs still.
  if (country.waiting && step !== base + steps) kept.steps ??= steps;
  steps = step - base;
  // The near step left for the far rungs, which the view comes back to (`holdView`).
  if (country.on && step < 1 && country.last >= 1) country.near = country.last;
  country.last = step;
  const z = tilePx(step, rungs()) / 16;
  S.view = { w: Math.ceil(cw / z), h: Math.ceil(ch / z), z, dpr };
  resolution.origin.x = resolution.origin.y = resolution.from.x = resolution.from.y = 0;
  raster.marks = Math.min(markSize(base, z), markSize(base, 1 / 4));
  fitPicture();
  S.cam.x = mx - S.view.w / 2;
  S.cam.y = my - S.view.h / 2;
  bound();
  if (rungNow() === rungWas.now) return;
  rungWas.now = rungNow();
  tellRung(rungWas.now);
}

/**
 * Sizes the picture to the view, and no larger than the box the camera may travel (`box`) and the
 * light that spills past it: a yard alone's ground, or in the country the whole country. Every fit
 * reads that one box, so none can fit the picture to a yard's own box out in the country.
 */
function fitPicture(carry = false): void {
  const land = box();
  if (land === null) return;
  const z = S.view.z;
  const small = Math.min(1, z);
  const spare = z > 1 && (resolution.fine || carry) ? 1 : 0;
  const w = Math.ceil(Math.min(S.view.w + spare, land.w + SPILL * 2) * small);
  const h = Math.ceil(Math.min(S.view.h + spare, land.h + SPILL * 2) * small);
  resolution.fit(z, w * h);
  sizeBuffers(w, h, raster.marks, resolution.scale);
}

/** Fits the picture again: for a review that lifted the pixel cap (`works.pixelCap`). */
export const fitAgain = (): void => refit(false);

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
  fitPicture(!Number.isInteger(x) || !Number.isInteger(y));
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
  const changed = country.on ? glideBy(by, about, c !== null) : zoomAbout(by, about, c !== null);
  // The member zoomed: the step they stand at is theirs, kept as it is (one they asked for and could not have is not).
  kept.steps = null;
  return changed;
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
  if (withYou) follow.rebase(middleAt(), byNewWalk());
  return S.view.z !== before;
}

/** The move between rungs in the country (`glide.ts`), and the rungs still to take once it ends (a zoom in's, or a move out to the driving rung's), about where. */
const glide = new Glide();
const going: { in: number; about: Pt; withYou: boolean } = { in: 0, about: { x: 0, y: 0 }, withYou: false };

/** Steps `by` rungs in the country, moving there over `ms` (`glide.ts`; a zoom in, or a move out from the near steps to the rungs, is taken as its move ends, `glideFrame`). Says whether it changed. */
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
  const [fromPx, toPx] = [tilePx(from, ladder), tilePx(to, ladder)];
  // Between the near steps and the rungs, the near view through the move over the rung drawn under it, never larger than its own pixels.
  const crossing = fromPx >= 16 !== toPx >= 16;
  Object.assign(going, { about, withYou, in: crossing ? Math.min(0, to - from) : Math.max(0, to - from) });
  if (crossing && to < from) glide.start(now, shown, toPx / fromPx, about, ms, toPx);
  else if (crossing) {
    // About the point given (you, where you were drawn, while the view goes with you: the view waited on is
    // the view shown, `driveAbout`), which the move goes about each frame after (`placePicture`).
    zoomAbout(to - from, about, withYou);
    glide.start(now, fromPx / toPx, 1, about, ms, fromPx);
  } else if (to < from) {
    zoomAbout(to - from, about, withYou);
    glide.start(now, (shown * tilePx(from, ladder)) / tilePx(to, ladder), 1, about, ms);
  } else glide.start(now, shown, tilePx(to, ladder) / tilePx(from, ladder), about, ms);
  placePicture();
  return true;
}

/** Where a point of the page (CSS pixels, as the picture is drawn) is shown: moved with the picture by the zoom's move between rungs (`glide.ts`) as it was last placed. */
export function shownAt(p: Pt): Pt {
  // As the picture was last placed, not as the move would stand now: a held page shows its last frame.
  const { k, about: a } = placedMove;
  return { x: a.x + (p.x - a.x) * k, y: a.y + (p.y - a.y) * k };
}

/** Each frame in the country: the move between rungs goes on, and a zoom in steps once it has ended. */
function glideFrame(): void {
  if (!country.on) return;
  const now = performance.now();
  if (going.in !== 0 && !glide.moving(now)) {
    const by = going.in;
    going.in = 0;
    glide.stop();
    // About where you were drawn at the last frame, where the view still has you (as `driveZoom`).
    const c = going.withYou ? (edges.drawn ?? youAt()) : null;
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
  const figure = you();
  // With no figure of yours, nothing asks to come back in: any wait is given up.
  if (!figure) return held.frame(() => undefined);
  // Another figure is taken hold of afresh, never as a move of the one before.
  if (figure !== edges.figure) {
    follow.forget();
    edges.figure = figure;
    edges.drawn = null;
  }
  // A drive set off takes hold of you, before its zoom goes about you (`holdDrive`).
  if (driveSetOff(goesWith())) holdDrive();
  // The step the view is driven at first: everything below is worked out at the one scale of this frame.
  // A wait to come back in that the frame does not ask for (the trap gone back out, the drive over) is given up.
  held.frame(() => driveZoom(dt));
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
  edges.drawn = c.drawn;
  // The frame the trap's move came back in: the view is the one waited on, nothing closed in it.
  if (cameIn.now) return void (cameIn.now = false);
  // A trap driven is kept within the middle third of the clear part, whatever a step of zoom leaves.
  const mid = follow.track(c.x, c.y, dt, c.moving, clear, drivingGround() === null ? undefined : c.drawn);
  if (!goesWith()) follow.letGo();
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

/**
 * The camera of a yard drawn on its site goes over to the country's ladder as you come out into it
 * (`come-out.ts`): the view at a near step (all a waiting yard has), the same scale and the same place
 * on the new ladder, and the rung bar told where it stands.
 */
export function intoCountry(c: Picture): void {
  setCamera(c, ground ?? { x: 0, y: 0, w: 0, h: 0 }, true);
  resize();
}

/**
 * Whether the view stands at a step the country's ladder stands at as it is (a near step whose view
 * the floor's window holds, `countryStep`): the only steps a yard drawn on its site comes out at, so
 * the view keeps its scale (a yard alone, as where the country could not be had, has nearer ones).
 */
export function countryKeeps(): boolean {
  const [cw, ch] = screenPx();
  const step = natural(cw, ch) + steps;
  return step >= 1 && countryStep(step, step, 0, furthestNear(cw, ch, windowNow())) === step;
}

/** Out in the country: the view eases to the step the member kept that the yard waiting for it could not stand at, where the country's ladder stands at it. */
export function toKept(): void {
  const k = kept.steps;
  kept.steps = null;
  if (k === null || !country.on) return;
  const [cw, ch] = screenPx();
  const base = natural(cw, ch);
  const far = countryFar(cw, ch);
  const to = zoomFor(base, k, far.length, far);
  if (stepFor(to, far.length, cw, ch, to) === to) stepTo(to, null);
}

/**
 * Your figure is another where you stand (out of the yard's own into the country's, as the country
 * comes, `come-out.ts`): the view keeps hold of you as it had it, nothing moving on the screen,
 * rather than taking the new figure afresh.
 */
export function sameHold(): void {
  edges.figure = you();
}

/** Milliseconds the view eases over out to the driving rung and back in from it, as the pace eases from one ground's to another's. */
const DRIVE_MS = 1000;
/** The view's wait at a far rung for the near floor it comes back in to (`BackInWait`, `floor-help.ts`). */
const held = new BackInWait((text) => report("error", text));

/**
 * At a far rung, the near view the step `step` shows coming back in (`stepView`): the trap's move's while one
 * is asked (`driven`), else about you; the floor paints it ahead there (`backIn`). Null near in, or with no step.
 */
function backInView(step: number | null, driven: boolean): Box | null {
  if (!country.on || S.view.z >= 1 || step === null) return null;
  return stepView(step, driven);
}

/**
 * The view a near step `step` would show: about you where you are drawn on the screen now (the middle of
 * the view with no figure of yours), kept there; for the trap's move (`driven`, `driveAbout`), about the
 * point it goes about, kept where it is: back in from a far rung, the view the first near frame shows,
 * the view going after you only from the next (`cameIn`). Null for a far step.
 */
function stepView(step: number, driven: boolean): Box | null {
  const [cw, ch] = screenPx();
  const z = tilePx(step, rungs()) / 16;
  if (z < 1) return null;
  const c = (driven ? driveAbout().at : youAt()) ?? { x: S.cam.x + S.view.w / 2, y: S.cam.y + S.view.h / 2 };
  // Where it is on the screen now, in its pixels: the near view keeps it there.
  const [sx, sy] = [(c.x - S.cam.x) * S.view.z, (c.y - S.cam.y) * S.view.z];
  const [w, h] = [Math.ceil(cw / z), Math.ceil(ch / z)];
  return { x: Math.round(c.x - sx / z), y: Math.round(c.y - sy / z), w, h };
}

/** The near view the way back in asks to come to now (`BackInWait.step`): what the floor paints ahead at a far rung; null while none is asked. For a review page, and a test. */
export const backInAsked = (): Box | null => backInView(held.step, true);

/**
 * Whether the view, going from the step `at` back in to `step` from a far rung, waits a frame for the near floor
 * lacking there. One box: waited on, painted ahead and shown, about the point the move goes about (`driveAbout`).
 * Going out to the step a road is driven at (and no other), it waits for the rung's first picture there (`under.ts`, `rungWaits`).
 */
function waitsForFloor(at: number, step: number): boolean {
  if (step <= at) return step < at && step === drivenRoad.step && rungWaits();
  backIn.view = backInView(step, true);
  return held.waits(backIn.view, backIn.view === null ? null : floorLacking(backIn.view), countryside(), step);
}

/**
 * The point the trap's zoom goes about (`driveTo`): while the view holds you, whatever is in hand, where you were
 * drawn at the last frame (the view goes after you as at any frame); else the middle of the screen.
 */
function driveAbout(): { at: Pt; withYou: boolean } {
  const c = following() ? (edges.drawn ?? youAt()) : null;
  return { at: c ?? toYard(window.innerWidth / 2, window.innerHeight / 2), withYou: c !== null };
}

/** The step a road between towns is driven at now (`zoom.ts`). */
export { drivenRoad };

/**
 * While you drive, the step for the trap's ground (`DriveZoom`), and back to the step you stood at once
 * you are down, about you: between near steps a step at a time; out to the driving rung on a road
 * between towns from wherever the view stands, and back in from it, in one move of a second (`glideBy`).
 */
const drive = new DriveZoom();
function driveZoom(dt: number): void {
  const on = drivingGround();
  const [w, h] = screenPx();
  const base = natural(w, h);
  // The step the view is going to: in the country a zoom in is taken once its move ends (`glideBy`).
  const at = base + steps + going.in;
  // At the driving rung (or going out to it) a road is held more strongly; near in, steering is as it was.
  drivenRoad.atRung = drivenRoad.step !== null && at === drivenRoad.step;
  if (on === null && !drive.on) return;
  const screen = { w, h, dpr: window.devicePixelRatio || 1 };
  // A trap driving itself far holds the driving rung through the towns on its way (`view-ground.ts`); its last stretch begun, the member's zoom from before goes.
  const viewed = viewGround(on);
  if (stretchBegan()) drive.forget();
  const to = drive.next(dt, viewed, at, {
    least: 1 - rungs().length,
    most: base + ZOOM.in,
    of: (g) => drivingStep(g, screen, windowNow(), drivenRoad.step),
  });
  if (to !== at) driveTo(at, to, w, h);
}

/** The view driven from the step `at` towards `to` (the screen `w` by `h` pixels), as `driveZoom` decided. */
function driveTo(at: number, to: number, w: number, h: number): void {
  // This is the trap's zoom, not the player's: about you while the view holds you (`driveAbout`).
  const { at: c, withYou } = driveAbout();
  const about = toPage(c.x, c.y);
  // Out to a far step or back in from one, the whole way in one move; between near steps, a step.
  const toward = drive.goal ?? to;
  const step = stepFor(toward, rungs().length, w, h, at);
  const far = country.on && Math.min(at, step) < 1;
  // Back in from a far rung: not before the near floor there is painted, the far picture shown meanwhile.
  if (far && waitsForFloor(at, step)) {
    drive.notYet(at);
    return;
  }
  if (!country.on) zoomAbout(Math.sign(to - at), about, withYou);
  else if (glideBy(far ? toward - at : Math.sign(to - at), about, withYou, far ? DRIVE_MS : GLIDE_MS))
    // Back in from a far rung, shown as waited on: the view goes after you from the next frame.
    cameIn.now = far && step > at && withYou;
  drive.stood(natural(w, h) + steps + going.in);
}

/**
 * The view takes hold of the member's figure again from where it is: walking by the keys does, and
 * with `home` (Space) it closes on the figure all the way. At the plan's steps, `home` only puts the
 * figure in the middle of the view.
 */
export function holdView(home: boolean): void {
  const c = youAt(false);
  if (!c || (follow.following && !home)) return;
  // Far out in the country: one press back to you, at the near step you left for the far rungs, or on a page opened far out the screen's own.
  if (!goesWith() && home && country.on) return nearYou(c);
  if (!goesWith()) {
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

/** Whether the view may go with you at the step it stands at: any near step, and a far one while you drive or it brings you back in from one (on foot the map is for looking about). */
const goesWith = (): boolean =>
  S.view.z >= 1 || drivingGround() !== null || drive.on || (going.in > 0 && going.withYou);

/** The view back at you, at the near step left for the far rungs (or the screen's own), going with you. */
function nearYou(c: Pt): void {
  going.in = 0;
  glide.stop();
  const base = natural(...screenPx());
  steps = (country.near ?? base) - base;
  resize();
  look(c.x, c.y, true);
  follow.home(middleAt());
}

/**
 * A drive set off, whatever set it off (`view-ground.ts`, `driveSetOff`): the view takes hold of you and
 * goes with the drive, until the member moves it. Far out with nothing driven yet, back at you near (as
 * Space), so the drive sets off from there and getting down comes back to it; else you brought into view.
 * Either way the drive's own view: near in the lanes, the driving rung on the road, whatever the member's zoom was.
 */
function holdDrive(): void {
  const c = youAt(false);
  if (!c) return;
  // The drive's own view, from any rung: any zoom of the member's own from before the press goes (`DriveZoom.forget`).
  drive.forget();
  if (country.on && S.view.z < 1 && !drive.on) return nearYou(c);
  if (!inView(c.x, c.y)) look(c.x, c.y, true);
  follow.hold(middleAt());
}

/** Whether the view goes with the member's figure now. */
export const following = (): boolean => you() !== null && follow.following && goesWith();

/** Each frame: the move between rungs goes on, and the view eases towards wherever the camera was sent. */
export function ease(dt: number): void {
  // The move between rungs goes on by the frame, whoever is there (a visit has no figure of yours).
  glideFrame();
  // At a far rung, the near view it comes back in to: its floor painted ahead (`floor.ts`), what stands round it asked for.
  // What is painted is what the way back in waits on (`waitsForFloor`): the step it asks to come back to, about the
  // point its move goes about; else the one left for the far rungs, about you.
  backIn.view = backInView(held.step ?? country.near, held.step !== null);
  if (backIn.view === null) backIn.coming = false;
  if (backIn.view !== null) countryside()?.ahead(backIn.view);
  // Near in, easing to the step the trap is driven at (or back from it): what stands round the view it comes to, asked for ahead.
  const coming = country.on && S.view.z >= 1 && drive.goal !== null ? stepView(drive.goal, true) : null;
  if (coming !== null) countryside()?.ahead(coming);
  if (!goal) return;
  const k = Math.min(1, dt * 7);
  S.cam.x += (goal.x - S.cam.x) * k;
  S.cam.y += (goal.y - S.cam.y) * k;
  if (Math.abs(goal.x - S.cam.x) + Math.abs(goal.y - S.cam.y) < 0.6) goal = null;
  bound();
}

/** How the zoom stands, for keeping between visits: as the member kept it, where a yard waiting for its country could not stand there. */
export const zoomSteps = (): number => kept.steps ?? steps;
/** The screen pixels a tile of the rung drawn under the near view as the view moves between them (`under.ts`); 0 for none. */
export const rungUnder = (): number => glide.under(performance.now());
export function setZoom(n: number): void {
  steps = Math.round(n);
  kept.steps = null;
}
