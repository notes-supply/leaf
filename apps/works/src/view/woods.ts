/**
 * The country's woods on the card: on a tile of woods now and then a tree of the wood's kind (broad, pine,
 * wet, old: `art/woods.ts`, as the old country chose them), else now and then undergrowth, each drawn
 * whole from one texture of their pictures, its shade at its foot, north to south so that the nearer
 * stands in front. A tree whose picture would leave the woods stands back, so no crown crosses a lane
 * or a plot's fence: undergrowth in its place where that fits.
 */

import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { SIZE } from "@sequoia-leaf/world";
import { VERGE } from "@sequoia-leaf/world/roads";

import type { Sprite } from "../art/pal.ts";
import { type WoodPictures, woodPictures } from "../art/woods.ts";
import type { Camera } from "./camera.ts";
import { uniforms } from "./program.ts";
import { storage } from "./storage.ts";
import { MAP_NOISE } from "./yard-ground.ts";

const LISTS = [
  "broad",
  "pines",
  "birches",
  "giants",
  "under",
  "tufts",
  "yarrow",
  "heather",
  "poppies",
  "rushes",
] as const satisfies readonly (keyof WoodPictures)[];

/** The pictures side by side in one canvas: each one's box in it and its foot, and where each list starts. */
interface Atlas {
  readonly canvas: HTMLCanvasElement;
  readonly boxes: readonly (readonly [number, number, number, number])[];
  readonly feet: readonly (readonly [number, number])[];
  readonly lists: Readonly<Record<(typeof LISTS)[number], readonly [number, number]>>;
}

function atlasOf(pics: WoodPictures): Atlas {
  const all: Sprite[] = LISTS.flatMap((l) => [...pics[l]]);
  const { c, g } = makeCanvas(
    all.reduce((x, s) => x + s.c.width + 1, 0),
    Math.max(...all.map((s) => s.c.height)),
  );
  const boxes: [number, number, number, number][] = [];
  let x = 0;
  for (const s of all) {
    g.drawImage(s.c, x, 0);
    boxes.push([x, 0, s.c.width, s.c.height]);
    x += s.c.width + 1;
  }
  // A list's first picture is after all those of the lists before it.
  const at = (l: (typeof LISTS)[number]): readonly [number, number] => [
    LISTS.slice(0, LISTS.indexOf(l)).reduce((n, m) => n + pics[m].length, 0),
    pics[l].length,
  ];
  const lists = {
    broad: at("broad"),
    pines: at("pines"),
    birches: at("birches"),
    giants: at("giants"),
    under: at("under"),
    tufts: at("tufts"),
    yarrow: at("yarrow"),
    heather: at("heather"),
    poppies: at("poppies"),
    rushes: at("rushes"),
  };
  return { canvas: c, boxes, feet: all.map((s) => [s.ax, s.ay] as const), lists };
}

/** How far a picture reaches from the tile its foot is on, in tiles: left and right, up, and down (its shade). */
const REACH = { side: 2, up: 4, down: 1 } as const;

/** Each tile's tree or undergrowth, placed, as quads over its picture and its shade, lit as the hills light its foot (`light`, a GLSL `lightAt`). */
const treesV = (a: Atlas, light: string): string => `#version 300 es
precision highp float;
precision highp int;
in vec2 corner;
uniform highp usampler2D ground;
uniform sampler2D height;
uniform vec2 centre;
uniform float scale;
uniform vec2 size;
/** The first tile of those whose trees are drawn, and how many tiles to a row of them. */
uniform ivec2 first;
uniform int across;
out vec2 art;
flat out vec4 box;
flat out vec2 corner0;
flat out vec2 foot;
flat out vec4 bounds;
flat out float lit;
const float N = ${SIZE}.0;
${light}
const int PICS = ${a.boxes.length};
uniform vec4 BOX[PICS];
uniform vec2 FOOT[PICS];
${MAP_NOISE}
uint byteAt(ivec2 t) { return texelFetch(ground, t & ivec2(${SIZE - 1}), 0).r; }
bool wooded(vec2 p) { return (byteAt(ivec2(floor(p / 16.0))) & 15u) == 1u; }
int pick(int from, int count, float r) { return from + min(count - 1, int(r * float(count))); }
bool meadow(uint b) { return ((b & 15u) == 0u && b != ${VERGE}u) || (b & 15u) == 8u; }
bool grows(vec2 p) { return meadow(byteAt(ivec2(floor(p / 16.0)))); }
int wild(uint b, float r, float k, float n, vec2 f) {
  vec2 q = f/16.0;
  bool wet = (b&15u) == 8u || (b>>6) >= 2u;
  float bank = vnoise(q.x*.16 + q.y*.052, q.y*.31, 732);
  float thick = smoothstep(.39,.84,bank);
  if (r > .021 + thick*.61 + (wet ? .11 : 0.0)) return -1;
  float soil = vnoise(q.x*.057, q.y*.087, 739);
  int i;
  if (wet && k < .60) i = pick(${a.lists.rushes[0]}, ${a.lists.rushes[1]}, n);
  else if (k < .32 || thick < .41) i = pick(${a.lists.tufts[0]}, ${a.lists.tufts[1]}, n);
  else if (k < .63 && thick > .60) i = pick(${a.lists.under[0]}, ${a.lists.under[1]}, n);
  else if (((b>>4)&3u) == 1u || soil < .34) i = pick(${a.lists.heather[0]}, ${a.lists.heather[1]}, n);
  else if (soil < .68) i = pick(${a.lists.yarrow[0]}, ${a.lists.yarrow[1]}, n);
  else i = pick(${a.lists.poppies[0]}, ${a.lists.poppies[1]}, n);
  vec2 left = f-FOOT[i];
  return grows(left+vec2(2.0,4.0)) && grows(left+vec2(BOX[i].z-2.0,4.0))
    && grows(vec2(left.x+1.0, f.y)) && grows(vec2(left.x+BOX[i].z-1.0, f.y)) ? i : -1;
}
/** Whether picture \`i\` with its foot at \`f\` lies within the woods: its lower corners and its top. */
bool fits(int i, vec2 f) {
  vec4 b = BOX[i];
  vec2 lo = f - FOOT[i];
  return wooded(vec2(lo.x + 2.0, f.y - 2.0)) && wooded(vec2(lo.x + b.z - 3.0, f.y - 2.0)) && wooded(vec2(f.x, lo.y + 3.0));
}
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  ivec2 t = first + ivec2(gl_InstanceID % across, gl_InstanceID / across);
  uint b = byteAt(t);
  bool woodlot = (b & 15u) == 1u;
  if (!woodlot && !meadow(b)) return;
  uint wood = (b >> 4) & 3u;
  float r = hash(t.x, t.y, 801), kind = hash(t.x, t.y, 802), n = hash(t.x, t.y, 803);
  vec2 f = vec2(t) * 16.0 + vec2(8.0 + floor((hash(t.x, t.y, 804) - 0.5) * 10.0), 13.0 + floor((hash(t.x, t.y, 805) - 0.5) * 6.0));
  float dense = wood == 1u ? 0.7 : wood == 2u ? 0.45 : wood == 3u ? 0.42 : 0.55;
  int i = -1;
  if (!woodlot) i = wild(b,r,kind,n,f);
  else if (r < dense) {
    if (wood == 1u) i = kind < 0.1 ? pick(${a.lists.birches[0]}, ${a.lists.birches[1]}, n) : pick(${a.lists.pines[0]}, ${a.lists.pines[1]}, n);
    else if (wood == 2u) i = kind < 0.2 ? pick(${a.lists.broad[0]}, ${a.lists.broad[1]}, n) : pick(${a.lists.birches[0]}, ${a.lists.birches[1]}, n);
    else if (wood == 3u) i = kind < 0.45 ? pick(${a.lists.giants[0]}, ${a.lists.giants[1]}, n) : pick(${a.lists.broad[0] + 3}, ${a.lists.broad[1] - 3}, n);
    else i = kind < 0.08 ? pick(${a.lists.pines[0]}, ${a.lists.pines[1]}, n) : kind < 0.16 ? pick(${a.lists.birches[0]}, ${a.lists.birches[1]}, n) : pick(${a.lists.broad[0]}, ${a.lists.broad[1]}, n);
    if (!fits(i, f)) i = -1;
  }
  if (woodlot && i < 0 && r < dense + (1.0 - dense) * (wood == 2u ? 0.5 : 0.35)) {
    i = pick(${a.lists.under[0]}, ${a.lists.under[1]}, n);
    if (!fits(i, f)) return;
  }
  if (i < 0) return;
  box = BOX[i];
  foot = f;
  lit = lightAt(f / 16.0);
  corner0 = f - FOOT[i];
  // The picture, and its shade about its foot below it (\`TREES_F\`): drawn an art pixel wider each way, and
  // cut to it by the shader, so that a frame whose pixels' middles fall on its edges (8 a tile) has all of it.
  bounds = vec4(corner0, corner0.x + box.z, max(corner0.y + box.w, f.y + 3.0));
  art = mix(bounds.xy - 1.0, bounds.zw + 1.0, corner);
  vec2 s = (art / 16.0 - centre) * scale + size * 0.5;
  gl_Position = vec4(s.x / size.x * 2.0 - 1.0, 1.0 - s.y / size.y * 2.0, 0.0, 1.0);
}`;

/** A picture's pixels where they are solid, else its shade on the ground about its foot, a little to the south-east. */
const TREES_F = `#version 300 es
precision highp float;
precision highp int;
in vec2 art;
flat in vec4 box;
flat in vec2 corner0;
flat in vec2 foot;
flat in vec4 bounds;
flat in float lit;
uniform sampler2D atlas;
uniform float scale;
out vec4 colour;
void main() {
  // The art pixel, reached for a little past the frame pixel's middle (as the ground's is, \`CLOSE\`).
  vec2 a = floor(art + 4.0 / scale);
  if (a.x < bounds.x || a.y < bounds.y || a.x >= bounds.z || a.y >= bounds.w) discard;
  ivec2 t = ivec2(a - corner0);
  if (t.x >= 0 && t.y >= 0 && t.x < int(box.z) && t.y < int(box.w)) {
    vec4 c = texelFetch(atlas, ivec2(box.xy) + t, 0);
    if (c.a > 0.5) { colour = vec4(c.rgb * lit, 1.0); return; }
  }
  vec2 d = (a + 0.5 - foot - vec2(box.z * 0.1, -0.5)) / vec2(box.z * 0.45, 2.5);
  if (dot(d, d) > 1.0) discard;
  float shade = box.w <= 16.0 ? 0.19 : 0.4;
  colour = vec4(vec3(0.078, 0.039, 0.11) * shade, shade);
}`;

/** The woods' trees and undergrowth on a card: their pictures' texture and the program that lays them. */
export class Woods {
  readonly #gl: WebGL2RenderingContext;
  readonly program: WebGLProgram;
  readonly #atlas: WebGLTexture;
  readonly #boxes: Float32Array;
  readonly #feet: Float32Array;
  #loc: ReturnType<typeof uniforms> | null = null;

  constructor(
    gl: WebGL2RenderingContext,
    made: (vs: string, fs: string) => WebGLProgram,
    light: string,
    pictures = woodPictures(),
  ) {
    this.#gl = gl;
    const a = atlasOf(pictures);
    this.program = made(treesV(a, light), TREES_F);
    this.#boxes = Float32Array.from(a.boxes.flat());
    this.#feet = Float32Array.from(a.feet.flat());
    this.#atlas = gl.createTexture();
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, this.#atlas);
    const premultiplied = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) === true;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    storage(gl).textures.woods = a.canvas.width * a.canvas.height * 4;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, a.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** The atlas is fixed. Send the boxes and feet once after linking, so the driver
   * need not expand a table of constants at every lookup in the vertex shader. */
  #bind() {
    const gl = this.#gl;
    const loc = uniforms(gl, this.program);
    gl.uniform4fv(loc("BOX"), this.#boxes);
    gl.uniform2fv(loc("FOOT"), this.#feet);
    gl.uniform1i(loc("ground"), 0);
    gl.uniform1i(loc("height"), 2);
    gl.uniform1i(loc("atlas"), 6);
    return loc;
  }

  /**
   * The trees over a frame `w` by `h` pixels seen by `cam`, the ground on unit 0, the height on unit 2
   * and the program's corners bound: those of every tile whose picture may reach into it, over what is
   * drawn there.
   */
  draw(cam: Camera, w: number, h: number): void {
    const gl = this.#gl;
    const p = this.program;
    const [x0, x1] = [
      Math.floor(cam.x - w / 2 / cam.scale) - REACH.side,
      Math.floor(cam.x + w / 2 / cam.scale) + REACH.side,
    ];
    const [y0, y1] = [
      Math.floor(cam.y - h / 2 / cam.scale) - REACH.down,
      Math.floor(cam.y + h / 2 / cam.scale) + REACH.up,
    ];
    gl.useProgram(p);
    const loc = (this.#loc ??= this.#bind());
    gl.uniform2f(loc("centre"), cam.x, cam.y);
    gl.uniform1f(loc("scale"), cam.scale);
    gl.uniform2f(loc("size"), w, h);
    gl.uniform2i(loc("first"), x0, y0);
    gl.uniform1i(loc("across"), x1 - x0 + 1);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, this.#atlas);
    gl.activeTexture(gl.TEXTURE0);
    laidOver(gl, () => gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, (x1 - x0 + 1) * (y1 - y0 + 1)));
  }
}

/**
 * Draws laid over what is there, as the painter lays its own (its colours premultiplied). It never asks the card
 * how it was blending: an answer waits for everything the card has queued, every other page's too. The painter
 * sets its own blending again after a custom draw (`painter-gl.ts`).
 */
export function laidOver(gl: WebGL2RenderingContext, draw: () => void): void {
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  draw();
}
