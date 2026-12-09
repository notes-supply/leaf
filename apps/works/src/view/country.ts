/**
 * The country drawn on the graphics card from the world's files: the ground a tile at a time from
 * ground.png by a shader (light from height.png, a grain of art pixels near in, the map's averaged
 * colours far out), each site's fence over it, and the names on a canvas of their own above.
 */
import { aheadUntil, ScreenPace } from "@sequoia-leaf/kit/pace.ts";
import { BARK, EARTH, GREEN, PAPER, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { report } from "@sequoia-leaf/kit/report.ts";
import { bridged, groundOf, HEIGHT_STEP, ROAD_UNDER, SIZE, type World } from "@sequoia-leaf/world";

import { DEEP } from "../art/pal.ts";
import { WOODS } from "../art/woods.ts";
import { type Camera, toScreen } from "./camera.ts";
import { MARK, Roads } from "./roads.ts";
import { Stands } from "./stands.ts";
import { laidOver, Woods } from "./woods.ts";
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
  if (ground === "trees") return WOODS[detail & 3] ?? WOODS[0];
  if (ground === "water") return (detail & 8) !== 0 ? WATER[1] : mix(WATER[1], WATER[0], Math.min(1, (detail & 7) / 5));
  if (ground === "road") return bridged(detail) ? BARK[3] : EARTH[1];
  if (ground === "field") return ["#b59a4a", "#a8a04e", "#7f9a48", "#7a5a3a"][(detail >> 1) & 3] ?? "#b59a4a";
  return BASE[ground] ?? GREEN[2];
}
/** The colour of every ground byte, RGBA, 256 of them, in daylight: the page lays its dusk over all it draws close in. */
export const TINTS = Uint8Array.from({ length: 256 * 4 }, (_, i) =>
  i % 4 === 3 ? 255 : (rgb(colourOf(i >> 2))[i % 4] ?? 0),
);

/** The world point under this pixel of the frame (`w`, in tiles), and past the world's edge its colour. */
const WORLD_HERE = `  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 w = centre + (px - size * 0.5) / scale;
  if (w.x < 0.0 || w.y < 0.0 || w.x >= N || w.y >= N) { colour = vec4(0.08, 0.05, 0.11, 1.0); return; }`;
/** How the hills light the world point `w` (in tiles), the `height` texture read, `N` tiles a side: lit from the north-west. */
export const LIGHT_AT = `float lightAt(vec2 w) {
  float e = 4.0;
  float hx = texture(height, (w + vec2(e, 0.0)) / N).r - texture(height, (w - vec2(e, 0.0)) / N).r;
  float hy = texture(height, (w + vec2(0.0, e)) / N).r - texture(height, (w - vec2(0.0, e)) / N).r;
  return clamp(1.0 + (hx + hy) * 7.0, 0.6, 1.35);
}`;
/**
 * A ground byte as the kept tiles draw it (`laid`), their ways laid over them from centre lines (`Roads`): a road tile
 * as the ground it was laid over (`ROAD_UNDER`), but for a house's path, drawn as its tile.
 */
// A chain of choices, not a table: a software renderer makes a table again at every look into it, a dozen a pixel.
const SEEN = `uint seen(uint b, bool laid) {
  if (!laid || (b & 15u) != 5u) return b;
  uint d = b >> 4;
  return ${ROAD_UNDER.flatMap((u, d) => (u === null ? [] : [`d == ${d}u ? ${u}u : `])).join("")}b;
}`;
/** The light from the hills on the colour `c` at `w`, as the frame's colour. */
const LIGHT = `  colour = vec4(c * lightAt(w), 1.0);`;

const QUAD = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0); }`;
/** What every look of the country's ground reads: the world's files, and the frame it draws into. */
const HEAD = `#version 300 es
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
${LIGHT_AT}`;

/**
 * The country's ground in each of its looks, each a program of its own (a renderer that runs every
 * branch of a shader, a software one, would otherwise make the close look under the far ones): close
 * in, every tile's sixteen art pixels a side drawn in the yard's own hand (`GROUND_ART`), each kind as
 * the yard draws its like, the edges between kinds as soft as the yard's patches; drawing back, each
 * tile its colour (`TINTED`), then the map's averaged colours (`FAR`). Light falls from the hills.
 */
const CLOSE = `${HEAD}
${GROUND_ART}
${SEEN}
/** Whether the ways are laid over this from their centre lines (a kept tile), or drawn as their tiles. */
uniform bool laid;
uint rawAt(float x, float y) { return texelFetch(ground, clamp(ivec2(floor(vec2(x, y) / 16.0)), ivec2(0), ivec2(${SIZE - 1})), 0).r; }
/** The ground under a pixel as drawn (\`seen\`): asked only for the pixel's own tile and its patch's, the rest read raw. */
uint byteAt(float x, float y) { return seen(rawAt(x, y), laid); }
/** Water, or laid over it a bridge, which the kept tiles draw as the water under it. */
bool wet(float x, float y) {
  uint b = rawAt(x, y), k = b & 15u;
  return k == 4u || k == 7u || (laid && k == 5u && ((b >> 4) == 1u || (b >> 4) == 2u));
}
bool ringedWet(float x, float y, float r) { return wet(x - r, y) && wet(x + r, y) && wet(x, y - r) && wet(x, y + r); }
bool ringedDry(float x, float y, float r) { return !wet(x - r, y) && !wet(x + r, y) && !wet(x, y - r) && !wet(x, y + r); }
/** A road drawn as its tile: every road where the ways keep to their tiles; laid over, a house's path alone. */
bool road(float x, float y) { uint b = rawAt(x, y); return (b & 15u) == 5u && (!laid || (b >> 4) == 0u); }

vec3 grassAt(int x, int y, uint d) {
  float n = vnoise(float(x) / 34.0, float(y) / 13.0, 3);
  int idx = n > 0.7 ? 3 : n < 0.27 ? 1 : 2;
  if (((d >> 2) & 3u) >= 2u || (d & 3u) >= 2u) idx -= 1;
  vec3 c = tone3(clamp(idx, 0, 3) + tuft(x, y));
  if ((d & 3u) == 1u && hash(x >> 1, y >> 1, 61) > 0.82) return mix(c, LILAC[2], 0.45);
  if ((d & 3u) == 3u && hash(x >> 1, y, 62) > 0.97) return STONE[1];
  return c;
}

/**
 * The woods' floor under their trees (\`Woods\`), as the yard's forest floor where it is not cleared:
 * dark, a little green coming through; pine needles in the pine woods, standing water in the wet, leaf
 * litter in the old.
 */
vec3 woodsAt(int x, int y, uint d) {
  uint wood = d & 3u;
  float n = vnoise(float(x) / 22.0, float(y) / 16.0, 7);
  if (wood == 2u && vnoise(float(x) / 11.0, float(y) / 8.0, 77) > 0.72) return (y & 3) == 0 && hash(x >> 2, y, 78) > 0.8 ? WATER[1] : mix(WATER[0], DEEP[0], 0.35);
  if (hash(x, y, 8) > 0.975) return wood == 1u ? BARK[1] : wood == 3u ? CLAY[0] : GREEN[1];
  return n > 0.62 ? GREEN[0] : n < 0.3 ? DEEP[1] : DEEP[2];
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
  // Roads and bridges drawn as tiles keep to them; everything else meets its neighbours as the yard's patches do.
  if ((plain & 15u) == 5u) {
    if ((plain >> 4) == 1u || (plain >> 4) == 2u) return (y & 3) == 3 ? BARK[0] : hash(x >> 4, y >> 2, 91) > 0.5 ? BARK[2] : BARK[3];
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
  if (k == 1u) return woodsAt(x, y, d);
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
${WORLD_HERE}
  // The art pixel this pixel shows, reached for a little past the pixel's middle: a frame a pixel to two art
  // pixels (8 a tile) has its middles on the art pixels' edges. Lit, as all of it, at the art pixel's middle.
  ivec2 a = ivec2(floor(w * 16.0 + 4.0 / scale));
  vec2 mid = (vec2(a) + 0.5) / 16.0;
  vec3 c = countryAt(a.x, a.y, texture(height, mid / N).r);
  colour = vec4(c * lightAt(mid), 1.0);
}`;
const TINTED = `${HEAD}
${GROUND_ART}
void main() {
${WORLD_HERE}
  uint b = texelFetch(ground, ivec2(w), 0).r;
  vec3 c = texelFetch(tints, ivec2(int(b), 0), 0).rgb;
  // The woods keep their grain drawn back: lit crowns and the shade between, some a tile and a half across, as
  // their trees make them close in; less of it where a tile is a pixel or two, none further out.
  if ((b & 15u) == 1u) {
    float n = vnoise(w.x * 0.6, w.y * 0.6, 811) + (hash(int(floor(w.x * 2.0)), int(floor(w.y * 2.0)), 812) - 0.5) * 0.3;
    c *= 1.0 + clamp(log2(scale) / 2.0, 0.0, 1.0) * (n > 0.62 ? 0.22 : n < 0.36 ? -0.26 : 0.0);
  }
${LIGHT}
}`;
const FAR = `${HEAD}
void main() {
${WORLD_HERE}
  vec3 c = texture(far, w / N).rgb;
${LIGHT}
}`;

/** How large a kept tile of the country close in is, in its pixels a side. */
export const KEPT_SIDE = 256;
/**
 * The country close in drawn from kept tiles (`CountryView`), each made at the step's own scale below 16 pixels
 * a tile, else at 16: each pixel takes the pixel of the tile it lies in (`index`: each tile in view, the layer of
 * `kept` it is in), the camera on the tiles' pixels where they are made at its scale (`#fromKept`). Made lit, faded as the step fades (`FADE`): a frame only reads them. A program of its own, the
 * ground's left out: a renderer that runs every branch of a shader (a software one) would otherwise make the
 * country again under it every frame.
 */
const KEPT = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2DArray kept;
uniform highp isampler2D index;
uniform ivec2 first;
/** The tiles' pixels to a tile of the world. */
uniform float tileScale;
uniform vec2 centre;
uniform float scale;
uniform vec2 size;
out vec4 colour;
const float N = ${SIZE}.0;
void main() {
${WORLD_HERE}
  ivec2 a = ivec2(floor(w * tileScale));
  int layer = texelFetch(index, a / ${KEPT_SIDE} - first, 0).r;
  if (layer < 0) discard;
  colour = vec4(texelFetch(kept, ivec3(a.x % ${KEPT_SIDE}, ${KEPT_SIDE - 1} - a.y % ${KEPT_SIDE}, layer), 0).rgb, 1.0);
}`;
/**
 * A kept tile made below 16 pixels a tile: its art and trees as made (`made`, the same pixels), faded into each
 * world tile's colour as the step fades (`detailAt`): a way's pixel (marked in its alpha, `MARK`) into a road's or
 * a bridge's, a road tile beside it into the ground it was laid over. The woods keep their trees whole: drawn back,
 * they are what says a plot is woods.
 */
const FADE = `${HEAD}
${SEEN}
uniform sampler2D made;
uniform float detail;
void main() {
${WORLD_HERE}
  vec4 m = texelFetch(made, ivec2(gl_FragCoord.xy), 0);
  vec3 c = m.rgb;
  uint b = seen(texelFetch(ground, ivec2(w), 0).r, true);
  if (m.a < ${(MARK.road + MARK.bridge) / 2}) b = ${5 | (1 << 4)}u;
  else if (m.a < ${(1 + MARK.road) / 2}) b = 5u;
  if ((b & 15u) != 1u) c = mix(texelFetch(tints, ivec2(int(b), 0), 0).rgb * lightAt(w), c, detail);
  colour = vec4(c, 1.0);
}`;
/**
 * Each site's fence along one side of it (`side`: north, south, west, east), a band as deep as the fence is
 * drawn there (`FENCE_F`): only the fence's pixels are worked out, not the whole site's.
 */
const FENCE_V = `#version 300 es
in vec2 corner;
in vec4 rect;
in float kind;
in vec2 gate;
uniform vec2 centre;
uniform float scale;
uniform vec2 size;
uniform int side;
out vec2 local;
out vec2 dims;
flat out float outpost;
flat out vec2 opening;
void main() {
  // Close in, fourteen art pixels across the view and five down it; far out, the line.
  float deep = scale < 8.0 ? max(1.0, scale * 0.25) / scale + 1.0 / scale : side < 2 ? 14.0 / 16.0 : 5.0 / 16.0;
  vec4 band = side == 0 ? vec4(0.0, 0.0, rect.z, deep) : side == 1 ? vec4(0.0, rect.w - deep, rect.z, deep)
    : side == 2 ? vec4(0.0, 0.0, deep, rect.w) : vec4(rect.z - deep, 0.0, deep, rect.w);
  vec2 at = band.xy + corner * band.zw;
  vec2 s = (rect.xy + at - centre) * scale + size * 0.5;
  local = at * scale;
  dims = rect.zw * scale;
  outpost = kind;
  opening = (gate - rect.xy) * 16.0;
  gl_Position = vec4(s.x / size.x * 2.0 - 1.0, 1.0 - s.y / size.y * 2.0, 0.0, 1.0);
}`;
/**
 * A site's fence in the yard's hand close in (its post-and-rail, `fence` in `art/machines.ts`: a post a
 * tile, two rails across the view, one running away down it), its posts lit from the north-west with a dark
 * side, its rails weathered (an outpost's reddened), and its shade on the ground under the lower rail and east
 * of each post; open for two tiles at the site's gate between two gateposts. A thin line far out.
 */
const FENCE_F = `#version 300 es
precision highp float;
precision highp int;
in vec2 local;
in vec2 dims;
flat in float outpost;
flat in vec2 opening;
uniform float scale;
out vec4 colour;
${GROUND_ART}
const vec4 SHADE = vec4(vec3(0.078, 0.039, 0.11) * 0.35, 0.35);
/** A gatepost four art pixels wide, \`u\` across it and \`v\` down it from its cap. */
vec3 gatepost(float u, float v) { return v < 1.0 ? BARK[4] : u < 1.0 ? BARK[3] : u >= 3.0 ? BARK[1] : BARK[2]; }
/** A post three art pixels across, \`u\` from its lit side, its top row \`cap\`. */
vec3 post(float u, bool cap) { return cap || u < 1.0 ? BARK[4] : u < 2.0 ? BARK[2] : BARK[0]; }
void main() {
  if (scale < 8.0) {
    float d = min(min(local.x, dims.x - local.x), min(local.y, dims.y - local.y));
    if (d > max(1.0, scale * 0.25)) discard;
    colour = vec4(outpost > 0.5 ? CLAY[1] : BARK[2], 1.0);
    return;
  }
  // The art pixel, reached for a little past the pixel's middle (as the ground's is).
  vec2 a = floor(local / (scale / 16.0) + 4.0 / scale);
  vec2 da = floor(dims / (scale / 16.0) + 0.5);
  vec3 rail = outpost > 0.5 ? mix(BARK[3], CLAY[1], 0.5) : mix(BARK[3], STONE[1], 0.35);
  vec3 under = outpost > 0.5 ? mix(BARK[1], CLAY[0], 0.5) : mix(BARK[1], STONE[0], 0.35);
  // Across the view, north and south: fourteen rows inside the edge, the fence in the lower ten.
  float row = a.y < 14.0 ? a.y : a.y >= da.y - 14.0 ? a.y - (da.y - 14.0) : -1.0;
  if (row >= 0.0) {
    bool gated = abs(opening.y - (a.y < 14.0 ? 0.0 : da.y)) < 0.5;
    float off = abs(a.x + 0.5 - opening.x);
    if (gated && off < 16.0) discard;
    if (gated && off < 20.0) { colour = vec4(gatepost(a.x + 0.5 < opening.x ? 19.5 - off : off - 16.5, row), 1.0); return; }
    float r = row - 4.0, m = mod(a.x, 16.0);
    if (r >= 0.0 && m < 3.0) { colour = vec4(post(m, r < 1.0), 1.0); return; }
    if (r == 4.0 || r == 7.0) { colour = vec4(rail, 1.0); return; }
    if (r == 5.0 || r == 8.0) { colour = vec4(under, 1.0); return; }
    if (r == 9.0 || (r >= 2.0 && m < 4.0)) { colour = SHADE; return; }
  }
  // Running away down the view, west and east: a post's top a tile, the rail between, the shade east of them.
  float u = a.x < 5.0 ? a.x : a.x >= da.x - 5.0 ? a.x - (da.x - 4.0) : -1.0;
  if (u < 0.0 || u > 3.0) discard;
  bool gated = abs(opening.x - (a.x < 5.0 ? 0.0 : da.x)) < 0.5;
  float off = abs(a.y + 0.5 - opening.y);
  if (gated && off < 16.0) discard;
  if (gated && off < 20.0) {
    colour = u < 3.0 ? vec4(gatepost(u, a.y + 0.5 < opening.y ? 19.5 - off : off - 16.5), 1.0) : SHADE;
    return;
  }
  float m = mod(a.y, 16.0);
  if (u > 2.0) colour = m < 1.0 ? vec4(0.0) : SHADE;
  else if (m < 10.0) colour = vec4(post(u, m < 1.0), 1.0);
  else if (u < 1.0) discard;
  else colour = vec4(u < 2.0 ? rail : under, 1.0);
}`;

/** A site's sides, as the fence's program numbers them: north, south, west, east. */
const SIDES = [0, 1, 2, 3] as const;

/** Where each program's inputs are, fixed before it links, so that nothing waits on the link to ask. */
const INPUTS = ["corner", "rect", "kind", "gate"] as const;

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

/** The country close in kept on the card: tiles in the layers of one texture, which tile each layer holds (the last drawn last), the layers free, and the view's tiles' layers as the card reads them. */
interface Kept {
  readonly tiles: WebGLTexture;
  readonly layers: number;
  readonly at: Map<number, number>;
  readonly free: number[];
  readonly index: WebGLTexture;
  readonly into: WebGLFramebuffer;
  /** A tile made below 16 pixels a tile, before it is faded into its layer (`FADE`). */
  readonly made: WebGLTexture;
  readonly first: WebGLFramebuffer;
  /** How near what is drawn into a tile lies: its ways nearest, so the card shades no ground under them. */
  readonly depth: WebGLRenderbuffer;
}

/**
 * The kept tiles a frame `size` pixels across reads along one side, its middle at world point `c`, `scale`
 * pixels a tile, the tiles made `at` pixels a tile: a tile's pixel past each edge, inside the world.
 */
export const keptSpan = (c: number, size: number, scale: number, at = 16): [number, number] => [
  Math.floor(Math.max(0, Math.floor((c - size / 2 / scale) * at) - 1) / KEPT_SIDE),
  Math.floor(Math.min(SIZE * at - 1, Math.floor((c + size / 2 / scale) * at) + 1) / KEPT_SIDE),
];

/**
 * Where a camera at `c` on a frame `size` pixels across is drawn from tiles made at its own scale `at`:
 * on the tiles' pixels, so that each frame pixel is one tile pixel; at most half a pixel from `c`.
 */
export const onTiles = (c: number, size: number, at: number): number => (Math.round(c * at - size / 2) + size / 2) / at;

/** The most tiles made in a frame, as fast a card allows (`TileRate`). */
const TILES_A_FRAME = 12;
/**
 * Below 16 pixels a tile, a tile made holds four times the world, its ways and its fade: four a frame, so a step to a
 * new zoom costs a frame no more than it did before the ways were laid (`Roads`).
 */
const TILES_A_FRAME_BELOW = 4;

/** A frame whose interval is more than this many of the screen's frames came late: the card fell behind. */
const LATE = 1.5;
/** The most tiles a step's first frame makes: 4, 5, 6 fill a step's 15 in three frames on a card that keeps up. */
const STEP_START = 4;

/**
 * How many kept tiles a frame may make, by how the frames come: a few at a step's first frame (fewer if the card wanted
 * fewer); one a frame after a frame came late; one more after each frame on time that made all it was allowed. A card that makes tiles slowly (a software renderer,
 * some 7 ms a tile with the woods' trees) shows each missing tile as its colour a little longer and never stalls a
 * frame; a card that keeps up never meets a late frame, and makes them as fast as ever.
 */
export class TileRate {
  #share = TILES_A_FRAME;
  #allowed = 0;
  #made = 0;
  #last = -1;
  /** The zoom the last frame was drawn at: a frame at another is a step's first. */
  #scale = 0;
  /** The screen's frame as these draws come, on the same clock as their intervals. */
  readonly #screen = new ScreenPace();

  /** The tiles a frame drawn at `now` (`performance.now`) at zoom `scale` may make, no more than `most`. */
  allow(now: number, most: number, scale: number): number {
    const gap = now - this.#last;
    const step = scale !== this.#scale;
    this.#scale = scale;
    // A page coming back from out of view, or a first frame, says nothing of the card.
    const told = this.#last >= 0 && gap < 1000;
    this.#last = now;
    this.#screen.frame(now, true);
    // A step's first frame comes before its frames have said anything, after the step's own work: a few tiles, or
    // fewer if the card wanted fewer.
    if (step) this.#share = Math.min(this.#share, STEP_START);
    else if (told && gap > LATE * this.#screen.frameMs) this.#share = 1;
    else if (this.#allowed > 0 && this.#made >= this.#allowed) this.#share = Math.min(TILES_A_FRAME, this.#share + 1);
    this.#made = 0;
    this.#allowed = Math.min(this.#share, most);
    return this.#allowed;
  }

  made(): void {
    this.#made++;
  }

  /** When a frame drawn at `now` stops making tiles: its share of the screen's frame for work made ahead (`aheadUntil`). */
  until(now: number): number {
    return aheadUntil(now, this.#screen.frameMs);
  }
}

/**
 * How much of the ground's art shows over each tile's colour at `scale` screen pixels a tile: all of it
 * from 16 (an art pixel a screen pixel and more), half at 8, none at 4, where each tile is its colour:
 * the detail fades as the map draws back, never flat at one step and noise at the next. Laid into the
 * kept tiles as they are made (`FADE`).
 */
export const detailAt = (scale: number): number => Math.min(1, Math.max(0, Math.log2(scale / 4) / 2));

/** The most tiles kept: 256 of them, 64 MB. */
const MOST_LAYERS = 256;
/** A box of kept tiles, its first and last a side. */
interface Span {
  readonly tx0: number;
  readonly tx1: number;
  readonly ty0: number;
  readonly ty1: number;
}

export class CountryView {
  readonly #gl: WebGL2RenderingContext;
  /** The ground's looks, close in, drawing back and far out (`CLOSE`, `TINTED`, `FAR`). */
  readonly #close: WebGLProgram;
  readonly #tinted: WebGLProgram;
  readonly #far: WebGLProgram;
  readonly #fences: WebGLProgram;
  /** The country from kept tiles, and a tile made below 16 pixels a tile faded as its step fades. */
  readonly #kept: WebGLProgram;
  readonly #fade: WebGLProgram;
  /** The ways laid over the ground close in from their centre lines, the woods' trees, and what stands in the towns over them. */
  readonly #roads: Roads;
  readonly #woods: Woods;
  readonly #stands: Stands;
  /** The tiles kept; null until the country is first drawn close in, and for good where the card could not keep them. */
  #tiles: Kept | null = null;
  #keeps = true;
  /** Whether the last draw had every tile in view made (`TILES_A_FRAME` a frame at most): a picture taken before it has is half filled. */
  complete = true;
  readonly #quad: WebGLVertexArrayObject;
  readonly #sites: WebGLVertexArrayObject;
  readonly #count: number;
  /** The scale the kept tiles are made at: one scale's at a time. */
  #at = 16;
  /** Where the camera was at the last frame drawn from kept tiles: the way it goes says which tiles to make ahead. */
  #was: { x: number; y: number } | null = null;
  readonly #rate = new TileRate();
  /** Whether both programs linked; null until asked. */
  #linked: boolean | null = null;
  /** The ground, its tints, its height and its far colours, bound to their units at each draw: a painter sharing the card binds its own between. */
  readonly #textures: WebGLTexture[] = [];

  constructor(gl: WebGL2RenderingContext, data: CountryData) {
    this.#gl = gl;
    this.#close = program(gl, QUAD, CLOSE);
    this.#tinted = program(gl, QUAD, TINTED);
    this.#far = program(gl, QUAD, FAR);
    this.#fences = program(gl, FENCE_V, FENCE_F);
    this.#kept = program(gl, QUAD, KEPT);
    this.#fade = program(gl, QUAD, FADE);
    this.#roads = new Roads(gl, (vs, fs) => program(gl, vs, fs), LIGHT_AT, data.world);
    this.#woods = new Woods(gl, (vs, fs) => program(gl, vs, fs), LIGHT_AT);
    this.#stands = new Stands(gl, (vs, fs) => program(gl, vs, fs), LIGHT_AT, data.world.stands);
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
    const rects = new Float32Array(
      sites.flatMap((s) => [s.x, s.y, s.w, s.h, s.kind === "outpost" ? 1 : 0, s.gate.x, s.gate.y]),
    );
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, rects, gl.STATIC_DRAW);
    for (const [name, n, off] of [
      ["rect", 4, 0],
      ["kind", 1, 16],
      ["gate", 2, 20],
    ] as const) {
      const at = INPUTS.indexOf(name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, n, gl.FLOAT, false, 28, off);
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
    const programs = this.#programs();
    if (ext && programs.some((p) => gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR) !== true)) return false;
    this.#linked = programs.every((p) => gl.getProgramParameter(p, gl.LINK_STATUS) === true);
    if (!this.#linked)
      report("error", `Works country: the card could not make it: ${gl.getProgramInfoLog(this.#close) ?? ""}`);
    return this.#linked;
  }

  draw(cam: Camera, w: number, h: number, fences = true): void {
    const gl = this.#gl;
    if (this.#linked === null)
      this.#linked = this.#programs().every((p) => gl.getProgramParameter(p, gl.LINK_STATUS) === true);
    if (!this.#linked) return;
    gl.viewport(0, 0, w, h);
    const set = (p: WebGLProgram, c: Camera = cam, cw = w, ch = h): void => {
      gl.useProgram(p);
      gl.uniform2f(gl.getUniformLocation(p, "centre"), c.x, c.y);
      gl.uniform1f(gl.getUniformLocation(p, "scale"), c.scale);
      gl.uniform2f(gl.getUniformLocation(p, "size"), cw, ch);
    };
    for (const p of [this.#close, this.#tinted, this.#far, this.#fade]) {
      gl.useProgram(p);
      ["ground", "tints", "height", "far"].forEach((name, unit) => gl.uniform1i(gl.getUniformLocation(p, name), unit));
    }
    this.#textures.forEach((t, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(this.#quad);
    // Close in, 8 pixels a tile or more, the country is drawn from tiles kept (made as it is drawn where they cannot be); drawing back, each tile its colour; far out, the map's.
    this.complete = true;
    if (cam.scale < 8 || !this.#fromKept(cam, w, h, set)) {
      const look = cam.scale < 1 ? this.#far : cam.scale < 8 ? this.#tinted : this.#close;
      set(look);
      // Made as it is drawn, the ways keep to their tiles.
      if (look === this.#close) gl.uniform1i(gl.getUniformLocation(look, "laid"), 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (look === this.#close) [this.#woods, this.#stands].forEach((o) => o.draw(cam, w, h));
    }
    if (fences) this.#fenced(SIDES, set);
    gl.bindVertexArray(null);
  }

  /**
   * The sites' fences alone, those `sides` of them (north, south, west, east), for a camera on a view `w` by `h`
   * device pixels: close in, over the yards on their sites.
   */
  fences(cam: Camera, w: number, h: number, sides: readonly number[]): void {
    const gl = this.#gl;
    if (this.#linked !== true) return;
    gl.viewport(0, 0, w, h);
    this.#fenced(sides, (p) => {
      gl.useProgram(p);
      gl.uniform2f(gl.getUniformLocation(p, "centre"), cam.x, cam.y);
      gl.uniform1f(gl.getUniformLocation(p, "scale"), cam.scale);
      gl.uniform2f(gl.getUniformLocation(p, "size"), w, h);
    });
    gl.bindVertexArray(null);
  }

  /** Each site's fence, a side at a time, laid over what is there (its shade a little dark). */
  #fenced(sides: readonly number[], set: (p: WebGLProgram) => void): void {
    const gl = this.#gl;
    set(this.#fences);
    gl.bindVertexArray(this.#sites);
    laidOver(gl, () => {
      for (const side of sides) {
        gl.uniform1i(gl.getUniformLocation(this.#fences, "side"), side);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.#count);
      }
    });
  }

  /**
   * The country in view drawn from tiles kept, each tile made by the ground's shader and the woods' trees,
   * lit, the first time it is in view, into the layer of the tile longest out of view when none is free;
   * and where the view needs none made, a tile just past its edge the way the camera is going (`#next`),
   * so a drag finds the next tiles made. Below 16 pixels a tile the tiles are made at the step's own scale,
   * on the frame's pixels and faded as it fades: a view never wants more of them than at 16, and each is
   * cheaper to make. False where they cannot be kept, to be made as they are drawn.
   */
  #fromKept(
    cam: Camera,
    w: number,
    h: number,
    set: (p: WebGLProgram, c?: Camera, w?: number, h?: number) => void,
  ): boolean {
    const gl = this.#gl;
    const at = Math.min(16, cam.scale);
    // Below 16 pixels a tile, drawn on the tiles' pixels (at most half a pixel from the camera, unseen at 8).
    const on = at < 16 ? { ...cam, x: onTiles(cam.x, w, at), y: onTiles(cam.y, h, at) } : cam;
    const per = Math.ceil((SIZE * at) / KEPT_SIDE);
    const [tx0, tx1] = keptSpan(on.x, w, on.scale, at);
    const [ty0, ty1] = keptSpan(on.y, h, on.scale, at);
    const [gw, gh] = [Math.max(1, tx1 - tx0 + 1), Math.max(1, ty1 - ty0 + 1)];
    // Room for the view's tiles and the ring round them, where the most layers allow; else the view's. Room from the
    // first for the most a view of this frame wants at any step close in (at 16 pixels a tile): a store made again at a
    // step lets go of every tile kept and waits on the card.
    const ring = (gw + 2) * (gh + 2);
    const room = (Math.ceil((w + 2) / KEPT_SIDE) + 3) * (Math.ceil((h + 2) / KEPT_SIDE) + 3);
    const k = this.#keep(ring <= MOST_LAYERS ? Math.max(ring, Math.min(room, MOST_LAYERS)) : gw * gh);
    if (!k) return false;
    // One scale's tiles kept at a time: a step to another scale lets go of the last one's.
    if (this.#at !== at) {
      for (const layer of k.at.values()) k.free.push(layer);
      k.at.clear();
      this.#at = at;
    }
    const ahead = k.layers >= ring;
    const keep = { tx0: tx0 - 1, tx1: tx1 + 1, ty0: ty0 - 1, ty1: ty1 + 1 };
    const index = new Int16Array(gw * gh).fill(-1);
    const detail = detailAt(at);
    // Tiles while the frame's share lasts, as many as the card keeps up with (`TileRate`), one at least.
    const now = performance.now();
    const until = this.#rate.until(now);
    const most = this.#rate.allow(now, at < 16 ? TILES_A_FRAME_BELOW : TILES_A_FRAME, cam.scale);
    let made = 0;
    const spent = (): boolean => made >= most || (made > 0 && performance.now() > until);
    const was = drawingInto(gl);
    const make = (tx: number, ty: number): number => {
      const layer = k.free.pop() ?? this.#oldest(k, per, ahead ? keep : { tx0, tx1, ty0, ty1 });
      this.#rate.made();
      if (made++ === 0) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, k.into);
        gl.viewport(0, 0, KEPT_SIDE, KEPT_SIDE);
      }
      const c = { x: ((tx + 0.5) * KEPT_SIDE) / at, y: ((ty + 0.5) * KEPT_SIDE) / at, scale: at };
      // Drawing back, made first on its own, then faded into its layer.
      if (detail < 1) gl.bindFramebuffer(gl.FRAMEBUFFER, k.first);
      else gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, k.tiles, 0, layer);
      // The ways first, nearest; then the ground only where no way lies, the card shading none under them (the ground
      // under a way is as dear as any, and hidden); then the woods and stands over both.
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.depthFunc(gl.ALWAYS);
      this.#roads.draw(c, KEPT_SIDE, KEPT_SIDE);
      gl.depthFunc(gl.LESS);
      gl.depthMask(false);
      set(this.#close, c, KEPT_SIDE, KEPT_SIDE);
      gl.uniform1i(gl.getUniformLocation(this.#close, "laid"), 1);
      gl.bindVertexArray(this.#quad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.depthMask(true);
      gl.disable(gl.DEPTH_TEST);
      [this.#woods, this.#stands].forEach((o) => o.draw(c, KEPT_SIDE, KEPT_SIDE));
      if (detail < 1) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, k.into);
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, k.tiles, 0, layer);
        this.#faded(k, c, detail, set);
      }
      return layer;
    };
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) {
        const key = ty * per + tx;
        let layer = k.at.get(key);
        // The rest come over the next frames, each tile its colour until then: a step to a new zoom never stalls.
        if (layer === undefined && spent()) continue;
        k.at.delete(key);
        layer ??= make(tx, ty);
        k.at.set(key, layer);
        index[(ty - ty0) * gw + tx - tx0] = layer;
      }
    // Where the view needs none made, the next it will need, as many a frame as the camera comes to (one at least,
    // the most a frame at most): before anything is drawn over the frame, so that turning to the kept tiles and back
    // costs no more than it does for the view's own, and a fast drag finds its next column made.
    const [dx, dy] = [Math.abs(cam.x - (this.#was?.x ?? cam.x)), Math.abs(cam.y - (this.#was?.y ?? cam.y))];
    const due = made > 0 || !ahead ? 0 : Math.min(most, Math.max(1, Math.ceil(((dx * gh + dy * gw) * at) / KEPT_SIDE)));
    for (let n = 0; n < due && !spent(); n++) {
      const next = this.#next(k, cam, per, { tx0, tx1, ty0, ty1 });
      if (next === null) break;
      k.at.set(next.ty * per + next.tx, make(next.tx, next.ty));
    }
    if (made > 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, was);
      gl.viewport(0, 0, w, h);
    }
    this.complete = !index.includes(-1);
    if (!this.complete) {
      set(this.#tinted);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, k.index);
    numbers(gl, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16I, gw, gh, 0, gl.RED_INTEGER, gl.SHORT, index));
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, k.tiles);
    gl.activeTexture(gl.TEXTURE0);
    const p = this.#kept;
    set(p, on);
    gl.uniform1i(gl.getUniformLocation(p, "kept"), 4);
    gl.uniform1i(gl.getUniformLocation(p, "index"), 5);
    gl.uniform1f(gl.getUniformLocation(p, "tileScale"), at);
    gl.uniform2i(gl.getUniformLocation(p, "first"), tx0, ty0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.#was = { x: cam.x, y: cam.y };
    return true;
  }

  /** The tile being made, seen by `c`, from what was made of it (`made`) faded as its step fades (`FADE`). */
  #faded(k: Kept, c: Camera, detail: number, set: (p: WebGLProgram, c?: Camera, w?: number, h?: number) => void): void {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, k.made);
    gl.activeTexture(gl.TEXTURE0);
    set(this.#fade, c, KEPT_SIDE, KEPT_SIDE);
    gl.uniform1i(gl.getUniformLocation(this.#fade, "made"), 7);
    gl.uniform1f(gl.getUniformLocation(this.#fade, "detail"), detail);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  #programs(): WebGLProgram[] {
    return [
      this.#close,
      this.#tinted,
      this.#far,
      this.#fences,
      this.#kept,
      this.#fade,
      this.#roads.program,
      this.#woods.program,
      this.#stands.program,
    ];
  }

  /**
   * The next tile to make ahead of a view (`view`) the camera is moving over: of the column and the row just
   * past the view's edges the way it went since the last frame (the way it goes most first), one not made yet,
   * nearest the middle; null when it stands still or all are made. Only those it will come to.
   */
  #next(k: Kept, cam: Camera, per: number, view: Span): { tx: number; ty: number } | null {
    const [dx, dy] = [cam.x - (this.#was?.x ?? cam.x), cam.y - (this.#was?.y ?? cam.y)];
    const edges: { across: boolean; edge: number }[] = [];
    if (dx !== 0) edges.push({ across: true, edge: dx > 0 ? view.tx1 + 1 : view.tx0 - 1 });
    if (dy !== 0) edges.push({ across: false, edge: dy > 0 ? view.ty1 + 1 : view.ty0 - 1 });
    if (Math.abs(dy) > Math.abs(dx)) edges.reverse();
    for (const { across, edge } of edges) {
      const [from, to] = across ? [view.ty0, view.ty1] : [view.tx0, view.tx1];
      const mid = (from + to) / 2;
      let best: { tx: number; ty: number } | null = null;
      for (let n = from; n <= to; n++) {
        const [tx, ty] = across ? [edge, n] : [n, edge];
        if (tx < 0 || ty < 0 || tx >= per || ty >= per || k.at.has(ty * per + tx)) continue;
        if (best === null || Math.abs(n - mid) < Math.abs((across ? best.ty : best.tx) - mid)) best = { tx, ty };
      }
      if (best !== null) return best;
    }
    return null;
  }

  /** The layer of the tile longest out of view (none of those in `span`), let go of; tiles `per` a side. */
  #oldest(k: Kept, per: number, { tx0, tx1, ty0, ty1 }: Span): number {
    for (const [key, layer] of k.at) {
      const [tx, ty] = [key % per, Math.floor(key / per)];
      if (tx >= tx0 && tx <= tx1 && ty >= ty0 && ty <= ty1) continue;
      k.at.delete(key);
      return layer;
    }
    return 0;
  }

  /** Tiles kept for a view of `n` of them, and half as many again to go back to; made again larger as the view needs. Null where the card cannot keep them. */
  #keep(n: number): Kept | null {
    const gl = this.#gl;
    const had = this.#tiles;
    if (had && had.layers >= n) return had;
    if (!this.#keeps) return null;
    // At most 256 tiles (64 MB): a view on a 4K screen wants some 160 with the ring, at every step, its tiles made at
    // the step's own scale below 16 pixels a tile; one wanting more has the country made as it is drawn.
    const layers = Math.min(
      Number(gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)) || MOST_LAYERS,
      MOST_LAYERS,
      n + Math.max(8, n >> 1),
    );
    if (had) {
      gl.deleteTexture(had.tiles);
      gl.deleteTexture(had.index);
      gl.deleteFramebuffer(had.into);
      gl.deleteTexture(had.made);
      gl.deleteFramebuffer(had.first);
      gl.deleteRenderbuffer(had.depth);
    }
    this.#tiles = null;
    if (layers < n) return null;
    const tiles = gl.createTexture();
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tiles);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, KEPT_SIDE, KEPT_SIDE, layers);
    const index = gl.createTexture();
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, index);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.activeTexture(gl.TEXTURE0);
    const into = gl.createFramebuffer();
    const made = gl.createTexture();
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, KEPT_SIDE, KEPT_SIDE);
    gl.activeTexture(gl.TEXTURE0);
    const first = gl.createFramebuffer();
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, KEPT_SIDE, KEPT_SIDE);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    const was = drawingInto(gl);
    gl.bindFramebuffer(gl.FRAMEBUFFER, first);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    const madeComplete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, into);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tiles, 0, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    const complete = madeComplete && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, was);
    if (!complete) {
      gl.deleteTexture(tiles);
      gl.deleteTexture(index);
      gl.deleteFramebuffer(into);
      gl.deleteTexture(made);
      gl.deleteFramebuffer(first);
      gl.deleteRenderbuffer(depth);
      this.#keeps = false;
      report("error", "Works country: the card could not keep the country's tiles; it is made as it is drawn");
      return null;
    }
    this.#tiles = {
      tiles,
      layers,
      at: new Map(),
      free: Array.from({ length: layers }, (_, i) => layers - 1 - i),
      index,
      into,
      made,
      first,
      depth,
    };
    return this.#tiles;
  }
}

/** The framebuffer the card draws into now (null: the page's own), to put back after drawing a tile. */
function drawingInto(gl: WebGL2RenderingContext): WebGLFramebuffer | null {
  const bound: unknown = gl.getParameter(gl.FRAMEBUFFER_BINDING);
  return bound instanceof WebGLFramebuffer ? bound : null;
}

/** Numbers sent to the card as they are: a painter sharing it has it premultiply what it is given by its alpha. */
function numbers(gl: WebGL2RenderingContext, send: () => void): void {
  const premultiplied = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) === true;
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  send();
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied);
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
