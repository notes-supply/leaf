/**
 * The yard's floor on the graphics card: the rules of `art/ground.ts`'s `floorOf` as a fragment shader,
 * an art pixel at a time, from a texture of the land's tiles (what lies in the ground, the stream and its
 * fords, and whether the yard has cleared the plot). The same hashes and noise as the art, so it reads the same.
 */

import type { Land } from "@sequoia-leaf/factory";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { isRecord } from "@sequoia-leaf/kit/net.ts";
import type { CustomFrame } from "@sequoia-leaf/kit/painter.ts";
import { BARK, CREAM, EARTH, GOLD, GREEN, PAPER, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { report } from "@sequoia-leaf/kit/report.ts";

import { TILE } from "../art/belts.ts";
import { MARGIN } from "../art/ground.ts";
import { patchAt } from "../art/lying.ts";
import { CLAY, COAL, DEEP, IRON, LILAC } from "../art/pal.ts";
import type { Box, Cleared } from "../ground-source.ts";
import { FAR, type Lane } from "../lane.ts";
import { lap } from "../spent.ts";
import { BUSH_IN, BUSH_OUT, BUSH_VERTEX, Bushes, HEDGE_PAINT, nearCleared, placeBushes, yardRow } from "./hedge.ts";
import { uniforms } from "./program.ts";
import { storage } from "./storage.ts";

const channels = (hex: string): string[] =>
  [1, 3, 5].map((i) => (Number.parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(5));
const vec3 = (hex: string): string => `vec3(${channels(hex).join(", ")})`;
const ramp = (name: string, hexes: readonly string[]): string =>
  `const vec3 ${name}[${hexes.length}] = vec3[${hexes.length}](${hexes.map(vec3).join(", ")});`;

/** A tile of the land as the shader reads it: what lies on it (its place in `LYING` and one), water (1, 2 forded), and cleared (1). */
export function yardTiles(land: Land, cleared: Cleared): Uint8Array {
  const out = new Uint8Array(land.w * land.h * 4);
  for (let i = 0; i < land.w * land.h; i++) {
    out[i * 4] = patchAt(land, i);
    out[i * 4 + 1] = land.water[i] === 1 ? (land.ford[i] === 1 ? 2 : 1) : 0;
    out[i * 4 + 2] = cleared(land.plot[i] ?? -1) ? 1 : 0;
    out[i * 4 + 3] = 255;
  }
  return out;
}

const RAMPS = { GREEN, EARTH, STONE, WATER, BARK, PAPER, GOLD, DEEP, CLAY, IRON, LILAC, COAL };
export const ramps = (...names: (keyof typeof RAMPS)[]): string =>
  names.map((name) => ramp(name, RAMPS[name])).join("\n");

const INKS = { CREAM, TAR: "#1f1b24", SALVAGE: "#7a6a5c" };

export const HASH = `uint hashU(int x, int y, int s) {
  uint h = (uint(x) * 374761393u) ^ (uint(y) * 668265263u) ^ (uint(s) * 1442695041u);
  h = (h ^ (h >> 13u)) * 1274126177u;
  return h ^ (h >> 16u);
}
float hash(int x, int y, int s) { return float(hashU(x, y, s)) / 4294967296.0; }`;

/** The map takes the four corners of each noise cell together. Keep the yard's order of
 * interpolation: even the last bit can decide which side of a bank an art pixel is on. */
export const MAP_NOISE = `${HASH}
float vnoise(float x, float y, int s) {
  vec2 p = vec2(x,y), f = p - floor(p);
  vec2 t = f*f*(3.0-2.0*f);
  uvec2 i = uvec2(ivec2(floor(p)));
  uvec4 h = (i.x + uvec4(0,1,0,1))*374761393u ^ (i.y + uvec4(0,0,1,1))*668265263u ^ uint(s)*1442695041u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  vec4 v = vec4(h ^ (h >> 16u)) / 4294967296.0;
  return v.x + (v.y-v.x)*t.x + (v.z-v.x)*t.y + (v.x-v.y-v.z+v.w)*t.x*t.y;
}`;

export const TUFT = `int tuft(int x, int y) {
  int gx = int(floor(float(x) / 13.0)), gy = int(floor(float(y) / 9.0));
  if (hash(gx, gy, 31) <= 0.62) return 0;
  int dx = x - (gx * 13 + 1 + int(floor(hash(gx, gy, 32) * 9.0)));
  int dy = y - (gy * 9 + 3 + int(floor(hash(gx, gy, 33) * 5.0)));
  if ((dx == 0 && dy == 0) || (dx == 2 && dy == 0)) return -1;
  return dx == 1 && dy == -1 ? 1 : 0;
}`;
const PATCH = `vec3 patchOf(int d, bool rim, float f, float g2, int x, int y, float jy) {
  if (d == 1) return rim ? GREEN[0] : g2 > 0.55 ? EARTH[0] : f > 0.9 ? BARK[1] : f < 0.08 ? GREEN[1] : GREEN[0];
  if (d == 2) return rim ? EARTH[0] : g2 > 0.8 ? STONE[1] : f > 0.95 ? STONE[2] : STONE[0];
  if (d == 3) return rim ? BARK[0] : f > 0.965 ? GOLD[0] : g2 > 0.8 ? BARK[2] : BARK[1];
  if (d == 4) {
    int m = int(floor(jy + vnoise(float(x) / 9.0, float(y) / 30.0, 47) * 6.0));
    return rim || m - 5 * (m / 5) == 0 ? CLAY[0] : g2 > 0.84 ? CLAY[2] : CLAY[1];
  }
  if (d == 5) return rim ? EARTH[2] : g2 > 0.7 ? PAPER[1] : f > 0.95 ? CREAM : PAPER[0];
  if (d == 6) return rim ? GREEN[0] : f > 0.975 ? GOLD[0] : g2 > 0.6 ? EARTH[0] : GREEN[0];
  if (d == 7) return rim ? EARTH[0] : f > 0.98 ? PAPER[1] : g2 > 0.62 ? SALVAGE : EARTH[0];
  if (d == 8) return rim ? EARTH[0] : f > 0.975 ? IRON[3] : g2 > 0.6 ? TAR : BARK[0];
  if (d == 9) return rim ? EARTH[0] : f > 0.985 ? LILAC[3] : g2 > 0.6 ? IRON[1] : IRON[2];
  return rim ? EARTH[0] : f > 0.92 ? COAL[2] : g2 > 0.55 ? COAL[0] : COAL[1];
}
`;

// One upload per program. The greens come first so the two variable grass indices
// can use the same array as the fixed colours. Keep the yard's five-place rounding.
const colours = new Map<string, string>();
for (const [name, hexes] of Object.entries(RAMPS)) hexes.forEach((hex, i) => colours.set(`${name}[${i}]`, hex));
for (const [name, hex] of Object.entries(INKS)) colours.set(name, hex);
const ink = new Map([...colours.keys()].map((name, i) => [name, `C[${i}]`]));
ink.set("GREEN", "C");
export const palette = Float32Array.from([...colours.values()].flatMap(channels), Number);
export const MAP_ART = `uniform vec3 C[${colours.size}];
${MAP_NOISE}
${PATCH}`;

export function withPalette(source: string): string {
  const first = source.indexOf("\n") + 1;
  // Keep the readable shader here. Send the driver just its tokens, with #version on its own line.
  return (
    source.slice(0, first) +
    source
      .slice(first)
      .replace(/\/\*[^]*?\*\/|\/\/[^\n]*/g, "")
      .replace(/\b[A-Z]+\b(?:\[\d+\])?/g, (name) => ink.get(name) ?? name)
      .replace(/(?<=\d)\.0\b|\b0\.(?=\d)/g, ".")
      .replace(/\s*([^\w.\s])\s*/g, "$1")
      .replace(/\s+/g, " ")
  );
}

/**
 * The ground art's hand in GLSL, shared by the yard's floor and the country's ground (`view/country.ts`):
 * the art's colour ramps, its hashes and value noise, the grass's tones and tufts, the ford's stones and
 * the soft-edged patch of each thing that lies in the ground. Pure functions of art pixels.
 */
const GROUND_ART = `${Object.entries(RAMPS)
  .map(([name, hexes]) => ramp(name, hexes))
  .join("\n")}
${Object.entries(INKS)
  .map(([name, hex]) => `const vec3 ${name} = ${vec3(hex)};`)
  .join("\n")}
const int TILE = ${TILE};

${HASH}
float vnoise(float x, float y, int s) {
  int xi = int(floor(x)), yi = int(floor(y));
  float fx = x - floor(x), fy = y - floor(y);
  float sx = fx * fx * (3.0 - 2.0 * fx), sy = fy * fy * (3.0 - 2.0 * fy);
  float a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
vec3 tone3(int i) { return GREEN[clamp(i, 0, 4)]; }

${TUFT}
bool stone(int x, int y, out vec3 c) {
  ivec2 cs[3] = ivec2[3](ivec2(3, 4), ivec2(8, 8), ivec2(13, 12));
  for (int k = 0; k < 3; k++) {
    float dx = float(x - cs[k].x), dy = float(y - cs[k].y);
    if (dx * dx * 0.6 + dy * dy > 4.5) continue;
    c = dy >= 1.5 ? STONE[0] : dx + dy <= -2.0 ? STONE[2] : STONE[1];
    return true;
  }
  return false;
}
${PATCH}`;

/** The picture's corner in the land's art pixels, its pixels to an art pixel, where the art pixel grid lies, its size, whether its rows run up, and the disc that clips it (art pixels from the corner; r below 0, none). */
const FRAME_IN = `uniform vec2 corner;
uniform float scale;
uniform vec2 origin;
uniform vec2 size;
uniform bool up;
uniform vec3 disc;`;

/** The art pixel under this pixel of the frame (`art`), and nothing drawn outside the disc. */
const ART_HERE = `  vec2 px = up ? gl_FragCoord.xy : vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 rel = px / scale + origin;
  if (disc.z >= 0.0 && distance(floor(rel) + 0.5, disc.xy) > disc.z + 0.5) discard;
  ivec2 art = ivec2(floor(corner + rel));`;

export const YARD_GROUND = `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D tiles;
uniform ivec2 land;
uniform vec2 depot;
/** A yard on its site, the country round it: its ground it has not cleared is the country's, its hedgerows over it (\`YARD_BUSHES_V\`). */
uniform bool sited;
/** The lane's field (\`lane.ts\`): its points in \`laneBox\` (their corner and size, in points from the land's corner). */
uniform highp usampler2D laneField;
uniform ivec4 laneBox;
/** A part made again: what it leaves to the country is wiped, not left as it was. */
uniform bool wipe;
${FRAME_IN}
out vec4 colour;
${GROUND_ART}
ivec2 tileOf(float x, float y) { return clamp(ivec2(floor(vec2(x, y) / float(TILE))), ivec2(0), land - 1); }
uvec4 at(ivec2 t) { return texelFetch(tiles, clamp(t, ivec2(0), land - 1), 0); }
bool wet(float x, float y) { return at(tileOf(x, y)).g > 0u; }
bool ringedWet(float x, float y, float r) { return wet(x - r, y) && wet(x + r, y) && wet(x, y - r) && wet(x, y + r); }
bool ringedDry(float x, float y, float r) { return !wet(x - r, y) && !wet(x + r, y) && !wet(x, y - r) && !wet(x, y + r); }
int lanePoint(int i, int j) {
  if (i < laneBox.x || j < laneBox.y || i >= laneBox.x + laneBox.z || j >= laneBox.y + laneBox.w) return ${FAR};
  return int(texelFetch(laneField, ivec2(i - laneBox.x, j - laneBox.y), 0).r);
}
/** How far a pixel of the land (none negative) is outside the lane's edge, as \`laneTd\` works it out: the same whole numbers. */
float laneAt(int x, int y) {
  int i = x / 4, j = y / 4, fx = x - 4 * i, fy = y - 4 * j;
  int s = (4 - fx) * (4 - fy) * lanePoint(i, j) + fx * (4 - fy) * lanePoint(i + 1, j)
    + (4 - fx) * fy * lanePoint(i, j + 1) + fx * fy * lanePoint(i + 1, j + 1);
  return float(s) / 64.0 - 16.0;
}
vec3 packedEarth(int x, int y, float td) {
  if (td > -2.2) return EARTH[0];
  if (hash(x >> 1, y, 43) > 0.994) return STONE[1];
  if (hash(x, y >> 1, 44) > 0.985) return EARTH[0];
  return vnoise(float(x) / 15.0, float(y) / 8.0, 41) > 0.62 ? EARTH[2] : EARTH[1];
}

vec3 floorAt(int x, int y) {
  float fx = float(x), fy = float(y);
  float mw = float(land.x * TILE), mh = float(land.y * TILE);
  if (fx < 0.0 || fy < 0.0 || fx >= mw || fy >= mh) return DEEP[clamp(int(floor(vnoise(fx / 12.0, fy / 9.0, 72) * 2.4 + 0.5)), 0, 2)];
  float jx = fx + (vnoise(fx / 6.0, fy / 6.0, 21) - 0.5) * 7.0;
  float jy = fy + (vnoise(fx / 6.0, fy / 6.0, 22) - 0.5) * 7.0;
  ivec2 ti = tileOf(jx, jy);
  // The stream and its banks.
  bool wetNear = false;
  for (int oy = -1; oy <= 1; oy++) for (int ox = -1; ox <= 1; ox++) if (at(ti + ivec2(ox, oy)).g > 0u) wetNear = true;
  if (wetNear) {
    uint w = at(ti).g;
    if (w > 0u) {
      vec3 c;
      if (at(tileOf(fx, fy)).g == 2u && stone(x & 15, y & 15, c)) return c;
      if (!ringedWet(jx, jy, 3.0)) return WATER[2];
      if (!ringedWet(jx, jy, 8.0)) return WATER[1];
      return (y & 3) == 0 && hash(x >> 2, y, 52) > 0.86 ? WATER[1] : WATER[0];
    }
    if (!ringedDry(jx, jy, 3.0)) {
      float peb = hash(x >> 1, y >> 1, 53);
      return peb > 0.9 ? STONE[2] : peb > 0.8 ? STONE[1] : EARTH[2];
    }
    if (!ringedDry(jx, jy, 5.0)) return EARTH[0];
  }
  // The lane, worn through whatever lies in the ground and through the forest's floor alike.
  float lt = laneAt(x, y) + (vnoise(fx / 5.0, fy / 5.0, 61) - 0.5) * 2.4;
  if (lt < 0.0) return packedEarth(x, y, lt);
  // What lies in the ground: a soft-edged patch round every tile that holds it.
  ivec2 t = ivec2(floor(vec2(fx, fy) / float(TILE)));
  int d = 0;
  float near = 99.0;
  for (int oy = -1; oy <= 1; oy++)
    for (int ox = -1; ox <= 1; ox++) {
      ivec2 o = t + ivec2(ox, oy);
      if (o.x < 0 || o.y < 0 || o.x >= land.x || o.y >= land.y) continue;
      int k = int(at(o).r);
      if (k == 0) continue;
      float far = length(vec2(fx, fy) - (vec2(o) + 0.5) * float(TILE));
      if (far < near) { near = far; d = k; }
    }
  float reach = d > 0 ? 12.5 + (vnoise(fx / 5.0, fy / 5.0, 23) - 0.5) * 6.0 : 0.0;
  if (d > 0 && near < reach) return patchOf(d, near > reach - 1.5, hash(x, y, 30 + d), hash(x >> 1, y >> 1, 40 + d), x, y, jy);
  // The forest's floor where the yard has not cleared the plot; on its site, the country's ground.
  if (at(t).b == 0u) {
    if (sited) return vec3(-1.0);
    float n = vnoise(fx / 22.0, fy / 16.0, 7);
    if (hash(x, y, 8) > 0.975) return GREEN[1];
    return n > 0.62 ? GREEN[0] : n < 0.3 ? DEEP[1] : DEEP[2];
  }
  // The packed earth round the depot, and by the lane.
  float cxp = (depot.x + 0.5) * float(TILE), cyp = (depot.y + 0.5) * float(TILE);
  float ax = (fx - cxp) / 1.35, ay = fy - cyp;
  float yard = ax * ax + ay * ay > 81.0 * 81.0 ? 99.0 : length(vec2(ax, ay)) - (62.0 + (vnoise(fx / 24.0, fy / 24.0, 5) - 0.5) * 34.0);
  float td = min(yard, lt);
  if (td < 0.0) return packedEarth(x, y, td);
  // Grass, with lighter and darker drifts and tufts, darker along the map's edge.
  float n = vnoise(fx / 34.0, fy / 13.0, 3);
  int idx = n > 0.7 ? 3 : n < 0.27 ? 1 : 2;
  float edge = min(min(fx, mw - fx), min(fy, mh - fy));
  if (edge < 34.0 && edge < 4.0 + vnoise(fx / 26.0, fy / 20.0, 8) * 30.0) idx -= 1;
  if (td < 1.6) idx -= 1;
  return tone3(clamp(idx, 0, 3) + tuft(x, y));
}

void main() {
${ART_HERE}
  // Past the ground's bounds (the land and the forest's margin round it) nothing is drawn, as on the CPU.
  if (art.x < -${MARGIN.l} || art.y < -${MARGIN.t} || art.x >= land.x * TILE + ${MARGIN.r} || art.y >= land.y * TILE + ${MARGIN.b}) discard;
  vec3 c = floorAt(art.x, art.y);
  if (c.r < 0.0 && !wipe) discard;
  colour = c.r < 0.0 ? vec4(0.0) : vec4(c, 1.0);
}`;

/** A yard on its site's hedgerows, a bush an instance (`view/hedge.ts`), laid on its floor's frame. */
const YARD_BUSHES_V = `#version 300 es
precision highp float;
precision highp int;
in vec2 corner2;
${FRAME_IN}
uniform int stage;
${BUSH_OUT}
${BUSH_VERTEX}
void main() {
  vec2 art = bushVertex(corner2, stage);
  vec2 px = (art - corner - origin) * scale;
  gl_Position = vec4(px.x / size.x * 2.0 - 1.0, up ? px.y / size.y * 2.0 - 1.0 : 1.0 - px.y / size.y * 2.0, 0.0, 1.0);
}`;
/** A bush's pixels on the floor's frame, within the part being made (`part`, art pixels): its shade (stage 0) or itself. */
const YARD_BUSHES_F = `#version 300 es
precision highp float;
precision highp int;
${FRAME_IN}
uniform ivec4 part;
uniform int stage;
${BUSH_IN}
out vec4 colour;
${GROUND_ART}
${HEDGE_PAINT}
void main() {
${ART_HERE}
  if (art.x < part.x || art.y < part.y || art.x >= part.x + part.z || art.y >= part.y + part.w) discard;
  vec4 col;
  if (!bushPaint(art, foot, mid, radius, treed > 0.5, stage, col)) discard;
  colour = col;
}`;

/**
 * The floor made before, drawn: each pixel of the frame takes the art pixel the floor's own shader
 * would have made for it, by the same lines (`ART_HERE`), from what was kept of it (`cell`, its box in
 * the land's art pixels). A program of its own, the floor's left out: a renderer that runs every
 * branch of a shader (a software one) would otherwise make the floor again under it every frame.
 */
const KEPT = `#version 300 es
precision highp float;
precision highp int;
${FRAME_IN}
uniform highp sampler2D kept;
uniform ivec4 cell;
out vec4 colour;
void main() {
${ART_HERE}
  ivec2 t = art - cell.xy;
  if (t.x < 0 || t.y < 0 || t.x >= cell.z || t.y >= cell.w) discard;
  colour = texelFetch(kept, t, 0);
}`;

/**
 * What a draw of the floor shows: the floor made from the land as `cleared` says (`whose` naming that), with
 * its lane (`lane.ts`), wiping what it leaves to the country where a part is made again (`wipe`); or a part of
 * it made before (`baked`), and the box it covers in the land's art pixels.
 */
export type FloorFrom =
  | {
      readonly cleared: Cleared;
      readonly whose: string;
      readonly sited?: boolean;
      readonly lane?: Lane | null;
      readonly wipe?: boolean;
    }
  | { readonly baked: WebGLTexture | null; readonly cell: Box };

/** How long the card has to make the floor ready before the page keeps the floor made on the CPU for good, in milliseconds. */
const GIVE_UP_MS = 5000;

/**
 * Where the card cannot say it is still compiling, how long the floor's link took on this device: from
 * sending it to the frame that found it done, or 0 if the page's first look found it done (it held
 * nothing up). Kept in the browser, for this device alone. Bump this key's version when the floor
 * shaders or their link method change. Ordinary releases keep the week's reprieve.
 */
const LINKED = { floor: "works.floor-link.v1", map: "works.map-link.v1" };
/** A link slower than this has the device keep the floor on the CPU, for a week: drivers and browsers change. */
const SLOW_LINK = { ms: 400, forMs: 7 * 24 * 3600 * 1000 } as const;

export const keepLink = (ms: number | null, at: number, which: keyof typeof LINKED = "floor"): boolean =>
  ms !== null && keepText(LINKED[which], JSON.stringify({ ms: Math.round(ms), at }));

/**
 * How long the floor's link took, as far as the page can tell: told when it was sent, each look that
 * found it not done, and the page hidden. A hidden page draws no frames, so nobody looks: its time
 * would be the minutes the tab lay in the background, and a fast card kept on the CPU for a week.
 */
export class LinkTime {
  #sent = 0;
  #waited = false;
  #hidden = false;
  sent(now: number, hidden: boolean): void {
    [this.#sent, this.#waited, this.#hidden] = [now, false, hidden];
  }
  notYet(): void {
    this.#waited = true;
  }
  hid(): void {
    this.#hidden = true;
  }
  /** What to keep, found done at `now`: the time since it was sent, 0 if the first look found it done (it held nothing up), or nothing if the page was hidden meanwhile. */
  done(now: number): number | null {
    return this.#hidden ? null : this.#waited ? now - this.#sent : 0;
  }
}

/** A slow link less than a week ago. Until the first map measurement, use what we already know of this card. */
export function slowLinkHere(now: number, which: keyof typeof LINKED = "floor"): string | null {
  let last: unknown = null;
  try {
    last = JSON.parse(keptText(LINKED[which]) ?? (which === "map" ? keptText(LINKED.floor) : null) ?? "null");
  } catch {
    return null;
  }
  if (!isRecord(last) || typeof last.ms !== "number" || typeof last.at !== "number") return null;
  const ago = now - last.at;
  if (last.ms <= SLOW_LINK.ms || ago < 0 || ago >= SLOW_LINK.forMs) return null;
  const days = Math.floor(ago / (24 * 3600 * 1000));
  return `last link ${Math.round(last.ms)} ms, ${days === 0 ? "today" : days === 1 ? "a day ago" : `${days} days ago`}`;
}

/** The floor on the card: its programs made once for a card, its tiles' texture made again when whose the land is changes. */
export class YardFloor {
  /** Whether the card can say it is still compiling (`KHR_parallel_shader_compile`), known once the picture opens. */
  parallel = false;
  /** How long after it was sent the floor came ready, in milliseconds; null until it has. */
  readyIn: number | null = null;
  /** Allocation and validation of the opening framebuffer before any floor programs are sent. */
  layerMs: number | null = null;
  /** The first parts of the floor made (`baked`): how many, and how long the card took, from the page sending them to a fence after them read done at a later frame; null until it has. */
  firstMade: { parts: number; ms: number | null } | null = null;
  /** Told when the first parts are made, or the floor is kept on the CPU after all (`tell`). */
  whenMade: (() => void) | null = null;
  /** Why the floor is kept on the CPU on this card, for the report; null while it is the card's. */
  onCpu: string | null = null;
  /** Which making of the program this is: the parts made by an earlier one went with the card. */
  makings = 0;
  #fence: { sync: WebGLSync; at: number } | null = null;
  /** Where the card cannot say it is still compiling: a fence sent after the link, done once it is. */
  #linkedBy: WebGLSync | null = null;
  readonly #link = new LinkTime();
  /** Whether this device keeps the floor on the CPU (`slowLinkHere`): its shader is never sent. */
  #never = false;
  #sentAt = 0;
  #gaveUp = false;
  #gl: WebGL2RenderingContext | null = null;
  /** The floor's program, and the one that draws what was made of it (`KEPT`); null if the card could not make them. */
  #programs: { floor: WebGLProgram; kept: WebGLProgram; bushes: WebGLProgram } | null = null;
  /** Whether the programs' linking has been asked after: not until they are first drawn, so that they link while the page opens. */
  #linked = false;
  /** Whether the page has asked if the floor is ready before it was sent to the card. */
  #asked = false;
  /** How the card says it is still compiling, where it can (`KHR_parallel_shader_compile`). */
  #compiling: KHR_parallel_shader_compile | null = null;
  #vao: WebGLVertexArrayObject | null = null;
  #tiles: WebGLTexture | null = null;
  #whose: string | null = null;
  /** The lane's field on the card, and the lane it was sent for (undefined: none sent yet). */
  #laneTex: WebGLTexture | null = null;
  #lane: Lane | null | undefined = undefined;
  /** The land's tiles' nearness to cleared ground as last sent (`nearCleared`). The lane masks the result at draw time. */
  #near: { readonly land: Land; readonly near: Uint8Array } | null = null;
  /** The bushes' cells on the card. */
  #drawn: Bushes | null = null;

  /**
   * As the picture opens. Where the card cannot say it is still compiling (Firefox) the floor is sent
   * at once, to link while the page opens, with a fence after it that says when it has (`ready`):
   * asked any other way, or drawn, the card makes the page wait for the link. Where it can (Chromium)
   * it is sent after the first frame (`ready`): there the card finishes a link on the same thread that
   * serves the page's other calls to it (60 ms on an RTX 5090), which holds back whatever frame or call
   * meets it. The extension is only looked for until then: turned on, it slows the painter's own
   * compiling as the page opens. A device whose link was slow last time (`slowLinkHere`) is not sent
   * it at all: there no frame shown while it links is free, in Firefox not even a 2D canvas's.
   */
  open(gl: WebGL2RenderingContext, reserve?: () => void): void {
    this.parallel = gl.getSupportedExtensions()?.includes("KHR_parallel_shader_compile") === true;
    if (!this.parallel) this.onCpu = slowLinkHere(Date.now());
    if (this.onCpu === null) reserve?.();
    this.#never = this.onCpu !== null;
    if (!this.#never && !this.parallel) this.start(gl, true);
  }

  /**
   * Whether the floor can be drawn without waiting on the card: not while it is still compiling it
   * (where it can say so, or until the fence sent after the link is done), nor if it could not, nor
   * once it has taken too long. Not yet sent to the card, it is sent at the next ask, not this one, so
   * that the first frame never meets it.
   */
  ready(gl: WebGL2RenderingContext): boolean {
    if (this.#never) return false;
    if (this.#gl !== gl) {
      if (this.#asked) this.start(gl);
      this.#asked = true;
      return false;
    }
    const ps = this.#programs;
    if (ps === null || this.#gaveUp) return false;
    const f = this.#fence;
    if (f && this.firstMade && gl.getSyncParameter(f.sync, gl.SYNC_STATUS) === gl.SIGNALED) {
      this.firstMade.ms = performance.now() - f.at;
      gl.deleteSync(f.sync);
      this.#fence = null;
      this.tell();
    }
    const by = this.#linkedBy;
    if (by && gl.getSyncParameter(by, gl.SYNC_STATUS) === gl.SIGNALED) {
      gl.deleteSync(by);
      this.#linkedBy = null;
      keepLink(this.#link.done(performance.now()), Date.now());
    } else if (by) this.#link.notYet();
    const done = this.#compiling?.COMPLETION_STATUS_KHR;
    if (
      this.#linked ||
      (done === undefined && this.#linkedBy === null) ||
      (done !== undefined && [ps.floor, ps.kept, ps.bushes].every((p) => gl.getProgramParameter(p, done) === true))
    )
      return true;
    if (performance.now() - this.#sentAt < GIVE_UP_MS) return false;
    this.#gaveUp = true;
    if (this.#linkedBy && this.#link.done(performance.now()) !== null) keepLink(GIVE_UP_MS, Date.now());
    report("error", `Works floor not ready ${GIVE_UP_MS / 1000} s after it was sent: the floor stays made on the CPU`);
    return false;
  }

  /**
   * Draws the floor of `land` into the picture's frame, its corner at (`x`, `y`) of the land's art
   * pixels, over the whole frame or only `part` of it (a box of art pixels): made from the land as
   * `cleared` says (`whose` naming it), or what was made of it before (`baked`), each pixel of the frame
   * taking the art pixel it would have been made for. False if the card could not make it.
   */
  draw(
    gl: WebGL2RenderingContext,
    frame: CustomFrame,
    land: Land,
    from: FloorFrom,
    x: number,
    y: number,
    part: Box | null = null,
  ): boolean {
    const ps = this.#linkedOn(gl);
    if (ps === null) return false;
    const p = "baked" in from ? ps.kept : ps.floor;
    gl.useProgram(p);
    gl.bindVertexArray(this.#vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, "baked" in from ? from.baked : this.#tiles);
    const at = uniforms(gl, p);
    if ("baked" in from) {
      gl.uniform1i(at("kept"), 0);
      gl.uniform4i(at("cell"), from.cell.x, from.cell.y, from.cell.w, from.cell.h);
    } else {
      const lane = from.lane ?? null;
      gl.uniform1i(at("tiles"), 0);
      gl.uniform2i(at("land"), land.w, land.h);
      gl.uniform2f(at("depot"), land.depot[0], land.depot[1]);
      gl.uniform1i(at("sited"), Number(from.sited === true));
      gl.uniform1i(at("wipe"), Number(from.wipe === true));
      gl.uniform1i(at("laneField"), 1);
      const b = lane?.box ?? { x: 0, y: 0, w: 0, h: 0 };
      gl.uniform4i(at("laneBox"), b.x, b.y, b.w, b.h);
      this.#sendLane(gl, lane);
    }
    if ("whose" in from && (this.#near?.land !== land || this.#whose !== from.whose)) {
      // How near cleared ground each tile is, where a yard on its site has its hedgerows (`view/hedge.ts`), none on its lane.
      this.#near = { land, near: nearCleared(land, from.cleared) };
      // The painter has the card premultiply what it is given by its alpha: tiles are numbers, not colours.
      const premultiplied = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) === true;
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8UI,
        land.w,
        land.h,
        0,
        gl.RGBA_INTEGER,
        gl.UNSIGNED_BYTE,
        yardTiles(land, from.cleared),
      );
      storage(gl).textures.land = land.w * land.h * 4;
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied);
      this.#whose = from.whose;
    }
    gl.uniform2f(at("corner"), x, y);
    gl.uniform1f(at("scale"), frame.scale);
    gl.uniform2f(at("origin"), frame.originX, frame.originY);
    gl.uniform2f(at("size"), frame.w, frame.h);
    gl.uniform1i(at("up"), Number(frame.up));
    gl.uniform3f(at("disc"), ...frame.disc);
    const across = (ax: number): number => (((ax - x - frame.originX) * frame.scale) / frame.w) * 2 - 1;
    const down = (ay: number): number => {
      const v = (((ay - y - frame.originY) * frame.scale) / frame.h) * 2;
      return frame.up ? v - 1 : 1 - v;
    };
    const [a, b] = part ? [down(part.y), down(part.y + part.h)] : [-1, 1];
    gl.uniform4f(
      at("rect"),
      part ? across(part.x) : -1,
      Math.min(a, b),
      part ? across(part.x + part.w) : 1,
      Math.max(a, b),
    );
    // A wipe writes what it leaves to the country as nothing, over what the part held: blended, it would leave that.
    const wipe = "wipe" in from && (from.wipe ?? false);
    if (wipe) gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (wipe) gl.enable(gl.BLEND);
    if ("cleared" in from && from.sited === true)
      this.#bushes(
        gl,
        ps.bushes,
        frame,
        land,
        x,
        y,
        part ?? { x, y, w: frame.w / frame.scale, h: frame.h / frame.scale },
      );
    return true;
  }

  /** The lane's field on texture unit 1, sent again only for another lane (a texel of nothing for none); unit 0 left active. */
  #sendLane(gl: WebGL2RenderingContext, lane: Lane | null): void {
    gl.activeTexture(gl.TEXTURE1);
    if (this.#laneTex === null) {
      this.#laneTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.#laneTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      this.#lane = undefined;
    } else gl.bindTexture(gl.TEXTURE_2D, this.#laneTex);
    if (this.#lane !== lane) {
      const has = lane !== null && lane.box.w > 0 && lane.box.h > 0;
      const premultiplied = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) === true;
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R8UI,
        has ? lane.box.w : 1,
        has ? lane.box.h : 1,
        0,
        gl.RED_INTEGER,
        gl.UNSIGNED_BYTE,
        has ? lane.field : Uint8Array.of(FAR),
      );
      storage(gl).textures.lane = has ? lane.box.w * lane.box.h : 1;
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied);
      this.#lane = lane;
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  /** On a yard on its site, its hedgerows over the floor just drawn, within `part` (art pixels), its tiles on unit 0. */
  #bushes(
    gl: WebGL2RenderingContext,
    p: WebGLProgram,
    frame: CustomFrame,
    land: Land,
    x: number,
    y: number,
    part: Box,
  ): void {
    gl.useProgram(p);
    const near = this.#near?.land === land ? this.#near.near : null;
    if (near === null) return;
    const placed = placeBushes(
      part.x,
      part.y,
      part.x + part.w,
      part.y + part.h,
      yardRow(land, near, this.#lane?.tiles),
    );
    if (placed.length === 0) return;
    const at = uniforms(gl, p);
    gl.uniform2f(at("corner"), x, y);
    gl.uniform1f(at("scale"), frame.scale);
    gl.uniform2f(at("origin"), frame.originX, frame.originY);
    gl.uniform2f(at("size"), frame.w, frame.h);
    gl.uniform1i(at("up"), Number(frame.up));
    gl.uniform3f(at("disc"), ...frame.disc);
    gl.uniform4i(at("part"), Math.floor(part.x), Math.floor(part.y), Math.ceil(part.w), Math.ceil(part.h));
    this.#drawn ??= new Bushes(gl, "bushes");
    this.#drawn.draw(placed, (stage) => gl.uniform1i(at("stage"), stage));
  }

  /** The programs on `gl`, their link asked after the first time; null if the card could not make them. */
  #linkedOn(gl: WebGL2RenderingContext): { floor: WebGLProgram; kept: WebGLProgram; bushes: WebGLProgram } | null {
    if (this.#gl !== gl) this.start(gl);
    const ps = this.#programs;
    if (!this.#linked && ps !== null) {
      this.#linked = true;
      if ([ps.floor, ps.kept, ps.bushes].every((p) => gl.getProgramParameter(p, gl.LINK_STATUS) === true))
        this.readyIn = performance.now() - this.#sentAt;
      else {
        this.#programs = null;
        report("error", "Works floor: the card could not make it, so the floor stays made on the CPU");
      }
      lap("floor link");
    }
    return this.#programs;
  }

  /** The page's report told how the floor stands now, where it waits to be (`whenMade`). */
  tell(): void {
    this.whenMade?.();
    this.whenMade = null;
  }

  /** Said by the first parts made (`parts` of them, sent `ms` ago): timed by a fence after them. */
  baked(gl: WebGL2RenderingContext, parts: number, ms: number): void {
    if (this.firstMade) return;
    this.firstMade = { parts, ms: null };
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) this.#fence = { sync, at: performance.now() - ms };
  }

  /** All of it made again at the next draw: the card was lost, and what it held with it. */
  forget(): void {
    this.#gl = null;
  }

  /** The page was hidden: a link found done after it is not timed (`LinkTime`). */
  hidden(): void {
    this.#link.hid();
  }

  /** Whether the floor will never come on this card: kept on the CPU on this device, given up on, or refused by the card. */
  get never(): boolean {
    return this.#never || this.#gaveUp || (this.#gl !== null && this.#programs === null);
  }

  /**
   * The program sent to the card to be made, and not waited for: the card compiles it beside the
   * page's own work (on its own threads where the browser offers that), and the first draw waits
   * only for what is left. A slow card's compile would otherwise fall on the first frame. `fenced`:
   * a fence after it says when the link is done (Firefox: until then, a frame shown or a question asked
   * of the card waits for the link, up to 2.6 s on members' cards).
   */
  start(gl: WebGL2RenderingContext, fenced = false): void {
    this.#sentAt = performance.now();
    this.#gaveUp = false;
    this.#link.sent(this.#sentAt, typeof document !== "undefined" && document.hidden);
    this.makings++;
    this.#gl = gl;
    this.#whose = null;
    this.#near = null;
    this.#laneTex = null;
    this.#lane = undefined;
    this.#drawn = null;
    this.#linked = false;
    this.#compiling = gl.getExtension("KHR_parallel_shader_compile");
    const [floor, kept, bushes] = [link(gl, YARD_GROUND), link(gl, KEPT), link(gl, YARD_BUSHES_F, YARD_BUSHES_V)];
    this.#programs = floor && kept && bushes ? { floor, kept, bushes } : null;
    this.#vao = gl.createVertexArray();
    gl.bindVertexArray(this.#vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    storage(gl).buffers.floor = 32;
    this.#tiles = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.#tiles);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    if (this.#linkedBy) gl.deleteSync(this.#linkedBy);
    this.#linkedBy = fenced ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
  }
}

const QUAD = `#version 300 es
in vec2 corner2;
uniform vec4 rect;
void main() { gl_Position = vec4(mix(rect.xy, rect.zw, corner2), 0.0, 1.0); }`;

function link(gl: WebGL2RenderingContext, fragment: string, vertex = QUAD): WebGLProgram | null {
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const s = gl.createShader(type);
    if (s === null) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  // Its corner at 0, so that nothing need wait for the link to ask where it is.
  gl.bindAttribLocation(p, 0, "corner2");
  gl.bindAttribLocation(p, 1, "placed");
  gl.bindAttribLocation(p, 2, "shape");
  gl.linkProgram(p);
  return p;
}

/** The floor of `box` (the land's art pixels) drawn onto the whole of `gl`'s drawing buffer, a texel to an art pixel stretched to fit: for a review page. */
export function drawYardGround(
  gl: WebGL2RenderingContext,
  land: Land,
  cleared: Cleared,
  box: Box,
  sited = false,
  lane: Lane | null = null,
): void {
  const frame: CustomFrame = {
    w: gl.drawingBufferWidth,
    h: gl.drawingBufferHeight,
    scale: gl.drawingBufferWidth / box.w,
    originX: 0,
    originY: 0,
    up: false,
    disc: [0, 0, -1],
  };
  gl.viewport(0, 0, frame.w, frame.h);
  new YardFloor().draw(gl, frame, land, { cleared, whose: "review", sited, lane }, box.x, box.y);
}
