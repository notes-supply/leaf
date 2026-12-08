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
  z: 2,
  dpr: 1,
  w: 320,
  h: 200,
  bx: 0,
  by: 0,
  gap: GAP,
  t: 0,
  wordPx: 2,
};

export interface Standing {
  x: number;
  y: number;
  draw: () => void;
  top: () => void;
}

const NEEDS = 188;

export interface Hooks {
  step(dt: number): void;
  draw(g: Ctx): void;
  words(ctx: Ctx, px: number): void;
  over(g: Ctx): boolean;
  hasOver?: () => boolean;
  resized(): void;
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
const halves = new Map<string, { far: HTMLCanvasElement; near: HTMLCanvasElement }>();
let overWasDrawn = false;
let stopped = false;
const loopState: { loop: ReturnType<typeof paced> | null } = { loop: null };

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

const POOL_W = 192;
const POOL_H = 140;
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

export const toArt = (pageX: number, pageY: number): Pt => ({
  x: (pageX * V.dpr) / V.z,
  y: (pageY * V.dpr) / V.z,
});
export const toBoard = (pageX: number, pageY: number): Pt => {
  const a = toArt(pageX, pageY);
  return { x: a.x - V.bx, y: a.y - V.by };
};
export const boardToPage = (x: number, y: number): Pt => ({
  x: ((x + V.bx) * V.z) / V.dpr,
  y: ((y + V.by) * V.z) / V.dpr,
});
export function boardSpot(el: Element | null): Pt | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return toBoard(r.left + r.width / 2, r.top + r.height / 2);
}
export const artPx = (): number => V.z / V.dpr;

export const place = (): Place => ({ w: V.w, h: V.h, bx: V.bx, by: V.by });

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

export function hold(on: boolean): void {
  stopped = on;
}
export function skip(seconds: number): void {
  for (let left = seconds; left > 1e-6; left -= 1 / 30) tick(Math.min(1 / 30, left));
  render();
}
export function bench(): number {
  const t0 = performance.now();
  for (let i = 0; i < 100; i++) {
    tick(1 / 60);
    render();
  }
  return (performance.now() - t0) / 100;
}

function onContextReset(): void {
  resetGpuMirrors();
  dropTableArtGpu();
  dropFigureMirrors();
  resetStageBuffers();
}

export function begin(): void {
  layout();
  loopState.loop?.wake();
}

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
