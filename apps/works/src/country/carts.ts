// Everyone's carts on the roads, through the world's camera. Leaf lists every member's routes as their yards last said
// them (`/v1/game/world/carts`: a held site, a town or another site of theirs, the road's length, the carts and when they
// began); your own are read from your state as it runs, so a route sent a moment ago is on the road at once. Each cart is
// where the rules' timetable puts it at Leaf's clock (`cartAtTime`), that share of the way along the world's quickest
// road from the site's gate to the town's square or the other site's gate (`route`, the way Leaf measured the route on):
// loaded going out, empty coming back, standing at the far end while its load comes off, and in a line by the gate waiting for its next. Close
// in, the yard's own cart (`art/cart.ts`), facing the nearest of eight ways and trotting; further out, a dot. Asked of
// Leaf every half minute, never a frame; a frame makes nothing new.

import { CART_PACE, cartAtTime, type CartPlace, type Route, routeSince, type Yard } from "@sequoia-leaf/factory";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";
import { along, type Edge, edgeLength, route, type World } from "@sequoia-leaf/world";

import { TILE } from "../art/belts.ts";
import { cartLook } from "../art/cart.ts";
import { ROLL, TURNS_A_SECOND } from "../art/trap.ts";
import { faceOf } from "../figure/trap-face.ts";
import { S } from "../state.ts";
import { type Camera, inWorld, toScreen } from "../view/camera.ts";
import { storage } from "../view/storage.ts";
import { artReads } from "./trap.ts";

/** A route's carts as the map draws them: from a held site to a town or another site (`to`), its road's length, carts, and when they began on Leaf's clock (ms). */
export interface CartRoute {
  readonly site: number;
  readonly town: number | null;
  readonly to: number | null;
  readonly length: number;
  readonly carts: number;
  readonly since: number;
}

/** The most routes kept, and the most carts drawn a frame, the nearest the middle of the view first. */
const KEPT = 512;
export const DRAWN = 64;
/** Tiles apart the carts waiting in a line by the gate stand, back along the road. */
const LINE = 3;
/** Tiles apart the carts standing at a square as their loads come off, side by side across the way they came in. */
const ABREAST = 2.5;
/** How many stand side by side before the next row. */
const ROW = 5;
/** Seconds a wheel takes to turn once at a cart's pace, as the yard's carts trot. */
const TURNS = Math.min((CART_PACE * TILE) / ROLL, TURNS_A_SECOND);

const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Leaf's list (`{ carts: [...] }`) as routes; one that does not read, or names no site, town or far site of the world, left out. */
export function heardCarts(w: World, body: unknown): CartRoute[] {
  const list = isRecord(body) && Array.isArray(body.carts) ? body.carts : [];
  const isSite = (v: unknown): v is number => whole(v) && w.sites.some((s) => s.id === v);
  const out: CartRoute[] = [];
  for (const r of list) {
    if (out.length >= KEPT) break;
    if (!isRecord(r) || !isSite(r.site) || !whole(r.length) || !whole(r.carts)) continue;
    if (typeof r.since !== "number" || !Number.isFinite(r.since)) continue;
    const town = whole(r.town) && w.towns[r.town] !== undefined ? r.town : null;
    const to = town === null && isSite(r.to) ? r.to : null;
    if (town === null && to === null) continue;
    out.push({ site: r.site, town, to, length: r.length, carts: r.carts, since: r.since });
  }
  return out;
}

/** Your own routes, from your state as it runs: each from its loading dock's site (`home` for the home's) to a town or its cart dock's site. */
export const ownCarts = (y: Yard, home: number): CartRoute[] =>
  y.routes.map((r: Route) => ({
    site: r.from ?? home,
    town: r.town,
    to: r.town === null ? (r.to ?? home) : null,
    length: r.length,
    carts: r.carts,
    since: routeSince(y, r.since),
  }));

/** A road from a site's gate to a town's square or another site's gate: its edges in order, each the way it is driven, where each begins along the road, and the whole length. */
interface Way {
  readonly edges: readonly Edge[];
  readonly flip: readonly boolean[];
  readonly from: Float64Array;
  readonly total: number;
}

/** Each road worked out once, by site and far end (null: no road joins them). */
const ways = new Map<string, Way | null>();
function wayOf(w: World, r: Pick<CartRoute, "site" | "town" | "to">): Way | null {
  const key = r.town === null ? `${r.site}>${r.to}` : `${r.site}:${r.town}`;
  const kept = ways.get(key);
  if (kept !== undefined) return kept;
  const s = w.sites.find((x) => x.id === r.site);
  const t = r.town === null ? w.sites.find((x) => x.id === r.to) : w.towns[r.town];
  const path = s === undefined || t === undefined ? null : route(w, s.node, t.node);
  let made: Way | null = null;
  if (path !== null && s !== undefined) {
    const edges: Edge[] = [];
    const flip: boolean[] = [];
    const from = new Float64Array(path.length);
    let node = s.node;
    let total = 0;
    path.forEach((i, k) => {
      const e = w.edges[i];
      if (e === undefined) return;
      edges.push(e);
      flip.push(e.b === node);
      from[k] = total;
      total += edgeLength(e);
      node = e.a === node ? e.b : e.a;
    });
    made = { edges, flip, from, total };
  }
  ways.set(key, made);
  return made;
}

/** Where a road is `s` tiles from the site's gate, and the way it heads toward the town there. */
function pointOn(way: Way, s: number): { x: number; y: number; heading: number } {
  const at = Math.max(0, Math.min(way.total, s));
  let k = way.edges.length - 1;
  while (k > 0 && (way.from[k] ?? 0) > at) k--;
  const e = way.edges[k];
  if (e === undefined) return { x: 0, y: 0, heading: 0 };
  const len = edgeLength(e);
  const into = at - (way.from[k] ?? 0);
  const p = along(e, way.flip[k] ? len - into : into);
  return { x: p.x, y: p.y, heading: way.flip[k] ? p.heading + Math.PI : p.heading };
}

/** A cart as a frame draws it: where, which of the eight ways it faces, its moment (0 standing, 1 and 2 trotting), whether loaded. */
interface Placed {
  x: number;
  y: number;
  face: number;
  moment: number;
  loaded: boolean;
  near: number;
}

/** Cart `c` of a route at Leaf's moment `nowMs`: on its road, at the square, or in the line by the gate; none where no road joins them. */
export function cartOn(w: World, r: CartRoute, c: number, nowMs: number): Omit<Placed, "near"> | null {
  const way = wayOf(w, r);
  if (way === null) return null;
  const at: CartPlace = cartAtTime(r, c, nowMs);
  // Waiting in the line by the gate, a cart stands back along the road behind the one loading.
  const p = pointOn(way, at.behind > 0 ? at.behind * LINE : at.along * way.total);
  const moving = at.stand === null && at.behind === 0;
  const heading = at.back ? p.heading + Math.PI : p.heading;
  // At the square, each stands in its own place, abreast of the others and back from the middle in rows.
  if (at.stand !== null && at.along === 1) {
    const across = ((c % ROW) - (ROW - 1) / 2) * ABREAST;
    const back = (1 + (Math.floor(c / ROW) % 3)) * ABREAST;
    p.x += -Math.sin(p.heading) * across - Math.cos(p.heading) * back;
    p.y += Math.cos(p.heading) * across - Math.sin(p.heading) * back;
  }
  const turned = (nowMs / 1000) * TURNS;
  return {
    x: p.x,
    y: p.y,
    face: faceOf(Math.atan2(Math.sin(heading), Math.cos(heading)), null),
    moment: moving ? 1 + (Math.floor(turned) % 2) : 0,
    loaded: !at.back,
  };
}

const held: { routes: readonly CartRoute[]; world: World | null } = { routes: [], world: null };

/** Leaf's list of everyone's routes to towns, kept for the frames to draw. */
export function heardAll(w: World, body: unknown): void {
  held.routes = heardCarts(w, body);
  held.world = w;
}

// ---------- drawing ----------

/** The atlas: every face, moment and load, a cell each, eight across; and each picture's size and spot in its cell. */
const CELLS = 8 * 3 * 2;
const ACROSS = 8;
interface Atlas {
  readonly canvas: HTMLCanvasElement;
  readonly cw: number;
  readonly ch: number;
  readonly sizes: readonly { readonly w: number; readonly h: number; readonly ax: number; readonly ay: number }[];
}
const cellOf = (face: number, moment: number, loaded: boolean): number => (face * 3 + moment) * 2 + (loaded ? 1 : 0);
const made: { atlas: Atlas | null } = { atlas: null };
function atlas(): Atlas {
  if (made.atlas !== null) return made.atlas;
  const look = cartLook();
  const all = look.frames.flatMap((byMoment) => byMoment.flatMap((pair) => [pair[0], pair[1]]));
  const cw = Math.max(...all.map((s) => s.c.width));
  const ch = Math.max(...all.map((s) => s.c.height));
  const { c, g } = makeCanvas(cw * ACROSS, ch * Math.ceil(CELLS / ACROSS));
  const sizes = all.map((s, k) => {
    g.drawImage(s.c, (k % ACROSS) * cw, Math.floor(k / ACROSS) * ch);
    return { w: s.c.width, h: s.c.height, ax: s.ax, ay: s.ay };
  });
  made.atlas = { canvas: c, cw, ch, sizes };
  return made.atlas;
}

const VS = `#version 300 es
in vec2 corner;
uniform vec4 rect;
uniform vec2 size;
out vec2 at;
void main() {
  at = corner;
  vec2 p = rect.xy + corner * rect.zw;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D art;
uniform vec4 cell;
uniform int mode;
out vec4 colour;
void main() {
  if (mode == 0) {
    vec4 c = texture(art, cell.xy + at * cell.zw);
    // The yard's dusk over the art, as the trap has it: half its light, a deep violet under.
    colour = vec4(c.rgb * 0.498 + vec3(16.0, 7.0, 25.0) / 255.0 * c.a, c.a);
  } else {
    // Far out, a dot: the cart's wood with a dark rim.
    float d = length((at - 0.5) * 2.0);
    if (d > 1.0) discard;
    colour = vec4(d > 0.62 ? vec3(0.1, 0.06, 0.12) : vec3(0.78, 0.55, 0.32), 1.0);
  }
}`;

interface OnCard {
  readonly program: WebGLProgram;
  readonly quad: WebGLVertexArrayObject;
  readonly art: WebGLTexture;
  readonly at: (name: string) => WebGLUniformLocation | null;
}
const cards = new WeakMap<WebGL2RenderingContext, OnCard>();
function shader(gl: WebGL2RenderingContext, p: WebGLProgram, type: number, src: string): void {
  const s = gl.createShader(type);
  if (s === null) throw new Error("no shader");
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (gl.getShaderParameter(s, gl.COMPILE_STATUS) !== true) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
  gl.attachShader(p, s);
}
/** Made on each card the first time a cart is drawn on it (a card lost and restored is a new context). */
function onCard(gl: WebGL2RenderingContext): OnCard {
  const kept = cards.get(gl);
  if (kept !== undefined) return kept;
  const program = gl.createProgram();
  shader(gl, program, gl.VERTEX_SHADER, VS);
  shader(gl, program, gl.FRAGMENT_SHADER, FS);
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) throw new Error(gl.getProgramInfoLog(program) ?? "");
  const quad = gl.createVertexArray();
  gl.bindVertexArray(quad);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const art = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, art);
  const premultiplied = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) === true;
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const image = atlas().canvas;
  storage(gl).buffers.carts = 32;
  storage(gl).textures.carts = image.width * image.height * 4;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const ready: OnCard = { program, quad, art, at: (name) => gl.getUniformLocation(program, name) };
  cards.set(gl, ready);
  return ready;
}

/** The nearest carts this frame, and the order they are drawn in: kept between frames, so a frame makes nothing new. */
const placed: Placed[] = Array.from({ length: DRAWN }, () => ({
  x: 0,
  y: 0,
  face: 0,
  moment: 0,
  loaded: false,
  near: 0,
}));
const order = new Int32Array(DRAWN);
const frame: { count: number; drawn: number } = { count: 0, drawn: 0 };
/** How far from the middle of the view the cart `k`th in the order is, squared. */
const near = (k: number): number => placed[order[k] ?? 0]?.near ?? 0;

/**
 * Every route's carts at Leaf's moment `nowMs`, the `DRAWN` nearest the middle of the view kept, whichever route they
 * ride: a nearer one takes the place of the furthest kept. Then the kept in order, the nearest first.
 */
function place(w: World, routes: readonly CartRoute[], cam: Camera, nowMs: number): void {
  let n = 0;
  let far = -1;
  for (const r of routes)
    for (let c = 0; c < r.carts; c++) {
      const at = cartOn(w, r, c, nowMs);
      if (at === null) continue;
      const d = (at.x - cam.x) ** 2 + (at.y - cam.y) ** 2;
      let slot = n;
      if (n === DRAWN) {
        if (d >= (placed[far]?.near ?? 0)) continue;
        slot = far;
      } else n++;
      const p = placed[slot];
      if (p === undefined) continue;
      p.x = at.x;
      p.y = at.y;
      p.face = at.face;
      p.moment = at.moment;
      p.loaded = at.loaded;
      p.near = d;
      // The furthest kept, once all are full: the one the next nearer cart takes the place of.
      if (n === DRAWN) {
        far = 0;
        for (let k = 1; k < DRAWN; k++) if ((placed[k]?.near ?? 0) > (placed[far]?.near ?? 0)) far = k;
      }
    }
  for (let k = 0; k < n; k++) order[k] = k;
  // The nearest first: a few passes of picking the least.
  for (let k = 0; k < n; k++) {
    let best = k;
    for (let m = k + 1; m < n; m++) if (near(m) < near(best)) best = m;
    const t = order[k] ?? 0;
    order[k] = order[best] ?? 0;
    order[best] = t;
  }
  frame.count = n;
}

function drawOn(gl: WebGL2RenderingContext, cam: Camera, w: number, h: number, screen: number): void {
  if (frame.count === 0) return;
  const c = onCard(gl);
  const a = atlas();
  const far = !artReads(screen);
  const px = far ? 0 : Math.max(1, Math.round(cam.scale / TILE));
  const dot = Math.max(6, Math.round(8 * (cam.scale / screen)));
  gl.viewport(0, 0, w, h);
  gl.useProgram(c.program);
  gl.bindVertexArray(c.quad);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, c.art);
  gl.uniform1i(c.at("art"), 0);
  gl.uniform2f(c.at("size"), w, h);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const [aw, ah] = [a.canvas.width, a.canvas.height];
  let drawn = 0;
  // The furthest first, so the nearest is drawn over them.
  for (let k = frame.count - 1; k >= 0; k--) {
    const p = placed[order[k] ?? 0];
    if (p === undefined) continue;
    const [fx, fy] = toScreen(cam, w, h, p.x, p.y);
    const [sx, sy] = [Math.round(fx), Math.round(fy)];
    const reach = far ? dot : a.cw * px;
    if (sx < -reach || sy < -reach || sx > w + reach || sy > h + reach) continue;
    drawn++;
    if (far) {
      gl.uniform1i(c.at("mode"), 1);
      gl.uniform4f(c.at("rect"), sx - dot / 2, sy - dot / 2, dot, dot);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      continue;
    }
    const k2 = cellOf(p.face, p.moment, p.loaded);
    const size = a.sizes[k2];
    if (size === undefined) continue;
    const [cx, cy] = [(k2 % ACROSS) * a.cw, Math.floor(k2 / ACROSS) * a.ch];
    gl.uniform1i(c.at("mode"), 0);
    gl.uniform4f(c.at("cell"), cx / aw, cy / ah, size.w / aw, size.h / ah);
    gl.uniform4f(c.at("rect"), sx - size.ax * px, sy - size.ay * px, size.w * px, size.h * px);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  frame.drawn = drawn;
}

/**
 * Everyone's carts on the roads to the towns, into the painter's frame: Leaf's list with your own (`own`, from the
 * site you hold) in place of what Leaf last heard of yours, each where its timetable has it at Leaf's moment `nowMs`.
 */
export function drawCarts(
  p: Painter,
  corner: Pt,
  nowMs: number,
  own: readonly CartRoute[],
  mine: readonly number[],
): void {
  const w = held.world;
  if (w === null) return;
  const routes = mine.length === 0 ? held.routes : [...held.routes.filter((r) => !mine.includes(r.site)), ...own];
  if (routes.length === 0) return;
  const screen = (S.view.z / S.view.dpr) * TILE;
  inWorld(p, corner, (gl, cam, fw, fh) => {
    place(w, routes, cam, nowMs);
    drawOn(gl, cam, fw, fh, screen);
  });
}

/** How many routes are kept, and how many carts the last frame drew: for a review page. */
export const cartsShown = (): { routes: number; drawn: number } => ({ routes: held.routes.length, drawn: frame.drawn });
