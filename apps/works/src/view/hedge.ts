/**
 * A hedgerow along a line between tiles, in the woods' colours: round a site's outline in the country (`Hedges`), and
 * where a yard on its site meets the ground it has not cleared (`view/yard-ground.ts`, and `art/ground.ts` on the
 * CPU). The line is the half-way line between tiles' middles, so the tiles' steps are a smooth line; the row is bushes
 * on the open side of it, about a tile deep: one an 8-pixel cell where the cell's bush falls in the row (`bushOf`),
 * with gaps, a tree now and then, each lit from the north-west over a dark foot, its shade on the ground to its
 * south-east. A bush's row is read from the four tiles round its foot (`Row`): how near the side the row bounds each
 * is (1 on it, a half beside it, else 0) and which may hold a bush. The bushes are placed on the CPU, a cell at a time
 * near the line (`placeBushes`); the card draws each as an instance, shades first, then the bushes in the cells' order
 * (a later one in front), so a pixel with no bush on it costs nothing; the CPU floor (`YardBushes`) the same bushes.
 */

import { type Land, NONE } from "@sequoia-leaf/factory";
import { BARK, GREEN } from "@sequoia-leaf/kit/palette.ts";
import { hash, vnoise } from "@sequoia-leaf/kit/util.ts";
import { SIZE } from "@sequoia-leaf/world";

import { DEEP } from "../art/pal.ts";
import { WOODS } from "../art/woods.ts";
import type { Cleared } from "../ground-source.ts";
import type { Camera } from "./camera.ts";
import { storage } from "./storage.ts";

const rgb = (hex: string): string =>
  `vec3(${[1, 3, 5].map((i) => (Number.parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(5)).join(", ")})`;

/** How dark a bush's shade leaves the ground under it: its alpha over black. */
const SHADE_ALPHA = 0.28;
/** Art pixels a side of the cells that hold a bush each. */
export const CELL = 8;
/** A bush's radius: the least, and how much more at most. */
const BUSH = { r: 5.5, more: 2 } as const;
/** A tree's crown: its radius, and how far over its foot it stands. */
const TREE = { r: 7.5, up: 7 } as const;
/** How far out from the line a bush's foot may stand, in art pixels: the row about a tile deep. */
const OUT = 19;

/** A bush's pixels, on the card: after the ground's hand (`GROUND_ART`). Stage 0 its shade, stage 1 the bush; false where it has none. */
export const HEDGE_PAINT = `const vec3 WOODS[4] = vec3[4](${WOODS.map(rgb).join(", ")});
bool bushPaint(ivec2 a, vec2 c, vec2 crown, float rr, bool tree, int stage, out vec4 col) {
  vec2 p = vec2(a) + 0.5;
  vec2 q = p - crown;
  float e = length(q) / rr;
  if (stage == 0) {
    col = vec4(0.0, 0.0, 0.0, ${SHADE_ALPHA});
    return length(q - 2.0) < rr;
  }
  if (e < 1.0) {
    float leaf = hash(a.x >> 1, a.y >> 1, 133 + int(tree));
    float lit = -(q.x + q.y * 1.2) / rr + (leaf - 0.5) * 0.6;
    vec3 k = e > 0.86 && q.x + q.y > 0.0 ? DEEP[0]
      : q.y > rr * 0.6 ? WOODS[1]
      : lit > 0.5 ? (leaf > 0.75 ? GREEN[3] : GREEN[2])
      : lit > 0.0 ? GREEN[1]
      : lit > -0.45 ? WOODS[0] : WOODS[2];
    col = vec4(k, 1.0);
    return true;
  }
  if (tree && abs(p.x - c.x) < 1.5 && p.y > crown.y && p.y < c.y + 1.0) {
    col = vec4(p.x < c.x ? BARK[2] : BARK[0], 1.0);
    return true;
  }
  return false;
}`;

/** What a vertex shader of bushes hands its fragments: the bush. */
export const BUSH_OUT = `flat out vec2 foot;
flat out vec2 mid;
flat out float radius;
flat out float treed;`;
export const BUSH_IN = BUSH_OUT.replaceAll("flat out", "flat in");
/**
 * In a vertex shader: the instance's bush (`placed`: its foot and its crown's middle; `shape`: its crown's radius
 * and 1 for a tree) handed on, `art` the corner of the box its shade (stage 0) or itself and its trunk (stage 1) may
 * cover, a pixel more each way, that this vertex is at.
 */
export const BUSH_VERTEX = `in vec4 placed;
in vec2 shape;
vec2 bushVertex(vec2 corner, int stage) {
  foot = placed.xy;
  mid = placed.zw;
  radius = shape.x;
  treed = shape.y;
  vec4 bd = stage == 0 ? vec4(mid + 1.0 - radius, mid + 3.0 + radius)
    : vec4(mid - radius - 1.0, mid.x + radius + 1.0, max(mid.y + radius + 1.0, foot.y + 2.0));
  return mix(bd.xy, bd.zw, corner);
}`;

/** How many cells past a frame's edge may have a bush reaching into it: a crown, a trunk or a shade. */
const REACH = 2;
/** Floats a placed bush (`placeBushes`): its foot, its crown's middle, its crown's radius, 1 for a tree. */
export const PLACED = 6;
/**
 * The bushes of a box of art pixels (`x0`, `y0` to `x1`, `y1`) and those round it reaching into it, a cell row after
 * another (`PLACED` floats each): of the cells on a tile within one of the tiles beside the side the row bounds, not on
 * it. A bush stands on open ground within a tile and a bit of the line, so no other cell holds one.
 */
export function placeBushes(x0: number, y0: number, x1: number, y1: number, row: Row): Float32Array {
  const [cx0, cy0, cx1, cy1] = [
    Math.floor(x0 / CELL) - REACH,
    Math.floor(y0 / CELL) - REACH,
    Math.floor(x1 / CELL) + REACH,
    Math.floor(y1 / CELL) + REACH,
  ];
  const per = 16 / CELL;
  const [tx0, ty0] = [Math.floor(cx0 / per) - 1, Math.floor(cy0 / per) - 1];
  const [tw, th] = [Math.floor(cx1 / per) + 2 - tx0, Math.floor(cy1 / per) + 2 - ty0];
  const near = new Uint8Array(tw * th);
  for (let ty = 0; ty < th; ty++)
    for (let tx = 0; tx < tw; tx++)
      if (row.sideAt(tx0 + tx, ty0 + ty) === 0.5)
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++)
            if (tx + dx >= 0 && ty + dy >= 0 && tx + dx < tw && ty + dy < th) near[(ty + dy) * tw + tx + dx] = 1;
  const out: number[] = [];
  for (let cy = cy0; cy <= cy1; cy++)
    for (let cx = cx0; cx <= cx1; cx++) {
      const [tx, ty] = [Math.floor(cx / per), Math.floor(cy / per)];
      if (near[(ty - ty0) * tw + tx - tx0] !== 1 || row.sideAt(tx, ty) === 1) continue;
      const b = bushOf(cx, cy, row);
      if (b) out.push(b.cx, b.cy, b.mx, b.my, b.rr, b.tree ? 1 : 0);
    }
  return Float32Array.from(out);
}

/** How many buffers the bushes are sent to by turns: more than the tiles a frame makes, so none the card may still be reading is written. */
const RING = 16;

/** Bushes on the card: the quad's corners at 0, and each instance's bush at 1 and 2 (`placed`, `shape`). */
export class Bushes {
  readonly #gl: WebGL2RenderingContext;
  /** Vertex arrays, each with its own buffer of bushes, used by turns. */
  readonly #ring: readonly { readonly vao: WebGLVertexArrayObject; readonly buf: WebGLBuffer }[];
  #next = 0;

  readonly #bytes: number[];
  constructor(gl: WebGL2RenderingContext, slot: "hedges" | "bushes" = "hedges") {
    this.#bytes = storage(gl)[slot];
    this.#bytes.length = 0;
    // Each ring shares a single four-corner quad.
    this.#bytes[RING] = 32;
    this.#gl = gl;
    const corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.#ring = Array.from({ length: RING }, () => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      for (const [at, n, off] of [
        [1, 4, 0],
        [2, 2, 16],
      ] as const) {
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, n, gl.FLOAT, false, PLACED * 4, off);
        gl.vertexAttribDivisor(at, 1);
      }
      return { vao, buf };
    });
    gl.bindVertexArray(null);
  }

  /**
   * `placed` (`placeBushes`) drawn over what is there, as the painter lays its own (premultiplied): the shades, then
   * the bushes, `stage` telling the program which. Leaves no vertex array bound; the painter sets its blending again
   * after a custom draw.
   */
  draw(placed: Float32Array, stage: (n: number) => void): void {
    const gl = this.#gl;
    if (placed.length === 0) return;
    this.#bytes[this.#next] = placed.byteLength;
    const r = this.#ring[this.#next];
    this.#next = (this.#next + 1) % RING;
    if (r === undefined) return;
    gl.bindVertexArray(r.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.buf);
    gl.bufferData(gl.ARRAY_BUFFER, placed, gl.DYNAMIC_DRAW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const n of [0, 1]) {
      stage(n);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, placed.length / PLACED);
    }
    gl.bindVertexArray(null);
  }
}

const countryV = (light: string): string => `#version 300 es
precision highp float;
precision highp int;
in vec2 corner;
uniform sampler2D height;
uniform vec2 centre;
uniform float scale;
uniform vec2 size;
uniform int stage;
${BUSH_OUT}
/** How the hills light the bush, at its foot, as the woods' trees are lit. */
flat out float hills;
const float N = ${SIZE}.0;
${light}
${BUSH_VERTEX}
void main() {
  vec2 art = bushVertex(corner, stage);
  hills = lightAt(foot / 16.0);
  vec2 s = (art / 16.0 - centre) * scale + size * 0.5;
  gl_Position = vec4(s.x / size.x * 2.0 - 1.0, 1.0 - s.y / size.y * 2.0, 0.0, 1.0);
}`;

const countryF = (art: string, world: string): string => `#version 300 es
precision highp float;
precision highp int;
uniform vec2 centre;
uniform float scale;
uniform vec2 size;
uniform int stage;
out vec4 colour;
${BUSH_IN}
flat in float hills;
const float N = ${SIZE}.0;
${art}
${HEDGE_PAINT}
void main() {
${world}
  ivec2 a = ivec2(floor(w * 16.0 + 4.0 / scale));
  vec4 col;
  if (!bushPaint(a, foot, mid, radius, treed > 0.5, stage, col)) discard;
  colour = stage == 0 ? col : vec4(col.rgb * hills, 1.0);
}`;

/** Grounds no hedgerow's bush stands on: woods (they are the row's edge there), stone, water, a way, sand, shallows, rock, a face. */
const NO_BUSH = new Set([1, 3, 4, 5, 6, 7, 9, 10]);

/** The country's tiles as its rows read them: a tile's ground byte (undefined where the page holds none) and site (0 on none). */
export interface TileBytes {
  readonly ground: (tx: number, ty: number) => number | undefined;
  readonly site: (tx: number, ty: number) => number;
}

/** A square of bytes from the world's corner, `side` tiles a side, as the rows read it (none past it). */
export const squareBytes = (ground: Uint8Array, sites: Uint8Array, side: number): TileBytes => {
  const inside = (tx: number, ty: number): boolean => tx >= 0 && ty >= 0 && tx < side && ty < side;
  return {
    ground: (tx, ty) => (inside(tx, ty) ? ground[ty * side + tx] : undefined),
    site: (tx, ty) => (inside(tx, ty) ? (sites[ty * side + tx] ?? 0) : 0),
  };
};

/** The country's tiles for its rows: 1 on a site, a half beside one (a site's tile among its eight neighbours), a bush on open ground off the sites. */
export function countryRow(tiles: TileBytes): Row {
  const site = (tx: number, ty: number): boolean => tiles.site(tx, ty) !== 0;
  const beside = (tx: number, ty: number): boolean =>
    site(tx - 1, ty - 1) ||
    site(tx, ty - 1) ||
    site(tx + 1, ty - 1) ||
    site(tx - 1, ty) ||
    site(tx + 1, ty) ||
    site(tx - 1, ty + 1) ||
    site(tx, ty + 1) ||
    site(tx + 1, ty + 1);
  return {
    sideAt: (tx, ty) => (tiles.ground(tx, ty) === undefined ? 0 : site(tx, ty) ? 1 : beside(tx, ty) ? 0.5 : 0),
    openAt: (tx, ty) => {
      const g = tiles.ground(tx, ty);
      return g !== undefined && !site(tx, ty) && !NO_BUSH.has(g & 15);
    },
  };
}

/** The country's hedgerows round its sites on a card: drawn over its ground close in, as its woods are. */
export class Hedges {
  readonly #gl: WebGL2RenderingContext;
  readonly program: WebGLProgram;
  readonly #bushes: Bushes;
  readonly #row: Row;

  /**
   * `art` is the ground's hand (`GROUND_ART`), `light` its `lightAt`, `world` puts the world point under a fragment in
   * `w` (`WORLD_POINT`); `tiles` are the country's bytes, which say where the rows run.
   */
  constructor(
    gl: WebGL2RenderingContext,
    made: (vs: string, fs: string) => WebGLProgram,
    shaders: { readonly art: string; readonly light: string; readonly world: string },
    tiles: TileBytes,
  ) {
    this.#gl = gl;
    this.program = made(countryV(shaders.light), countryF(shaders.art, shaders.world));
    this.#bushes = new Bushes(gl);
    this.#row = countryRow(tiles);
  }

  /** The hedgerows over a frame `w` by `h` pixels seen by `cam`, the height on unit 2. Leaves no vertex array bound. */
  draw(cam: Camera, w: number, h: number): void {
    const gl = this.#gl;
    const p = this.program;
    const span = (c: number, n: number): [number, number] => [
      (c - n / 2 / cam.scale) * 16,
      (c + n / 2 / cam.scale) * 16,
    ];
    const [[x0, x1], [y0, y1]] = [span(cam.x, w), span(cam.y, h)];
    const placed = placeBushes(x0, y0, x1, y1, this.#row);
    if (placed.length === 0) return;
    gl.useProgram(p);
    const at = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(p, name);
    gl.uniform2f(at("centre"), cam.x, cam.y);
    gl.uniform1f(at("scale"), cam.scale);
    gl.uniform2f(at("size"), w, h);
    gl.uniform1i(at("height"), 2);
    this.#bushes.draw(placed, (stage) => gl.uniform1i(at("stage"), stage));
  }
}

/** A bush on the CPU, as `bushOf` makes it; null for a cell with none. */
interface Bush {
  readonly cx: number;
  readonly cy: number;
  readonly mx: number;
  readonly my: number;
  readonly rr: number;
  readonly tree: boolean;
}

const mix = (p: number, q: number, t: number): number => p + (q - p) * t;

/** A drawer's tiles for the row: how near the side it bounds each is, and which may hold a bush. */
export interface Row {
  readonly sideAt: (tx: number, ty: number) => number;
  readonly openAt: (tx: number, ty: number) => boolean;
}

/** `outAt` on the CPU. */
function outAt(row: Row, px: number, py: number): number {
  const [gx, gy] = [px / 16 - 0.5, py / 16 - 0.5];
  const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
  const [ux, uy] = [gx - ix, gy - iy];
  const top = mix(row.sideAt(ix, iy), row.sideAt(ix + 1, iy), ux);
  const bottom = mix(row.sideAt(ix, iy + 1), row.sideAt(ix + 1, iy + 1), ux);
  return (0.75 - mix(top, bottom, uy)) * 32;
}

function inRow(row: Row, cx: number, cy: number, r: number): boolean {
  const d = outAt(row, cx, cy);
  return d >= r - 1 && d <= OUT && row.openAt(Math.floor(cx / 16), Math.floor(cy / 16));
}

/** `bushOf` on the CPU. */
function bushOf(ccx: number, ccy: number, row: Row): Bush | null {
  const r = BUSH.r + BUSH.more * hash(ccx, ccy, 142);
  const [cx, cy] = [ccx * CELL + 1 + 6 * hash(ccx, ccy, 143), ccy * CELL + 1 + 6 * hash(ccx, ccy, 144)];
  if (vnoise(ccx / 3, ccy / 3, 141) < 0.18 || !inRow(row, cx, cy, r)) return null;
  const tree = hash(ccx, ccy, 145) > 0.93 && inRow(row, cx, cy - TREE.up, TREE.r);
  return tree ? { cx, cy, mx: cx, my: cy - TREE.up, rr: TREE.r, tree } : { cx, cy, mx: cx, my: cy, rr: r, tree };
}

/** `bushPaint` stage 1 on the CPU: the bush's colour at art pixel (`x`, `y`), or null. */
function bushColour(b: Bush, x: number, y: number): string | null {
  const [px, py] = [x + 0.5, y + 0.5];
  const [qx, qy] = [px - b.mx, py - b.my];
  const e = Math.hypot(qx, qy) / b.rr;
  if (e < 1) {
    const leaf = hash(x >> 1, y >> 1, 133 + Number(b.tree));
    const lit = -(qx + qy * 1.2) / b.rr + (leaf - 0.5) * 0.6;
    if (e > 0.86 && qx + qy > 0) return DEEP[0];
    if (qy > b.rr * 0.6) return WOODS[1];
    if (lit > 0.5) return leaf > 0.75 ? GREEN[3] : GREEN[2];
    if (lit > 0) return GREEN[1];
    return lit > -0.45 ? WOODS[0] : WOODS[2];
  }
  if (b.tree && Math.abs(px - b.cx) < 1.5 && py > b.my && py < b.cy + 1) return px < b.cx ? BARK[2] : BARK[0];
  return null;
}

/** These two maps cover the entire land. A zoom can ask for hundreds of parts of the
 * same floor at once. Keep only the last clearing, never the lane or individual bushes. */
interface Hedge {
  readonly cleared: boolean[];
  readonly outside: boolean;
  readonly near: Uint8Array;
  readonly reach: Uint8Array;
}
const hedges = new WeakMap<Land, Hedge>();

function hedgeOf(land: Land, cleared: Cleared): Hedge {
  const last = hedges.get(land);
  // The same function can read new ownership as clearing finishes. Include
  // NONE, the tiles outside all the plots, alongside the plots themselves.
  const outside = cleared(NONE);
  if (last && last.outside === outside && last.cleared.every((was, i) => was === cleared(i))) return last;
  const mask = land.plots.map((p) => cleared(p.plot));
  const near = nearCleared(land, (plot) => (plot === NONE ? outside : mask[plot] === true));
  const next = { cleared: mask, outside, near, reach: within(near, land.w, land.h, 4) };
  hedges.set(land, next);
  return next;
}

/** The bushes of a yard's land on its site, made as they are first asked for, by cell. */
export class YardBushes {
  readonly #cells = new Map<number, Bush | null>();
  readonly #row: Row;
  /** By tile: whether cleared ground is within 4 tiles, so a bush can reach it at all. */
  readonly #near: Uint8Array;
  readonly #w: number;
  readonly #h: number;

  constructor(land: Land, cleared: Cleared, lane?: Uint8Array) {
    const { near, reach } = hedgeOf(land, cleared);
    [this.#w, this.#h] = [land.w, land.h];
    this.#near = reach;
    this.#row = yardRow(land, near, lane);
  }

  #bush(ccx: number, ccy: number): Bush | null {
    const key = ccy * 65536 + ccx;
    let b = this.#cells.get(key);
    if (b === undefined) this.#cells.set(key, (b = bushOf(ccx, ccy, this.#row)));
    return b;
  }

  /**
   * Art pixel (`x`, `y`) of a floor whose pixel there is `under` (ABGR; 0 where the country shows): as the card lays
   * the bushes over it, the shades of all that reach it, then the last bush in the cells' order that covers it.
   */
  over(x: number, y: number, under: number): number {
    const [tx, ty] = [Math.floor(x / 16), Math.floor(y / 16)];
    if (tx < 0 || ty < 0 || tx >= this.#w || ty >= this.#h || this.#near[ty * this.#w + tx] === 0) return under;
    const [cellX, cellY] = [Math.floor(x / CELL), Math.floor(y / CELL)];
    let col: string | null = null;
    let shades = 0;
    for (let dy = -REACH; dy <= REACH; dy++)
      for (let dx = -REACH; dx <= REACH; dx++) {
        const b = this.#bush(cellX + dx, cellY + dy);
        if (b === null) continue;
        if (Math.hypot(x + 0.5 - b.mx - 2, y + 0.5 - b.my - 2) < b.rr) shades++;
        col = bushColour(b, x, y) ?? col;
      }
    if (col !== null) return packHex(col);
    return shades === 0 ? under : shaded(under, shades);
  }
}

/** A yard's tiles for its rows (`nearCleared`'s `near`): a bush on dry ground it has not cleared, and none on its lane (`lane`, by tile), which goes through the hedge. */
export function yardRow(land: Land, near: Uint8Array, lane?: Uint8Array): Row {
  const on = (tx: number, ty: number): boolean => tx >= 0 && ty >= 0 && tx < land.w && ty < land.h;
  return {
    sideAt: (tx, ty) => (on(tx, ty) ? (near[ty * land.w + tx] ?? 0) * 0.5 : 0),
    openAt: (tx, ty) =>
      on(tx, ty) &&
      near[ty * land.w + tx] !== 2 &&
      land.water[ty * land.w + tx] === 0 &&
      lane?.[ty * land.w + tx] !== 1,
  };
}

/** A colour as the CPU floor packs it (ABGR). */
const packHex = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return (0xff000000 | ((b ?? 0) << 16) | ((g ?? 0) << 8) | (r ?? 0)) >>> 0;
};
/** A pixel (ABGR) with `n` shades laid over it, as the card blends each: black at `SHADE_ALPHA` over what is there. */
function shaded(px: number, n: number): number {
  const keep = 1 - Math.round(SHADE_ALPHA * 255) / 255;
  let [r, g, b, a] = [px & 255, (px >>> 8) & 255, (px >>> 16) & 255, px >>> 24];
  for (let k = 0; k < n; k++) {
    r = Math.round(r * keep);
    g = Math.round(g * keep);
    b = Math.round(b * keep);
    a = Math.round(SHADE_ALPHA * 255 + a * keep);
  }
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

/** By tile: 1 where any of `near` is not 0 within `k` tiles across and down. */
function within(near: Uint8Array, w: number, h: number, k: number): Uint8Array {
  const across = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let d = -k; d <= k; d++)
        if (x + d >= 0 && x + d < w && (near[y * w + x + d] ?? 0) > 0) {
          across[y * w + x] = 1;
          break;
        }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let d = -k; d <= k; d++)
        if (y + d >= 0 && y + d < h && across[(y + d) * w + x] === 1) {
          out[y * w + x] = 1;
          break;
        }
  return out;
}

/** Each tile's nearness to cleared ground, as the hedgerow reads it: 2 cleared, 1 beside or corner to corner with it, else 0. */
export function nearCleared(land: Land, cleared: Cleared): Uint8Array {
  const { w, h } = land;
  const on = Uint8Array.from(land.plot, (p) => (cleared(p) ? 1 : 0));
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (on[y * w + x] === 1) {
        out[y * w + x] = 2;
        continue;
      }
      for (let dy = -1; dy <= 1 && out[y * w + x] === 0; dy++)
        for (let dx = -1; dx <= 1; dx++)
          if (x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h && on[(y + dy) * w + x + dx] === 1)
            out[y * w + x] = 1;
    }
  return out;
}
