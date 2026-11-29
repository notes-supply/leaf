/**
 * Drawing a frame of a place: the town, or a camp. It is drawn small, one art pixel to a pixel,
 * with dusk laid over it and the lights cut out of the dusk; then it is blown up to the screen, and
 * the words (name plates, speech, the prompt by a door) are written over it in the guild's font, a
 * whole number of screen pixels to each of the font's.
 */

import { emotePicture } from "@sequoia-leaf/kit/emotes.ts";
import { acornPicture, acornScale, FOLK_COLOUR } from "@sequoia-leaf/kit/mark.ts";
import { CREAM, GOLD, INK, SKY } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { bubble, bubbleSize, prompt, promptSize, wrap } from "@sequoia-leaf/kit/signs.ts";
import { FOOT_X, FOOT_Y, SIT, WALK } from "@sequoia-leaf/kit/skin.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { clamp, type Ctx, dist, makeCanvas, type Pt, type Rect } from "@sequoia-leaf/kit/util.ts";
import { isMemberThing } from "@sequoia-leaf/town/things.ts";

import { feet, headOf, onScreen } from "./actors.ts";
import {
  bumped,
  drawDuskLayer,
  hopOf,
  nameWidth,
  orderPool,
  pushItem,
  resetDuskCache,
  scratchStand,
  sortPool,
  sparkCanvas,
  standingInto,
} from "./draw-helpers.ts";
import { bits, emoted, floaters, rings } from "./fx.ts";
import { type Actor, G, show } from "./game.ts";
import { drawClipped, gpuCanvas } from "./gpu.ts";
import { TOWN_KEYS } from "./keymap.ts";
import { crate, type Light, type Prop, type Standing } from "./props.ts";

/**
 * A place as it is drawn: its painted pieces and where each goes in the world, what stands in it,
 * who is there, and the parts of it that are its own to draw.
 */
export interface Picture {
  /** The sunset behind the far trees: its picture, and where its top-left corner goes. */
  sky: HTMLCanvasElement;
  skyAt: Pt;
  ground: HTMLCanvasElement;
  groundAt: Pt;
  /** The dark ferns along the near edge, drawn over everything that walks. */
  near: HTMLCanvasElement;
  nearAt: Pt;
  props: readonly Prop[];
  /** Whatever else stands among the people: crabs, pets, a thing in the air. */
  others(): readonly Standing[];
  people(): readonly Actor[];
  lights(): Light[];
  /** Beyond the far trees: drawn over the sky and under the ground. */
  beyond(g: Ctx, cx: number, cy: number): void;
  /** On the ground, under everything that stands. */
  under(g: Ctx, cx: number, cy: number): void;
  /** Over everything that stands, before dusk falls. */
  over(g: Ctx, cx: number, cy: number): void;
  /** After dusk has fallen: whatever gives its own light. */
  glows(g: Ctx, cx: number, cy: number, spark: HTMLCanvasElement): void;
}

const buffers = {
  buf: makeCanvas(320, 190, true),
  dusk: makeCanvas(320, 190, true),
};

/** Recreates offscreen frame buffers if lost or after a GPU context reset. */
export function resetDrawBuffers(): void {
  const w = buffers.buf.c.width;
  const h = buffers.buf.c.height;
  buffers.buf = makeCanvas(w, h, true);
  buffers.dusk = makeCanvas(w, h, true);
  resetDuskCache();
}

function ensureDrawBuffers(): typeof buffers {
  if (buffers.buf.g.isContextLost?.() || buffers.dusk.g.isContextLost?.()) resetDrawBuffers();
  return buffers;
}

export function sizeBuffers(w: number, h: number): void {
  for (const b of [buffers.buf, buffers.dusk]) {
    b.c.width = w;
    b.c.height = h;
    b.g.imageSmoothingEnabled = false;
  }
  resetDuskCache();
}

/** The shadow on the ground under somebody standing at a point of the picture; smaller while they are `up` off it. */
function shadow(g: Ctx, x: number, y: number, up: boolean): void {
  g.fillStyle = "rgba(20,10,28,0.34)";
  const lift = up ? 1 : 0;
  g.fillRect(x - 4 + lift, y - 1, 8 - lift * 2, 2);
  g.fillRect(x - 3 + lift, y - 2, 6 - lift * 2, 4);
}

/** A thing where it stands, or where a touch has just moved it (`bumped`). */
export function drawProp(g: Ctx, p: Prop, cx: number, cy: number): void {
  const by = bumped(p);
  const sx = Math.round(p.x) - cx + by.x;
  const sy = Math.round(p.y) - cy + by.y;
  if (p.sprite) {
    const sc = p.sprite.c;
    const dx = sx - p.sprite.ax;
    const dy = sy - p.sprite.ay;
    if (sc.height > buffers.buf.c.height || sc.width > buffers.buf.c.width)
      drawClipped(g, sc, dx, dy, buffers.buf.c.width, buffers.buf.c.height);
    else g.drawImage(gpuCanvas(sc), dx, dy);
  }
  p.extra?.(g, sx, sy);
}

/** One of the town's own, in the picture for what it is doing: walking, asleep, counting, pleased. */
function drawFolk(g: Ctx, a: Actor, cx: number, cy: number): void {
  const f = a.folk;
  if (!f) return;
  const art = f.art;
  const at = standingInto(a, scratchStand);
  const glad = a.hop > 0 || a.hops > 0;
  let pic = art.sit[0];
  let flip = false;
  if (a.moving) {
    const step = Math.floor(a.walked / 4) % 2;
    pic = (a.side > 0 ? art.walkR : art.walk)[step] ?? pic;
  } else if (a.doing === "asleep" || a.doing === "home") pic = art.sleep ?? pic;
  else if (glad && art.glad) pic = art.glad;
  else if (a.doing === "crabs" && art.bend) pic = art.bend;
  else if (a.doing === "board" && art.lean) pic = art.lean;
  else if (f.t.kind === "glorp" && Math.sin(G.t * 0.9 + a.x) > 0.985) pic = art.sit[1] ?? pic;
  if (!a.moving && (f.t.kind === "cat" || f.t.kind === "fox") && a.side > 0) flip = true;
  if (!pic) return;
  const x = Math.round(at.x) - cx;
  const y = Math.round(at.y - hopOf(a) - a.lift) - cy;
  const img = gpuCanvas(pic.c);
  if (a.alpha < 1) g.globalAlpha = a.alpha;
  if (flip) {
    g.save();
    g.translate(x * 2, 0);
    g.scale(-1, 1);
    g.drawImage(img, x - (pic.c.width - pic.ax), y - pic.ay + 1);
    g.restore();
  } else g.drawImage(img, x - pic.ax, y - pic.ay + 1);
  if (a.alpha < 1) g.globalAlpha = 1;
}

function drawActor(g: Ctx, a: Actor, cx: number, cy: number): void {
  if (a.folk) {
    drawFolk(g, a, cx, cy);
    return;
  }
  const at = standingInto(a, scratchStand);
  const pose = a.seat ? SIT : a.moving ? (WALK[Math.floor(a.walked / 5) % 4] ?? 0) : 0;
  const frame = a.body?.frames[a.dir]?.[pose];
  if (!frame) return;
  const x = Math.round(at.x) - cx;
  const y = Math.round(at.y - hopOf(a)) - cy;
  if (a.alpha < 1) g.globalAlpha = a.alpha;
  g.drawImage(gpuCanvas(frame), x - FOOT_X, y - FOOT_Y);
  if (a.carry && a.dir !== 3) crate(g, a.dir === 1 ? x - 7 : a.dir === 2 ? x + 1 : x - 3, y - 12 + (pose % 2));
  if (a.alpha < 1) g.globalAlpha = 1;
}

export function pixelRing(g: Ctx, x: number, y: number, rx: number, ry: number, col: string): void {
  const n = Math.max(8, Math.round(rx * 3));
  g.fillStyle = col;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    g.fillRect(Math.round(x + Math.cos(a) * rx), Math.round(y + Math.sin(a) * ry), 1, 1);
  }
}

/** Half a ring of whole pixels, close together: the half towards the viewer (`front`), or the half away. */
function halfRing(g: Ctx, x: number, y: number, rx: number, ry: number, col: string, front: boolean): void {
  const n = Math.ceil(rx * 10);
  g.fillStyle = col;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    if (Math.sin(a) >= 0 !== front) continue;
    g.fillRect(Math.round(x + Math.cos(a) * rx), Math.round(y + Math.sin(a) * ry), 1, 1);
  }
}

/** The ring round the feet of somebody chosen in "Who is about", gently pulsing, gold round cream; one half of it. */
function foundRing(g: Ctx, cx: number, cy: number, front: boolean): void {
  const found = show.found;
  if (!found || G.t >= found.until) return;
  const at = feet(found.a);
  const r = 9 + Math.sin(G.t * 6);
  halfRing(g, at.x - cx, at.y - cy, r + 1, (r + 1) * 0.45, GOLD[2], front);
  halfRing(g, at.x - cx, at.y - cy, r, r * 0.45, GOLD[2], front);
  halfRing(g, at.x - cx, at.y - cy, r - 1, (r - 1) * 0.45, CREAM, front);
}

/** Draws pulsing gold brackets around a world box. */
function drawBrackets(g: Ctx, r: Rect, cx: number, cy: number, arm: number): void {
  const breathe = Math.sin(G.t * 6) > 0 ? 1 : 0;
  const x0 = Math.round(r.x) - cx - 2 + breathe;
  const y0 = Math.round(r.y) - cy - 2 + breathe;
  const x1 = Math.round(r.x + r.w) - cx + 1 - breathe;
  const y1 = Math.round(r.y + r.h) - cy + 1 - breathe;
  R(g, x0, y0, arm, 1, GOLD[2]);
  R(g, x0, y0, 1, arm, GOLD[2]);
  R(g, x1 - arm + 1, y0, arm, 1, GOLD[2]);
  R(g, x1, y0, 1, arm, GOLD[2]);
  R(g, x0, y1, arm, 1, GOLD[2]);
  R(g, x0, y1 - arm + 1, 1, arm, GOLD[2]);
  R(g, x1 - arm + 1, y1, arm, 1, GOLD[2]);
  R(g, x1, y1 - arm + 1, 1, arm, GOLD[2]);
}

/** Draws the hover brackets and, while the town guide is open, its highlight brackets and arrow. */
function drawOverlay(g: Ctx, cx: number, cy: number): void {
  if (show.guide) {
    const { box, ring } = show.guide;
    const pulse = 8 + Math.sin(G.t * 5);
    pixelRing(g, ring.x - cx, ring.y - cy, pulse, pulse * 0.45, GOLD[2]);
    pixelRing(g, ring.x - cx, ring.y - cy, pulse - 1, (pulse - 1) * 0.45, CREAM);
    drawBrackets(g, box, cx, cy, 4);
    const x = Math.round(box.x + box.w / 2) - cx;
    const py = Math.round(box.y) - cy - 5 + Math.round(Math.sin(G.t * 5) * 1.5);
    R(g, x - 4, py - 5, 9, 2, INK);
    R(g, x - 3, py - 3, 7, 1, INK);
    R(g, x - 2, py - 2, 5, 1, INK);
    R(g, x - 1, py - 1, 3, 1, INK);
    R(g, x, py, 1, 1, INK);
    R(g, x - 3, py - 4, 7, 1, GOLD[2]);
    R(g, x - 2, py - 3, 5, 1, GOLD[2]);
    R(g, x - 1, py - 2, 3, 1, CREAM);
    R(g, x, py - 1, 1, 1, CREAM);
  }
  if (show.hover) drawBrackets(g, show.hover, cx, cy, 3);
}

/** A whole place as it is this moment, small. */
export function drawPicture(pic: Picture): HTMLCanvasElement {
  const { buf, dusk } = ensureDrawBuffers();
  const g = buf.g;
  const w = buf.c.width;
  const h = buf.c.height;
  const cx = Math.round(G.cam.x);
  const cy = Math.round(G.cam.y);
  const people = pic.people();

  g.fillStyle = "#141f1c";
  g.fillRect(0, 0, w, h);
  const skyY = pic.skyAt.y - cy;
  if (skyY < h) {
    if (skyY > 0) {
      g.fillStyle = SKY[0];
      g.fillRect(0, 0, w, skyY);
    }
    drawClipped(g, pic.sky, pic.skyAt.x - cx, skyY, w, h);
  }
  pic.beyond(g, cx, cy);
  drawClipped(g, pic.ground, pic.groundAt.x - cx, pic.groundAt.y - cy, w, h);
  pic.under(g, cx, cy);

  for (const r of rings) {
    const k = r.life / r.ttl;
    g.globalAlpha = 1 - k;
    pixelRing(g, r.x - cx, r.y - cy, 2 + r.r * k, (2 + r.r * k) * (r.flat ? 0.45 : 0.55), r.col);
  }
  g.globalAlpha = 1;
  if (show.dest) {
    const pulse = 3 + Math.sin(G.t * 9) * 1;
    pixelRing(g, show.dest.x - cx, show.dest.y - cy, pulse, pulse * 0.55, GOLD[2]);
    R(g, Math.round(show.dest.x) - cx, Math.round(show.dest.y) - cy, 1, 1, CREAM);
  }
  foundRing(g, cx, cy, false);

  let orderLen = 0;
  for (const p of pic.props) {
    const hit = p.hit;
    if (hit && (hit.x - cx > w + 8 || hit.x + hit.w - cx < -8 || hit.y - cy > h + 8 || hit.y + hit.h - cy < -30))
      continue;
    orderLen = pushItem(orderLen, p.z, p, null, null);
    if (isMemberThing(p.kind)) shadow(g, Math.round(p.x) - cx, Math.round(p.y) - cy, bumped(p).y < -2);
  }
  for (const a of people) {
    if (a.away || a.alpha <= 0.02) continue;
    const at = a.seat ?? a;
    const fx = at.x + a.aside.x;
    const fy = at.y + a.aside.y;
    orderLen = pushItem(orderLen, a.seat ? fy + 9 : fy, null, a, null);
    if (!a.seat && a.lift === 0) shadow(g, Math.round(fx) - cx, Math.round(fy) - cy, hopOf(a) > 2);
  }
  for (const o of pic.others()) orderLen = pushItem(orderLen, o.z, null, null, o);
  sortPool(orderLen);
  for (let i = 0; i < orderLen; i++) {
    const it = orderPool[i];
    if (!it) continue;
    if (it.prop) drawProp(g, it.prop, cx, cy);
    else if (it.actor) drawActor(g, it.actor, cx, cy);
    else it.other?.paint(g, cx, cy);
  }

  foundRing(g, cx, cy, true);

  for (const b of bits) {
    if (b.glow) continue;
    g.globalAlpha = clamp((b.ttl - b.life) / (b.ttl * 0.4), 0, 1);
    R(g, Math.round(b.x) - cx, Math.round(b.y) - cy, b.size, b.size, b.col);
  }
  g.globalAlpha = 1;
  pic.over(g, cx, cy);
  drawClipped(g, pic.near, pic.nearAt.x - cx, pic.nearAt.y - cy, w, h);

  const out = drawDuskLayer(g, dusk, pic.lights(), cx, cy, w, h);

  const spark = sparkCanvas();
  pic.glows(g, cx, cy, spark);
  for (const b of bits) {
    if (!b.glow) continue;
    const a = clamp((b.ttl - b.life) / (b.ttl * 0.5), 0, 1);
    g.globalAlpha = a * 0.3;
    g.drawImage(spark, Math.round(b.x) - cx - 3, Math.round(b.y) - cy - 3, 7, 7);
    g.globalAlpha = a;
    R(g, Math.round(b.x) - cx, Math.round(b.y) - cy, b.size, b.size, b.col);
  }
  g.globalAlpha = 1;

  drawOverlay(g, cx, cy);
  if (out > 0) {
    g.globalAlpha = out;
    g.fillStyle = INK;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
  }
  return buf.c;
}

// ---------- words, in the guild's font ----------

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const touching = (a: Box, b: Box, pad: number): boolean =>
  a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

/** How far from the member somebody's name shows, in the town's pixels. */
const NAME_REACH = 44;
/** A sentence is broken into lines about this many font pixels wide. */
const SAY_WIDTH = 100;

/** How far each name plate has faded in, and the lines of what each person is saying. */
const plates = new WeakMap<Actor, number>();
/** Where above each person's head the words end this frame, on the canvas: the top of their plate, if it shows. */
const tops = new Map<Actor, number>();
const sayings = new WeakMap<Actor, { text: string; px: number; lines: string[] }>();
let wordsAt = 0;

function linesOf(ctx: Ctx, a: Actor, px: number): string[] {
  const had = sayings.get(a);
  if (had && had.text === a.say && had.px === px) return had.lines;
  const lines = wrap(ctx, a.say, SAY_WIDTH * px, px);
  sayings.set(a, { text: a.say, px, lines });
  return lines;
}

const wantedScratch: { a: Actor; rank: number }[] = [];
const placedScratch: Box[] = [];
const signScratch: Box[] = [];

function drawPeople(ctx: Ctx, px: number, taken: readonly Box[], people: readonly Actor[]): void {
  const z = G.view.z;
  const cx = Math.round(G.cam.x);
  const cy = Math.round(G.cam.y);
  const wide = ctx.canvas.width;
  const dt = clamp(G.t - wordsAt, 0, 1);
  wordsAt = G.t;
  const p = G.player;
  const me = p ? feet(p) : null;

  wantedScratch.length = 0;
  for (const a of people) {
    const at = a.seat ?? a;
    const ax = at.x + a.aside.x;
    const ay = at.y + a.aside.y;
    if (a.away || a.alpha < 0.5 || !onScreen(ax, ay, 4)) {
      plates.set(a, 0);
      continue;
    }
    const far = me ? dist(ax, ay, me.x, me.y) : 999;
    const rank =
      a === show.pointed || a === show.found?.a
        ? 0
        : a.say
          ? 1
          : a.you
            ? 2
            : a === show.card
              ? 3
              : G.t < a.named
                ? 3.5
                : far < NAME_REACH && G.home
                  ? 4 + far / 100
                  : 9;
    if (rank >= 9 && (plates.get(a) ?? 0) <= 0 && !a.say) continue;
    wantedScratch.push({ a, rank });
  }
  wantedScratch.sort((m, n) => m.rank - n.rank);

  placedScratch.length = 0;
  for (const b of taken) placedScratch.push(b);
  const pad = 2 * px;
  tops.clear();
  for (const { a, rank } of wantedScratch) {
    const at = a.seat ?? a;
    const hx = Math.round((at.x + a.aside.x - cx) * z);
    const hy = Math.round((at.y + a.aside.y - cy - headOf(a)) * z);
    const name = a.who.name;
    const mark = a.folk ? acornScale(px) : 0;
    const acorn = mark > 0 ? acornPicture() : null;
    const markW = acorn ? acorn.width * mark + 2 * px : 0;
    const tw = nameWidth(ctx, name, px) + markW;
    const plate: Box = {
      x: clamp(hx - Math.round(tw / 2) - 3 * px, pad, Math.max(pad, wide - tw - 6 * px - pad)),
      y: hy - 14 * px,
      w: tw + 6 * px,
      h: 12 * px,
    };
    const room = !placedScratch.some((b) => touching(plate, b, pad));
    const now = room ? clamp((plates.get(a) ?? 0) + (rank < 9 ? dt : -dt) * 7, 0, 1) : 0;
    plates.set(a, now);
    let top = hy - 2 * px;
    if (now > 0.02) {
      placedScratch.push(plate);
      top = plate.y - 2 * px;
      tops.set(a, top);
      ctx.globalAlpha = now * a.alpha * 0.62;
      ctx.fillStyle = INK;
      ctx.fillRect(plate.x, plate.y, plate.w, plate.h);
      ctx.globalAlpha = now * a.alpha;
      if (acorn) {
        const ah = acorn.height * mark;
        ctx.drawImage(
          gpuCanvas(acorn),
          plate.x + 2 * px,
          plate.y + Math.round((plate.h - ah) / 2),
          acorn.width * mark,
          ah,
        );
      }
      write(ctx, name, plate.x + 3 * px + markW, plate.y + 2 * px, {
        px,
        colour: a.folk ? FOLK_COLOUR : a.you ? GOLD[2] : CREAM,
        shadow: false,
      });
    }
    if (!a.say) continue;
    const lines = linesOf(ctx, a, px);
    const size = bubbleSize(ctx, lines, px);
    const box: Box = {
      x: clamp(hx - Math.round(size.w / 2), pad, Math.max(pad, wide - size.w - pad)),
      y: top - size.h - 3 * px,
      w: size.w,
      h: size.h + 3 * px,
    };
    for (let tries = 0; tries < 4 && placedScratch.some((b) => touching(box, b, pad)); tries++)
      box.y -= size.h + 5 * px;
    box.y = Math.max(pad, box.y);
    placedScratch.push(box);
    ctx.globalAlpha = clamp(a.sayFor / 0.25, 0, 1);
    bubble(ctx, lines, box.x, box.y, px, hx);
  }
  ctx.globalAlpha = 1;
}

export function drawWords(ctx: Ctx, px: number, people: readonly Actor[]): void {
  show.sign = null;
  // Nothing is said in the dark between two places.
  if (G.dark > 0.5) return;
  const z = G.view.z;
  const cx = Math.round(G.cam.x);
  const cy = Math.round(G.cam.y);
  const wide = ctx.canvas.width;

  // The soft prompt by a place the member is standing at. Names and speech keep clear of it.
  const pl = show.promptT > 0.02 ? show.prompt : null;
  // With no key to use things, only what it is.
  const key = show.touch ? "Tap" : (TOWN_KEYS.name("use") ?? "");
  const sign: Box | null = pl
    ? (() => {
        const size = promptSize(ctx, key, pl.name, px);
        const x = clamp(
          Math.round((pl.prompt.x - cx) * z - size.w / 2),
          3 * px,
          Math.max(3 * px, wide - size.w - 3 * px),
        );
        return { x, y: Math.max(30 * px, Math.round((pl.prompt.y - cy) * z)), w: size.w, h: size.h };
      })()
    : null;
  if (sign) {
    show.sign = { x: cx + sign.x / z, y: cy + sign.y / z, w: sign.w / z, h: sign.h / z };
    signScratch.length = 1;
    signScratch[0] = sign;
  } else signScratch.length = 0;
  drawPeople(ctx, px, signScratch, people);

  ctx.imageSmoothingEnabled = false;
  for (const e of emoted) {
    if (e.a.away || e.a.alpha < 0.05) continue;
    const at = standingInto(e.a, scratchStand);
    const k = e.life / e.ttl;
    const icon = emotePicture(e.kind);
    const hx = Math.round((at.x - cx) * z);
    const head = Math.round((at.y - cy - hopOf(e.a) - headOf(e.a) - 3) * z);
    const y = Math.min(head, (tops.get(e.a) ?? head) - z) - (icon.height + Math.round(10 * k)) * z;
    ctx.globalAlpha = e.a.alpha * clamp((1 - k) / 0.3, 0, 1) * clamp(k / 0.08, 0, 1);
    ctx.drawImage(gpuCanvas(icon), hx - Math.floor(icon.width / 2) * z, y, icon.width * z, icon.height * z);
  }
  ctx.globalAlpha = 1;

  // Words that rise and fade.
  for (const f of floaters) {
    const lines = wrap(ctx, f.text, wide - 12 * px, px, true);
    ctx.globalAlpha = clamp((f.ttl - f.life) / 0.4, 0, 1);
    lines.forEach((line, i) => {
      const half = Math.round(widthOf(ctx, line, px, true) / 2) + 2 * px;
      const x = clamp(Math.round((f.x - cx) * z), half, Math.max(half, wide - half));
      const y = Math.round((f.y - cy) * z) + (i - lines.length) * 11 * px;
      write(ctx, line, x, y, { px, bold: true, colour: f.col, align: "center", edge: INK });
    });
  }
  ctx.globalAlpha = 1;

  if (pl && sign) {
    const bob = Math.round(Math.sin(G.t * 3)) * px;
    ctx.globalAlpha = show.promptT;
    prompt(ctx, key, pl.name, sign.x, sign.y + bob - Math.round((1 - show.promptT) * 3) * px, px);
    ctx.globalAlpha = 1;
  }
}

/**
 * The view closing in on a point, as a round hole in the dark with hard, blocky edges. `r` is the
 * hole's radius in canvas pixels and `block` the size of one of the scene's pixels.
 */
export function drawIris(ctx: Ctx, x: number, y: number, r: number, block: number): void {
  const wide = ctx.canvas.width;
  const tall = ctx.canvas.height;
  for (let y0 = 0; y0 < tall; y0 += block) {
    const dy = y0 + block / 2 - y;
    const half = Math.abs(dy) < r ? Math.sqrt(r * r - dy * dy) : 0;
    if (half <= 0) {
      ctx.fillStyle = INK;
      ctx.fillRect(0, y0, wide, block);
      continue;
    }
    const left = Math.floor((x - half) / block) * block;
    const right = Math.ceil((x + half) / block) * block;
    ctx.fillStyle = INK;
    ctx.fillRect(0, y0, left, block);
    ctx.fillRect(right, y0, wide - right, block);
    // A rim, like the edge of a doorway.
    ctx.fillStyle = SKY[1];
    ctx.fillRect(left, y0, block, block);
    ctx.fillRect(right - block, y0, block, block);
  }
}
