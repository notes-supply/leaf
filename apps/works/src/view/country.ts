/**
 * The country drawn on the graphics card from the world's files: the ground a tile at a time from
 * ground.png by a shader (light from height.png, a grain of art pixels near in, the map's averaged
 * colours far out), each site's fence over it, and the names on a canvas of their own above.
 */
import { BARK, EARTH, GREEN, PAPER, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { report } from "@sequoia-leaf/kit/report.ts";
import { groundOf, HEIGHT_STEP, SIZE, type World } from "@sequoia-leaf/world";

import { DEEP } from "../art/pal.ts";
import { type Camera, toScreen } from "./camera.ts";
import { GROUND_ART } from "./yard-ground.ts";

/** The world's files as the view reads them: the graph and places, a byte a tile, a byte a height texel. */
export interface CountryData {
  readonly world: World;
  readonly ground: Uint8Array;
  readonly height: Uint8Array;
}

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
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
  lying: EARTH[0],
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
/** The colour of every ground byte, RGBA, 256 of them, in daylight: the page lays its dusk over all it draws close in. */
export const TINTS = Uint8Array.from({ length: 256 * 4 }, (_, i) =>
  i % 4 === 3 ? 255 : (rgb(colourOf(i >> 2))[i % 4] ?? 0),
);

const QUAD = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0); }`;
/**
 * The country's ground: close in, every tile's sixteen art pixels a side drawn in the yard's own hand
 * (`GROUND_ART`), each kind as the yard draws its like, the edges between kinds as soft as the yard's
 * patches; drawing back, each tile its colour, then the map's averaged colours. Light falls from the hills.
 */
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
${GROUND_ART}
uint byteAt(float x, float y) { return texelFetch(ground, clamp(ivec2(floor(vec2(x, y) / 16.0)), ivec2(0), ivec2(${SIZE - 1})), 0).r; }
bool wet(float x, float y) { uint k = byteAt(x, y) & 15u; return k == 4u || k == 7u; }
bool ringedWet(float x, float y, float r) { return wet(x - r, y) && wet(x + r, y) && wet(x, y - r) && wet(x, y + r); }
bool ringedDry(float x, float y, float r) { return !wet(x - r, y) && !wet(x + r, y) && !wet(x, y - r) && !wet(x, y + r); }
bool road(float x, float y) { return (byteAt(x, y) & 15u) == 5u; }

vec3 grassAt(int x, int y, uint d) {
  float n = vnoise(float(x) / 34.0, float(y) / 13.0, 3);
  int idx = n > 0.7 ? 3 : n < 0.27 ? 1 : 2;
  if (((d >> 2) & 3u) >= 2u || (d & 3u) >= 2u) idx -= 1;
  vec3 c = tone3(clamp(idx, 0, 3) + tuft(x, y));
  if ((d & 3u) == 1u && hash(x >> 1, y >> 1, 61) > 0.82) return mix(c, LILAC[2], 0.45);
  if ((d & 3u) == 3u && hash(x >> 1, y, 62) > 0.97) return STONE[1];
  return c;
}

/** The wood's floor, and round crowns on it lit from the north-west, the nearer (further south) over the further. */
vec3 treesAt(int x, int y, uint d) {
  uint wood = d & 3u;
  float r = wood == 3u ? 8.5 : wood == 1u ? 5.0 : 6.5;
  ivec2 base = ivec2(floor((vec2(x, y) - 6.0) / 12.0));
  float best = -1.0;
  vec2 at = vec2(0.0);
  for (int oy = 0; oy <= 1; oy++)
    for (int ox = 0; ox <= 1; ox++) {
      ivec2 cell = base + ivec2(ox, oy);
      vec2 c = vec2(cell) * 12.0 + 6.0 + (vec2(hash(cell.x, cell.y, 64), hash(cell.x, cell.y, 65)) - 0.5) * 6.0;
      vec2 rel = vec2(float(x), float(y)) - c;
      if (wood == 1u) rel.x *= 1.45;
      if (dot(rel, rel) <= r * r && c.y > best) { best = c.y; at = rel; }
    }
  if (best < 0.0) {
    float n = vnoise(float(x) / 22.0, float(y) / 16.0, 7);
    return hash(x, y, 8) > 0.975 ? GREEN[1] : n > 0.62 ? GREEN[0] : n < 0.3 ? DEEP[1] : DEEP[2];
  }
  vec3 body = wood == 1u ? DEEP[2] : wood == 2u ? mix(GREEN[1], WATER[1], 0.25) : wood == 3u ? GREEN[0] : GREEN[1];
  vec3 lit = wood == 1u ? GREEN[0] : wood == 3u ? GREEN[1] : GREEN[2];
  if (length(at) > r - 1.2) return wood == 1u || wood == 3u ? DEEP[0] : DEEP[1];
  if (at.y < -r * 0.25 && at.x < r * 0.3 && at.x + at.y < -r * 0.35) return lit;
  return hash(x, y, 66) > 0.94 ? lit : body;
}

/** Rock: grey, cracked, flecked. */
vec3 rockAt(int x, int y) {
  float fx = float(x), fy = float(y);
  if (abs(vnoise(fx / 28.0, fy / 9.0, 72) - 0.5) < 0.018) return STONE[0];
  float n = vnoise(fx / 24.0, fy / 18.0, 71);
  return hash(x, y, 74) > 0.992 ? STONE[3] : n > 0.68 ? STONE[2] : n < 0.3 ? STONE[0] : STONE[1];
}

/** Stone laid by hand on low ground (quays, squares): rounded cobbles in staggered rows, lit from the north-west; up on the hills, rock with grass between. */
vec3 stoneAt(int x, int y, float high) {
  if (high > 0.55) return vnoise(float(x) / 8.0, float(y) / 8.0, 93) > 0.6 ? grassAt(x, y, 2u) : rockAt(x, y);
  int row = y / 6;
  int lx = x + (row & 1) * 4 - ((x + (row & 1) * 4) / 8) * 8, ly = y - row * 6;
  if (lx == 0 || ly == 0) return STONE[0] * 0.85;
  float s = hash((x + (row & 1) * 4) / 8, row, 92);
  vec3 c = s > 0.66 ? STONE[2] : s > 0.33 ? STONE[1] : mix(STONE[1], EARTH[2], 0.35);
  if (lx == 1 || ly == 1) return mix(c, STONE[3], 0.45);
  if (lx == 7 || ly == 5) return mix(c, STONE[0], 0.5);
  return c;
}

vec3 waterAt(int x, int y, float jx, float jy, uint d, bool shallow) {
  if (!ringedWet(jx, jy, 3.0)) return WATER[2];
  if (shallow) return (y & 3) == 0 && hash(x >> 2, y, 67) > 0.8 ? WATER[3] : mix(WATER[2], PAPER[0], 0.22);
  if (!ringedWet(jx, jy, 8.0)) return WATER[1];
  float depth = (d & 8u) != 0u ? 0.0 : float(d & 7u) / 7.0;
  vec3 c = mix(WATER[0], vec3(0.09, 0.15, 0.3), depth);
  return (y & 3) == 0 && hash(x >> 2, y, 52) > 0.86 + depth * 0.1 ? WATER[1] : c;
}

vec3 countryAt(int x, int y, float high) {
  float fx = float(x), fy = float(y);
  float jx = fx + (vnoise(fx / 6.0, fy / 6.0, 21) - 0.5) * 7.0;
  float jy = fy + (vnoise(fx / 6.0, fy / 6.0, 22) - 0.5) * 7.0;
  uint plain = byteAt(fx, fy);
  // Roads and bridges keep to their tiles; everything else meets its neighbours as the yard's patches do.
  if ((plain & 15u) == 5u) {
    if ((plain >> 4) == 1u) return (y & 3) == 3 ? BARK[0] : hash(x >> 4, y >> 2, 91) > 0.5 ? BARK[2] : BARK[3];
    if (!road(jx - 2.5, jy) || !road(jx + 2.5, jy) || !road(jx, jy - 2.5) || !road(jx, jy + 2.5)) return EARTH[0];
    if (hash(x >> 1, y, 43) > 0.994) return STONE[1];
    if (hash(x, y >> 1, 44) > 0.985) return EARTH[0];
    return vnoise(fx / 15.0, fy / 8.0, 41) > 0.62 ? EARTH[2] : EARTH[1];
  }
  uint b = byteAt(jx, jy);
  uint k = b & 15u, d = b >> 4;
  if (k == 5u) { b = plain; k = plain & 15u; d = plain >> 4; }
  if (k == 4u || k == 7u) return waterAt(x, y, jx, jy, d, k == 7u);
  // The banks: pebbles at the water's edge, then bare earth, where the land is soft.
  if (k == 0u || k == 1u || k == 8u || k == 11u || k == 12u) {
    if (!ringedDry(jx, jy, 3.0)) {
      float peb = hash(x >> 1, y >> 1, 53);
      return peb > 0.9 ? STONE[2] : peb > 0.8 ? STONE[1] : EARTH[2];
    }
    if (!ringedDry(jx, jy, 5.0)) return EARTH[0];
  }
  float f = hash(x, y, 34), g2 = hash(x >> 1, y >> 1, 44);
  if (k == 1u) return treesAt(x, y, d);
  if (k == 2u) return mix(patchOf(4, false, f, g2, x, y, jy), EARTH[1], 0.45);
  if (k == 3u) return stoneAt(x, y, high);
  if (k == 13u) return patchOf(int(d) + 1, false, f, g2, x, y, jy);
  if (k == 6u) {
    if (hash(x, y, 64) > 0.985) return CREAM;
    return fract((fy + vnoise(fx / 24.0, fy / 24.0, 63) * 8.0) / 6.0) < 0.18 ? PAPER[1] : PAPER[0];
  }
  if (k == 8u) {
    float n = vnoise(fx / 26.0, fy / 18.0, 81);
    if (n > 0.66) return n < 0.69 ? WATER[2] : WATER[1];
    int cx = x / 5, cy = y / 7;
    if (hash(cx, cy, 83) > 0.55 && x - cx * 5 == 2 && y - cy * 7 >= 1 && y - cy * 7 <= 4) return y - cy * 7 == 1 ? GOLD[0] : EARTH[1];
    return vnoise(fx / 14.0, fy / 11.0, 82) > 0.5 ? GREEN[1] : DEEP[2];
  }
  if (k == 9u) return rockAt(x, y);
  if (k == 10u) {
    int band = (x + int(vnoise(fy / 5.0, fx / 40.0, 73) * 4.0)) % 6;
    return band == 0 ? STONE[0] * 0.8 : band == 1 ? STONE[0] : vnoise(fx / 7.0, fy / 3.0, 75) > 0.55 ? STONE[1] : STONE[0];
  }
  if (k == 11u) {
    int u = (d & 1u) == 1u ? x : y;
    if ((u & 3) == 3) return EARTH[0];
    uint crop = (d >> 1) & 3u;
    float g = hash(u >> 2, (d & 1u) == 1u ? y >> 3 : x >> 3, 76);
    if (crop == 0u) return g > 0.5 ? GOLD[1] : GOLD[0];
    if (crop == 1u) return mix(GOLD[1], GREEN[3], g > 0.5 ? 0.35 : 0.5);
    if (crop == 2u) return g > 0.5 ? GREEN[3] : GREEN[2];
    return g > 0.5 ? EARTH[2] : EARTH[1];
  }
  if (k == 12u) return ((x >> 4) & 1) == 0 ? GREEN[3] : mix(GREEN[3], GREEN[2], 0.5);
  return grassAt(x, y, d);
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 w = centre + (px - size * 0.5) / scale;
  if (w.x < 0.0 || w.y < 0.0 || w.x >= N || w.y >= N) { colour = vec4(0.08, 0.05, 0.11, 1.0); return; }
  vec3 c;
  if (scale < 1.0) c = texture(far, w / N).rgb;
  else if (scale < 8.0) c = texelFetch(tints, ivec2(int(texelFetch(ground, ivec2(w), 0).r), 0), 0).rgb;
  else {
    ivec2 a = ivec2(floor(w * 16.0));
    c = countryAt(a.x, a.y, texture(height, w / N).r);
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
/** A site's fence in the yard's hand close in (a rail lit along its top, posts every 32 art pixels; an outpost's rail reddened), a thin line far out. */
const FENCE_F = `#version 300 es
precision highp float;
precision highp int;
in vec2 local;
in vec2 dims;
flat in float outpost;
uniform float scale;
out vec4 colour;
${GROUND_ART}
void main() {
  if (scale < 8.0) {
    float d = min(min(local.x, dims.x - local.x), min(local.y, dims.y - local.y));
    if (d > max(1.0, scale * 0.25)) discard;
    colour = vec4(outpost > 0.5 ? CLAY[1] : BARK[2], 1.0);
    return;
  }
  vec2 a = local / (scale / 16.0);
  vec2 da = dims / (scale / 16.0);
  float across = min(a.y, da.y - a.y), along = a.x;
  if (min(a.x, da.x - a.x) < across) { across = min(a.x, da.x - a.x); along = a.y; }
  if (across >= 4.0) discard;
  vec3 rail = outpost > 0.5 ? mix(BARK[2], CLAY[1], 0.5) : BARK[2];
  vec3 c;
  if (mod(along, 32.0) < 4.0) c = mod(along, 32.0) < 1.0 ? BARK[3] : mod(along, 32.0) >= 3.0 ? BARK[0] : BARK[1];
  else c = across < 1.0 || across >= 3.0 ? BARK[0] : across < 2.0 ? BARK[3] : rail;
  colour = vec4(c, 1.0);
}`;

/** Where each program's inputs are, fixed before it links, so that nothing waits on the link to ask. */
const INPUTS = ["corner", "rect", "kind"] as const;

/** A program sent to the card to be made, not waited for (`CountryView.ready`). */
export function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type);
    if (s === null) continue;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  INPUTS.forEach((name, at) => gl.bindAttribLocation(p, at, name));
  gl.linkProgram(p);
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
          for (let k = 0; k < 3; k++) sum[k] = (sum[k] ?? 0) + (TINTS[b * 4 + k] ?? 0);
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
  /** Whether both programs linked; null until asked. */
  #linked: boolean | null = null;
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
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, TINTS);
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
    this.#quad = this.#vao(corners);
    const sites = data.world.sites;
    this.#count = sites.length;
    this.#sites = this.#vao(corners);
    const rects = new Float32Array(sites.flatMap((s) => [s.x, s.y, s.w, s.h, s.kind === "outpost" ? 1 : 0]));
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, rects, gl.STATIC_DRAW);
    for (const [name, n, off] of [
      ["rect", 4, 0],
      ["kind", 1, 16],
    ] as const) {
      const at = INPUTS.indexOf(name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, n, gl.FLOAT, false, 20, off);
      gl.vertexAttribDivisor(at, 1);
    }
    gl.bindVertexArray(null);
  }

  #vao(corners: Float32Array): WebGLVertexArrayObject {
    const gl = this.#gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(INPUTS.indexOf("corner"));
    gl.vertexAttribPointer(INPUTS.indexOf("corner"), 2, gl.FLOAT, false, 0, 0);
    return vao;
  }

  /** The ground and the fences, for a camera on a view `w` by `h` device pixels. */
  /**
   * Whether the country can be drawn without waiting on the card: not while it is still compiling its
   * programs (where it can say so). Once they are made, whether they could be; the page draws the yard
   * alone until then. A review page that does not ask is waited on at its first draw.
   */
  ready(): boolean {
    const gl = this.#gl;
    if (this.#linked !== null) return this.#linked;
    const ext = gl.getExtension("KHR_parallel_shader_compile");
    const programs = [this.#ground, this.#fences];
    if (ext && programs.some((p) => gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR) !== true)) return false;
    this.#linked = programs.every((p) => gl.getProgramParameter(p, gl.LINK_STATUS) === true);
    if (!this.#linked)
      report("error", `Works country: the card could not make it: ${gl.getProgramInfoLog(this.#ground) ?? ""}`);
    return this.#linked;
  }

  draw(cam: Camera, w: number, h: number): void {
    const gl = this.#gl;
    if (this.#linked === null)
      this.#linked = [this.#ground, this.#fences].every((p) => gl.getProgramParameter(p, gl.LINK_STATUS) === true);
    if (!this.#linked) return;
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
