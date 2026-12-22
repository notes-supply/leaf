import { DataTexture, DoubleSide, FloatType, GLSL3, LinearFilter, NearestFilter, RGBAFormat, ShaderMaterial, Vector3, Vector4 } from "three";
import { H, W } from "../rules";

export const SLOTS = 128;
export const LINES_FROM = 64;
export const SUN = new Vector3(-0.52, 0.66, 0.54).normalize();

export const COMMON = /* glsl */ `
vec3 srgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 film(vec3 x) { x *= 0.92; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.07 + 17.3) * 0.27 + noise(p * 4.31 + 5.1) * 0.15 + noise(p * 8.9 + 2.7) * 0.08; }
float ggx(vec3 n, vec3 v, vec3 l, float rough) {
  float a = rough * rough;
  vec3 h = normalize(v + l);
  float nh = max(dot(n, h), 0.0), nv = max(dot(n, v), 0.05), nl = max(dot(n, l), 0.0);
  float d = nh * nh * (a * a - 1.0) + 1.0;
  float k = (rough + 1.0) * (rough + 1.0) / 8.0;
  return a * a / (3.1416 * d * d) * nl / ((nv * (1.0 - k) + k) * (nl * (1.0 - k) + k) * 4.0);
}
`;

const vertex = /* glsl */ `
in vec3 aColor;
in vec4 aRoom;
in vec4 aTag;
in vec3 aMat;
uniform sampler2D uParts;
uniform sampler2D uCells;
out vec3 vColor;
out vec3 vAt;
out vec3 vWorld;
out vec3 vN;
out vec3 vWN;
flat out vec4 vRoom;
flat out vec4 vTag;
flat out vec3 vMat;
flat out vec4 vPart;
flat out vec4 vLevel;
flat out vec4 vCell;

void main() {
  vec3 p = position;
  vColor = aColor;
  vRoom = aRoom;
  vTag = aTag;
  vMat = aMat;
  vPart = vec4(1.0, 0.0, 0.0, 0.0);
  vLevel = vec4(0.0);
  vCell = vec4(0.0, 1.0, 1.0, 8.0);
  bool hide = false;
  float fx = aTag.z;
  if (aTag.y >= 0.0) {
    int i = int(aTag.y + 0.5);
    vPart = texelFetch(uParts, ivec2(i, 0), 0);
    vLevel = texelFetch(uParts, ivec2(i, 1), 0);
    if (fx != 7.0 && vPart.y > 1.5 && vPart.y < 2.5) hide = true;
  }
  if (aTag.x >= 0.0) {
    int c = int(aTag.x + 0.5);
    vCell = texelFetch(uCells, ivec2(c % ${W}, c / ${W}), 0);
    if (mod(vCell.w, 2.0) > 0.5) hide = true;
  }
  if (fx == 2.0 && aTag.w >= vLevel.x) hide = true;
  if (fx == 4.0) {
    float turn = floor(aTag.w / 10.0);
    float by = vLevel.y * mod(aTag.w, 10.0);
    p.xy -= by * (turn < 0.5 ? vec2(1, 0) : turn < 1.5 ? vec2(0, 1) : turn < 2.5 ? vec2(-1, 0) : vec2(0, -1));
  }
  vAt = p;
  vN = normal;
  vWN = normalize(mat3(modelMatrix) * normal);
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  gl_Position = hide ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * world;
}
`;

const fragment = /* glsl */ `
precision highp float;
uniform sampler2D uCells;
uniform sampler2D uSoft;
uniform mat4 modelMatrix;
uniform float uTime;
uniform float uGhost;
uniform vec4 uTint;
uniform float uPick;
uniform float uDim;
uniform vec3 uSun;
in vec3 vColor;
in vec3 vAt;
in vec3 vWorld;
in vec3 vN;
in vec3 vWN;
flat in vec4 vRoom;
flat in vec4 vTag;
flat in vec3 vMat;
flat in vec4 vPart;
flat in vec4 vLevel;
flat in vec4 vCell;
out vec4 outColor;
${COMMON}

vec4 plates(vec2 p, vec2 size, float seed) {
  float row = floor(p.y / size.y);
  float len = size.x * (0.65 + 0.8 * hash1(row * 3.1 + seed));
  float x = p.x + hash1(row * 7.7 + seed) * 9.0;
  float col = floor(x / len);
  vec2 f = vec2(fract(x / len) * len, fract(p.y / size.y) * size.y);
  float e = min(min(f.x, len - f.x), min(f.y, size.y - f.y));
  return vec4(e, hash2(vec2(row + seed, col)), f.x / len, f.y / size.y);
}

float relief(vec2 p, float mat) {
  if (mat < 0.5) {
    vec4 q = plates(p, vec2(0.95, 0.46), 3.0);
    float h = smoothstep(0.004, 0.022, q.x);
    if (q.y > 0.72) h -= 0.6 * (1.0 - smoothstep(0.075, 0.09, q.x)) * smoothstep(0.055, 0.07, q.x);
    if (q.y < 0.16 && q.x > 0.07) h -= 0.7 * step(0.5, fract(p.x * 13.0));
    vec2 b = fract(p * vec2(4.0, 4.35)) - 0.5;
    h += 0.35 * (1.0 - smoothstep(0.045, 0.075, length(b))) * step(q.x, 0.075) * step(0.03, q.x);
    return h;
  }
  if (mat > 2.5 && mat < 3.5) {
    vec4 q = plates(p + vec2(0.0, 0.03), vec2(0.72, 0.5), 11.0);
    float h = smoothstep(0.004, 0.026, q.x);
    if (q.y > 0.62) h -= 0.55 * smoothstep(0.05, 0.065, q.x);
    if (q.y < 0.18 && q.x > 0.09) h -= 0.8 * step(0.45, fract(p.y * 15.0));
    return h;
  }
  if (mat > 3.5 && mat < 4.5) {
    vec2 q = fract(vec2(p.x + p.y, p.x - p.y) * 6.0) - 0.5;
    return smoothstep(0.30, 0.2, abs(q.x)) * smoothstep(0.10, 0.04, abs(q.y)) * 0.7;
  }
  return 0.0;
}

void main() {
  vec3 view = normalize(cameraPosition - vWorld);
  vec3 wn = normalize(vWN);
  float face = dot(wn, view) < 0.0 ? -1.0 : 1.0;
  wn *= face;
  vec3 n = normalize(vN) * face;
  float mat = vMat.x;
  float rough = vMat.y;
  float metal = vMat.z;
  float fx = vTag.z;
  vec3 an = abs(n);
  vec2 uv = an.z > 0.6 ? vAt.xy : an.y > an.x ? vAt.xz : vAt.zy;
  vec3 tu = an.z > 0.6 ? vec3(1, 0, 0) : an.y > an.x ? vec3(1, 0, 0) : vec3(0, 0, 1);
  vec3 tv = an.z > 0.6 ? vec3(0, 1, 0) : an.y > an.x ? vec3(0, 0, 1) : vec3(0, 1, 0);
  bool part = vTag.y >= 0.0 && fx != 7.0;
  if (part) uv = uv * 1.6 + vTag.y * 3.7;

  float grit = fbm(uv * 3.1);
  float fine = noise(uv * vec2(46.0, 9.0));
  float h0 = relief(uv, mat);
  float px = max(fwidth(uv.x), fwidth(uv.y));
  float crisp = 1.0 - smoothstep(0.02, 0.06, px);
  float e = 0.009;
  float hu = relief(uv + vec2(e, 0.0), mat), hv = relief(uv + vec2(0.0, e), mat);
  vec2 slope = vec2(hu - h0, hv - h0) * 1.1 * crisp;
  n = normalize(n - tu * slope.x - tv * slope.y);
  wn = normalize(mat3(modelMatrix) * n);
  if (dot(wn, view) < 0.0) wn = normalize(wn - 2.0 * dot(wn, view) * view * 0.5);

  vec3 base = vColor;
  if (mat < 0.5 || (mat > 2.5 && mat < 3.5)) {
    vec4 q = mat < 0.5 ? plates(uv, vec2(0.95, 0.46), 3.0) : plates(uv + vec2(0.0, 0.03), vec2(0.72, 0.5), 11.0);
    base *= 0.86 + 0.24 * q.y;
    base *= mix(1.0, 0.45 + 0.55 * smoothstep(0.0, 0.024, q.x), crisp);
    float wear = smoothstep(0.62, 0.82, grit + (1.0 - smoothstep(0.0, 0.06, q.x)) * 0.26);
    base = mix(base, mat < 0.5 ? vec3(0.30, 0.31, 0.32) : base * 0.72, wear * 0.55);
    rough = mix(rough, 0.36, wear * 0.5) + (fine - 0.5) * 0.10;
    metal = mix(metal, 0.7, mat < 0.5 ? wear * 0.7 : 0.0);
  }
  if (mat > 0.5 && mat < 1.5) {
    rough = clamp(rough + (fine - 0.5) * 0.16 + (grit - 0.5) * 0.12, 0.12, 1.0);
    base *= 0.82 + 0.3 * grit;
  }
  if (mat > 3.5 && mat < 4.5) base *= 0.72 + 0.4 * h0 + 0.2 * grit;
  if (mat > 7.5 && mat < 8.5) {
    float s = step(0.5, fract((vAt.x + vAt.y) * 3.2));
    base = mix(vec3(0.012), base, s) * (0.78 + 0.35 * grit);
  }
  if (mat > 8.5) base *= 0.82 + 0.3 * noise(uv * 40.0);
  base *= 0.90 + 0.18 * grit;

  vec2 board = vec2(vAt.x / ${W}.0, 1.0 - vAt.y / ${H}.0);
  vec4 soft = texture(uSoft, board);
  float heat = part ? max(vPart.z, soft.x * 240.0) : soft.x * 400.0;
  float worn = part ? min(vCell.y, 0.25 + 0.75 * vPart.x) : vCell.y;
  float char0 = smoothstep(0.95, 0.0, worn + fbm(vAt.xy * 2.3) * 0.62 - 0.34);
  base = mix(base, vec3(0.012, 0.011, 0.010), char0 * 0.88);
  rough = mix(rough, 0.95, char0);
  metal *= 1.0 - char0;

  vec3 f0 = mix(vec3(0.04), base, metal);
  vec3 dif = base * (1.0 - metal);
  vec3 refl = reflect(-view, wn);
  vec3 color;
  bool inside = vRoom.z > vRoom.x;
  float lit = mod(floor(vCell.w / 8.0), 2.0);
  if (inside) {
    float x0 = vRoom.x + 0.45, x1 = max(x0, vRoom.z - 0.45);
    vec3 lamp = vec3(clamp(vAt.x, x0, x1), vRoom.w - 0.11, -0.34);
    vec3 to = lamp - vAt;
    float d = length(to);
    vec3 l = to / d;
    float fall = 1.0 / (0.55 + d * d * 0.55);
    float beat = 0.78 + 0.22 * sin(uTime * 4.2);
    vec3 cool = vec3(0.93, 0.97, 1.0) * 1.75;
    vec3 alarm = vec3(1.0, 0.055, 0.03) * 0.42 * beat;
    vec3 lampC = mix(alarm, cool, lit);
    vec2 edge = min(vAt.xy - vRoom.xy, vRoom.zw - vAt.xy);
    float ao = 0.34 + 0.66 * smoothstep(-0.04, 0.46, min(edge.x, edge.y));
    ao *= 0.60 + 0.40 * smoothstep(-1.08, -0.4, vAt.z);
    if (!part) ao *= 1.0 - 0.42 * soft.z * smoothstep(-0.55, -1.0, vAt.z);
    vec3 front = normalize(vec3(-0.2, 0.35, 0.9));
    float wrap = max(0.0, (dot(n, l) + 0.25) / 1.25);
    color = dif * lampC * (wrap * fall * 1.5 + 0.10 * fall);
    color += dif * mix(vec3(0.030, 0.012, 0.014), vec3(0.105, 0.120, 0.140), lit) * (0.35 + 0.9 * max(0.0, dot(n, front)));
    vec3 vl = normalize(vec3(0.0, 0.12, 1.0));
    color += f0 * lampC * ggx(n, vl, l, max(rough, 0.16)) * fall * 1.6;
    vec3 r = reflect(-vl, n);
    float strip = smoothstep(0.25, 0.95, r.y) * 0.9 + 0.10 + 0.16 * smoothstep(0.3, 0.9, r.z);
    color += f0 * mix(vec3(0.10, 0.012, 0.010), vec3(0.62, 0.70, 0.78), lit) * strip * (1.0 - rough * 0.65);
    float low = exp(-max(0.0, vAt.y - vRoom.y) * 5.5) * smoothstep(-0.55, -1.0, vAt.z);
    color += dif * mix(vec3(0.9, 0.03, 0.02) * beat, vec3(0.10, 0.52, 0.62), lit) * low * 0.8;
    color *= ao;
  } else {
    float sun = max(0.0, dot(wn, uSun));
    vec3 sunC = vec3(1.0, 0.965, 0.90) * 2.5;
    vec3 fillD = normalize(vec3(0.7, -0.55, 0.35));
    color = dif * (sunC * sun + vec3(0.20, 0.25, 0.32) * (0.16 + 0.8 * max(0.0, dot(wn, fillD))));
    color += f0 * sunC * ggx(wn, view, uSun, max(rough, 0.14)) * 1.5;
    float sky = smoothstep(-0.3, 0.8, dot(refl, normalize(vec3(-0.4, 0.8, 0.3))));
    color += f0 * mix(vec3(0.018, 0.022, 0.028), vec3(0.32, 0.35, 0.38), sky * sky) * (1.0 - rough * 0.7);
  }
  color += base * vec3(2.6, 0.80, 0.16) * soft.y * (0.6 + 0.4 * noise(vec2(uTime * 9.0, vAt.x * 2.0)));

  if (mat > 4.5 && mat < 5.5) {
    float on = 1.0;
    if (fx == 1.0) on = step(vTag.w, vLevel.x) * 0.97 + 0.03;
    else if (fx == 3.0) on = clamp(vLevel.w, 0.03, 1.0);
    else if (fx == 10.0) on = clamp(vLevel.w * (0.88 + 0.12 * noise(vec2(uTime * 6.0, vAt.y * 5.0))), 0.03, 1.2);
    else if (fx == 5.0 || fx == 11.0) on = lit;
    vec3 glow = vColor;
    if (fx == 5.0 || fx == 11.0) glow = mix(vec3(1.0, 0.03, 0.02) * (0.45 + 0.35 * sin(uTime * 4.2)), vColor, lit);
    float k = (fx == 5.0 || fx == 11.0) ? 1.0 : on;
    color = mix(vColor * 0.05, glow * 1.7, k);
  }
  if (mat > 5.5 && mat < 6.5) {
    float on = part ? clamp(vLevel.w, 0.0, 1.0) : lit;
    vec2 q = uv * 9.0;
    float rows = step(0.45, fract(q.y * 1.6));
    float bars = step(hash2(vec2(floor(q.y * 1.6), floor(uTime * 0.9))) * 0.9, fract(q.x * 0.37 + 0.1)) * 0.0 + step(fract(q.x * 0.4), hash1(floor(q.y * 1.6) + floor(uTime * 0.7) * 0.0 + vTag.y));
    float scan = 0.85 + 0.15 * sin(q.y * 40.0);
    vec3 lcd = vColor * (0.16 + rows * bars * 1.25) * scan;
    color = mix(vec3(0.004), lcd, on) + f0 * 0.12;
  }
  if (mat > 6.5 && mat < 7.5) color = vec3(0.006, 0.009, 0.012) + vec3(0.42, 0.5, 0.58) * pow(1.0 - max(0.0, dot(wn, view)), 3.0) + vec3(0.5) * smoothstep(0.72, 0.9, dot(refl, uSun));
  if (fx == 7.0) {
    bool cut = vPart.x < 0.5;
    float run = fract(vTag.w * 0.5 - uTime * 0.8);
    float beat = smoothstep(0.80, 0.86, run) * (1.0 - smoothstep(0.96, 1.0, run));
    color = cut ? color * 0.25 : color + vColor * beat * 0.9 * vPart.y;
  }

  float hot = clamp((heat - 70.0) / 200.0, 0.0, 1.0);
  vec3 iron = mix(vec3(0.55, 0.018, 0.0), vec3(2.2, 0.62, 0.10), smoothstep(0.3, 1.0, hot)) * hot;
  color += iron * (fx == 8.0 ? 1.5 : 0.75) * (0.7 + 0.5 * grit);
  if (part && abs(vTag.y - uPick) < 0.5) color = mix(color, vec3(1.0, 0.36, 0.05), 0.22 + 0.10 * sin(uTime * 5.0));
  color = mix(color, uTint.rgb, uTint.a);
  outColor = vec4(srgb(film(color * uDim)), uGhost);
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
  const make = (data: Float32Array, w: number, h: number) => {
    const t = new DataTexture(data as Float32Array<ArrayBuffer>, w, h, RGBAFormat, FloatType);
    t.minFilter = t.magFilter = NearestFilter;
    t.needsUpdate = true;
    return t;
  };
  const cellTex = make(cells, W, H);
  const softTex = new DataTexture(soft as Uint8Array<ArrayBuffer>, W, H, RGBAFormat);
  softTex.minFilter = softTex.magFilter = LinearFilter;
  softTex.needsUpdate = true;
  const partTex = make(parts, SLOTS, 2);
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: vertex,
    fragmentShader: fragment,
    side: DoubleSide,
    uniforms: {
      uCells: { value: cellTex },
      uSoft: { value: softTex },
      uParts: { value: partTex },
      uTime: { value: 0 },
      uGhost: { value: 1 },
      uTint: { value: new Vector4(0, 0, 0, 0) },
      uPick: { value: -9 },
      uDim: { value: 1 },
      uSun: { value: SUN },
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
