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

// Each vertex a world point and an offset from it in the frame's pixels (an outline's edge), so a camera's move or zoom
// changes only the uniforms, and the vertices are sent only when the outlines change.
const VS = `#version 300 es
in vec2 at;
in vec2 off;
in vec4 rgba;
uniform vec3 cam;
uniform vec2 size;
out vec4 tint;
void main() {
  vec2 s = ((at - cam.xy) * cam.z + off) / (size * 0.5);
  gl_Position = vec4(s.x, -s.y, 0.0, 1.0);
  tint = rgba;
}`;
const FS = `#version 300 es
precision mediump float;
in vec4 tint;
out vec4 colour;
void main() { colour = tint; }`;

/** Floats a vertex: its point, its offset and its colour. */
export const PER = 8;

/** A buffer of the outlines' vertices with its own inputs. Two, sent to by turns: one the card may still be reading is never written. */
interface Held {
  readonly vao: WebGLVertexArrayObject;
  readonly buf: WebGLBuffer;
}
interface Made {
  readonly p: WebGLProgram;
  readonly held: readonly [Held, Held];
  readonly cam: WebGLUniformLocation | null;
  readonly size: WebGLUniformLocation | null;
  /** The vertices last sent, which of the two buffers holds them, and how many. */
  sent: { v: Float32Array; at: 0 | 1; n: number };
}
const made = new WeakMap<WebGL2RenderingContext, Made>();

function held(gl: WebGL2RenderingContext, p: WebGLProgram): Held {
  const vao = gl.createVertexArray();
  const buf = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  for (const [name, n, off] of [
    ["at", 2, 0],
    ["off", 2, 8],
    ["rgba", 4, 16],
  ] as const) {
    const at = gl.getAttribLocation(p, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, n, gl.FLOAT, false, PER * 4, off);
  }
  gl.bindVertexArray(null);
  return { vao, buf };
}

function make(gl: WebGL2RenderingContext): Made {
  const p = program(gl, VS, FS);
  const m: Made = {
    p,
    held: [held(gl, p), held(gl, p)],
    cam: gl.getUniformLocation(p, "cam"),
    size: gl.getUniformLocation(p, "size"),
    sent: { v: new Float32Array(0), at: 0, n: 0 },
  };
  made.set(gl, m);
  return m;
}

/** Two triangles over a box, each corner a world point with an offset in pixels, and its colour. */
function quad(
  out: number[],
  corners: readonly (readonly [number, number, number, number])[],
  c: Outline["rgba"],
): void {
  for (const k of [0, 1, 2, 2, 1, 3]) {
    const [x, y, dx, dy] = corners[k] ?? [0, 0, 0, 0];
    out.push(x, y, dx, dy, ...c);
  }
}

/** The outlines' vertices, in world tiles and the frame's pixels: the same for any camera. */
export function vertices(all: readonly Outline[]): Float32Array {
  const v: number[] = [];
  for (const o of all) {
    const [x0, y0, x1, y1, t] = [o.x, o.y, o.x + o.w, o.y + o.h, o.px];
    if (t === 0) {
      quad(
        v,
        [
          [x0, y0, 0, 0],
          [x1, y0, 0, 0],
          [x0, y1, 0, 0],
          [x1, y1, 0, 0],
        ],
        o.rgba,
      );
      continue;
    }
    quad(
      v,
      [
        [x0, y0, -t, -t],
        [x1, y0, t, -t],
        [x0, y0, -t, 0],
        [x1, y0, t, 0],
      ],
      o.rgba,
    );
    quad(
      v,
      [
        [x0, y1, -t, 0],
        [x1, y1, t, 0],
        [x0, y1, -t, t],
        [x1, y1, t, t],
      ],
      o.rgba,
    );
    quad(
      v,
      [
        [x0, y0, -t, 0],
        [x0, y0, 0, 0],
        [x0, y1, -t, 0],
        [x0, y1, 0, 0],
      ],
      o.rgba,
    );
    quad(
      v,
      [
        [x1, y0, 0, 0],
        [x1, y0, t, 0],
        [x1, y1, 0, 0],
        [x1, y1, t, 0],
      ],
      o.rgba,
    );
  }
  return new Float32Array(v);
}

const same = (a: Float32Array, b: Float32Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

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
  const v = vertices(all);
  // Sent only when they change, to the buffer the card did not read last.
  if (!same(v, m.sent.v)) {
    const at = m.sent.at === 0 ? 1 : 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.held[at].buf);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    m.sent = { v, at, n: v.length / PER };
  }
  gl.useProgram(m.p);
  gl.uniform3f(m.cam, cam.x, cam.y, cam.scale);
  gl.uniform2f(m.size, w, h);
  gl.bindVertexArray(m.held[m.sent.at].vao);
  gl.drawArrays(gl.TRIANGLES, 0, m.sent.n);
  gl.bindVertexArray(null);
}
