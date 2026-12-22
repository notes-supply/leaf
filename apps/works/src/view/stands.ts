import { GREEN, STONE } from "@sequoia-leaf/kit/palette.ts";
import { ell, paint } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas, vnoise } from "@sequoia-leaf/kit/util.ts";
import { SIZE, STAND, type Stand, type StandKind, type Town, type World } from "@sequoia-leaf/world";
import { FRONT_LOOKS, grownStands, type Land } from "@sequoia-leaf/world/sprawl";

import { front, streetTrees } from "../art/country/fronts.ts";
import { townPictures } from "../art/country/sprites.ts";
import { trunk } from "../art/nature.ts";
import { DEEP, spr, type Sprite, tone } from "../art/pal.ts";
import type { Camera } from "./camera.ts";
import { INPUTS, uniforms } from "./program.ts";
import { storage } from "./storage.ts";
import { laidOver } from "./woods.ts";

/** A redwood's crown `w` wide and `h` tall: a spire widening down in drooping tiers, rounded off at its foot. */
function redwoodCrown(w: number, h: number, seed: number): HTMLCanvasElement {
  const tier = 18;
  return paint(w, h, (x, y) => {
    const t = y / h;
    const body = Math.min(1, 0.1 + t * 1.2) * (t > 0.84 ? Math.sqrt((1 - t) / 0.16) : 1);
    // Each tier's top is tucked under the one above, its foot spread wide.
    const down = (y % tier) / tier;
    const off = Math.abs(x + 0.5 - w / 2);
    const half = (w / 2) * body * (0.7 + 0.3 * down) + (vnoise(x / 3, y / 3, seed) - 0.5) * 6;
    if (off > half) return null;
    const lit = (-(x - w / 2) / w - (y - h / 2) / h) * 1.5;
    const shade =
      0.9 + lit * 1.6 + down * 1.1 - (off / Math.max(half, 1)) * 0.4 + (vnoise(x / 4, y / 3, seed + 1) - 0.5) * 1.4;
    return tone([DEEP[2], GREEN[0], GREEN[1], GREEN[2], GREEN[3]], shade);
  });
}

/**
 * The capital's great redwood, the largest thing on its square: the yard's own furrowed trunk, about three tiles
 * across, under a tiered crown six wide and nine tall, on a ring of stones; twelve tiles tall in all.
 */
function greatRedwood(): Sprite {
  const [w, h, foot] = [96, 192, 182];
  const bark = trunk(22, 124, 11, 0);
  const { c, g } = makeCanvas(w, h);
  // The stone ring round its foot, earth within.
  ell(g, w / 2, foot, 46, 8, STONE[2]);
  ell(g, w / 2, foot - 1, 44, 7, STONE[3]);
  ell(g, w / 2, foot, 38, 5, "#3a2a1e");
  g.drawImage(bark.c, w / 2 - bark.ax, foot - 2 - bark.ay);
  g.drawImage(redwoodCrown(w, 144, 577), 0, 8);
  return spr(c, w / 2, h - 2);
}

type Paint = () => Sprite;

const art: Readonly<Record<StandKind, readonly Paint[]>> = {
  ...townPictures,
  redwood: [greatRedwood],
  front: Array.from({ length: 3 * FRONT_LOOKS }, (_, look) => () => front(look)),
  tree: streetTrees,
};

const grown = new WeakMap<World, readonly Stand[]>();
export const standsOf = (world: World): readonly Stand[] => grown.get(world) ?? world.stands;

export function* growTowns(world: World, landOf: (t: Town) => Land | null): Generator<void, readonly Stand[]> {
  const had = grown.get(world);
  if (had) return had;
  const stands = yield* grownStands(world, landOf);
  grown.set(world, stands);
  return stands;
}

export interface StandPictures {
  readonly all: readonly Sprite[];
  readonly placed: readonly [number, number, number][];
}

export function* paintStands(stands: readonly Stand[]): Generator<void, StandPictures> {
  const slots = new Map<Paint, number>();
  const all: Sprite[] = [];
  const placed: [number, number, number][] = [];
  for (const s of stands) {
    const list = art[s.kind];
    const draw = list[s.look % list.length];
    if (!draw) throw new Error(`No picture for ${s.kind} ${s.look}`);
    let slot = slots.get(draw);
    if (slot === undefined) {
      const p = draw();
      const { w, h, reach } = STAND[s.kind];
      if (p.c.width > w * 16 + 2 || p.c.height > (h + reach) * 16 + 2)
        throw new Error(`Picture larger than its stand: ${s.kind} ${s.look}: ${p.c.width}x${p.c.height}`);
      slot = all.length;
      slots.set(draw, slot);
      all.push(p);
      yield;
    }
    placed.push([(s.x + s.w / 2) * 16, (s.y + s.h) * 16, slot]);
  }
  placed.sort((a, b) => a[1] - b[1]);
  return { all, placed };
}

const vec = (n: number[]): string => n.map((v) => v.toFixed(1)).join(", ");

const standsV = (boxes: readonly number[][], feet: readonly number[][], light: string): string => `#version 300 es
precision highp float;
in vec2 corner;
in vec3 stand;
uniform sampler2D height;
uniform vec2 centre;
uniform float scale;
uniform vec2 size;
out vec2 art;
flat out vec4 box;
flat out vec2 corner0;
flat out vec2 foot;
flat out float lit;
const int PICS = ${boxes.length};
const vec4 BOX[PICS] = vec4[PICS](${boxes.map((b) => `vec4(${vec(b)})`).join(", ")});
const vec2 FOOT[PICS] = vec2[PICS](${feet.map((f) => `vec2(${vec(f)})`).join(", ")});
const float N = ${SIZE}.0;
${light}
void main() {
  int i = int(stand.z);
  box = BOX[i];
  foot = stand.xy;
  lit = lightAt(foot / 16.0);
  corner0 = foot - FOOT[i];
  art = mix(corner0, vec2(corner0.x + box.z, max(corner0.y + box.w, foot.y + 3.0)), corner);
  vec2 s = (art / 16.0 - centre) * scale + size * 0.5;
  gl_Position = vec4(s.x / size.x * 2.0 - 1.0, 1.0 - s.y / size.y * 2.0, 0.0, 1.0);
}`;

/** A picture's pixels where they are solid, else its shade on the ground about its foot. */
const STANDS_F = `#version 300 es
precision highp float;
precision highp int;
in vec2 art;
flat in vec4 box;
flat in vec2 corner0;
flat in vec2 foot;
flat in float lit;
uniform sampler2D atlas;
out vec4 colour;
void main() {
  vec2 a = floor(art);
  ivec2 t = ivec2(a - corner0);
  if (t.x >= 0 && t.y >= 0 && t.x < int(box.z) && t.y < int(box.w)) {
    vec4 c = texelFetch(atlas, ivec2(box.xy) + t, 0);
    if (c.a > 0.5) { colour = vec4(c.rgb * lit, 1.0); return; }
  }
  vec2 d = (a + 0.5 - foot - vec2(0.0, -0.5)) / vec2(box.z * 0.55, 2.5);
  if (dot(d, d) > 1.0) discard;
  colour = vec4(vec3(0.078, 0.039, 0.11) * 0.4, 0.4);
}`;

/** The towns' stands on a card: their pictures' texture, the program that lays them, and one instance for each. */
export class Stands {
  readonly #gl: WebGL2RenderingContext;
  readonly program: WebGLProgram;
  readonly #atlas: WebGLTexture;
  readonly #quads: WebGLVertexArrayObject;
  readonly #count: number;

  constructor(
    gl: WebGL2RenderingContext,
    made: (vs: string, fs: string) => WebGLProgram,
    light: string,
    { all, placed }: StandPictures,
  ) {
    this.#gl = gl;
    const tall = Math.max(...all.map((s) => s.c.height)) + 1;
    const wide = Math.max(2048, ...all.map((s) => s.c.width + 1));
    const boxes: number[][] = [];
    let [x, y] = [0, 0];
    for (const s of all) {
      if (x + s.c.width >= wide) [x, y] = [0, y + tall];
      boxes.push([x, y, s.c.width, s.c.height]);
      x += s.c.width + 1;
    }
    const { c, g } = makeCanvas(y ? wide : x, y + tall);
    all.forEach((s, i) => g.drawImage(s.c, boxes[i]?.[0] ?? 0, boxes[i]?.[1] ?? 0));
    this.program = made(
      standsV(
        boxes,
        all.map((s) => [s.ax, s.ay]),
        light,
      ),
      STANDS_F,
    );
    this.#atlas = gl.createTexture();
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.#atlas);
    const premultiplied = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) === true;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE0);
    this.#count = placed.length;
    this.#quads = gl.createVertexArray();
    gl.bindVertexArray(this.#quads);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = INPUTS.indexOf("corner");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    const data = new Float32Array(placed.flat());
    storage(gl).textures.stands = c.width * c.height * 4;
    storage(gl).buffers.stands = 32 + data.byteLength;
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stand = INPUTS.indexOf("stand");
    gl.enableVertexAttribArray(stand);
    gl.vertexAttribPointer(stand, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(stand, 1);
    gl.bindVertexArray(null);
  }

  /** The stands over a frame `w` by `h` pixels seen by `cam`, the height on unit 2, over what is drawn there. */
  draw(cam: Camera, w: number, h: number): void {
    const gl = this.#gl;
    const p = this.program;
    gl.useProgram(p);
    const loc = uniforms(gl, p);
    gl.uniform2f(loc("centre"), cam.x, cam.y);
    gl.uniform1f(loc("scale"), cam.scale);
    gl.uniform2f(loc("size"), w, h);
    gl.uniform1i(loc("height"), 2);
    gl.uniform1i(loc("atlas"), 7);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.#atlas);
    gl.activeTexture(gl.TEXTURE0);
    const vao: unknown = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    gl.bindVertexArray(this.#quads);
    laidOver(gl, () => gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.#count));
    gl.bindVertexArray(vao instanceof WebGLVertexArrayObject ? vao : null);
  }
}
