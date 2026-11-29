/** A single quad per visible tile. The tile's material is fixed until an edit. The four grades
 * each take their own step of the march from the clock, even on yards millions of ticks old. */
import { rgb } from "@sequoia-leaf/kit/pix.ts";

import { woodOf, WOODS } from "./art/belts.ts";

const colours = (field: "bed" | "slat" | "mark"): string =>
  [1, 2, 3, 4].map((grade) => `vec3(${rgb(WOODS[woodOf(grade)]?.[field] ?? "#000000").join(",")}) / 255.0`).join(", ");

export const trackVertex = `#version 300 es
precision highp float;
precision highp usampler2D;
uniform usampler2D uTiles;
uniform ivec4 uGrid;
uniform vec4 uView;
uniform ivec4 uSteps;
out vec2 vPixel;
flat out ivec2 vDesign;
flat out int vGrade;
flat out int vStep;
void main() {
  ivec2 tile = uGrid.xy + ivec2(gl_InstanceID % uGrid.z, gl_InstanceID / uGrid.z);
  uvec4 cell = texelFetch(uTiles, tile, 0);
  int design = int(cell.r | (cell.g << 8u)) - 1;
  vGrade = clamp(int(cell.b) - 1, 0, 3);
  vStep = uSteps[vGrade];
  vDesign = ivec2(design % 64, design / 64) * 16;
  vPixel = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 16.0;
  vec2 pixel = vec2(tile * 16) + vPixel - uView.xy;
  gl_Position = design < 0 ? vec4(2,2,0,1) : vec4(pixel * uView.zw + vec2(-1,1), 0, 1);
}`;

export const trackFragment = `#version 300 es
precision highp float;
precision highp usampler2D;
uniform usampler2D uArt;
in vec2 vPixel;
flat in ivec2 vDesign;
flat in int vGrade;
flat in int vStep;
out vec4 colour;
const vec3 bed[4] = vec3[4](${colours("bed")});
const vec3 slat[4] = vec3[4](${colours("slat")});
const vec3 mark[4] = vec3[4](${colours("mark")});
void main() {
  ivec2 p = ivec2(vPixel);
  uvec4 ink = texelFetch(uArt, vDesign + p, 0);
  if (ink.a == 0u) discard;
  if (ink.a == 255u) { colour = vec4(vec3(ink.rgb) / 255.0, 1); return; }
  int way = (int(ink.a) - 1) & 3;
  int s = (way & 1) == 0 ? p.x : p.y;
  if (way >= 2) s = 15 - s;
  int k = (s - vStep + 16) & 15;
  float across = abs(float((way & 1) == 0 ? p.y : p.x) - 7.5);
  bool arrow = ink.a > 4u && across < 3.0 && (k == 2 - int(across) || (across < 1.0 && k == 3));
  colour = vec4(arrow ? mark[vGrade] : (k % (vGrade == 3 ? 8 : 4) == 0 ? slat[vGrade] : bed[vGrade]), 1);
}`;
