// The map's marks in world tiles, drawn into the painter's frame (`inWorld`): each marked site's outline as sites.png has it, never its box.
// A held home is hatched in its holder's colour (`hatch`): lines across it, each with a dark shadow so it reads on any
// land and to any eye, and a dark line round its edge.

import { SIZE } from "@sequoia-leaf/world";
import { REGION } from "@sequoia-leaf/world/regions";

import type { Camera } from "../view/camera.ts";
import { program, type SiteTiles } from "../view/country.ts";
import { steady } from "../view/kept-below.ts";
import { storage } from "../view/storage.ts";
import { WIDE_BLOCK } from "./colours.ts";

/** A site's mark: its box and its place in `sites` (sites.png names it so), a wash over its tiles and an edge round them. */
export interface SiteMark {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Its region, its place in that region's sites (sites.png names it so, plus 1), and its place in the world's. */
  readonly region: number;
  readonly place: number;
  readonly at: number;
  /** Premultiplied by its alpha, as the painter blends; a wash of 0 alpha is none. */
  readonly wash: readonly [number, number, number, number];
  readonly edge: readonly [number, number, number, number];
  /** The edge's width in screen pixels, just outside the outline. */
  readonly px: number;
  /** Hatched in the edge's colour instead of washed: over the whole site, or a band of it just inside the edge. */
  readonly hatch?: "over" | "band";
}

/**
 * Where a frame `w` by `h` pixels through `cam` starts on the hatching: the world point at a pixel's middle, its two
 * axes summed at the scale, is that pixel's whole place plus this; computed exactly here, where the card's floats would
 * round a sum that falls on a whole number either way: the exact sum's whole part, as main's floats give it wherever
 * they are exact (a camera on whole pixels at a whole tile, the scale a power of two). Where they are not, main put the
 * stripes either side of a tie by its floats' error; here they are always where the exact sum puts them.
 */
export function hatchOrigin(cam: Camera, w: number, h: number): number {
  // On the tiles' pixels as the kept tiles below 8 pixels a tile are (`steady`): the same sums, frame and tile.
  const bx = steady(cam.x * cam.scale - w / 2);
  const by = steady(cam.y * cam.scale - h / 2);
  const nx = Math.floor(bx);
  const ny = Math.floor(by);
  return nx + ny + 1 + Math.floor(bx - nx + (by - ny));
}

/** A held home's hatching, in the frame's pixels: a line of its colour and the line's shadow every `period` pixels, and how far in from its edge a band of it reaches. */
export interface Hatching {
  readonly period: number;
  readonly line: number;
  readonly shadow: number;
  readonly band: number;
}

const VS = `#version 300 es
in vec2 corner;
in vec4 box;
in vec4 wash;
in vec4 edge;
in vec4 which;
in float hatched;
uniform vec3 cam;
uniform vec2 size;
out vec2 w;
flat out vec4 washC;
flat out vec4 edgeC;
flat out vec4 site;
flat out float hatchedF;
void main() {
  // The box and the edge's width round it (and a hatched one's dark line), so the edge outside the outline is in it at every scale.
  float t = (which.y + (hatched > 0.5 ? 1.0 : 0.0)) / cam.z;
  w = box.xy - t + corner * (box.zw + 2.0 * t);
  vec2 s = (w - cam.xy) * cam.z / (size * 0.5);
  gl_Position = vec4(s.x, -s.y, 0.0, 1.0);
  washC = wash;
  edgeC = edge;
  site = which;
  hatchedF = hatched;
}`;
/**
 * On the site's own tiles its wash, or its hatching (over it all; with \`band\`, only within the band of its edge); off
 * them, its edge where one of its tiles is within the edge's width on the screen across or down, and round a hatched
 * one's edge a dark line. The band is its own program: a software renderer runs every branch for every pixel, so a band
 * test in the one program cost every mark its reads.
 */
const FS = (band: boolean): string => `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D sites;
uniform float scale;
/** The window the card holds sites.png in (\`view/country.ts\`): its north-west square, and each slot's region (-1 none). */
uniform ivec2 win;
uniform ivec4 regions;
/** Past the window, each block's site (its place in the world's sites plus 1) over the extent, once made. */
uniform highp usampler2D wideSites;
uniform bool wideOn;
uniform vec4 extent;
/** The hatching: its period, its line, the line's shadow and the band, in the frame's pixels. */
uniform vec4 hatch;
/**
 * The frame's pixels as whole pixels of the world at its scale: its first pixel's (\`hatchOrigin\`, both axes summed,
 * as the hatching reads them) and its size, so each pixel's place in the hatching is a whole number, the same for a
 * frame and for a kept tile that holds the same pixel.
 */
uniform float hatchOrigin;
uniform vec2 frame;
in vec2 w;
flat in vec4 washC;
flat in vec4 edgeC;
flat in vec4 site;
flat in float hatchedF;
out vec4 colour;
/** The ink of the Works' words (\`INK\`), at a little over half, premultiplied. */
const vec4 SHADOW = vec4(0.102, 0.059, 0.118, 1.0) * 0.6;
bool ours(vec2 p) {
  ivec2 c = ivec2(floor(p / ${REGION}.0));
  ivec2 d = c - win;
  int held = d.x < 0 || d.y < 0 || d.x > 1 || d.y > 1 ? -1 : regions[(c.x & 1) + 2 * (c.y & 1)];
  if (held >= 0) return held == int(site.z) && texelFetch(sites, ivec2(floor(p)) & ivec2(${SIZE - 1}), 0).r == uint(site.x);
  // Past the window, the block's site: a site is a few pixels across out there.
  ivec2 b = ivec2(floor((p - extent.xy) / ${WIDE_BLOCK}.0));
  ivec2 n = ivec2(extent.zw) / ${WIDE_BLOCK};
  if (!wideOn || b.x < 0 || b.y < 0 || b.x >= n.x || b.y >= n.y) return false;
  return texelFetch(wideSites, b, 0).r == uint(site.w);
}
/** Whether the tile \`px\` pixels from \`p\` across or down is not the site's: \`p\` is within that of its edge. */
bool nearEdge(vec2 p, float px) {
  float d = px / scale;
  return !ours(p + vec2(d, 0.0)) || !ours(p - vec2(d, 0.0)) || !ours(p + vec2(0.0, d)) || !ours(p - vec2(0.0, d));
}
const bool BAND = ${band};
void main() {
  bool hatched = hatchedF > 0.5;
  if (ours(w)) {
    if (hatched) {
      // Lines down to the left, held to the land as it pans; a line, then its shadow, then the land. Counted in whole
      // pixels: the world point's own sum lands on whole numbers where the camera sits on whole pixels, and its rounding
      // there is the frame's and not the same in a kept tile.
      float at = mod(hatchOrigin + floor(gl_FragCoord.x) + floor(frame.y - gl_FragCoord.y), hatch.x);
      if (at >= hatch.y + hatch.z || (BAND && !nearEdge(w, hatch.w))) discard;
      colour = at < hatch.y ? edgeC : SHADOW;
      return;
    }
    if (washC.a == 0.0) discard;
    colour = washC;
    return;
  }
  float rings = site.y + (hatched ? 1.0 : 0.0);
  for (float k = 1.0; k <= 4.0; k++) {
    if (k > rings) break;
    float d = k / scale;
    if (ours(w + vec2(d, 0.0)) || ours(w - vec2(d, 0.0)) || ours(w + vec2(0.0, d)) || ours(w - vec2(0.0, d))) {
      colour = k > site.y ? SHADOW : edgeC;
      return;
    }
  }
  discard;
}`;

/** A vertex array with its own buffer of the marks. Two, sent to by turns: one the card may still be reading is never written. */
interface Held {
  readonly vao: WebGLVertexArrayObject;
  readonly buf: WebGLBuffer;
}
/** A program and the marks it draws. */
interface Pass {
  readonly slot: number;
  readonly p: WebGLProgram;
  readonly held: readonly [Held, Held];
  /** The marks last sent (the list, and its floats), and which of the two buffers holds them. */
  sent: { marks: readonly SiteMark[] | null; v: Float32Array; at: 0 | 1 };
}
/** Every mark but the banded ones, and the banded (\`SiteMark.hatch\`); and the last list of marks split between them. */
interface Made {
  readonly plain: Pass;
  readonly band: Pass;
  split: { all: readonly SiteMark[]; plain: readonly SiteMark[]; band: readonly SiteMark[] } | null;
}
/** Who draws the marks: the frame (`live`), or the country's kept tiles they are painted into (`bake`), each with buffers of its own. */
export type MarksUse = "live" | "bake";
const made = new WeakMap<WebGL2RenderingContext, Map<MarksUse, Made>>();
/** The two programs and the quad's corners, made once a card for every use. */
type Programs = { readonly plain: WebGLProgram; readonly band: WebGLProgram; readonly corners: WebGLBuffer };
const programs = new WeakMap<WebGL2RenderingContext, Programs>();
/** Floats an instance: box 4, wash 4, edge 4, its site's byte in sites.png, its edge's width, its region and its place in the world's, and whether it is hatched. */
const STRIDE = 17;

function held(gl: WebGL2RenderingContext, p: WebGLProgram, corners: WebGLBuffer): Held {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  const corner = gl.getAttribLocation(p, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  for (const [name, n, off] of [
    ["box", 4, 0],
    ["wash", 4, 4],
    ["edge", 4, 8],
    ["which", 4, 12],
    ["hatched", 1, 16],
  ] as const) {
    const at = gl.getAttribLocation(p, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, n, gl.FLOAT, false, STRIDE * 4, off * 4);
    gl.vertexAttribDivisor(at, 1);
  }
  gl.bindVertexArray(null);
  return { vao, buf };
}

/** Ask for the two programs before the first step that draws marks. The first attribute read waits for the link. */
export function sendMarks(gl: WebGL2RenderingContext): Programs {
  let shared = programs.get(gl);
  if (shared === undefined) {
    storage(gl).buffers.marks = 32;
    const corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    shared = { plain: program(gl, VS, FS(false)), band: program(gl, VS, FS(true)), corners };
    programs.set(gl, shared);
  }
  return shared;
}

function make(gl: WebGL2RenderingContext, use: MarksUse): Made {
  const { corners, plain, band } = sendMarks(gl);
  // Two buffers per pass, two passes per use. Only the corners are shared.
  const first = use === "live" ? 0 : 4;
  const pass = (p: WebGLProgram, slot: number): Pass => {
    const sent = { marks: null, v: new Float32Array(0), at: 0 as const };
    return { p, slot, held: [held(gl, p, corners), held(gl, p, corners)], sent };
  };
  const m: Made = { plain: pass(plain, first), band: pass(band, first + 2), split: null };
  const uses = made.get(gl) ?? new Map<MarksUse, Made>();
  uses.set(use, m);
  made.set(gl, uses);
  return m;
}

const same = (a: Float32Array, b: Float32Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Draws the marks through the world's camera over a frame `w` by `h` pixels, each site's tiles read from `sites`
 * (each region's sites.png in the card's window, a site named by its place in its region). A mark is the same for any camera, so the marks are sent only when they change (a software
 * renderer's card waits for every frame before to send into a buffer they read).
 */
export function drawMarks(
  gl: WebGL2RenderingContext,
  cam: Camera,
  w: number,
  h: number,
  sites: SiteTiles,
  all: readonly SiteMark[],
  hatching: Hatching,
  use: MarksUse = "live",
): void {
  if (all.length === 0) return;
  const m = made.get(gl)?.get(use) ?? make(gl, use);
  const view = { cam, w, h, sites, hatching };
  // Split again only when the marks are another list (`wired.ts` keeps the same one while what they say holds).
  if (m.split?.all !== all) {
    const band = all.filter((o) => o.hatch === "band");
    m.split = { all, band, plain: band.length === 0 ? all : all.filter((o) => o.hatch !== "band") };
  }
  // The banded first: your home's edge and the picked site's, which come last, lie over them as over the rest.
  drawPass(gl, m.band, view, m.split.band);
  drawPass(gl, m.plain, view, m.split.plain);
}

/** One program's marks, drawn: none where it has none. */
function drawPass(
  gl: WebGL2RenderingContext,
  pass: Pass,
  view: { cam: Camera; w: number; h: number; sites: SiteTiles; hatching: Hatching },
  marks: readonly SiteMark[],
): void {
  if (marks.length === 0) return;
  const { cam, w, h, sites, hatching } = view;
  // Another list's floats, sent only where they differ, to the buffer the card did not read last.
  if (marks !== pass.sent.marks) {
    const v = new Float32Array(marks.length * STRIDE);
    marks.forEach((o, i) => {
      const hatched = o.hatch === undefined ? 0 : 1;
      v.set(
        [o.x, o.y, o.w, o.h, ...o.wash, ...o.edge, o.place + 1, Math.min(3, o.px), o.region, o.at + 1, hatched],
        i * STRIDE,
      );
    });
    if (same(v, pass.sent.v)) pass.sent.marks = marks;
    else {
      const at = pass.sent.at === 0 ? 1 : 0;
      gl.bindBuffer(gl.ARRAY_BUFFER, pass.held[at].buf);
      storage(gl).marks[pass.slot + at] = v.byteLength;
      gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
      pass.sent = { marks, v, at };
    }
  }
  const { p } = pass;
  gl.useProgram(p);
  gl.uniform3f(gl.getUniformLocation(p, "cam"), cam.x, cam.y, cam.scale);
  gl.uniform2f(gl.getUniformLocation(p, "size"), w, h);
  gl.uniform1f(gl.getUniformLocation(p, "scale"), cam.scale);
  const { period, line, shadow, band } = hatching;
  gl.uniform4f(gl.getUniformLocation(p, "hatch"), period, line, shadow, band);
  gl.uniform1f(gl.getUniformLocation(p, "hatchOrigin"), hatchOrigin(cam, w, h));
  gl.uniform2f(gl.getUniformLocation(p, "frame"), w, h);
  gl.uniform1i(gl.getUniformLocation(p, "sites"), 8);
  gl.uniform2i(gl.getUniformLocation(p, "win"), sites.win[0], sites.win[1]);
  const [r0 = -1, r1 = -1, r2 = -1, r3 = -1] = sites.regions;
  gl.uniform4i(gl.getUniformLocation(p, "regions"), r0, r1, r2, r3);
  gl.uniform1i(gl.getUniformLocation(p, "wideSites"), 11);
  gl.uniform1i(gl.getUniformLocation(p, "wideOn"), sites.wide === null ? 0 : 1);
  const { x, y, w: ew, h: eh } = sites.extent;
  gl.uniform4f(gl.getUniformLocation(p, "extent"), x, y, ew, eh);
  gl.activeTexture(gl.TEXTURE11);
  gl.bindTexture(gl.TEXTURE_2D, sites.wide);
  gl.activeTexture(gl.TEXTURE8);
  gl.bindTexture(gl.TEXTURE_2D, sites.texture);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindVertexArray(pass.held[pass.sent.at].vao);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, marks.length);
  gl.bindVertexArray(null);
}

/** What a mark paints, to tell it from another's (its site's place is the key). */
const paints = (m: SiteMark): string => [m.x, m.y, m.w, m.h, ...m.wash, ...m.edge, m.px, m.hatch ?? ""].join(" ");

/** The sites' boxes whose painted mark differs between `was` and `now`: one there and not here, or painted otherwise. */
export function marksMoved(
  was: readonly SiteMark[],
  now: readonly SiteMark[],
): { x: number; y: number; w: number; h: number }[] {
  const before = new Map(was.map((m) => [m.at, m]));
  const after = new Map(now.map((m) => [m.at, m]));
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  for (const [at, m] of before) {
    const n = after.get(at);
    if (n === undefined || paints(n) !== paints(m)) boxes.push({ x: m.x, y: m.y, w: m.w, h: m.h });
  }
  for (const [at, n] of after) if (!before.has(at)) boxes.push({ x: n.x, y: n.y, w: n.w, h: n.h });
  return boxes;
}
