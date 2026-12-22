import { DataTexture, DoubleSide, FloatType, GLSL3, LinearFilter, NearestFilter, RGBAFormat, ShaderMaterial, Vector2, Vector4 } from "three";
import { H, W } from "../rules";

export const SLOTS = 128;
export const LINES_FROM = 64;

export const SPACE = "#3d5366";

const vertex = /* glsl */ `
in vec3 aColor;
in vec4 aRoom;
in vec4 aTag;
uniform sampler2D uParts;
uniform sampler2D uCells;
uniform float uTime;
out vec3 vColor;
out vec3 vAt;
out vec3 vNormal;
out vec3 vWorldNormal;
flat out vec4 vRoom;
flat out vec4 vTag;
flat out vec4 vPart;
flat out vec4 vLevel;
flat out vec4 vCell;

float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }

void main() {
  vec3 p = position;
  vColor = aColor;
  vRoom = aRoom;
  vTag = aTag;
  vPart = vec4(1.0, 0.0, 0.0, 0.0);
  vLevel = vec4(0.0);
  vCell = vec4(0.0, 1.0, 1.0, 8.0);
  bool hide = false;
  if (aTag.y >= 0.0) {
    int i = int(aTag.y + 0.5);
    vPart = texelFetch(uParts, ivec2(i, 0), 0);
    vLevel = texelFetch(uParts, ivec2(i, 1), 0);
    if (aTag.z != ${7}.0 && vPart.y > 1.5 && vPart.y < 2.5) hide = true;
  }
  if (aTag.x >= 0.0) {
    int c = int(aTag.x + 0.5);
    vCell = texelFetch(uCells, ivec2(c % ${W}, c / ${W}), 0);
    if (mod(vCell.w, 2.0) > 0.5) hide = true;
  }
  float fx = aTag.z;
  if (fx == 1.0 && aTag.w > vLevel.x) hide = true;
  if (fx == 2.0 && aTag.w >= vLevel.x) hide = true;
  if (fx == 4.0) p.x -= vLevel.y * aTag.w;
  if (fx == 6.0) {
    float k = vLevel.z;
    if (k < 0.02) hide = true;
    float flick = 0.86 + 0.14 * sin(uTime * 41.0 + aTag.w * 2.3) * sin(uTime * 23.0 + p.x * 5.0);
    float down = max(0.0, -p.y + aTag.w);
    p.y -= down * (k * flick * 1.5 - 1.0);
  }
  vAt = p;
  vNormal = normal;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = hide ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const fragment = /* glsl */ `
precision highp float;
uniform sampler2D uCells;
uniform sampler2D uHeat;
uniform float uTime;
uniform float uGhost;
uniform vec4 uTint;
uniform float uPick;
uniform float uDim;
in vec3 vColor;
in vec3 vAt;
in vec3 vNormal;
in vec3 vWorldNormal;
flat in vec4 vRoom;
flat in vec4 vTag;
flat in vec4 vPart;
flat in vec4 vLevel;
flat in vec4 vCell;
out vec4 outColor;
vec3 srgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

float speck(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + vec2(1, 1), vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}

void main() {
  vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal);
  vec3 wn = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
  vec3 base = vColor;
  vec2 board = vec2(vAt.x / ${W}.0, 1.0 - vAt.y / ${H}.0);
  vec4 soft = texture(uHeat, board);
  float heat = vTag.y >= 0.0 && vTag.z != 7.0 ? max(vPart.z, soft.x * 240.0) : soft.x * 400.0;
  float hp = vCell.y;
  float worn = vTag.y >= 0.0 && vTag.z != 7.0 ? min(hp, 0.25 + 0.75 * vPart.x) : hp;
  float grit = speck(vAt.xy * 5.0 + vAt.z * 3.0) * 0.6 + speck(vAt.xy * 13.0) * 0.4;
  base = mix(base, vec3(0.018, 0.017, 0.016), smoothstep(0.95, 0.0, worn + grit * 0.55 - 0.3) * 0.82);

  vec3 light;
  if (vRoom.z > vRoom.x) {
    float lit = mod(floor(vCell.w / 8.0), 2.0);
    float wide = vRoom.z - vRoom.x;
    float lamps = max(1.0, floor(wide / 3.0 + 0.5));
    float gap = wide / lamps;
    float k = clamp(floor((vAt.x - vRoom.x) / gap), 0.0, lamps - 1.0);
    vec3 lamp = vec3(vRoom.x + (k + 0.5) * gap, vRoom.w - 0.16, -0.42);
    vec3 to = lamp - vAt;
    float d = length(to);
    float lam = max(0.0, dot(n, to / d));
    float fall = 1.0 / (1.0 + d * d * 0.30);
    vec2 edge = min(vAt.xy - vRoom.xy, vRoom.zw - vAt.xy);
    float ao = smoothstep(-0.05, 0.42, min(edge.x, edge.y)) * 0.42 + 0.58;
    ao *= 0.72 + 0.28 * smoothstep(-1.05, -0.45, vAt.z);
    vec3 on = vec3(1.0, 0.90, 0.72) * (0.50 + lam * 1.9 * fall + 0.45 * fall);
    float front = 0.35 + 0.65 * max(0.0, dot(n, normalize(vec3(-0.35, 0.55, 0.75))));
    vec3 off = vec3(0.075, 0.105, 0.155) * (0.5 + front);
    light = mix(off, on, lit) * ao;
  } else {
    float sun = max(0.0, dot(wn, normalize(vec3(-0.45, 0.72, 0.62))));
    float fill = max(0.0, dot(wn, normalize(vec3(0.8, -0.2, 0.4))));
    light = vec3(1.0, 0.96, 0.88) * sun * 1.05 + vec3(0.32, 0.42, 0.52) * (0.62 + 0.4 * fill);
  }
  float flame = soft.y;
  light += vec3(1.3, 0.48, 0.10) * flame * (0.75 + 0.25 * sin(uTime * 19.0 + vAt.x * 4.0));
  vec3 color = base * light;

  float fx = vTag.z;
  if (fx == 3.0) color = mix(base * 0.12, base * 1.15, clamp(vLevel.w, 0.0, 1.0));
  if (fx == 1.0) color = base * (0.55 + 0.6 * step(0.02, vLevel.x));
  if (fx == 5.0) color = mix(base * 0.10, vec3(1.0, 0.93, 0.76), mod(floor(vCell.w / 8.0), 2.0));
  if (fx == 6.0) color = base;
  if (fx == 10.0) color = mix(base * 0.10, mix(base, vec3(1.0, 0.95, 0.8), 0.35), clamp(vLevel.w * (0.9 + 0.1 * sin(uTime * 7.0)), 0.0, 1.0));
  if (fx == 7.0) {
    bool cut = vPart.x < 0.5;
    float run = fract(vTag.w * 0.5 - uTime * 0.7);
    float beat = smoothstep(0.80, 0.86, run) * (1.0 - smoothstep(0.96, 1.0, run));
    color = cut ? base * light * 0.35 : base * (light * 0.8 + 0.22) + base * beat * 1.1 * vPart.y;
  }

  float hot = clamp((heat - 55.0) / 190.0, 0.0, 1.0);
  float hotter = fx == 8.0 ? 1.0 : 0.72;
  vec3 iron = mix(vec3(0.42, 0.018, 0.0), vec3(1.0, 0.34, 0.03), smoothstep(0.25, 1.0, hot));
  if (fx != 6.0) color = mix(color, iron, hot * hotter);
  if (vTag.y >= 0.0 && fx != 7.0 && abs(vTag.y - uPick) < 0.5) color = mix(color, vec3(0.95, 0.62, 0.08), 0.30 + 0.12 * sin(uTime * 5.0));
  color = mix(color, uTint.rgb, uTint.a);
  color *= uDim;
  outColor = vec4(color, uGhost);
  outColor.rgb = srgb(outColor.rgb);
}
`;

export type Paints = {
  material: ShaderMaterial;
  cells: Float32Array;
  soft: Uint8Array;
  parts: Float32Array;
  push(): void;
  dispose(): void;
};

export function paints(): Paints {
  const cells = new Float32Array(W * H * 4);
  const soft = new Uint8Array(W * H * 4);
  const parts = new Float32Array(SLOTS * 2 * 4);
  const make = (data: Float32Array, w: number, h: number, filter: typeof NearestFilter) => {
    const t = new DataTexture(data as Float32Array<ArrayBuffer>, w, h, RGBAFormat, FloatType);
    t.minFilter = t.magFilter = filter;
    t.needsUpdate = true;
    return t;
  };
  const cellTex = make(cells, W, H, NearestFilter);
  const softTex = new DataTexture(soft as Uint8Array<ArrayBuffer>, W, H, RGBAFormat);
  softTex.minFilter = softTex.magFilter = LinearFilter;
  softTex.needsUpdate = true;
  const partTex = make(parts, SLOTS, 2, NearestFilter);
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: vertex,
    fragmentShader: fragment,
    side: DoubleSide,
    uniforms: {
      uCells: { value: cellTex },
      uHeat: { value: softTex },
      uParts: { value: partTex },
      uTime: { value: 0 },
      uGhost: { value: 1 },
      uTint: { value: new Vector4(0, 0, 0, 0) },
      uPick: { value: -9 },
      uDim: { value: 1 },
      uSize: { value: new Vector2(W, H) },
    },
  });
  return {
    material,
    cells,
    soft,
    parts,
    push() {
      cellTex.needsUpdate = softTex.needsUpdate = partTex.needsUpdate = true;
    },
    dispose() {
      cellTex.dispose();
      softTex.dispose();
      partTex.dispose();
      material.dispose();
    },
  };
}
