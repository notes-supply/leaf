/**
 * The country's ways close in, drawn from the centre lines the graph publishes (`world.edges`), not from their road
 * tiles: each piece of a way (a straight, or an arc cut into short ones) a quad about it, its fragments half the way's
 * width either side of the line at art-pixel precision. The worn path drifts inside this strip. Laid into the
 * kept tiles before the ground, which fills the verges with the land they cross (`ROAD_UNDER`), and before the
 * woods and stands, in two passes so that where ways meet their edges join: every way's rim, then every surface over
 * the rims. Where ways meet a round of the widest fills the corner. A road has two ruts and a worn crown, a lane a
 * worn middle, a spur is bare earth and narrower; over water a way is a bridge of planks across it between rails. The
 * ride across a square is not drawn. Its pixels are marked in their alpha (`MARK`) for the fade below 16 a tile.
 */

import type { Crossing } from "@sequoia-leaf/country/city/crossings.ts";
import { type EdgeKind, ROAD_HALF, SIZE, type World } from "@sequoia-leaf/world";
import { PAVEMENT, SETTS } from "@sequoia-leaf/world/city";

import type { Camera } from "./camera.ts";
import { INPUTS, uniforms } from "./program.ts";
import { storage } from "./storage.ts";
import { GROUND_ART } from "./yard-ground.ts";

/** Each kind of way's style as the shader numbers it (a square's way is not drawn). */
const STYLE: Readonly<Record<EdgeKind, number>> = { spur: 0, lane: 1, road: 2, square: -1 };
/** Half of each style's width as drawn, in tiles: a road's and a lane's as painted (`WIDTH`), a spur's narrower. */
const HALF = [ROAD_HALF.spur, ROAD_HALF.lane, ROAD_HALF.road] as const;
/** The longest stretch of an arc drawn as one piece, in tiles, so its quad stays close about it. */
const ARC_PIECE = 8;
/** What a way's pixel leaves in the alpha of a kept tile: a road's, a bridge's (the ground's own is 1). */
export const MARK = { road: 0.5, bridge: 0.25 } as const;

/**
 * The pieces as instances, eight numbers each: where (a straight's ends; an arc's middle and radius; a round's middle
 * and radius) and what (0 straight, 1 arc, 2 round; its style; an arc's angles). The rounds first, where two ways or
 * more meet, then the ways narrowest first, so that a road crosses over the end of a lane.
 */
function* makePieces(world: World, bridges: readonly Crossing[]): Generator<void, Float32Array> {
  const out: number[] = [];
  const widest = new Map<number, number>();
  const meeting = new Map<number, number>();
  const ways = world.edges.filter((e) => STYLE[e.kind] >= 0);
  let i = 0;
  for (const e of ways) {
    if (++i % 256 === 0) yield;
    for (const n of [e.a, e.b]) {
      meeting.set(n, (meeting.get(n) ?? 0) + 1);
      widest.set(n, Math.max(widest.get(n) ?? 0, STYLE[e.kind]));
    }
  }
  for (const [n, count] of meeting) {
    if (++i % 256 === 0) yield;
    const at = world.nodes[n];
    const style = widest.get(n) ?? 0;
    if (count > 1 && at !== undefined) out.push(at.x, at.y, HALF[style] ?? 1, 0, 2, style, 0, 0);
  }
  for (const style of [0, 1, 2])
    for (const e of ways) {
      if (STYLE[e.kind] !== style) continue;
      if (++i % 128 === 0) yield;
      for (const p of e.pieces) {
        if ("line" in p) {
          out.push(...p.line, 0, style, 0, 0);
          continue;
        }
        const [cx, cy, r, a0, a1] = p.arc;
        const n = Math.max(1, Math.ceil((r * Math.abs(a1 - a0)) / ARC_PIECE));
        for (let k = 0; k < n; k++)
          out.push(cx, cy, r, 0, 1, style, a0 + ((a1 - a0) * k) / n, a0 + ((a1 - a0) * (k + 1)) / n);
      }
    }
  for (const { land, isle } of bridges) out.push(land.x, land.y, isle.x, isle.y, 0, STYLE.road, 0, 0);
  return new Float32Array(out);
}

const HALVES = `const float HALF[3] = float[3](${HALF.map((h) => h.toFixed(3)).join(", ")});`;

/** One surface underfoot where a walking street joins a trade road. Its grain and stones line up across both draws. */
export const STREET_SURFACE = `
bool paved(uint b) { return b == ${PAVEMENT}u || b == ${SETTS}u; }
vec3 streetSurface(ivec2 a, float grain, bool stones) {
  int x = a.x, y = a.y;
  float fx = float(x), fy = float(y), f = hash(x, y, 34);
  vec3 c = mix(EARTH[1], EARTH[2], vnoise(fx / 23.0, fy / 10.0, 27) * 0.76);
  c = f > 0.985 ? EARTH[0] : grain > 0.986 ? mix(STONE[2], EARTH[2], 0.48) : c + (grain - 0.5) * 0.042;
  // Short, broken courses of setts survive along the busiest part of the track.
  if (stones) {
    int row = y / 5, shift = int(hash(row, 7, 82) * 8.0), col = (x + shift) / 8;
    float laidStone = hash(col, row, 119) + vnoise(fx / 36.0, fy / 19.0, 101) * 0.95;
    int u = (x + shift) & 7, v = y % 5;
    if (laidStone > 1.17 && u < 7 && v < 4 && !((u == 0 || u == 6) && (v == 0 || v == 3))) {
      vec3 face = mix(EARTH[2], STONE[2], 0.42 + hash(col, row, 141) * 0.38);
      c = mix(c, face, 0.57) + (v == 0 ? 0.048 : v == 3 ? -0.038 : 0.0);
    } else if (f < 0.016) c = mix(c, EARTH[0], 0.58);
  }
  return c;
}`;

/** Each piece's quad: about its line (a straight's ends square; an arc's chord, bulged), a round's square, in world art pixels. */
const ROADS_V = `#version 300 es
precision highp float;
in vec2 corner;
in vec4 geo;
in vec4 what;
uniform vec2 centre;
uniform float scale;
uniform vec2 size;
out vec2 art;
flat out vec4 g;
flat out vec4 m;
${HALVES}
void main() {
  g = geo;
  m = what;
  // Two art pixels more each way: a frame whose pixels reach a little past their middles (8 a tile) has all of it.
  float more = 0.125, hw = (what.x == 2.0 ? geo.z : HALF[int(what.y)]) + more;
  vec2 o = geo.xy, u = vec2(1.0, 0.0), lo = vec2(-hw), hi = vec2(hw);
  if (what.x == 0.0) {
    vec2 d = geo.zw - geo.xy;
    float len = length(d);
    u = d / max(len, 1e-6);
    lo = vec2(-more, -hw);
    hi = vec2(len + more, hw);
  } else if (what.x == 1.0) {
    vec2 p0 = geo.xy + geo.z * vec2(cos(what.z), sin(what.z)), p1 = geo.xy + geo.z * vec2(cos(what.w), sin(what.w));
    float len = length(p1 - p0), h = abs(what.w - what.z) * 0.5, sag = geo.z * (1.0 - cos(h)), e = hw * sin(h) + more;
    o = p0;
    u = (p1 - p0) / max(len, 1e-6);
    lo = vec2(-e, -hw - sag);
    hi = vec2(len + e, hw + sag);
  }
  vec2 l = mix(lo, hi, corner);
  vec2 w = o + u * l.x + vec2(-u.y, u.x) * l.y;
  art = w * 16.0;
  vec2 s = (w - centre) * scale + size * 0.5;
  // Nearest of all, so the ground drawn after it into a kept tile shades nothing under a way (\`CountryView\`).
  gl_Position = vec4(s.x / size.x * 2.0 - 1.0, 1.0 - s.y / size.y * 2.0, -1.0, 1.0);
}`;

/** A way's art pixel: its rim (\`pass\` 0) or its surface (1), lit as the hills light it. */
const roadsF = (light: string): string => `#version 300 es
precision highp float;
precision highp int;
in vec2 art;
flat in vec4 g;
flat in vec4 m;
uniform highp usampler2D ground;
uniform sampler2D height;
uniform float scale;
uniform int pass;
out vec4 colour;
const float N = ${SIZE}.0;
${light}
${GROUND_ART}
${STREET_SURFACE}
${HALVES}
uint byteAt(vec2 p) { return texelFetch(ground, ivec2(floor(p)) & ivec2(${SIZE - 1}), 0).r; }
/** Water, or a road tile laid over it: a bridge. */
bool overWater(vec2 p) {
  uint b = byteAt(p), k = b & 15u, d = b >> 4;
  return k == 4u || k == 7u || (k == 5u && (d == 1u || d == 2u));
}
// A raised rail with capped posts, coach bolts and boards scuffed along the same tracks as the road.
vec3 timber(float along, float edge, float across, int style) {
  float post = mod(along, 30.0);
  if (edge < 5.0 && post < 5.0) {
    if (post < 1.0 || edge < 1.0 || post >= 4.0 || edge >= 4.0) return BARK[0];
    return post < 2.0 || edge < 2.0 ? PAPER[0] : BARK[4];
  }
  if (edge < 3.0) return edge < 1.0 ? BARK[2] : edge < 2.0 ? EARTH[2] : BARK[0];
  float u = mod(along, 6.0);
  if (u < 1.0) return BARK[0];
  if (u >= 3.0 && u < 4.0 && edge >= 4.0 && edge < 5.0) return STONE[2];
  float wood = hash(int(floor(along / 6.0)), 0, 91);
  float grain = hash(int(floor(along)), int(floor(across / 9.0)), 92);
  vec3 c = mix(BARK[2], EARTH[2], 0.18 + wood * 0.52 + grain * 0.22);
  if (u < 2.0) c = mix(c, PAPER[0], 0.26);
  if (style == 2 && abs(abs(across) - 12.5) < 1.8 + grain * 1.8) c = mix(c, EARTH[2], 0.34);
  return edge < 4.0 ? mix(c, BARK[0], 0.58) : c;
}
void main() {
  // The art pixel, reached for a little past the frame pixel's middle (as the ground's is), and its middle in tiles.
  vec2 a = floor(art + 4.0 / scale), p = (a + 0.5) / 16.0;
  int style = int(m.y);
  bool round = m.x == 2.0;
  float hw = round ? g.z : HALF[style];
  // Across the line (d), the point of the line beside the pixel (on), and how far along it (along).
  float d, along = 0.0;
  vec2 on, normal = vec2(0.0), q = p - g.xy;
  if (m.x == 0.0) {
    vec2 v = g.zw - g.xy;
    float len = length(v);
    vec2 u = v / max(len, 1e-6);
    float t = dot(q, u);
    if (t < 0.0 || t > len) discard;
    normal = vec2(-u.y, u.x);
    d = dot(q, normal);
    on = g.xy + u * t;
    along = dot(p, u);
  } else if (m.x == 1.0) {
    float r = length(q), mid = (m.z + m.w) * 0.5, h = abs(m.w - m.z) * 0.5;
    vec2 dm = vec2(cos(mid), sin(mid));
    float rel = atan(dm.x * q.y - dm.y * q.x, dot(dm, q));
    if (abs(rel) > h + 1e-5) discard;
    d = r - g.z;
    normal = q / max(r, 1e-6);
    on = g.xy + normal * g.z;
    along = (mid + rel) * g.z;
  } else {
    d = length(q);
    normal = q / max(d, 1e-6);
    on = g.xy + normal * hw;
  }
  // Sample the wheel track in world space. Projecting on the normal keeps a bend continuous
  // where a straight meets an arc, even if the next piece was surveyed in the other direction.
  if (pass == 0 && abs(d) < hw - 1.0) discard;
  bool bridge = !round && overWater(on);
  vec2 stepAlong = vec2(normal.y, -normal.x);
  bool bank = !round && !bridge && (overWater(on - stepAlong) || overWater(on + stepAlong));
  float margin = 0.0;
  if (!bridge && style > 0) {
    margin = bank ? 0.0625 : style == 2 ? 0.375 : 0.15625;
    if (!round) {
      vec2 drift = vec2(vnoise(on.x / 7.0, on.y / 9.0, 407), vnoise(on.x / 9.0, on.y / 7.0, 409)) - 0.5;
      // The projection is at most sqrt(0.5). Even on the outside of a turn, stay inside the road.
      d -= dot(normal, drift) * 1.4 * margin;
    }
  }
  float ad = abs(d), w = hw - margin - (pass == 1 ? 1.0 / 16.0 : 0.0);
  bool deep = ad < w - (pass == 0 ? 4.0 : 10.0) / 16.0;
  if (pass == 0 && deep) discard;
  if (!deep) {
    vec2 e = margin > 0.0 ? a : on * 16.0;
    int seed = margin == 0.0 && d >= 0.0 ? 402 : 401;
    float fray = margin > 0.0 ? 3.99 : 2.99;
    if (!bridge) w -= floor(vnoise(e.x / 9.0, e.y / 9.0, seed) * fray) / 16.0;
    if (ad >= w) discard;
    // The rims alone in the first pass: every surface covers the rest of its way in the second.
    if (pass == 0 && ad < w - 1.0 / 16.0) discard;
  }
  vec3 c;
  ivec2 ai = ivec2(a);
  float px = ad * 16.0, edge = (w - ad) * 16.0;
  bool street = margin > 0.0 && edge < 10.0 && paved(byteAt(on + normal * (round ? 0.5 : sign(d) * (hw + 0.5))));
  if (pass == 0 && !street) c = bridge ? BARK[0] : style == 0 ? mix(EARTH[0], DEEP[1], 0.3) : mix(EARTH[0], GREEN[1], 0.52);
  else if (bridge) c = timber(along * 16.0, edge, d * 16.0, style);
  else {
    float wear = vnoise(a.x / 15.0, a.y / 8.0, 41);
    float grain = hash(ai.x >> 1, ai.y >> 1, 44);
    c = streetSurface(ai, grain, bank || (street && edge < 2.0 + 7.0 * wear));
    if (style == 2 && !round) {
      // A broken pair of ruts. The dry stretches lose their dark centres and the grass comes back.
      float rut = abs(px - 11.5 - 2.0 * wear);
      if (rut < 1.3 + wear + grain && wear < 0.72) c = mix(EARTH[0], c, 0.24 + 0.8 * wear);
      else if (rut < 4.0 && grain > 0.42) c = mix(c, EARTH[2], 0.48);
      else if (px < 3.0 && wear < 0.34) c = mix(c, GREEN[1], grain > 0.8 ? 0.65 : 0.28);
    } else if (style == 1 && !round && px < 4.0 && vnoise(a.x / 7.0, a.y / 7.0, 52) > 0.45) c = EARTH[2];
    else if (style == 0) c = hash(ai.x, ai.y >> 1, 44) > 0.96 ? EARTH[2] : EARTH[1];
    // The verge creeping in at the edge, a stone now and then.
    if (style == 0) {
      if (edge < 2.0 && hash(ai.x, ai.y, 50) > 0.6) c = mix(c, GREEN[1], 0.45);
    } else if (!street && edge < 5.0 + wear * 2.0) {
      float grass = hash(ai.x, ai.y, 50);
      if (edge < 1.0 + 2.0 * wear + 2.8 * grass) c = mix(c, GREEN[1], grass > 0.67 ? 0.72 : 0.38);
      int leaf = tuft(ai.x, ai.y);
      if (leaf != 0) c = leaf < 0 ? GREEN[0] : GREEN[3];
    }
    if (hash(ai.x >> 1, ai.y, 43) > 0.994) c = STONE[1];
  }
  colour = vec4(c * lightAt(p), bridge ? ${MARK.bridge} : ${MARK.road});
}`;

/** Each piece's box in the world (west, north, east, south), its half width and two art pixels about it. */
function* boxesOf(pieces: Float32Array): Generator<void, Float32Array> {
  const out = new Float32Array((pieces.length / 8) * 4);
  for (let k = 0; k < pieces.length; k += 8) {
    if (k % (512 * 8) === 0) yield;
    const x = pieces[k] ?? 0,
      y = pieces[k + 1] ?? 0,
      r = pieces[k + 2] ?? 0;
    const type = pieces[k + 4];
    let more = (type === 2 ? r : (HALF[pieces[k + 5] ?? 0] ?? 2)) + 0.25;
    // A straight's ends; an arc's ends and middle, bulged by its sagitta; a round's middle.
    let x0 = x,
      y0 = y,
      x1 = x,
      y1 = y;
    if (type === 1) {
      const a = pieces[k + 6] ?? 0,
        b = pieces[k + 7] ?? 0,
        mid = (a + b) / 2;
      const ax = x + r * Math.cos(a),
        bx = x + r * Math.cos(b),
        mx = x + r * Math.cos(mid);
      const ay = y + r * Math.sin(a),
        by = y + r * Math.sin(b),
        my = y + r * Math.sin(mid);
      x0 = Math.min(ax, bx, mx);
      x1 = Math.max(ax, bx, mx);
      y0 = Math.min(ay, by, my);
      y1 = Math.max(ay, by, my);
      more += r * (1 - Math.cos(Math.abs(b - a) / 2));
    } else if (type !== 2) {
      const end = pieces[k + 3] ?? 0;
      x0 = Math.min(x, r);
      x1 = Math.max(x, r);
      y0 = Math.min(y, end);
      y1 = Math.max(y, end);
    }
    const i = k / 2;
    out[i] = x0 - more;
    out[i + 1] = y0 - more;
    out[i + 2] = x1 + more;
    out[i + 3] = y1 + more;
  }
  return out;
}

export interface RoadShapes {
  readonly pieces: Float32Array;
  readonly boxes: Float32Array;
}

/** Lay out the network off the card so a long road can be made across turns. */
export function* layRoads(world: World, bridges: readonly Crossing[] = []): Generator<void, RoadShapes> {
  const pieces = yield* makePieces(world, bridges);
  const boxes = yield* boxesOf(pieces);
  return { pieces, boxes };
}

/** The country's ways on a card: their pieces and boxes, and the program that lays those a frame sees. */
export class Roads {
  readonly #gl: WebGL2RenderingContext;
  readonly program: WebGLProgram;
  readonly #quads: WebGLVertexArrayObject;
  readonly #pieces: Float32Array;
  readonly #boxes: Float32Array;
  /** The pieces a frame sees, in their order, as sent to the card. */
  readonly #seen: Float32Array;
  readonly #buffer: WebGLBuffer;

  constructor(
    gl: WebGL2RenderingContext,
    made: (vs: string, fs: string) => WebGLProgram,
    light: string,
    shape: RoadShapes,
  ) {
    this.#gl = gl;
    this.program = made(ROADS_V, roadsF(light));
    const { pieces } = shape;
    this.#pieces = pieces;
    this.#boxes = shape.boxes;
    this.#seen = new Float32Array(pieces.length);
    this.#quads = gl.createVertexArray();
    gl.bindVertexArray(this.#quads);
    const corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = INPUTS.indexOf("corner");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    this.#buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    storage(gl).buffers.roads = 32 + pieces.byteLength;
    gl.bufferData(gl.ARRAY_BUFFER, pieces.byteLength, gl.DYNAMIC_DRAW);
    for (const [name, off] of [
      ["geo", 0],
      ["what", 16],
    ] as const) {
      const at = INPUTS.indexOf(name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 32, off);
      gl.vertexAttribDivisor(at, 1);
    }
    gl.bindVertexArray(null);
  }

  /**
   * The ways over a frame `w` by `h` pixels seen by `cam`, the ground on unit 0 and the height on unit 2: those pieces
   * whose boxes it sees, rims, then surfaces, unblended.
   */
  draw(cam: Camera, w: number, h: number): void {
    const gl = this.#gl;
    const p = this.program;
    const [x0, x1] = [cam.x - w / 2 / cam.scale, cam.x + w / 2 / cam.scale];
    const [y0, y1] = [cam.y - h / 2 / cam.scale, cam.y + h / 2 / cam.scale];
    const b = this.#boxes;
    let count = 0;
    for (let i = 0; i * 4 < b.length; i++) {
      const o = i * 4;
      if ((b[o] ?? 0) > x1 || (b[o + 2] ?? 0) < x0 || (b[o + 1] ?? 0) > y1 || (b[o + 3] ?? 0) < y0) continue;
      this.#seen.set(this.#pieces.subarray(i * 8, i * 8 + 8), count * 8);
      count++;
    }
    if (count === 0) return;
    gl.useProgram(p);
    const loc = uniforms(gl, p);
    gl.uniform2f(loc("centre"), cam.x, cam.y);
    gl.uniform1f(loc("scale"), cam.scale);
    gl.uniform2f(loc("size"), w, h);
    gl.uniform1i(loc("ground"), 0);
    gl.uniform1i(loc("height"), 2);
    const vao: unknown = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    // Unblended, never asking the card how it was blending (an answer waits on its whole queue): the painter sets its
    // own again after a custom draw, and what is drawn after the ways into a tile sets its own (`laidOver`).
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.#quads);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.#seen, 0, count * 8);
    for (const pass of [0, 1]) {
      gl.uniform1i(loc("pass"), pass);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    gl.bindVertexArray(vao instanceof WebGLVertexArrayObject ? vao : null);
  }
}
