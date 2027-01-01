/**
 * The country drawn on the graphics card from the world's files: the ground a tile at a time from
 * ground.png by a shader (light from height.png, a grain of art pixels near in, the map's averaged
 * colours far out), a hedge round each site's outline (sites.png) in it, and the names on a canvas of their own above.
 */

import type { WorksPart } from "@sequoia-leaf/core/page-errors.ts";
import { aheadUntil, ScreenPace } from "@sequoia-leaf/kit/pace.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { BARK, EARTH, GREEN, PAPER, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { report } from "@sequoia-leaf/kit/report.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { bridged, groundOf, HEIGHT_STEP, ROAD_UNDER, SIZE, type World } from "@sequoia-leaf/world";
import { REGION, type XY } from "@sequoia-leaf/world/regions";

import { DEEP } from "../art/pal.ts";
import { paintWoods, WOODS } from "../art/woods.ts";
import { type Box, cellKey, cellOf, cellsIn, inWindow, slotOf, windowFor, windowHolds } from "../country/cells.ts";
import { FAR_BLOCK, WIDE_BLOCK } from "../country/colours.ts";
import type { Country, Pictures } from "../country/regions.ts";
import { drawingFor } from "../resolution.ts";
import { lap, spent } from "../spent.ts";
import { atOnce, inSteps } from "../steps.ts";
import { type Camera, toScreen } from "./camera.ts";
import { Hedges, hedgeShaders } from "./hedge.ts";
import {
  anew,
  type Below,
  below,
  type Book,
  emptyBook,
  leaveRoom,
  letGo,
  plan,
  type Span,
  takeOutside,
  TILE_SIDE,
  tileCamera,
  tileKey,
  tileOfKey,
} from "./kept-below.ts";
import { type MapLinks, queued, sent } from "./map-links.ts";
import { INPUTS, program, uniforms } from "./program.ts";
import { layRoads, MARK, Roads, roadShaders } from "./roads.ts";
import { mipBytes, storage } from "./storage.ts";
import { laidOver, Woods, woodShaders } from "./woods.ts";
import { HASH, MAP_ART, MAP_NOISE, MAP_PALETTE, palette, ramps, withPalette } from "./yard-ground.ts";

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
  green: GREEN[2],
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

/** The world point under this pixel of the frame (`w`, in tiles). */
const WORLD_POINT = `  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 w = centre + (px - size * 0.5) / scale;`;
/** The world point under this pixel, and where the card does not hold its square, the land drawn back there (`beyond`). */
const WORLD_HERE = `${WORLD_POINT}
  if (!held(w)) { colour = vec4(beyond(w), 1.0); return; }`;
/** The night past the world, and the haze it comes out of: the same colour, so the world fades into it. */
const PAST = [0.08, 0.05, 0.11] as const;
/** A tile's texel in the card's window (`cells.ts` `slotOf`): the window's squares repeat over the world. */
const TEXEL = `ivec2 texel(ivec2 t) { return t & ivec2(${SIZE - 1}); }`;
/**
 * Whether the card holds the world's square under `w`: one of the window's (`win`, its north-west square), its bytes
 * sent (`filled`, a bit a slot). How hazed a point is (`haze`, over `extent`); and past what the card holds, the land
 * drawn back (`wide`, lit, its alpha 0 where none has come) under its haze, all haze past the extent.
 */
const HELD = `uniform ivec2 win;
uniform int filled;
uniform vec4 extent;
uniform sampler2D haze;
uniform sampler2D wide;
const vec3 PAST = vec3(${PAST.join(", ")});
${TEXEL}
bool held(vec2 w) {
  ivec2 c = ivec2(floor(w / ${REGION}.0));
  ivec2 d = c - win;
  return d.x >= 0 && d.y >= 0 && d.x <= 1 && d.y <= 1 && (filled & (1 << ((c.x & 1) + 2 * (c.y & 1)))) != 0;
}
float hazeAt(vec2 w) { return texture(haze, (w - extent.xy) / extent.zw).r; }
vec3 beyond(vec2 w) {
  vec4 c = texture(wide, (w - extent.xy) / extent.zw);
  return mix(c.a > 0.5 ? c.rgb / c.a : PAST, PAST, hazeAt(w));
}`;
/** How the hills light the world point `w` (in tiles), the `height` texture read, `N` tiles a side: lit from the north-west. */
export const LIGHT_AT = `float lightAt(vec2 w) {
  float e = 4.0;
  float hx = texture(height, (w + vec2(e, 0.0)) / N).r - texture(height, (w - vec2(e, 0.0)) / N).r;
  float hy = texture(height, (w + vec2(0.0, e)) / N).r - texture(height, (w - vec2(0.0, e)) / N).r;
  return clamp(1.0 + (hx + hy) * 7.0, 0.6, 1.35);
}`;
/** The sixteen road details packed four to a word. Keep house paths (detail zero) as
 * roads, and read the land beneath every other way with a single shift. */
const under = [0, 4, 8, 12].map(
  (i) => ROAD_UNDER.slice(i, i + 4).reduce<number>((word, byte, j) => word + (byte ?? 5) * 256 ** j, 0) + "u",
);
const SEEN = `uint seen(uint b) {
  const uvec4 land = uvec4(${under.join(",")});
  uint detail = b >> 4;
  return (b & 15u) == 5u ? (land[detail / 4u] >> (8u * (detail % 4u))) & 255u : b;
}`;
/** The light from the hills on the colour `c` at `w`, under its haze, as the frame's colour. */
const LIGHT = `  colour = vec4(mix(c * lightAt(w), PAST, hazeAt(w)), 1.0);`;

const plane = (z: number) => `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner * 2.0 - 1.0, ${z || "0.0"}, 1.0); }`;
const QUAD = plane(0);
/** What every look of the country's ground reads: the world's files, and the frame it draws into. */
const FRAME = `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D ground;
uniform sampler2D height;
uniform vec2 centre;
uniform float scale;
uniform vec2 size;
const float N = ${SIZE}.0;
${LIGHT_AT}`;
const GROUND = `${FRAME}
out vec4 colour;`;
const HEAD = `${GROUND}
uniform sampler2D tints;
uniform sampler2D far;
${HELD}`;

const surfaces = ["banks", "forest", "rock", "grass", "crops"] as const;
type Material = (typeof surfaces)[number];
const banksId = surfaces.indexOf("banks");
const forestId = surfaces.indexOf("forest");
const rockId = surfaces.indexOf("rock");
const grassId = surfaces.indexOf("grass");
const cropsId = surfaces.indexOf("crops");
const groundPass = Array.from({ length: 16 }, (_, k) => {
  switch (groundOf(k).ground) {
    case "water":
    case "road":
    case "shallows":
      return banksId;
    case "trees":
    case "sand":
    case "marsh":
      return forestId;
    case "clay":
    case "rock":
    case "face":
    case "lying":
      return rockId;
    case "field":
    case "grass":
    case "green":
    case "stone":
      return grassId;
  }
});
const groundCodes = groundPass.reduce((bits, code, i) => bits | (code << (2 * i)), 0) >>> 0;
const firstDepth = 9 / 16;
const depthStep = 1 / 16;

const ART_PIXEL = `  ivec2 a = ivec2(floor(w * 16.0 + 4.0 / scale));
  vec2 mid = (vec2(a) + 0.5) / 16.0;`;

const paths = (laid: boolean) => `uint at(ivec2 t) { return texelFetch(ground, texel(t), 0).r; }
uint rawAt(float x, float y) { return at(ivec2(floor(vec2(x,y) / 16.0))); }
bool road(float x, float y) { return ${laid ? "rawAt(x,y)" : "(rawAt(x,y) & 15u)"} == 5u; }`;

const landAt = (laid: boolean) => `${paths(laid)}
bool wet(uint b) {
  uint k = b & 15u;
  return k == 4u || k == 7u ${laid ? "|| b == 21u || b == 37u" : ""};
}

// Each of the two shoreline rings reaches at most half a tile. Along either axis
// only the nearer edge can lead to different ground. Read that neighbour once.
vec2 shore(vec2 j, ivec2 t, bool water) {
  vec2 stepTo = step(vec2(t)*16.0+8.0, j)*2.0-1.0;
  ivec2 n = t + ivec2(stepTo);
  if (wet(at(ivec2(n.x,t.y))) == water) stepTo.x = 0.0;
  if (wet(at(ivec2(t.x,n.y))) == water) stepTo.y = 0.0;
  return stepTo;
}
bool crosses(vec2 j, ivec2 t, vec2 dir, float r) {
  return ivec2(floor((j + dir*r)/16.0)) != t;
}

float fieldAt(ivec2 p) {
  uint b = at(p);
  return (b & 15u) == 11u ${laid ? `|| b == ${(ROAD_UNDER.indexOf(11) << 4) | 5}u` : ""} ? 1.0 : 0.0;
}
float coverAt(vec2 p) {
  ivec2 a = ivec2(floor((p-8.0)/16.0));
  vec2 t = (p - (vec2(a)*16.0+8.0))/16.0;
  return mix(mix(fieldAt(a), fieldAt(a+ivec2(1,0)), t.x),
             mix(fieldAt(a+ivec2(0,1)), fieldAt(a+1), t.x),t.y);
}

${laid ? "uniform bool dry;" : "const bool dry = false;"}
uint landAt(int x, int y, out vec3 data) {
  float fx = float(x), fy = float(y);
  ivec2 tile = ivec2(x,y) >> 4;
  uint plain = ${laid ? "seen(at(tile))" : "at(tile)"};
  ${
    laid
      ? `if (dry && (plain & 15u) == 0u) {
    ivec2 dir = ((ivec2(x,y) & 15) >> 3) * 2 - 1;
    if (uvec3(at(tile + ivec2(dir.x,0)), at(tile + ivec2(0,dir.y)), at(tile + dir)) == uvec3(plain)) {
      data = vec3(0.0);
      return plain;
    }
  }`
      : ""
  }
  float jx = fx + (vnoise(fx / 6.0, fy / 6.0, 21) - 0.5) * 7.0;
  float jy = fy + (vnoise(fx / 6.0, fy / 6.0, 22) - 0.5) * 7.0;
  vec2 j = vec2(jx,jy);
  data = vec3(j,0.0);
  if ((plain & 15u) == 5u) return plain;
  ivec2 t = ivec2(floor(j/16.0));
  uint raw = at(t);
  uint b = ${laid ? "seen(raw)" : "raw"};
  if ((b & 15u) == 5u) b = plain;
  uint k = b & 15u, d = b >> 4;
  bool water = k == 4u || k == 7u;
  if (!dry && (water || k == 0u || k == 1u || k == 8u || k == 11u || k == 12u)) {
    vec2 dir = shore(j,t,water);
    if (wet(raw) != water || crosses(j,t,dir,3.0)) {
      return water ? 256u : 257u;
    }
    if (water) {
      if (k != 7u && crosses(j,t,dir,8.0)) return 258u;
      return b;
    }
    if (crosses(j,t,dir,5.0)) return 259u;
  }
  if (k == 3u) return vnoise(fx/8.0,fy/8.0,93) <= 0.6 ? 9u : 32u;
  if (k == 11u) {
    float cover = coverAt(j);
    float g2 = hash(x >> 1, y >> 1, 44);
    bool north = (d & 1u) == 1u;
    float along = north ? fy : fx;
    float across = north ? fx : fy;
    float bend = vnoise(along/65.0,across/42.0,75);
    float leaf = vnoise(fx/8.0,fy/6.0,83);
    float edge = cover < 1.0 ? cover + (leaf-0.5)*0.27 + (bend-0.5)*0.29 + (g2-0.5)*0.13 : 1.0;
    data = vec3(leaf,bend,edge);
  }
  return b;
}`;

const banks = (laid: boolean) => `
vec3 banks(int x, int y, uint b, vec3 data) {
  float fx = float(x), fy = float(y);
  float jx = data.x, jy = data.y;
  uint k = b & 15u, d = b >> 4;
  if (k == 5u) {
    ${laid ? "" : "if (b == 21u || b == 37u) return (y & 3) == 3 ? BARK[0] : hash(x >> 4, y >> 2, 91) > 0.5 ? BARK[2] : BARK[3];"}
    if (!road(jx - 2.5, jy) || !road(jx + 2.5, jy) || !road(jx, jy - 2.5) || !road(jx, jy + 2.5)) return EARTH[0];
    if (hash(x >> 1, y, 43) > 0.994) return STONE[1];
    if (hash(x, y >> 1, 44) > 0.985) return EARTH[0];
    return vnoise(fx / 15.0, fy / 8.0, 41) > 0.62 ? EARTH[2] : EARTH[1];
  }
  if (b == 256u) return WATER[2];
  if (b == 257u) {
    float peb = hash(x >> 1, y >> 1, 53);
    return peb > 0.9 ? STONE[2] : peb > 0.8 ? STONE[1] : EARTH[2];
  }
  if (b == 258u) return WATER[1];
  if (b == 259u) return EARTH[0];
  if (k == 7u) return (y & 3) == 0 && hash(x >> 2, y, 67) > 0.8 ? WATER[3] : mix(WATER[2], PAPER[0], 0.22);
  float depth = (d & 8u) != 0u ? 0.0 : float(d & 7u) / 7.0;
  vec3 c = mix(WATER[0], vec3(0.09, 0.15, 0.3), depth);
  return (y & 3) == 0 && hash(x >> 2, y, 52) > 0.86 + depth * 0.1 ? WATER[1] : c;
}`;

const FOREST = `vec3 forest(int x, int y, uint b, vec3 data) {
  float fx = float(x), fy = float(y);
  uint k = b & 15u, d = b >> 4;
  if (k == 1u) {
    uint wood = d & 3u;
    float n = vnoise(fx / 22.0, fy / 16.0, 7);
    if (wood == 2u && vnoise(fx / 11.0, fy / 8.0, 77) > 0.72) return (y & 3) == 0 && hash(x >> 2, y, 78) > 0.8 ? WATER[1] : mix(WATER[0], DEEP[0], 0.35);
    if (hash(x, y, 8) > 0.975) return wood == 1u ? BARK[1] : wood == 3u ? CLAY[0] : GREEN[1];
    return n > 0.62 ? GREEN[0] : n < 0.3 ? DEEP[1] : DEEP[2];
  }
  if (k == 6u) {
    if (hash(x, y, 64) > 0.985) return CREAM;
    return fract((fy + vnoise(fx / 24.0, fy / 24.0, 63) * 8.0) / 6.0) < 0.18 ? PAPER[1] : PAPER[0];
  }
  float n = vnoise(fx / 26.0, fy / 18.0, 81);
  if (n > 0.66) return n < 0.69 ? WATER[2] : WATER[1];
  int cx = x / 5, cy = y / 7;
  if (hash(cx, cy, 83) > 0.55 && x - cx * 5 == 2 && y - cy * 7 >= 1 && y - cy * 7 <= 4) return y - cy * 7 == 1 ? GOLD[0] : EARTH[1];
  return vnoise(fx / 14.0, fy / 11.0, 82) > 0.5 ? GREEN[1] : DEEP[2];
}`;

const ROCK = `vec3 rock(int x, int y, uint b, vec3 data) {
  float fx = float(x), fy = float(y);
  uint k = b & 15u, d = b >> 4;
  float jy = data.y;
  float f = hash(x, y, 34), g2 = hash(x >> 1, y >> 1, 44);
  if (k == 2u || k == 13u) {
    vec3 c = patchOf(k == 2u ? 4 : int(d) + 1, false, f, g2, x, y, jy);
    return k == 2u ? mix(c, EARTH[1], 0.45) : c;
  }
  if (k == 9u) {
    if (abs(vnoise(fx / 28.0, fy / 9.0, 72) - 0.5) < 0.018) return STONE[0];
    float n = vnoise(fx / 24.0, fy / 18.0, 71);
    return hash(x, y, 74) > 0.992 ? STONE[3] : n > 0.68 ? STONE[2] : n < 0.3 ? STONE[0] : STONE[1];
  }
  int band = (x + int(vnoise(fy / 5.0, fx / 40.0, 73) * 4.0)) % 6;
  return band == 0 ? STONE[0] * 0.8 : band == 1 ? STONE[0] : vnoise(fx / 7.0, fy / 3.0, 75) > 0.55 ? STONE[1] : STONE[0];
}`;

const SPRIG = `vec4 sprig(int x, int y, uint h) {
  if ((h & 15u) > 10u) return vec4(0.0);
  int dx = x - (x / 15 * 15 + 3 + int((h >> 4u) % 9u));
  int dy = y - (y / 11 * 11 + 5 + int((h >> 9u) % 5u));
  if (abs(dx) > 3 || dy > 1 || dy < -4) return vec4(0.0);
  if ((h & 16384u) != 0u) dx = -dx;
  int width = 1 + int((h >> 20u) & 1u);
  int tip = (h & 32768u) == 0u ? -1 : -2 - int((h >> 18u) & 1u);
  vec4 c = vec4(0.0);
  if (dy == 1 && abs(dx - 1) <= width) c = vec4(DEEP[1], 0.27);
  if (dy == 0 && abs(dx) <= width) c = vec4(GREEN[0], 0.6);
  if (dx == 0 && dy < 0 && dy >= tip) c = vec4(GREEN[3], 0.7);
  if ((dy == -1 && (dx == 2 || (dx == -2 && width == 2))) || (dy == -2 && dx == 3 && tip < -1))
    c = vec4(GREEN[3], 0.52);
  if (dy == tip - 1 && dx >= -1 && dx <= 0) {
    if ((h >> 28u) == 0u) c = vec4(((h >> 16u) & 1u) == 1u ? PAPER[1] : CLAY[2], 1.0);
    else if (dx == -1) c = vec4(GREEN[4], 0.56);
  }
  return c;
}
vec3 soilAt(float leaf, float g2) {
  return mix(EARTH[0],EARTH[2],0.27+0.30*leaf+0.13*g2);
}`;

const MEADOW = `vec3 grass(int x, int y, uint b, vec3 data) {
  uint k = b & 15u, d = k == 11u || k == 12u ? 0u : b >> 4;
  float bank = vnoise(float(x) / 80.0, float(y) / 36.0, 3);
  float blade = vnoise(float(x) / 12.0, float(y) / 6.0, 59);
  float n = bank * 0.62 + blade * 0.32 + hash(x >> 1, y, 60) * 0.06;
  int idx = (d & 10u) != 0u ? 1 : 2;
  float tint = floor((n - 0.5) * 10.0 + 0.5) * 0.18;
  vec3 c = mix(GREEN[idx], GREEN[tint < 0.0 ? idx - 1 : idx + 1], abs(tint));
  float roll = vnoise(float(x)*.01 + float(y)*.00325, float(y)*.019375, 732);
  float bankLight = roll * .76 + n*.24;
  if (bankLight > .62) c = mix(c, (d >> 2) >= 2u ? DEEP[2] : GREEN[0], bankLight > .72 ? .49 : .24);
  if (bankLight < .35) c = mix(c, (d & 3u) == 1u ? LILAC[3] : PAPER[0], bankLight < .24 ? .21 : .088);
  if ((d & 3u) == 1u && hash(x >> 1, y >> 1, 61) > 0.90) return mix(c, LILAC[2], 0.37);
  if ((d & 3u) == 3u && hash(x >> 1, y, 62) > 0.97) return STONE[1];
  uint h = hashU(x / 15, y / 11, 31);
  vec4 bladeInk = sprig(x,y,h);
  if (float(h & 15u) <= 1.0 + n * 9.0) c = mix(c,bladeInk.rgb,bladeInk.a);
  if (k == 11u && data.z >= 0.57) {
    c = mix(c,soilAt(data.x,hash(x >> 1,y >> 1,44)),smoothstep(0.57,0.88,data.z));
    if ((h & 15u) <= 8u) c = mix(c,bladeInk.rgb,bladeInk.a);
  }
  return c;
}`;

const CROPS = `vec3 crops(int x, int y, uint b, vec3 data) {
  uint d = b >> 4;
  float fx = float(x), fy = float(y);
  bool north = (d & 1u) == 1u;
  float across = north ? fx : fy;
  float leaf = data.x, bend = data.y;
  float f = hash(x, y, 34), g2 = hash(x >> 1, y >> 1, 44);
  vec3 soil = soilAt(leaf,g2);
  vec3 stubble;
  uint crop = (d >> 1) & 3u;
  vec2 shift = vec2((bend-0.5)*13.0,(leaf-0.5)*2.1);
  ivec2 at = ivec2(floor(vec2(fx,fy) + (north ? shift : shift.yx)));
  int row = int(floor(float(at.y) / 7.0));
  at.x += int(hashU(row,0,85) & 7u);
  int clump = int(floor(float(at.x)/6.0));
  uint seed = hashU(clump,row,76);
  int dx = at.x - clump*6 - 2 - int(seed&1u);
  int dy = at.y - row*7 - 5 - int((seed>>1u)&1u);
  if ((seed & 4u) == 0u) dx = -dx;
  float light = leaf*0.52 + float((seed>>3u)&15u)*0.024 + g2*0.12;
  if (crop == 3u) {
    if ((seed & 384u) == 0u) {
      if ((dx == 0 && dy == -1) || (dx == 2 && dy == -2)) return mix(GOLD[1],EARTH[2],0.43);
      if (dx == 2 && dy == -1) return EARTH[2];
      if (dy == 0 && abs(dx-1) <= 1) return EARTH[0];
    }
    vec3 cut = f>0.989 ? PAPER[0] : mix(soil, EARTH[2], light*0.72);
    if (leaf <= 0.54) return cut;
    stubble = mix(cut,GREEN[2],0.17);
  } else {
    vec3 straw = mix(GOLD[0],GOLD[1],light);
    vec3 stalk = mix(GREEN[1],GREEN[4],light);
    vec3 head = crop==0u ? straw : crop==1u ? mix(straw,stalk,0.38) : stalk;
    float bed = across + shift.x;
    float ridge = smoothstep(0.0,0.5,fract(bed/(north ? 6.0 : 7.0)));
    vec3 base = mix(soil,head,0.12 + light*0.43 + ridge*0.22);
    if (light<0.24 || dy>0) return base;
    int height = 3 + int((seed>>7u)%3u);
    if (dy == 0 && abs(dx)<=1) return mix(base,EARTH[0],0.65);
    if ((dx == 0 && dy == -height) || (dx == 1 && dy == 1-height))
      return crop == 2u ? GREEN[4] : mix(head,GOLD[2],0.67);
    if ((dx==0 && dy>=-height) || (dx==1 && dy==-2) || (dx==-1 && dy==-3)) return head;
    return base;
  }
  uint h = hashU(x / 15, y / 11, 31);
  vec4 bladeInk = sprig(x,y,h);
  return (h & 15u) <= 6u ? mix(stubble,bladeInk.rgb,bladeInk.a) : stubble;
}`;

const MATERIAL = `uint material(uint b, vec3 data) {
  if (b >= 256u) return ${banksId}u;
  uint k = b & 15u;
  if (k == 11u && data.z >= 0.82) return ${cropsId}u;
  return (${groundCodes}u >> (k * 2u)) & 3u;
}`;

const CLOSE = withPalette(`${FRAME}
out highp uvec4 sampleData;
${TEXEL}
${SEEN}
${MAP_NOISE}
${landAt(true)}
${MATERIAL}
void main() {
${WORLD_POINT}
${ART_PIXEL}
  vec3 data;
  uint b = landAt(a.x, a.y, data);
  uint m = material(b,data);
  if (m == ${grassId}u) data.y = data.z;
  sampleData = uvec4(b | (m << 16),floatBitsToUint(data.xy),floatBitsToUint(lightAt(mid)));
  gl_FragDepth = ${firstDepth} + float(m) * ${depthStep};
}`);

const paint = { banks: banks(true), forest: FOREST, rock: ROCK, grass: SPRIG + MEADOW, crops: SPRIG + CROPS };
const surface = (name: Material) =>
  [
    plane(2 * (firstDepth + surfaces.indexOf(name) * depthStep) - 1),
    withPalette(`${GROUND}
${TEXEL}
${name === "rock" ? MAP_ART : MAP_PALETTE}
${name === "banks" ? paths(true) : ""}
${paint[name]}
uniform highp usampler2D samples;
void main() {
${WORLD_POINT}
${ART_PIXEL}
  uvec4 s = texelFetch(samples,ivec2(gl_FragCoord.xy),0);
  if ((s.x >> 16) != ${surfaces.indexOf(name)}u) return;
  vec3 c = ${name}(a.x,a.y,s.x & 65535u,uintBitsToFloat(s.yzz));
  colour = vec4(c * uintBitsToFloat(s.w), 1.0);
}`),
  ] as const;

const LIVE = withPalette(`${HEAD}
${MAP_ART}
${landAt(false)}
${MATERIAL}
${banks(false)}
${FOREST}
${ROCK}
${SPRIG}
${MEADOW}
${CROPS}
void main() {
${WORLD_HERE}
${ART_PIXEL}
  vec3 data;
  uint b = landAt(a.x,a.y,data);
  uint m = material(b,data);
  vec3 c;
  if (m == ${banksId}u) c = banks(a.x,a.y,b,data);
  else if (m == ${forestId}u) c = forest(a.x,a.y,b,data);
  else if (m == ${rockId}u) c = rock(a.x,a.y,b,data);
  else if (m == ${grassId}u) c = grass(a.x,a.y,b,data);
  else c = crops(a.x,a.y,b,data);
  colour = vec4(c * lightAt(mid), 1.0);
}`);
const TINTED = `${HEAD}
${MAP_NOISE}
void main() {
${WORLD_HERE}
  uint b = texelFetch(ground, texel(ivec2(floor(w))), 0).r;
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
export const KEPT_SIDE = TILE_SIDE;
/**
 * The country close in drawn from kept tiles (`CountryView`). Each pixel takes the pixel of the tile it lies in
 * (`index`: each tile in view, the layer of `kept` it is in). Made lit, so a frame only reads them. A program of its own, the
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
${HELD}
void main() {
${WORLD_HERE}
  ivec2 a = ivec2(floor(w * tileScale));
  int layer = texelFetch(index, (a >> ${Math.log2(KEPT_SIDE)}) - first, 0).r;
  if (layer < 0) discard;
  ivec2 at = a & ${KEPT_SIDE - 1};
  colour = vec4(texelFetch(kept, ivec3(at.x, ${KEPT_SIDE - 1} - at.y, layer), 0).rgb, 1.0);
}`;
/**
 * A quad for each finished tile. At 8 through 15 pixels a world tile, draw the same terrain as at 16
 * in a smaller square. At 16 and below 8 the tile is read one for one, including any map marks.
 */
const TILE_QUAD = `#version 300 es
precision highp float;
precision highp int;
in vec2 corner;
in ivec3 tile;
/** The frame's first pixel among the tiles' pixels, and its size. */
uniform ivec2 first;
uniform vec2 size;
uniform float side;
out vec3 uv;
void main() {
  vec2 p = (vec2(tile.xy) + corner) * side - vec2(first);
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
  uv = vec3(corner.x, 1.0 - corner.y, float(tile.z));
}`;
const TILE = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2DArray kept;
in vec3 uv;
out vec4 colour;
void main() {
  colour = vec4(texture(kept, uv).rgb, 1.0);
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
  uint b = seen(texelFetch(ground, texel(ivec2(floor(w))), 0).r);
  if (m.a < ${(MARK.road + MARK.bridge) / 2}) b = ${5 | (1 << 4)}u;
  else if (m.a < ${(1 + MARK.road) / 2}) b = 5u;
  if ((b & 15u) != 1u) c = mix(texelFetch(tints, ivec2(int(b), 0), 0).rgb * lightAt(w), c, detail);
  colour = vec4(mix(c, PAST, hazeAt(w)), 1.0);
}`;
const HAZE = `${HEAD}
void main() {
${WORLD_POINT}
  float a = hazeAt(w);
  if (a <= 0.0) discard;
  colour = vec4(PAST * a, a);
}`;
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

/** The country close in kept on the card: tiles in the layers of one texture, which tile each layer holds (the last drawn last), the layers free, and the view's tiles' layers as the card reads them. */
interface Kept {
  readonly tiles: WebGLTexture;
  readonly layers: number;
  readonly map: Book;
  readonly at: Map<number, number>;
  readonly free: number[];
  readonly index: WebGLTexture;
  readonly into: WebGLFramebuffer;
  /** A tile made below 16 pixels a tile, before it is faded into its layer (`FADE`). */
  readonly made: WebGLTexture;
  readonly first: WebGLFramebuffer;
  readonly samples: WebGLTexture;
  readonly classify: WebGLFramebuffer;
  /** How near what is drawn into a tile lies: its ways nearest, so the card shades no ground under them. */
  readonly depth: WebGLRenderbuffer;
}

/**
 * The kept tiles a frame `size` pixels across reads along one side, its middle at world point `c`, `scale`
 * pixels a tile, the tiles made `at` pixels a tile: a tile's pixel past each edge, inside tiles `lo` to `hi` (the
 * window the card holds).
 */
export const keptSpan = (c: number, size: number, scale: number, at = 16, lo = 0, hi = SIZE): [number, number] => [
  Math.floor(Math.max(lo * at, Math.floor((c - size / 2 / scale) * at) - 1) / KEPT_SIDE),
  Math.floor(Math.min(hi * at - 1, Math.floor((c + size / 2 / scale) * at) + 1) / KEPT_SIDE),
];

/** A kept tile's key by its place (tiles of `KEPT_SIDE` pixels, either side of the world's corner), and back. */
const keyOf = tileKey;
const placeOfKey = tileOfKey;

/**
 * Where a camera at `c` on a frame `size` pixels across is drawn from tiles made at its own scale `at`:
 * on the tiles' pixels, so that each frame pixel is one tile pixel; at most half a pixel from `c`.
 */
export const onTiles = (c: number, size: number, at: number): number => (Math.round(c * at - size / 2) + size / 2) / at;

/**
 * Where to paint the low-detail ground while the tiles fill. On the frame's own pixels, each missing run
 * in a row is an exact rectangle. Join matching runs down the frame so a fresh zoom needs at most two
 * draws (the end of the row in progress, then everything below). The ring may be entirely off screen.
 */
export function tileGaps(
  index: Int16Array,
  columns: number,
  x: number,
  y: number,
  w: number,
  h: number,
  side = KEPT_SIDE,
): Box[] {
  const gaps: Box[] = [];
  for (let i = 0; i < index.length; i++) {
    if (index[i] !== -1) continue;
    const col = i % columns;
    const row = Math.floor(i / columns);
    const left = Math.max(0, x + col * side);
    const top = Math.max(0, y + row * side);
    while ((i + 1) % columns !== 0 && index[i + 1] === -1) i++;
    const right = Math.min(w, x + ((i % columns) + 1) * side);
    const bottom = Math.min(h, y + (row + 1) * side);
    if (right <= left || bottom <= top) continue;
    const last = gaps.at(-1);
    if (last && last.x === left && last.w === right - left && last.y + last.h === top)
      gaps[gaps.length - 1] = { ...last, h: bottom - last.y };
    else gaps.push({ x: left, y: top, w: right - left, h: bottom - top });
  }
  return gaps;
}

/** The most tiles made in a frame, as fast a card allows (`TileRate`). */
const TILES_A_FRAME = 12;
/** A zoom usually needs just an edge. Four detailed tiles at once can back up a software renderer. */
const STREET_TILES_A_FRAME = 2;
const PLAN_TILES_A_FRAME = 4;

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

/**
 * Each tile's site on the card, for the map's marks: the texture, the window's north-west square, each slot's region (-1
 * none); and past the window each block's site (`wide`, a `WIDE_BLOCK` over `extent`, its place in the world's sites plus
 * 1), once a view has reached past it.
 */
export interface SiteTiles {
  readonly texture: WebGLTexture;
  readonly win: XY;
  readonly regions: readonly number[];
  readonly wide: WebGLTexture | null;
  readonly extent: Box;
}

/** The most tiles kept: 256 of them, 64 MB. */
const MOST_LAYERS = 256;
/** Widest possible span, including the pixel on either side used by keptSpan. */
const across = (size: number, scale: number) => Math.ceil((size * (16 / scale) + 2) / KEPT_SIDE) + 1;
const roomFor = (w: number, h: number): number => (across(w, 16) + 2) * (across(h, 16) + 2);
// Hold the visible map and the first street view together. Both borrow spare layers for panning.
const reserveFor = (w: number, h: number) => across(w, 8) * across(h, 8) + across(w, 16) * across(h, 16);

/** Reuse the walking view right down to the plan. If it would exceed the texture limit, make
 * the tiles at this step's own scale. Choose by screen size so panning never changes the scale. */
export function terrainScale(w: number, h: number, scale: number): number {
  if (scale >= 16) return 16;
  return Number.isInteger(scale * (KEPT_SIDE / 16)) && across(w, scale) * across(h, scale) <= MOST_LAYERS ? 16 : scale;
}
/** A tile's box in the world, a kept tile `tx`, `ty` made `at` pixels a tile. */
const keptBox = (tx: number, ty: number, at: number): Box => {
  const span = KEPT_SIDE / at;
  return { x: tx * span, y: ty * span, w: span, h: span };
};

/** Below 8 pixels a tile, `?country=gradual` makes a few tiles per frame even on a zoom step.
 * `?country=live` draws without kept tiles. Both are available for cards we cannot try here. */
const BELOW = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("country");

function mapTime(part: WorksPart, start: number): number {
  const now = performance.now();
  spent.window?.between(part, start, now);
  const parts = spent.frames?.at(-1)?.parts;
  if (parts) parts[part] = (parts[part] ?? 0) + now - start;
  return now;
}

/** Charge only each step's work to the frame it ran in. */
function* timed<T>(part: WorksPart, steps: Generator<void, T>): Generator<void, T> {
  for (;;) {
    const start = performance.now();
    const step = steps.next();
    mapTime(part, start);
    if (step.done) return step.value;
    yield;
  }
}

function quad(gl: WebGL2RenderingContext) {
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const at = INPUTS.indexOf("corner");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  return { vao, buffer };
}

export const MAP_SHADERS = {
  close: [QUAD, CLOSE],
  banks: surface("banks"),
  forest: surface("forest"),
  rock: surface("rock"),
  grass: surface("grass"),
  crops: surface("crops"),
  roads: roadShaders(LIGHT_AT),
  woods: woodShaders(LIGHT_AT),
  tinted: [QUAD, TINTED],
  far: [QUAD, FAR],
  kept: [QUAD, KEPT],
  tiles: [TILE_QUAD, TILE],
  fade: [QUAD, FADE],
  haze: [QUAD, HAZE],
  hedges: hedgeShaders(LIGHT_AT, `${ramps("GREEN", "DEEP", "BARK")}\n${HASH}`, WORLD_POINT),
  live: [QUAD, LIVE],
} as const;

const allPasses = (1 << surfaces.length) - 1;
const passes = Uint8Array.from({ length: 256 }, (_, byte) => {
  const b = (byte & 15) === 5 ? (ROAD_UNDER[byte >> 4] ?? byte) : byte;
  const k = b & 15;
  const pass = 1 << (groundPass[k] ?? grassId);
  if (groundOf(b).ground === "stone") return pass | (1 << rockId);
  if (groundOf(b).ground === "field") return pass | (1 << cropsId);
  return pass;
});

function surfacesIn(country: Country, box: Box): number {
  const cell = cellOf(box.x, box.y);
  const left = cell[0] * REGION;
  const top = cell[1] * REGION;
  const x0 = Math.floor(box.x) - 2;
  const x1 = Math.ceil(box.x + box.w) + 2;
  const y0 = Math.floor(box.y) - 2;
  const y1 = Math.ceil(box.y + box.h) + 2;
  if (x0 < left || y0 < top || x1 > left + REGION || y1 > top + REGION) return allPasses;
  const known = country.picturesOn(cell);
  const tiles = known?.pictures.ground ?? country.wildOn(cell)?.ground;
  if (!tiles) return allPasses;
  const size = known?.region.size ?? REGION;
  const [ox, oy] = known?.region.at ?? [left, top];
  let mask = 0;
  for (let y = y0; y < y1; y++) {
    const row = (y - oy) * size - ox;
    for (let x = x0; x < x1; x++) mask |= passes[tiles[row + x] ?? 0] ?? allPasses;
  }
  return mask;
}

const mapProgram = (gl: WebGL2RenderingContext, name: keyof typeof MAP_SHADERS) => {
  const [vs, fs] = MAP_SHADERS[name];
  return program(gl, vs, fs);
};
type Link = typeof mapProgram;

const warmed = new WeakMap<Painter, ReturnType<typeof sent>>();

export function linkTerrain(p: Painter, link: Link = mapProgram): void {
  if (!p.webgl || BELOW === "instant" || drawingFor(p.renderer).renderer !== "hardware") return;
  p.custom((gl) => {
    warmed.set(p, sent(gl, link(gl, "close")));
    p.restored(() => warmed.delete(p));
  });
}

/** Some drivers wait for a draw with the tile's colour, depth and blend state before
 * compiling the pipeline. Draw just one pixel off screen while the interface opens. */
export function warmTerrain(p: Painter): void {
  const link = warmed.get(p);
  // makeLooks still needs the fence if the country arrived before the link finished.
  if (!link || link.pending()) return;
  const { look } = link;
  const layer = p.layer();
  layer.begin(1, 1);
  p.custom((gl) => {
    if (gl.getProgramParameter(look, gl.LINK_STATUS) !== true) return;
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, 1, 1);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    const { vao, buffer } = quad(gl);
    gl.useProgram(look);
    const loc = uniforms(gl, look);
    const paint = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, paint);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
    const samples = sampleTexture(gl, 1);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, samples, 0);
    const land = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, land);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, 1, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.uniform1i(loc("ground"), 1);
    gl.uniform1f(loc("scale"), 1);
    gl.uniform2f(loc("size"), 1, 1);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.depthFunc(gl.LESS);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.DEPTH_TEST);
    gl.deleteRenderbuffer(depth);
    gl.deleteTexture(land);
    gl.deleteTexture(paint);
    gl.deleteTexture(samples);
    gl.deleteBuffer(buffer);
    gl.deleteVertexArray(vao);
    link.release();
    warmed.set(p, { look, ...queued(gl) });
  });
  layer.end();
  layer.release();
}

type Terrain = Record<"tinted" | "far" | "kept" | "tiles" | "fade" | "haze", WebGLProgram> & {
  live: WebGLProgram | null;
  surfaces: WebGLProgram[];
};

function terrain(gl: WebGL2RenderingContext, link: Link, drawLive = false): Terrain {
  return {
    surfaces: surfaces.map((name) => link(gl, name)),
    live: drawLive ? link(gl, "live") : null,
    tinted: link(gl, "tinted"),
    far: link(gl, "far"),
    kept: link(gl, "kept"),
    tiles: link(gl, "tiles"),
    fade: link(gl, "fade"),
    haze: link(gl, "haze"),
  };
}

/** Ground and sites have one byte per tile. The first region fills both textures in row order. */
function tileTexture(gl: WebGL2RenderingContext, unit: number): WebGLTexture {
  return texture(gl, unit, () => {
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, SIZE, SIZE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  });
}

const sampleUnit = 12;
function sampleTexture(gl: WebGL2RenderingContext, side: number): WebGLTexture {
  const samples = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + sampleUnit);
  gl.bindTexture(gl.TEXTURE_2D, samples);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, side, side);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.activeTexture(gl.TEXTURE0);
  return samples;
}

interface First {
  ground: WebGLTexture;
  sites: WebGLTexture;
}

/** Send each byte of a 16 MiB picture once. WebGL may copy the whole view, even for a small rectangle. */
function* sendFirst(p: Painter, pictures: Pictures, looks: Looks): Generator<void> {
  const rows = 512;
  p.custom((gl) => {
    looks.first = { ground: tileTexture(gl, 0), sites: tileTexture(gl, 8) };
  });
  yield;
  for (const [which, unit] of [
    ["ground", 0],
    ["sites", 8],
  ] as const) {
    for (let y = 0; y < SIZE; y += rows) {
      const t = looks.first?.[which];
      if (!t) return;
      p.custom((gl) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t);
        const part = pictures[which].subarray(y * SIZE, (y + rows) * SIZE);
        numbers(gl, () => gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, SIZE, rows, gl.RED_INTEGER, gl.UNSIGNED_BYTE, part));
      });
      yield;
    }
  }
}

export interface Looks {
  first?: First;
  store?: TileStore;
  terrain?: Terrain;
  close?: WebGLProgram;
  roads?: Roads;
  woods?: Woods;
}

/**
 * A first texture upload can wait for every program sent before it.
 * A frame alone can pass before the driver catches up. Poll completion without blocking,
 * falling through to the usual link checks if it fails or the card never signals it.
 * ?country=instant keeps the previous single batch available.
 */
export async function makeLooks(
  p: Painter,
  world: World,
  held: Scope,
  first?: Pictures,
  links?: MapLinks,
): Promise<Looks> {
  const looks: Looks = {};
  if (!p.webgl || BELOW === "instant") {
    return looks;
  }
  // A restored context needs fresh programs, even if it is the same WebGL object.
  const reset = p.restored(() => {
    delete looks.first;
    delete looks.store;
    delete looks.terrain;
    delete looks.close;
    delete looks.roads;
    delete looks.woods;
  });
  const link = links?.link ?? mapProgram;
  const frame = () => new Promise<void>((done) => held.frame(() => done()));
  const readyAfter = (gl: WebGL2RenderingContext, status: ReturnType<typeof queued>) =>
    new Promise<void>((done) => {
      const start = performance.now();
      const release = held.hold(() => {
        if (looks.close) status.release();
      });
      const check = (): void => {
        if (looks.close && !gl.isContextLost() && performance.now() - start < 3000 && status.pending()) {
          held.frame(check);
          return;
        }
        release();
        done();
      };
      held.frame(check);
    });
  const prepare = async () => {
    let ready: Promise<void> | undefined;
    const start = performance.now();
    p.custom((gl) => {
      const close = warmed.get(p) ?? sent(gl, link(gl, "close"));
      warmed.delete(p);
      looks.close = close.look;
      ready = readyAfter(gl, close);
    });
    mapTime("map programs", start);
    await ready;
    if (!looks.close || BELOW === "live") return;
    // Both status queries can wait on everything ahead of them, including up to
    // 64 MiB of tile storage. Let the card catch up first.
    let layers: Kept | null = null;
    const tiles = performance.now();
    p.custom((gl, { w, h }) => {
      looks.store = new TileStore(gl);
      layers = looks.store.reserve(Math.min(MOST_LAYERS, roomFor(w, h)), w, h);
      ready = readyAfter(gl, queued(gl));
    });
    mapTime("map layers", tiles);
    await ready;
    if (!looks.store) return;
    const check = performance.now();
    p.custom(() => {
      if (layers) looks.store?.check(layers);
    });
    mapTime("map status", check);
    await frame();
  };
  try {
    await prepare();
    if (!looks.close) return looks;
    const shape = await inSteps(timed("map roads", layRoads(world)), held);
    if (!looks.close) return looks;
    const roads = performance.now();
    p.custom((gl) => {
      looks.roads = new Roads(gl, link(gl, "roads"), shape);
    });
    mapTime("map roads", roads);
    await frame();
    if (!looks.roads) return looks;
    const trees = await inSteps(timed("map trees", paintWoods()), held);
    if (!looks.roads) return looks;
    const woods = performance.now();
    p.custom((gl) => {
      looks.woods = new Woods(gl, link(gl, "woods"), trees);
    });
    mapTime("map trees", woods);
    await frame();
    if (!looks.woods) return looks;
    // Keep shader work out of the first 16 MiB texture transfer.
    const began = performance.now();
    p.custom((gl) => {
      looks.terrain = terrain(gl, link, looks.store?.tiles === null);
    });
    mapTime("map programs", began);
    await frame();
    if (looks.terrain && first) {
      await inSteps(timed("map upload", sendFirst(p, first, looks)), held);
      await frame();
    }
    return looks;
  } finally {
    reset();
  }
}

/** What is painted into the kept tiles below 8 pixels a tile over the ground (the map's marks), and what it is painted for (`key`). */
export interface Bake {
  key(): string;
  draw(gl: WebGL2RenderingContext, cam: Camera, w: number, h: number): void;
}

/** The most squares sent to the card a frame once the country is open: a square is 8 MB of ground and sites. */
const SENT_A_FRAME = 1;
/** Tiles round a view the window keeps it within, so a square comes before the view reaches it. */
const WINDOW_MARGIN = 256;
/** Tiles across a square's edge a kept tile reads (its light, `lightAt`, and its shores): made again when it comes. */
const EDGE_READ = 16;

export class CountryView {
  readonly #gl: WebGL2RenderingContext;
  readonly #country: Country;
  /** The ground's looks, close in, drawing back and far out (`CLOSE`, `TINTED`, `FAR`). */
  readonly #close: WebGLProgram;
  readonly #surfaces: WebGLProgram[];
  #live: WebGLProgram | null = null;
  readonly #tinted: WebGLProgram;
  readonly #far: WebGLProgram;
  /** The country from kept tiles, and a tile made below 16 pixels a tile faded as its step fades. */
  readonly #kept: WebGLProgram;
  /** The country below 8 pixels a tile from kept tiles (`TILE`): a quad a tile, and the tiles it draws (`tile`). */
  readonly #keptTiles: WebGLProgram;
  readonly #tileQuads: WebGLVertexArrayObject;
  readonly #tileList: WebGLBuffer;
  #tilesListed = new Int32Array(0);
  readonly #fade: WebGLProgram;
  /** The haze over a tile made close in (`HAZE`). */
  readonly #haze: WebGLProgram;
  readonly #roads: Roads;
  readonly #woods: Woods;
  /** The hedgerows round the sites, under the ways, over the ground. */
  readonly #hedges: Hedges;
  /** The tiles kept; null until the country is first drawn close in, and for good where the card could not keep them. */
  readonly #store: TileStore;
  /** Whether the last draw had every tile in view made (`TILES_A_FRAME` a frame at most): a picture taken before it has is half filled. */
  complete = true;
  /** What is painted into the tiles kept below 8 pixels a tile over the ground; and whether the last draw came from them, the marks with it. */
  bake: Bake | null = null;
  baked = false;
  /** Scale of the map tiles, or zero when drawing the street. */
  #mapScale = 0;
  /** The key the last frame below 8 pixels a tile wanted, and what it was made of, kept so a still frame makes none. */
  #lastKey: string | null = null;
  #keyParts = { at: Number.NaN, px: Number.NaN, py: Number.NaN, wide: false, bake: "", key: "" };
  /** Where the last frame below 8 pixels a tile lay on its tiles. */
  readonly #below: Below = below({ x: 0, y: 0, scale: 1 }, 1, 1);
  readonly #quad: WebGLVertexArrayObject;
  /** Scale of the detailed terrain, including any held while the map is open. */
  #at = 16;
  /** Where the camera was at the last frame drawn from kept tiles: the way it goes says which tiles to make ahead. */
  #was: { x: number; y: number } | null = null;
  readonly #rate = new TileRate();
  readonly #links: ReturnType<typeof sent>;
  /** Whether the programs linked, null until asked. */
  #linked: boolean | null = null;
  /** Whether the kept tiles' program linked (`#tilesLinked`): drawn live without it. */
  #tilesOn = false;
  /**
   * The ground, its tints, its height, its far colours and its sites (unit 8), the haze (9) and the land past the
   * window (10), bound to their units at each draw: a painter sharing the card binds its own between.
   */
  readonly #textures: WebGLTexture[] = [];
  readonly #bound = new Map<WebGLProgram, number>();
  #frame = 0;
  /** The window's north-west square (`cells.ts`), each slot's square as sent (its key), and the slots sent, a bit each. */
  #window: XY;
  readonly #slots: (string | null)[] = [null, null, null, null];
  #filled = 0;
  /** The land past the window: its texture over the extent once made, and the squares sent into it. */
  #wide: { readonly made: Set<string>; sent: boolean } | null = null;
  /** Whether the haze has been sent, and what of the country had come at the last look (`Country.came`). */
  #hazed = false;
  #came = -1;
  /** A square of no sites, for the wild land's. */
  #none: Uint8Array | null = null;

  constructor(
    gl: WebGL2RenderingContext,
    country: Country,
    focus: { readonly x: number; readonly y: number },
    looks: Looks = {},
    link: Link = mapProgram,
  ) {
    // The country arrives between animation frames. Time only the synchronous setup
    // of its view so the opening report can separate it from the rest of the gap.
    let at = performance.now();
    const took = (part: WorksPart): void => {
      at = mapTime(part, at);
    };
    this.#gl = gl;
    this.#country = country;
    this.#store = looks.store ?? new TileStore(gl);
    const { world } = country;
    this.#close = looks.close ?? link(gl, "close");
    const ground = looks.terrain ?? terrain(gl, link);
    this.#surfaces = ground.surfaces;
    this.#live = ground.live;
    this.#tinted = ground.tinted;
    this.#far = ground.far;
    this.#kept = ground.kept;
    this.#keptTiles = ground.tiles;
    this.#fade = ground.fade;
    this.#haze = ground.haze;
    took("map programs");
    this.#roads = looks.roads ?? new Roads(gl, link(gl, "roads"), atOnce(layRoads(world)));
    took("map roads");
    this.#woods = looks.woods ?? new Woods(gl, link(gl, "woods"));
    this.#hedges = new Hedges(gl, link(gl, "hedges"), {
      ground: (tx, ty) => country.groundAt(tx, ty),
      site: (tx, ty) => country.siteAt(tx, ty) ?? 0,
    });
    took("map trees");
    this.#links = sent(gl, this.#keptTiles, this.#programs());
    const q = SIZE / HEIGHT_STEP;
    const nearest = (): void => {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    };
    const memory = storage(gl);
    memory.textures.map = 2 * SIZE * SIZE + 256 * 4 + q * q + mipBytes(q, q);
    memory.textures.haze = 1;
    memory.textures.wide = 4;
    memory.buffers.quads = 2 * 8 * Float32Array.BYTES_PER_ELEMENT;
    this.#textures[0] = looks.first?.ground ?? tileTexture(gl, 0);
    this.#textures[1] = texture(gl, 1, () => {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, TINTS);
      nearest();
    });
    // The window's squares repeat over the world, so its heights and colours are read across a square's edge as the
    // land runs: a texture that repeats.
    this.#textures[2] = texture(gl, 2, () => {
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, q, q);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    });
    this.#textures[3] = texture(gl, 3, () => {
      gl.texStorage2D(gl.TEXTURE_2D, Math.log2(q) + 1, gl.RGBA8, q, q);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    });
    this.#textures[8] = looks.first?.sites ?? tileTexture(gl, 8);
    // No haze and no land past the window until they come: none of either.
    this.#textures[9] = texture(gl, 9, () => {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
      nearest();
    });
    this.#textures[10] = texture(gl, 10, () => {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      nearest();
    });
    took("map textures");
    this.#window = windowFor(null, { x: focus.x, y: focus.y, w: 0, h: 0 }, 0);
    // At the world's origin the first region fills all four slots in texture order.
    // Send each picture once instead of handing WebGL the same array for every square.
    const cells = cellsIn(this.#windowBox());
    if (this.#window[0] === 0 && this.#window[1] === 0 && country.regionOn(this.#window)?.size === SIZE)
      this.#send(this.#window, cells, !!looks.first);
    else for (const c of cells) this.#send(c);
    this.#farMipmaps();
    took("map upload");
    this.#quad = quad(gl).vao;
    this.#tileQuads = quad(gl).vao;
    this.#tileList = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#tileList);
    const tile = INPUTS.indexOf("tile");
    gl.enableVertexAttribArray(tile);
    gl.vertexAttribIPointer(tile, 3, gl.INT, 0, 0);
    gl.vertexAttribDivisor(tile, 1);
    gl.bindVertexArray(null);
    took("map textures");
  }

  /** Each tile's site on the card (unit 8) and how to read it, for the map's marks (`country/marks.ts`). */
  get sites(): SiteTiles | undefined {
    const t = this.#textures[8];
    if (t === undefined) return undefined;
    const regions = this.#slots.map((key, slot) => {
      if (key === null || (this.#filled & (1 << slot)) === 0) return -1;
      const [cx = 0, cy = 0] = key.split(",").map(Number);
      return this.#country.regionOn([cx, cy])?.region ?? -1;
    });
    const wide = this.#wide === null ? null : (this.#textures[11] ?? null);
    return { texture: t, win: this.#window, regions, wide, extent: this.#country.extent };
  }

  /** The window's far colours' smaller sizes, made again once squares have been sent. */
  #farMipmaps(): void {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.#textures[3] ?? null);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** The window as a box of tiles. */
  #windowBox(): Box {
    return { x: this.#window[0] * REGION, y: this.#window[1] * REGION, w: 2 * REGION, h: 2 * REGION };
  }

  /**
   * Sends a square of the window to the card, if the page holds its bytes: a made region's (its part of the first, which
   * covers four), or a wild square's ground a tile. `whole` lists all four slots for a single upload
   * of the first region. Kept tiles made on it before go. False where it has none yet.
   */
  #send(c: XY, whole?: readonly XY[], sent = false): boolean {
    const gl = this.#gl;
    const country = this.#country;
    const made = country.picturesOn(c);
    const wild = made === null ? country.wildOn(c) : undefined;
    const part =
      made !== null
        ? {
            side: made.region.size,
            at: [c[0] * REGION - made.region.at[0], c[1] * REGION - made.region.at[1]] as const,
            ground: made.pictures.ground,
            sites: made.pictures.sites,
            height: made.pictures.height,
            far: made.pictures.far,
          }
        : wild
          ? {
              side: REGION,
              at: [0, 0] as const,
              ground: wild.ground,
              sites: (this.#none ??= new Uint8Array(REGION * REGION)),
              height: wild.height,
              far: wild.far,
            }
          : null;
    if (part === null) return false;
    const side = whole ? SIZE : REGION;
    const [sx, sy] = [(c[0] & 1) * REGION, (c[1] & 1) * REGION];
    const sub = (unit: number, format: number, type: number, bytes: Uint8Array, step: number): void => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.#textures[unit] ?? null);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, part.side / step);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, part.at[0] / step);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, part.at[1] / step);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, sx / step, sy / step, side / step, side / step, format, type, bytes);
    };
    numbers(gl, () => {
      if (!sent) {
        sub(0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, part.ground, 1);
        sub(8, gl.RED_INTEGER, gl.UNSIGNED_BYTE, part.sites, 1);
      }
      sub(2, gl.RED, gl.UNSIGNED_BYTE, part.height, HEIGHT_STEP);
      sub(3, gl.RGBA, gl.UNSIGNED_BYTE, part.far, FAR_BLOCK);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    });
    for (const cell of whole ?? [c]) {
      const slot = slotOf(cell);
      this.#slots[slot] = cellKey(cell);
      this.#filled |= 1 << slot;
    }
    // And those beside it, whose light and shores read across its edge.
    const e = EDGE_READ;
    this.#drop({ x: c[0] * REGION - e, y: c[1] * REGION - e, w: side + 2 * e, h: side + 2 * e });
    // Far out the far colours' smaller sizes are made again from it (`#farMipmaps`), read far from its edge: all go.
    if (this.#mapScale < 1 && this.#store.tiles) this.#store.tiles.map.key = null;
    return true;
  }

  /**
   * What the view at `cam` needs: the window kept round it (moved a square at a time, the squares left behind let go),
   * the country asked for what is in view, and what has come sent to the card, a square a frame at most.
   */
  #follow(cam: Camera, w: number, h: number): void {
    const view: Box = {
      x: cam.x - w / 2 / cam.scale,
      y: cam.y - h / 2 / cam.scale,
      w: w / cam.scale,
      h: h / cam.scale,
    };
    const win = windowFor(this.#window, view, WINDOW_MARGIN);
    if (win[0] !== this.#window[0] || win[1] !== this.#window[1]) {
      this.#window = win;
      for (const [slot, key] of this.#slots.entries()) {
        const [cx = 0, cy = 0] = (key ?? "").split(",").map(Number);
        if (key === null || inWindow(win, [cx, cy])) continue;
        [this.#slots[slot], this.#filled] = [null, this.#filled & ~(1 << slot)];
        // Its land is drawn back from the land past the window from now: the tiles kept on it, and beside it, go.
        const e = EDGE_READ;
        this.#drop({ x: cx * REGION - e, y: cy * REGION - e, w: REGION + 2 * e, h: REGION + 2 * e });
      }
    }
    const country = this.#country;
    // Whole pictures for the window's squares while the view is within it; further out, each square drawn back alone.
    const close = windowHolds(this.#window, view);
    country.want(view, (c) => close && inWindow(this.#window, c));
    // The window's squares in or near the view not yet sent: four at most to look at.
    const near = {
      x: view.x - WINDOW_MARGIN,
      y: view.y - WINDOW_MARGIN,
      w: view.w + 2 * WINDOW_MARGIN,
      h: view.h + 2 * WINDOW_MARGIN,
    };
    let sent = 0;
    for (const c of cellsIn(near, this.#windowBox()))
      if (sent < SENT_A_FRAME && this.#slots[slotOf(c)] !== cellKey(c) && this.#send(c)) sent++;
    if (sent > 0) this.#farMipmaps();
    if (country.came === this.#came) return;
    this.#came = country.came;
    this.#sendHaze();
    if (this.#wide !== null) this.#sendWide();
  }

  /** The haze, once it has come: kept tiles made before it under haze are made again. */
  #sendHaze(): void {
    const z = this.#country.haze;
    if (this.#hazed || z === null) return;
    const gl = this.#gl;
    this.#hazed = true;
    gl.activeTexture(gl.TEXTURE9);
    gl.bindTexture(gl.TEXTURE_2D, this.#textures[9] ?? null);
    storage(gl).textures.haze = z.cw * z.ch;
    numbers(gl, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, z.cw, z.ch, 0, gl.RED, gl.UNSIGNED_BYTE, z.bytes));
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.activeTexture(gl.TEXTURE0);
    this.#invalidate((box) => this.#country.hazeIn(box) > 0);
  }

  /** The land past the window drawn back: its texture made over the extent the first time a view reaches past it. */
  #wideOn(): void {
    if (this.#wide !== null) return;
    const gl = this.#gl;
    const { extent } = this.#country;
    this.#wide = { made: new Set(), sent: false };
    gl.activeTexture(gl.TEXTURE10);
    gl.bindTexture(gl.TEXTURE_2D, this.#textures[10] ?? null);
    gl.deleteTexture(this.#textures[10] ?? null);
    this.#textures[10] = texture(gl, 10, () => {
      const [qw, qh] = [extent.w / WIDE_BLOCK, extent.h / WIDE_BLOCK];
      storage(gl).textures.wide = mipBytes(qw, qh) + 2 * qw * qh;
      gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(qw, qh))) + 1, gl.RGBA8, qw, qh);
      numbers(gl, () =>
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, qw, qh, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(qw * qh * 4)),
      );
      for (const [k, v] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ] as const)
        gl.texParameteri(gl.TEXTURE_2D, k, v);
    });
    // Each block's site past the window, for the map's marks there: none till a region's come.
    this.#textures[11] = texture(gl, 11, () => {
      const [qw, qh] = [extent.w / WIDE_BLOCK, extent.h / WIDE_BLOCK];
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16UI, qw, qh);
      numbers(gl, () =>
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, qw, qh, gl.RED_INTEGER, gl.UNSIGNED_SHORT, new Uint16Array(qw * qh)),
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    });
    gl.activeTexture(gl.TEXTURE0);
    this.#came = -1;
  }

  /** Each made region's and wild square's colours past the window, as they come. */
  #sendWide(): void {
    const wide = this.#wide;
    if (wide === null) return;
    const gl = this.#gl;
    const { extent } = this.#country;
    let sent = false;
    for (const c of cellsIn(extent)) {
      const key = cellKey(c);
      if (wide.made.has(key)) continue;
      const got = this.#country.farOn(c);
      if (got === null) continue;
      const part = { side: got.size, at: got.at, colours: got.far.wide };
      // A region over more than one square is sent whole once.
      for (const k of cellsIn({ x: part.at[0], y: part.at[1], w: part.side, h: part.side })) wide.made.add(cellKey(k));
      const n = part.side / WIDE_BLOCK;
      const [bx, by] = [(part.at[0] - extent.x) / WIDE_BLOCK, (part.at[1] - extent.y) / WIDE_BLOCK];
      gl.activeTexture(gl.TEXTURE10);
      gl.bindTexture(gl.TEXTURE_2D, this.#textures[10] ?? null);
      numbers(gl, () => gl.texSubImage2D(gl.TEXTURE_2D, 0, bx, by, n, n, gl.RGBA, gl.UNSIGNED_BYTE, part.colours));
      // Its sites a block, by their place in the world's sites.
      const blocks = got.far.blocks;
      if (blocks !== null) {
        const placed = new Uint16Array(blocks);
        if (got.sitesFrom !== 0)
          for (let i = 0; i < placed.length; i++) {
            const site = placed[i];
            if (site) placed[i] = site + got.sitesFrom;
          }
        gl.activeTexture(gl.TEXTURE11);
        gl.bindTexture(gl.TEXTURE_2D, this.#textures[11] ?? null);
        numbers(gl, () => gl.texSubImage2D(gl.TEXTURE_2D, 0, bx, by, n, n, gl.RED_INTEGER, gl.UNSIGNED_SHORT, placed));
      }
      sent = true;
    }
    if (sent) {
      gl.activeTexture(gl.TEXTURE10);
      gl.bindTexture(gl.TEXTURE_2D, this.#textures[10] ?? null);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.activeTexture(gl.TEXTURE0);
      // Its smaller sizes made again, read wherever the view is past the window: the tiles kept below 8 go.
      if (this.#store.tiles) this.#store.tiles.map.key = null;
    }
  }

  /**
   * Whether the country can be drawn without waiting on the card: not while it is still compiling its
   * programs (where it can say so). Once they are made, whether they could be; the page draws the yard
   * alone until then. A review page that does not ask is waited on at its first draw.
   */
  ready(): boolean {
    const gl = this.#gl;
    if (this.#linked !== null) return this.#linked;
    if (this.#links.pending(3000)) return false;
    const failed = this.#programs().find((p) => gl.getProgramParameter(p, gl.LINK_STATUS) !== true);
    this.#linked = failed === undefined;
    if (failed) report("error", `Works country: the card could not make it: ${gl.getProgramInfoLog(failed) ?? ""}`);
    this.#tilesLinked();
    return this.#linked;
  }

  /** The ground, for a camera on a view `w` by `h` device pixels. */
  draw(cam: Camera, w: number, h: number): void {
    const gl = this.#gl;
    if (this.#linked === null) {
      this.#linked = this.#programs().every((p) => gl.getProgramParameter(p, gl.LINK_STATUS) === true);
      this.#tilesLinked();
    }
    if (!this.#linked) return;
    lap("map draw");
    this.#follow(cam, w, h);
    gl.viewport(0, 0, w, h);
    const holds = this.#holds(cam, w, h);
    this.#frame++;
    const set = (p: WebGLProgram, c: Camera = cam, cw = w, ch = h): void => {
      gl.useProgram(p);
      const loc = uniforms(gl, p);
      // A kept view usually reads just one program. Sampler units stay with a program for its life.
      const last = this.#bound.get(p);
      if (last === undefined) {
        ["ground", "tints", "height", "far"].forEach((name, unit) => gl.uniform1i(loc(name), unit));
        gl.uniform1i(loc("haze"), 9);
        gl.uniform1i(loc("wide"), 10);
        const surface = this.#surfaces.includes(p);
        if (surface) gl.uniform1i(loc("samples"), sampleUnit);
        if (surface || p === this.#live) gl.uniform3fv(loc("C"), palette);
      }
      if (last !== this.#frame) {
        this.#bound.set(p, this.#frame);
        const { extent } = this.#country;
        gl.uniform2i(loc("win"), this.#window[0], this.#window[1]);
        gl.uniform1i(loc("filled"), p === this.#far && !holds ? 0 : this.#filled);
        gl.uniform4f(loc("extent"), extent.x, extent.y, extent.w, extent.h);
      }
      gl.uniform2f(loc("centre"), c.x, c.y);
      gl.uniform1f(loc("scale"), c.scale);
      gl.uniform2f(loc("size"), cw, ch);
    };
    this.#textures.forEach((t, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(this.#quad);
    // Past the squares the card holds, the land drawn back over the extent: made the first time a view reaches there.
    // Far out with any of the view past them, the whole view drawn from it, so no square's edge shows between the two.
    if (!holds) this.#wideOn();
    lap("map textures");
    // Drawn from tiles kept, the map's marks painted in below 8 pixels a tile (made as it is drawn till they are);
    // live where they cannot be: close in, each tile its colour drawing back, and far out the map's.
    this.complete = true;
    this.baked = false;
    const kept = cam.scale < 8 ? this.#keptBelow(cam, w, h, set, holds) : this.#fromKept(cam, w, h, set, holds);
    if (spent.window && kept) spent.window.kept = true;
    if (!kept) {
      const [hw, hh] = [w / 2 / cam.scale, h / 2 / cam.scale];
      const look = cam.scale < 1 ? this.#far : cam.scale < 8 ? this.#tinted : (this.#live ??= mapProgram(gl, "live"));
      set(look);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (look === this.#live) {
        this.#hedges.draw(cam, w, h);
        gl.bindVertexArray(this.#quad);
        this.#woods.draw(cam, w, h);
        if (this.#country.hazeIn({ x: cam.x - hw, y: cam.y - hh, w: 2 * hw, h: 2 * hh }) > 0) {
          gl.bindVertexArray(this.#quad);
          this.#hazeOver(set, cam, w, h);
        }
      }
    }
    gl.bindVertexArray(null);
  }

  /** Whether every square of a view is one the card holds. */
  #holds(cam: Camera, w: number, h: number): boolean {
    const view = { x: cam.x - w / 2 / cam.scale, y: cam.y - h / 2 / cam.scale, w: w / cam.scale, h: h / cam.scale };
    return windowHolds(this.#window, view) && cellsIn(view).every((c) => (this.#filled & (1 << slotOf(c))) !== 0);
  }

  /** The haze laid over what is drawn, seen by `c` on a frame `w` by `h` (`HAZE`). */
  #hazeOver(set: (p: WebGLProgram, c?: Camera, w?: number, h?: number) => void, c: Camera, w: number, h: number): void {
    const gl = this.#gl;
    set(this.#haze, c, w, h);
    laidOver(gl, () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4));
    gl.disable(gl.BLEND);
  }

  /**
   * The country in view drawn from tiles kept, each tile made by the ground's shader and the woods' trees,
   * lit, the first time it is in view, into the layer of the tile longest out of view when none is free;
   * and where the view needs none made, a tile just past its edge the way the camera is going (`#next`),
   * so a drag finds the next tiles made. Only tiles on squares the card holds are made. False where
   * they cannot be kept, to be made as they are drawn.
   */
  #fromKept(
    cam: Camera,
    w: number,
    h: number,
    set: (p: WebGLProgram, c?: Camera, w?: number, h?: number) => void,
    holds: boolean,
  ): boolean {
    const gl = this.#gl;
    const at = terrainScale(w, h, cam.scale);
    // Below 16 pixels a tile, drawn on the tiles' pixels (at most half a pixel from the camera, unseen at 8).
    const on = cam.scale < 16 ? { ...cam, x: onTiles(cam.x, w, cam.scale), y: onTiles(cam.y, h, cam.scale) } : cam;
    const box = this.#windowBox();
    const [tx0, tx1] = keptSpan(on.x, w, on.scale, at, box.x, box.x + box.w);
    const [ty0, ty1] = keptSpan(on.y, h, on.scale, at, box.y, box.y + box.h);
    const [gw, gh] = [Math.max(1, tx1 - tx0 + 1), Math.max(1, ty1 - ty0 + 1)];
    // Reserve room once. Resizing the texture to keep a ring while zooming would discard the whole view.
    const ring = (gw + 2) * (gh + 2);
    const room = roomFor(w, h);
    const k = this.#store.keep(Math.max(gw * gh, Math.min(room, MOST_LAYERS)), w, h);
    if (!k) return false;
    if (this.#mapScale) {
      anew(k.map, null);
      this.#mapScale = 0;
    }
    if (this.#at !== at) {
      leaveRoom(k.at, k.free, 0);
      this.#at = at;
    }
    const ahead = k.layers >= ring;
    const view = { tx0, tx1, ty0, ty1 };
    const index = new Int16Array(gw * gh).fill(-1);
    // Tiles while the frame's share lasts, as many as the card keeps up with (`TileRate`), one at least.
    const now = performance.now();
    const until = this.#rate.until(now);
    const most = this.#rate.allow(now, cam.scale < 16 ? STREET_TILES_A_FRAME : TILES_A_FRAME, cam.scale);
    let made = 0;
    const spent = (): boolean => made >= most || (made > 0 && performance.now() > until);
    const was = drawingInto(gl);
    const make = (tx: number, ty: number): number => {
      const layer = k.free.pop() ?? takeOutside(k.at, view, ahead ? 1 : 0);
      if (layer === undefined) throw new Error("Missing terrain layer");
      this.#rate.made();
      if (made++ === 0) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, k.into);
        gl.viewport(0, 0, KEPT_SIDE, KEPT_SIDE);
      }
      this.#groundLayer(k, layer, tx, ty, at, set);
      return layer;
    };
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) {
        if (!this.#heldAt(tx, ty, at)) continue;
        const key = keyOf(tx, ty);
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
      const next = this.#next(k, cam, at, view);
      if (next === null) break;
      k.at.set(keyOf(next.tx, next.ty), make(next.tx, next.ty));
    }
    if (made > 0) {
      lap("map tiles");
      gl.bindFramebuffer(gl.FRAMEBUFFER, was);
      gl.viewport(0, 0, w, h);
    }
    this.complete = !index.includes(-1);
    this.#wasAt(cam);
    // Up to 16 pixels a tile, the frame on the tiles' pixels: a quad a tile where the card holds all in view (past it,
    // the land drawn back for each pixel, `KEPT`).
    if (cam.scale <= 16 && holds && this.#tilesOn) {
      const side = (KEPT_SIDE * cam.scale) / at;
      const fx = Math.round(cam.x * cam.scale - w / 2);
      const fy = Math.round(cam.y * cam.scale - h / 2);
      if (!this.complete) {
        // WORLD_POINT uses the frame's size and gl_FragCoord, so a smaller viewport only clips the work.
        set(this.#tinted);
        for (const r of tileGaps(index, gw, tx0 * side - fx, ty0 * side - fy, w, h, side)) {
          gl.viewport(r.x, h - r.y - r.h, r.w, r.h);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        gl.viewport(0, 0, w, h);
      }
      this.#drawTiles(k.tiles, fx, fy, tx0, ty0, gw, index, w, h, side);
      return true;
    }
    if (!this.complete) {
      set(this.#tinted);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, k.index);
    storage(gl).textures.index = 2 * gw * gh;
    numbers(gl, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16I, gw, gh, 0, gl.RED_INTEGER, gl.SHORT, index));
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, k.tiles);
    gl.activeTexture(gl.TEXTURE0);
    const p = this.#kept;
    set(p, on);
    const loc = uniforms(gl, p);
    gl.uniform1i(loc("kept"), 4);
    gl.uniform1i(loc("index"), 5);
    gl.uniform1f(loc("tileScale"), at);
    gl.uniform2i(loc("first"), tx0, ty0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  /** While the map is still, make one missing tile of the first street view, nearest the camera first. */
  #streetAhead(
    k: Kept,
    cam: Camera,
    w: number,
    h: number,
    map: Span,
    set: (p: WebGLProgram, c?: Camera, w?: number, h?: number) => void,
  ): void {
    const box = this.#windowBox();
    const [tx0, tx1] = keptSpan(onTiles(cam.x, w, 8), w, 8, 16, box.x, box.x + box.w);
    const [ty0, ty1] = keptSpan(onTiles(cam.y, h, 8), h, 8, 16, box.y, box.y + box.h);
    const view = { tx0, tx1, ty0, ty1 };
    let best = Infinity,
      x = 0,
      y = 0;
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) {
        if (k.at.has(keyOf(tx, ty)) || !this.#heldAt(tx, ty, 16)) continue;
        const d = (tx + 0.5 - (cam.x * 16) / KEPT_SIDE) ** 2 + (ty + 0.5 - (cam.y * 16) / KEPT_SIDE) ** 2;
        if (d < best) {
          best = d;
          x = tx;
          y = ty;
        }
      }
    if (!Number.isFinite(best)) return;
    const layer = k.free.pop() ?? takeOutside(k.at, view) ?? takeOutside(k.map.at, map);
    if (layer === undefined) return;
    const gl = this.#gl;
    const was = drawingInto(gl);
    gl.bindFramebuffer(gl.FRAMEBUFFER, k.into);
    gl.viewport(0, 0, KEPT_SIDE, KEPT_SIDE);
    this.#groundLayer(k, layer, x, y, 16, set);
    k.at.set(keyOf(x, y), layer);
    gl.bindFramebuffer(gl.FRAMEBUFFER, was);
    gl.viewport(0, 0, w, h);
    lap("map tiles");
  }

  /** Paint a street tile the same way whether it is on screen now or ready for the next zoom. */
  #groundLayer(
    k: Kept,
    layer: number,
    tx: number,
    ty: number,
    at: number,
    set: (p: WebGLProgram, c?: Camera, w?: number, h?: number) => void,
  ): void {
    const gl = this.#gl;
    const detail = detailAt(at);
    const c = { x: ((tx + 0.5) * KEPT_SIDE) / at, y: ((ty + 0.5) * KEPT_SIDE) / at, scale: at };
    // Drawing back, made first on its own, then faded into its layer.
    if (detail < 1) gl.bindFramebuffer(gl.FRAMEBUFFER, k.first);
    else gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, k.tiles, 0, layer);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.depthFunc(gl.ALWAYS);
    gl.disable(gl.BLEND);
    this.#roads.draw(c, KEPT_SIDE, KEPT_SIDE);
    gl.depthFunc(gl.LESS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, k.classify);
    const tile = keptBox(tx, ty, at);
    const mask = surfacesIn(this.#country, tile);
    set(this.#close, c, KEPT_SIDE, KEPT_SIDE);
    gl.uniform1i(uniforms(gl, this.#close)("dry"), Number(!(mask & (1 << banksId))));
    gl.bindVertexArray(this.#quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, detail < 1 ? k.first : k.into);
    gl.activeTexture(gl.TEXTURE0 + sampleUnit);
    gl.bindTexture(gl.TEXTURE_2D, k.samples);
    gl.activeTexture(gl.TEXTURE0);
    gl.depthMask(false);
    gl.depthFunc(gl.EQUAL);
    for (const [i, program] of this.#surfaces.entries()) {
      if (!(mask & (1 << i))) continue;
      set(program, c, KEPT_SIDE, KEPT_SIDE);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.depthFunc(gl.LESS);
    // The hedgerows on the ground, where no way lies.
    this.#hedges.draw(c, KEPT_SIDE, KEPT_SIDE);
    gl.bindVertexArray(this.#quad);
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);
    this.#woods.draw(c, KEPT_SIDE, KEPT_SIDE);
    gl.bindVertexArray(this.#quad);
    if (detail < 1) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, k.into);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, k.tiles, 0, layer);
      this.#faded(k, c, detail, set);
    } else if (this.#country.hazeIn(tile) > 0) this.#hazeOver(set, c, KEPT_SIDE, KEPT_SIDE);
  }

  /**
   * Below 8 pixels a tile, the country from tiles kept (`kept-below.ts`): made at the rung's scale and the camera's own
   * fraction of a pixel, by the rung's look (`TINTED`, or `FAR` below a pixel a tile, from the land past the window where
   * the view is not all within it), the map's marks painted in (`bake`). Drawn from them (the marks with them) only once
   * every tile in view is made: till then false, and the country is drawn live, as are the marks.
   */
  #keptBelow(
    cam: Camera,
    w: number,
    h: number,
    set: (p: WebGLProgram, c?: Camera, w?: number, h?: number) => void,
    holds: boolean,
  ): boolean {
    if (BELOW === "live" || !this.#tilesOn) return false;
    const gl = this.#gl;
    const v = below(cam, w, h, this.#below);
    const { tx0, tx1, ty0, ty1 } = v.span;
    const gw = tx1 - tx0 + 1;
    const gh = ty1 - ty0 + 1;
    const k = this.#store.keep((gw + 2) * (gh + 2), w, h);
    if (!k) return false;
    const wide = v.at < 1 && !holds;
    const now = performance.now();
    const until = this.#rate.until(now);
    const most = this.#rate.allow(now, PLAN_TILES_A_FRAME, cam.scale);
    const key = this.#keyOf(v, wide);
    // A zoom step changes scale once. The page eases the picture with CSS at that scale. Make the visible
    // tiles in place of the first live draw, or every frame pays for the whole map again until the last
    // tile is ready. A camera moving by parts of a pixel still waits for its key to settle.
    const still = key === k.map.key || key === this.#lastKey;
    this.#lastKey = key;
    const step = this.#mapScale !== v.at && BELOW !== "gradual";
    if (!still && !step) return false;
    // The map gets its whole view first. Give it the ring as well during a drag.
    const moved = cam.x !== this.#was?.x || cam.y !== this.#was?.y;
    const need = moved && !step ? (gw + 2) * (gh + 2) : gw * gh;
    leaveRoom(k.at, k.free, k.layers - need);
    this.#mapScale = v.at;
    const { index, make } = plan(k.map, key, v.span, step ? gw * gh : most);
    const look = v.at < 1 ? this.#far : this.#tinted;
    let was: WebGLFramebuffer | null = null;
    let made = 0;
    for (let n = 0; n < make.length; n++) {
      const t = make[n];
      if (t === undefined) continue;
      if (!step && made > 0 && performance.now() > until) {
        // Out of the frame's time: given back, made in a later frame.
        k.map.at.delete(keyOf(t.tx, t.ty));
        k.free.push(t.layer);
        if (t.tx >= tx0 && t.tx <= tx1 && t.ty >= ty0 && t.ty <= ty1) index[(t.ty - ty0) * gw + t.tx - tx0] = -1;
        continue;
      }
      this.#rate.made();
      if (made++ === 0) {
        was = drawingInto(gl);
        gl.bindFramebuffer(gl.FRAMEBUFFER, k.into);
        gl.viewport(0, 0, KEPT_SIDE, KEPT_SIDE);
      }
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, k.tiles, 0, t.layer);
      const c = tileCamera(t.tx, t.ty, v);
      set(look, c, KEPT_SIDE, KEPT_SIDE);
      gl.bindVertexArray(this.#quad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (this.bake !== null) {
        // Over the ground as the painter lays them over the frame: premultiplied.
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        this.bake.draw(gl, c, KEPT_SIDE, KEPT_SIDE);
      }
    }
    if (made > 0) {
      lap("map tiles");
      gl.bindFramebuffer(gl.FRAMEBUFFER, was);
      gl.viewport(0, 0, w, h);
      gl.bindVertexArray(this.#quad);
    }
    this.#wasAt(cam);
    if (index.includes(-1)) return false;
    if (!made && !moved && cam.scale >= 1 && this.#at === 16 && terrainScale(w, h, 8) === 16)
      this.#streetAhead(k, cam, w, h, v.span, set);
    this.#drawTiles(k.tiles, v.first[0], v.first[1], tx0, ty0, gw, index, w, h);
    this.baked = true;
    return true;
  }

  /** What the tiles below 8 pixels a tile are made for: the rung, the camera's fraction of a pixel, the land past the window or not, what is painted in. Made again only when one changes. */
  #keyOf(v: Below, wide: boolean): string {
    const bake = this.bake?.key() ?? "";
    const p = this.#keyParts;
    if (p.at !== v.at || p.px !== v.phase[0] || p.py !== v.phase[1] || p.wide !== wide || p.bake !== bake) {
      [p.at, p.px, p.py, p.wide, p.bake] = [v.at, v.phase[0], v.phase[1], wide, bake];
      p.key = `${v.at} ${v.phase[0]} ${v.phase[1]} ${wide} ${bake}`;
    }
    return p.key;
  }

  /** Where the camera was at the last frame drawn from kept tiles (`#next`), kept in place. */
  #wasAt(cam: Camera): void {
    if (this.#was === null) this.#was = { x: cam.x, y: cam.y };
    else {
      this.#was.x = cam.x;
      this.#was.y = cam.y;
    }
  }

  /**
   * Tiles on whole screen pixels (`fx`, `fy`: the first pixel of the view, `side`: a tile's width in screen pixels)
   * drawn a quad a tile (`TILE`), those of `index` made (its layer, -1 for none, rows of `gw` from `tx0`, `ty0`). The
   * list of them is sent to the card again only when the tiles in view or their layers change, and made only then.
   */
  #drawTiles(
    tiles: WebGLTexture,
    fx: number,
    fy: number,
    tx0: number,
    ty0: number,
    gw: number,
    index: Int16Array,
    w: number,
    h: number,
    side = KEPT_SIDE,
  ): void {
    const gl = this.#gl;
    const listed = this.#tilesListed;
    let n = 0;
    let same = true;
    for (let i = 0; i < index.length; i++) {
      const layer = index[i] ?? -1;
      if (layer < 0) continue;
      const at = 3 * n++;
      same &&= listed[at] === tx0 + (i % gw) && listed[at + 1] === ty0 + Math.floor(i / gw) && listed[at + 2] === layer;
    }
    if (!same || listed.length !== 3 * n) {
      const list = new Int32Array(3 * n);
      let at = 0;
      for (let i = 0; i < index.length; i++) {
        const layer = index[i] ?? -1;
        if (layer < 0) continue;
        list[at++] = tx0 + (i % gw);
        list[at++] = ty0 + Math.floor(i / gw);
        list[at++] = layer;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.#tileList);
      storage(gl).buffers.list = list.byteLength;
      gl.bufferData(gl.ARRAY_BUFFER, list, gl.DYNAMIC_DRAW);
      this.#tilesListed = list;
    }
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tiles);
    gl.activeTexture(gl.TEXTURE0);
    const p = this.#keptTiles;
    gl.useProgram(p);
    const loc = uniforms(gl, p);
    gl.uniform1i(loc("kept"), 4);
    gl.uniform2i(loc("first"), fx, fy);
    gl.uniform1f(loc("side"), side);
    gl.uniform2f(loc("size"), w, h);
    gl.bindVertexArray(this.#tileQuads);
    // Every pixel opaque, each drawn once: nothing under it read (the painter blends again after).
    gl.disable(gl.BLEND);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }

  /** The map's marks changed on `boxes` of the world: the tiles kept below 8 pixels a tile on them, with a mark's edge round them, are let go. */
  letMarksGo(boxes: readonly Box[]): void {
    const k = this.#store.tiles;
    if (k === null || !this.#mapScale || boxes.length === 0) return;
    letGo(k.map, boxes, this.#mapScale, 4 / this.#mapScale + 1);
  }

  /** Whether a kept tile (`tx`, `ty`, made `at` pixels a tile) lies on a square the card holds. */
  #heldAt(tx: number, ty: number, at: number): boolean {
    const b = keptBox(tx, ty, at);
    const c = cellOf(b.x, b.y);
    return inWindow(this.#window, c) && (this.#filled & (1 << slotOf(c))) !== 0;
  }

  /** Lets go of the kept tiles on a box of the world (a square sent again), to be made again from what it holds now. */
  #drop(box: Box): void {
    this.#invalidate((t) => t.x < box.x + box.w && t.y < box.y + box.h && t.x + t.w > box.x && t.y + t.h > box.y);
  }

  /** A change to the ground or haze affects both views, at their own scales. */
  #invalidate(changed: (tile: Box) => boolean): void {
    const k = this.#store.tiles;
    if (k === null) return;
    for (const [tiles, at] of [
      [k.at, this.#at],
      [k.map.at, this.#mapScale],
    ] as const)
      for (const [key, layer] of tiles) {
        if (!changed(keptBox(...placeOfKey(key), at))) continue;
        tiles.delete(key);
        k.free.push(layer);
      }
  }

  /** The tile being made, seen by `c`, from what was made of it (`made`) faded as its step fades (`FADE`). */
  #faded(k: Kept, c: Camera, detail: number, set: (p: WebGLProgram, c?: Camera, w?: number, h?: number) => void): void {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, k.made);
    gl.activeTexture(gl.TEXTURE0);
    set(this.#fade, c, KEPT_SIDE, KEPT_SIDE);
    const loc = uniforms(gl, this.#fade);
    gl.uniform1i(loc("made"), 7);
    gl.uniform1f(loc("detail"), detail);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /**
   * Whether the kept tiles' own program (`TILE`) linked: where it did not, the country is drawn as it was before the
   * tiles were kept (live below 8 pixels a tile, the indexed pass from 8 up), and the page is told once.
   */
  #tilesLinked(): void {
    const gl = this.#gl;
    this.#links.release();
    this.#tilesOn = gl.getProgramParameter(this.#keptTiles, gl.LINK_STATUS) === true;
    if (!this.#tilesOn)
      report("error", `Works country: kept tiles off, drawn live: ${gl.getProgramInfoLog(this.#keptTiles) ?? ""}`);
  }

  #programs(): WebGLProgram[] {
    return [
      this.#close,
      ...this.#surfaces,
      ...(this.#live ? [this.#live] : []),
      this.#tinted,
      this.#far,
      this.#kept,
      this.#fade,
      this.#haze,
      this.#roads.program,
      this.#woods.program,
      this.#hedges.program,
    ];
  }

  /**
   * The next tile to make ahead of a view (`view`) the camera is moving over: of the column and the row just
   * past the view's edges the way it went since the last frame (the way it goes most first), one not made yet,
   * nearest the middle. Between the walking view and the plan, use a still frame to get ahead of
   * the next zoom out on all four sides. The caller has already checked that the ring fits.
   */
  #next(k: Kept, cam: Camera, at: number, view: Span): { tx: number; ty: number } | null {
    const [dx, dy] = [cam.x - (this.#was?.x ?? cam.x), cam.y - (this.#was?.y ?? cam.y)];
    const edges: { across: boolean; edge: number }[] = [];
    if (dx !== 0) edges.push({ across: true, edge: dx > 0 ? view.tx1 + 1 : view.tx0 - 1 });
    if (dy !== 0) edges.push({ across: false, edge: dy > 0 ? view.ty1 + 1 : view.ty0 - 1 });
    if (Math.abs(dy) > Math.abs(dx)) edges.reverse();
    if (!dx && !dy && at === 16 && cam.scale > 8 && cam.scale < 16 && this.#frame % 2 === 0) {
      edges.push(
        { across: true, edge: view.tx0 - 1 },
        { across: true, edge: view.tx1 + 1 },
        { across: false, edge: view.ty0 - 1 },
        { across: false, edge: view.ty1 + 1 },
      );
    }
    for (const { across, edge } of edges) {
      const [from, to] = across ? [view.ty0, view.ty1] : [view.tx0, view.tx1];
      const mid = (from + to) / 2;
      let best: { tx: number; ty: number } | null = null;
      for (let n = from; n <= to; n++) {
        const [tx, ty] = across ? [edge, n] : [n, edge];
        if (k.at.has(keyOf(tx, ty)) || !this.#heldAt(tx, ty, at)) continue;
        if (best === null || Math.abs(n - mid) < Math.abs((across ? best.ty : best.tx) - mid)) best = { tx, ty };
      }
      if (best !== null) return best;
    }
    return null;
  }
}

/** The texture array and the two framebuffers that draw into it. They need only
 * the view size, so check both before uploading the world and building mipmaps. */
class TileStore {
  readonly #gl: WebGL2RenderingContext;
  tiles: Kept | null = null;
  #keeps = true;

  constructor(gl: WebGL2RenderingContext) {
    this.#gl = gl;
  }

  /** After opening, a larger view may need a new store on this very draw. */
  keep(n: number, w: number, h: number): Kept | null {
    const had = this.tiles;
    if (had && had.layers >= n) return had;
    if (!this.#keeps) return null;
    const layers = this.reserve(n, w, h);
    lap("map layers");
    if (!layers) return null;
    const kept = this.check(layers);
    lap("map status");
    return kept;
  }

  #drop(k: Kept): void {
    const gl = this.#gl;
    gl.deleteTexture(k.tiles);
    gl.deleteTexture(k.index);
    gl.deleteFramebuffer(k.into);
    gl.deleteTexture(k.made);
    gl.deleteFramebuffer(k.first);
    gl.deleteTexture(k.samples);
    gl.deleteFramebuffer(k.classify);
    gl.deleteRenderbuffer(k.depth);
  }

  /** Reserve for zooming out, or half as many again to pan back to. The painter already
   * knows the size. Asking Firefox for the drawing buffer dimensions can block. */
  reserve(n: number, w: number, h: number): Kept | null {
    const gl = this.#gl;
    const layers = Math.min(
      Number(gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)) || MOST_LAYERS,
      MOST_LAYERS,
      Math.max(n + Math.max(8, n >> 1), reserveFor(w, h)),
    );
    if (this.tiles) this.#drop(this.tiles);
    this.tiles = null;
    const memory = storage(gl);
    memory.textures.tiles = memory.textures.index = memory.textures.scratch = memory.depth = 0;
    if (layers < n) return null;
    const was = drawingInto(gl);
    const tiles = gl.createTexture();
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tiles);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, KEPT_SIDE, KEPT_SIDE, layers);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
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
    const samples = sampleTexture(gl, KEPT_SIDE);
    const classify = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, classify);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, samples, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, first);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, into);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tiles, 0, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, was);
    const free = Array.from({ length: layers }, (_, i) => layers - 1 - i);
    return {
      tiles,
      layers,
      at: new Map(),
      free,
      map: emptyBook(free),
      index,
      into,
      samples,
      classify,
      made,
      first,
      depth,
    };
  }

  check(k: Kept): Kept | null {
    const gl = this.#gl;
    const was = drawingInto(gl);
    gl.bindFramebuffer(gl.FRAMEBUFFER, k.classify);
    const samplesComplete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, k.first);
    const madeComplete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, k.into);
    const complete =
      samplesComplete && madeComplete && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, was);
    if (!complete) {
      this.#drop(k);
      this.#keeps = false;
      report("error", "Works country: the card could not keep the country's tiles; it is made as it is drawn");
      return null;
    }
    const memory = storage(gl);
    memory.textures.tiles = k.layers * KEPT_SIDE * KEPT_SIDE * 4;
    memory.textures.scratch = KEPT_SIDE * KEPT_SIDE * (4 + 16);
    memory.depth = KEPT_SIDE * KEPT_SIDE * 2;
    this.tiles = k;
    return k;
  }
}

/** The framebuffer the card draws into now (null: the page's own), to put back after drawing a tile. */
function drawingInto(gl: WebGL2RenderingContext): WebGLFramebuffer | null {
  const bound: unknown = gl.getParameter(gl.FRAMEBUFFER_BINDING);
  return bound && bound instanceof WebGLFramebuffer ? bound : null;
}

/** Numbers sent to the card as they are: a painter sharing it has it premultiply what it is given by its alpha. */
function numbers(gl: WebGL2RenderingContext, send: () => void): void {
  const premultiplied = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) === true;
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  send();
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied);
}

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
}
