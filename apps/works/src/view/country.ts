/**
 * The country drawn on the graphics card from the world's files: the ground a tile at a time from
 * ground.png by a shader (light from height.png, a grain of art pixels near in, the map's averaged
 * colours far out), each site's fence over it, and the names on a canvas of their own above.
 */
import { BARK, EARTH, GREEN, PAPER, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { groundOf, HEIGHT_STEP, SIZE, type World } from "@sequoia-leaf/world";

import { DEEP } from "../art/pal.ts";
import { type Camera, toScreen } from "./camera.ts";

/** The world's files as the view reads them: the graph and places, a byte a tile, a byte a height texel. */
export interface CountryData {
  readonly world: World;
  readonly ground: Uint8Array;
  readonly height: Uint8Array;
}

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
/** A colour as the yard's dusk shows it (the art at half, under a deep violet; `lamplight.ts`'s `DUSK`). */
const dusk = (hex: string): number[] => rgb(hex).map((v, i) => Math.round(v * 0.498 + ([16, 7, 25][i] ?? 0)));
const mix = (a: string, b: string, t: number): string => {
  const [p, q] = [rgb(a), rgb(b)];
  return `#${p
    .map((v, i) =>
      Math.round(v + ((q[i] ?? 0) - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};
const BASE: Record<string, string> = {
  grass: GREEN[2],
  trees: DEEP[2],
  clay: BARK[2],
  stone: STONE[1],
  water: WATER[0],
  road: EARTH[1],
  sand: PAPER[1],
  shallows: WATER[2],
  marsh: GREEN[1],
  rock: STONE[2],
  face: STONE[0],
  field: "#b59a4a",
  green: GREEN[3],
};
/** Each ground byte's colour: its ground's, varied by its detail (`groundOf`). */
function colourOf(byte: number): string {
  const { ground, detail } = groundOf(byte);
  if (ground === "grass")
    return [GREEN[2], mix(GREEN[2], PAPER[0], 0.25), GREEN[1], mix(GREEN[1], STONE[2], 0.3)][detail & 3] ?? GREEN[2];
  if (ground === "trees") return [GREEN[0], DEEP[2], mix(GREEN[0], WATER[1], 0.25), DEEP[1]][detail & 3] ?? GREEN[0];
  if (ground === "water") return (detail & 8) !== 0 ? WATER[1] : mix(WATER[1], WATER[0], Math.min(1, (detail & 7) / 5));
  if (ground === "road") return detail === 1 ? BARK[3] : EARTH[1];
  if (ground === "field") return ["#b59a4a", "#a8a04e", "#7f9a48", "#7a5a3a"][(detail >> 1) & 3] ?? "#b59a4a";
  return BASE[ground] ?? GREEN[2];
}
/** The colour of every ground byte, RGBA, 256 of them: at dusk in the first row, in daylight in the second (the map far out). */
export const TINTS = Uint8Array.from({ length: 512 * 4 }, (_, i) => {
  const [row, byte, k] = [Math.floor(i / 1024), (i >> 2) % 256, i % 4];
  return k === 3 ? 255 : ((row === 0 ? dusk(colourOf(byte)) : rgb(colourOf(byte)))[k] ?? 0);
});

const QUAD = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0); }`;
const GROUND = `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D ground;
uniform sampler2D tints;
uniform sampler2D height;
uniform sampler2D far;
uniform vec2 centre;
uniform float scale;
uniform vec2 size;
out vec4 colour;
const float N = ${SIZE}.0;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 w = centre + (px - size * 0.5) / scale;
  if (w.x < 0.0 || w.y < 0.0 || w.x >= N || w.y >= N) { colour = vec4(0.08, 0.05, 0.11, 1.0); return; }
  vec3 c;
  if (scale < 1.0) c = texture(far, w / N).rgb;
  else {
    uint b = texelFetch(ground, ivec2(w), 0).r;
    // Dusk close in, daylight as the view draws back to a map.
    c = mix(texelFetch(tints, ivec2(int(b), 0), 0).rgb, texelFetch(tints, ivec2(int(b), 1), 0).rgb, smoothstep(4.0, 1.0, scale));
    // Near in, each tile's sixteen art pixels a side vary a little, as the yard's ground does.
    if (scale >= 4.0) c *= 0.95 + 0.1 * hash(floor(w * 16.0));
  }
  float e = 4.0;
  float hx = texture(height, (w + vec2(e, 0.0)) / N).r - texture(height, (w - vec2(e, 0.0)) / N).r;
  float hy = texture(height, (w + vec2(0.0, e)) / N).r - texture(height, (w - vec2(0.0, e)) / N).r;
  colour = vec4(c * clamp(1.0 + (hx + hy) * 7.0, 0.6, 1.35), 1.0);
}`;
const FENCE_V = `#version 300 es
in vec2 corner;
in vec4 rect;
in float kind;
uniform vec2 centre;
uniform float scale;
uniform vec2 size;
out vec2 local;
out vec2 dims;
flat out float outpost;
void main() {
  vec2 s = (rect.xy + corner * rect.zw - centre) * scale + size * 0.5;
  local = corner * rect.zw * scale;
  dims = rect.zw * scale;
  outpost = kind;
  gl_Position = vec4(s.x / size.x * 2.0 - 1.0, 1.0 - s.y / size.y * 2.0, 0.0, 1.0);
}`;
const FENCE_F = `#version 300 es
precision highp float;
in vec2 local;
in vec2 dims;
flat in float outpost;
uniform float scale;
out vec4 colour;
void main() {
  float d = min(min(local.x, dims.x - local.x), min(local.y, dims.y - local.y));
  if (d > max(1.0, min(3.0, scale * 0.25))) discard;
  colour = outpost > 0.5 ? vec4(0.62, 0.42, 0.34, 1.0) : vec4(0.55, 0.5, 0.42, 1.0);
}`;

export function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type);
    if (s === null) throw new Error("no shader");
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (gl.getShaderParameter(s, gl.COMPILE_STATUS) !== true) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (gl.getProgramParameter(p, gl.LINK_STATUS) !== true) throw new Error(gl.getProgramInfoLog(p) ?? "program");
  return p;
}
function texture(gl: WebGL2RenderingContext, unit: number, setup: () => void): WebGLTexture {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  // A painter sharing the card has it premultiply what it is given by its alpha: these are numbers, not colours.
  const premultiplied = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) === true;
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  setup();
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied);
  return t;
}

/** The map's look far out: each 4-tile block's colours averaged, with mipmaps for further still. */
function farColours(ground: Uint8Array): Uint8Array {
  const q = SIZE / HEIGHT_STEP;
  const out = new Uint8Array(q * q * 4);
  for (let j = 0; j < q; j++)
    for (let i = 0; i < q; i++) {
      const sum = [0, 0, 0];
      for (let dy = 0; dy < HEIGHT_STEP; dy++)
        for (let dx = 0; dx < HEIGHT_STEP; dx++) {
          const b = ground[(j * HEIGHT_STEP + dy) * SIZE + i * HEIGHT_STEP + dx] ?? 0;
          for (let k = 0; k < 3; k++) sum[k] = (sum[k] ?? 0) + (TINTS[1024 + b * 4 + k] ?? 0);
        }
      for (let k = 0; k < 3; k++) out[(j * q + i) * 4 + k] = (sum[k] ?? 0) / HEIGHT_STEP ** 2;
      out[(j * q + i) * 4 + 3] = 255;
    }
  return out;
}

/** A grey PNG as the world's tool writes it (one IDAT, every row filtered against the one above), fetched and read. */
export async function grey(url: string): Promise<Uint8Array> {
  const file = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const view = new DataView(file.buffer);
  const side = view.getUint32(16);
  const raw = new Uint8Array(
    await new Response(
      new Blob([file.subarray(41, 41 + view.getUint32(33))]).stream().pipeThrough(new DecompressionStream("deflate")),
    ).arrayBuffer(),
  );
  const out = new Uint8Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++)
      out[y * side + x] = ((raw[y * (side + 1) + 1 + x] ?? 0) + (y > 0 ? (out[(y - 1) * side + x] ?? 0) : 0)) & 255;
  return out;
}

export class CountryView {
  readonly #gl: WebGL2RenderingContext;
  readonly #ground: WebGLProgram;
  readonly #fences: WebGLProgram;
  readonly #quad: WebGLVertexArrayObject;
  readonly #sites: WebGLVertexArrayObject;
  readonly #count: number;
  /** The ground, its tints, its height and its far colours, bound to their units at each draw: a painter sharing the card binds its own between. */
  readonly #textures: WebGLTexture[] = [];

  constructor(gl: WebGL2RenderingContext, data: CountryData) {
    this.#gl = gl;
    this.#ground = program(gl, QUAD, GROUND);
    this.#fences = program(gl, FENCE_V, FENCE_F);
    const q = SIZE / HEIGHT_STEP;
    const nearest = (): void => {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    };
    this.#textures[0] = texture(gl, 0, () => {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, SIZE, SIZE, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, data.ground);
      nearest();
    });
    this.#textures[1] = texture(gl, 1, () => {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, TINTS);
      nearest();
    });
    this.#textures[2] = texture(gl, 2, () => {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, q, q, 0, gl.RED, gl.UNSIGNED_BYTE, data.height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    });
    this.#textures[3] = texture(gl, 3, () => {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, q, q, 0, gl.RGBA, gl.UNSIGNED_BYTE, farColours(data.ground));
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    });
    const corners = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
    this.#quad = this.#vao(this.#ground, corners);
    const sites = data.world.sites;
    this.#count = sites.length;
    this.#sites = this.#vao(this.#fences, corners);
    const rects = new Float32Array(sites.flatMap((s) => [s.x, s.y, s.w, s.h, s.kind === "outpost" ? 1 : 0]));
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, rects, gl.STATIC_DRAW);
    for (const [name, n, off] of [
      ["rect", 4, 0],
      ["kind", 1, 16],
    ] as const) {
      const at = gl.getAttribLocation(this.#fences, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, n, gl.FLOAT, false, 20, off);
      gl.vertexAttribDivisor(at, 1);
    }
    gl.bindVertexArray(null);
  }

  #vao(p: WebGLProgram, corners: Float32Array): WebGLVertexArrayObject {
    const gl = this.#gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(p, "corner");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    return vao;
  }

  /** The ground and the fences, for a camera on a view `w` by `h` device pixels. */
  draw(cam: Camera, w: number, h: number): void {
    const gl = this.#gl;
    gl.viewport(0, 0, w, h);
    const set = (p: WebGLProgram): void => {
      gl.useProgram(p);
      gl.uniform2f(gl.getUniformLocation(p, "centre"), cam.x, cam.y);
      gl.uniform1f(gl.getUniformLocation(p, "scale"), cam.scale);
      gl.uniform2f(gl.getUniformLocation(p, "size"), w, h);
    };
    set(this.#ground);
    ["ground", "tints", "height", "far"].forEach((name, unit) =>
      gl.uniform1i(gl.getUniformLocation(this.#ground, name), unit),
    );
    this.#textures.forEach((t, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(this.#quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    set(this.#fences);
    gl.bindVertexArray(this.#sites);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.#count);
    gl.bindVertexArray(null);
  }
}

/** Town names always, and sites' names once a site is wide enough on the screen to hold one. */
export function names(
  g: CanvasRenderingContext2D,
  world: World,
  cam: Camera,
  w: number,
  h: number,
  ratio: number,
): void {
  g.clearRect(0, 0, w, h);
  g.textAlign = "center";
  g.lineJoin = "round";
  const say = (text: string, x: number, y: number, px: number): void => {
    g.font = `600 ${px * ratio}px "DejaVu Sans", sans-serif`;
    g.lineWidth = 4 * ratio;
    g.strokeStyle = "#1a0f1e";
    g.fillStyle = "#fff3cf";
    g.strokeText(text, x, y);
    g.fillText(text, x, y);
  };
  if (cam.scale * 144 >= 110 * ratio)
    for (const s of world.sites) {
      const [x, y] = toScreen(cam, w, h, s.x + s.w / 2, s.y + s.h / 2);
      if (x > -200 && y > -50 && x < w + 200 && y < h + 50) say(s.name, x, y, 11);
    }
  for (const t of world.towns) {
    const [x, y] = toScreen(cam, w, h, t.square.x + t.square.w / 2, t.square.y - 8 / cam.scale);
    say(t.name, x, y, t.kind === "capital" ? 20 : 16);
  }
}
