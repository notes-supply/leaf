import { GLSL3, IcosahedronGeometry, Mesh, type Object3D, PlaneGeometry, ShaderMaterial, Vector2 } from "three";
import { COMMON, SUN } from "./shade";

export class Sky {
  private mat: ShaderMaterial;
  constructor(into: Object3D) {
    this.mat = new ShaderMaterial({
      glslVersion: GLSL3,
      depthTest: false,
      depthWrite: false,
      uniforms: { uAt: { value: new Vector2() }, uSize: { value: new Vector2(1, 1) }, uScale: { value: 20 }, uSun: { value: SUN }, uRatio: { value: 1 } },
      vertexShader: "out vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }",
      fragmentShader: /* glsl */ `
        precision highp float;
        in vec2 vP; out vec4 outColor;
        uniform vec2 uAt; uniform vec2 uSize; uniform float uScale; uniform vec3 uSun; uniform float uRatio;
        ${COMMON}
        float stars(vec2 px, float cell, float rare, float seed) {
          vec2 i = floor(px / cell), f = fract(px / cell) * cell;
          float h = hash2(i + seed);
          if (h > rare) return 0.0;
          vec2 c = (vec2(hash2(i + seed + 7.1), hash2(i + seed + 3.7)) * 0.8 + 0.1) * cell;
          float m = h / rare;
          float size = mix(0.95, 0.42, sqrt(m)) * uRatio;
          return exp(-dot(f - c, f - c) / (size * size)) * mix(1.0, 0.16, pow(m, 0.35));
        }
        float crater(vec2 p, float s) {
          vec2 i = floor(p * s), f = fract(p * s);
          float h = 0.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 o = vec2(x, y);
            vec2 c = o + vec2(hash2(i + o), hash2(i + o + 31.7)) - f;
            float pick = hash2(i + o + 11.3);
            if (pick > 0.55) continue;
            float r = 0.10 + 0.42 * pow(hash2(i + o + 5.0), 2.6);
            float d = length(c) / r;
            float bowl = -0.62 * smoothstep(1.0, 0.0, d) * smoothstep(1.05, 0.72, d);
            float rim = 0.30 * exp(-pow((d - 1.0) * 5.0, 2.0)) + 0.10 * smoothstep(2.1, 1.05, d) * smoothstep(0.80, 1.05, d);
            h += (bowl + rim) * r * (0.55 + 0.45 * hash2(i + o + 2.2));
          }
          return h;
        }
        float ground(vec2 p) { return crater(p, 1.5) * 0.50 + crater(p + 3.3, 3.7) * 0.22 + crater(p + 9.1, 9.3) * 0.085 + crater(p + 1.7, 23.0) * 0.032 + fbm(p * 5.0) * 0.045 + fbm(p * 21.0) * 0.012; }
        void main() {
          vec2 px = vP * uSize * 0.5;
          vec3 c = vec3(0.0055, 0.0068, 0.0092);
          float lane = fbm(px * 0.0021 + vec2(3.0, 1.0) + uAt * 0.0004);
          float band = smoothstep(0.9, 0.0, abs(dot(px / uSize.y + vec2(0.1, 0.0), normalize(vec2(0.42, 1.0))) * 2.1));
          c += vec3(0.0085, 0.009, 0.0105) * band * smoothstep(0.25, 0.75, lane);
          vec2 far = px + uAt * uScale * 0.018 * uRatio;
          float s = stars(far, 23.0 * uRatio, 0.10 + 0.12 * band * lane, 1.0) * 0.55 + stars(far * 1.0 + 91.0, 61.0 * uRatio, 0.22, 5.0) * 1.0;
          s += stars(px + uAt * uScale * 0.05 * uRatio, 170.0 * uRatio, 0.35, 9.0) * 1.7;
          float warm = hash2(floor(far / (61.0 * uRatio)));
          c += s * mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.86, 0.70), warm);
          vec2 mc = vec2(-0.30, -0.66) * uSize.y + vec2(-0.16, 0.0) * uSize.x - uAt * uScale * 0.012 * uRatio;
          float mr = 0.62 * uSize.y;
          vec2 q = (px - mc) / mr;
          float d2 = dot(q, q);
          if (d2 < 1.02) {
            float edge = smoothstep(1.0, 1.0 - 3.0 / mr, sqrt(d2));
            vec3 n = vec3(q, sqrt(max(0.0, 1.0 - d2)));
            vec2 uv = q / (0.55 + 0.45 * n.z) * 1.15 + 5.0;
            float e = 0.0045;
            float h0 = ground(uv);
            vec2 g = vec2(ground(uv + vec2(e, 0.0)) - h0, ground(uv + vec2(0.0, e)) - h0) / e;
            vec3 b = normalize(n - vec3(g * 0.62, 0.0));
            vec3 l = normalize(vec3(uSun.xy * 1.15, -0.02));
            float lit = max(0.0, dot(b, l)) * smoothstep(-0.05, 0.22, dot(n, l));
            float mare = smoothstep(0.42, 0.62, fbm(uv * 1.7 + 4.0));
            vec3 rock = mix(vec3(0.20, 0.195, 0.19), vec3(0.105, 0.105, 0.11), mare);
            c = mix(c, rock * lit * 0.62 + vec3(0.0022, 0.0028, 0.0036), edge);
          }
          float grain = (hash2(gl_FragCoord.xy + 0.37) + hash2(gl_FragCoord.yx + 9.1) - 1.0) * 1.6 / 255.0;
          outColor = vec4(srgb(film(c)) + grain, 1.0);
        }`,
    });
    const mesh = new Mesh(new PlaneGeometry(2, 2), this.mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -100;
    into.add(mesh);
  }
  aim(x: number, y: number, scale: number, w: number, h: number, ratio: number) {
    const u = this.mat.uniforms;
    u.uAt.value.set(x, y);
    u.uSize.value.set(w * ratio, h * ratio);
    u.uScale.value = scale;
    u.uRatio.value = ratio;
  }
}

export class Rocks {
  private made: Mesh[] = [];
  private mat = new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: { uSun: { value: SUN } },
    vertexShader: /* glsl */ `
      out vec3 vO; out vec3 vW;
      ${COMMON}
      float lump(vec3 p) { return noise(p.xy * 1.1 + p.z * 0.7) * 0.6 + noise(p.yz * 2.3 + p.x) * 0.28 + noise(p.zx * 4.7 + p.y) * 0.12; }
      void main() {
        vec3 seed = vec3(modelMatrix[3].xy * 0.37, 1.7);
        vec3 p = position * (0.74 + 0.52 * lump(position * 1.6 + seed));
        vO = p + seed * 3.0;
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      in vec3 vO; in vec3 vW; out vec4 outColor;
      uniform vec3 uSun;
      ${COMMON}
      float rough(vec3 p) { return fbm(p.xy * 3.1 + p.z * 2.0) * 0.6 + fbm(p.yz * 6.3 + p.x) * 0.3 + noise(p.zx * 11.0) * 0.1; }
      void main() {
        vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
        float e = 0.035;
        float h = rough(vO);
        vec3 g = vec3(rough(vO + vec3(e, 0, 0)) - h, rough(vO + vec3(0, e, 0)) - h, rough(vO + vec3(0, 0, e)) - h) / e;
        vec3 b = normalize(n - (g - n * dot(g, n)) * 0.42);
        float sun = max(0.0, dot(b, uSun)) * smoothstep(-0.1, 0.2, dot(n, uSun));
        vec3 base = mix(vec3(0.085, 0.078, 0.07), vec3(0.155, 0.147, 0.137), h) * (0.75 + 0.4 * noise(vO.xy * 5.0));
        vec3 c = base * (vec3(2.5, 2.4, 2.25) * sun + vec3(0.024, 0.030, 0.040));
        outColor = vec4(srgb(film(c)), 1.0);
      }`,
  });
  constructor(private into: Object3D) {}
  set(list: [number, number, number][]) {
    for (const m of this.made) {
      this.into.remove(m);
      m.geometry.dispose();
    }
    this.made = list.map(([x, y, r]) => {
      const m = new Mesh(new IcosahedronGeometry(r, 9), this.mat);
      m.position.set(x, -y, -0.6);
      this.into.add(m);
      return m;
    });
  }
}
