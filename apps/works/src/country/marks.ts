// The map's marks in world tiles, drawn into the painter's frame (`inWorld`): outlines round sites, and a square for the trap.
import type { Camera } from "../view/camera.ts";
import { program } from "../view/country.ts";

export interface Outline {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Premultiplied by its alpha, as the painter blends. */
  readonly rgba: readonly [number, number, number, number];
  /** Its edge, in screen pixels; 0 fills it. */
  readonly px: number;
}

const VS = `#version 300 es
in vec2 at;
in vec4 rgba;
uniform vec3 cam;
uniform vec2 size;
out vec4 tint;
void main() {
  vec2 s = (at - cam.xy) * cam.z / (size * 0.5);
  gl_Position = vec4(s.x, -s.y, 0.0, 1.0);
  tint = rgba;
}`;
const FS = `#version 300 es
precision mediump float;
in vec4 tint;
out vec4 colour;
void main() { colour = tint; }`;

interface Made {
  readonly p: WebGLProgram;
  readonly vao: WebGLVertexArrayObject;
  readonly buf: WebGLBuffer;
  readonly cam: WebGLUniformLocation | null;
  readonly size: WebGLUniformLocation | null;
}
const made = new WeakMap<WebGL2RenderingContext, Made>();

function make(gl: WebGL2RenderingContext): Made {
  const p = program(gl, VS, FS);
  const vao = gl.createVertexArray();
  const buf = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  const [at, rgba] = [gl.getAttribLocation(p, "at"), gl.getAttribLocation(p, "rgba")];
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(rgba);
  gl.vertexAttribPointer(rgba, 4, gl.FLOAT, false, 24, 8);
  gl.bindVertexArray(null);
  const m = { p, vao, buf, cam: gl.getUniformLocation(p, "cam"), size: gl.getUniformLocation(p, "size") };
  made.set(gl, m);
  return m;
}

/** Two triangles over a box, each vertex its point and its colour. */
function quad(out: number[], x0: number, y0: number, x1: number, y1: number, c: Outline["rgba"]): void {
  for (const [x, y] of [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x0, y1],
    [x1, y0],
    [x1, y1],
  ] as const)
    out.push(x, y, ...c);
}

/** Draws the outlines (a filled box where `px` is 0) through the world's camera, over a frame `w` by `h` pixels. */
export function drawOutlines(
  gl: WebGL2RenderingContext,
  cam: Camera,
  w: number,
  h: number,
  all: readonly Outline[],
): void {
  if (all.length === 0) return;
  const m = made.get(gl) ?? make(gl);
  const v: number[] = [];
  for (const o of all) {
    const [x1, y1] = [o.x + o.w, o.y + o.h];
    if (o.px === 0) {
      quad(v, o.x, o.y, x1, y1, o.rgba);
      continue;
    }
    const t = o.px / cam.scale;
    quad(v, o.x - t, o.y - t, x1 + t, o.y, o.rgba);
    quad(v, o.x - t, y1, x1 + t, y1 + t, o.rgba);
    quad(v, o.x - t, o.y, o.x, y1, o.rgba);
    quad(v, x1, o.y, x1 + t, y1, o.rgba);
  }
  gl.useProgram(m.p);
  gl.uniform3f(m.cam, cam.x, cam.y, cam.scale);
  gl.uniform2f(m.size, w, h);
  gl.bindVertexArray(m.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STREAM_DRAW);
  gl.drawArrays(gl.TRIANGLES, 0, v.length / 6);
  gl.bindVertexArray(null);
}
