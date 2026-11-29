/** A single quad per visible tile. The tile's material is fixed until an edit. The nine grades
 * each take their own step of the march from the clock, even on yards millions of ticks old. */
import { ACROSS } from "@sequoia-leaf/factory";
import { rgb } from "@sequoia-leaf/kit/pix.ts";

import { ALONG, woodOf, WOODS } from "./art/belts.ts";

const GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const colours = (field: "bed" | "slat" | "mark"): string =>
  GRADES.map((grade) => `vec3(${rgb(WOODS[woodOf(grade)]?.[field] ?? "#000000").join(",")}) / 255.0`).join(", ");

export const trackVertex = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
uniform usampler2D uTiles;
uniform ivec4 uGrid;
uniform vec4 uView;
uniform int uSteps[9];
out vec2 vPixel;
flat out ivec2 vDesign;
flat out int vGrade;
flat out int vStep;
uniform int uMode;
uniform float uLead;
uniform usampler2D uLoads;
uniform usampler2D uFittings;
flat out ivec2 vIcon;
const float along[9] = float[9](${GRADES.map((grade) => Number(ALONG[grade]).toFixed(6)).join(",")});
const ivec2 edge[4] = ivec2[4](ivec2(1,0), ivec2(0,1), ivec2(-1,0), ivec2(0,-1));
void main() {
  ivec2 tile = uGrid.xy + ivec2(gl_InstanceID % uGrid.z, gl_InstanceID / uGrid.z);
  uvec4 cell = texelFetch(uTiles, tile, 0);
  int design = int(cell.r | (cell.g << 8u)) - 1;
  vGrade = clamp(int(cell.b) - 1, 0, 8);
  vStep = uSteps[vGrade];
  vDesign = ivec2(design % 64, design / 64) * 16;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 size = vec2(16);
  vec2 offset = vec2(0);
  int icon = 0;
  if (uMode != 0) {
    uvec4 f = texelFetch(uFittings, tile, 0);
    uvec4 load = texelFetch(uLoads, tile, 0);
    if (uMode == 2) icon = int(f.r | (f.g << 8u));
    else if (uMode == 4) icon = load.g == 255u ? int(load.r) : 0;
    else if (load.g != 255u && load.r > 0u) {
      float prog = min(1.0, float(load.g) / ${ACROSS}.0 + (load.g < ${ACROSS}u ? uLead * along[vGrade] : 0.0));
      bool under = prog > 0.5 ? (load.b & 32u) != 0u : prog < 0.5 && (load.b & 16u) != 0u;
      if (!under) icon = int(load.r);
      ivec2 dims = ivec2(int(load.a & 15u) + 1, int(load.a >> 4u) + 1);
      int side = prog < 0.5 ? int(load.b & 3u) : int((load.b >> 2u) & 3u);
      vec2 centre = floor(vec2(8.5) + vec2(edge[side]) * (8.0 * abs(2.0 * prog - 1.0)));
      size = vec2(dims);
      offset = centre - vec2(dims / 2) - vec2(0,1);
      if (uMode == 3) {
        if (offset.x < 0.0 && tile.x > 0) {
          if ((f.b & 4u) == 0u) icon = 0;
          size.x = -offset.x;
        } else if (offset.y < 0.0 && tile.y > 0 && (f.b & 8u) != 0u) size.y = -offset.y;
        else icon = 0;
      }
    }
    if (icon == 0) design = -1;
  }
  vIcon = ivec2(icon % 32, icon / 32) * 16;
  vPixel = corner * size;
  vec2 pixel = vec2(tile * 16) + vPixel + offset - uView.xy;
  gl_Position = design < 0 ? vec4(2,2,0,1) : vec4(pixel * uView.zw + vec2(-1,1), 0, 1);
}`;

export const trackFragment = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
uniform usampler2D uArt;
uniform sampler2D uSprites;
uniform int uMode;
flat in ivec2 vIcon;
in vec2 vPixel;
flat in ivec2 vDesign;
flat in int vGrade;
flat in int vStep;
out vec4 colour;
const vec3 bed[9] = vec3[9](${colours("bed")});
const vec3 slat[9] = vec3[9](${colours("slat")});
const vec3 mark[9] = vec3[9](${colours("mark")});
const int every[9] = int[9](${GRADES.map((grade) => WOODS[woodOf(grade)]?.every ?? 4).join(",")});
void main() {
  ivec2 p = ivec2(vPixel);
  if (uMode != 0) { colour = texelFetch(uSprites, vIcon + p, 0); return; }
  uvec4 ink = texelFetch(uArt, vDesign + p, 0);
  if (ink.a == 0u) discard;
  if (ink.a == 255u) { colour = vec4(vec3(ink.rgb) / 255.0, 1); return; }
  int way = (int(ink.a) - 1) & 3;
  int s = (way & 1) == 0 ? p.x : p.y;
  if (way >= 2) s = 15 - s;
  int k = (s - vStep + 16) & 15;
  float across = abs(float((way & 1) == 0 ? p.y : p.x) - 7.5);
  bool arrow = ink.a > 4u && across < 3.0 && (k == 2 - int(across) || (across < 1.0 && k == 3));
  colour = vec4(arrow ? mark[vGrade] : (k % every[vGrade] == 0 ? slat[vGrade] : bed[vGrade]), 1);
}`;
