// The map's marks in world tiles, drawn into the painter's frame (`inWorld`): each marked site's outline as sites.png has it, never its box.
import type { Camera } from "../view/camera.ts";
import { program } from "../view/country.ts";

/** A site's mark: its box and its place in `sites` (sites.png names it so), a wash over its tiles and an edge round them. */
export interface SiteMark {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly place: number;
  /** Premultiplied by its alpha, as the painter blends; a wash of 0 alpha is none. */
  readonly wash: readonly [number, number, number, number];
  readonly edge: readonly [number, number, number, number];
  /** The edge's width in screen pixels, just outside the outline. */
  readonly px: number;
}

const VS = `#version 300 es
in vec2 corner;
in vec4 box;
in vec4 wash;
in vec4 edge;
in vec2 which;
uniform vec3 cam;
uniform vec2 size;
out vec2 w;
flat out vec4 washC;
flat out vec4 edgeC;
flat out vec2 site;
void main() {
  // The box and the edge's width round it, so the edge outside the outline is in it at every scale.
  float t = which.y / cam.z;
  w = box.xy - t + corner * (box.zw + 2.0 * t);
  vec2 s = (w - cam.xy) * cam.z / (size * 0.5);
  gl_Position = vec4(s.x, -s.y, 0.0, 1.0);
  washC = wash;
  edgeC = edge;
  site = which;
}`;
/** On the site's own tiles its wash; off them, its edge where one of its tiles is within the edge's width on the screen across or down. */
const FS = `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D sites;
uniform float scale;
in vec2 w;
flat in vec4 washC;
flat in vec4 edgeC;
flat in vec2 site;
out vec4 colour;
bool ours(vec2 p) { return texelFetch(sites, clamp(ivec2(floor(p)), ivec2(0), ivec2(textureSize(sites, 0) - 1)), 0).r == uint(site.x); }
void main() {
  if (ours(w)) {
    if (washC.a == 0.0) discard;
    colour = washC;
    return;
  }
  for (float k = 1.0; k <= 3.0; k++) {
    if (k > site.y) break;
    float d = k / scale;
    if (ours(w + vec2(d, 0.0)) || ours(w - vec2(d, 0.0)) || ours(w + vec2(0.0, d)) || ours(w - vec2(0.0, d))) {
      colour = edgeC;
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
interface Made {
  readonly p: WebGLProgram;
  readonly held: readonly [Held, Held];
  /** The marks last sent, and which of the two buffers holds them. */
  sent: { v: Float32Array; at: 0 | 1 };
}
const made = new WeakMap<WebGL2RenderingContext, Made>();
/** Floats an instance: box 4, wash 4, edge 4, its site's byte in sites.png and its edge's width. */
const STRIDE = 14;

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
    ["which", 2, 12],
  ] as const) {
    const at = gl.getAttribLocation(p, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, n, gl.FLOAT, false, STRIDE * 4, off * 4);
    gl.vertexAttribDivisor(at, 1);
  }
  gl.bindVertexArray(null);
  return { vao, buf };
}

function make(gl: WebGL2RenderingContext): Made {
  const p = program(gl, VS, FS);
  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const m: Made = { p, held: [held(gl, p, corners), held(gl, p, corners)], sent: { v: new Float32Array(0), at: 0 } };
  made.set(gl, m);
  return m;
}

const same = (a: Float32Array, b: Float32Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Draws the marks through the world's camera over a frame `w` by `h` pixels, each site's tiles read from `sites`
 * (sites.png on the card). A mark is the same for any camera, so the marks are sent only when they change (a software
 * renderer's card waits for every frame before to send into a buffer they read).
 */
export function drawMarks(
  gl: WebGL2RenderingContext,
  cam: Camera,
  w: number,
  h: number,
  sites: WebGLTexture,
  all: readonly SiteMark[],
): void {
  if (all.length === 0) return;
  const m = made.get(gl) ?? make(gl);
  const v = new Float32Array(all.length * STRIDE);
  all.forEach((o, i) => v.set([o.x, o.y, o.w, o.h, ...o.wash, ...o.edge, o.place + 1, Math.min(3, o.px)], i * STRIDE));
  // Sent only when they change, to the buffer the card did not read last.
  if (!same(v, m.sent.v)) {
    const at = m.sent.at === 0 ? 1 : 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.held[at].buf);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    m.sent = { v, at };
  }
  gl.useProgram(m.p);
  gl.uniform3f(gl.getUniformLocation(m.p, "cam"), cam.x, cam.y, cam.scale);
  gl.uniform2f(gl.getUniformLocation(m.p, "size"), w, h);
  gl.uniform1f(gl.getUniformLocation(m.p, "scale"), cam.scale);
  gl.uniform1i(gl.getUniformLocation(m.p, "sites"), 8);
  gl.activeTexture(gl.TEXTURE8);
  gl.bindTexture(gl.TEXTURE_2D, sites);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindVertexArray(m.held[m.sent.at].vao);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, all.length);
  gl.bindVertexArray(null);
}
