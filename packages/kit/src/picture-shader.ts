export const artVertex = `#version 300 es
layout(location = 0) in vec4 aBox;
layout(location = 1) in vec4 aCut;
layout(location = 2) in vec4 aTint;
uniform vec4 uView;
out vec2 vAt;
out vec2 vCut;
out vec4 vTint;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  vAt = aBox.xy + corner * aBox.zw;
  vCut = aCut.xy + corner * aCut.zw;
  vTint = aTint;
  gl_Position = vec4(vAt * uView.xy + uView.zw, 0.0, 1.0);
}`;

export const artFragment = `#version 300 es
precision highp float;
uniform sampler2D uPic;
uniform vec3 uDisc;
in vec2 vAt;
in vec2 vCut;
in vec4 vTint;
out vec4 colour;
void main() {
  float cover = uDisc.z < 0.0 ? 1.0 : clamp(uDisc.z + 0.5 - distance(vAt, uDisc.xy), 0.0, 1.0);
  colour = texelFetch(uPic, ivec2(vCut), 0) * vTint * cover;
}`;

/** A whole sheet, and a wash across the view. Neither needs the disc's distance at every pixel. */
export const sheetFragment = `#version 300 es
precision highp float;
uniform sampler2D uPic;
in vec2 vCut;
out vec4 colour;
void main() {
  colour = texelFetch(uPic, ivec2(vCut), 0);
}`;

/** Only for shrinking a complete layer. Sample between its pixels without crossing a sprite edge. */
export const reducedFragment = `#version 300 es
precision highp float;
uniform highp sampler2D uPic;
in vec2 vCut;
out vec4 colour;
void main() {
  colour = texture(uPic, vCut / vec2(textureSize(uPic, 0)));
}`;

export const washFragment = `#version 300 es
precision highp float;
in vec4 vTint;
out vec4 colour;
void main() {
  colour = vTint;
}`;

export const pictureVertex = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec4 aBox;
layout(location = 1) in vec4 aCut;
layout(location = 2) in vec4 aTint;
uniform vec4 uView;
uniform vec2 uOrigin;
out vec2 vAt;
out vec2 vCut;
flat out vec2 vRatio;
flat out ivec4 vBounds;
uniform bool uEnlarged;
out vec4 vTint;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  vec2 pos = aBox.xy;
  vBounds = ivec4(aCut.xy, aCut.xy + aCut.zw - 1.0);
  vRatio = aCut.zw / mix(aBox.zw, vec2(1), equal(aBox.zw, vec2(0)));
  vAt = pos + corner * aBox.zw;
  if (uEnlarged && any(notEqual(aCut.zw, aBox.zw))) vAt = ceil(vAt - 0.5);
  vCut = aCut.xy + corner * aCut.zw;
  if (uEnlarged && any(notEqual(aCut.zw, aBox.zw))) vCut = aCut.xy + (vAt - pos) * vRatio;
  vTint = aTint;

  gl_Position = vec4((vAt - uOrigin) * uView.xy + uView.zw, 0.0, 1.0);
}`;

export const pictureFragment = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPic;
uniform vec3 uDisc;
in vec2 vAt;
in vec2 vCut;
flat in vec2 vRatio;
flat in ivec4 vBounds;
uniform bool uEnlarged;
in vec4 vTint;
out vec4 colour;
void main() {
  vec2 centre = uEnlarged ? floor(vAt) + 0.5 : vAt;
  vec2 uv = uEnlarged && any(notEqual(vRatio, vec2(1))) ? vCut + (centre - vAt) * vRatio : vCut;
  float cover = uDisc.z < 0.0 ? 1.0 : clamp(uDisc.z + 0.5 - distance(centre, uDisc.xy), 0.0, 1.0);
  // At a fractional position a snapped centre can fall outside this sprite. Leave that
  // pixel clear: clamping the read alone would extend the sprite's edge.
  ivec2 pixel = ivec2(floor(uv));
  ivec2 at = clamp(pixel, vBounds.xy, vBounds.zw);
  colour = all(equal(pixel, at)) ? texelFetch(uPic, at, 0) * vTint * cover : vec4(0);
}`;
