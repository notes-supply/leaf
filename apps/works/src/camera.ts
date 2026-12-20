/**
 * The view follows the yard's building scales down to the map. A Factory
 * keeps drawing the working floor all the way out to its overview.
 *
 * In their own yard the view goes with the member's figure (`figure/follow.ts`): dragging it, or
 * sending it to a place, lets go; walking by the keys, or asking for it back, takes hold again. At the
 * plan's steps, where the yard is read as a plan, it does not go with the figure.
 */

import { deckAt, TILE_PX } from "@sequoia-leaf/factory";
import { clamp, type Pt } from "@sequoia-leaf/kit/util.ts";

import { city } from "./city/state.ts";
import { gateView, named } from "./country-behind.ts";
import { Follow, onGrid } from "./figure/follow.ts";
import { seenOf, you, youAt } from "./figure/you.ts";
import type { Box } from "./ground-source.ts";
import { activeYard } from "./outposts/active.ts";
import { resolution } from "./resolution.ts";
import { corner, sizeBuffers } from "./scene.ts";
import { eyeX, eyeY, S, toPage } from "./state.ts";
import { hudLayout } from "./ui/measure.ts";
import { framing, madeBox, place } from "./view/camera.ts";
import {
  boundCorner,
  countryRests,
  countryStepFor,
  FAR,
  farSteps,
  floorRests,
  keptStep,
  mapFar,
  markSize,
  natural,
  ownedSpan,
  yardStepFor,
  ZOOM,
} from "./zoom.ts";

/** The view going with the member's figure. */
const follow = new Follow();
/** The middle of what the interface left clear at the last frame (whole pixels from the view's corner), the view's size then, the figure it went with, and where that was drawn. */
const edges: {
  at: Pt | null;
  w: number;
  h: number;
  z: number;
  figure: object | null;
  drawn: Pt | null;
  building: boolean;
  arriving: boolean;
} = {
  at: null,
  w: 0,
  h: 0,
  z: 0,
  figure: null,
  drawn: null,
  building: false,
  arriving: false,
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
/** How a view opens. Keep the last fitted yard zoom too, since Firefox
 * can already have removed the frame at pagehide. A floor stays fitted
 * across a phone turn only until the member moves the view. */
const opening: { steps: number | null; fitted: number; wholeFloor: boolean; wholeMap: boolean } = {
  steps: null,
  fitted: 0,
  wholeFloor: false,
  wholeMap: false,
};
let canvas: Picture | null = null;
/** Where the camera is easing to, if it has been sent somewhere. */
let goal: Pt | null = null;

const transform = { x: NaN, y: NaN, scale: NaN, f: 1 };
/** Seconds a step of the country's zoom is eased over: one asked for, and one of many on the way somewhere (`takeTo`). */
const ZOOM_EASE = 0.11;
const TAKE_EASE = 0.07;
/**
 * A step of the country's zoom eased on the page: the picture enlarged `from` to `to` times its own about the point
 * zoomed at (CSS pixels), `t` running 0 to 1. Out, the picture is drawn at the new rest at once and eased down from the
 * old size; in, the old one is eased up to the new size and the step taken at the end (`pending`), so that no edge of
 * the picture is ever seen.
 */
const eased: {
  from: number;
  to: number;
  t: number;
  over: number;
  x: number;
  y: number;
  pending: (() => void) | null;
} = { from: 1, to: 1, t: 1, over: ZOOM_EASE, x: 0, y: 0, pending: null };
export const travellingView = () => taken.now !== null;
export const zooming = (): boolean => eased.t < 1;
/**
 * With the country, the view being taken to the zoom step `step` over a point of the yard (`at`, asked each step: a
 * trap moves), a step at a time: out about the middle until the point is in view, then about it; `there` once there.
 */
const taken: { now: { step: number; at: () => Pt; there: "ride" | (() => void) } | null } = { now: null };
const raster = { marks: 1, lower: false };

/** The camera over a picture, which may travel over the yard's ground `g`; over the map (`map`), out as far as the whole world. */
export function setCamera(c: Picture, g: Box, map = false): void {
  framing.map = map;
  transform.scale = NaN;
  canvas = c;
  ground = g;
  if (resolution.zoom) refit(false);
}

// Keep the unrounded centre for successive zoom steps, including steps against the limit.
const remainder = { x: 0, y: 0 };
function bound(still = false): void {
  if (!ground) return;
  const k = S.view.dpr / S.view.z;
  if (S.world.inside) {
    // Even when the room fits, bring a port on any wall to the middle
    // of the work area. Never let the entire floor slip out of reach.
    const m = middle();
    const { w, h } = S.world.land;
    S.cam.x = clamp(S.cam.x, 8 - m.x, w * 16 - 8 - m.x);
    S.cam.y = clamp(S.cam.y, 8 - m.y, h * 16 - 8 - m.y);
  } else if (framing.map && S.view.z < YARD_AT_FURTHEST) {
    // At the last stop the whole region fits. Keep the centre on the
    // country, but let a drag bring even a coastal gate to that centre.
    const m = middle();
    S.cam.x = clamp(S.cam.x, ground.x - m.x, ground.x + ground.w - m.x);
    S.cam.y = clamp(S.cam.y, ground.y - m.y, ground.y + ground.h - m.y);
  } else {
    S.cam.x = boundCorner(S.cam.x, ground.x, ground.w, S.view.w, inset.left * k, inset.right * k);
    S.cam.y = boundCorner(S.cam.y, ground.y, ground.h, S.view.h, inset.top * k, inset.bottom * k);
  }
  remainder.x = remainder.y = 0;
  if (still) {
    remainder.x = S.cam.x - eyeX();
    remainder.y = S.cam.y - eyeY();
    S.cam.x -= remainder.x;
    S.cam.y -= remainder.y;
  }
  placePicture();
}

function placePicture(): void {
  if (!canvas || !ground) return;
  const k = S.view.dpr / S.view.z;
  // A step of the plan is drawn a screen pixel to each of the picture's, so the picture is that much smaller than the view.
  const z = S.world.inside ? 1 : Math.min(1, S.view.z);
  // The picture lies over the part of the view that can have anything in it: its corner on a whole pixel of the screen.
  const scale = resolution.scale;
  corner.x = clamp(
    ground.x - SPILL - Math.floor(eyeX()),
    0,
    Math.max(0, Math.floor(S.view.w * z - canvas.width / scale)) / z,
  );
  corner.y = clamp(
    ground.y - SPILL - Math.floor(eyeY()),
    0,
    Math.max(0, Math.floor(S.view.h * z - canvas.height / scale)) / z,
  );
  // Enlarged by the page, each of its pixels to a whole number of the screen's, on a screen of any pixel ratio.
  const x = (corner.x + (z === 1 ? Math.floor(eyeX()) + resolution.offset(eyeX()) - eyeX() : 0)) / k;
  const y = (corner.y + (z === 1 ? Math.floor(eyeY()) + resolution.offset(eyeY()) - eyeY() : 0)) / k;
  const css = 1 / (k * z * scale);
  const e = eased.t < 1 ? eased.t * eased.t * (3 - 2 * eased.t) : 1;
  const f = eased.from * (eased.to / eased.from) ** e;
  if (transform.x === x && transform.y === y && transform.scale === css && transform.f === f) return;
  Object.assign(transform, { x, y, scale: css, f });
  const about =
    f === 1 ? "" : `translate(${eased.x}px, ${eased.y}px) scale(${f}) translate(${-eased.x}px, ${-eased.y}px) `;
  canvas.style.transform = `${about}translate(${x}px, ${y}px) scale(${css})`;
}

/** Screen in device pixels and zoom stops, with the opening scale at index `at`. */
function screen(): { dpr: number; cw: number; ch: number; base: number; clear: number; rests: number[]; at: number } {
  const dpr = window.devicePixelRatio || 1;
  const cw = Math.max(1, Math.round(window.innerWidth * dpr));
  const ch = Math.max(1, Math.round(window.innerHeight * dpr));
  const clear = ch - (inset.top + inset.bottom) * dpr;
  const width = cw - (inset.left + inset.right) * dpr;
  if (S.world.inside) {
    const { w, h } = S.world.land;
    // At least the yard's close-up, and at least 96 CSS pixels per tile on a phone.
    const closest = Math.max(natural(cw, ch) + ZOOM.in, Math.ceil(6 * dpr));
    return { dpr, cw, ch, clear, ...floorRests(w, h, width, clear, closest) };
  }
  const base =
    deckAt(S.site) && ground
      ? Math.max(1, Math.round(dpr), Math.round(Math.min(cw / ground.w, clear / ground.h)))
      : natural(cw, ch);
  const tap = Math.min(cw, ch, 44 * dpr);
  const far = framing.map
    ? mapFar(Math.max(tap, width), Math.max(tap, clear), Math.max(madeBox.w, madeBox.h))
    : FAR.slice(0, yardFar(cw, clear));
  const rests = countryRests(far, base + ZOOM.in);
  return { dpr, cw, ch, base, clear, rests, at: rests.indexOf(base) };
}

/** Fits the picture to the window, keeping the middle of the view where it was. */
export function resize(windowChanged = false): void {
  if (!canvas || !ground) return;
  const { dpr, cw, ch, base, clear, rests, at } = screen();
  const mapResize = windowChanged && framing.map && !S.world.inside && S.view.z < YARD_AT_FURTHEST;
  const was = mapResize ? middle() : { x: S.view.w / 2, y: S.view.h / 2 };
  const mx = S.cam.x + was.x;
  const my = S.cam.y + was.y;
  // A phone turn changes the number of stops on either side of the base.
  // Keep the whole country fitted, or keep the same patch under the centre.
  if (mapResize) {
    steps = opening.wholeMap ? -at : keptStep(rests, at, (S.view.z * dpr) / S.view.dpr);
    goal = null;
  }
  if (opening.steps !== null) {
    steps = countryStepFor(rests, at, base, opening.steps, yardFar(cw, clear), framing.map ? YARD_AT_FURTHEST : 0);
    opening.steps = null;
  }
  const i = clamp(at + steps, 0, rests.length - 1);
  steps = i - at;
  opening.wholeMap = framing.map && !S.world.inside && i === 0;
  const z = rests[i] ?? 1;
  if (!city.walk && !S.world.inside && window.innerWidth > 0 && window.innerHeight > 0 && viewKept.now === null)
    opening.fitted = yardStepFor(base, z, yardFar(cw, clear));
  S.view = { w: Math.ceil(cw / z), h: Math.ceil(ch / z), z, dpr };
  resolution.origin.x = resolution.origin.y = resolution.from.x = resolution.from.y = 0;
  raster.marks = Math.min(markSize(base, z), markSize(base, 1 / 4));
  // A plan already draws one backing pixel per screen pixel. The rounded world
  // span below a pixel per art pixel can cover a fraction more than the screen.
  fitPicture(false, framing.map && z < 1 ? { w: cw, h: ch } : undefined);
  if (S.world.inside && opening.wholeFloor) {
    const { w, h } = S.world.land;
    // The high wall may take the spare room above the openings.
    const extra = clamp((clear / z - h * 16) / 2 - 16, 0, 32);
    look(w * 8, h * 8 - extra, true);
    opening.wholeFloor = true;
    return;
  }
  const next = mapResize ? middle() : { x: S.view.w / 2, y: S.view.h / 2 };
  S.cam.x = mx - next.x;
  S.cam.y = my - next.y;
  bound();
}

/** A card may leave only the top third of a phone for the fitted map.
 * Keep the same point in the new clear area, including after a drag. */
export const mapCentre = (): Pt | null => (opening.wholeMap ? middleAt() : null);

/** What the map's interface asks of the page: to have what its line and card cover measured again (`main.ts`). */
export const cameraHooks: { remeasure: () => void; resized: () => void } = { remeasure: () => {}, resized: () => {} };

/**
 * What the map's line and card cover changed: the camera is bounded again in what they leave free, and sized again
 * only where the rest it stands on changed (the whole world, furthest out). Nearer in, the picture keeps its buffers.
 */
export function rest(atMap: Pt | null): void {
  if (!canvas || !ground) return;
  const { rests, at } = screen();
  // The ladder's far end moves with the free area: the view keeps the rest it stood on (`keptStep`).
  if (S.world.inside && opening.wholeFloor) return fitFloor();
  steps = opening.wholeMap ? -at : keptStep(rests, at, S.view.z);
  if (rests[clamp(at + steps, 0, rests.length - 1)] !== S.view.z) resize();
  if (atMap && opening.wholeMap) look(atMap.x, atMap.y, true);
  else bound();
}

/**
 * Sizes the picture to the view, and no larger than the yard's ground and the light that spills past it. Over the map,
 * the view's whole: the country is drawn past the regions made, wild land fading into haze.
 */
function fitPicture(carry: boolean, plan?: { w: number; h: number }): void {
  if (ground === null) return;
  const z = S.view.z;
  const small = S.world.inside ? 1 : Math.min(1, z);
  const spare = z > 1 && (resolution.fine || carry) ? 1 : 0;
  const spill = framing.map || deckAt(S.site) || S.world.inside ? Infinity : SPILL * 2;
  const w = plan?.w ?? Math.ceil(Math.min(S.view.w + spare, ground.w + spill) * small);
  const h = plan?.h ?? Math.ceil(Math.min(S.view.h + spare, ground.h + spill) * small);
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
  opening.wholeFloor = false;
  taken.now = null;
  settle();
  const k = S.view.dpr / S.view.z;
  S.cam.x -= dx * k;
  S.cam.y -= dy * k;
  goal = null;
  follow.letGo();
  bound();
}

/** The wheel and pinch always point at the thing to keep under the cursor.
 * With the keyboard, stay with the walker or use the centre between the bars. */
export function zoom(by: number, pageX?: number, pageY?: number): boolean {
  taken.now = null;
  const c = pageX === undefined && following() && S.tool === null ? youAt() : null;
  const about = c
    ? toPage(c.x, c.y)
    : {
        x: pageX ?? (window.innerWidth + inset.left - inset.right) / 2,
        y: pageY ?? (window.innerHeight + inset.top - inset.bottom) / 2,
      };
  const moved = zoomAbout(by, about, c !== null, Math.abs(by) === 1 ? ZOOM_EASE : 0);
  if (moved) opening.wholeFloor = false;
  if (moved && !c) follow.letGo();
  return moved;
}

/** One gesture can span several stops. Use their actual ratios, preserving
 * the unused spread for the next pair of touch events. Pan has already
 * followed the midpoint, so draw the requested size straight away. */
export function pinchZoom(from: number, dist: number, x: number, y: number): number {
  if (from <= 0 || dist <= 0) return dist;
  const { rests, at } = screen();
  const i = at + steps;
  let next = i;
  const target = (S.view.z * dist) / from;
  // Cross a little past halfway to the next stop. A resting fingertip
  // wavering a pixel at the midpoint must not flip between two sizes.
  const by = target > S.view.z ? 1 : -1;
  for (;;) {
    const current = rests[next],
      other = rests[next + by];
    if (current === undefined || other === undefined || (target - current) / (other - current) < 0.6) break;
    next += by;
  }
  const z = rests[next] ?? S.view.z;
  const used = from * (z / S.view.z);
  if (next !== i) stepAbout(next - i, { x, y }, false);
  if ((next === 0 && target < z) || (next === rests.length - 1 && target > z)) return dist;
  return used;
}

/** Steps `by` at once about a point of the screen (CSS pixels), which stays where it is; `withYou`, the view goes on with the figure from there. */
function zoomAbout(by: number, about: Pt, withYou: boolean, over: number): boolean {
  settle();
  const animate = canvas && (framing.map || S.world.inside) && over > 0;
  if (animate && by > 0) {
    const { rests, at } = screen();
    const to = rests[clamp(at + steps + by, 0, rests.length - 1)] ?? S.view.z;
    if (to <= S.view.z) return false;
    Object.assign(eased, { from: 1, to: to / S.view.z, t: 0, over, x: about.x, y: about.y });
    eased.pending = () => void stepAbout(by, about, withYou);
    return true;
  }
  const before = S.view.z;
  const moved = stepAbout(by, about, withYou);
  if (animate && by < 0 && moved)
    Object.assign(eased, { from: before / S.view.z, to: 1, t: 0, over, x: about.x, y: about.y, pending: null });
  return moved;
}

/**
 * With the country, takes the view to the zoom step `step` (as `zoomSteps` counts) over the point `at` of the yard,
 * eased a step at a time; `there` once there. A drag or a zoom of the member's own lets it go.
 */
export function takeTo(step: number, at: () => Pt, there: "ride" | (() => void) = () => undefined): void {
  if (activeYard.leaving) return;
  activeYard.cancelRequest();
  follow.letGo();
  goal = null;
  taken.now = { step, at, there };
}

/** Show a stationary target now, including after a resize changed the zoom ladder mid-step. */
export function frameAt(step: number, at: Pt): void {
  if (activeYard.leaving) return;
  activeYard.cancelRequest();
  taken.now = null;
  Object.assign(eased, { from: 1, to: 1, t: 1, pending: null });
  setZoom(step);
  resize();
  look(at.x, at.y, true);
}

/** Ease the view about the centre while the caller keeps following its own subject. */
export function frameZoom(step: number, over: number): void {
  settle();
  if (step !== steps) zoomAbout(step - steps, { x: innerWidth / 2, y: innerHeight / 2 }, false, over);
}
/** Screen point before the temporary scale of an easing zoom around the centre. */
export function framedPoint(x: number, y: number): Pt {
  return { x: eased.x + (x - eased.x) / transform.f, y: eased.y + (y - eased.y) / transform.f };
}

/** The world lettering stays at native resolution while the picture eases. */
export function onPicture({ x, y }: Pt): Pt {
  return { x: eased.x + (x - eased.x) * transform.f, y: eased.y + (y - eased.y) * transform.f };
}

/** A ride is just one possible camera destination. It owns no second follow loop. */
export function releaseRide(): void {
  if (taken.now?.there === "ride") taken.now = null;
}

/** A step of the way somewhere, once the step before has settled. */
function takeStep(): void {
  const t = taken.now;
  if (t === null || eased.t < 1) return;
  const p = toPage(t.at().x, t.at().y);
  const seen =
    p.x > inset.left && p.x < innerWidth - inset.right && p.y > inset.top && p.y < innerHeight - inset.bottom;
  const mid = { x: innerWidth / 2, y: innerHeight / 2 };
  // A long journey skips intermediate raster sizes. Each animation spans at
  // most a doubling, so wheel steps and short journeys still land precisely.
  const distance = seen || t.step === steps ? t.step - steps : -1;
  let by = Math.sign(distance);
  if (by !== 0) {
    const { rests, at } = screen();
    const limit = seen ? Math.abs(distance) : at + steps;
    while (Math.abs(by) < limit) {
      const next = by + Math.sign(by);
      const z = rests[at + steps + next];
      if (!z || z > S.view.z * 2 || z < S.view.z / 2) break;
      by = next;
    }
  }
  const moved = by !== 0 && zoomAbout(by, seen ? p : mid, false, TAKE_EASE);
  if (moved) return;
  // There, or as far out as the view goes with the point still out of view: the rest is a look, eased.
  const at = t.at();
  look(at.x, at.y);
  // A drag at the last stop may have left the destination off-screen.
  // Centre it before continuing in, instead of ending the trip on the map.
  if (t.there === "ride" || (!seen && opening.wholeMap && t.step > steps)) return;
  taken.now = null;
  t.there();
}

/** A step of zoom being eased in is taken now: before another, a drag, or once eased (`ease`). */
function settle(): void {
  const p = eased.pending;
  if (!p && eased.t === 1) return;
  Object.assign(eased, { from: 1, to: 1, t: 1, pending: null });
  p?.();
}

/** Steps `by` about a point of the screen at once, as `zoomAbout` says. */
function stepAbout(by: number, about: Pt, withYou: boolean): boolean {
  const before = S.view.z;
  const k0 = S.view.dpr / before;
  // From the camera as it is drawn, as the pointer and `toPage` read it: after a change of scale it may differ from `S.cam`.
  const wx = eyeX() + remainder.x + about.x * k0;
  const wy = eyeY() + remainder.y + about.y * k0;
  opening.wholeFloor = false;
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

/** Settle immediately on the largest yard step that leaves the selected
 * span in view. An open card stays in the yard, even on a narrow phone. */
export function cardScale(z: number, about: Pt = { x: 0, y: 0 }): void {
  if (z === S.view.z) return;
  const { rests, at } = screen();
  const limit = Math.max(S.world.inside ? 0 : 1, z);
  const step =
    Math.max(
      0,
      rests.findLastIndex((r) => r <= limit),
    ) - at;
  if (step === steps) return;
  settle();
  // As when zooming with a tool in hand, stay on the tile under the finger.
  follow.letGo();
  stepAbout(step - steps, about, false);
}

/** With the country, the step furthest out (as `zoomSteps` counts): the whole country. */
export const furthestStep = (): number => -screen().at;

/** With the country, the CSS pixels a tile at the zoom step `n` (as `zoomSteps` counts), and the step nearest in. */
/** The country's rests as the wheel steps through them now, far to near, in CSS pixels a tile (what the interface leaves free). */
export function restsShown(): number[] {
  const { dpr, rests } = screen();
  return rests.map((r) => (r * 16) / dpr);
}

export function restAt(n: number): { scale: number; closest: number } {
  const { dpr, rests, at } = screen();
  return { scale: ((rests[clamp(at + n, 0, rests.length - 1)] ?? 1) * 16) / dpr, closest: rests.length - 1 - at };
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
  opening.wholeFloor = false;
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
  if (!figure) return;
  // Taking out a tool can change the height of both bars. A stationary
  // builder must keep the tile they just picked under the same finger.
  const building = !city.walk && S.hand.is !== "idle";
  if (building && !edges.building && !figure.moving) follow.letGo();
  edges.building = building;

  // The interface's edges moved the middle of what it leaves clear: the yard stays where it is on the
  // screen, so nothing moves under a finger between two taps.
  const m = middle();
  const r = { x: Math.round(m.x), y: Math.round(m.y) };
  const was = edges.at;
  if (!edges.arriving && was && edges.w === S.view.w && edges.h === S.view.h && edges.z === S.view.z)
    follow.shift(r.x - was.x, r.y - was.y);
  Object.assign(edges, { at: r, w: S.view.w, h: S.view.h, z: S.view.z });
  const k = S.view.dpr / S.view.z;
  const clear = { w: S.view.w - (inset.left + inset.right) * k, h: S.view.h - (inset.top + inset.bottom) * k };
  const c = seenOf({ w: clear.w / 2, h: clear.h / 2 });
  if (!c) return;
  // Crossing the gate hands the same person to Leaf. Keep the lag and the
  // position under their feet. A distant arrival begins a fresh follow.
  if (figure !== edges.figure) {
    const p = edges.drawn;
    if (!p || Math.hypot(p.x - c.drawn.x, p.y - c.drawn.y) > 48) {
      follow.forget();
      edges.arriving = true;
    }
    edges.figure = figure;
  }
  edges.arriving &&= hudLayout.due;
  edges.drawn = c.drawn;
  const walk = city.walk;
  const gate = walk && !walk.conversation && !walk.map ? walk.gateNearby(96) : undefined;
  const board = gate && named.roadside.find((p) => p.site.id === gate.site);
  let focus: Pt = c;
  if (gate && board && walk) {
    const [x, y, w, h] = board.box;
    focus = gateView(
      c,
      c.drawn,
      [x - place.x * TILE_PX, y - place.y * TILE_PX, w, h],
      { w: clear.w / 2, h: clear.h / 2 },
      6 * k,
      Math.hypot(walk.body.drawX - gate.x, walk.body.drawY - gate.y),
    );
  }
  const mid = follow.track(focus.x, focus.y, dt, c.moving, clear);
  if (!goesWith()) follow.letGo();
  if (!mid) return;
  const grid = resolution.grid(S.view.z);
  S.cam.x = onGrid(c.drawn.x, mid.x - r.x, grid);
  S.cam.y = onGrid(c.drawn.y, mid.y - r.y, grid);
  goal = null;
  bound();
}

/**
 * The view takes hold of the member's figure again from where it is: walking by the keys does, and
 * with `home` (Space) it closes on the figure all the way. At the plan's steps, `home` only puts the
 * figure in the middle of the view.
 */
export function holdView(home: boolean): void {
  const c = youAt(false);
  if (!c || (follow.following && !home)) return;
  if (!goesWith()) {
    if (home) look(c.x, c.y, true);
    return;
  }
  // Reattaching to the figure also replaces a moving destination, just as a drag does.
  taken.now = null;
  goal = null;
  if (home) follow.home(middleAt());
  else follow.hold(middleAt());
}

/** The point of the yard in the middle of what the interface leaves clear. */
function middleAt(): Pt {
  const m = middle();
  return { x: S.cam.x + Math.round(m.x), y: S.cam.y + Math.round(m.y) };
}

const goesWith = (): boolean => S.view.z >= (city.walk ? YARD_AT_FURTHEST : 1);

/** Whether the view goes with the member's figure now. */
export const following = (): boolean => you() !== null && follow.following && goesWith();

/** Each frame: a step of the country's zoom settles, and the view eases towards wherever the camera was sent. */
export function ease(dt: number): void {
  if (eased.t < 1) {
    eased.t = Math.min(1, eased.t + dt / eased.over);
    if (eased.t >= 1) settle();
    placePicture();
  }
  takeStep();
  if (!goal) return;
  const k = Math.min(1, dt * 7);
  S.cam.x += (goal.x - S.cam.x) * k;
  S.cam.y += (goal.y - S.cam.y) * k;
  if (Math.abs(goal.x - S.cam.x) + Math.abs(goal.y - S.cam.y) < 0.6) goal = null;
  bound();
}

/** Fit every wall in the space between the bars. Also cancels a wheel
 * step still in flight, so it cannot undo the button on the next frame. */
export function fitFloor(): void {
  if (!S.world.inside) return;
  taken.now = null;
  Object.assign(eased, { from: 1, to: 1, t: 1, pending: null });
  setYardZoom(0);
  resize();
}

/** Remember the tile and scale, independent of any change in screen or
 * toolbar size between visits. A fitted floor keeps fitting the screen. */
export function rememberView(): () => void {
  settle();
  if (S.world.inside && opening.wholeFloor) return fitFloor;
  const withYou = following();
  const z = S.view.z / S.view.dpr;
  const x = eyeX() + remainder.x + S.view.w / 2;
  const y = eyeY() + remainder.y + S.view.h / 2;
  return () => {
    const { rests, at, dpr } = screen();
    const target = z * dpr;
    const i = rests.findIndex((r) => r >= target);
    setZoom((i < 0 ? rests.length - 1 : i) - at);
    resize();
    S.cam.x = x - S.view.w / 2;
    S.cam.y = y - S.view.h / 2;
    goal = null;
    bound(true);
    if (withYou) follow.rebase(middleAt());
    else follow.letGo();
  };
}

/** How the zoom stands, for keeping between visits. */
export const zoomSteps = (): number => steps;
export function setZoom(n: number): void {
  steps = Math.round(n);
  opening.wholeFloor = false;
  opening.steps = null;
}

/**
 * The furthest out a yard opens with the country, in screen pixels to a yard's pixel: 8 screen pixels a tile, where it is
 * drawn as itself (`YARD_ART_FROM`), never the map.
 */
const YARD_AT_FURTHEST = 0.5;
/** How many plan steps a yard alone's ladder has on this screen: as many as it takes to show the plots it owns. */
const yardFar = (cw: number, clear: number): number => {
  const yard = ownedSpan(S.world);
  return farSteps(yard.w, yard.h, cw, clear);
};

/** Opens at the zoom kept as the yard's steps (a yard alone's ladder): with the country, the rest the yard alone drew it at. */
export function setYardZoom(n: number): void {
  steps = Math.round(n);
  opening.wholeFloor = !!S.world.inside;
  opening.steps = opening.wholeFloor ? null : n;
}

/** The zoom to keep as the yard's steps: with the country, the yard alone's step drawn at the rest stood at, or the nearest closer. A view kept to come back to (`keepView`) is the one kept. */
export function yardZoomSteps(): number {
  return canvas ? opening.fitted : (viewKept.now?.steps ?? steps);
}

/** The view as it stood before it was taken elsewhere for a while (`keepView`); null while none is kept. */
const viewKept: {
  now: { readonly x: number; readonly y: number; readonly steps: number } | null;
} = { now: null };

/**
 * The view as it stands, kept to come back to: what is given back puts it exactly there again (its place and zoom, and
 * the member's figure taken hold of again if the view went with it). Meanwhile the zoom kept as the yard's is this one
 * (`yardZoomSteps`), so a view taken elsewhere for a while never changes it.
 */
export function keepView(): () => void {
  const withYou = following();
  const was = { x: S.cam.x, y: S.cam.y, steps };
  const res = { origin: { ...resolution.origin }, from: { ...resolution.from } };
  viewKept.now = was;
  return () => {
    if (viewKept.now !== was) return;
    viewKept.now = null;
    taken.now = null;
    goal = null;
    Object.assign(eased, { from: 1, to: 1, t: 1, pending: null });
    setZoom(was.steps);
    resize();
    Object.assign(resolution.origin, res.origin);
    Object.assign(resolution.from, res.from);
    S.cam.x = was.x;
    S.cam.y = was.y;
    bound();
    if (withYou) follow.hold(middleAt());
  };
}

// No destination, pending zoom or temporary picker may steer a different yard.
activeYard.use((life) =>
  life.hold(() => {
    viewKept.now = null;
    opening.wholeFloor = opening.wholeMap = false;
    taken.now = null;
    goal = null;
    Object.assign(eased, { from: 1, to: 1, t: 1, pending: null });
    remainder.x = remainder.y = 0;
    follow.forget();
    edges.at = edges.figure = edges.drawn = null;
  }),
);
