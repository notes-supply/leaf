import { CustomBlending, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type Object3D, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial } from "three";
import { COMMON, SUN } from "./shade";

const MAX = 1800;
export const SMOKE = 0;
export const FIRE = 1;
export const SPARK = 2;
export const FLASH = 3;
export const PLUME = 4;
export const BEAM = 5;
export const DUST = 6;

type Bit = { x: number; y: number; z: number; vx: number; vy: number; age: number; life: number; r0: number; r1: number; drag: number; kind: number; seed: number; turn: number; spin: number; tint: [number, number, number]; a: number };
const r = (n = 1) => (Math.random() * 2 - 1) * n;

export class Haze {
  private at = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(DynamicDrawUsage);
  private axis = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(DynamicDrawUsage);
  private tint = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(DynamicDrawUsage);
  private kind = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(DynamicDrawUsage);
  private geo = new InstancedBufferGeometry();
  private n = 0;
  private bits: Bit[] = [];
  private mat: ShaderMaterial;
  constructor(into: Object3D) {
    const q = new PlaneGeometry(2, 2);
    this.geo.index = q.index;
    this.geo.setAttribute("position", q.getAttribute("position"));
    this.geo.setAttribute("aAt", this.at);
    this.geo.setAttribute("aAxis", this.axis);
    this.geo.setAttribute("aTint", this.tint);
    this.geo.setAttribute("aKind", this.kind);
    this.mat = new ShaderMaterial({
      glslVersion: GLSL3,
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      uniforms: { uTime: { value: 0 }, uSun: { value: SUN } },
      vertexShader: /* glsl */ `
        in vec3 aAt; in vec4 aAxis; in vec4 aTint; in vec4 aKind;
        out vec2 vQ; out vec4 vTint; flat out vec4 vKind; out vec2 vTurn;
        void main() {
          vQ = position.xy; vTint = aTint; vKind = aKind;
          vTurn = normalize(aAxis.xy + 1e-5);
          vec3 p = aAt + vec3(position.x * aAxis.xy + position.y * aAxis.zw, 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        in vec2 vQ; in vec4 vTint; flat in vec4 vKind; in vec2 vTurn;
        uniform float uTime; uniform vec3 uSun;
        out vec4 outColor;
        ${COMMON}
        void main() {
          float kind = vKind.x, seed = vKind.y, age = vKind.z;
          float d = length(vQ);
          vec3 c = vTint.rgb; float a = 0.0; float add = 0.0;
          if (kind < 0.5 || kind > 5.5) {
            float f = fbm(vQ * 1.7 + seed * 13.0 + vec2(0.0, uTime * 0.12));
            float f2 = fbm(vQ * 1.7 + seed * 13.0 + vec2(0.22, 0.26));
            a = smoothstep(1.0, 0.12, d + (f - 0.5) * 1.05) * vTint.a;
            vec2 sun = vec2(dot(uSun.xy, vTurn), dot(uSun.xy, vec2(-vTurn.y, vTurn.x)));
            float light = clamp(0.42 + dot(vQ, sun) * 0.42 + (f - f2) * 2.6, 0.06, 1.35);
            c *= light;
          } else if (kind < 1.5) {
            float f = fbm(vQ * 2.2 + seed * 9.0 - vec2(0.0, uTime * 1.6));
            float body = smoothstep(1.0, 0.15, d + (f - 0.45) * 1.15);
            float t = clamp(body * (1.15 - age * 1.05), 0.0, 1.0);
            c = mix(vec3(0.20, 0.012, 0.002), mix(vec3(1.7, 0.34, 0.03), vec3(3.2, 2.2, 1.0), smoothstep(0.55, 1.0, t)), smoothstep(0.1, 0.6, t));
            a = body * vTint.a; add = smoothstep(0.35, 0.9, t);
          } else if (kind < 2.5) {
            a = smoothstep(1.0, 0.2, abs(vQ.y)) * smoothstep(1.0, 0.4, abs(vQ.x)) * vTint.a; add = 1.0; c *= 2.2;
          } else if (kind < 3.5) {
            a = pow(max(0.0, 1.0 - d), 2.2) * vTint.a; add = 1.0; c *= 2.2;
          } else if (kind < 4.5) {
            float x = vQ.x * 0.5 + 0.5;
            float w = mix(0.62, 0.26, sqrt(x));
            float n0 = fbm(vec2(x * 3.0 - uTime * 7.0, vQ.y * 2.2 + seed));
            float core = smoothstep(w, w * 0.15, abs(vQ.y) + (n0 - 0.5) * 0.30 * x);
            float shock = 0.72 + 0.28 * cos(x * 21.0);
            a = core * pow(1.0 - x, 1.35) * shock * vTint.a; add = 1.0;
            c = mix(c, vec3(1.0), pow(core, 3.0) * (1.0 - x)) * 2.1;
          } else {
            float y = abs(vQ.y);
            float n0 = noise(vec2(vQ.x * 30.0 - uTime * 30.0, seed));
            a = (smoothstep(0.30, 0.10, y) + 0.34 * smoothstep(1.0, 0.1, y)) * (0.84 + 0.16 * n0) * vTint.a; add = 1.0;
            c = mix(c, vec3(1.0, 0.94, 0.86), smoothstep(0.26, 0.04, y)) * 2.0;
          }
          if (a < 0.003) discard;
          vec3 s = srgb(film(c));
          outColor = vec4(s * a, a * (1.0 - add));
        }`,
    });
    const mesh = new Mesh(this.geo, this.mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 8;
    into.add(mesh);
  }

  put(x: number, y: number, z: number, ax: number, ay: number, bx: number, by: number, kind: number, seed: number, age: number, tint: [number, number, number], a: number) {
    if (this.n >= MAX) return;
    this.at.array.set([x, y, z], this.n * 3);
    this.axis.array.set([ax, ay, bx, by], this.n * 4);
    this.tint.array.set([...tint, a], this.n * 4);
    this.kind.array.set([kind, seed, age, 0], this.n * 4);
    this.n++;
  }

  line(x0: number, y0: number, x1: number, y1: number, half: number, kind: number, tint: [number, number, number], a: number, z = 0.2, seed = 0) {
    const [dx, dy] = [(x1 - x0) / 2, (y1 - y0) / 2];
    const l = Math.hypot(dx, dy) || 1;
    this.put((x0 + x1) / 2, (y0 + y1) / 2, z, dx, dy, (-dy / l) * half, (dx / l) * half, kind, seed, 0, tint, a);
  }

  private add(b: Partial<Bit> & { x: number; y: number }) {
    if (this.bits.length > 1300) this.bits.shift();
    this.bits.push({ z: 0.3, vx: 0, vy: 0, age: 0, life: 1, r0: 0.2, r1: 0.6, drag: 1.5, kind: SMOKE, seed: Math.random(), turn: r(3), spin: r(0.8), tint: [0.5, 0.5, 0.5], a: 1, ...b });
  }

  burst(x: number, y: number, size: number, vx = 0, vy = 0) {
    this.add({ x, y, z: 0.6, kind: FLASH, r0: 2.6 * size, r1: 0.6 * size, life: 0.13, tint: [1, 0.72, 0.4], a: 0.95 });
    for (let i = 0; i < 5 + size * 4; i++) {
      const t = Math.random() * 6.28;
      const v = Math.random() * 3.6 * size;
      this.add({ x, y, z: 0.35 + Math.random() * 0.3, vx: vx + Math.cos(t) * v, vy: vy + Math.sin(t) * v, drag: 4.5, kind: FIRE, life: 0.32 + Math.random() * 0.4, r0: 0.35 * size, r1: 0.95 * size });
    }
    for (let i = 0; i < 4 + size * 4; i++) {
      const t = Math.random() * 6.28;
      const v = 0.6 + Math.random() * 2.4 * size;
      this.add({ x, y, z: 0.15 + Math.random() * 0.2, vx: vx + Math.cos(t) * v, vy: vy + Math.sin(t) * v, drag: 1.6, life: 0.9 + Math.random() * 1.3, r0: 0.3 * size, r1: 1.05 * size, tint: [0.16, 0.15, 0.145], a: 0.72 });
    }
    this.sparks(x, y, 8 + size * 10, 0, 0, 9 * size);
  }
  sparks(x: number, y: number, n: number, dx = 0, dy = 0, v = 7) {
    for (let i = 0; i < n; i++) {
      const t = Math.random() * 6.28;
      const k = (0.25 + Math.random()) * v;
      this.add({ x, y, z: 0.5, vx: Math.cos(t) * k + dx * v, vy: Math.sin(t) * k + dy * v, drag: 2.2, kind: SPARK, life: 0.18 + Math.random() * 0.42, r0: 0.03, r1: 0.012, tint: [1, 0.66, 0.3] });
    }
  }
  puff(x: number, y: number, vx: number, vy: number, tint: [number, number, number], size: number, life: number, a = 0.6) {
    this.add({ x: x + r(0.06), y: y + r(0.06), z: 0.25, vx: vx + r(0.25), vy: vy + r(0.25), drag: 1.5, life: life * (0.7 + Math.random() * 0.6), r0: size * 0.35, r1: size, tint, a });
  }
  flame(x: number, y: number) {
    this.add({ x: x + r(0.3), y: y + r(0.1), z: -0.1 + r(0.2), vx: r(0.2), vy: 1.0 + Math.random() * 0.6, drag: 0.3, kind: FIRE, life: 0.42 + Math.random() * 0.3, r0: 0.3, r1: 0.22 });
  }
  flash(x: number, y: number, size: number, tint: [number, number, number] = [1, 0.78, 0.5]) {
    this.add({ x, y, z: 0.4, kind: FLASH, life: 0.09, r0: size, r1: size * 0.4, tint });
  }

  frame(dt: number, time: number) {
    this.mat.uniforms.uTime.value = time;
    let n = 0;
    for (const b of this.bits) {
      b.age += dt;
      if (b.age >= b.life) continue;
      this.bits[n++] = b;
      const slow = Math.exp(-b.drag * dt);
      b.vx *= slow;
      b.vy *= slow;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.turn += b.spin * dt;
      const t = b.age / b.life;
      const size = b.r0 + (b.r1 - b.r0) * Math.sqrt(t);
      if (b.kind === SPARK) {
        const l = Math.hypot(b.vx, b.vy) || 1;
        const s = 0.05 + l * 0.022;
        this.put(b.x, b.y, b.z, (b.vx / l) * s, (b.vy / l) * s, (-b.vy / l) * size, (b.vx / l) * size, SPARK, 0, t, b.tint, 1 - t * t);
      } else {
        const [c, s] = [Math.cos(b.turn) * size, Math.sin(b.turn) * size];
        const fade = b.kind === FLASH ? 1 - t : b.kind === FIRE ? Math.min(1, (1 - t) * 2.2) : Math.min(1, t * 9) * (1 - t);
        this.put(b.x, b.y, b.z, c, s, -s, c, b.kind, b.seed, t, b.tint, b.a * fade);
      }
    }
    this.bits.length = n;
  }

  flush() {
    this.geo.instanceCount = this.n;
    for (const a of [this.at, this.axis, this.tint, this.kind]) a.needsUpdate = true;
    this.n = 0;
  }
  clear() {
    this.bits.length = 0;
  }
}
