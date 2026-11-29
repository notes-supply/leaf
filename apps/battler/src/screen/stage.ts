/**
 * The stage: the canvas the table is drawn on, how big one art pixel is, where the board sits in
 * the window, and the clock. The table is drawn small, one art pixel to a pixel, and blown up to
 * the screen by a whole number; words are written over the enlarged picture in the kit's font.
 *
 * A second canvas lies over the whole interface for the few things that fly across it: a figure in
 * the member's hand, acorns on their way to the purse.
 *
 * The clock only moves in `tick`, so everything timed can be stepped by hand from outside.
 */
import { dropFigureMirrors } from "@sequoia-leaf/figures/gpu.ts";
import { unit } from "@sequoia-leaf/kit/dom.ts";
import { paced } from "@sequoia-leaf/kit/pace.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { type Ctx, makeCanvas, must } from "@sequoia-leaf/kit/util.ts";
import { type Looks, newLooks } from "@sequoia-leaf/raid";
import { HOME_ROWS } from "@sequoia-leaf/raid/hex.ts";

import { BOARD, halvesOf, quietOf } from "./art/board.ts";
import { paintPlace, warmPlaceSliced } from "./art/place.ts";
import { dropTableArtGpu, paintHalf, type Place, warmGlow } from "./art/table.ts";
import { BENCH_H, BENCH_Y, BOARD_H, BOARD_W, GAP, type Pt, ROW } from "./geometry.ts";
import { gpuPic, nextTick, resetGpuMirrors, setGpuLost } from "./gpu.ts";

export const V = {
  /** Screen pixels to one art pixel, and screen pixels to one CSS pixel. */
  z: 2,
  dpr: 1,
  /** The picture's size, in art pixels. */
  w: 320,
  h: 200,
  /** The board's top-left corner in the picture. */
  bx: 0,
  by: 0,
  /** How far away the far half of the board sits just now. */
  gap: GAP,
  /** Seconds since the page opened, by the stage's own clock. */
  t: 0,
  /** Canvas pixels to one pixel of the font, for words over the picture. */
  wordPx: 2,
};

/** Something standing on the table: where its feet are (for which is in front), how to draw it, and what goes over its head. */
export interface Standing {
  x: number;
  y: number;
  draw: () => void;
  top: () => void;
}

/** How many art pixels of height the table needs above the stall: the board, the bench, and the far rim. */
const NEEDS = 188;

export interface Hooks {
  /** A moment of time passing. */
  step(dt: number): void;
  /** The table's moving parts, drawn over the painted table, in art pixels. */
  draw(g: Ctx): void;
  /** Words over the enlarged picture. */
  words(ctx: Ctx, px: number): void;
  /** Things that fly over the interface, in art pixels. Says whether anything was drawn. */
  over(g: Ctx): boolean;
  /** Quick check for whether `over` has anything to draw this frame, skipping `overBuf` clears when idle. */
  hasOver?: () => boolean;
  /** The window changed size. */
  resized(): void;
  /** The place and looks the table has now, as Leaf says: read each frame, so the paint never lags them. */
  looks(): Looks;
}

let hooks: Hooks | null = null;
let view: HTMLCanvasElement | null = null;
let ctx: Ctx | null = null;
let overCanvas: HTMLCanvasElement | null = null;
let overCtx: Ctx | null = null;
const buffers = {
  buf: makeCanvas(320, 200, true),
  overBuf: makeCanvas(320, 200, true),
};
let table: HTMLCanvasElement | null = null;
let tableKey = "";
/** The board's halves as canonical CPU pictures, GPU-mirrored on draw. */
const halves = new Map<string, { far: HTMLCanvasElement; near: HTMLCanvasElement }>();
let overWasDrawn = false;
let stopped = false;
const loopState: { loop: ReturnType<typeof paced> | null } = { loop: null };

/** The two halves of the board as pictures, in the cloth on the table; `quiet`, a fight's, with the grooves half gone. */
export function boardHalves(quiet = false): { far: HTMLCanvasElement; near: HTMLCanvasElement } {
  const cloth = hooks?.looks().cloth ?? "bare";
  const key = `${cloth}${quiet ? " quiet" : ""}`;
  let h = halves.get(key);
  if (!h) {
    const { near, far } = halvesOf(cloth);
    h = quiet
      ? { far: paintHalf(true, quietOf(far)), near: paintHalf(false, quietOf(near)) }
      : { far: paintHalf(true, far), near: paintHalf(false, near) };
    halves.set(key, h);
  }
  return { far: gpuPic(h.far), near: gpuPic(h.near) };
}

/** Pre-computes layout geometry and paints the initial table & board halves across <= 4 ms slices. */
export async function warmLayoutSliced(life: Scope): Promise<void> {
  if (!view || !overCanvas) return;
  const dpr = window.devicePixelRatio || 1;
  const cw = Math.max(1, Math.round(window.innerWidth * dpr));
  const ch = Math.max(1, Math.round(window.innerHeight * dpr));
  const bottom = document.getElementById("bottom")?.getBoundingClientRect().top ?? window.innerHeight;
  const z = Math.max(1, Math.floor(Math.min(cw / (BOARD_W + 40), (Math.max(40, bottom) * dpr) / NEEDS)));
  const p: Place = {
    w: Math.ceil(cw / z),
    h: Math.ceil(ch / z),
    bx: Math.round((Math.ceil(cw / z) - BOARD_W) / 2),
    by: Math.floor((bottom * dpr) / z) - 4 - BENCH_H - BENCH_Y,
  };
  await warmPlaceSliced(p, hooks?.looks() ?? newLooks(), life);
  await nextTick(life);
  boardHalves(false);
  await nextTick(life);
  boardHalves(true);
}

/** How far the warm pool over the board reaches. */
const POOL_W = 192;
const POOL_H = 140;
/**
 * The two halves, and in a fight their quiet pair over them, coming in as the halves close; then
 * the lanterns' warm pool over the board's middle, which the dusk over the table never touches.
 */
export function drawBoard(g: Ctx, fighting: boolean): void {
  const lay = (h: { far: HTMLCanvasElement; near: HTMLCanvasElement }): void => {
    g.drawImage(h.far, V.bx - 1, V.by - Math.round(V.gap) - 1);
    g.drawImage(h.near, V.bx - 1, V.by + HOME_ROWS * ROW - 1);
  };
  lay(boardHalves());
  const quiet = fighting ? 1 - V.gap / GAP : 0;
  if (quiet > 0) {
    g.globalAlpha = quiet;
    lay(boardHalves(true));
  }
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = BOARD.pool;
  g.drawImage(warmGlow(), V.bx + BOARD_W / 2 - POOL_W / 2, V.by + BOARD_H / 2 - POOL_H / 2, POOL_W, POOL_H);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
}

/** A point on the page (CSS pixels) as a point in the picture (art pixels). */
export const toArt = (pageX: number, pageY: number): Pt => ({
  x: (pageX * V.dpr) / V.z,
  y: (pageY * V.dpr) / V.z,
});
/** A point on the page as a point measured from the board's corner. */
export const toBoard = (pageX: number, pageY: number): Pt => {
  const a = toArt(pageX, pageY);
  return { x: a.x - V.bx, y: a.y - V.by };
};
/** A point measured from the board's corner as a point on the page. */
export const boardToPage = (x: number, y: number): Pt => ({
  x: ((x + V.bx) * V.z) / V.dpr,
  y: ((y + V.by) * V.z) / V.dpr,
});
/** The middle of an element, measured from the board's corner; null if it is not on the page. */
export function boardSpot(el: Element | null): Pt | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return toBoard(r.left + r.width / 2, r.top + r.height / 2);
}
/** How many CSS pixels one art pixel is. */
export const artPx = (): number => V.z / V.dpr;

export const place = (): Place => ({ w: V.w, h: V.h, bx: V.bx, by: V.by });

/**
 * Works out the size of an art pixel and where the board goes, from the window: the room above the
 * panel along the bottom, which has one height for each size of window whatever it holds (raid.css),
 * so that nothing done on the table fits the table again. Done when the page opens and when the
 * window changes size, never because something in the interface did.
 */
export function layout(): void {
  if (!view || !overCanvas) return;
  const dpr = window.devicePixelRatio || 1;
  const cw = Math.max(1, Math.round(window.innerWidth * dpr));
  const ch = Math.max(1, Math.round(window.innerHeight * dpr));
  for (const c of [view, overCanvas]) {
    if (c.width !== cw) c.width = cw;
    if (c.height !== ch) c.height = ch;
  }
  const bottom = document.getElementById("bottom")?.getBoundingClientRect().top ?? window.innerHeight;
  // The board, its bench and a little of the far side have to fit above the stall.
  const z = Math.max(1, Math.floor(Math.min(cw / (BOARD_W + 40), (Math.max(40, bottom) * dpr) / NEEDS)));
  V.z = z;
  V.dpr = dpr;
  V.w = Math.ceil(cw / z);
  V.h = Math.ceil(ch / z);
  V.bx = Math.round((V.w - BOARD_W) / 2);
  V.by = Math.floor((bottom * dpr) / z) - 4 - BENCH_H - BENCH_Y;
  V.wordPx = Math.max(1, Math.round(unit() * dpr * (dpr >= 2 ? 0.75 : 1)));
  for (const b of [buffers.buf, buffers.overBuf]) {
    if (b.c.width !== V.w) b.c.width = V.w;
    if (b.c.height !== V.h) b.c.height = V.h;
    b.g.imageSmoothingEnabled = false;
  }
  // Where the middle of the board is on the page, for whatever is laid over it; a card's sheet stops above the stall.
  document.body.style.setProperty("--table-mid", `${Math.round(((V.by + 58) * z) / dpr)}px`);
  document.body.style.setProperty("--sheet-floor", `${Math.round(window.innerHeight - bottom)}px`);
  repaint();
  hooks?.resized();
  if (stopped) render();
}

function repaint(): void {
  const look = hooks?.looks() ?? newLooks();
  const key = `${V.w}x${V.h}@${V.bx},${V.by}:${look.place}:${look.cloth}:${look.lantern}`;
  if (key === tableKey && table) return;
  tableKey = key;
  table = paintPlace(place(), look);
}

/** Moves the clock on. */
export function tick(dt: number): void {
  V.t += dt;
  hooks?.step(dt);
}

function resetStageBuffers(): void {
  const w = Math.max(1, V.w);
  const h = Math.max(1, V.h);
  buffers.buf = makeCanvas(w, h, true);
  buffers.overBuf = makeCanvas(w, h, true);
}

function ensureStageBuffers(): typeof buffers {
  if (buffers.buf.g.isContextLost?.() || buffers.overBuf.g.isContextLost?.()) resetStageBuffers();
  return buffers;
}

export function render(): void {
  if (!ctx || !view || !hooks) return;
  const { buf, overBuf } = ensureStageBuffers();
  const g = buf.g;
  repaint();
  if (table) g.drawImage(gpuPic(table), 0, 0);
  hooks.draw(g);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(buf.c, 0, 0, buf.c.width * V.z, buf.c.height * V.z);
  hooks.words(ctx, V.wordPx);
  if (!overCtx || !overCanvas) return;
  if (!overWasDrawn && hooks.hasOver && !hooks.hasOver()) return;
  overBuf.g.clearRect(0, 0, overBuf.c.width, overBuf.c.height);
  const drawn = hooks.over(overBuf.g);
  if (drawn || overWasDrawn) {
    overCtx.clearRect(0, 0, overCanvas.width, overCanvas.height);
    if (drawn) {
      overCtx.imageSmoothingEnabled = false;
      overCtx.drawImage(overBuf.c, 0, 0, overBuf.c.width * V.z, overBuf.c.height * V.z);
    }
  }
  overWasDrawn = drawn;
}

function frame(_now: number, step: number): void {
  const dt = stopped ? 0 : step;
  if (dt > 0) tick(dt);
  render();
}

/** Stops the clock (the table is still drawn), so that only `skip` moves it. */
export function hold(on: boolean): void {
  stopped = on;
}
/** Runs the clock on by hand, in small steps, and draws. */
export function skip(seconds: number): void {
  for (let left = seconds; left > 1e-6; left -= 1 / 30) tick(Math.min(1 / 30, left));
  render();
}
/** Milliseconds to work out and draw one frame, averaged over a hundred. */
export function bench(): number {
  const t0 = performance.now();
  for (let i = 0; i < 100; i++) {
    tick(1 / 60);
    render();
  }
  return (performance.now() - t0) / 100;
}

/** Drops cached GPU mirrors and recreates offscreen buffers after a 2D canvas context loss. */
function onContextReset(): void {
  resetGpuMirrors();
  dropTableArtGpu();
  dropFigureMirrors();
  resetStageBuffers();
}

/** Lays out the stage and starts the frame loop (when opened with `defer = true`). */
export function begin(): void {
  layout();
  loopState.loop?.wake();
}

/** Takes the two canvases and starts drawing unless `defer` is set (in which case call `begin()`). */
export function open(h: Hooks, defer = false): void {
  hooks = h;
  view = must(document.querySelector<HTMLCanvasElement>("#view"), "the table's canvas");
  ctx = must(view.getContext("2d"), "2d context");
  overCanvas = must(document.querySelector<HTMLCanvasElement>("#over"), "the canvas over the interface");
  overCtx = must(overCanvas.getContext("2d"), "2d context");
  const life = scope();
  for (const c of [view, overCanvas]) {
    life.on(c, "contextlost", () => {
      setGpuLost(true);
      onContextReset();
    });
    life.on(c, "contextrestored", () => {
      setGpuLost(false);
      onContextReset();
      if (stopped) render();
    });
  }
  life.on(document, "visibilitychange", () => {
    if (!document.hidden) onContextReset();
  });
  let waiting = 0;
  window.addEventListener("resize", () => {
    window.clearTimeout(waiting);
    waiting = window.setTimeout(layout, 60);
  });
  loopState.loop = paced(life, frame);
  if (!defer) begin();
}
